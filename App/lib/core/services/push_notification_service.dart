import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Handles Firebase Cloud Messaging setup for the app.
/// Failures never stop the app: notifications still reach the in-app inbox.
class PushNotificationService {
  PushNotificationService._();
  static final PushNotificationService instance = PushNotificationService._();

  final StreamController<RemoteMessage> _foregroundController =
      StreamController<RemoteMessage>.broadcast();

  bool _initialized = false;
  String? _token;

  /// Latest FCM device token, or null when push is unavailable.
  /// Send this to the backend as `deviceToken` (with `platform: 'android'`) when logging in.
  String? get token => _token;

  /// Messages received while the app is open.
  Stream<RemoteMessage> get foregroundMessages => _foregroundController.stream;

  /// Emits whenever Firebase rotates the device token.
  Stream<String> get tokenRefreshes =>
      _initialized ? FirebaseMessaging.instance.onTokenRefresh : const Stream<String>.empty();

  Future<void> initialize() async {
    if (_initialized) return;
    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;

      // Android 13+ needs the runtime notification permission
      await messaging.requestPermission();

      _token = await messaging.getToken();
      messaging.onTokenRefresh.listen((newToken) => _token = newToken);

      FirebaseMessaging.onMessage.listen(_foregroundController.add);
      _initialized = true;
    } catch (error) {
      debugPrint('Push notifications unavailable: $error');
    }
  }
}
