import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/money.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/verification_banner.dart';
import '../../common/widgets/shipment_card.dart';
import '../../core/constants/freight_catalog.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/services/availability_reporter.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import '../../common/widgets/fyp3_placeholder.dart';
import 'vehicle_screen.dart';

/// Driver dashboard: vehicle and availability, earnings, penalties and the
/// active trip (FR-DR-2, FR-DR-8, FR-DR-15, FR-DR-16).
class DriverHomeScreen extends StatelessWidget {
  const DriverHomeScreen({super.key});

  static String _day(DateTime d) => d.toIso8601String().substring(0, 10);

  static String _fleetName(Map<String, dynamic> invitation) {
    final owner = invitation['fleetOwner'];
    if (owner is! Map) return '';
    return '${owner['businessName'] ?? owner['name'] ?? ''}';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isUrdu = context.watch<AppStateProvider>().isUrdu;
    final user = context.watch<AuthProvider>().user;
    final driver = context.watch<DriverProvider>();
    final vehicle = driver.vehicle;
    final trip = driver.activeTrip;
    final earnings = driver.earnings;
    final penalties = driver.penalties;

    return RefreshIndicator(
      onRefresh: () async {
        await Future.wait([
          context.read<AuthProvider>().refreshProfile(),
          driver.loadHome(),
        ]);
      },
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          Row(children: [
            Flexible(
              child: Text(user?.fullName ?? '',
                  style: isUrdu ? AppTypography.urduHeadlineLarge() : AppTypography.headlineLarge(),
                  overflow: TextOverflow.ellipsis),
            ),
            if (user?.isVerified ?? false) ...[
              const SizedBox(width: 6),
              const Icon(Icons.verified, size: 18, color: AppColors.secondary),
            ],
          ]),
          const SizedBox(height: 12),
          const VerificationBanner(),
          if (driver.error != null) ErrorBanner(message: driver.error!, onRetry: driver.loadHome),
          if (driver.pendingUpdates > 0)
            ErrorBanner(
              message: '${driver.pendingUpdates} ${l10n.translate('updatesWaiting')}',
              onRetry: driver.syncQueued,
            ),
          if (driver.locationProblem != null)
            ErrorBanner(
              message: l10n.translate(driver.locationProblem == LocationStartResult.serviceOff
                  ? 'locationServiceOff'
                  : 'locationPermissionDenied'),
            ),
          // The one thing to do next comes first: the active trip, or else the loads waiting for a bid.
          if (driver.isLoading && trip == null && vehicle == null)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (trip != null) ...[
            Text(l10n.translate('activeAssignment'), style: AppTypography.titleLarge().copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            ShipmentCard(
              shipment: trip,
              // Running the trip is scheduled for FYP 3
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const Fyp3PlaceholderScreen(featureKey: 'feature_tripExecution')),
              ),
              footer: Row(children: [
                Text(l10n.translate('openTrip'), style: AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(width: 6),
                const Icon(Icons.arrow_forward_rounded, size: 20, color: AppColors.ink),
              ]),
            ),
          ] else
            _LoadsCard(
              title: l10n.translate('availableLoads'),
              count: driver.matched.length,
              onTap: () => context.read<AppStateProvider>().setNavIndex(1),
            ),
          const SizedBox(height: 16),
          _Panel(
            child: SwitchListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              secondary: _IconBubble(
                icon: driver.isAcceptingBids ? Icons.wifi_tethering_rounded : Icons.wifi_tethering_off_rounded,
                active: driver.isAcceptingBids,
              ),
              title: Text(l10n.translate('acceptingBids'), style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800)),
              subtitle: Text(
                l10n.translate(driver.isAcceptingBids ? 'acceptingBidsOn' : 'acceptingBidsOff'),
                style: AppTypography.bodyMedium(color: AppColors.textBody),
              ),
              value: driver.isAcceptingBids,
              onChanged: driver.isLoading ? null : driver.setAcceptingBids,
            ),
          ),
          for (final invitation in driver.invitations)
            _Panel(
              tint: true,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    const _IconBubble(icon: Icons.group_add_rounded, active: true),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text('${l10n.translate('fleetInvitation')}: ${_fleetName(invitation)}',
                          style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800)),
                    ),
                  ]),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: driver.isLoading ? null : () => driver.answerInvitation('${invitation['id']}', accept: false),
                        child: Text(l10n.translate('decline')),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton(
                        onPressed: driver.isLoading ? null : () => driver.answerInvitation('${invitation['id']}', accept: true),
                        child: Text(l10n.translate('accept')),
                      ),
                    ),
                  ]),
                ]),
              ),
            ),
          _Panel(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              leading: const _IconBubble(icon: Icons.local_shipping_rounded, active: false),
              title: Text(
                vehicle == null
                    ? l10n.translate('addVehicle')
                    : '${FreightCatalog.vehicleLabel(vehicle.vehicleType)} · ${vehicle.ratedCapacity} MT',
                style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800),
              ),
              subtitle: vehicle == null
                  ? null
                  : Text(vehicle.isAvailable ? l10n.translate('available') : l10n.translate('onBreak'),
                      style: AppTypography.bodyMedium(color: AppColors.textBody)),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const VehicleScreen())),
            ),
          ),
          const SizedBox(height: 8),
          // Earnings over a chosen period
          Container(
            padding: const EdgeInsets.fromLTRB(18, 14, 10, 18),
            decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedLarge),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(
                  child: Text(
                    driver.earningsFrom == null
                        ? l10n.translate('earningsAllTime')
                        : '${l10n.translate('earningsPeriod')}: ${_day(driver.earningsFrom!)} – ${_day(driver.earningsTo ?? driver.earningsFrom!)}',
                    style: AppTypography.labelLarge(color: Colors.white).copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                TextButton(
                  style: TextButton.styleFrom(foregroundColor: AppColors.saffron),
                  onPressed: driver.isLoading
                      ? null
                      : () async {
                          final now = DateTime.now();
                          final range = await showDateRangePicker(
                            context: context,
                            firstDate: DateTime(now.year - 5),
                            lastDate: now,
                          );
                          if (range != null) await driver.loadEarnings(from: range.start, to: range.end);
                        },
                  child: Text(l10n.translate('choosePeriod')),
                ),
                if (driver.earningsFrom != null)
                  TextButton(
                    style: TextButton.styleFrom(foregroundColor: AppColors.saffron),
                    onPressed: driver.isLoading ? null : () => driver.loadEarnings(),
                    child: Text(l10n.translate('allTime')),
                  ),
              ]),
              if (earnings != null) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: _Stat(label: l10n.translate('completedTrips'), value: '${earnings.completedTrips}')),
                  const SizedBox(width: 8),
                  Expanded(child: _Stat(label: l10n.translate('totalEarned'), value: money(earnings.totalEarned))),
                  const SizedBox(width: 8),
                  Expanded(child: _Stat(label: l10n.translate('pendingSettlement'), value: money(earnings.pendingSettlement))),
                ]),
              ],
            ]),
          ),
          if (penalties != null) ...[
            const SizedBox(height: 10),
            Row(children: [
              Icon(Icons.report_gmailerrorred_rounded,
                  size: 20, color: penalties.activeThisMonth > 0 ? AppColors.error : AppColors.textMeta),
              const SizedBox(width: 6),
              Expanded(
                child: Text('${l10n.translate('penaltiesThisMonth')}: ${penalties.activeThisMonth} / ${penalties.limit}',
                    style: AppTypography.bodyMedium(color: penalties.activeThisMonth > 0 ? AppColors.error : AppColors.textBody)),
              ),
            ]),
          ],
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}

/// White rounded panel used for the settings-like rows on the home screen.
class _Panel extends StatelessWidget {
  const _Panel({required this.child, this.tint = false});

  final Widget child;
  final bool tint;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(
          color: tint ? AppColors.saffronTint : AppColors.card,
          borderRadius: AppShapes.roundedLarge,
          border: Border.all(color: tint ? AppColors.saffron : AppColors.line, width: tint ? 2 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: Material(type: MaterialType.transparency, child: child),
      );
}

class _IconBubble extends StatelessWidget {
  const _IconBubble({required this.icon, required this.active});

  final IconData icon;
  final bool active;

  @override
  Widget build(BuildContext context) => Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          color: active ? AppColors.saffron : AppColors.soft,
          borderRadius: AppShapes.roundedMedium,
        ),
        child: Icon(icon, color: AppColors.ink, size: 24),
      );
}

/// Big saffron card that opens the available loads tab.
class _LoadsCard extends StatelessWidget {
  const _LoadsCard({required this.title, required this.count, required this.onTap});

  final String title;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: AppColors.saffron,
        borderRadius: AppShapes.roundedLarge,
        child: InkWell(
          borderRadius: AppShapes.roundedLarge,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Row(children: [
              Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedMedium),
                child: const Icon(Icons.search_rounded, color: AppColors.saffron, size: 30),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Text(title, style: AppTypography.titleLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
              ),
              Text('$count', style: AppTypography.headlineLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(width: 6),
              const Icon(Icons.arrow_forward_rounded, color: AppColors.ink),
            ]),
          ),
        ),
      );
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.inkSoft,
          borderRadius: AppShapes.roundedMedium,
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppTypography.labelSmall(color: const Color(0xFFD9D6CC))),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(value, style: AppTypography.titleMedium(color: Colors.white).copyWith(fontWeight: FontWeight.w800)),
          ),
        ]),
      );
}
