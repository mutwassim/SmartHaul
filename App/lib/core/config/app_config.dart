/// Build-time settings. Override with --dart-define, for example:
/// flutter run --dart-define=API_BASE_URL=http://192.168.1.10:5000/api/v1
///                --dart-define=WS_URL=ws://192.168.1.10:5000/ws/tracking
class AppConfig {
  AppConfig._();

  /// 10.0.2.2 is the development machine as seen from the Android emulator.
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:5000/api/v1',
  );

  static const String wsUrl = String.fromEnvironment(
    'WS_URL',
    defaultValue: 'ws://10.0.2.2:5000/ws/tracking',
  );

  static const Duration requestTimeout = Duration(seconds: 20);

  /// Position reports at least this often during an active trip (FR-DR-12).
  static const Duration positionInterval = Duration(seconds: 30);

  /// While Accepting bids is on, the position is sent at most this often (FR-DR-19).
  static const Duration availabilityInterval = Duration(seconds: 60);

  /// Reports less accurate than this are never sent (FR-DR-12).
  static const double maxAccuracyMetres = 100;

  /// A proof-of-delivery image is shrunk before upload (FR-DR-14).
  static const int podImageMaxWidth = 1600;
  static const int podImageQuality = 70;
  static const int podMaxImages = 5;
}
