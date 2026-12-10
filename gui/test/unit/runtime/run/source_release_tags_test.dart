// ignore_for_file: implementation_imports

import 'package:flutter_test/flutter_test.dart';
import 'package:gfrm_dart/src/application/preflight_service.dart';
import 'package:gfrm_dart/src/application/run_service.dart';
import 'package:gfrm_dart/src/core/http.dart';
import 'package:gfrm_dart/src/providers/bitbucket.dart';
import 'package:gfrm_dart/src/providers/github.dart';
import 'package:gfrm_dart/src/providers/gitlab.dart';
import 'package:gfrm_dart/src/providers/registry.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_preflight_request.dart';
import 'package:gfrm_gui/src/runtime/run/services/gfrm_desktop_run_controller.dart';

import '../../../support/run_service_fakes.dart';

void main() {
  const hosts = {'github': 'github.com', 'gitlab': 'gitlab.com', 'bitbucket': 'bitbucket.org'};
  for (final source in hosts.entries) {
    for (final target in hosts.entries.where((entry) => entry.key != source.key)) {
      test('preview reads only the ${source.key} source for ${target.key}', () async {
        final http = _ReleaseHttp();
        final registry = ProviderRegistry({
          'github': GitHubAdapter(http: http),
          'gitlab': GitLabAdapter(http: http),
          'bitbucket': BitbucketAdapter(http: http),
        });
        final logger = createSilentLogger();
        final controller = GfrmDesktopRunController(
          logger: logger,
          registryFactory: (options) {
            expect(options.settingsProfile, 'preview');
            return registry;
          },
          preflightService: PreflightService(),
          runService: RunService(logger: logger),
        );
        addTearDown(controller.dispose);
        DesktopPreflightRequest request(String token) => DesktopPreflightRequest(
          sourceProvider: source.key,
          sourceUrl: 'https://${source.value}/acme/source',
          sourceToken: token,
          targetProvider: target.key,
          targetUrl: 'https://${target.value}/acme/target',
          targetToken: '',
          settingsProfile: 'preview',
        );
        await expectLater(controller.listSourceReleaseTags(request('')), throwsStateError);
        expect(http.hosts, isEmpty);
        final tags = await controller.listSourceReleaseTags(request('fixture-read'));
        expect(tags, ['v1.2.0', 'v1.10.0']);
        expect(http.hosts.toSet(), {source.key == 'gitlab' ? source.value : 'api.${source.value}'});
      });
    }
  }
}

class _ReleaseHttp extends HttpClientHelper {
  final List<String> hosts = [];

  @override
  Future<dynamic> requestJson(
    String url, {
    int retries = 3,
    dynamic jsonData,
    String method = 'GET',
    Map<String, String>? headers,
    Duration retryDelay = const Duration(seconds: 2),
  }) async {
    final Uri uri = Uri.parse(url);
    hosts.add(uri.host);
    expect(method, 'GET');
    final bool gitlab = uri.host == 'gitlab.com';
    final String? tokenHeader = headers?[gitlab ? 'PRIVATE-TOKEN' : 'Authorization'];
    expect(tokenHeader == (gitlab ? 'fixture-read' : 'Bearer fixture-read'), isTrue);
    const names = ['v1.10.0', 'v1.2.0-beta', 'v1.2.0', 'v1.2.0'];
    if (uri.path.endsWith('/refs/tags')) {
      return {
        'values': names.map((s) => {'name': s}).toList(),
      };
    }
    if (uri.path.endsWith('/downloads')) {
      return {'values': []};
    }
    expect(uri.path, endsWith('/releases'));
    return names.map((s) => {'tag_name': s}).toList();
  }
}
