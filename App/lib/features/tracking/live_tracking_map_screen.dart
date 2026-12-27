import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/state/driver_provider.dart';
import '../../core/state/tracking_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import '../../common/widgets/empty_state.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/status_pill.dart';

/// Live tracking. The owner follows the booked driver (FR-RT-1, FR-RT-7,
/// FR-RT-8); the driver sees the trip being shared (FR-DR-12).
class LiveTrackingMapScreen extends StatefulWidget {
  const LiveTrackingMapScreen({super.key});

  @override
  State<LiveTrackingMapScreen> createState() => _LiveTrackingMapScreenState();
}

class _LiveTrackingMapScreenState extends State<LiveTrackingMapScreen> {
  String? _watching;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final auth = context.read<AuthProvider>();
    if (auth.role != UserRole.cargoOwner) return;
    final shipment = context.watch<CargoProvider>().inProgress;
    if (shipment?.id == _watching) return;
    _watching = shipment?.id;
    final tracking = context.read<TrackingProvider>();
    if (shipment == null) {
      tracking.stopWatching();
    } else {
      final token = auth.token;
      if (token != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) => tracking.watch(shipment.id, token, tripId: shipment.tripId));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isOwner = context.watch<AuthProvider>().role == UserRole.cargoOwner;
    final ShipmentModel? shipment =
        isOwner ? context.watch<CargoProvider>().inProgress : context.watch<DriverProvider>().activeTrip;

    if (shipment == null) {
      return Center(
        child: SingleChildScrollView(
          child: EmptyState(image: 'empty-history.png', message: l10n.translate('nothingToTrack')),
        ),
      );
    }

    return ListView(
      padding: AppShapes.screenPadding,
      children: [
        Container(
          padding: AppShapes.cardPadding,
          decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedLarge),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            // The status moves below the number when both do not fit side by side
            SizedBox(
              width: double.infinity,
              child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 6, children: [
                Text(
                  shipment.trackingNumber,
                  style: AppTypography.telematicCode(color: AppColors.saffron, fontSize: 16, fontWeight: FontWeight.w700),
                ),
                StatusPill(status: shipment.status),
              ]),
            ),
            const SizedBox(height: 12),
            Text(
              '${shipment.originCity} → ${shipment.destinationCity}',
              style: AppTypography.headlineMedium(color: Colors.white, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: AppShapes.roundedPill,
              child: LinearProgressIndicator(
                value: shipment.progressPercentage,
                color: AppColors.saffron,
                backgroundColor: AppColors.inkSoft,
                minHeight: 10,
              ),
            ),
          ]),
        ),
        const SizedBox(height: 12),
        isOwner ? const _OwnerLive() : const _DriverSharing(),
      ],
    );
  }
}

class _OwnerLive extends StatelessWidget {
  const _OwnerLive();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final tracking = context.watch<TrackingProvider>();
    final snapshot = tracking.snapshot;

    if (tracking.error != null) return ErrorBanner(message: tracking.error!);
    if (snapshot == null) {
      return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
    }

    final hasPosition = tracking.latitude != null && tracking.longitude != null;
    final interrupted = snapshot.isInterrupted || !tracking.isLive;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (interrupted) ErrorBanner(message: l10n.translate('trackingUnavailable')),
      if (!hasPosition)
        InfoNote(icon: Icons.schedule_rounded, message: l10n.translate('noPositionYet'))
      else
        SectionCard(children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: interrupted
                ? TonePill(
                    background: AppColors.neutralBg,
                    foreground: AppColors.neutralFg,
                    icon: Icons.history_rounded,
                    label: l10n.translate('trackLastKnown'),
                  )
                : TonePill(
                    background: AppColors.greenBg,
                    foreground: AppColors.greenFg,
                    icon: Icons.sensors_rounded,
                    label: l10n.translate('trackLive'),
                  ),
          ),
          const SizedBox(height: 8),
          FactRow(
            icon: Icons.route_rounded,
            label: l10n.translate('trackDistanceLeft'),
            value: '${tracking.remainingDistanceKm.toStringAsFixed(0)} km',
          ),
          FactRow(
            icon: Icons.schedule_rounded,
            label: l10n.translate('trackTimeLeft'),
            value: '${tracking.estimatedArrivalMinutes ~/ 60} h ${tracking.estimatedArrivalMinutes % 60} min',
          ),
          FactRow(
            icon: Icons.my_location_rounded,
            label: l10n.translate('trackPosition'),
            value: '${tracking.latitude!.toStringAsFixed(5)}, ${tracking.longitude!.toStringAsFixed(5)}',
          ),
        ]),
    ]);
  }
}

class _DriverSharing extends StatelessWidget {
  const _DriverSharing();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final sharing = context.watch<DriverProvider>().locationProblem == null;
    return InfoNote(
      icon: sharing ? Icons.my_location_rounded : Icons.location_disabled_rounded,
      message: l10n.translate(sharing ? 'sharingLocation' : 'locationPermissionDenied'),
      background: sharing ? AppColors.greenBg : AppColors.redBg,
      foreground: sharing ? AppColors.greenFg : AppColors.redFg,
    );
  }
}
