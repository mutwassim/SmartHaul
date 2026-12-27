import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/fit_text.dart';
import '../../common/utils/dispose_later.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/services/navigation_launcher.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'proof_of_delivery_screen.dart';

/// The active trip: the five-step timeline, the one next status and, before
/// the cargo is loaded, cancellation with a reason (FR-DR-8, FR-DR-9).
class DriverTripProgressScreen extends StatelessWidget {
  const DriverTripProgressScreen({super.key});

  static const List<String> _stepKeys = [
    'stepReachedPickup',
    'stepCargoLoaded',
    'stepInTransit',
    'stepReachedDestination',
    'stepDelivered',
  ];

  static const Map<String, String> _nextLabelKey = {
    'REACHED_PICKUP': 'stepReachedPickup',
    'CARGO_LOADED': 'stepCargoLoaded',
    'IN_TRANSIT': 'stepInTransit',
    'REACHED_DESTINATION': 'stepReachedDestination',
    'DELIVERED': 'stepDelivered',
  };

  Future<void> _cancel(BuildContext context) async {
    final l10n = AppLocalizations.of(context);
    final driver = context.read<DriverProvider>();
    final reason = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('cancelTrip')),
        content: TextField(controller: reason, decoration: InputDecoration(label: FitText(l10n.translate('cancelReason')))),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('cancelTrip'))),
        ],
      ),
    );
    final text = reason.text.trim();
    disposeLater([reason]);
    if (confirmed != true || text.isEmpty) return;
    await driver.cancelTrip(text);
    if (context.mounted && driver.activeTrip == null) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final driver = context.watch<DriverProvider>();
    final trip = driver.activeTrip;
    final next = driver.nextStatus;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('activeAssignment'), showBackButton: true),
      body: SafeArea(
        child: trip == null
            ? Center(child: Text(l10n.translate('noActiveTrip')))
            : ListView(
                padding: AppShapes.screenPadding,
                children: [
                  // Trip summary
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedLarge),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: AppColors.saffron, borderRadius: AppShapes.roundedPill),
                        child: Text(trip.trackingNumber, style: AppTypography.labelMedium(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
                      ),
                      const SizedBox(height: 12),
                      Text('${trip.originCity} → ${trip.destinationCity}',
                          style: AppTypography.headlineMedium(color: Colors.white).copyWith(fontWeight: FontWeight.w800)),
                      const SizedBox(height: 4),
                      Text('${trip.cargoTitle} · ${trip.weightTonnes} MT', style: AppTypography.bodyMedium(color: const Color(0xFFD9D6CC))),
                    ]),
                  ),
                  const SizedBox(height: 16),
                  if (driver.error != null) ErrorBanner(message: driver.error!),
                  if (driver.pendingUpdates > 0)
                    ErrorBanner(message: '${driver.pendingUpdates} ${l10n.translate('updatesWaiting')}', onRetry: driver.syncQueued),
                  // Five-step timeline
                  Container(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                    decoration: BoxDecoration(
                      color: AppColors.card,
                      borderRadius: AppShapes.roundedLarge,
                      border: Border.all(color: AppColors.line),
                    ),
                    child: Column(children: [
                      for (var i = 0; i < _stepKeys.length; i++)
                        _Step(
                          label: l10n.translate(_stepKeys[i]),
                          done: i <= trip.activeMilestoneIndex,
                          current: i == trip.activeMilestoneIndex + 1,
                          last: i == _stepKeys.length - 1,
                        ),
                    ]),
                  ),
                  const SizedBox(height: 16),
                  if (next != null)
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                        textStyle: AppTypography.label(fontSize: 17, fontWeight: FontWeight.w800),
                      ),
                      onPressed: driver.isLoading
                          ? null
                          : () {
                              // Delivered needs the proof photographs first (FR-DR-14).
                              if (trip.status == ShipmentStatus.atDestination) {
                                Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProofOfDeliveryScreen()));
                              } else {
                                driver.advance();
                              }
                            },
                      child: Text(l10n.translate(_nextLabelKey[next]!)),
                    ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(double.infinity, 52)),
                    icon: const Icon(Icons.navigation_rounded),
                    label: Text(l10n.translate(trip.status == ShipmentStatus.assigned ? 'navigateToPickup' : 'navigateToDropoff')),
                    onPressed: () async {
                      final toPickup = trip.status == ShipmentStatus.assigned;
                      final messenger = ScaffoldMessenger.of(context);
                      final opened = await NavigationLauncher.open(
                        toPickup ? trip.pickupLat : trip.dropoffLat,
                        toPickup ? trip.pickupLng : trip.dropoffLng,
                      );
                      if (!opened) messenger.showSnackBar(SnackBar(content: Text(l10n.translate('mapAppUnavailable'))));
                    },
                  ),
                  if (driver.canCancel)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: TextButton(
                        style: TextButton.styleFrom(foregroundColor: AppColors.error, minimumSize: const Size(double.infinity, 48)),
                        onPressed: driver.isLoading ? null : () => _cancel(context),
                        child: Text(l10n.translate('cancelTrip')),
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

/// One row of the trip timeline: a dot, a connecting line and the step name.
class _Step extends StatelessWidget {
  const _Step({required this.label, required this.done, required this.current, required this.last});

  final String label;
  final bool done;
  final bool current;
  final bool last;

  @override
  Widget build(BuildContext context) {
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Column(children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: done ? AppColors.ink : (current ? AppColors.saffron : AppColors.soft),
              border: current ? Border.all(color: AppColors.ink, width: 2) : null,
            ),
            child: done ? const Icon(Icons.check_rounded, size: 18, color: AppColors.saffron) : null,
          ),
          if (!last)
            Expanded(
              child: Container(width: 3, margin: const EdgeInsets.symmetric(vertical: 2), color: done ? AppColors.ink : AppColors.line),
            ),
        ]),
        const SizedBox(width: 14),
        Expanded(
          child: Padding(
            padding: EdgeInsets.only(top: 4, bottom: last ? 8 : 20),
            child: Text(
              label,
              style: AppTypography.titleMedium(color: done || current ? AppColors.ink : AppColors.textMeta)
                  .copyWith(fontWeight: done || current ? FontWeight.w800 : FontWeight.w600),
            ),
          ),
        ),
      ]),
    );
  }
}
