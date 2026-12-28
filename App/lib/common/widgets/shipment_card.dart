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
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: AppColors.card,
        borderRadius: AppShapes.roundedLarge,
        child: InkWell(
          borderRadius: AppShapes.roundedLarge,
          onTap: onTap,
          child: Padding(
            padding: AppShapes.cardPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // The status moves below the number when both do not fit side by side
                SizedBox(
                  width: double.infinity,
                  child: Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Text(
                        shipment.trackingNumber,
                        style: AppTypography.telematicCode(color: AppColors.textMeta),
                      ),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          if (shipment.isReturnLoad)
                            Container(
                              constraints: const BoxConstraints(minHeight: 30),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                              decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: AppShapes.roundedPill),
                              child: Text(
                                l10n.translate('returnLoad'),
                                style: AppTypography.labelMedium(color: AppColors.amberFg).copyWith(fontWeight: FontWeight.w700),
                              ),
                            ),
                          StatusPill(status: shipment.status),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Padding(
                      padding: EdgeInsets.only(top: 3),
                      child: Icon(Icons.route_rounded, size: 22, color: AppColors.ink),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        '${shipment.originCity} → ${shipment.destinationCity}',
                        style: AppTypography.titleLarge(fontSize: 21),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _Fact(shipment.cargoTitle),
                    _Fact('${shipment.weightTonnes} ${AppLocalizations.of(context).translate('tonneUnit')}'),
                    _Fact(shipment.vehicleRequired),
                  ],
                ),
                if (footer != null) ...[const SizedBox(height: 16), footer!],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    if (text.trim().isEmpty) return const SizedBox.shrink();
    return Container(
      constraints: const BoxConstraints(minHeight: 32),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: AppColors.soft, borderRadius: AppShapes.roundedSmall),
      child: Text(text, style: AppTypography.labelMedium(color: AppColors.ink)),
    );
  }
}
