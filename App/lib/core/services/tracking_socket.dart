import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../config/app_config.dart';

class PositionUpdate {
  const PositionUpdate({
    required this.tripId,
    required this.latitude,
    required this.longitude,
    required this.remainingDistanceKm,
    required this.estimatedArrivalMinutes,
  });

  final String tripId;
  final double latitude;
  final double longitude;
  final double remainingDistanceKm;
  final int estimatedArrivalMinutes;
}

/// The live tracking connection (FR-RT-1, FR-RT-7, FR-RT-12). The session
/// token travels in the Authorization header, not in the URL.
class TrackingSocket {
  TrackingSocket({String? url}) : _url = url ?? AppConfig.wsUrl;

  final String _url;
  WebSocketChannel? _channel;
  final StreamController<PositionUpdate> _updates = StreamController<PositionUpdate>.broadcast();

  Stream<PositionUpdate> get updates => _updates.stream;

  /// Opens the connection; returns false when the server cannot be reached.
  Future<bool> connect(String token) async {
    await close();
    try {
      final channel = IOWebSocketChannel.connect(Uri.parse(_url), headers: {'Authorization': 'Bearer $token'});
      await channel.ready;
      _channel = channel;
      channel.stream.listen(_onMessage, onDone: _onClosed, onError: (Object _) => _onClosed());
      return true;
    } catch (error) {
      debugPrint('Tracking socket unavailable: $error');
      _channel = null;
      return false;
    }
  }

  void joinTrip(String tripId) => _send({'action': 'JOIN_TRIP', 'tripId': tripId});

  void leaveTrip(String tripId) => _send({'action': 'LEAVE_TRIP', 'tripId': tripId});

  /// Returns false when the report could not be sent, so the caller can queue it.
  bool sendLocation(
    String tripId, {
    required double latitude,
    required double longitude,
    required double accuracy,
    required DateTime timestamp,
  }) =>
      _send({
        'action': 'LOCATION_UPDATE',
        'tripId': tripId,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'timestamp': timestamp.toUtc().toIso8601String(),
      });

  Future<void> close() async {
    final channel = _channel;
    _channel = null;
    await channel?.sink.close();
  }

  bool _send(Map<String, dynamic> message) {
    final channel = _channel;
    if (channel == null) return false;
    channel.sink.add(jsonEncode(message));
    return true;
  }

  void _onMessage(dynamic raw) {
    if (raw is! String) return;
    final Object? decoded;
    try {
      decoded = jsonDecode(raw);
    } on FormatException {
      return;
    }
    if (decoded is! Map<String, dynamic> || decoded['event'] != 'POSITION_UPDATE') return;
    final position = decoded['position'];
    if (position is! Map<String, dynamic>) return;
    _updates.add(PositionUpdate(
      tripId: (decoded['tripId'] ?? '') as String,
      latitude: (position['latitude'] as num).toDouble(),
      longitude: (position['longitude'] as num).toDouble(),
      remainingDistanceKm: (decoded['remainingDistanceKm'] as num?)?.toDouble() ?? 0,
      estimatedArrivalMinutes: (decoded['estimatedArrivalMinutes'] as num?)?.toInt() ?? 0,
    ));
  }

  void _onClosed() => _channel = null;
}
