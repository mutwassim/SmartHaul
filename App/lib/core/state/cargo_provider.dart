import '../constants/app_constants.dart';
import '../models/shipment_model.dart';
import '../repositories/feedback_repository.dart';
import '../repositories/shipment_repository.dart';
import 'async_notifier.dart';

/// The cargo owner's shipments, bids and bookings (FR-CO-2 to FR-CO-18).
class CargoProvider extends AsyncNotifier {
  CargoProvider(this._shipments, this._feedback);

  final ShipmentRepository _shipments;
  final FeedbackRepository _feedback;

  List<ShipmentModel> shipments = const [];

  /// Shipment whose bids are open on the comparison screen.
  ShipmentModel? selected;

  /// Route estimate shown while the owner fills the create form (FR-CO-3).
  RoutePreview? routePreview;

  List<ShipmentModel> get active =>
      shipments.where((s) => !s.isDraft && !_isFinished(s.status)).toList(growable: false);

  /// Shipment currently moving, for the home card and the tracking tab.
  ShipmentModel? get inProgress {
    for (final shipment in shipments) {
      if (shipment.activeMilestoneIndex >= 0 && !_isFinished(shipment.status)) return shipment;
    }
    return null;
  }

  Future<bool> load() => run(() async {
        shipments = await _shipments.listMine();
      });

  /// Reloads one shipment with its bids (FR-CO-6).
  Future<bool> open(String id) => run(() async {
        selected = await _shipments.getById(id);
      });

  Future<bool> previewRoute({
    required double pickupLat,
    required double pickupLng,
    required double dropoffLat,
    required double dropoffLng,
  }) =>
      run(() async {
        routePreview = await _shipments.previewRoute(
          pickupLat: pickupLat,
          pickupLng: pickupLng,
          dropoffLat: dropoffLat,
          dropoffLng: dropoffLng,
        );
      });

  void clearRoutePreview() {
    routePreview = null;
    notifyListeners();
  }

  Future<bool> create(NewShipment shipment, {required bool publish}) => run(() async {
        await _shipments.create(shipment, publish: publish);
        shipments = await _shipments.listMine();
      });

  Future<bool> publishDraft(String id) => run(() async {
        await _shipments.publish(id);
        shipments = await _shipments.listMine();
      });

  Future<bool> acceptBid(ShipmentModel shipment, String bidId, double expectedFare) => run(() async {
        await _shipments.acceptBid(shipment.id, bidId, expectedFare);
        selected = await _shipments.getById(shipment.id);
        shipments = await _shipments.listMine();
      });

  Future<bool> confirmDelivery(String id) => run(() async {
        await _shipments.confirmDelivery(id);
        shipments = await _shipments.listMine();
      });

  Future<bool> cancel(String id, String reason) => run(() async {
        await _shipments.cancel(id, reason);
        shipments = await _shipments.listMine();
      });

  Future<bool> flagNoShow(String id, {String? reason}) => run(() async {
        await _shipments.flagNoShow(id, reason: reason);
        shipments = await _shipments.listMine();
      });

  Future<bool> repeat(String id) => run(() async {
        await _shipments.repeat(id);
        shipments = await _shipments.listMine();
      });

  Future<bool> rate(String shipmentId, int score, {String? review}) =>
      run(() => _feedback.rate(shipmentId, score, review: review));

  Future<bool> complain({
    required String shipmentId,
    required String category,
    required String description,
    List<String> imagePaths = const [],
  }) =>
      run(() => _feedback.raiseComplaint(
            shipmentId: shipmentId,
            category: category,
            description: description,
            imagePaths: imagePaths,
          ));

  void reset() {
    shipments = const [];
    selected = null;
    routePreview = null;
    clearError();
  }

  static bool _isFinished(ShipmentStatus status) =>
      status == ShipmentStatus.delivered ||
      status == ShipmentStatus.completed ||
      status == ShipmentStatus.cancelled;
}
