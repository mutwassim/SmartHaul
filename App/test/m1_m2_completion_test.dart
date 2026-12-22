import 'package:flutter_test/flutter_test.dart';
import 'package:smarthaul/common/utils/polyline.dart';
import 'package:smarthaul/common/utils/validators.dart';
import 'package:smarthaul/core/models/bid_model.dart';
import 'package:smarthaul/core/models/shipment_model.dart';
import 'package:smarthaul/core/models/user_model.dart';
import 'package:smarthaul/core/state/cargo_provider.dart';
import 'package:smarthaul/core/state/driver_provider.dart';

import 'support/fake_api.dart';
import 'support/fakes.dart';

/// Requirements completed for milestones M1 and M2 of the SRS plan.
void main() {
  group('FR-RT-3 route decoding', () {
    test('decodes the reference encoded polyline', () {
      final points = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
      expect(points, [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]);
    });

    test('a truncated route stops without throwing', () {
      expect(() => decodePolyline('_p~iF~ps'), returnsNormally);
      expect(decodePolyline(''), isEmpty);
    });
  });

  group('FR-CO-1 phone check matches the server', () {
    test('local, international and 00 forms pass; others fail', () {
      expect(Validators.isPhone('03001234567'), isTrue);
      expect(Validators.isPhone('+92 300 1234567'), isTrue);
      expect(Validators.isPhone('923001234567'), isTrue);
      expect(Validators.isPhone('00923001234567'), isTrue);
      expect(Validators.isPhone('12345'), isFalse);
      expect(Validators.isPhone('0300-12'), isFalse);
    });
  });

  group('Models', () {
    test('FR-CO-18, FR-DR-5: shipment carries addresses, size, route, payment and carrier', () {
      final s = ShipmentModel.fromJson({
        ...shipmentJson(status: 'BOOKED'),
        'cargoDimensions': '4 x 2 x 2 m',
        'isDistanceApproximate': true,
        'routePolyline': 'abc',
        'paymentRecord': {'agreedFare': 40000, 'amountReceived': 0, 'status': 'PENDING'},
        'carrier': {'type': 'FLEET', 'name': 'Faisal Goods', 'driverName': 'Bilal'},
      });
      expect(s.pickupAddress, 'Sundar Estate, Lahore');
      expect(s.dropoffAddress, 'I-9 Warehouse, Islamabad');
      expect(s.cargoDimensions, '4 x 2 x 2 m');
      expect(s.isDistanceApproximate, isTrue);
      expect(s.routePolyline, 'abc');
      expect(s.paymentStatus, 'PENDING');
      expect(s.carrierName, 'Faisal Goods');
      expect(s.carrierType, 'FLEET');
      expect(s.copyWith(agreedFare: 1).carrierName, 'Faisal Goods');
    });

    test('FR-CO-6: bid knows driver or fleet and the rating count', () {
      final bid = BidModel.fromJson({
        'id': 'b1',
        'proposedFare': 40000,
        'estimatedDeliveryTime': '2026-12-25T10:00:00.000Z',
        'bidder': {'name': 'Faisal', 'role': 'FLEET_OWNER', 'avgRating': 0, 'totalRatings': 0, 'completedTripsCount': 3},
      });
      expect(bid.isFleet, isTrue);
      expect(bid.bidderRatingCount, 0);
      expect(bid.bidderTotalTrips, 3);
    });

    test('FR-DR-2: user reads business address and service area', () {
      final u = UserModel.fromJson({...userJson(role: 'DRIVER'), 'serviceArea': ['Lahore', 'Multan'], 'businessAddress': 'Plot 4'});
      expect(u.serviceArea, ['Lahore', 'Multan']);
      expect(u.businessAddress, 'Plot 4');
    });
  });

  group('FR-CO-6 bid sorting', () {
    BidModel bid(String id, double fare, String eta, double rating) => BidModel(
          id: id,
          shipmentId: 's1',
          bidderId: id,
          bidderName: id,
          bidderRating: rating,
          amount: fare,
          estimatedDeliveryTime: eta,
          estimatedDeliveryAt: DateTime.parse(eta),
          createdAt: DateTime(2026),
        );
    final bids = [
      bid('a', 50000, '2026-12-26T00:00:00Z', 4.0),
      bid('b', 40000, '2026-12-28T00:00:00Z', 3.5),
      bid('c', 45000, '2026-12-25T00:00:00Z', 4.8),
    ];

    test('each of the three keys orders the list', () {
      expect(BidModel.sorted(bids, BidSort.fare).map((b) => b.id), ['b', 'c', 'a']);
      expect(BidModel.sorted(bids, BidSort.deliveryTime).map((b) => b.id), ['c', 'a', 'b']);
      expect(BidModel.sorted(bids, BidSort.rating).map((b) => b.id), ['c', 'a', 'b']);
      expect(bids.map((b) => b.id), ['a', 'b', 'c'], reason: 'the original list is untouched');
    });
  });

  group('FR-CO-18 history filters', () {
    ShipmentModel withStatus(String status, {bool draft = false}) =>
        ShipmentModel.fromJson({...shipmentJson(status: status), 'isDraft': draft});

    test('Active means Booked to Delivered; each filter returns only its statuses', () {
      final all = {
        'PENDING': withStatus('PENDING'),
        'DRAFT': withStatus('PENDING', draft: true),
        'BOOKED': withStatus('BOOKED'),
        'IN_TRANSIT': withStatus('IN_TRANSIT'),
        'DELIVERED': withStatus('DELIVERED'),
        'COMPLETED': withStatus('COMPLETED'),
        'CANCELLED': withStatus('CANCELLED'),
      };
      Set<String> under(HistoryFilter f) =>
          {for (final e in all.entries) if (CargoProvider.matchesHistory(e.value, f)) e.key};
      expect(under(HistoryFilter.pending), {'PENDING'});
      expect(under(HistoryFilter.booked), {'BOOKED'});
      expect(under(HistoryFilter.active), {'BOOKED', 'IN_TRANSIT', 'DELIVERED'});
      expect(under(HistoryFilter.completed), {'COMPLETED'});
      expect(under(HistoryFilter.cancelled), {'CANCELLED'});
      expect(under(HistoryFilter.all), all.keys.toSet());
    });
  });

  group('FR-DR-4 load filters', () {
    final lahore = ShipmentModel.fromJson({
      ...shipmentJson(id: 'l1'),
      'expectedDeliveryDate': '2026-12-24T12:00:00.000Z',
    });
    final karachi = ShipmentModel.fromJson({
      ...shipmentJson(id: 'k1'),
      'pickupAddress': 'Port Qasim, Karachi',
      'dropoffAddress': 'SITE, Hyderabad',
      'cargoType': 'GRAIN',
      'requiredVehicleType': 'OPEN_BODY',
      'expectedDeliveryDate': '2026-12-30T12:00:00.000Z',
    });
    final loads = [lahore, karachi];

    test('each filter narrows, filters combine with AND, and clearing restores the list', () {
      expect(const LoadFilter(pickup: 'lahore').apply(loads), [lahore]);
      expect(const LoadFilter(dropoff: 'Hyderabad').apply(loads), [karachi]);
      expect(const LoadFilter(cargoType: 'GRAIN').apply(loads), [karachi]);
      expect(const LoadFilter(vehicleType: 'HEAVY_SIX_WHEELER').apply(loads), [lahore]);
      expect(LoadFilter(deliverBy: DateTime(2026, 12, 25)).apply(loads), [lahore]);
      expect(const LoadFilter(pickup: 'Karachi', cargoType: 'MACHINERY').apply(loads), isEmpty);
      expect(const LoadFilter().apply(loads), loads);
      expect(const LoadFilter().isEmpty, isTrue);
    });
  });

  group('Providers', () {
    test('FR-DR-16: earnings are asked for the chosen period and the period is kept', () async {
      final t = await buildServices();
      Map<String, String>? sent;
      t.api.on('GET /driver/earnings', (_, query) {
        sent = query;
        return {'totalCompletedTrips': 2, 'totalEarningsPKR': 55000, 'pendingSettlementPKR': 5000};
      });
      expect(await t.services.driver.loadEarnings(from: DateTime(2026, 12, 1), to: DateTime(2026, 12, 31)), isTrue);
      expect(sent, {'from': '2026-12-01', 'to': '2026-12-31'});
      expect(t.services.driver.earnings!.totalEarned, 55000);
      expect(t.services.driver.earningsFrom, DateTime(2026, 12, 1));

      expect(await t.services.driver.loadEarnings(), isTrue);
      expect(sent, isEmpty);
      expect(t.services.driver.earningsFrom, isNull);
    });

    test('FR-DR-5: opening a load fetches its detail with the route', () async {
      final t = await buildServices();
      t.api.on('GET /driver/matched-shipments/s1', (_, __) => {...shipmentJson(), 'routePolyline': '_p~iF~ps|U'});
      expect(await t.services.driver.openLoad('s1'), isTrue);
      expect(t.services.driver.openedLoad!.routePolyline, '_p~iF~ps|U');
    });

    test('FR-CO-1: saving the profile updates the signed-in user', () async {
      final t = await buildServices();
      t.api
        ..on('POST /auth/login', (_, __) => {'token': 'tok', 'user': userJson()})
        ..on('PUT /users/me', (body, _) {
          expect(body, {'email': 'new@example.com', 'businessAddress': 'Plot 4'});
          return {...userJson(), 'email': 'new@example.com', 'businessAddress': 'Plot 4'};
        });
      await t.services.auth.login('a', 'b');
      expect(await t.services.auth.updateProfile({'email': 'new@example.com', 'businessAddress': 'Plot 4'}), isTrue);
      expect(t.services.auth.user!.email, 'new@example.com');
      expect(t.services.auth.user!.businessAddress, 'Plot 4');
    });

    test('FR-CO-2: previously used places come from earlier shipments, each once', () async {
      final t = await buildServices();
      t.api.on('GET /shipments', (_, __) => [shipmentJson(id: 'a'), shipmentJson(id: 'b')]);
      await t.services.cargo.load();
      final places = t.services.cargo.previousPlaces.map((p) => p.address).toList();
      expect(places, ['Sundar Estate, Lahore', 'I-9 Warehouse, Islamabad']);
    });

    test('FR-CO-6: the bidder summary loads their ratings', () async {
      final t = await buildServices();
      t.api.on('GET /ratings/user/u9', (_, __) => [
            {'score': 5, 'review': 'On time', 'fromUser': {'name': 'Ali'}, 'createdAt': '2026-12-01T00:00:00Z'},
          ]);
      expect(await t.services.cargo.loadRatings('u9'), isTrue);
      expect(t.services.cargo.bidderRatings.single.review, 'On time');
    });
  });
}
