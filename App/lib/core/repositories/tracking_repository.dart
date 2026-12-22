import '../models/json_utils.dart';
import '../network/api_client.dart';

class TrackingSnapshot {
  const TrackingSnapshot({
    required this.remainingDistanceKm,
    required this.estimatedArrivalMinutes,
    required this.isInterrupted,
    this.latitude,
    this.longitude,
  });

  factory TrackingSnapshot.fromJson(Map<String, dynamic> json) {
    final position = asMap(json['latestPosition']);
    return TrackingSnapshot(
      remainingDistanceKm: asDouble(json['remainingDistanceKm']),
      estimatedArrivalMinutes: asInt(json['estimatedArrivalMinutes']),
      isInterrupted: json['isInterrupted'] == true,
      latitude: position.isEmpty ? null : asDouble(position['latitude']),
      longitude: position.isEmpty ? null : asDouble(position['longitude']),
    );
  }

  final double remainingDistanceKm;
  final int estimatedArrivalMinutes;
  final bool isInterrupted; // tracking unavailable (FR-RT-8)
  final double? latitude;
  final double? longitude;
}

/// The stored side of tracking (FR-RT-3, FR-RT-6, FR-RT-7). Live updates come
/// over the WebSocket, see TrackingSocket.
class TrackingRepository {
  TrackingRepository(this._api);

  final ApiClient _api;

  Future<TrackingSnapshot> forShipment(String shipmentId) async =>
      TrackingSnapshot.fromJson(asMap(await _api.get('/tracking/shipment/$shipmentId')));
}
