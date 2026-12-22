import '../models/json_utils.dart';
import '../models/payment_record_model.dart';
import '../network/api_client.dart';

/// Payment records and disputes (FR-PM-2, FR-PM-3, FR-PM-5 to FR-PM-7).
/// Money is settled outside SmartHaul; the payee records what was received.
class PaymentRepository {
  PaymentRepository(this._api);

  final ApiClient _api;

  Future<List<PaymentRecordModel>> list() async =>
      asMapList(await _api.get('/payments', query: {'limit': '100'})).map(PaymentRecordModel.fromJson).toList();

  /// [status] is PARTIAL or PAID; only the payee may record it.
  Future<void> recordPayment(String id, {required String status, double? amountReceived, String? note}) =>
      _api.post('/payments/$id/status', body: {
        'status': status,
        if (amountReceived != null) 'amountReceived': amountReceived,
        if (note != null && note.isNotEmpty) 'note': note,
      });

  Future<void> raiseDispute(String id, String description) =>
      _api.post('/payments/$id/dispute', body: {'description': description});
}
