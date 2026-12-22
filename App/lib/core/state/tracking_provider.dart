import 'dart:async';

import '../repositories/tracking_repository.dart';
import '../services/tracking_socket.dart';
import 'async_notifier.dart';

/// Live tracking for the owner: the stored snapshot, then socket updates
/// (FR-RT-1, FR-RT-3, FR-RT-7, FR-RT-8).
class TrackingProvider extends AsyncNotifier {
  TrackingProvider(this._tracking, this._socket);

  final TrackingRepository _tracking;
  final TrackingSocket _socket;

  StreamSubscription<PositionUpdate>? _subscription;
  String? _tripId;

  TrackingSnapshot? snapshot;
  double? latitude;
  double? longitude;
  double remainingDistanceKm = 0;
  int estimatedArrivalMinutes = 0;

  /// False when the live connection is down; the last stored position still shows.
  bool isLive = false;

  Future<bool> watch(String shipmentId, String token, {String? tripId}) async {
    await stopWatching();
    final ok = await run(() async {
      final data = await _tracking.forShipment(shipmentId);
      snapshot = data;
      latitude = data.latitude;
      longitude = data.longitude;
      remainingDistanceKm = data.remainingDistanceKm;
      estimatedArrivalMinutes = data.estimatedArrivalMinutes;
    });
    if (!ok) return false;

    _tripId = tripId;
    isLive = await _socket.connect(token);
    if (isLive && tripId != null) {
      _socket.joinTrip(tripId);
      _subscription = _socket.updates.where((u) => u.tripId == tripId).listen(_onUpdate);
    }
    notifyListeners();
    return true;
  }

  void _onUpdate(PositionUpdate update) {
    latitude = update.latitude;
    longitude = update.longitude;
    remainingDistanceKm = update.remainingDistanceKm;
    estimatedArrivalMinutes = update.estimatedArrivalMinutes;
    notifyListeners();
  }

  Future<void> stopWatching() async {
    await _subscription?.cancel();
    _subscription = null;
    final tripId = _tripId;
    if (tripId != null) _socket.leaveTrip(tripId);
    _tripId = null;
    isLive = false;
    await _socket.close();
  }

  Future<void> reset() async {
    await stopWatching();
    snapshot = null;
    latitude = null;
    longitude = null;
    clearError();
  }

  @override
  void dispose() {
    unawaited(stopWatching());
    super.dispose();
  }
}
