import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/error_banner.dart';
import '../../common/widgets/route_map.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Everything a driver needs before quoting a fare: the eight shipment
/// details and the road route (FR-DR-5, FR-RT-3). Pops with true when the
/// driver chooses to bid, so the list's bid dialog is reused.
class LoadDetailScreen extends StatefulWidget {
  const LoadDetailScreen({super.key, required this.load, required this.canBid});

  /// The list entry, shown until the full record arrives.
  final ShipmentModel load;
  final bool canBid;

  @override
  State<LoadDetailScreen> createState() => _LoadDetailScreenState();
}

class _LoadDetailScreenState extends State<LoadDetailScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<DriverProvider>().openLoad(widget.load.id));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final driver = context.watch<DriverProvider>();
    final opened = driver.openedLoad;
    final load = opened != null && opened.id == widget.load.id ? opened : widget.load;
    final due = load.expectedDeliveryDate;

    Widget row(IconData icon, String label, String value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: AppColors.soft, borderRadius: AppShapes.roundedSmall),
              child: Icon(icon, size: 22, color: AppColors.ink),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: AppTypography.labelMedium(color: AppColors.textMeta)),
                Text(value, style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w700)),
              ]),
            ),
          ]),
        );

    final distance = load.totalDistanceKm > 0
        ? '${load.totalDistanceKm.toStringAsFixed(0)} km'
            '${load.isDistanceApproximate ? ' (${l10n.translate('approximate')})' : ''}'
        : '—';

    return Scaffold(
      appBar: SmartHaulAppBar(title: load.trackingNumber, showBackButton: true),
      body: SafeArea(
        child: ListView(
          padding: AppShapes.screenPadding,
          children: [
            if (driver.error != null) ErrorBanner(message: driver.error!),
            if (load.isReturnLoad)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: Chip(
                  avatar: const Icon(Icons.u_turn_left, size: 16),
                  label: Text(l10n.translate('returnLoad')),
                ),
              ),
            if (load.pickupLat != 0 && load.dropoffLat != 0)
              RouteMap(
                pickupLat: load.pickupLat,
                pickupLng: load.pickupLng,
                dropoffLat: load.dropoffLat,
                dropoffLng: load.dropoffLng,
                polyline: load.routePolyline,
              ),
            if (opened == null && driver.isLoading)
              const Padding(padding: EdgeInsets.all(8), child: LinearProgressIndicator()),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.card,
                borderRadius: AppShapes.roundedLarge,
                border: Border.all(color: AppColors.line),
              ),
              child: Column(children: [
            row(Icons.trip_origin, l10n.translate('pickupAddress'), load.pickupAddress.isEmpty ? load.originCity : load.pickupAddress),
            row(Icons.place, l10n.translate('dropoffAddress'), load.dropoffAddress.isEmpty ? load.destinationCity : load.dropoffAddress),
            row(Icons.category_outlined, l10n.translate('cargoType'), load.cargoTitle),
            row(Icons.scale_outlined, l10n.translate('weightTonnes'), '${load.weightTonnes} ${l10n.translate('tonneShort')}'),
            row(Icons.straighten, l10n.translate('cargoDimensions'),
                load.cargoDimensions.isEmpty ? l10n.translate('notGiven') : load.cargoDimensions),
            row(Icons.local_shipping_outlined, l10n.translate('vehicleRequired'), load.vehicleRequired),
            row(Icons.event, l10n.translate('expectedDelivery'), due == null ? '—' : due.toLocal().toIso8601String().substring(0, 10)),
            row(Icons.route, l10n.translate('roadDistance'), distance),
              ]),
            ),
            const SizedBox(height: 16),
            if (!widget.canBid)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Text(l10n.translate('verifyToBid'), style: AppTypography.bodyMedium(color: AppColors.error)),
              ),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
              ),
              onPressed: widget.canBid && load.isOpenForBids ? () => Navigator.of(context).pop(true) : null,
              icon: Icon(load.myBid == null ? Icons.gavel_rounded : Icons.edit_rounded, size: 20),
              label: Text(
                l10n.translate(load.myBid == null ? 'placeBid' : 'reviseBid'),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
