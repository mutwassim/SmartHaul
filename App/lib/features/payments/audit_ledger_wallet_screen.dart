import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/dispose_later.dart';
import '../../common/utils/money.dart';
import '../../common/widgets/empty_state.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/status_pill.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/payment_record_model.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/payment_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Payment records. SmartHaul holds no money: the driver records what was
/// received and either party can dispute a record (FR-PM-2, FR-PM-5 to FR-PM-9).
class AuditLedgerWalletScreen extends StatelessWidget {
  const AuditLedgerWalletScreen({super.key});

  Future<void> _record(BuildContext context, PaymentRecordModel record) async {
    final l10n = AppLocalizations.of(context);
    final provider = context.read<PaymentProvider>();
    final amount = TextEditingController(text: record.balance.toStringAsFixed(2));
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('recordPayment')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          // The question is too long for a one-line field label
          Text('${l10n.translate('amountReceivedNow')} (${AppConstants.currency})'),
          const SizedBox(height: 12),
          Semantics(
            label: l10n.translate('amountReceivedNow'),
            child: TextField(controller: amount, keyboardType: TextInputType.number),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
        ],
      ),
    );
    final received = double.tryParse(amount.text);
    disposeLater([amount]);
    if (confirmed != true || !context.mounted) return;
    if (received == null || !received.isFinite || received <= 0 || received > record.balance) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("${l10n.translate('balance')} 0 < PKR <= ${record.balance.toStringAsFixed(2)}")));
      return;
    }
    // The amount typed is this payment; the provider adds it to what was already received (FR-PM-2)
    await provider.recordReceived(record, received);
  }

  Future<void> _showDetail(BuildContext context, PaymentRecordModel record) async {
    final provider = context.read<PaymentProvider>();
    provider.openDetail(record.id);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => ChangeNotifierProvider<PaymentProvider>.value(value: provider, child: const _PaymentDetailSheet()),
    );
  }

  Future<void> _dispute(BuildContext context, PaymentRecordModel record) async {
    final l10n = AppLocalizations.of(context);
    final provider = context.read<PaymentProvider>();
    final description = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('raiseDispute')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          // The question is too long for a one-line field label
          Text(l10n.translate('disputeDescription')),
          const SizedBox(height: 12),
          Semantics(
            label: l10n.translate('disputeDescription'),
            child: TextField(controller: description, maxLines: 3),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
        ],
      ),
    );
    final text = description.text.trim();
    disposeLater([description]);
    if (confirmed != true || text.isEmpty) return;
    await provider.dispute(record.id, text);
  }

  static String disputeKey(String status) => 'dispute_$status';

  /// Colour, icon and label for a payment's state (DESIGN.md "Status").
  static Widget statusPill(PaymentStatus status, AppLocalizations l10n) {
    final (Color bg, Color fg, IconData icon, String key) = switch (status) {
      PaymentStatus.pending => (AppColors.skyBg, AppColors.skyFg, Icons.schedule_rounded, 'paymentPending'),
      PaymentStatus.partialAdvance => (AppColors.blueBg, AppColors.blueFg, Icons.contrast_rounded, 'paymentPartial'),
      PaymentStatus.recordedPaid =>
        (AppColors.greenBg, AppColors.greenFg, Icons.check_circle_rounded, 'paymentRecordedPaid'),
      PaymentStatus.disputed => (AppColors.redBg, AppColors.redFg, Icons.error_rounded, 'paymentDisputed'),
    };
    return TonePill(background: bg, foreground: fg, icon: icon, label: l10n.translate(key));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final payments = context.watch<PaymentProvider>();
    final isDriver = context.watch<AuthProvider>().role == UserRole.driver;

    return RefreshIndicator(
      onRefresh: payments.load,
      child: ListView(
        padding: AppShapes.screenPadding,
        children: [
          InfoNote(icon: Icons.handshake_outlined, message: l10n.translate('paymentsNotice')),
          if (payments.error != null) ErrorBanner(message: payments.error!, onRetry: payments.load),
          if (payments.records.isEmpty && payments.isLoading)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
          if (payments.records.isEmpty && !payments.isLoading && payments.error == null)
            Center(child: EmptyState(image: 'empty-history.png', message: l10n.translate('noPayments'))),
          for (final record in payments.records)
            SectionCard(
              onTap: () => _showDetail(context, record),
              children: [
                Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 6, children: [
                  Text(record.trackingNumber, style: AppTypography.telematicCode(color: AppColors.textMeta)),
                  statusPill(record.status, l10n),
                ]),
                const SizedBox(height: 10),
                Text(record.route, style: AppTypography.titleMedium()),
                const SizedBox(height: 16),
                _FareProgress(record: record),
                if (record.dispute != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    '${l10n.translate('disputeStatus')} ${record.dispute!.reference}: ${l10n.translate(disputeKey(record.dispute!.status))}',
                    style: AppTypography.labelMedium(color: record.dispute!.isOpen ? AppColors.error : AppColors.textSecondary),
                  ),
                ],
                if (record.status != PaymentStatus.disputed) ...[
                  const SizedBox(height: 16),
                  if (isDriver && record.status != PaymentStatus.recordedPaid) ...[
                    FilledButton(
                      onPressed: payments.isLoading ? null : () => _record(context, record),
                      child: Text(l10n.translate('recordPayment')),
                    ),
                    const SizedBox(height: 4),
                  ],
                  TextButton.icon(
                    style: TextButton.styleFrom(foregroundColor: AppColors.error),
                    icon: const Icon(Icons.flag_outlined),
                    label: Text(l10n.translate('raiseDispute')),
                    onPressed: payments.isLoading ? null : () => _dispute(context, record),
                  ),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

/// Agreed fare, a bar for the share already received, then received and balance.
class _FareProgress extends StatelessWidget {
  const _FareProgress({required this.record});

  final PaymentRecordModel record;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final share = record.agreedFare <= 0 ? 0.0 : (record.amountPaid / record.agreedFare).clamp(0.0, 1.0).toDouble();

    Widget amount(String key, double value) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(l10n.translate(key), style: AppTypography.bodySmall(color: AppColors.textMeta)),
            Text(money(value), style: AppTypography.telematicCode(fontSize: 17, fontWeight: FontWeight.w700)),
          ]),
        );

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(l10n.translate('agreedFare'), style: AppTypography.bodySmall(color: AppColors.textMeta)),
      Text(money(record.agreedFare), style: AppTypography.headlineLarge()),
      const SizedBox(height: 10),
      ExcludeSemantics(
        child: ClipRRect(
          borderRadius: AppShapes.roundedPill,
          child: LinearProgressIndicator(
            value: share,
            minHeight: 10,
            color: AppColors.greenFg,
            backgroundColor: AppColors.soft,
          ),
        ),
      ),
      const SizedBox(height: 12),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        amount('recordedReceived', record.amountPaid),
        const SizedBox(width: 12),
        amount('balance', record.balance),
      ]),
    ]);
  }
}

/// Route, agreed fare, status, completion date, dispute and the dated history of one record (FR-PM-3, FR-PM-7).
class _PaymentDetailSheet extends StatelessWidget {
  const _PaymentDetailSheet();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final payments = context.watch<PaymentProvider>();
    final detail = payments.detail;
    String date(DateTime d) => d.toIso8601String().substring(0, 10);
    String statusName(String code) => switch (code) {
          'PENDING' => l10n.translate('paymentPending'),
          'PARTIAL' => l10n.translate('paymentPartial'),
          'PAID' => l10n.translate('paymentRecordedPaid'),
          _ => code,
        };

    return SafeArea(
      child: Padding(
        padding: AppShapes.screenPadding,
        child: detail == null
            ? SizedBox(
                height: 160,
                child: Center(
                  child: payments.error != null ? ErrorBanner(message: payments.error!) : const CircularProgressIndicator(),
                ),
              )
            : ListView(
                shrinkWrap: true,
                children: [
                  Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 6, children: [
                    Text(detail.record.trackingNumber, style: AppTypography.telematicCode(color: AppColors.textMeta)),
                    AuditLedgerWalletScreen.statusPill(detail.record.status, l10n),
                  ]),
                  const SizedBox(height: 10),
                  Text(detail.record.route, style: AppTypography.titleLarge()),
                  const SizedBox(height: 16),
                  _FareProgress(record: detail.record),
                  const SizedBox(height: 8),
                  FactRow(
                    icon: Icons.event_available_rounded,
                    label: l10n.translate('completedOn'),
                    value: detail.record.completedAt == null ? l10n.translate('notCompletedYet') : date(detail.record.completedAt!),
                  ),
                  if (detail.record.dispute != null) ...[
                    FactRow(
                      icon: Icons.flag_outlined,
                      label: '${l10n.translate('disputeStatus')} ${detail.record.dispute!.reference}',
                      value: l10n.translate(AuditLedgerWalletScreen.disputeKey(detail.record.dispute!.status)),
                    ),
                    if (detail.record.dispute!.remarks != null)
                      Text(detail.record.dispute!.remarks!, style: AppTypography.bodySmall(color: AppColors.textSecondary)),
                  ],
                  const SizedBox(height: 16),
                  Text(l10n.translate('paymentHistory'), style: AppTypography.titleLarge()),
                  const SizedBox(height: 4),
                  if (detail.history.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Text(l10n.translate('noPaymentHistory'), style: AppTypography.bodyMedium(color: AppColors.textMeta)),
                    ),
                  for (final entry in detail.history)
                    FactRow(
                      icon: Icons.payments_outlined,
                      label: [
                        date(entry.at),
                        '${statusName(entry.previousStatus)} → ${statusName(entry.newStatus)}',
                        if (entry.changedBy != null) entry.changedBy!,
                        if (entry.note != null) entry.note!,
                      ].join(' · '),
                      value: money(entry.amountReceived),
                    ),
                ],
              ),
      ),
    );
  }
}
