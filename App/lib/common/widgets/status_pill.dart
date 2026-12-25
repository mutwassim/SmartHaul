import 'package:flutter/material.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';
import '../../core/theme/app_shapes.dart';

/// Shipment status as colour + icon + label (DESIGN.md "Status"). Colour is never the only signal.
class StatusPill extends StatelessWidget {
  final ShipmentStatus status;
  final String? customText;

  const StatusPill({
    super.key,
    required this.status,
    this.customText,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final (Color bg, Color fg, IconData icon, String key) = switch (status) {
      ShipmentStatus.pending => (AppColors.skyBg, AppColors.skyFg, Icons.schedule_rounded, 'history_pending'),
      ShipmentStatus.accepted ||
      ShipmentStatus.assigned =>
        (AppColors.blueBg, AppColors.blueFg, Icons.check_rounded, 'history_booked'),
      ShipmentStatus.atPickup => (AppColors.tealBg, AppColors.tealFg, Icons.place_rounded, 'stepReachedPickup'),
      ShipmentStatus.loaded => (AppColors.tealBg, AppColors.tealFg, Icons.inventory_2_rounded, 'stepCargoLoaded'),
      ShipmentStatus.inTransit =>
        (AppColors.orangeBg, AppColors.orangeFg, Icons.local_shipping_rounded, 'stepInTransit'),
      ShipmentStatus.atDestination =>
        (AppColors.tealBg, AppColors.tealFg, Icons.flag_rounded, 'stepReachedDestination'),
      ShipmentStatus.delivered =>
        (AppColors.greenBg, AppColors.greenFg, Icons.inventory_rounded, 'stepDelivered'),
      ShipmentStatus.completed =>
        (AppColors.greenBg, AppColors.greenFg, Icons.check_circle_rounded, 'history_completed'),
      ShipmentStatus.cancelled =>
        (AppColors.redBg, AppColors.redFg, Icons.cancel_rounded, 'history_cancelled'),
    };

    return TonePill(background: bg, foreground: fg, icon: icon, label: customText ?? l10n.translate(key));
  }
}

/// The pill itself, for statuses other than a shipment's (documents, payments, vehicles, accounts).
class TonePill extends StatelessWidget {
  const TonePill({
    super.key,
    required this.background,
    required this.foreground,
    required this.icon,
    required this.label,
  });

  final Color background;
  final Color foreground;
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minHeight: 30),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      decoration: BoxDecoration(color: background, borderRadius: AppShapes.roundedPill),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: foreground),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.labelMedium(color: foreground).copyWith(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}
