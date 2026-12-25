import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/money.dart';
import '../../common/utils/dispose_later.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/shipment_card.dart';
import '../../common/widgets/verification_banner.dart';
import '../../core/constants/freight_catalog.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/bid_model.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'load_detail_screen.dart';
import 'vehicle_screen.dart';
import '../../common/widgets/empty_state.dart';

/// Loads matched to the driver's vehicle, with filters, detail and bidding (FR-DR-1, FR-DR-3 to FR-DR-7).
class AvailableLoadsScreen extends StatefulWidget {
  const AvailableLoadsScreen({super.key});

  @override
  State<AvailableLoadsScreen> createState() => _AvailableLoadsScreenState();
}

class _AvailableLoadsScreenState extends State<AvailableLoadsScreen> {
  bool _wasVerified = false;

  @override
  void initState() {
    super.initState();
    _wasVerified = context.read<AuthProvider>().user?.isVerified ?? false;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final auth = context.read<AuthProvider>();
      if (!_wasVerified) {
        await auth.refreshProfile();
        if (!mounted) return;
        _wasVerified = auth.user?.isVerified ?? false;
      }
      // An unverified driver is refused by the server; explain instead of showing an error (FR-DR-1)
      if (_wasVerified) context.read<DriverProvider>().loadMatched();
    });
  }

  Future<void> _refreshVerificationAndLoads() async {
    final auth = context.read<AuthProvider>();
    await auth.refreshProfile();
    if (!mounted) return;
    if (auth.user?.isVerified ?? false) {
      await context.read<DriverProvider>().loadMatched();
    }
  }

  /// Opens the full load; choosing to bid there opens the same bid dialog (FR-DR-5).
  Future<void> _openDetail(ShipmentModel load, bool canBid) async {
    final bid = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => LoadDetailScreen(load: load, canBid: canBid)),
    );
    if (bid == true && mounted) await _bid(load, load.myBid);
  }

  /// Filters applied in the app over the full matched list (FR-DR-4).
  Future<void> _editFilters() async {
    final driver = context.read<DriverProvider>();
    final picked = await showModalBottomSheet<LoadFilter>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _FilterSheet(initial: driver.loadFilter),
    );
    if (picked != null) driver.setLoadFilter(picked);
  }

  Future<void> _bid(ShipmentModel load, BidModel? existing) async {
    final l10n = AppLocalizations.of(context);
    final driver = context.read<DriverProvider>();
    final fare = TextEditingController(text: existing?.amount.toStringAsFixed(0) ?? '');
    final hours = TextEditingController(text: '24');
    final formKey = GlobalKey<FormState>();

    // A bottom sheet keeps the bid within thumb reach and slides up from where the button is (DESIGN.md "Motion").
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(sheet).bottom),
        child: Form(
          key: formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                '${load.originCity} → ${load.destinationCity}',
                style: AppTypography.bodySmall(color: AppColors.textMeta, fontSize: 15),
              ),
              const SizedBox(height: 4),
              Text(
                existing == null ? l10n.translate('placeBid') : l10n.translate('reviseBid'),
                style: AppTypography.headlineLarge(),
              ),
              const SizedBox(height: 20),
              TextFormField(
                controller: fare,
                autofocus: true,
                keyboardType: TextInputType.number,
                style: AppTypography.headlineMedium(fontWeight: FontWeight.w800),
                decoration: InputDecoration(labelText: '${l10n.translate('yourFare')} (${AppConstants.currency})'),
                validator: (v) => (double.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: hours,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: l10n.translate('deliveryHours')),
                validator: (v) => (int.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
              ),
              const SizedBox(height: 20),
              Row(children: [
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(0, AppShapes.dominantActionHeight)),
                    onPressed: () => Navigator.of(sheet).pop(false),
                    child: Text(l10n.translate('cancel')),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  flex: 2,
                  child: FilledButton(
                    onPressed: () {
                      if (formKey.currentState!.validate()) Navigator.of(sheet).pop(true);
                    },
                    child: Text(l10n.translate('submit')),
                  ),
                ),
              ]),
            ],
          ),
        ),
      ),
    );
    final amount = double.tryParse(fare.text) ?? 0;
    final eta = DateTime.now().add(Duration(hours: int.tryParse(hours.text) ?? 24));
    disposeLater([fare, hours]);
    if (confirmed != true) return;

    if (existing != null) {
      await driver.reviseBid(existing.id, fare: amount, estimatedDelivery: eta);
    } else {
      await driver.submitBid(
        shipmentId: load.id,
        fare: amount,
        estimatedDelivery: eta,
        vehicleId: driver.vehicle?.id,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final driver = context.watch<DriverProvider>();
    final verified = context.watch<AuthProvider>().user?.isVerified ?? false;

    if (verified && !_wasVerified) {
      _wasVerified = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) context.read<DriverProvider>().loadMatched();
      });
    } else if (!verified && _wasVerified) {
      _wasVerified = false;
    }

    if (!verified) {
      return RefreshIndicator(
        color: AppColors.ink,
        onRefresh: _refreshVerificationAndLoads,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: AppShapes.screenPadding,
          children: [
            const VerificationBanner(),
            _InfoCard(
              icon: Icons.lock_outline_rounded,
              message: l10n.translate('verifyToBid'),
              action: FilledButton(onPressed: null, child: Text(l10n.translate('placeBid'))),
            ),
          ],
        ),
      );
    }

    if (driver.vehicle == null && !driver.isLoading) {
      return ListView(padding: AppShapes.screenPadding, children: [
        _InfoCard(
          icon: Icons.local_shipping_outlined,
          message: l10n.translate('addVehicleFirst'),
          action: FilledButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const VehicleScreen())),
            child: Text(l10n.translate('addVehicle')),
          ),
        ),
      ]);
    }

    final filter = driver.loadFilter;
    final activeFilters = [
      filter.pickup.isNotEmpty,
      filter.dropoff.isNotEmpty,
      filter.cargoType.isNotEmpty,
      filter.vehicleType.isNotEmpty,
      filter.deliverBy != null,
    ].where((on) => on).length;

    return RefreshIndicator(
      color: AppColors.ink,
      onRefresh: driver.loadMatched,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          if (driver.error != null) ErrorBanner(message: driver.error!, onRetry: driver.loadMatched),
          Row(children: [
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.ink,
                foregroundColor: Colors.white,
                minimumSize: const Size(0, 48),
                shape: const StadiumBorder(),
                textStyle: AppTypography.labelLarge(),
              ),
              icon: const Icon(Icons.tune_rounded, size: 20),
              label: Text(activeFilters == 0
                  ? l10n.translate('filters')
                  : '${l10n.translate('filters')} · $activeFilters'),
              onPressed: _editFilters,
            ),
            const SizedBox(width: 8),
            if (!filter.isEmpty)
              TextButton(
                onPressed: () => driver.setLoadFilter(const LoadFilter()),
                child: Text(l10n.translate('clearFilters')),
              ),
          ]),
          const SizedBox(height: 12),
          if (driver.isLoading && driver.matched.isEmpty) ...const [_LoadingCard(), _LoadingCard()],
          if (driver.matched.isEmpty && !driver.isLoading)
            Center(child: EmptyState(image: 'empty-loads.png', message: l10n.translate('noMatchingLoads'))),
          if (driver.matched.isNotEmpty && driver.filteredMatched.isEmpty)
            _InfoCard(
              icon: Icons.search_off_rounded,
              message: l10n.translate('noLoadsForFilter'),
              action: OutlinedButton(
                onPressed: () => driver.setLoadFilter(const LoadFilter()),
                child: Text(l10n.translate('clearFilters')),
              ),
            ),
          for (final load in driver.filteredMatched)
            ShipmentCard(
              shipment: load,
              onTap: () => _openDetail(load, verified),
              footer: _BidFooter(
                bid: load.myBid,
                busy: driver.isLoading,
                onBid: () => _bid(load, load.myBid),
                onWithdraw: load.myBid == null ? null : () => driver.withdrawBid(load.myBid!.id),
              ),
            ),
        ],
      ),
    );
  }
}

/// A calm message card for empty and blocked states, with an optional next step.
class _InfoCard extends StatelessWidget {
  const _InfoCard({required this.icon, required this.message, this.action});

  final IconData icon;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      decoration: BoxDecoration(color: AppColors.card, borderRadius: AppShapes.roundedLarge),
      child: Column(children: [
        Container(
          width: 56,
          height: 56,
          decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: BorderRadius.circular(18)),
          child: Icon(icon, color: AppColors.ink, size: 28),
        ),
        const SizedBox(height: 14),
        Text(message, textAlign: TextAlign.center, style: AppTypography.bodyLarge(color: AppColors.ink)),
        if (action != null) ...[const SizedBox(height: 16), SizedBox(width: double.infinity, child: action!)],
      ]),
    );
  }
}

/// Placeholder card shown while loads arrive.
class _LoadingCard extends StatelessWidget {
  const _LoadingCard();

  @override
  Widget build(BuildContext context) {
    Widget bar(double width, double height) => Container(
          width: width,
          height: height,
          decoration: BoxDecoration(color: AppColors.soft, borderRadius: BorderRadius.circular(10)),
        );
    return ExcludeSemantics(
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: AppShapes.cardPadding,
        decoration: BoxDecoration(color: AppColors.card, borderRadius: AppShapes.roundedLarge),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          bar(90, 14),
          const SizedBox(height: 16),
          bar(220, 22),
          const SizedBox(height: 14),
          bar(180, 30),
          const SizedBox(height: 16),
          bar(double.infinity, 56),
        ]),
      ),
    );
  }
}

/// Pickup, drop-off, cargo type, vehicle and deliver-by filters (FR-DR-4).
class _FilterSheet extends StatefulWidget {
  const _FilterSheet({required this.initial});

  final LoadFilter initial;

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  late final TextEditingController _pickup = TextEditingController(text: widget.initial.pickup);
  late final TextEditingController _dropoff = TextEditingController(text: widget.initial.dropoff);
  late String _cargo = widget.initial.cargoType;
  late String _vehicle = widget.initial.vehicleType;
  late DateTime? _deliverBy = widget.initial.deliverBy;

  /// Every cargo type any vehicle in the catalogue can carry.
  static List<String> get _cargoTypes =>
      ({for (final v in FreightCatalog.vehicles) ...v.compatibleCargos}.toList()..sort());

  @override
  void dispose() {
    _pickup.dispose();
    _dropoff.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(l10n.translate('filters'), style: AppTypography.titleMedium()),
          const SizedBox(height: 12),
          TextField(controller: _pickup, decoration: InputDecoration(labelText: l10n.translate('pickupCity'))),
          const SizedBox(height: 12),
          TextField(controller: _dropoff, decoration: InputDecoration(labelText: l10n.translate('dropoffCity'))),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _cargo,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.translate('cargoType')),
            items: [
              DropdownMenuItem(value: '', child: Text(l10n.translate('any'))),
              for (final c in _cargoTypes) DropdownMenuItem(value: c, child: Text(FreightCatalog.cargoLabel(c))),
            ],
            onChanged: (v) => setState(() => _cargo = v ?? ''),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _vehicle,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.translate('vehicleRequired')),
            items: [
              DropdownMenuItem(value: '', child: Text(l10n.translate('any'))),
              for (final v in FreightCatalog.vehicles)
                DropdownMenuItem(value: v.code, child: Text(v.label, overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => setState(() => _vehicle = v ?? ''),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            icon: const Icon(Icons.event),
            label: Text(_deliverBy == null
                ? l10n.translate('deliverBy')
                : '${l10n.translate('deliverBy')}: ${_deliverBy!.toIso8601String().substring(0, 10)}'),
            onPressed: () async {
              final now = DateTime.now();
              final picked = await showDatePicker(
                context: context,
                initialDate: _deliverBy ?? now,
                firstDate: now.subtract(const Duration(days: 1)),
                lastDate: now.add(const Duration(days: 365)),
              );
              if (picked != null) setState(() => _deliverBy = picked);
            },
          ),
          const SizedBox(height: 16),
          Row(children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => Navigator.of(context).pop(const LoadFilter()),
                child: Text(l10n.translate('clearFilters')),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: FilledButton(
                onPressed: () => Navigator.of(context).pop(LoadFilter(
                  pickup: _pickup.text.trim(),
                  dropoff: _dropoff.text.trim(),
                  cargoType: _cargo,
                  vehicleType: _vehicle,
                  deliverBy: _deliverBy,
                )),
                child: Text(l10n.translate('applyFilters')),
              ),
            ),
          ]),
        ]),
      ),
    );
  }
}

class _BidFooter extends StatelessWidget {
  const _BidFooter({required this.bid, required this.busy, required this.onBid, this.onWithdraw});

  final BidModel? bid;
  final bool busy;
  final VoidCallback onBid;
  final VoidCallback? onWithdraw;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final mine = bid;
    if (mine != null && mine.status == 'EXPIRED') {
      return Text(l10n.translate('bidExpired'), style: AppTypography.labelLarge(color: AppColors.error));
    }
    if (mine == null) {
      return SizedBox(
        width: double.infinity,
        child: FilledButton.icon(
          onPressed: busy ? null : onBid,
          icon: const Icon(Icons.gavel_rounded, size: 20),
          label: Text(l10n.translate('placeBid'), maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.page,
        borderRadius: AppShapes.roundedMedium,
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              const Icon(Icons.local_offer_outlined, size: 16, color: AppColors.textMeta),
              const SizedBox(width: 6),
              Text(
                l10n.translate('yourBid'),
                style: AppTypography.labelMedium(color: AppColors.textMeta),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerEnd,
                  child: Text(
                    money(mine.amount),
                    maxLines: 1,
                    softWrap: false,
                    style: AppTypography.headlineSmall(fontSize: 22).copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              if (onWithdraw != null) ...[
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      backgroundColor: AppColors.card,
                      foregroundColor: AppColors.error,
                      side: const BorderSide(color: AppColors.line),
                      minimumSize: const Size(0, 46),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                    ),
                    onPressed: busy ? null : onWithdraw,
                    child: Text(
                      l10n.translate('withdraw'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.ink,
                    foregroundColor: Colors.white,
                    minimumSize: const Size(0, 46),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                  ),
                  onPressed: busy ? null : onBid,
                  icon: const Icon(Icons.edit_rounded, size: 18),
                  label: Text(
                    l10n.translate('reviseBid'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
