import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gfrm_gui/src/app/gfrm_app.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_run_snapshot.dart';
import 'package:gfrm_gui/src/core/widgets/atoms/gfrm_button.dart';
import 'package:gfrm_gui/src/features/new_migration/application/new_migration_wizard_controller.dart';
import 'package:gfrm_gui/src/runtime/run/providers/desktop_run_controller_provider.dart';
import 'package:integration_test/integration_test.dart';

import 'loopback_controller.dart';

const bool expectPersistent = bool.fromEnvironment('GFRM_EXPECT_PERSISTENT');
const int port = int.fromEnvironment('GFRM_E2E_PORT');

Future<void> publish(String stage, Map<String, dynamic> data) async {
  final HttpClient client = HttpClient()..findProxy = (_) => 'DIRECT';
  try {
    final HttpClientRequest request = await client.postUrl(Uri.http('127.0.0.1:$port', '/pilot/$stage'));
    request.headers.contentType = ContentType.json;
    request.write(jsonEncode(data));
    final HttpClientResponse response = await request.close();
    final String body = await utf8.decoder.bind(response).join();
    expect(response.statusCode, 200, reason: body);
  } finally {
    client.close(force: true);
  }
}

Future<void> capture(String stage, GlobalKey frame, DesktopRunSnapshot snapshot) async {
  final RenderRepaintBoundary boundary = frame.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final ui.Image image = await boundary.toImage();
  try {
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    await publish(stage, {
      'png': base64Encode(bytes!.buffer.asUint8List()),
      'outcome': snapshot.completionStatus,
      'summary': await File(snapshot.artifacts.summaryPath).readAsString(),
      'failed': await File(snapshot.artifacts.failedTagsPath).readAsString(),
      'log': await File(snapshot.artifacts.migrationLogPath).readAsString(),
    });
  } finally {
    image.dispose();
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('retry a failed GitLab tag from the native results page', (WidgetTester tester) async {
    expect(port, greaterThan(0), reason: 'Launch with yarn e2e:local');
    await publish('opened', {});
    final Directory previous = Directory.current;
    final Directory workspace = await Directory.systemTemp.createTemp('gfrm-native-');
    Directory.current = workspace;
    addTearDown(() async {
      Directory.current = previous;
      await workspace.delete(recursive: true);
    });

    final controller = loopbackController(port);
    final ProviderContainer container = ProviderContainer(
      overrides: [desktopRunControllerFactoryProvider.overrideWithValue(() => controller)],
    );
    addTearDown(container.dispose);
    final GlobalKey frame = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: frame,
        child: UncontrolledProviderScope(container: container, child: const GfrmApp()),
      ),
    );
    await tester.pumpAndSettle();

    Future<void> click(Finder control) async {
      await tester.ensureVisible(control);
      await tester.pumpAndSettle();
      await tester.tap(control);
      await tester.pumpAndSettle();
    }

    await click(find.text('NEW MIGRATION'));
    for (final entry in {
      'source-url': 'https://github.com/acme/source',
      'target-url': 'https://gitlab.com/acme/target',
      'source-token': 'pilot-source',
      'target-token': 'pilot-target',
    }.entries) {
      final Finder field = find.byKey(ValueKey<String>('new-migration-${entry.key}'));
      await tester.ensureVisible(field);
      await tester.enterText(field, entry.value);
    }
    await click(find.text('VALIDATE CONNECTIONS'));
    await click(find.text('NEXT'));
    await click(find.byKey(const ValueKey<String>('new-migration-dry-run')));
    await click(find.text('REVIEW REQUEST'));

    final wizard = container.read(newMigrationWizardProvider);
    expect(wizard.step, 3);
    expect(wizard.preflightSummary.checkCount, greaterThan(0));
    expect(wizard.canStartMigration, isTrue);
    expect(wizard.dryRun, isFalse);
    // GFRM-26 ships a disabled Start button. Use exactly the reviewed request.
    final GfrmButton start = tester.widget(find.widgetWithText(GfrmButton, 'START MIGRATION'));
    expect(start.onPressed, isNull);
    final session = await controller.startRun(wizard.toRunStartRequest(workdir: 'migration-results'));
    final first = await session.completion.timeout(const Duration(seconds: 45));
    expect(first.snapshot.completionStatus, 'partial_failure', reason: first.snapshot.latestFailure?.message);
    await click(find.text('Results'));
    expect(find.text('Outcome: partial_failure'), findsOneWidget);
    expect(find.text('Failed tags: 1'), findsOneWidget);
    final Finder retry = find.byKey(const ValueKey<String>('run-results-retry-failed-tags'));
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await capture('partial', frame, first.snapshot);

    final completed = controller.snapshots.firstWhere(
      (snapshot) => snapshot.sessionId != first.snapshot.sessionId &&
          snapshot.completionStatus.isNotEmpty &&
          snapshot.preflight.checks.isNotEmpty,
    );
    await click(retry);
    final DesktopRunSnapshot resumed = await completed.timeout(const Duration(seconds: 45));
    await tester.pumpAndSettle();
    final String expected = expectPersistent ? 'partial_failure' : 'success';
    expect(find.text('Outcome: ${resumed.completionStatus}'), findsOneWidget);
    expect(find.text('Failed tags: ${resumed.failedTags}'), findsOneWidget);
    await tester.ensureVisible(find.text('Results').last);
    await tester.pumpAndSettle();
    await capture('resumed', frame, resumed);
    expect(resumed.completionStatus, expected);
    expect(resumed.failedTags, expectPersistent ? 1 : 0);
    expect(resumed.canResume, expectPersistent);
    expect(retry, expectPersistent ? findsOneWidget : findsNothing);
    if (expectPersistent) {
      expect(find.text('tag: v2.0.0'), findsOneWidget);
    }
  });
}
