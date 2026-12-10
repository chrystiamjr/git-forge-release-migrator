import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gfrm_gui/src/features/new_migration/application/new_migration_wizard_controller.dart';
import 'package:gfrm_gui/src/runtime/run/providers/desktop_run_controller_provider.dart';

final sourceReleaseTagsProvider = FutureProvider.autoDispose<List<String>>((ref) async {
  ref.watch(
    newMigrationWizardProvider.select(
      (s) => (s.sourceProvider, s.sourceUrl.trim(), s.sourceToken.trim(), s.settingsProfile.trim()),
    ),
  );
  final request = ref.read(newMigrationWizardProvider).toPreflightRequest();
  final controller = ref.watch(desktopRunControllerProvider);
  try {
    return await controller.listSourceReleaseTags(request);
  } catch (_) {
    // Transport exceptions can contain credentials or authenticated URLs.
    throw StateError('Could not load source releases.');
  }
});

final matchingReleaseTagsProvider = Provider.autoDispose<AsyncValue<List<String>>>((ref) {
  final source = ref.watch(sourceReleaseTagsProvider);
  // A refresh can retain previous data, including tags read with different credentials.
  if (source.isLoading) {
    return const AsyncLoading<List<String>>();
  }
  return source.whenData(ref.watch(newMigrationWizardProvider).matchingTags);
});
