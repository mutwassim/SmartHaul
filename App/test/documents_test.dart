import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:smarthaul/core/constants/app_constants.dart';
import 'package:smarthaul/core/localization/app_localizations.dart';
import 'package:smarthaul/core/models/verification_document_model.dart';
import 'package:smarthaul/core/network/api_exception.dart';
import 'package:smarthaul/features/profile/documents_screen.dart';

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

  testWidgets('a driving licence cannot be uploaded without its expiry date (FR-SV-12)', (tester) async {
    tester.view.physicalSize = const Size(1080, 3200);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    final t = await buildServices();
    t.api.on('GET /users/me/documents', (_, __) => []);
    t.services.auth.selectRole(UserRole.driver);
    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: t.services.auth),
        ChangeNotifierProvider.value(value: t.services.appState),
        ChangeNotifierProvider.value(value: t.services.notifications),
        ChangeNotifierProvider.value(value: t.services.documents),
      ],
      child: const MaterialApp(localizationsDelegates: [AppLocalizations.delegate], home: DocumentsScreen()),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Driving licence').last);
    await tester.pumpAndSettle();
    expect(find.text('Set licence expiry date'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.photo_camera_rounded));
    await tester.pumpAndSettle();
    expect(find.textContaining('expiry date printed on your driving licence'), findsOneWidget);
    expect(t.api.calls.where((c) => c.startsWith('POST')), isEmpty);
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
