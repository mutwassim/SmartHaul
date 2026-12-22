import '../state/auth_provider.dart';
import 'push_notification_service.dart';

/// Gives AuthProvider the Firebase device token without it knowing Firebase.
class FirebasePushTokenSource implements PushTokenSource {
  const FirebasePushTokenSource();

  @override
  String? get token => PushNotificationService.instance.token;

  @override
  Stream<String> get tokenRefreshes => PushNotificationService.instance.tokenRefreshes;
}
