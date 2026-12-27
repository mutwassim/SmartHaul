import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:smarthaul/app.dart';
import 'package:smarthaul/core/app_services.dart';
import 'package:smarthaul/core/constants/app_constants.dart';
import 'package:smarthaul/core/localization/app_localizations.dart';
import 'package:smarthaul/core/models/shipment_model.dart';
import 'package:smarthaul/core/state/cargo_provider.dart';
import 'package:smarthaul/core/theme/app_theme.dart';
import 'package:smarthaul/features/auth/auth_screen.dart';
import 'package:smarthaul/features/auth/recovery_screen.dart';
import 'package:smarthaul/features/cargo_owner/bids_comparison_screen.dart';
import 'package:smarthaul/features/cargo_owner/create_shipment_screen.dart';
import 'package:smarthaul/features/cargo_owner/location_picker_screen.dart';
import 'package:smarthaul/features/cargo_owner/my_shipments_screen.dart';
import 'package:smarthaul/features/driver/load_detail_screen.dart';
import 'package:smarthaul/features/driver/driver_trip_progress_screen.dart';
import 'package:smarthaul/features/driver/proof_of_delivery_screen.dart';
import 'package:smarthaul/features/driver/vehicle_screen.dart';
import 'package:smarthaul/features/notifications/notifications_screen.dart';
import 'package:smarthaul/features/onboarding/welcome_language_role_screen.dart';
import 'package:smarthaul/features/profile/documents_screen.dart';
import 'package:smarthaul/features/profile/profile_screen.dart';

import 'fake_api.dart';
import 'fakes.dart';

/// Shared by the layout_*_test.dart files, which run side by side.
/// Every screen on small and large phones, at normal and 130% text size (USE-6), in both languages:
/// nothing overflows, no word is split over two lines and no label is cut (DEF-27).
/// The real fonts are loaded, because the default test font has other widths.
Future<void> _loadFonts() async {
  Future<ByteData> read(String name) async =>
      ByteData.sublistView(await File('test/support/fonts/$name.ttf').readAsBytes());
  for (final w in ['regular', '500', '600', '700', '800']) {
    await (FontLoader('Outfit_$w')..addFont(read('Outfit_$w'))).load();
    await (FontLoader('NotoNastaliqUrdu_$w')..addFont(read('NotoNastaliqUrdu_regular'))).load();
  }
}

const _longName = 'Muhammad Abdullah Goods Transport Company';

Map<String, dynamic> _shipment(String id, String status, {bool draft = false}) => {
      ...shipmentJson(id: id, status: status, bids: [
        {...bidJson(fare: 1250000), 'offeredVehicleType': 'HEAVY_SIX_WHEELER'},
        {
          ...bidJson(id: 'b2', fare: 1190000),
          'bidder': {'id': 'd2', 'name': _longName, 'businessName': _longName, 'role': 'FLEET_OWNER', 'totalRatings': 12, 'avgRating': 4.6, 'completedTripsCount': 121, 'accountStatus': 'VERIFIED'},
        },
      ]),
      'shipmentNumber': 'SH-2026-00123',
      'isDraft': draft,
      'isDistanceApproximate': true,
      'cargoDimensions': '4 x 2 x 2 m',
      'expectedDeliveryDate': '2026-12-30T00:00:00.000Z',
      if (status != 'PENDING') 'paymentRecord': {'agreedFare': 1250000, 'amountReceived': 500000, 'status': 'PARTIAL'},
      if (status != 'PENDING') 'carrier': {'type': 'FLEET', 'name': _longName, 'driverName': 'Bilal'},
    };

const _statuses = ['PENDING', 'BOOKED', 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION', 'DELIVERED', 'COMPLETED', 'CANCELLED'];

typedef LayoutCase = ({
  UserRole role,
  bool signedIn,
  bool verified,
  Widget Function(AppServices) home,
  int? tab,
  String? trip,
  Future<void> Function(WidgetTester, AppLocalizations)? then,
});

LayoutCase _case(Widget Function(AppServices) home,
        {UserRole role = UserRole.cargoOwner,
        bool signedIn = true,
        bool verified = true,
        int? tab,
        String? trip,
        Future<void> Function(WidgetTester, AppLocalizations)? then}) =>
    (role: role, signedIn: signedIn, verified: verified, home: home, tab: tab, trip: trip, then: then);

Future<void> _tapText(WidgetTester tester, String text) async {
  final found = find.text(text);
  for (var i = 0; i < 30 && found.evaluate().isEmpty; i++) {
    await tester.drag(find.byType(Scrollable).hitTestable().first, const Offset(0, -250));
    await tester.pump(const Duration(milliseconds: 300));
  }
  final target = found.first;
  await tester.ensureVisible(target);
  await tester.pump(const Duration(milliseconds: 300));
  await tester.tap(target, warnIfMissed: false);
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 600));
}

final Map<String, LayoutCase> onboardingCases = {
  'welcome': _case((_) => WelcomeLanguageRoleScreen(onContinue: () {}), signedIn: false),
  'sign in': _case((_) => AuthScreen(onBack: () {}), signedIn: false),
  'register cargo owner': _case((_) => AuthScreen(onBack: () {}), signedIn: false, then: (t, l) => _tapText(t, l.translate('createAccount'))),
  'register driver': _case((_) => AuthScreen(onBack: () {}),
      signedIn: false, role: UserRole.driver, then: (t, l) => _tapText(t, l.translate('createAccount'))),
  'recovery': _case((_) => const RecoveryScreen(), signedIn: false),
};

final Map<String, LayoutCase> ownerListCases = {
  'cargo home': _case((s) => SmartHaulApp(services: s), tab: 0),
  'my shipments': _case((s) => SmartHaulApp(services: s), tab: 1),
  'cancel dialog': _case((s) => SmartHaulApp(services: s), tab: 1, then: (t, l) => _tapText(t, l.translate('cancelShipment'))),
  'no-show dialog': _case((s) => SmartHaulApp(services: s), tab: 1, then: (t, l) => _tapText(t, l.translate('driverNoShow'))),
  'tracking tab': _case((s) => SmartHaulApp(services: s), tab: 2),
  'owner payments': _case((s) => SmartHaulApp(services: s), tab: 3),
};

final Map<String, LayoutCase> ownerFormCases = {
  'create shipment': _case((_) => const CreateShipmentScreen()),
  'compare bids': _case((_) => const BidsComparisonScreen(shipmentId: 's0')),
  'booking dialog': _case((_) => const BidsComparisonScreen(shipmentId: 's0'), then: (t, l) => _tapText(t, l.translate('bookCarrier'))),
  'ratings sheet': _case((_) => const BidsComparisonScreen(shipmentId: 's0'), then: (t, l) => _tapText(t, 'Bilal Khan')),
  'location picker': _case((_) => const LocationPickerScreen(title: 'Choose drop-off', initialLat: 31.5, initialLng: 74.3)),
  'payment detail': _case((s) => SmartHaulApp(services: s), tab: 3, then: (t, l) => _tapText(t, 'SH-2026-00120')),
  'record payment': _case((s) => SmartHaulApp(services: s),
      role: UserRole.driver, tab: 3, then: (t, l) => _tapText(t, l.translate('recordPayment'))),
};

final Map<String, LayoutCase> homeCases = {
  'server error': _case((s) => SmartHaulApp(services: s), tab: 1, then: (t, l) async {
    await t.runAsync(() => Provider.of<CargoProvider>(t.element(find.byType(MyShipmentsScreen)), listen: false).acceptBid(ShipmentModel.fromJson(_shipment('s0', 'PENDING')), 'x', 1));
    await t.pump(const Duration(milliseconds: 300));
  }),
  'notifications': _case((_) => const NotificationsScreen()),
  'owner profile': _case((_) => const ProfileScreen()),
  'driver home': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, tab: 0),
  'driver home, unverified': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, verified: false, tab: 0),
};

final Map<String, LayoutCase> driverCases = {
  'loads': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, tab: 1),
  'loads, unverified': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, verified: false, tab: 1),
  'load filters': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, tab: 1, then: (t, l) => _tapText(t, l.translate('filters'))),
  'bid sheet': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, tab: 1, then: (t, l) => _tapText(t, l.translate('placeBid'))),
  'load detail': _case((_) => LoadDetailScreen(load: ShipmentModel.fromJson(_shipment('s0', 'PENDING')), canBid: true), role: UserRole.driver),
  'driver payments': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, tab: 3),
  'vehicle': _case((_) => const VehicleScreen(), role: UserRole.driver),
  'edit vehicle': _case((_) => const VehicleScreen(), role: UserRole.driver, then: (t, l) => _tapText(t, l.translate('editVehicle'))),
  'documents': _case((_) => const DocumentsScreen(), role: UserRole.driver, verified: false),
  'driver profile': _case((_) => const ProfileScreen(), role: UserRole.driver),
};

/// Running a trip, live tracking, proof of delivery, ratings, complaints and disputes.
final Map<String, LayoutCase> tripCases = {
  'live tracking, owner': _case((s) => SmartHaulApp(services: s), tab: 2),
  'live tracking, driver': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, trip: 'REACHED_DESTINATION', tab: 2),
  'driver home, on a trip': _case((s) => SmartHaulApp(services: s), role: UserRole.driver, trip: 'BOOKED', tab: 0),
  'trip progress': _case((_) => const DriverTripProgressScreen(), role: UserRole.driver, trip: 'BOOKED'),
  'cancel trip': _case((_) => const DriverTripProgressScreen(),
      role: UserRole.driver, trip: 'BOOKED', then: (t, l) => _tapText(t, l.translate('cancelTrip'))),
  'proof of delivery': _case((_) => const ProofOfDeliveryScreen(), role: UserRole.driver, trip: 'REACHED_DESTINATION'),
  'rate driver': _case((s) => SmartHaulApp(services: s), tab: 1, then: (t, l) => _tapText(t, l.translate('rateDriver'))),
  'complaint': _case((s) => SmartHaulApp(services: s), tab: 1, then: (t, l) => _tapText(t, l.translate('raiseComplaint'))),
  'payment dispute': _case((s) => SmartHaulApp(services: s), tab: 3, then: (t, l) => _tapText(t, l.translate('raiseDispute'))),
};

Future<AppServices> _services(LayoutCase c, bool urdu) async {
  final t = await buildServices();
  final user = {
    ...userJson(role: c.role == UserRole.driver ? 'DRIVER' : 'CARGO_OWNER', name: _longName, status: c.verified ? (c.role == UserRole.driver ? 'VERIFIED' : 'ACTIVE') : 'PENDING'),
    'businessName': _longName,
    'serviceArea': ['Lahore', 'Rawalpindi'],
    'isAcceptingBids': true,
  };
  final payments = [
    for (final (i, status) in ['PENDING', 'PARTIAL', 'PAID', 'PARTIAL'].indexed)
      {
        'id': 'p$i',
        'shipmentId': 's$i',
        'agreedFare': 1250000,
        'amountReceived': 500000,
        'status': status,
        'isFrozen': i == 3,
        'updatedAt': '2026-12-20T08:00:00.000Z',
        'shipment': {'shipmentNumber': 'SH-2026-0012$i', 'pickupAddress': 'Sundar Estate, Lahore', 'dropoffAddress': 'I-9 Warehouse, Islamabad'},
        if (i == 3) 'dispute': {'referenceCode': 'CMP-2026-0001', 'status': 'UNDER_REVIEW'},
      },
  ];
  t.api
    ..on('POST /auth/login', (_, __) => {'token': 'tok', 'user': user})
    ..on('GET /users/me', (_, __) => user)
    ..on('GET /shipments', (_, __) => [
          for (final (i, s) in _statuses.indexed) _shipment('s$i', s),
          _shipment('draft', 'PENDING', draft: true),
        ])
    ..on('GET /shipments/s0', (_, __) => _shipment('s0', 'PENDING'))
    ..on('GET /ratings/user/d1', (_, __) => [])
    ..on('GET /payments', (_, __) => payments)
    ..on('GET /payments/p0', (_, __) => {
          ...payments.first,
          'statusLogs': [
            {'timestamp': '2026-12-20T08:00:00.000Z', 'previousStatus': 'PENDING', 'newStatus': 'PARTIAL', 'amountReceived': 500000, 'changedBy': {'name': _longName}, 'note': 'Bank transfer'}
          ],
        })
    ..on('GET /driver/active-trip', (_, __) => c.trip == null ? null : {'id': 't1', 'shipment': _shipment('s1', c.trip!)})
    ..on('GET /tracking/shipment/s1', (_, __) => {
          'remainingDistanceKm': 312.4,
          'estimatedArrivalMinutes': 315,
          'isInterrupted': false,
          'latestPosition': {'latitude': 31.52041, 'longitude': 74.35871},
        })
    ..on('GET /driver/vehicles', (_, __) => [
          {'id': 'v1', 'registrationNumber': 'LES-26-1234', 'vehicleType': 'HEAVY_SIX_WHEELER', 'ratedCapacity': 24.5, 'model': 'Hino 500 Series', 'year': 2022, 'availabilityStatus': 'AVAILABLE'}
        ])
    ..on('GET /driver/matched-shipments', (_, __) => [
          {..._shipment('m1', 'PENDING'), 'recommendation': {'isReturnLoad': true}},
          {..._shipment('m2', 'PENDING'), 'myBid': bidJson(fare: 1250000)},
          {..._shipment('m3', 'PENDING'), 'myBid': bidJson(fare: 1250000, status: 'EXPIRED')},
        ])
    ..on('GET /driver/matched-shipments/s0', (_, __) => _shipment('s0', 'PENDING'))
    ..on('GET /driver/fleet-invitations', (_, __) => [
          {'id': 'i1', 'fleetOwner': {'businessName': _longName}}
        ])
    ..on('GET /driver/earnings', (_, __) => {'totalCompletedTrips': 121, 'totalEarningsPKR': 12500000, 'pendingSettlementPKR': 1250000})
    ..on('GET /driver/penalties', (_, __) => {'activeThisMonth': 1, 'limit': 3})
    ..on('GET /users/me/documents', (_, __) => [
          for (final (i, s) in ['PENDING', 'APPROVED', 'REJECTED'].indexed)
            {
              'id': 'd$i',
              'documentType': ['VEHICLE_REGISTRATION', 'DRIVING_LICENCE', 'CNIC_FRONT'][i],
              'verificationStatus': s,
              'rejectionReason': i == 2 ? 'The photo is not clear' : null,
              'expiryDate': i == 1 ? '2027-12-20T08:00:00.000Z' : null,
              'createdAt': '2026-11-20T08:00:00.000Z',
            }
        ])
    ..on('GET /notifications', (_, __) => {
          'notifications': [
            for (var i = 0; i < 2; i++)
              {'id': 'n$i', 'type': 'NEW_BID_RECEIVED', 'title': 'New bid received', 'message': '$_longName placed a bid of Rs 1,250,000 on SH-2026-00123.', 'isRead': i == 0, 'createdAt': '2026-12-20T08:00:00.000Z'}
          ],
          'unreadCount': 12,
        });
  await t.services.appState.setLanguage(urdu ? 'ur' : 'en');
  t.services.auth.selectRole(c.role);
  if (c.signedIn) {
    await t.services.auth.login('user@example.com', 'Secret#123');
    if (c.role == UserRole.driver) await t.services.driver.loadHome();
  }
  return t.services;
}

Widget _wrap(AppServices s, Widget home) => home is SmartHaulApp
    ? home
    : MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: s.appState),
          ChangeNotifierProvider.value(value: s.auth),
          ChangeNotifierProvider.value(value: s.cargo),
          ChangeNotifierProvider.value(value: s.driver),
          ChangeNotifierProvider.value(value: s.documents),
          ChangeNotifierProvider.value(value: s.payments),
          ChangeNotifierProvider.value(value: s.notifications),
          ChangeNotifierProvider.value(value: s.tracking),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          locale: s.appState.locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: home,
        ),
      );

/// Lines a stretch of text takes up on the screen.
int _lines(List<ui.TextBox> boxes) {
  final centres = <double>[];
  for (final b in boxes) {
    final c = (b.top + b.bottom) / 2;
    if (!centres.any((x) => (x - c).abs() < (b.bottom - b.top) * 0.5)) centres.add(c);
  }
  return centres.length;
}

Set<String> _textProblems(WidgetTester tester) {
  final found = <String>{};
  final buttons = find.byWidgetPredicate((w) => w is ButtonStyleButton || w is RawChip);
  final buttonTexts = {
    for (final e in find.descendant(of: buttons, matching: find.byType(RichText)).evaluate()) e.renderObject,
  };
  for (final element in find.byType(RichText).evaluate()) {
    final p = element.renderObject! as RenderParagraph;
    final text = p.text.toPlainText();
    if (text.trim().isEmpty || text.runes.every((r) => r >= 0xE000)) continue; // icons
    if (p.didExceedMaxLines) found.add('cut: "$text"');
    for (final word in RegExp(r'[^\s\-/→·•@.,_+]{2,}').allMatches(text)) {
      final boxes = p.getBoxesForSelection(TextSelection(baseOffset: word.start, extentOffset: word.end));
      if (_lines(boxes) > 1) found.add('word split: "${word[0]}" in "$text"');
    }
    final size = p.text.style?.fontSize;
    if (size != null) {
      final shown = p.textScaler.scale(size) * p.getTransformTo(null).entry(1, 1);
      if (shown < 10.5) found.add('too small (${shown.toStringAsFixed(1)}): "$text"');
    }
    // Longer button labels may wrap between words; the button grows with them
    if (buttonTexts.contains(p) &&
        text.trim().split(' ').length <= 2 &&
        _lines(p.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: text.length))) > 1) {
      found.add('button on two lines: "$text"');
    }
  }
  if (find.byType(AppBar).evaluate().length > 1) found.add('two app bars');
  return found;
}

void layoutTests(Map<String, LayoutCase> cases) {
  setUpAll(_loadFonts);

  for (final entry in cases.entries) {
    testWidgets('${entry.key} fits every phone', (tester) async {
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final problems = <String, List<String>>{};
      final previous = FlutterError.onError;
      for (final width in [320.0, 360.0, 412.0]) {
        for (final height in [640.0, 4000.0]) {
          for (final scale in [1.0, 1.3]) {
            for (final urdu in [false, true]) {
              final at = '${width.toInt()}x${height.toInt()} ${(scale * 100).toInt()}% ${urdu ? 'ur' : 'en'}';
              tester.view.devicePixelRatio = 1;
              tester.view.physicalSize = Size(width, height);
              tester.platformDispatcher.textScaleFactorTestValue = scale;
              FlutterError.onError = (d) {
                final text = d.exceptionAsString().split('\n').first;
                if (text.contains('overflowed')) {
                  final where = RegExp(r'(\w+):file:.*?/lib/([^ ]+)').firstMatch(d.toDiagnosticsNode().toStringDeep());
                  problems.putIfAbsent('$text ${where?[2] ?? ''}'.replaceAll('\n', ' '), () => []).add(at);
                } else if (!text.contains('ClientException') && !text.contains('NetworkImage')) {
                  problems.putIfAbsent('error: $text', () => []).add(at);
                }
              };
              final services = await _services(entry.value, urdu);
              if (entry.value.tab != null) services.appState.setNavIndex(entry.value.tab!);
              await tester.pumpWidget(KeyedSubtree(key: UniqueKey(), child: _wrap(services, entry.value.home(services))));
              for (var i = 0; i < 6; i++) {
                await tester.pump(const Duration(milliseconds: 200));
              }
              try {
                await entry.value.then?.call(tester, AppLocalizations(Locale(urdu ? 'ur' : 'en')));
              } on Object catch (e) {
                problems.putIfAbsent('step failed: ${'$e'.split('\n').first}', () => []).add(at);
              }
              for (final p in _textProblems(tester)) {
                problems.putIfAbsent(p, () => []).add(at);
              }
            }
          }
        }
      }
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 1));
      FlutterError.onError = previous;
      expect(problems.entries.map((e) => '${e.key}   [${e.value.length}: ${e.value.take(3).join(', ')}]').join('\n'), isEmpty);
    }, timeout: const Timeout(Duration(seconds: 60)));
  }
}
