import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/money.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/bid_model.dart';
import '../../core/models/shipment_model.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Compares the bids on one shipment and books the chosen carrier
/// (FR-CO-6, FR-CO-7, USE-9).
class BidsComparisonScreen extends StatefulWidget {
  const BidsComparisonScreen({super.key, required this.shipmentId});

  final String shipmentId;

  @override
  State<BidsComparisonScreen> createState() => _BidsComparisonScreenState();
}

class _BidsComparisonScreenState extends State<BidsComparisonScreen> {
  BidSort _sort = BidSort.fare;

  /// The bidder's rating summary, opened from their name (FR-CO-6).
  Future<void> _showRatings(BidModel bid) async {
    final cargo = context.read<CargoProvider>();
    cargo.loadRatings(bid.bidderId);
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (_) => _RatingsSheet(bid: bid),
    );
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<CargoProvider>().open(widget.shipmentId));
  }

  Future<void> _confirmAndAccept(ShipmentModel shipment, BidModel bid) async {
    final l10n = AppLocalizations.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('confirmBooking')),
        content: Text(
          '${bid.bidderName}\n${money(bid.amount)}\n\n'
          '${l10n.translate('acceptanceFinal')}\n\n'
          '${l10n.translate('confirmBookingNote')}',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('bookCarrier'))),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final cargo = context.read<CargoProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final ok = await cargo.acceptBid(shipment, bid.id, bid.amount);
    if (!mounted) return;
    if (ok) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.translate('carrierBooked'))));
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cargo = context.watch<CargoProvider>();
    final shipment = cargo.selected?.id == widget.shipmentId ? cargo.selected : null;
    final bids = BidModel.sorted(shipment?.bids.where((b) => b.status == 'ACTIVE').toList() ?? const <BidModel>[], _sort);

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('compareBids'), showBackButton: true),
      body: SafeArea(
        child: shipment == null
            ? Center(
                child: cargo.error != null
                    ? ErrorBanner(message: cargo.error!, onRetry: () => cargo.open(widget.shipmentId))
                    : const CircularProgressIndicator(),
              )
            : ListView(
                padding: AppShapes.screenPadding,
                children: [
                  _Summary(shipment: shipment, activeBids: bids.length),
                  const SizedBox(height: 16),
                  if (cargo.error != null) ErrorBanner(message: cargo.error!),
                  if (bids.length > 1)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        Text(l10n.translate('sortBy'), style: AppTypography.labelLarge()),
                        for (final option in BidSort.values)
                          ChoiceChip(
                            label: Text(l10n.translate('sort_${option.name}')),
                            selected: _sort == option,
                            onSelected: (_) => setState(() => _sort = option),
                          ),
                      ]),
                    ),
                  if (bids.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Center(child: Text(l10n.translate('noBidsYet'))),
                    ),
                  for (final bid in bids)
                    _BidCard(
                      bid: bid,
                      busy: cargo.isLoading,
                      onAccept: () => _confirmAndAccept(shipment, bid),
                      onShowRatings: () => _showRatings(bid),
                    ),
                ],
              ),
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.shipment, required this.activeBids});

  final ShipmentModel shipment;
  final int activeBids;

  @override
  Widget build(BuildContext context) => Container(
        padding: AppShapes.cardPadding,
        decoration: BoxDecoration(color: AppColors.primary, borderRadius: AppShapes.roundedLarge),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(shipment.trackingNumber,
              style: AppTypography.telematicCode(color: AppColors.secondaryFixed, fontSize: 12)),
          const SizedBox(height: 8),
          Text(shipment.cargoTitle, style: AppTypography.titleLarge(color: AppColors.onPrimary)),
          const SizedBox(height: 4),
          Text(
            '${shipment.originCity} → ${shipment.destinationCity} (${shipment.totalDistanceKm.toInt()} km)',
            style: AppTypography.bodySmall(color: AppColors.primaryFixedDim),
          ),
          const SizedBox(height: 4),
          Text('${shipment.weightTonnes} ${AppLocalizations.of(context).translate('tonneUnit')} • ${shipment.vehicleRequired} • $activeBids ${AppLocalizations.of(context).translate('bidsCount')}',
              style: AppTypography.telematicCode(color: AppColors.onPrimary, fontSize: 11)),
        ]),
      );
}

class _BidCard extends StatelessWidget {
  const _BidCard({required this.bid, required this.busy, required this.onAccept, required this.onShowRatings});

  final BidModel bid;
  final bool busy;
  final VoidCallback onAccept;
  final VoidCallback onShowRatings;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: AppShapes.cardPadding,
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: AppShapes.roundedLarge,
        border: Border.all(
          color: bid.isLowestBid ? AppColors.saffron : AppColors.line,
          width: bid.isLowestBid ? 3 : 1.5,
        ),
        boxShadow: bid.isLowestBid
            ? const [BoxShadow(color: Color(0x24302808), blurRadius: 20, offset: Offset(0, 8))]
            : null,
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // The fare moves below the name when both do not fit side by side
        SizedBox(
          width: double.infinity,
          child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, runSpacing: 8, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              InkWell(
                onTap: onShowRatings,
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Flexible(
                    child: Text(
                      bid.bidderName,
                      style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800, decoration: TextDecoration.underline),
                    ),
                  ),
                  if (bid.isVerified) ...[
                    const SizedBox(width: 4),
                    const Icon(Icons.verified_rounded, color: AppColors.greenFg, size: 18),
                  ],
                ]),
              ),
              // Driver or fleet (FR-CO-6)
              Text(l10n.translate(bid.isFleet ? 'bidderFleet' : 'bidderDriver'), style: AppTypography.labelSmall()),
              if (bid.bidderCompany.isNotEmpty) Text(bid.bidderCompany, style: AppTypography.bodySmall()),
            ]),
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                money(bid.amount),
                style: AppTypography.headlineSmall(color: AppColors.ink).copyWith(
                  fontWeight: FontWeight.w800,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (bid.isLowestBid)
                Container(
                  margin: const EdgeInsets.only(top: 4),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: AppColors.saffron, borderRadius: AppShapes.roundedPill),
                  child: Text(l10n.translate('lowestOffer'), style: AppTypography.labelSmall(color: AppColors.ink)),
                ),
            ]),
          ]),
        ),
        const SizedBox(height: 12),
        Wrap(spacing: 16, runSpacing: 4, children: [
          _Fact(Icons.star, bid.bidderRatingCount == 0 ? l10n.translate('noRatingsYet') : bid.bidderRating.toStringAsFixed(1)),
          _Fact(Icons.done_all, '${bid.bidderTotalTrips} ${l10n.translate('completedTrips')}'),
          _Fact(Icons.schedule, bid.estimatedDeliveryTime),
          if (bid.vehicleType.isNotEmpty) _Fact(Icons.local_shipping, bid.vehicleType),
        ]),
        const SizedBox(height: 12),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            minimumSize: const Size(double.infinity, 52),
          ),
          onPressed: busy ? null : onAccept,
          child: Text(l10n.translate('bookCarrier')),
        ),
      ]),
    );
  }
}

/// The bidder's average rating and latest reviews (FR-CO-6).
class _RatingsSheet extends StatelessWidget {
  const _RatingsSheet({required this.bid});

  final BidModel bid;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cargo = context.watch<CargoProvider>();
    final ratings = cargo.bidderRatings;
    return SafeArea(
      child: Padding(
        padding: AppShapes.screenPadding,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(bid.bidderName, style: AppTypography.titleMedium()),
          const SizedBox(height: 4),
          Text(
            bid.bidderRatingCount == 0
                ? l10n.translate('noRatingsYet')
                : '${bid.bidderRating.toStringAsFixed(1)} / 5 · ${bid.bidderRatingCount} ${l10n.translate('ratingsCount')}',
            style: AppTypography.bodyMedium(),
          ),
          const SizedBox(height: 12),
          if (cargo.isLoading) const Center(child: CircularProgressIndicator()),
          if (!cargo.isLoading && ratings.isEmpty) Text(l10n.translate('noReviewsYet'), style: AppTypography.bodySmall()),
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              for (final r in ratings)
                ListTile(
                  dense: true,
                  leading: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.star_rounded, size: 20, color: AppColors.amberFg),
                      const SizedBox(width: 2),
                      Text('${r.score}/5', style: AppTypography.titleMedium()),
                    ],
                  ),
                  title: Text(r.review.isEmpty ? '—' : r.review),
                  subtitle: Text(r.fromName),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.icon, this.text);

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 16, color: AppColors.textSecondary),
        const SizedBox(width: 4),
        Flexible(child: Text(text, style: AppTypography.labelSmall())),
      ]);
}
