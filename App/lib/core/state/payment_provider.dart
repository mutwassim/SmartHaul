import '../models/payment_record_model.dart';
import '../repositories/payment_repository.dart';
import 'async_notifier.dart';

/// Payment records. The payee records what was received; disputes freeze a
/// record (FR-PM-5 to FR-PM-7). No money moves through the app (FR-PM-9).
class PaymentProvider extends AsyncNotifier {
  PaymentProvider(this._payments);

  final PaymentRepository _payments;

  List<PaymentRecordModel> records = const [];

  /// The record open in the detail sheet, with its history (FR-PM-3).
  PaymentDetail? detail;

  double get totalAgreed => records.fold(0, (sum, r) => sum + r.agreedFare);
  double get totalPaid => records.fold(0, (sum, r) => sum + r.amountPaid);

  Future<bool> load() => run(() async {
        records = await _payments.list();
      });

  Future<bool> openDetail(String id) => run(() async {
        detail = null;
        detail = await _payments.detail(id);
      });

  /// Records money received outside the app. [amountNow] is what came in with this payment; the
  /// server keeps a running total, so the total so far is sent, and Paid once it covers the fare (FR-PM-2).
  Future<bool> recordReceived(PaymentRecordModel record, double amountNow, {String? note}) {
    final total = record.amountPaid + amountNow;
    final fullyPaid = total >= record.agreedFare;
    return this.record(record.id, fullyPaid: fullyPaid, amountReceived: fullyPaid ? null : total, note: note);
  }

  Future<bool> record(String id, {required bool fullyPaid, double? amountReceived, String? note}) =>
      run(() async {
        await _payments.recordPayment(
          id,
          status: fullyPaid ? 'PAID' : 'PARTIAL',
          amountReceived: amountReceived,
          note: note,
        );
        records = await _payments.list();
      });

  Future<bool> dispute(String id, String description) => run(() async {
        await _payments.raiseDispute(id, description);
        records = await _payments.list();
      });

  void reset() {
    records = const [];
    detail = null;
    clearError();
  }
}
