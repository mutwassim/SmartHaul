import 'package:flutter/material.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'smart_haul_app_bar.dart';

/// Stands in for a feature that is scheduled for FYP 3.
class Fyp3Placeholder extends StatelessWidget {
  const Fyp3Placeholder({super.key, required this.featureKey});

  /// Localisation key of the feature's name.
  final String featureKey;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Center(
      child: Padding(
        padding: AppShapes.screenPadding,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              color: AppColors.saffronTint,
              borderRadius: AppShapes.roundedLarge,
              border: Border.all(color: AppColors.saffron),
            ),
            child: const Icon(Icons.schedule_rounded, size: 36, color: AppColors.ink),
          ),
          const SizedBox(height: 16),
          Text(l10n.translate(featureKey), style: AppTypography.titleLarge(), textAlign: TextAlign.center),
          const SizedBox(height: 8),
          Text(
            l10n.translate('coveredInFyp3'),
            style: AppTypography.bodyMedium(color: AppColors.textSecondary),
            textAlign: TextAlign.center,
          ),
        ]),
      ),
    );
  }
}

/// The placeholder as a full screen, for features opened with a push.
class Fyp3PlaceholderScreen extends StatelessWidget {
  const Fyp3PlaceholderScreen({super.key, required this.featureKey});

  final String featureKey;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: SmartHaulAppBar(title: AppLocalizations.of(context).translate(featureKey), showBackButton: true),
        body: SafeArea(child: Fyp3Placeholder(featureKey: featureKey)),
      );
}
