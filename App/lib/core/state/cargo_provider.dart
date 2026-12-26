import '../constants/app_constants.dart';
import '../models/shipment_model.dart';
import '../network/api_exception.dart';
import '../repositories/feedback_repository.dart';
import '../repositories/shipment_repository.dart';
import 'async_notifier.dart';

/// History filters (FR-CO-18). Active means Booked to Delivered.
enum HistoryFilter { all, pending, booked, active, completed, cancelled }

/// A place the cargo owner has used before, offered when creating a shipment (FR-CO-2).
class KnownPlace {
  const KnownPlace(this.address, this.lat, this.lng);
  final String address;
  final double lat;
  final double lng;
}

/// The cargo owner's shipments, bids and bookings (FR-CO-2 to FR-CO-18).
class CargoProvider extends AsyncNotifier {
  CargoProvider(this._shipments, this._feedback);

  final ShipmentRepository _shipments;
  final FeedbackRepository _feedback;

  List<ShipmentModel> shipments = const [];

  /// Shipment whose bids are open on the comparison screen.
  ShipmentModel? selected;

  /// True when the shipment just published fits no available vehicle yet (FR-RM-6).
  bool noVehicleMatches = false;

  /// Route estimate shown while the owner fills the create form (FR-CO-3).
  RoutePreview? routePreview;

  /// Ratings of the bidder whose summary is open (FR-CO-6).
  List<RatingEntry> bidderRatings = const [];

  /// Filter chosen on the history screen (FR-CO-18).
  HistoryFilter historyFilter = HistoryFilter.all;

  void setHistoryFilter(HistoryFilter filter) {
    historyFilter = filter;
    notifyListeners();
  }

  /// Whether [shipment] belongs under [filter] in the history (FR-CO-18).
  static bool matchesHistory(ShipmentModel shipment, HistoryFilter filter) => switch (filter) {
        HistoryFilter.all => true,
        HistoryFilter.pending => shipment.status == ShipmentStatus.pending && !shipment.isDraft,
        HistoryFilter.booked => shipment.status == ShipmentStatus.assigned,
        HistoryFilter.active => const {
            ShipmentStatus.assigned,
            ShipmentStatus.atPickup,
            ShipmentStatus.loaded,
            ShipmentStatus.inTransit,
            ShipmentStatus.atDestination,
            ShipmentStatus.delivered,
          }.contains(shipment.status),
        HistoryFilter.completed => shipment.status == ShipmentStatus.completed,
        HistoryFilter.cancelled => shipment.status == ShipmentStatus.cancelled,
      };

  List<ShipmentModel> history(HistoryFilter filter) =>
      shipments.where((s) => matchesHistory(s, filter)).toList(growable: false);

  /// Pickup and drop-off places from earlier shipments, newest first, each once (FR-CO-2).
  List<KnownPlace> get previousPlaces {
    final seen = <String>{};
    final places = <KnownPlace>[];
    for (final s in shipments) {
      for (final place in [
        KnownPlace(s.pickupAddress, s.pickupLat, s.pickupLng),
        KnownPlace(s.dropoffAddress, s.dropoffLat, s.dropoffLng),
      ]) {
        if (place.address.isEmpty || !seen.add(place.address.toLowerCase())) continue;
        places.add(place);
      }
    }
    return places;
  }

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
        noVehicleMatches = false;
        final matched = await _shipments.create(shipment, publish: publish);
        noVehicleMatches = matched == 0;
        shipments = await _shipments.listMine();
      });

  Future<bool> publishDraft(String id) => run(() async {
        noVehicleMatches = false;
        noVehicleMatches = await _shipments.publish(id) == 0;
        shipments = await _shipments.listMine();
      });

  /// When the server refuses, the bids are loaded again so the owner sees the new fare, or that the
  /// bid is gone, next to the reason (FR-CO-7).
  Future<bool> acceptBid(ShipmentModel shipment, String bidId, double expectedFare) => run(() async {
        try {
          await _shipments.acceptBid(shipment.id, bidId, expectedFare);
        } on ApiException {
          try {
            selected = await _shipments.getById(shipment.id);
          } on ApiException {
            // Keep the reason of the refusal, which matters more than the failed reload.
          }
          rethrow;
        }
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

  /// Loads the ratings shown in the bidder summary (FR-CO-6).
  Future<bool> loadRatings(String userId) => run(() async {
        bidderRatings = const [];
        bidderRatings = await _feedback.ratingsOf(userId);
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
    noVehicleMatches = false;
    routePreview = null;
    bidderRatings = const [];
    historyFilter = HistoryFilter.all;
    clearError();
  }

  static bool _isFinished(ShipmentStatus status) =>
      status == ShipmentStatus.delivered ||
      status == ShipmentStatus.completed ||
      status == ShipmentStatus.cancelled;
}
