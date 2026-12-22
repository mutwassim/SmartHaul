import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/dispose_later.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/shipment_card.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_shapes.dart';
import 'bids_comparison_screen.dart';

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

  Future<String?> _ask(BuildContext context, String title, String label) async {
    final l10n = AppLocalizations.of(context);
    final controller = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(title),
        content: TextField(controller: controller, maxLines: 3, decoration: InputDecoration(labelText: label)),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
        ],
      ),
    );
    final text = controller.text.trim();
    disposeLater([controller]);
    return confirmed == true && text.isNotEmpty ? text : null;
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
          content: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 1; i <= 5; i++)
              IconButton(
                icon: Icon(i <= score ? Icons.star : Icons.star_border, color: Colors.amber),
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
            DropdownButton<String>(
              value: category,
              isExpanded: true,
              items: [for (final c in _complaintCategories) DropdownMenuItem(value: c, child: Text(l10n.translate('complaint_$c')))],
              onChanged: (c) => setState(() => category = c!),
            ),
            TextField(controller: description, maxLines: 3, decoration: InputDecoration(labelText: l10n.translate('complaintDescription'))),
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

    if (s.isDraft) return [button('publishDraft', () => cargo.publishDraft(s.id))];
    switch (s.status) {
      case ShipmentStatus.pending:
        return [
          button('compareBids', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => BidsComparisonScreen(shipmentId: s.id)))),
          button('cancelShipment', () async {
            final reason = await _ask(context, l10n.translate('cancelShipment'), l10n.translate('cancelReason'));
            if (reason != null) await cargo.cancel(s.id, reason);
          }),
        ];
      case ShipmentStatus.assigned:
        return [
          button('driverNoShow', () async {
            final reason = await _ask(context, l10n.translate('driverNoShow'), l10n.translate('noShowNote'));
            await cargo.flagNoShow(s.id, reason: reason);
          }),
          button('cancelShipment', () async {
            final reason = await _ask(context, l10n.translate('cancelShipment'), l10n.translate('cancelReason'));
            if (reason != null) await cargo.cancel(s.id, reason);
          }),
        ];
      case ShipmentStatus.delivered:
        return [button('confirmDelivery', () => cargo.confirmDelivery(s.id)), button('raiseComplaint', () => _complain(context, s))];
      case ShipmentStatus.completed:
        return [
          button('rateDriver', () => _rate(context, s)),
          button('repeatShipment', () => cargo.repeat(s.id)),
          button('raiseComplaint', () => _complain(context, s)),
        ];
      default:
        return const [];
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cargo = context.watch<CargoProvider>();

    return RefreshIndicator(
      onRefresh: cargo.load,
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          if (cargo.error != null) ErrorBanner(message: cargo.error!, onRetry: cargo.load),
          if (cargo.shipments.isEmpty && !cargo.isLoading)
            Padding(padding: const EdgeInsets.all(24), child: Center(child: Text(l10n.translate('noShipmentsYet')))),
          for (final shipment in cargo.shipments)
            ShipmentCard(
              shipment: shipment,
              footer: Wrap(alignment: WrapAlignment.end, children: _actions(context, shipment, cargo)),
            ),
        ],
      ),
    );
  }
}
