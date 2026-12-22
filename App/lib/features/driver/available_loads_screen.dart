import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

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

/// Loads matched to the driver's vehicle, with filters, detail and bidding (FR-DR-1, FR-DR-3 to FR-DR-7).
class AvailableLoadsScreen extends StatefulWidget {
  const AvailableLoadsScreen({super.key});

  @override
  State<AvailableLoadsScreen> createState() => _AvailableLoadsScreenState();
}

class _AvailableLoadsScreenState extends State<AvailableLoadsScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      // An unverified driver is refused by the server; explain instead of showing an error (FR-DR-1)
      if (context.read<AuthProvider>().user?.isVerified ?? false) context.read<DriverProvider>().loadMatched();
    });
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

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(existing == null ? l10n.translate('placeBid') : l10n.translate('reviseBid')),
        content: Form(
          key: formKey,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextFormField(
              controller: fare,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: '${l10n.translate('yourFare')} (${AppConstants.currency})'),
              validator: (v) => (double.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
            ),
            TextFormField(
              controller: hours,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: l10n.translate('deliveryHours')),
              validator: (v) => (int.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(
            onPressed: () {
              if (formKey.currentState!.validate()) Navigator.of(dialog).pop(true);
            },
            child: Text(l10n.translate('submit')),
          ),
        ],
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

    if (!verified) {
      return ListView(padding: AppShapes.screenPadding, children: [
        const VerificationBanner(),
        Padding(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            const Icon(Icons.lock_outline, size: 40, color: AppColors.textSecondary),
            const SizedBox(height: 12),
            Text(l10n.translate('verifyToBid'), textAlign: TextAlign.center, style: AppTypography.bodyMedium()),
            const SizedBox(height: 12),
            FilledButton(onPressed: null, child: Text(l10n.translate('placeBid'))),
          ]),
        ),
      ]);
    }

    if (driver.vehicle == null && !driver.isLoading) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(l10n.translate('addVehicleFirst'), textAlign: TextAlign.center),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const VehicleScreen())),
              child: Text(l10n.translate('addVehicle')),
            ),
          ]),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: driver.loadMatched,
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          if (driver.error != null) ErrorBanner(message: driver.error!, onRetry: driver.loadMatched),
          Row(children: [
            OutlinedButton.icon(
              icon: const Icon(Icons.filter_list),
              label: Text(l10n.translate('filters')),
              onPressed: _editFilters,
            ),
            const SizedBox(width: 8),
            if (!driver.loadFilter.isEmpty)
              TextButton(
                onPressed: () => driver.setLoadFilter(const LoadFilter()),
                child: Text(l10n.translate('clearFilters')),
              ),
          ]),
          if (driver.matched.isEmpty && !driver.isLoading)
            Padding(
              padding: const EdgeInsets.all(24),
              child: Center(child: Text(l10n.translate('noMatchingLoads'), style: AppTypography.bodyMedium())),
            ),
          if (driver.matched.isNotEmpty && driver.filteredMatched.isEmpty)
            Padding(
              padding: const EdgeInsets.all(24),
              child: Center(child: Text(l10n.translate('noLoadsForFilter'), style: AppTypography.bodyMedium())),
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
          TextField(controller: _pickup, decoration: InputDecoration(labelText: l10n.translate('pickupCity'), border: const OutlineInputBorder())),
          const SizedBox(height: 12),
          TextField(controller: _dropoff, decoration: InputDecoration(labelText: l10n.translate('dropoffCity'), border: const OutlineInputBorder())),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _cargo,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.translate('cargoType'), border: const OutlineInputBorder()),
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
            decoration: InputDecoration(labelText: l10n.translate('vehicleRequired'), border: const OutlineInputBorder()),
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
    return Row(children: [
      if (mine != null)
        Expanded(
          child: Text(
            '${l10n.translate('yourBid')}: ${AppConstants.currencySymbol} ${mine.amount.toStringAsFixed(0)}',
            style: AppTypography.labelLarge(color: AppColors.secondary),
          ),
        )
      else
        const Spacer(),
      if (onWithdraw != null) TextButton(onPressed: busy ? null : onWithdraw, child: Text(l10n.translate('withdraw'))),
      FilledButton(
        onPressed: busy ? null : onBid,
        child: Text(mine == null ? l10n.translate('placeBid') : l10n.translate('reviseBid')),
      ),
    ]);
  }
}
