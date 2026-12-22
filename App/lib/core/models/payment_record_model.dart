import '../constants/app_constants.dart';
import 'enum_codec.dart';
import 'json_utils.dart';

/// A record of a payment settled outside SmartHaul (FR-PM-9): the application
/// only records what the payee confirms.
class PaymentRecordModel {
  final String id;
  final String shipmentId;
  final String trackingNumber;
  final String route;
  final double agreedFare;
  final double amountPaid;
  final PaymentStatus status;
  final DateTime date;

  /// When the shipment was completed, or null while it is still running (FR-PM-3).
  final DateTime? completedAt;

  /// The latest payment dispute on this shipment, or null when none was raised (FR-PM-7).
  final PaymentDispute? dispute;

  const PaymentRecordModel({
    required this.id,
    required this.shipmentId,
    required this.trackingNumber,
    required this.route,
    required this.agreedFare,
    required this.amountPaid,
    required this.status,
    required this.date,
    this.completedAt,
    this.dispute,
  });

  factory PaymentRecordModel.fromJson(Map<String, dynamic> json) {
    final shipment = asMap(json['shipment']);
    return PaymentRecordModel(
      id: asString(json['id']),
      shipmentId: asString(json['shipmentId']),
      trackingNumber: asString(shipment['shipmentNumber']),
      route: '${asString(shipment['pickupAddress'])} → ${asString(shipment['dropoffAddress'])}',
      agreedFare: asDouble(json['agreedFare']),
      amountPaid: asDouble(json['amountReceived']),
      status: paymentStatusFromApi(json['status'] as String?, frozen: json['isFrozen'] == true),
      date: asDate(json['updatedAt']),
      completedAt: shipment['completedAt'] is String ? asDate(shipment['completedAt']) : null,
      dispute: PaymentDispute.fromJson(json['dispute']),
    );
  }

  double get balance => agreedFare - amountPaid;
}

/// A payment dispute as both parties see it: reference, status and the administrator's remarks (FR-PM-7).
class PaymentDispute {
  const PaymentDispute({required this.reference, required this.status, this.remarks});

  /// PENDING, UNDER_REVIEW, RESOLVED, REJECTED or WITHDRAWN.
  final String reference;
  final String status;
  final String? remarks;

  bool get isOpen => status == 'PENDING' || status == 'UNDER_REVIEW';

  static PaymentDispute? fromJson(dynamic value) {
    final json = asMap(value);
    if (json.isEmpty) return null;
    final remarks = json['adminRemarks'];
    return PaymentDispute(
      reference: asString(json['referenceCode']),
      status: asString(json['status'], 'PENDING'),
      remarks: remarks is String && remarks.isNotEmpty ? remarks : null,
    );
  }
}

/// One dated change in a payment record's history (FR-PM-3).
class PaymentHistoryEntry {
  const PaymentHistoryEntry({
    required this.at,
    required this.previousStatus,
    required this.newStatus,
    required this.amountReceived,
    this.changedBy,
    this.note,
  });

  factory PaymentHistoryEntry.fromJson(Map<String, dynamic> json) {
    final by = asMap(json['changedBy']);
    final note = json['note'];
    return PaymentHistoryEntry(
      at: asDate(json['timestamp']),
      previousStatus: asString(json['previousStatus']),
      newStatus: asString(json['newStatus']),
      amountReceived: asDouble(json['amountReceived']),
      changedBy: by.isEmpty ? null : asString(by['name']),
      note: note is String && note.isNotEmpty ? note : null,
    );
  }

  final DateTime at;
  final String previousStatus;
  final String newStatus;
  final double amountReceived;
  final String? changedBy;
  final String? note;
}

/// A payment record with its full history, for the detail view (FR-PM-3).
class PaymentDetail {
  const PaymentDetail({required this.record, required this.history});

  factory PaymentDetail.fromJson(Map<String, dynamic> json) => PaymentDetail(
        record: PaymentRecordModel.fromJson(json),
        history: asMapList(json['statusLogs']).map(PaymentHistoryEntry.fromJson).toList(),
      );

  final PaymentRecordModel record;
  final List<PaymentHistoryEntry> history;
}
