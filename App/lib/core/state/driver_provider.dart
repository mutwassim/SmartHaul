import 'dart:io';

import '../constants/app_constants.dart';
import '../config/app_config.dart';
import '../models/enum_codec.dart';
import '../models/shipment_model.dart';
import '../models/vehicle_model.dart';
import '../network/api_exception.dart';
import '../repositories/driver_repository.dart';
import '../services/availability_reporter.dart';
import '../services/location_reporter.dart';
import 'async_notifier.dart';

class _QueuedStatus {
  _QueuedStatus(this.status, this.at, this.note);

  final String status;
  final DateTime at;
  final String? note;

  Map<String, dynamic> toJson() => {
        'status': status,
        'timestamp': at.toUtc().toIso8601String(),
        if (note != null) 'note': note,
      };
}

/// The driver's loads, bids, active trip, vehicle and earnings (FR-DR-2 to FR-DR-16).
/// Filters on the matched list, applied in the app (FR-DR-4). Empty fields do not filter;
/// set fields combine with AND.
class LoadFilter {
  const LoadFilter({this.pickup = '', this.dropoff = '', this.cargoType = '', this.vehicleType = '', this.deliverBy});

  final String pickup;
  final String dropoff;
  final String cargoType;
  final String vehicleType;

  /// Loads whose expected delivery date is on or before this day.
  final DateTime? deliverBy;

  bool get isEmpty => pickup.isEmpty && dropoff.isEmpty && cargoType.isEmpty && vehicleType.isEmpty && deliverBy == null;

  bool matches(ShipmentModel load) {
    bool contains(String text, String part) => part.isEmpty || text.toLowerCase().contains(part.trim().toLowerCase());
    if (!contains(load.pickupAddress, pickup)) return false;
    if (!contains(load.dropoffAddress, dropoff)) return false;
    if (cargoType.isNotEmpty && load.cargoTypeCode != cargoType) return false;
    if (vehicleType.isNotEmpty && load.vehicleTypeCode != vehicleType) return false;
    final by = deliverBy;
    if (by != null) {
      final due = load.expectedDeliveryDate;
      if (due == null) return false;
      final endOfDay = DateTime(by.year, by.month, by.day).add(const Duration(days: 1));
      if (!due.toLocal().isBefore(endOfDay)) return false;
    }
    return true;
  }

  List<ShipmentModel> apply(List<ShipmentModel> loads) => [for (final load in loads) if (matches(load)) load];
}

class DriverProvider extends AsyncNotifier {
  DriverProvider(this._drivers, this._location, [this._availability]);

  final DriverRepository _drivers;
  final LocationSharing _location;
  final AvailabilitySharing? _availability;

  /// Status of the next step of a trip, in lifecycle order (FR-DR-9).
  static const Map<ShipmentStatus, String> _nextStatus = {
    ShipmentStatus.assigned: 'REACHED_PICKUP',
    ShipmentStatus.atPickup: 'CARGO_LOADED',
    ShipmentStatus.loaded: 'IN_TRANSIT',
    ShipmentStatus.inTransit: 'REACHED_DESTINATION',
    ShipmentStatus.atDestination: 'DELIVERED',
  };

  List<ShipmentModel> matched = const [];
  ShipmentModel? activeTrip;
  List<VehicleModel> vehicles = const [];
  List<Map<String, dynamic>> invitations = const [];
  DriverEarnings? earnings;
  PenaltySummary? penalties;

  /// Period the earnings cover; both null means all time (FR-DR-16).
  DateTime? earningsFrom;
  DateTime? earningsTo;

  /// Filters on the matched list (FR-DR-4).
  LoadFilter loadFilter = const LoadFilter();
  List<ShipmentModel> get filteredMatched => loadFilter.apply(matched);

  /// The load open on the detail screen (FR-DR-5).
  ShipmentModel? openedLoad;

  /// The Accepting bids switch (FR-DR-19). While it is on and no trip is active the position is shared.
  bool isAcceptingBids = false;

  /// Set when location sharing could not start; the screen explains how to fix it.
  LocationStartResult? locationProblem;

  final List<_QueuedStatus> _queue = [];

  /// Updates waiting for a connection (FR-DR-11).
  int get pendingUpdates => _queue.length;

  VehicleModel? get vehicle => vehicles.isEmpty ? null : vehicles.first;
  bool get isAvailable => vehicle?.isAvailable ?? false;

  /// The single status the driver may move to next; null when nothing is left.
  String? get nextStatus => activeTrip == null ? null : _nextStatus[activeTrip!.status];

  /// Cancelling is allowed only before the cargo is loaded (FR-DR-9).
  bool get canCancel {
    final status = activeTrip?.status;
    return status == ShipmentStatus.assigned || status == ShipmentStatus.atPickup;
  }

  Future<bool> loadHome() => run(() async {
        activeTrip = await _drivers.activeTrip();
        vehicles = await _drivers.vehicles();
        invitations = await _drivers.fleetInvitations();
        earnings = await _drivers.earnings(from: earningsFrom, to: earningsTo);
        penalties = await _drivers.penalties();
        try {
          isAcceptingBids = await _drivers.fetchAcceptingBids();
        } on ApiException {
          // Keep the last known state; the switch is not worth failing the dashboard for.
        }
        matched = activeTrip == null && isAcceptingBids ? await _drivers.matchedShipments() : const [];
        await _syncLocation();
      });

  /// Switches Accepting bids on or off. Off also ends position sharing and removes the stored position (FR-DR-19).
  Future<bool> setAcceptingBids(bool value) => run(() async {
        await _drivers.setAcceptingBids(value);
        isAcceptingBids = value;
        matched = value && activeTrip == null ? await _drivers.matchedShipments() : const [];
        await _syncLocation();
      });

  /// Accepting joins the fleet; declining leaves the driver independent (FR-FO-6).
  Future<bool> answerInvitation(String id, {required bool accept}) => run(() async {
        await _drivers.answerFleetInvitation(id, accept: accept);
        invitations = await _drivers.fleetInvitations();
      });

  Future<bool> loadMatched() => run(() async {
        matched = await _drivers.matchedShipments();
      });

  void setLoadFilter(LoadFilter filter) {
    loadFilter = filter;
    notifyListeners();
  }

  /// Loads one matched load with its route (FR-DR-5, FR-RT-3).
  Future<bool> openLoad(String id) => run(() async {
        openedLoad = null;
        openedLoad = await _drivers.matchedShipment(id);
      });

  /// Earnings for a period; null dates mean all time (FR-DR-16).
  Future<bool> loadEarnings({DateTime? from, DateTime? to}) => run(() async {
        earnings = await _drivers.earnings(from: from, to: to);
        earningsFrom = from;
        earningsTo = to;
      });

  /// Model and year only; the rest is fixed once registered (FR-DR-2).
  Future<bool> updateVehicleDetails({required String model, required int year}) {
    final current = vehicle;
    if (current == null) return Future.value(false);
    return run(() async {
      await _drivers.updateVehicleDetails(current.id, model: model, year: year);
      vehicles = await _drivers.vehicles();
    });
  }

  Future<bool> submitBid({
    required String shipmentId,
    required double fare,
    required DateTime estimatedDelivery,
    String? vehicleId,
  }) =>
      run(() async {
        await _drivers.submitBid(
          shipmentId: shipmentId,
          proposedFare: fare,
          estimatedDelivery: estimatedDelivery,
          vehicleId: vehicleId,
        );
        matched = await _drivers.matchedShipments();
      });

  Future<bool> reviseBid(String bidId, {required double fare, required DateTime estimatedDelivery}) => run(() async {
        await _drivers.reviseBid(bidId, proposedFare: fare, estimatedDelivery: estimatedDelivery);
        matched = await _drivers.matchedShipments();
      });

  Future<bool> withdrawBid(String bidId) => run(() async {
        await _drivers.withdrawBid(bidId);
        matched = await _drivers.matchedShipments();
      });

  /// Moves the trip to [nextStatus]. When the network is down the update is
  /// kept with the time it happened and sent later (FR-DR-11).
  Future<bool> advance({String? note}) async {
    final trip = activeTrip;
    final status = nextStatus;
    if (trip == null || status == null || trip.tripId == null) return false;
    return _send(trip, status, note);
  }

  Future<bool> cancelTrip(String reason) async {
    final trip = activeTrip;
    if (trip == null || trip.tripId == null || !canCancel) return false;
    return _send(trip, 'CANCELLED', reason);
  }

  Future<bool> _send(ShipmentModel trip, String status, String? note) async {
    final at = DateTime.now();
    final ok = await run(() async {
      try {
        await _flushQueue(trip.tripId!);
        await _drivers.updateTripStatus(trip.tripId!, status, note: note, timestamp: at);
      } on ApiException catch (exception) {
        if (!exception.isNetwork) rethrow;
        _queue.add(_QueuedStatus(status, at, note));
        _applyLocally(trip, status);
        return;
      }
      activeTrip = await _drivers.activeTrip();
      await _syncLocation();
    });
    return ok;
  }

  /// Shows the new step straight away while the update waits in the queue.
  void _applyLocally(ShipmentModel trip, String status) {
    activeTrip = status == 'CANCELLED' || status == 'DELIVERED'
        ? null
        : trip.copyWith(status: shipmentStatusFromApi(status));
  }

  Future<void> _flushQueue(String tripId) async {
    if (_queue.isEmpty) return;
    final batch = _queue.take(20).toList();
    await _drivers.syncOfflineStatuses(tripId, [for (final item in batch) item.toJson()]);
    _queue.removeRange(0, batch.length);
  }

  /// Retries the queued updates, for the "offline" banner's retry action.
  Future<bool> syncQueued() async {
    final tripId = activeTrip?.tripId;
    if (tripId == null || _queue.isEmpty) return true;
    final ok = await run(() => _flushQueue(tripId));
    if (ok) {
      activeTrip = await _drivers.activeTrip();
      notifyListeners();
    }
    return ok;
  }

  /// Uploads 1 to [AppConfig.podMaxImages] photos as proof of delivery (FR-DR-14).
  Future<bool> uploadProof(List<File> images, {String? note}) async {
    final tripId = activeTrip?.tripId;
    if (tripId == null || images.isEmpty || images.length > AppConfig.podMaxImages) return false;
    return run(() => _drivers.uploadProofOfDelivery(tripId, images, note: note));
  }

  Future<bool> addVehicle({
    required String registrationNumber,
    required String vehicleType,
    required double ratedCapacity,
    required String model,
    required int year,
  }) =>
      run(() async {
        await _drivers.addVehicle(
          registrationNumber: registrationNumber,
          vehicleType: vehicleType,
          ratedCapacity: ratedCapacity,
          model: model,
          year: year,
        );
        vehicles = await _drivers.vehicles();
      });

  Future<bool> setAvailability(bool available) {
    final current = vehicle;
    if (current == null) return Future.value(false);
    return run(() async {
      await _drivers.setVehicleAvailability(current.id, available);
      vehicles = await _drivers.vehicles();
    });
  }

  /// Starts location sharing while a trip is in progress and stops it after
  /// Delivered or Cancelled (FR-DR-12, FR-RT-2).
  Future<void> _syncLocation() async {
    await _syncAvailability();
    final trip = activeTrip;
    if (trip == null || trip.tripId == null) {
      await _location.stop();
      if (_availability == null || !isAcceptingBids) locationProblem = null;
      return;
    }
    final result = await _location.start(trip.tripId!);
    locationProblem = result == LocationStartResult.started ? null : result;
  }

  /// Shares the position while Accepting bids is on and the driver has no trip; the trip has its own sharing.
  Future<void> _syncAvailability() async {
    final availability = _availability;
    if (availability == null) return;
    if (isAcceptingBids && activeTrip == null) {
      final result = await availability.start();
      locationProblem = result == LocationStartResult.started ? null : result;
    } else {
      await availability.stop();
    }
  }

  Future<void> reset() async {
    await _availability?.stop();
    isAcceptingBids = false;
    await _location.stop();
    matched = const [];
    activeTrip = null;
    vehicles = const [];
    invitations = const [];
    earnings = null;
    earningsFrom = null;
    earningsTo = null;
    loadFilter = const LoadFilter();
    openedLoad = null;
    penalties = null;
    locationProblem = null;
    _queue.clear();
    clearError();
  }
}
