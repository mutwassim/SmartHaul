import 'package:flutter_test/flutter_test.dart';
import 'package:smarthaul/core/constants/app_constants.dart';
import 'package:smarthaul/core/models/shipment_model.dart';
import 'package:smarthaul/core/network/api_exception.dart';
import 'package:smarthaul/core/state/auth_provider.dart';

import 'support/fake_api.dart';
import 'support/fakes.dart';

void main() {
  group('AuthProvider', () {
    test('login keeps the token, the user and the role', () async {
      final t = await buildServices();
      t.api.on('POST /auth/login', (body, _) {
        expect((body as Map)['role'], 'CARGO_OWNER');
        return {'token': 'tok', 'user': userJson()};
      });

      expect(await t.services.auth.login('tariq@example.com', 'Secret#123'), isTrue);

      expect(t.services.auth.status, AuthStatus.signedIn);
      expect(t.services.auth.token, 'tok');
      expect(t.services.auth.user!.fullName, 'Tariq Mills');
    });

    test('a failed login shows the backend message and stays signed out', () async {
      final t = await buildServices();
      t.api.on('POST /auth/login', (_, __) => throw const ApiException('INVALID_CREDENTIALS', 'Wrong password.', 401));

      expect(await t.services.auth.login('x', 'y'), isFalse);

      expect(t.services.auth.error, 'Wrong password.');
      expect(t.services.auth.isSignedIn, isFalse);
    });

    test('restore without a saved token goes to signed out', () async {
      final t = await buildServices();
      await t.services.auth.restore();
      expect(t.services.auth.status, AuthStatus.signedOut);
    });

    test('restore with a rejected token clears it', () async {
      final t = await buildServices(prefs: {'auth_token': 'old', 'auth_role': 'cargoOwner'});
      t.api.on('GET /users/me', (_, __) => throw const ApiException('TOKEN_EXPIRED', 'Expired.', 401));

      await t.services.auth.restore();

      expect(t.services.auth.status, AuthStatus.signedOut);
      expect(t.services.auth.token, isNull);
    });

    test('logout clears every feature provider', () async {
      final t = await buildServices();
      t.api
        ..on('POST /auth/login', (_, __) => {'token': 'tok', 'user': userJson()})
        ..on('POST /auth/logout', (_, __) => null)
        ..on('GET /shipments', (_, __) => [shipmentJson()]);
      await t.services.auth.login('a', 'b');
      await t.services.cargo.load();
      expect(t.services.cargo.shipments, hasLength(1));

      await t.services.auth.logout();

      expect(t.services.cargo.shipments, isEmpty);
      expect(t.services.auth.status, AuthStatus.signedOut);
    });
  });

  group('CargoProvider', () {
    test('accepting a bid sends the fare the owner saw (FR-CO-7)', () async {
      final t = await buildServices();
      t.api
        ..on('GET /shipments', (_, __) => [shipmentJson()])
        ..on('GET /shipments/s1', (_, __) => shipmentJson(bids: [bidJson()]))
        ..on('POST /shipments/s1/accept-bid', (body, _) {
          expect(body, {'bidId': 'b1', 'expectedFare': 90000.0});
          return {};
        });
      await t.services.cargo.open('s1');

      final shipment = t.services.cargo.selected!;
      expect(await t.services.cargo.acceptBid(shipment, 'b1', 90000), isTrue);
      expect(t.api.calls, contains('POST /shipments/s1/accept-bid'));
    });

    test('a changed fare is refused and the new fare is loaded with the reason (FR-CO-7)', () async {
      final t = await buildServices();
      var fare = 90000.0;
      t.api
        ..on('GET /shipments/s1', (_, __) => shipmentJson(bids: [bidJson(fare: fare)]))
        ..on('POST /shipments/s1/accept-bid',
            (_, __) => throw const ApiException('BID_CHANGED', 'The bid was revised after you viewed it.', 409));
      final cargo = t.services.cargo;
      await cargo.open('s1');
      fare = 95000;

      expect(await cargo.acceptBid(cargo.selected!, 'b1', 90000), isFalse);
      expect(cargo.selected!.bids.single.amount, 95000);
      expect(cargo.error, 'The bid was revised after you viewed it.');
    });

    test('the refusal is still shown when the bids cannot be reloaded', () async {
      final t = await buildServices();
      t.api
        ..on('GET /shipments/s1', (_, __) => shipmentJson(bids: [bidJson()]))
        ..on('POST /shipments/s1/accept-bid', (_, __) => throw const ApiException('BID_EXPIRED', 'This bid expired.', 409));
      final cargo = t.services.cargo;
      await cargo.open('s1');
      t.api.on('GET /shipments/s1', (_, __) => throw const ApiException('OFFLINE', 'No connection.', 0));

      expect(await cargo.acceptBid(cargo.selected!, 'b1', 90000), isFalse);
      expect(cargo.error, 'This bid expired.');
      expect(cargo.errorCode, 'BID_EXPIRED');
    });

    test('publishing tells the owner only when nobody matches (FR-RM-6)', () async {
      final t = await buildServices();
      int? matched = 0;
      t.api
        ..on('GET /shipments', (_, __) => [shipmentJson()])
        ..on('POST /shipments/s1/publish', (_, __) => {...shipmentJson(), 'matchedCarriers': matched});
      final cargo = t.services.cargo;

      expect(await cargo.publishDraft('s1'), isTrue);
      expect(cargo.noVehicleMatches, isTrue);
      matched = 3;
      await cargo.publishDraft('s1');
      expect(cargo.noVehicleMatches, isFalse);
      matched = null; // matching could not run, so nothing is claimed
      await cargo.publishDraft('s1');
      expect(cargo.noVehicleMatches, isFalse);
    });

    test('a refused action keeps the server message', () async {
      final t = await buildServices();
      t.api.on('POST /shipments/s1/confirm-delivery', (_, __) => throw const ApiException('INVALID_STATE', 'Not delivered yet.', 409));

      expect(await t.services.cargo.confirmDelivery('s1'), isFalse);
      expect(t.services.cargo.error, 'Not delivered yet.');
    });

    test('the lowest active bid is marked', () async {
      final t = await buildServices();
      t.api.on('GET /shipments/s1', (_, __) => shipmentJson(bids: [bidJson(id: 'a', fare: 100000), bidJson(id: 'b', fare: 90000)]));
      await t.services.cargo.open('s1');
      final lowest = t.services.cargo.selected!.bids.where((b) => b.isLowestBid).toList();
      expect(lowest.map((b) => b.id), ['b']);
    });
  });

  group('DriverProvider', () {
    Map<String, dynamic> trip(String status) => {
          'id': 't1',
          'vehicle': {'id': 'v1'},
          'shipment': shipmentJson(status: status),
        };

    Future<dynamic> homeFor(String status) async {
      final t = await buildServices();
      t.api
        ..on('GET /driver/active-trip', (_, __) => trip(status))
        ..on('GET /driver/matched-shipments', (_, __) => [])
        ..on('GET /driver/vehicles', (_, __) => [])
        ..on('GET /driver/earnings', (_, __) => {'totalCompletedTrips': 2, 'totalEarningsPKR': 180000, 'pendingSettlementPKR': 0})
        ..on('GET /driver/penalties', (_, __) => {'activeThisMonth': 1, 'limit': 3});
      await t.services.driver.loadHome();
      return t;
    }

    test('only the next status is offered, in lifecycle order (FR-DR-9)', () async {
      final t = await homeFor('BOOKED');
      expect(t.services.driver.nextStatus, 'REACHED_PICKUP');
      expect(t.services.driver.canCancel, isTrue);
    });

    test('cancelling is not offered once the cargo is loaded (FR-DR-9)', () async {
      final t = await homeFor('CARGO_LOADED');
      expect(t.services.driver.nextStatus, 'IN_TRANSIT');
      expect(t.services.driver.canCancel, isFalse);
      expect(await t.services.driver.cancelTrip('changed my mind'), isFalse);
    });

    test('an active trip starts location sharing; no trip stops it (FR-DR-12)', () async {
      final t = await homeFor('IN_TRANSIT');
      expect(t.location.started, ['t1']);
      t.api.on('GET /driver/active-trip', (_, __) => null);
      await t.services.driver.loadHome();
      expect(t.location.stops, greaterThan(0));
    });

    Future<dynamic> idleHome({required bool accepting}) async {
      final t = await buildServices();
      t.api
        ..on('GET /users/me', (_, __) => {...userJson(role: 'DRIVER'), 'isAcceptingBids': accepting})
        ..on('GET /driver/active-trip', (_, __) => null)
        ..on('GET /driver/matched-shipments', (_, __) => [])
        ..on('GET /driver/vehicles', (_, __) => [])
        ..on('GET /driver/earnings', (_, __) => {'totalCompletedTrips': 0, 'totalEarningsPKR': 0, 'pendingSettlementPKR': 0})
        ..on('GET /driver/penalties', (_, __) => {'activeThisMonth': 0, 'limit': 3});
      await t.services.driver.loadHome();
      return t;
    }

    test('Accepting bids on and no trip: the position is shared (FR-DR-19)', () async {
      final t = await idleHome(accepting: true);
      expect(t.services.driver.isAcceptingBids, isTrue);
      expect(t.availability.starts, 1);
    });

    test('Accepting bids off: nothing is shared and no loads are fetched (FR-DR-19)', () async {
      final t = await idleHome(accepting: false);
      expect(t.services.driver.isAcceptingBids, isFalse);
      expect(t.availability.starts, 0);
      expect(t.api.calls.contains('GET /driver/matched-shipments'), isFalse);
    });

    test('switching Accepting bids off calls the server and stops sharing (FR-DR-19)', () async {
      final t = await idleHome(accepting: true);
      Object? sent;
      t.api.on('PUT /driver/availability', (body, _) {
        sent = body;
        return {'isAcceptingBids': false};
      });

      expect(await t.services.driver.setAcceptingBids(false), isTrue);

      expect((sent as Map)['accepting'], isFalse);
      expect(t.services.driver.isAcceptingBids, isFalse);
      expect(t.availability.stops, greaterThan(0));
    });

    test('an active trip ends Accepting bids sharing; the trip shares instead (FR-DR-12, FR-DR-19)', () async {
      final t = await homeFor('IN_TRANSIT');
      expect(t.availability.starts, 0);
      expect(t.location.started, ['t1']);
    });

    test('a status update made offline is queued and sent with its time (FR-DR-11)', () async {
      final t = await homeFor('BOOKED');
      t.api.on('POST /driver/trips/t1/status', (_, __) => throw const ApiException(ApiException.networkCode, 'offline', 0));

      expect(await t.services.driver.advance(), isTrue);

      expect(t.services.driver.pendingUpdates, 1);
      expect(t.services.driver.activeTrip!.status, ShipmentStatus.atPickup);

      Object? sent;
      t.api
        ..on('POST /driver/trips/t1/status/batch-sync', (body, _) {
          sent = body;
          return {};
        })
        ..on('GET /driver/active-trip', (_, __) => trip('REACHED_PICKUP'));
      expect(await t.services.driver.syncQueued(), isTrue);

      expect(t.services.driver.pendingUpdates, 0);
      final updates = (sent as Map)['statusUpdates'] as List;
      expect((updates.single as Map)['status'], 'REACHED_PICKUP');
      expect((updates.single as Map)['timestamp'], isA<String>());
    });
  });

  group('ShipmentModel', () {
    test('a matched load carries the Return load label from its recommendation (FR-RM-8)', () {
      final load = ShipmentModel.fromJson({
        ...shipmentJson(),
        'recommendation': {'score': 80, 'reasons': [], 'isReturnLoad': true, 'isSharedLoad': false, 'deadheadKm': 12.5},
      });
      expect(load.isReturnLoad, isTrue);
      expect(ShipmentModel.fromJson(shipmentJson()).isReturnLoad, isFalse);
      expect(load.copyWith(status: ShipmentStatus.pending).isReturnLoad, isTrue);
    });
  });

  group('PaymentProvider', () {
    test('a frozen record shows as disputed (BR-25)', () async {
      final t = await buildServices();
      t.api.on('GET /payments', (_, __) => [
            {
              'id': 'p1',
              'shipmentId': 's1',
              'agreedFare': 90000,
              'amountPaid': 0,
              'status': 'PENDING',
              'isFrozen': true,
              'createdAt': '2026-11-20T08:00:00.000Z',
              'shipment': {'shipmentNumber': 'SH-1001', 'pickupAddress': 'A, Lahore', 'dropoffAddress': 'B, Islamabad'},
            }
          ]);
      await t.services.payments.load();
      expect(t.services.payments.records.single.status, PaymentStatus.disputed);
    });

    Map<String, dynamic> recordJson({double received = 30000, String status = 'PARTIAL', Map<String, dynamic>? dispute}) => {
          'id': 'p1',
          'shipmentId': 's1',
          'agreedFare': 100000,
          'amountReceived': received,
          'status': status,
          'isFrozen': false,
          'dispute': dispute,
          'shipment': {'shipmentNumber': 'SH-1001', 'pickupAddress': 'A, Lahore', 'dropoffAddress': 'B, Islamabad', 'completedAt': '2026-12-20T10:00:00.000Z'},
        };

    test('a second instalment sends the running total, and Paid once the fare is covered (FR-PM-2)', () async {
      final t = await buildServices();
      final sent = <Object?>[];
      t.api.on('GET /payments', (_, __) => [recordJson()]);
      t.api.on('POST /payments/p1/status', (body, _) {
        sent.add(body);
        return null;
      });
      await t.services.payments.load();
      final record = t.services.payments.records.single;

      expect(await t.services.payments.recordReceived(record, 20000), isTrue);
      expect(sent.last, {'status': 'PARTIAL', 'amountReceived': 50000.0});

      expect(await t.services.payments.recordReceived(record, 70000), isTrue);
      expect(sent.last, {'status': 'PAID'});
    });

    test('the detail carries history, completion date and dispute status (FR-PM-3, FR-PM-7)', () async {
      final t = await buildServices();
      t.api.on('GET /payments/p1', (_, __) => {
            ...recordJson(dispute: {'referenceCode': 'CMP-2026-0007', 'status': 'UNDER_REVIEW', 'adminRemarks': null}),
            'statusLogs': [
              {
                'timestamp': '2026-12-21T09:00:00.000Z',
                'previousStatus': 'PENDING',
                'newStatus': 'PARTIAL',
                'amountReceived': 30000,
                'changedBy': {'name': 'Asif Driver'},
              }
            ],
          });
      expect(await t.services.payments.openDetail('p1'), isTrue);
      final detail = t.services.payments.detail!;
      expect(detail.history.single.newStatus, 'PARTIAL');
      expect(detail.history.single.changedBy, 'Asif Driver');
      expect(detail.record.completedAt, isNotNull);
      expect(detail.record.dispute!.status, 'UNDER_REVIEW');
      expect(detail.record.dispute!.isOpen, isTrue);
    });
  });
}
