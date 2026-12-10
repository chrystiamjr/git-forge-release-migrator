import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gfrm_gui/src/core/widgets/atoms/gfrm_button.dart';

import 'package:gfrm_gui/src/features/new_migration/presentation/molecules/new_migration_section_card.dart';
import 'package:gfrm_gui/src/theme/gfrm_app_theme.dart';

final class MatchingTagsPreviewSection extends StatelessWidget {
  const MatchingTagsPreviewSection({required this.tags, required this.onRetry, super.key});

  final AsyncValue<List<String>> tags;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final unit = GfrmAppTheme.unit;

    return NewMigrationSectionCard(
      title: 'Matching tag preview',
      child: tags.when(
        loading: () => const Text('Loading source releases…'),
        error: (_, _) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Could not load source releases.'),
            SizedBox(height: unit.s2),
            GfrmButton(label: 'Try again', onPressed: onRetry, isSecondary: true),
          ],
        ),
        data: (List<String> values) => values.isEmpty
            ? const Text('No matching release tags.')
            : Wrap(
                spacing: unit.s2,
                runSpacing: unit.s2,
                children: values.map((String tag) => Chip(label: Text(tag))).toList(growable: false),
              ),
      ),
    );
  }
}
