import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gfrm_gui/src/app/gfrm_app.dart';
import 'package:gfrm_gui/src/features/new_migration/application/new_migration_wizard_controller.dart';
import 'package:gfrm_gui/src/features/new_migration/domain/migration_provider_option.dart';

import '../support/wizard_test_app.dart';

void main() {
  group('Wizard Step 2: Options and Filters E2E', () {
    testWidgets('navigates to Step 2 and displays options and tag preview', (WidgetTester tester) async {
      _setDesktopSurface(tester);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(wizardTestApp());
      await tester.pumpAndSettle();

      await tester.tap(find.text('NEW MIGRATION'));
      await tester.pumpAndSettle();

      // Fill Step 1
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-source-url')),
        'https://github.com/acme/source',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-source-token')), 'source-token');
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-target-url')),
        'https://gitlab.com/acme/target',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-target-token')), 'target-token');
      await tester.pump();
      await tester.tap(find.text('VALIDATE CONNECTIONS'));
      await tester.pumpAndSettle();

      // Move to Step 2
      await tester.tap(find.text('NEXT'));
      await _pumpLookup(tester);

      expect(find.text('Step 2 of 3'), findsOneWidget);
      expect(find.text('Options and filters'), findsOneWidget);
      expect(find.text('Migrate releases'), findsOneWidget);
      expect(find.text('Migrate release assets'), findsOneWidget);
      expect(find.text('Matching tag preview'), findsOneWidget);
      expect(find.text('No matching release tags.'), findsOneWidget);
    });

    testWidgets('toggles migrate releases and release assets options', (WidgetTester tester) async {
      _setDesktopSurface(tester);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(wizardTestApp());
      await tester.pumpAndSettle();

      await tester.tap(find.text('NEW MIGRATION'));
      await tester.pumpAndSettle();

      // Fill Step 1
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-source-url')),
        'https://github.com/acme/source',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-source-token')), 'source-token');
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-target-url')),
        'https://gitlab.com/acme/target',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-target-token')), 'target-token');
      await tester.pump();
      await tester.tap(find.text('VALIDATE CONNECTIONS'));
      await tester.pumpAndSettle();

      // Move to Step 2
      await tester.tap(find.text('NEXT'));
      await _pumpLookup(tester);

      // Toggle options
      await tester.tap(find.text('Migrate releases'));
      await tester.tap(find.text('Migrate release assets'));
      await tester.pumpAndSettle();

      final SwitchListTile releaseToggle = tester.widget<SwitchListTile>(
        find.widgetWithText(SwitchListTile, 'Migrate releases'),
      );
      final SwitchListTile assetToggle = tester.widget<SwitchListTile>(
        find.widgetWithText(SwitchListTile, 'Migrate release assets'),
      );
      expect(releaseToggle.value, isFalse);
      expect(assetToggle.value, isFalse);
    });

    testWidgets('loads release tags once, filters locally and retries failed lookups', (WidgetTester tester) async {
      _setDesktopSurface(tester);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final List<Completer<List<Map<String, dynamic>>>> calls = [];
      await tester.pumpWidget(
        wizardTestApp(
          lookup: (url, token) {
            expect(url, 'https://github.com/acme/source');
            expect(token, 'source-token');
            calls.add(Completer<List<Map<String, dynamic>>>());
            return calls.last.future;
          },
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('NEW MIGRATION'));
      await tester.pumpAndSettle();

      // Fill Step 1
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-source-url')),
        'https://github.com/acme/source',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-source-token')), 'source-token');
      await tester.enterText(
        find.byKey(const ValueKey<String>('new-migration-target-url')),
        'https://gitlab.com/acme/target',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-target-token')), 'target-token');
      await tester.pump();
      await tester.tap(find.text('VALIDATE CONNECTIONS'));
      await tester.pumpAndSettle();

      // Move to Step 2
      await tester.tap(find.text('NEXT'));
      await _pumpLookup(tester);

      expect(calls, hasLength(1));
      expect(find.text('Loading source releases…'), findsOneWidget);
      calls.single.complete([
        {'tag_name': 'v1.10.0'},
        {'tag_name': 'v1.2.0'},
        {'tag_name': 'v1.2.0-beta'},
        {'tag_name': 'v1.2.0'},
        {'tag_name': 'nightly'},
        {'tag_name': 'v12.0.0'},
      ]);
      await tester.pumpAndSettle();
      List<String> chips() =>
          tester.widgetList<Chip>(find.byType(Chip)).map((chip) => (chip.label as Text).data!).toList();
      expect(chips(), ['v1.2.0', 'v1.10.0', 'v12.0.0']);
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-from-tag')), 'v1.2.0');
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-to-tag')), 'v1.10.0');
      await tester.pumpAndSettle();
      expect(chips(), ['v1.2.0', 'v1.10.0']);
      expect(calls, hasLength(1));

      final Finder profile = find.byKey(const ValueKey<String>('new-migration-settings-profile'));
      for (final value in ['r', 're', 'rel', 'rele', 'relea', 'releas', 'release']) {
        await tester.enterText(profile, value);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 40));
        expect(calls, hasLength(1));
        expect(chips(), isEmpty);
      }
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(chips(), isEmpty);
      expect(calls, hasLength(2));
      await tester.enterText(profile, 'current');
      await _pumpLookup(tester);
      expect(calls, hasLength(3));
      calls[2].completeError(StateError('private test detail'));
      await tester.pumpAndSettle();
      expect(find.text('Could not load source releases.'), findsOneWidget);
      expect(find.textContaining('private test detail'), findsNothing);
      final Finder retry = find.text('TRY AGAIN');
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await _pumpLookup(tester);
      expect(calls, hasLength(4));
      calls.last.complete([
        {'tag_name': 'v1.8.0'},
      ]);
      await tester.pumpAndSettle();
      calls[1].complete([
        {'tag_name': 'v1.9.0'},
      ]);
      await tester.pumpAndSettle();
      expect(chips(), ['v1.8.0']);
      await tester.enterText(find.byKey(const ValueKey<String>('new-migration-from-tag')), 'v2.0.0');
      await tester.pumpAndSettle();
      expect(chips(), isEmpty);
      expect(find.text('No matching release tags.'), findsOneWidget);
      expect(calls, hasLength(4));
    });
    testWidgets('changing source, credentials or provider discards the previous preview', (tester) async {
      _setDesktopSurface(tester);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final calls = <Completer<List<Map<String, dynamic>>>>[];
      await tester.pumpWidget(
        wizardTestApp(
          lookup: (url, token) {
            final int index = calls.length;
            expect(url, index < 2 ? 'https://github.com/acme/one' : 'https://github.com/acme/two');
            expect(token == (index == 0 ? 'fixture-one' : 'fixture-two'), isTrue);
            calls.add(Completer<List<Map<String, dynamic>>>());
            return calls.last.future;
          },
        ),
      );
      await tester.tap(find.text('NEW MIGRATION'));
      await tester.pumpAndSettle();
      final container = ProviderScope.containerOf(tester.element(find.byType(GfrmApp)));
      final wizard = container.read(newMigrationWizardProvider.notifier);
      wizard.updateSourceUrl('https://github.com/acme/one');
      wizard.updateSourceToken('fixture-one');
      wizard.updateTargetUrl('https://gitlab.com/acme/target');
      wizard.validateConnections();
      await tester.pumpAndSettle();
      await tester.tap(find.text('NEXT'));
      await _pumpLookup(tester);
      calls.single.complete([
        {'tag_name': 'v9.9.9'},
      ]);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(Chip, 'v9.9.9'), findsOneWidget);
      wizard.updateTargetToken('fixture-target');
      await tester.pumpAndSettle();
      expect(calls, hasLength(1));
      wizard.updateSourceToken('fixture-two');
      await _pumpLookup(tester);
      expect(find.byType(Chip), findsNothing);
      expect(calls, hasLength(2));
      wizard.updateSourceUrl('https://github.com/acme/two');
      await _pumpLookup(tester);
      calls.last.complete([
        {'tag_name': 'v8.8.8'},
      ]);
      await tester.pumpAndSettle();
      calls[1].completeError(StateError('stale failure'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(Chip, 'v8.8.8'), findsOneWidget);
      wizard.selectSourceProvider(MigrationProviderOption.bitbucket);
      await _pumpLookup(tester);
      expect(find.byType(Chip), findsNothing);
      expect(find.text('Could not load source releases.'), findsOneWidget);
      wizard.selectSourceProvider(MigrationProviderOption.github);
      await _pumpLookup(tester);
      expect(calls, hasLength(4));
      wizard.updateSourceUrl('https://github.com/acme/cancelled');
      await tester.pump();
      await tester.pumpWidget(const SizedBox());
      await _pumpLookup(tester);
      expect(calls, hasLength(4));
      calls.last.complete([
        {'tag_name': 'v7.7.7'},
      ]);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });
}

Future<void> _pumpLookup(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pumpAndSettle();
}

void _setDesktopSurface(WidgetTester tester) {
  tester.view.physicalSize = const Size(1280, 800);
  tester.view.devicePixelRatio = 1;
}
