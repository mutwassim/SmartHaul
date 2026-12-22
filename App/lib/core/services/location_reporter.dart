import 'dart:async';

import 'package:geolocator/geolocator.dart';

import '../config/app_config.dart';
import '../repositories/driver_repository.dart';
import 'tracking_socket.dart';

enum LocationStartResult { started, serviceOff, permissionDenied }

/// What DriverProvider needs from location sharing; tests supply a fake.
abstract class LocationSharing {
  Future<LocationStartResult> start(String tripId);
  Future<void> stop();
}

/// Sends the driver's position while a trip is active (FR-DR-12, FR-RT-12):
/// live over the socket, queued and sent in a batch when the socket is down.
class LocationReporter implements LocationSharing {
  LocationReporter(this._socket, this._drivers);

  final TrackingSocket _socket;
  final DriverRepository _drivers;

  StreamSubscription<Position>? _subscription;
  Timer? _flushTimer;
  final List<Map<String, dynamic>> _queue = [];
  String? _tripId;

  bool get isRunning => _subscription != null;

  @override
  Future<LocationStartResult> start(String tripId) async {
    if (_tripId == tripId && isRunning) return LocationStartResult.started;
    await stop();

    if (!await Geolocator.isLocationServiceEnabled()) return LocationStartResult.serviceOff;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      return LocationStartResult.permissionDenied;
    }

    _tripId = tripId;
    _socket.joinTrip(tripId);
    _subscription = Geolocator.getPositionStream(
      locationSettings: AndroidSettings(
        accuracy: LocationAccuracy.high,
        intervalDuration: AppConfig.positionInterval,
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'SmartHaul trip in progress',
          notificationText: 'Sharing your location with the cargo owner',
          enableWakeLock: true,
        ),
      ),
    ).listen(_onPosition);
    _flushTimer = Timer.periodic(AppConfig.positionInterval, (_) => _flush());
    return LocationStartResult.started;
  }

  /// Stops after Delivered or Cancelled (FR-RT-2).
  @override
  Future<void> stop() async {
    await _subscription?.cancel();
    _subscription = null;
    _flushTimer?.cancel();
    _flushTimer = null;
    final tripId = _tripId;
    _tripId = null;
    if (tripId != null) {
      await _flushFor(tripId);
      _socket.leaveTrip(tripId);
    }
    _queue.clear();
  }

  void _onPosition(Position position) {
    final tripId = _tripId;
    if (tripId == null) return;
    // A report with poor accuracy is discarded, never sent (FR-DR-12).
    if (position.accuracy <= 0 || position.accuracy > AppConfig.maxAccuracyMetres) return;

    final reportedAt = DateTime.now();
    final sent = _socket.sendLocation(
      tripId,
      latitude: position.latitude,
      longitude: position.longitude,
      accuracy: position.accuracy,
      timestamp: reportedAt,
    );
    if (!sent) {
      _queue.add({
        'latitude': position.latitude,
        'longitude': position.longitude,
        'accuracy': position.accuracy,
        'timestamp': reportedAt.toUtc().toIso8601String(),
      });
      if (_queue.length > 500) _queue.removeAt(0);
    }
  }

  Future<void> _flush() async {
    final tripId = _tripId;
    if (tripId != null) await _flushFor(tripId);
  }

  Future<void> _flushFor(String tripId) async {
    if (_queue.isEmpty) return;
    final batch = List<Map<String, dynamic>>.of(_queue);
    try {
      await _drivers.syncOfflinePositions(tripId, batch);
      _queue.removeRange(0, batch.length);
    } catch (_) {
      // Still offline: the batch stays queued for the next attempt.
    }
  }
}
