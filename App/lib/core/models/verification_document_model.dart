import 'json_utils.dart';

/// Document types the backend accepts (FR-SV-9).
const List<String> documentTypes = [
  'CNIC_FRONT',
  'CNIC_BACK',
  'DRIVING_LICENCE',
  'VEHICLE_REGISTRATION',
  'BUSINESS_REGISTRATION',
];

class VerificationDocument {
  const VerificationDocument({
    required this.id,
    required this.type,
    required this.status,
    required this.createdAt,
    this.expiryDate,
    this.rejectionReason,
  });

  factory VerificationDocument.fromJson(Map<String, dynamic> json) => VerificationDocument(
        id: asString(json['id']),
        type: asString(json['documentType']),
        status: asString(json['verificationStatus'], 'PENDING'),
        createdAt: asDate(json['createdAt']),
        expiryDate: json['expiryDate'] == null ? null : asDate(json['expiryDate']),
        rejectionReason: json['rejectionReason'] as String?,
      );

  final String id;
  final String type;
  final String status;
  final DateTime createdAt;
  final DateTime? expiryDate;
  final String? rejectionReason;
}
