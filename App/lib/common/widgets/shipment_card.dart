import 'package:flutter/material.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'status_pill.dart';

/// One shipment as a tappable card: tracking number, route, cargo and status.
class ShipmentCard extends StatelessWidget {
  const ShipmentCard({super.key, required this.shipment, this.onTap, this.footer});

  final ShipmentModel shipment;
  final VoidCallback? onTap;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: AppColors.surfaceContainerLowest,
        borderRadius: AppShapes.roundedLarge,
        border: Border.all(color: AppColors.outlineVariant),
        boxShadow: AppColors.cardShadow,
      ),
      child: InkWell(
        borderRadius: AppShapes.roundedLarge,
        onTap: onTap,
        child: Padding(
          padding: AppShapes.cardPadding,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(shipment.trackingNumber, style: AppTypography.telematicCode(color: AppColors.primary)),
                  StatusPill(status: shipment.status),
                ],
              ),
              if (shipment.isReturnLoad) ...[
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: AppColors.secondaryContainer, borderRadius: AppShapes.roundedMedium),
                  child: Text(
                    AppLocalizations.of(context).translate('returnLoad'),
                    style: AppTypography.labelSmall(color: AppColors.secondary),
                  ),
                ),
              ],
              const SizedBox(height: 8),
              Text('${shipment.originCity} → ${shipment.destinationCity}', style: AppTypography.titleMedium()),
              const SizedBox(height: 2),
              Text(
                '${shipment.cargoTitle} · ${shipment.weightTonnes} MT · ${shipment.vehicleRequired}',
                style: AppTypography.bodySmall(color: AppColors.textSecondary),
              ),
              if (footer != null) ...[const SizedBox(height: 12), footer!],
            ],
          ),
        ),
      ),
    );
  }
}
