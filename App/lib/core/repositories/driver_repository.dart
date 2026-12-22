import 'dart:io';

import '../models/json_utils.dart';
import '../models/shipment_model.dart';
import '../models/vehicle_model.dart';
import '../network/api_client.dart';

class DriverEarnings {
  const DriverEarnings({required this.completedTrips, required this.totalEarned, required this.pendingSettlement});

  final int completedTrips;
  final double totalEarned;
  final double pendingSettlement;
}

class PenaltySummary {
  const PenaltySummary({required this.activeThisMonth, required this.limit});

  final int activeThisMonth;
  final int limit;
}

/// The driver's side: matched loads, bids, the active trip, proof of delivery,
/// vehicles and earnings (FR-DR-2 to FR-DR-16).
class DriverRepository {
  DriverRepository(this._api);

  final ApiClient _api;

  Future<List<ShipmentModel>> matchedShipments() async =>
      asMapList(await _api.get('/driver/matched-shipments')).map(ShipmentModel.fromJson).toList();

  /// One matched load with all its details and the route (FR-DR-5, FR-RT-3).
  Future<ShipmentModel> matchedShipment(String id) async =>
      ShipmentModel.fromJson(asMap(await _api.get('/driver/matched-shipments/$id')));

  /// The Accepting bids switch as the server holds it (FR-DR-19). True when the profile does not say.
  Future<bool> fetchAcceptingBids() async => asMap(await _api.get('/users/me'))['isAcceptingBids'] == true;

  Future<void> setAcceptingBids(bool accepting) => _api.put('/driver/availability', body: {'accepting': accepting});

  Future<void> reportPosition(double latitude, double longitude) =>
      _api.post('/driver/location', body: {'latitude': latitude, 'longitude': longitude});

  Future<void> submitBid({
    required String shipmentId,
    required double proposedFare,
    required DateTime estimatedDelivery,
    String? vehicleId,
  }) =>
      _api.post('/driver/bids', body: {
        'shipmentId': shipmentId,
        'proposedFare': proposedFare,
        'estimatedDeliveryTime': estimatedDelivery.toUtc().toIso8601String(),
        if (vehicleId != null) 'vehicleId': vehicleId,
      });

  Future<void> reviseBid(String bidId, {double? proposedFare, DateTime? estimatedDelivery}) =>
      _api.put('/driver/bids/$bidId', body: {
        if (proposedFare != null) 'proposedFare': proposedFare,
        if (estimatedDelivery != null) 'estimatedDeliveryTime': estimatedDelivery.toUtc().toIso8601String(),
      });

  Future<void> withdrawBid(String bidId) => _api.delete('/driver/bids/$bidId');

  /// The trip the driver is running now, or null (FR-DR-8).
  Future<ShipmentModel?> activeTrip() async {
    final data = await _api.get('/driver/active-trip');
    final trip = asMap(data);
    if (trip.isEmpty) return null;
    final shipment = asMap(trip['shipment']);
    // The trip payload nests the shipment; give the model the trip it belongs to.
    return ShipmentModel.fromJson({
      ...shipment,
      'trip': {
        'id': trip['id'],
        'vehicle': trip['vehicle'],
      },
    });
  }

  /// [timestamp] is the moment the driver acted, kept when the update was queued offline.
  Future<void> updateTripStatus(String tripId, String status, {String? note, DateTime? timestamp}) =>
      _api.post('/driver/trips/$tripId/status', body: {
        'status': status,
        if (note != null && note.isNotEmpty) 'note': note,
        if (timestamp != null) 'timestamp': timestamp.toUtc().toIso8601String(),
      });

  Future<void> syncOfflineStatuses(String tripId, List<Map<String, dynamic>> statusUpdates) =>
      _api.post('/driver/trips/$tripId/status/batch-sync', body: {'statusUpdates': statusUpdates});

  Future<void> syncOfflinePositions(String tripId, List<Map<String, dynamic>> positions) =>
      _api.post('/driver/trips/$tripId/positions/batch-sync', body: {'positions': positions});

  Future<void> uploadProofOfDelivery(String tripId, List<File> images, {String? note}) async {
    final files = [
      for (final image in images) await ApiClient.imagePart('podImages', image.path),
    ];
    await _api.upload(
      '/driver/trips/$tripId/proof-of-delivery',
      fields: {if (note != null && note.isNotEmpty) 'note': note},
      files: files,
    );
  }

  /// Earnings for trips completed between [from] and [to], or all time (FR-DR-16).
  Future<DriverEarnings> earnings({DateTime? from, DateTime? to}) async {
    final data = asMap(await _api.get('/driver/earnings', query: {
      if (from != null) 'from': _day(from),
      if (to != null) 'to': _day(to),
    }));
    return DriverEarnings(
      completedTrips: asInt(data['totalCompletedTrips']),
      totalEarned: asDouble(data['totalEarningsPKR']),
      pendingSettlement: asDouble(data['pendingSettlementPKR']),
    );
  }

  Future<PenaltySummary> penalties() async {
    final data = asMap(await _api.get('/driver/penalties'));
    return PenaltySummary(activeThisMonth: asInt(data['activeThisMonth']), limit: asInt(data['limit'], 3));
  }

  // Owner-driver vehicle (FR-DR-2)
  Future<List<VehicleModel>> vehicles() async =>
      asMapList(await _api.get('/driver/vehicles')).map(VehicleModel.fromJson).toList();

  Future<void> addVehicle({
    required String registrationNumber,
    required String vehicleType,
    required double ratedCapacity,
    required String model,
    required int year,
  }) =>
      _api.post('/driver/vehicles', body: {
        'registrationNumber': registrationNumber,
        'vehicleType': vehicleType,
        'ratedCapacity': ratedCapacity,
        'model': model,
        'year': year,
      });

  /// Model and year can change after registration; type, plate and capacity cannot (FR-DR-2).
  Future<void> updateVehicleDetails(String vehicleId, {required String model, required int year}) =>
      _api.put('/driver/vehicles/$vehicleId', body: {'model': model, 'year': year});

  static String _day(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  /// Available or Unavailable (FR-DR-2); an Unavailable vehicle is not matched.
  Future<void> setVehicleAvailability(String vehicleId, bool available) =>
      _api.put('/driver/vehicles/$vehicleId', body: {'availabilityStatus': available ? 'AVAILABLE' : 'INACTIVE'});

  // Fleet invitations (FR-FO-6)
  Future<List<Map<String, dynamic>>> fleetInvitations() async =>
      asMapList(await _api.get('/driver/fleet-invitations'));

  Future<void> answerFleetInvitation(String id, {required bool accept}) =>
      _api.post('/driver/fleet-invitations/$id/${accept ? 'accept' : 'decline'}');
}
