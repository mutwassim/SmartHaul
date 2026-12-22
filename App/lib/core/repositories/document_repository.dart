import 'dart:io';

import '../models/json_utils.dart';
import '../models/verification_document_model.dart';
import '../network/api_client.dart';

/// The signed-in user's verification documents (FR-SV-9, FR-SV-10).
class DocumentRepository {
  DocumentRepository(this._api);

  final ApiClient _api;

  Future<List<VerificationDocument>> list() async =>
      asMapList(await _api.get('/users/me/documents')).map(VerificationDocument.fromJson).toList();

  /// [image] must be a JPEG or PNG of at most 5 MB (SI-4.3).
  Future<void> upload(File image, String type, {DateTime? expiry}) async {
    await _api.upload(
      '/users/me/documents',
      fields: {
        'documentType': type,
        if (expiry != null) 'expiryDate': expiry.toUtc().toIso8601String(),
      },
      files: [
        await ApiClient.imagePart('document', image.path),
      ],
    );
  }
}
