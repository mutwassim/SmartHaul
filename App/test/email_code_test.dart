import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smarthaul/app.dart';
import 'package:smarthaul/core/network/api_exception.dart';
import 'package:smarthaul/features/profile/profile_screen.dart';

import 'support/fake_api.dart';
import 'support/fakes.dart';

Future<FakeApi> _open(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1080, 3200);
  tester.view.devicePixelRatio = 2.0;
  addTearDown(tester.view.reset);
  final t = await buildServices();
  await tester.pumpWidget(SmartHaulApp(services: t.services));
  await tester.pumpAndSettle();
  for (final key in ['cargoOwnerRoleCard', 'welcomeContinueButton']) {
    await tester.ensureVisible(find.byKey(Key(key)));
    await tester.tap(find.byKey(Key(key)));
    await tester.pumpAndSettle();
  }
  return t.api;
}

Future<void> _press(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  // Not pumpAndSettle: the countdown would run on.
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 100));
}

Finder _field(String label) => find.widgetWithText(TextField, label);

void main() {
  testWidgets('a wrong registration code is explained, a taken phone keeps the code, resend waits', (tester) async {
    final api = await _open(tester);
    var requests = 0;
    final submitted = <Map>[];
    api
      ..on('POST /auth/email-code', (_, __) {
        requests++;
        return {'sent': true, 'retryAfterSeconds': 60};
      })
      ..on('POST /auth/register', (body, _) {
        submitted.add(body as Map);
        if (body['emailCode'] != '123456') {
          throw const ApiException('INVALID_CODE', 'Enter a valid, unexpired six-digit email code.', 400);
        }
        throw const ApiException('PHONE_ALREADY_REGISTERED', 'An account with this contact number already exists.', 409);
      });

    await _press(tester, find.text('Create account'));
    await tester.pumpAndSettle();
    await tester.enterText(_field('Full name'), 'Tariq');
    await tester.enterText(_field('Phone number'), '03001234567');
    await tester.enterText(_field('Email'), 'tariq@example.com');
    await tester.enterText(_field('Password'), 'SamplePass#578');
    await _press(tester, find.widgetWithText(FilledButton, 'Send email code'));

    final resend = find.widgetWithText(TextButton, 'Send a new code in 60 s');
    expect(resend, findsOneWidget);
    expect(tester.widget<TextButton>(resend).onPressed, isNull);

    await tester.enterText(_field('Email code'), '999999');
    await _press(tester, find.widgetWithText(FilledButton, 'Create account'));
    expect(find.textContaining('valid, unexpired six-digit'), findsOneWidget);

    await tester.enterText(_field('Email code'), '123456');
    await _press(tester, find.widgetWithText(FilledButton, 'Create account'));
    expect(find.textContaining('contact number already exists'), findsOneWidget);
    await tester.enterText(_field('Phone number'), '03007654321');
    await _press(tester, find.widgetWithText(FilledButton, 'Create account'));
    expect(submitted.last['emailCode'], '123456');
    expect(submitted.last['phone'], '03007654321');

    for (var i = 0; i < 61; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    await _press(tester, find.widgetWithText(TextButton, 'Send a new code'));
    expect(requests, 2);

    // Another address needs its own code.
    await tester.enterText(_field('Email'), 'other@example.com');
    await tester.pump();
    expect(_field('Email code'), findsNothing);
  });

  testWidgets('password recovery sends a code, waits before another and changes the password', (tester) async {
    final api = await _open(tester);
    Map? reset;
    api
      ..on('POST /auth/password-recovery/request', (_, __) => {'retryAfterSeconds': 45})
      ..on('POST /auth/password-recovery/reset', (body, _) {
        reset = body as Map;
        return null;
      });
    await _press(tester, find.text('Forgot password?'));
    await tester.pumpAndSettle();
    await tester.enterText(_field('Email or phone number').last, 'tariq@example.com');
    await _press(tester, find.widgetWithText(FilledButton, 'Send email code'));
    expect(find.text('Send a new code in 45 s'), findsOneWidget);

    await tester.enterText(_field('Email code'), '123456');
    await tester.enterText(_field('New password'), 'Changed#1234');
    await tester.enterText(_field('Confirm password'), 'Different#1');
    await _press(tester, find.widgetWithText(FilledButton, 'Reset password'));
    expect(reset, isNull);
    await tester.enterText(_field('Confirm password'), 'Changed#1234');
    await _press(tester, find.widgetWithText(FilledButton, 'Reset password'));
    await tester.pumpAndSettle();
    expect(reset, containsPair('token', '123456'));
    expect(find.text('Forgot password?'), findsOneWidget);
  });

  testWidgets('an unverified account gets a code field at sign in', (tester) async {
    final api = await _open(tester);
    api.on('POST /auth/login', (body, _) {
      if ((body as Map)['emailCode'] == null) {
        throw const ApiException('EMAIL_CODE_REQUIRED', 'Enter the code sent to your registered email.', 403,
            {'sent': false, 'retryAfterSeconds': 20});
      }
      return {'token': 'tok', 'user': userJson()};
    });
    api.on('GET /shipments', (_, __) => []);
    await tester.enterText(_field('Email or phone number'), 'tariq@example.com');
    await tester.enterText(_field('Password'), 'Secret#123');
    await _press(tester, find.widgetWithText(FilledButton, 'Sign in'));
    expect(find.text('Send a new code in 20 s'), findsOneWidget);
    await tester.enterText(_field('Email code'), '123456');
    await _press(tester, find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Tariq Mills Ltd.'), findsOneWidget);
  });

  testWidgets('a half-typed code is caught on the phone, and recovery can go back to fix the account', (tester) async {
    final api = await _open(tester);
    var logins = 0;
    api
      ..on('POST /auth/login', (_, __) {
        logins++;
        throw const ApiException('EMAIL_CODE_REQUIRED', 'Enter the code sent to your registered email.', 403,
            {'sent': true, 'retryAfterSeconds': 60});
      })
      ..on('POST /auth/password-recovery/request', (_, __) => {'retryAfterSeconds': 45});
    await tester.enterText(_field('Email or phone number'), 'tariq@example.com');
    await tester.enterText(_field('Password'), 'Secret#123');
    await _press(tester, find.widgetWithText(FilledButton, 'Sign in'));
    await tester.enterText(_field('Email code'), '123');
    await _press(tester, find.widgetWithText(FilledButton, 'Sign in'));
    expect(logins, 1);
    expect(find.text('Enter the 6-digit code from the email'), findsOneWidget);

    await _press(tester, find.text('Forgot password?'));
    await tester.pump(const Duration(seconds: 1));
    final account = find.byKey(const Key('recoveryIdentifier'));
    final send = find.widgetWithText(FilledButton, 'Send email code');
    await _press(tester, send);
    expect(api.calls, isNot(contains('POST /auth/password-recovery/request')));
    await tester.enterText(account, 'wrong@example.com');
    await _press(tester, send);
    expect(account, findsNothing);
    await _press(tester, find.text('Use a different email or phone number'));
    expect(account, findsOneWidget);
  });

  testWidgets('changing the email: one tap sends the code, editing the phone keeps it, letter case is not a change', (tester) async {
    final api = await _open(tester);
    final saves = <Map>[];
    api
      ..on('POST /auth/login', (_, __) => {'token': 'tok', 'user': userJson()})
      ..on('GET /shipments', (_, __) => [])
      ..on('GET /users/me', (_, __) => userJson())
      ..on('PUT /users/me', (body, _) {
        saves.add(body as Map);
        if (body['email'] != null && body['emailCode'] == null) {
          throw const ApiException('EMAIL_CODE_REQUIRED', 'Enter the code sent to your new email, then save again.', 403,
              {'sent': true, 'retryAfterSeconds': 60});
        }
        return userJson();
      });
    await tester.enterText(_field('Email or phone number'), 'tariq@example.com');
    await tester.enterText(_field('Password'), 'Secret#123');
    await _press(tester, find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    Navigator.of(tester.element(find.byType(Scaffold).first))
        .push(MaterialPageRoute<void>(builder: (_) => const ProfileScreen()));
    await tester.pumpAndSettle();

    await tester.enterText(_field('Email'), 'TARIQ@example.com');
    await tester.pump();
    expect(_field('Password'), findsNothing);

    await tester.enterText(_field('Email'), 'new@example.com');
    await tester.pump();
    await tester.enterText(_field('Password'), 'Secret#123');
    await _press(tester, find.widgetWithText(OutlinedButton, 'Send email code'));
    expect(find.textContaining('then save again'), findsNothing);
    await tester.enterText(_field('Email code'), '123456');
    await tester.enterText(_field('Phone number'), '03007654321');
    await tester.pump();
    await _press(tester, find.widgetWithText(FilledButton, 'Save profile'));
    expect(saves.last['emailCode'], '123456');
    expect(saves.last['phone'], '03007654321');
  });
}
