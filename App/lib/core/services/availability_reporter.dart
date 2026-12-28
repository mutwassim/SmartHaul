import 'dart:async';

import 'package:geolocator/geolocator.dart';

import '../config/app_config.dart';
import '../localization/app_localizations.dart';
import '../repositories/driver_repository.dart';

enum LocationStartResult { started, serviceOff, permissionDenied }

/// What DriverProvider needs from Accepting bids position sharing; tests supply a fake.
abstract class AvailabilitySharing {
  Future<LocationStartResult> start();
  Future<void> stop();
}

/// Sends the driver's position to the backend while Accepting bids is on and no trip is
/// active, so matching can use the real distance to a pickup (FR-DR-19, FR-RM-4). The
/// position is sent at most once every [AppConfig.availabilityInterval]; a failed send is
/// dropped because the next one replaces it.
class AvailabilityReporter implements AvailabilitySharing {
  AvailabilityReporter(this._drivers);

  final DriverRepository _drivers;

  StreamSubscription<Position>? _subscription;
  DateTime? _lastSent;

  bool get isRunning => _subscription != null;

  @override
  Future<LocationStartResult> start() async {
    if (isRunning) return LocationStartResult.started;
    if (!await Geolocator.isLocationServiceEnabled()) return LocationStartResult.serviceOff;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      return LocationStartResult.permissionDenied;
    }
    _subscription = Geolocator.getPositionStream(
      locationSettings: AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 100,
        intervalDuration: AppConfig.availabilityInterval,
        foregroundNotificationConfig: ForegroundNotificationConfig(
          notificationTitle: AppLocalizations.current.translate('acceptingBidsNoticeTitle'),
          notificationText: AppLocalizations.current.translate('acceptingBidsNoticeText'),
        ),
      ),
    ).listen(_onPosition);
    return LocationStartResult.started;
  }

  @override
  Future<void> stop() async {
    await _subscription?.cancel();
    _subscription = null;
    _lastSent = null;
  }

  void _onPosition(Position position) {
    if (position.accuracy <= 0 || position.accuracy > AppConfig.maxAccuracyMetres) return;
    final now = DateTime.now();
    final last = _lastSent;
    if (last != null && now.difference(last) < AppConfig.availabilityInterval) return;
    _lastSent = now;
    unawaited(_send(position));
  }

  Future<void> _send(Position position) async {
    try {
      await _drivers.reportPosition(position.latitude, position.longitude);
    } catch (_) {
      // The next position replaces this one.
    }
  }
}
