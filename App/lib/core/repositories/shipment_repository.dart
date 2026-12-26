import '../models/json_utils.dart';
import '../models/shipment_model.dart';
import '../network/api_client.dart';

/// What the cargo owner sends to create a shipment (FR-CO-2).
class NewShipment {
  const NewShipment({
    required this.pickupAddress,
    required this.pickupLat,
    required this.pickupLng,
    required this.dropoffAddress,
    required this.dropoffLat,
    required this.dropoffLng,
    required this.cargoType,
    required this.cargoWeight,
    required this.requiredVehicleType,
    required this.expectedDeliveryDate,
    this.cargoDimensions,
    this.pickupContactName,
    this.pickupContactPhone,
    this.dropoffContactName,
    this.dropoffContactPhone,
  });

  final String pickupAddress;
  final double pickupLat;
  final double pickupLng;
  final String dropoffAddress;
  final double dropoffLat;
  final double dropoffLng;
  final String cargoType;
  final double cargoWeight;
  final String requiredVehicleType;
  final DateTime expectedDeliveryDate;
  final String? cargoDimensions;
  final String? pickupContactName;
  final String? pickupContactPhone;
  final String? dropoffContactName;
  final String? dropoffContactPhone;

  Map<String, dynamic> toJson({required bool isDraft}) => {
        'pickupAddress': pickupAddress,
        'pickupLat': pickupLat,
        'pickupLng': pickupLng,
        'dropoffAddress': dropoffAddress,
        'dropoffLat': dropoffLat,
        'dropoffLng': dropoffLng,
        'cargoType': cargoType,
        'cargoWeight': cargoWeight,
        'requiredVehicleType': requiredVehicleType,
        'expectedDeliveryDate': DateTime.utc(expectedDeliveryDate.year, expectedDeliveryDate.month, expectedDeliveryDate.day).toIso8601String(),
        if (cargoDimensions != null && cargoDimensions!.isNotEmpty) 'cargoDimensions': cargoDimensions,
        if (pickupContactName != null && pickupContactName!.isNotEmpty) 'pickupContactName': pickupContactName,
        if (pickupContactPhone != null && pickupContactPhone!.isNotEmpty) 'pickupContactPhone': pickupContactPhone,
        if (dropoffContactName != null && dropoffContactName!.isNotEmpty) 'dropoffContactName': dropoffContactName,
        if (dropoffContactPhone != null && dropoffContactPhone!.isNotEmpty) 'dropoffContactPhone': dropoffContactPhone,
        'isDraft': isDraft,
      };
}

class RoutePreview {
  const RoutePreview({required this.distanceKm, required this.durationMinutes, required this.isApproximate, this.polyline});

  final double distanceKm;
  final int durationMinutes;
  final bool isApproximate;

  /// Encoded OSRM road route drawn on the preview map; null when only an estimate exists (FR-CO-4).
  final String? polyline;
}

/// The cargo owner's side of a shipment: create, publish, compare bids,
/// book, confirm or cancel (FR-CO-2 to FR-CO-18).
class ShipmentRepository {
  ShipmentRepository(this._api);

  final ApiClient _api;

  Future<List<ShipmentModel>> listMine() async {
    final data = await _api.get('/shipments', query: {'limit': '100'});
    return asMapList(data).map(ShipmentModel.fromJson).toList();
  }

  Future<ShipmentModel> getById(String id) async =>
      ShipmentModel.fromJson(asMap(await _api.get('/shipments/$id')));

  Future<RoutePreview> previewRoute({
    required double pickupLat,
    required double pickupLng,
    required double dropoffLat,
    required double dropoffLng,
  }) async {
    final data = asMap(await _api.post('/shipments/preview-route', body: {
      'pickupLat': pickupLat,
      'pickupLng': pickupLng,
      'dropoffLat': dropoffLat,
      'dropoffLng': dropoffLng,
    }));
    return RoutePreview(
      distanceKm: asDouble(data['distanceKm']),
      durationMinutes: asInt(data['durationMinutes']),
      isApproximate: data['isDistanceApproximate'] == true,
      polyline: data['polyline'] as String?,
    );
  }

  /// Creates the shipment; with [publish] it is also published as Pending (FR-CO-5).
  /// Returns how many carriers fit it now; null for a draft or when that is not known (FR-RM-6).
  Future<int?> create(NewShipment shipment, {required bool publish}) async {
    final created = asMap(await _api.post('/shipments', body: shipment.toJson(isDraft: !publish)));
    return _matchedCarriers(created);
  }

  /// Publishes a draft and returns how many carriers fit it now (FR-RM-6).
  Future<int?> publish(String id) async => _matchedCarriers(asMap(await _api.post('/shipments/$id/publish')));

  static int? _matchedCarriers(Map<String, dynamic> shipment) => (shipment['matchedCarriers'] as num?)?.toInt();

  /// [expectedFare] is the fare the owner saw; the server refuses if the bid changed (FR-CO-7).
  Future<void> acceptBid(String shipmentId, String bidId, double expectedFare) =>
      _api.post('/shipments/$shipmentId/accept-bid', body: {'bidId': bidId, 'expectedFare': expectedFare});

  Future<void> confirmDelivery(String id) => _api.post('/shipments/$id/confirm-delivery');

  Future<void> cancel(String id, String reason) => _api.put('/shipments/$id/cancel', body: {'reason': reason});

  /// The owner reports that the booked driver did not arrive (no-show penalty).
  Future<void> flagNoShow(String id, {String? reason}) =>
      _api.post('/shipments/$id/no-show', body: {if (reason != null && reason.isNotEmpty) 'reason': reason});

  Future<ShipmentModel> repeat(String id) async =>
      ShipmentModel.fromJson(asMap(await _api.post('/shipments/$id/repeat')));
}
