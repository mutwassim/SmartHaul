import 'dart:convert';

import 'package:smarthaul/core/network/api_client.dart';
import 'package:smarthaul/core/network/api_exception.dart';

typedef Handler = dynamic Function(Object? body, Map<String, String>? query);

/// An ApiClient that answers from a table of "METHOD /path" handlers, so the
/// real repositories and providers run without a network. A handler may
/// return data or throw an ApiException.
class FakeApi extends ApiClient {
  FakeApi();

  final Map<String, Handler> routes = {};
  final List<String> calls = [];

  void on(String route, Handler handler) => routes[route] = handler;

  Future<dynamic> _answer(String method, String path, Object? body, Map<String, String>? query) async {
    final key = '$method $path';
    calls.add(key);
    final handler = routes[key];
    if (handler == null) throw ApiException('NOT_FOUND', 'No fake for $key', 404);
    // Round-trip through JSON so the code under test sees what the network gives it.
    final result = handler(body, query);
    return result == null ? null : jsonDecode(jsonEncode(result));
  }

  @override
  Future<dynamic> get(String path, {Map<String, String>? query}) => _answer('GET', path, null, query);

  @override
  Future<dynamic> post(String path, {Object? body}) => _answer('POST', path, body, null);

  @override
  Future<dynamic> put(String path, {Object? body}) => _answer('PUT', path, body, null);

  @override
  Future<dynamic> delete(String path) => _answer('DELETE', path, null, null);
}

Map<String, dynamic> userJson({String role = 'CARGO_OWNER', String name = 'Tariq Mills', String status = 'ACTIVE'}) => {
      'id': 'u1',
      'name': name,
      'phone': '+923001234567',
      'email': 'tariq@example.com',
      'role': role,
      'accountStatus': status,
      'businessName': 'Tariq Mills Ltd.',
    };

Map<String, dynamic> shipmentJson({String id = 's1', String status = 'PENDING', List<Map<String, dynamic>> bids = const []}) => {
      'id': id,
      'shipmentNumber': 'SH-1001',
      'status': status,
      'isDraft': false,
      'pickupAddress': 'Sundar Estate, Lahore',
      'dropoffAddress': 'I-9 Warehouse, Islamabad',
      'pickupLat': 31.5,
      'pickupLng': 74.3,
      'dropoffLat': 33.6,
      'dropoffLng': 73.0,
      'cargoType': 'MACHINERY',
      'cargoWeight': 12.5,
      'requiredVehicleType': 'HEAVY_SIX_WHEELER',
      'distanceKm': 376,
      'durationMinutes': 330,
      'createdAt': '2026-11-20T08:00:00.000Z',
      'bids': bids,
    };

Map<String, dynamic> bidJson({String id = 'b1', double fare = 90000, String status = 'ACTIVE'}) => {
      'id': id,
      'shipmentId': 's1',
      'bidderId': 'd1',
      'proposedFare': fare,
      'estimatedDeliveryTime': '2026-11-23T08:00:00.000Z',
      'status': status,
      'createdAt': '2026-11-21T08:00:00.000Z',
      'bidder': {'id': 'd1', 'name': 'Bilal Khan', 'avgRating': 4.6, 'completedTripsCount': 21, 'accountStatus': 'VERIFIED'},
    };
