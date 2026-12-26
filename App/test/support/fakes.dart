import 'package:shared_preferences/shared_preferences.dart';
import 'package:smarthaul/core/app_services.dart';
import 'package:smarthaul/core/network/api_client.dart';
import 'package:smarthaul/core/repositories/auth_repository.dart';
import 'package:smarthaul/core/repositories/document_repository.dart';
import 'package:smarthaul/core/repositories/driver_repository.dart';
import 'package:smarthaul/core/repositories/feedback_repository.dart';
import 'package:smarthaul/core/repositories/notification_repository.dart';
import 'package:smarthaul/core/repositories/payment_repository.dart';
import 'package:smarthaul/core/repositories/shipment_repository.dart';
import 'package:smarthaul/core/repositories/tracking_repository.dart';
import 'package:smarthaul/core/services/availability_reporter.dart';
import 'package:smarthaul/core/services/location_reporter.dart';
import 'package:smarthaul/core/services/tracking_socket.dart';
import 'package:smarthaul/core/state/app_state_provider.dart';
import 'package:smarthaul/core/state/auth_provider.dart';
import 'package:smarthaul/core/state/cargo_provider.dart';
import 'package:smarthaul/core/state/document_provider.dart';
import 'package:smarthaul/core/state/driver_provider.dart';
import 'package:smarthaul/core/state/notification_provider.dart';
import 'package:smarthaul/core/state/payment_provider.dart';
import 'package:smarthaul/core/state/tracking_provider.dart';
import 'package:smarthaul/core/storage/session_store.dart';

import 'fake_api.dart';

class FakeLocation implements LocationSharing {
  final List<String> started = [];
  int stops = 0;

  @override
  Future<LocationStartResult> start(String tripId) async {
    started.add(tripId);
    return LocationStartResult.started;
  }

  @override
  Future<void> stop() async => stops++;
}

class FakeAvailability implements AvailabilitySharing {
  int starts = 0;
  int stops = 0;

  @override
  Future<LocationStartResult> start() async {
    starts++;
    return LocationStartResult.started;
  }

  @override
  Future<void> stop() async => stops++;
}

class FakeSocket extends TrackingSocket {
  @override
  Future<bool> connect(String token) async => false;
  @override
  void joinTrip(String tripId) {}
  @override
  void leaveTrip(String tripId) {}
  @override
  Future<void> close() async {}
}

/// All providers over a FakeApi and fake location sharing, with the common
/// notification and payment endpoints answered.
Future<({AppServices services, FakeApi api, FakeLocation location, FakeAvailability availability})> buildServices({
  Map<String, Object> prefs = const {},
}) async {
  SharedPreferences.setMockInitialValues(prefs);
  final store = SessionStore(await SharedPreferences.getInstance(), initialToken: prefs['auth_token'] as String?);
  final api = FakeApi()
    ..on('GET /notifications', (_, __) => {'notifications': [], 'unreadCount': 0})
    ..on('GET /driver/fleet-invitations', (_, __) => [])
    ..on('GET /payments', (_, __) => []);
  final location = FakeLocation();
  final availability = FakeAvailability();
  final ApiClient client = api;
  final drivers = DriverRepository(client);
  final services = AppServices(
    appState: AppStateProvider(store),
    auth: AuthProvider(AuthRepository(client), client, store),
    cargo: CargoProvider(ShipmentRepository(client), FeedbackRepository(client)),
    driver: DriverProvider(drivers, location, availability),
    documents: DocumentProvider(DocumentRepository(client)),
    payments: PaymentProvider(PaymentRepository(client)),
    notifications: NotificationProvider(NotificationRepository(client)),
    tracking: TrackingProvider(TrackingRepository(client), FakeSocket()),
  );
  return (services: services, api: api, location: location, availability: availability);
}
