import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/error_banner.dart';
import '../../common/widgets/verification_banner.dart';
import '../../common/widgets/shipment_card.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/state/payment_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'bids_comparison_screen.dart';
import 'create_shipment_screen.dart';
import '../../common/widgets/empty_state.dart';

/// Cargo owner dashboard: what is moving, what is waiting for bids, and what
/// has been recorded as paid (FR-CO-6, FR-CO-12, FR-PM-2).
class CargoHomeScreen extends StatelessWidget {
  const CargoHomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isUrdu = context.watch<AppStateProvider>().isUrdu;
    final user = context.watch<AuthProvider>().user;
    final cargo = context.watch<CargoProvider>();
    final payments = context.watch<PaymentProvider>();
    final moving = cargo.inProgress;
    final awaitingBids = cargo.shipments.where((s) => s.isOpenForBids).toList();
    final openBids = awaitingBids.fold<int>(0, (sum, s) => sum + s.bids.where((b) => b.status == 'ACTIVE').length);

    return RefreshIndicator(
      onRefresh: () async {
        await cargo.load();
        await payments.load();
      },
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          const VerificationBanner(),
          if (user?.isVerified ?? false)
            Row(children: [
              Text(l10n.translate('verifiedShipper'),
                  style: AppTypography.labelSmall(color: AppColors.secondary).copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(width: 4),
              const Icon(Icons.verified, color: AppColors.secondary, size: 14),
            ]),
          Text(
            user?.companyName ?? user?.fullName ?? '',
            style: isUrdu ? AppTypography.urduHeadlineLarge() : AppTypography.headlineLarge(),
          ),
          const SizedBox(height: 16),
          if (cargo.error != null) ErrorBanner(message: cargo.error!, onRetry: cargo.load),
          // The one main action on this screen
          Material(
            color: AppColors.saffron,
            borderRadius: AppShapes.roundedLarge,
            child: InkWell(
              borderRadius: AppShapes.roundedLarge,
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CreateShipmentScreen())),
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Row(children: [
                  Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedMedium),
                    child: const Icon(Icons.add_rounded, color: AppColors.saffron, size: 32),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Text(
                      l10n.translate('createNewShipment'),
                      style: AppTypography.titleLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  const Icon(Icons.arrow_forward_rounded, color: AppColors.ink),
                ]),
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(children: [
            Expanded(child: _Stat(label: l10n.translate('activeShipments'), value: '${cargo.active.length}')),
            const SizedBox(width: 12),
            Expanded(child: _Stat(label: l10n.translate('openBids'), value: '$openBids')),
          ]),
          const SizedBox(height: 16),
          if (cargo.isLoading && cargo.shipments.isEmpty)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
          if (moving != null) ...[
            Text(l10n.translate('trackLiveGps'), style: AppTypography.titleLarge().copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            ShipmentCard(
              shipment: moving,
              onTap: () => context.read<AppStateProvider>().setNavIndex(2),
              footer: _MovingFooter(shipment: moving),
            ),
          ],
          if (awaitingBids.isNotEmpty) ...[
            Text(l10n.translate('marketplaceBids'), style: AppTypography.titleLarge().copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            for (final shipment in awaitingBids)
              ShipmentCard(
                shipment: shipment,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => BidsComparisonScreen(shipmentId: shipment.id)),
                ),
                footer: Row(children: [
                  Text(
                    '${l10n.translate('compareBids')} (${shipment.bids.where((b) => b.status == 'ACTIVE').length})',
                    style: AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(width: 6),
                  const Icon(Icons.arrow_forward_rounded, size: 20, color: AppColors.ink),
                ]),
              ),
          ],
          if (!cargo.isLoading && cargo.shipments.isEmpty && cargo.error == null)
            Center(
              child: EmptyState(image: 'empty-history.png', message: l10n.translate('noShipmentsYet')),
            ),
          const SizedBox(height: 8),
          InkWell(
            borderRadius: AppShapes.roundedLarge,
            onTap: () => context.read<AppStateProvider>().setNavIndex(3),
            child: Container(
              padding: AppShapes.cardPadding,
              decoration: BoxDecoration(
                color: AppColors.ink,
                borderRadius: AppShapes.roundedLarge,
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(l10n.translate('nonCustodialLedger'), style: AppTypography.labelMedium(color: const Color(0xFFD9D6CC))),
                      const SizedBox(height: 4),
                      Text('${AppConstants.currencySymbol} ${payments.totalPaid.toStringAsFixed(0)} / ${payments.totalAgreed.toStringAsFixed(0)}',
                          style: AppTypography.headlineSmall(color: Colors.white).copyWith(fontWeight: FontWeight.w800)),
                    ]),
                  ),
                  Text(l10n.translate('viewStatements'), style: AppTypography.labelLarge(color: AppColors.saffron)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Container(
        padding: AppShapes.cardPadding,
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: AppShapes.roundedLarge,
          border: Border.all(color: AppColors.line),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppTypography.labelMedium(color: AppColors.textBody)),
          const SizedBox(height: 4),
          Text(value, style: AppTypography.headlineLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
        ]),
      );
}

class _MovingFooter extends StatelessWidget {
  const _MovingFooter({required this.shipment});

  final ShipmentModel shipment;

  @override
  Widget build(BuildContext context) {
    final driver = shipment.assignedDriver;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: LinearProgressIndicator(
          value: shipment.progressPercentage,
          minHeight: 8,
          color: AppColors.saffron,
          backgroundColor: AppColors.soft,
        ),
      ),
      const SizedBox(height: 8),
      Text(
        [if (driver != null) driver.fullName, if (shipment.status == ShipmentStatus.inTransit) shipment.expectedEta]
            .join(' · '),
        style: AppTypography.bodySmall(color: AppColors.textSecondary),
      ),
    ]);
  }
}
