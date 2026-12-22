import 'dart:io';

import '../models/verification_document_model.dart';
import '../repositories/document_repository.dart';
import 'async_notifier.dart';

/// Verification documents of the signed-in user (FR-SV-9, FR-SV-10).
class DocumentProvider extends AsyncNotifier {
  DocumentProvider(this._documents);

  final DocumentRepository _documents;

  List<VerificationDocument> items = const [];

  Future<bool> load() => run(() async => items = await _documents.list());

  Future<bool> upload(File image, String type, {DateTime? expiry}) => run(() async {
        await _documents.upload(image, type, expiry: expiry);
        items = await _documents.list();
      });

  void reset() {
    items = const [];
    clearError();
  }
}
