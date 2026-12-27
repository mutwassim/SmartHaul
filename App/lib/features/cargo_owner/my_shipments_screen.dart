import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/money.dart';
import '../../common/utils/dispose_later.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../common/widgets/shipment_card.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'bids_comparison_screen.dart';
import '../../common/widgets/empty_state.dart';

/// Every shipment the owner has, with the action that fits its state
/// (FR-CO-5, FR-CO-9 to FR-CO-17).
class MyShipmentsScreen extends StatelessWidget {
  const MyShipmentsScreen({super.key});

  static const List<String> _complaintCategories = [
    'NON_DELIVERY',
    'DAMAGED_OR_MISSING_CARGO',
    'DELAY',
    'PAYMENT_DISPUTE',
    'CONDUCT',
    'OTHER',
  ];

  /// [note] explains the consequence before the owner confirms (FR-CO-8).
  Future<String?> _ask(BuildContext context, String title, String label, {String? note}) async {
    final l10n = AppLocalizations.of(context);
    final controller = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(title),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (note != null) ...[Text(note), const SizedBox(height: 12)],
          TextField(controller: controller, maxLines: 3, decoration: InputDecoration(label: FitText(label))),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
        ],
      ),
    );
    final text = controller.text.trim();
    disposeLater([controller]);
    return confirmed == true ? text : null;
  }

  Future<void> _rate(BuildContext context, ShipmentModel shipment) async {
    final l10n = AppLocalizations.of(context);
    final cargo = context.read<CargoProvider>();
    var score = 5;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: Text(l10n.translate('rateDriver')),
          content: Wrap(alignment: WrapAlignment.center, children: [
            for (var i = 1; i <= 5; i++)
              IconButton(
                icon: Icon(i <= score ? Icons.star_rounded : Icons.star_border_rounded, size: 32, color: AppColors.amberFg),
                tooltip: '$i / 5',
                onPressed: () => setState(() => score = i),
              ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
            FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
          ],
        ),
      ),
    );
    if (confirmed == true) await cargo.rate(shipment.id, score);
  }

  Future<void> _complain(BuildContext context, ShipmentModel shipment) async {
    final l10n = AppLocalizations.of(context);
    final cargo = context.read<CargoProvider>();
    var category = _complaintCategories.first;
    final description = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: Text(l10n.translate('raiseComplaint')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField<String>(
              value: category,
              isExpanded: true,
              items: [for (final c in _complaintCategories) DropdownMenuItem(value: c, child: FitText(l10n.translate('complaint_$c')))],
              onChanged: (c) => setState(() => category = c!),
            ),
            const SizedBox(height: 12),
            TextField(controller: description, maxLines: 3, decoration: InputDecoration(label: FitText(l10n.translate('complaintDescription')))),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
            FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
          ],
        ),
      ),
    );
    final text = description.text.trim();
    disposeLater([description]);
    if (confirmed == true && text.isNotEmpty) {
      await cargo.complain(shipmentId: shipment.id, category: category, description: text);
    }
  }

  List<Widget> _actions(BuildContext context, ShipmentModel s, CargoProvider cargo) {
    final l10n = AppLocalizations.of(context);
    Widget button(String key, VoidCallback onPressed) =>
        TextButton(onPressed: cargo.isLoading ? null : onPressed, child: Text(l10n.translate(key)));
    // The step that moves this shipment on
    Widget mainButton(String key, VoidCallback onPressed) =>
        FilledButton(onPressed: cargo.isLoading ? null : onPressed, child: Text(l10n.translate(key)));

    if (s.isDraft) {
      return [
        mainButton('publishDraft', () async {
          final messenger = ScaffoldMessenger.of(context);
          if (!await cargo.publishDraft(s.id)) return;
          messenger.showSnackBar(SnackBar(
            content: Text(l10n.translate(cargo.noVehicleMatches ? 'publishedNoMatch' : 'shipmentPublished')),
          ));
        }),
      ];
    }
    switch (s.status) {
      case ShipmentStatus.pending:
        return [
          mainButton('compareBids', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => BidsComparisonScreen(shipmentId: s.id)))),
          button('cancelShipment', () async {
            final reason = await _ask(context, l10n.translate('cancelShipment'), l10n.translate('cancelReason'),
                note: l10n.translate('cancelPendingConsequence'));
            if (reason != null && reason.isNotEmpty) await cargo.cancel(s.id, reason);
          }),
        ];
      case ShipmentStatus.assigned:
        return [
          button('driverNoShow', () async {
            final reason = await _ask(context, l10n.translate('driverNoShow'), l10n.translate('noShowNote'));
            if (reason != null) await cargo.flagNoShow(s.id, reason: reason.isEmpty ? null : reason);
          }),
          button('cancelShipment', () async {
            final reason = await _ask(context, l10n.translate('cancelShipment'), l10n.translate('cancelReason'),
                note: l10n.translate('cancelBookedConsequence'));
            if (reason != null && reason.isNotEmpty) await cargo.cancel(s.id, reason);
          }),
        ];
      case ShipmentStatus.delivered:
        return [mainButton('confirmDelivery', () => cargo.confirmDelivery(s.id)), button('raiseComplaint', () => _complain(context, s))];
      case ShipmentStatus.completed:
        return [
          mainButton('rateDriver', () => _rate(context, s)),
          button('repeatShipment', () => cargo.repeat(s.id)),
          button('raiseComplaint', () => _complain(context, s)),
        ];
      default:
        return const [];
    }
  }

  /// The six history fields (FR-CO-18): route, carrier, fare and payment status; the card shows the shipment status.
  Widget _details(BuildContext context, ShipmentModel s) {
    final l10n = AppLocalizations.of(context);
    final payment = switch (s.paymentStatus) {
      'PARTIAL' => l10n.translate('paymentPartial'),
      'PAID' => l10n.translate('paymentRecordedPaid'),
      'PENDING' => l10n.translate('paymentPending'),
      _ => '—',
    };
    final carrier = s.carrierName == null
        ? l10n.translate('noCarrierYet')
        : '${s.carrierName} (${l10n.translate(s.carrierType == 'FLEET' ? 'bidderFleet' : 'bidderDriver')})';
    Widget line(IconData icon, String text) => Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 18, color: AppColors.textMeta),
            const SizedBox(width: 8),
            Expanded(child: Text(text, style: AppTypography.bodyMedium(color: AppColors.textBody))),
          ]),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      line(Icons.trip_origin, s.pickupAddress),
      line(Icons.place, s.dropoffAddress),
      line(Icons.local_shipping, carrier),
      line(Icons.payments_outlined,
          '${l10n.translate('agreedFare')}: ${s.agreedFare > 0 ? money(s.agreedFare) : '—'} · $payment'),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cargo = context.watch<CargoProvider>();
    final shown = cargo.history(cargo.historyFilter);

    return RefreshIndicator(
      onRefresh: cargo.load,
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          // History filters (FR-CO-18)
          Wrap(spacing: 8, runSpacing: 4, children: [
            for (final filter in HistoryFilter.values)
              ChoiceChip(
                label: Text(l10n.translate('history_${filter.name}')),
                selected: cargo.historyFilter == filter,
                onSelected: (_) => cargo.setHistoryFilter(filter),
              ),
          ]),
          const SizedBox(height: 8),
          if (cargo.error != null) ErrorBanner(message: cargo.error!, onRetry: cargo.load),
          if (cargo.shipments.isEmpty && !cargo.isLoading && cargo.error == null)
            Center(child: EmptyState(image: 'empty-history.png', message: l10n.translate('noShipmentsYet'))),
          if (cargo.shipments.isNotEmpty && shown.isEmpty && !cargo.isLoading)
            Center(child: EmptyState(image: 'empty-loads.png', message: l10n.translate('noShipmentsInFilter'))),
          if (cargo.shipments.isEmpty && cargo.isLoading)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
          for (final shipment in shown)
            ShipmentCard(
              shipment: shipment,
              footer: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _details(context, shipment),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: _actions(context, shipment, cargo),
                ),
              ]),
            ),
        ],
      ),
    );
  }
}
