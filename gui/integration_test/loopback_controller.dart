// ignore_for_file: implementation_imports
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:dio/io.dart';
import 'package:gfrm_dart/src/application/preflight_service.dart';
import 'package:gfrm_dart/src/application/run_service.dart';
import 'package:gfrm_dart/src/core/http.dart';
import 'package:gfrm_dart/src/core/logging.dart';
import 'package:gfrm_dart/src/providers/github.dart';
import 'package:gfrm_dart/src/providers/gitlab.dart';
import 'package:gfrm_dart/src/providers/registry.dart';
import 'package:gfrm_gui/src/runtime/run/services/gfrm_desktop_run_controller.dart';

GfrmDesktopRunController loopbackController(int port) {
  final Dio dio = Dio(BaseOptions(followRedirects: false, validateStatus: (_) => true));
  dio.httpClientAdapter = IOHttpClientAdapter(
    createHttpClient: () {
      return HttpClient()
        ..findProxy = ((_) => 'DIRECT')
        ..connectionFactory = (Uri url, String? proxyHost, int? proxyPort) {
          if (url.scheme != 'http' || url.host != '127.0.0.1' || url.port != port || proxyHost != null) {
            throw StateError('Pilot blocked outbound connection: ${url.origin}');
          }
          return Socket.startConnect(InternetAddress.loopbackIPv4, port);
        };
    },
  );
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (RequestOptions request, RequestInterceptorHandler handler) {
        final Uri original = request.uri;
        if (original.scheme != 'https' || !<String>{'api.github.com', 'gitlab.com'}.contains(original.authority)) {
          return handler.reject(
            DioException(requestOptions: request, error: 'Unknown pilot origin: ${original.origin}'),
          );
        }
        request.path = 'http://127.0.0.1:$port/${original.host}${original.path}';
        request.queryParameters = original.queryParameters;
        handler.next(request);
      },
    ),
  );
  final HttpClientHelper http = HttpClientHelper(dio: dio);
  final ProviderRegistry registry = ProviderRegistry({
    'github': GitHubAdapter(http: http, dio: dio),
    'gitlab': GitLabAdapter(http: http, dio: dio),
  });
  final PreflightService preflight = PreflightService(settingsLoader: () => <String, dynamic>{});
  final ConsoleLogger logger = ConsoleLogger(quiet: true, jsonOutput: false, silent: true);
  return GfrmDesktopRunController(
    logger: logger,
    registryFactory: (_) => registry,
    preflightService: preflight,
    runService: RunService(logger: logger, registryFactory: (_) => registry, preflightService: preflight),
  );
}
