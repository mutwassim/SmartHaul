import 'package:flutter_test/flutter_test.dart';
import 'package:smarthaul/core/models/verification_document_model.dart';
import 'package:smarthaul/core/network/api_exception.dart';

import 'support/fakes.dart';

Map<String, dynamic> documentJson({String type = 'CNIC_FRONT', String status = 'PENDING', String? reason}) => {
      'id': 'd-$type',
      'documentType': type,
      'verificationStatus': status,
      'rejectionReason': reason,
      'expiryDate': null,
      'createdAt': '2026-11-20T08:00:00.000Z',
    };

void main() {
  group('VerificationDocument', () {
    test('reads the backend fields', () {
      final d = VerificationDocument.fromJson(documentJson(status: 'REJECTED', reason: 'Blurry'));
      expect(d.type, 'CNIC_FRONT');
      expect(d.status, 'REJECTED');
      expect(d.rejectionReason, 'Blurry');
      expect(d.expiryDate, isNull);
    });

    test('offers every type the backend accepts', () {
      expect(documentTypes, contains('DRIVING_LICENCE'));
      expect(documentTypes.length, 5);
    });
  });

  group('DocumentProvider', () {
    test('load lists the signed-in user\'s documents', () async {
      final t = await buildServices();
      t.api.on('GET /users/me/documents', (_, __) => [documentJson(), documentJson(type: 'CNIC_BACK', status: 'VERIFIED')]);

      expect(await t.services.documents.load(), isTrue);

      expect(t.services.documents.items.map((d) => d.type), ['CNIC_FRONT', 'CNIC_BACK']);
    });

    test('a failed load keeps the backend message', () async {
      final t = await buildServices();
      t.api.on('GET /users/me/documents', (_, __) => throw const ApiException('SERVER', 'Try later.', 500));

      expect(await t.services.documents.load(), isFalse);

      expect(t.services.documents.error, 'Try later.');
    });

    test('reset clears documents and error', () async {
      final t = await buildServices();
      t.api.on('GET /users/me/documents', (_, __) => [documentJson()]);
      await t.services.documents.load();

      t.services.documents.reset();

      expect(t.services.documents.items, isEmpty);
      expect(t.services.documents.error, isNull);
    });
  });
}
