// ignore_for_file: implementation_imports

import 'package:gfrm_dart/src/migrations/selection.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_preflight_request.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_preflight_summary.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_run_start_request.dart';
import 'package:gfrm_gui/src/features/new_migration/domain/migration_provider_option.dart';

final class NewMigrationWizardState {
  const NewMigrationWizardState({
    this.step = 1,
    this.sourceProvider = MigrationProviderOption.github,
    this.targetProvider = MigrationProviderOption.gitlab,
    this.sourceUrl = '',
    this.targetUrl = '',
    this.sourceToken = '',
    this.targetToken = '',
    this.sourceValidated = false,
    this.targetValidated = false,
    this.migrateTags = true,
    this.migrateReleases = true,
    this.migrateReleaseAssets = true,
    this.dryRun = true,
    this.settingsProfile = 'default',
    this.fromTag = '',
    this.toTag = '',
    this.preflightSummary = const DesktopPreflightSummary.initial(),
  });

  final int step;
  final MigrationProviderOption sourceProvider;
  final MigrationProviderOption targetProvider;
  final String sourceUrl;
  final String targetUrl;
  final String sourceToken;
  final String targetToken;
  final bool sourceValidated;
  final bool targetValidated;
  final bool migrateTags;
  final bool migrateReleases;
  final bool migrateReleaseAssets;
  final bool dryRun;
  final String settingsProfile;
  final String fromTag;
  final String toTag;
  final DesktopPreflightSummary preflightSummary;

  bool get canValidateConnections => sourceUrl.trim().isNotEmpty && targetUrl.trim().isNotEmpty;

  bool get canContinueFromStepOne => sourceValidated && targetValidated;

  bool get canStartMigration => !preflightSummary.hasBlockingErrors;

  List<String> matchingTags(List<String> eligibleTags) {
    if (!_isEmptyOrStrictSemver(fromTag) || !_isEmptyOrStrictSemver(toTag)) {
      return const <String>[];
    }
    return SelectionService.filterTagRange(eligibleTags, fromTag.trim(), toTag.trim());
  }

  DesktopRunStartRequest toRunStartRequest({String workdir = ''}) {
    return DesktopRunStartRequest(
      workdir: workdir,
      sourceProvider: sourceProvider.id,
      sourceUrl: sourceUrl.trim(),
      sourceToken: sourceToken.trim(),
      targetProvider: targetProvider.id,
      targetUrl: targetUrl.trim(),
      targetToken: targetToken.trim(),
      settingsProfile: settingsProfile.trim(),
      fromTag: _validatedRangeTag(fromTag, 'fromTag'),
      toTag: _validatedRangeTag(toTag, 'toTag'),
      skipTagMigration: !migrateTags,
      skipReleaseMigration: !migrateReleases,
      skipReleaseAssetMigration: !migrateReleaseAssets,
      dryRun: dryRun,
    );
  }

  DesktopPreflightRequest toPreflightRequest() {
    return DesktopPreflightRequest(
      sourceProvider: sourceProvider.id,
      sourceUrl: sourceUrl.trim(),
      sourceToken: sourceToken.trim(),
      targetProvider: targetProvider.id,
      targetUrl: targetUrl.trim(),
      targetToken: targetToken.trim(),
      settingsProfile: settingsProfile.trim(),
    );
  }

  NewMigrationWizardState copyWith({
    int? step,
    MigrationProviderOption? sourceProvider,
    MigrationProviderOption? targetProvider,
    String? sourceUrl,
    String? targetUrl,
    String? sourceToken,
    String? targetToken,
    bool? sourceValidated,
    bool? targetValidated,
    bool? migrateTags,
    bool? migrateReleases,
    bool? migrateReleaseAssets,
    bool? dryRun,
    String? settingsProfile,
    String? fromTag,
    String? toTag,
    DesktopPreflightSummary? preflightSummary,
  }) {
    return NewMigrationWizardState(
      step: step ?? this.step,
      sourceProvider: sourceProvider ?? this.sourceProvider,
      targetProvider: targetProvider ?? this.targetProvider,
      sourceUrl: sourceUrl ?? this.sourceUrl,
      targetUrl: targetUrl ?? this.targetUrl,
      sourceToken: sourceToken ?? this.sourceToken,
      targetToken: targetToken ?? this.targetToken,
      sourceValidated: sourceValidated ?? this.sourceValidated,
      targetValidated: targetValidated ?? this.targetValidated,
      migrateTags: migrateTags ?? this.migrateTags,
      migrateReleases: migrateReleases ?? this.migrateReleases,
      migrateReleaseAssets: migrateReleaseAssets ?? this.migrateReleaseAssets,
      dryRun: dryRun ?? this.dryRun,
      settingsProfile: settingsProfile ?? this.settingsProfile,
      fromTag: fromTag ?? this.fromTag,
      toTag: toTag ?? this.toTag,
      preflightSummary: preflightSummary ?? this.preflightSummary,
    );
  }

  static bool _isEmptyOrStrictSemver(String tag) {
    final String trimmed = tag.trim();
    return trimmed.isEmpty || SelectionService.semverTagPattern.hasMatch(trimmed);
  }

  static String _validatedRangeTag(String tag, String fieldName) {
    final String trimmed = tag.trim();
    if (trimmed.isEmpty || SelectionService.semverTagPattern.hasMatch(trimmed)) {
      return trimmed;
    }

    throw ArgumentError.value(tag, fieldName, 'Expected strict semver tag format vX.Y.Z.');
  }
}
