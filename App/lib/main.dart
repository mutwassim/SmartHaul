import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'core/config/app_config.dart';

import 'app.dart';
import 'core/app_services.dart';
import 'core/services/firebase_push_token_source.dart';
import 'core/services/push_notification_service.dart';
import 'core/storage/session_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (kReleaseMode && Uri.parse(AppConfig.apiBaseUrl).scheme != 'https') {
    throw StateError('Set a secure API_BASE_URL for release builds.');
  }
  await PushNotificationService.instance.initialize();
  final store = await SessionStore.open();
  final services = AppServices.create(store, push: const FirebasePushTokenSource());
  runApp(Listener(
    onPointerDown: (_) => services.auth.recordActivity(),
    child: SmartHaulApp(services: services),
  ));
}
