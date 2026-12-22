import 'network/api_client.dart';
import 'repositories/auth_repository.dart';
import 'repositories/document_repository.dart';
import 'repositories/driver_repository.dart';
import 'repositories/feedback_repository.dart';
import 'repositories/notification_repository.dart';
import 'repositories/payment_repository.dart';
import 'repositories/shipment_repository.dart';
import 'repositories/tracking_repository.dart';
import 'services/availability_reporter.dart';
import 'services/location_reporter.dart';
import 'services/tracking_socket.dart';
import 'state/app_state_provider.dart';
import 'state/auth_provider.dart';
import 'state/cargo_provider.dart';
import 'state/document_provider.dart';
import 'state/driver_provider.dart';
import 'state/notification_provider.dart';
import 'state/payment_provider.dart';
import 'state/tracking_provider.dart';
import 'storage/session_store.dart';

/// Every provider the app uses, built once at start-up. Tests build the same
/// providers over fake repositories and hand them to SmartHaulApp.
class AppServices {
  AppServices({
    required this.appState,
    required this.auth,
    required this.cargo,
    required this.driver,
    required this.documents,
    required this.payments,
    required this.notifications,
    required this.tracking,
  }) {
    // The session ending clears every feature provider so no data leaks
    // into the next account (FR-SV-7).
    auth.onSignedOut = () {
      cargo.reset();
      driver.reset();
      documents.reset();
      payments.reset();
      notifications.reset();
      tracking.reset();
    };
  }

  factory AppServices.create(SessionStore store, {PushTokenSource? push}) {
    final api = ApiClient();
    final socket = TrackingSocket();
    final drivers = DriverRepository(api);
    return AppServices(
      appState: AppStateProvider(store),
      auth: AuthProvider(AuthRepository(api), api, store, push: push),
      cargo: CargoProvider(ShipmentRepository(api), FeedbackRepository(api)),
      driver: DriverProvider(drivers, LocationReporter(socket, drivers), AvailabilityReporter(drivers)),
      documents: DocumentProvider(DocumentRepository(api)),
      payments: PaymentProvider(PaymentRepository(api)),
      notifications: NotificationProvider(NotificationRepository(api)),
      tracking: TrackingProvider(TrackingRepository(api), TrackingSocket()),
    );
  }

  final AppStateProvider appState;
  final AuthProvider auth;
  final CargoProvider cargo;
  final DriverProvider driver;
  final DocumentProvider documents;
  final PaymentProvider payments;
  final NotificationProvider notifications;
  final TrackingProvider tracking;
}
