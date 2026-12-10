// ignore_for_file: implementation_imports

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gfrm_dart/src/application/preflight_service.dart';
import 'package:gfrm_dart/src/application/run_service.dart';
import 'package:gfrm_gui/src/app/gfrm_app.dart';
import 'package:gfrm_gui/src/runtime/run/providers/desktop_run_controller_provider.dart';
import 'package:gfrm_gui/src/runtime/run/services/gfrm_desktop_run_controller.dart';

import 'run_service_fakes.dart';

Widget wizardTestApp({ReleaseLookup? lookup}) {
  final registry = buildTestRegistry(lookup: lookup);
  final preflight = PreflightService(settingsLoader: () => {});
  final logger = createSilentLogger();
  return ProviderScope(
    overrides: [
      desktopRunControllerFactoryProvider.overrideWithValue(
        () => GfrmDesktopRunController(
          logger: logger,
          registryFactory: (_) => registry,
          preflightService: preflight,
          runService: RunService(logger: logger, registryFactory: (_) => registry, preflightService: preflight),
        ),
      ),
    ],
    child: const GfrmApp(),
  );
}
