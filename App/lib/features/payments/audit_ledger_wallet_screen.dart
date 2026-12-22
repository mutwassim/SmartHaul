import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/dispose_later.dart';
import '../../common/widgets/error_banner.dart';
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
    final amount = TextEditingController(text: record.balance.toStringAsFixed(0));
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('recordPayment')),
        content: TextField(
          controller: amount,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: '${l10n.translate('amountReceivedNow')} (${AppConstants.currency})'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(l10n.translate('submit'))),
        ],
      ),
    );
    final received = double.tryParse(amount.text);
    disposeLater([amount]);
    if (confirmed != true || received == null || received <= 0) return;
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
        content: TextField(controller: description, maxLines: 3, decoration: InputDecoration(labelText: l10n.translate('disputeDescription'))),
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

  String _statusKey(PaymentStatus status) {
    switch (status) {
      case PaymentStatus.pending:
        return 'paymentPending';
      case PaymentStatus.partialAdvance:
        return 'paymentPartial';
      case PaymentStatus.recordedPaid:
        return 'paymentRecordedPaid';
      case PaymentStatus.disputed:
        return 'paymentDisputed';
    }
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
          Text(l10n.translate('paymentsNotice'), style: AppTypography.bodySmall(color: AppColors.textSecondary)),
          const SizedBox(height: 12),
          if (payments.error != null) ErrorBanner(message: payments.error!, onRetry: payments.load),
          if (payments.records.isEmpty && !payments.isLoading)
            Padding(
              padding: const EdgeInsets.all(24),
              child: Center(child: Text(l10n.translate('noPayments'))),
            ),
          for (final record in payments.records)
            Card(
              child: InkWell(
                onTap: () => _showDetail(context, record),
                child: Padding(
                  padding: AppShapes.cardPadding,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                      Text(record.trackingNumber, style: AppTypography.telematicCode(color: AppColors.primary)),
                      Text(l10n.translate(_statusKey(record.status)), style: AppTypography.labelLarge()),
                    ]),
                    const SizedBox(height: 4),
                    Text(record.route, style: AppTypography.titleMedium()),
                    const SizedBox(height: 8),
                    Text(
                      '${l10n.translate('agreedFare')}: ${AppConstants.currencySymbol} ${record.agreedFare.toStringAsFixed(0)}\n'
                      '${l10n.translate('recordedReceived')}: ${AppConstants.currencySymbol} ${record.amountPaid.toStringAsFixed(0)}\n'
                      '${l10n.translate('balance')}: ${AppConstants.currencySymbol} ${record.balance.toStringAsFixed(0)}',
                      style: AppTypography.bodySmall(),
                    ),
                    if (record.dispute != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${l10n.translate('disputeStatus')} ${record.dispute!.reference}: ${l10n.translate(disputeKey(record.dispute!.status))}',
                        style: AppTypography.labelMedium(color: record.dispute!.isOpen ? AppColors.error : AppColors.textSecondary),
                      ),
                    ],
                    if (record.status != PaymentStatus.disputed)
                      Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                        TextButton(onPressed: payments.isLoading ? null : () => _dispute(context, record), child: Text(l10n.translate('raiseDispute'))),
                        if (isDriver && record.status != PaymentStatus.recordedPaid)
                          FilledButton(onPressed: payments.isLoading ? null : () => _record(context, record), child: Text(l10n.translate('recordPayment'))),
                      ]),
                  ]),
                ),
              ),
            ),
        ],
      ),
    );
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
    String money(double v) => '${AppConstants.currencySymbol} ${v.toStringAsFixed(0)}';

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
                  Text(detail.record.trackingNumber, style: AppTypography.telematicCode(color: AppColors.primary)),
                  const SizedBox(height: 4),
                  Text(detail.record.route, style: AppTypography.titleMedium()),
                  const SizedBox(height: 8),
                  Text(
                    '${l10n.translate('agreedFare')}: ${money(detail.record.agreedFare)}\n'
                    '${l10n.translate('recordedReceived')}: ${money(detail.record.amountPaid)}\n'
                    '${l10n.translate('completedOn')}: ${detail.record.completedAt == null ? l10n.translate('notCompletedYet') : date(detail.record.completedAt!)}',
                    style: AppTypography.bodySmall(),
                  ),
                  if (detail.record.dispute != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      '${l10n.translate('disputeStatus')} ${detail.record.dispute!.reference}: '
                      '${l10n.translate(AuditLedgerWalletScreen.disputeKey(detail.record.dispute!.status))}',
                      style: AppTypography.labelLarge(),
                    ),
                    if (detail.record.dispute!.remarks != null)
                      Text(detail.record.dispute!.remarks!, style: AppTypography.bodySmall(color: AppColors.textSecondary)),
                  ],
                  const SizedBox(height: 16),
                  Text(l10n.translate('paymentHistory'), style: AppTypography.titleMedium()),
                  if (detail.history.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Text(l10n.translate('noPaymentHistory'), style: AppTypography.bodySmall(color: AppColors.textSecondary)),
                    ),
                  for (final entry in detail.history)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.history),
                      title: Text('${entry.previousStatus} → ${entry.newStatus} · ${money(entry.amountReceived)}'),
                      subtitle: Text([date(entry.at), if (entry.changedBy != null) entry.changedBy!, if (entry.note != null) entry.note!].join(' · ')),
                    ),
                ],
              ),
      ),
    );
  }
}
