import '../constants/freight_catalog.dart';
import 'json_utils.dart';

/// Sort keys for the bid comparison (FR-CO-6).
enum BidSort { fare, deliveryTime, rating }

class BidModel {
  final String id;
  final String shipmentId;
  final String bidderId;
  final String bidderName;
  final String bidderCompany;
  final double bidderRating;
  final int bidderTotalTrips;

  /// Ratings received; zero shows "No ratings yet" (FR-CO-6).
  final int bidderRatingCount;

  /// DRIVER or FLEET_OWNER (FR-CO-6).
  final String bidderType;
  final double amount;
  final String estimatedDeliveryTime;
  final DateTime estimatedDeliveryAt;
  final String vehicleTypeCode;
  final String status; // ACTIVE, ACCEPTED, REJECTED, WITHDRAWN, EXPIRED
  final bool isVerified;
  final bool isLowestBid;
  final DateTime createdAt;

  const BidModel({
    required this.id,
    required this.shipmentId,
    required this.bidderId,
    required this.bidderName,
    this.bidderCompany = '',
    this.bidderRating = 0,
    this.bidderTotalTrips = 0,
    this.bidderRatingCount = 0,
    this.bidderType = 'DRIVER',
    required this.amount,
    required this.estimatedDeliveryTime,
    required this.estimatedDeliveryAt,
    this.vehicleTypeCode = '',
    this.status = 'ACTIVE',
    this.isVerified = true,
    this.isLowestBid = false,
    required this.createdAt,
  });

  factory BidModel.fromJson(Map<String, dynamic> json) {
    final bidder = asMap(json['bidder']);
    final eta = asDate(json['estimatedDeliveryTime']);
    return BidModel(
      id: asString(json['id']),
      shipmentId: asString(json['shipmentId']),
      bidderId: asString(json['bidderId']),
      bidderName: asString(bidder['name']),
      bidderCompany: asString(bidder['businessName']),
      bidderRating: asDouble(bidder['avgRating']),
      bidderTotalTrips: asInt(bidder['completedTripsCount']),
      bidderRatingCount: asInt(bidder['totalRatings']),
      bidderType: asString(bidder['role'], 'DRIVER'),
      amount: asDouble(json['proposedFare']),
      estimatedDeliveryTime: formatEta(eta),
      estimatedDeliveryAt: eta,
      vehicleTypeCode: asString(json['offeredVehicleType']),
      status: asString(json['status'], 'ACTIVE'),
      createdAt: asDate(json['createdAt']),
    );
  }

  String get vehicleType => FreightCatalog.vehicleLabel(vehicleTypeCode);

  bool get isFleet => bidderType == 'FLEET_OWNER';

  /// Cheapest first, soonest delivery first, or best rated first (FR-CO-6).
  static List<BidModel> sorted(List<BidModel> bids, BidSort sort) {
    final list = [...bids];
    switch (sort) {
      case BidSort.fare:
        list.sort((a, b) => a.amount.compareTo(b.amount));
      case BidSort.deliveryTime:
        list.sort((a, b) => a.estimatedDeliveryAt.compareTo(b.estimatedDeliveryAt));
      case BidSort.rating:
        list.sort((a, b) => b.bidderRating.compareTo(a.bidderRating));
    }
    return list;
  }

  BidModel copyWith({bool? isLowestBid}) => BidModel(
        id: id,
        shipmentId: shipmentId,
        bidderId: bidderId,
        bidderName: bidderName,
        bidderCompany: bidderCompany,
        bidderRating: bidderRating,
        bidderTotalTrips: bidderTotalTrips,
        bidderRatingCount: bidderRatingCount,
        bidderType: bidderType,
        amount: amount,
        estimatedDeliveryTime: estimatedDeliveryTime,
        estimatedDeliveryAt: estimatedDeliveryAt,
        vehicleTypeCode: vehicleTypeCode,
        status: status,
        isVerified: isVerified,
        isLowestBid: isLowestBid ?? this.isLowestBid,
        createdAt: createdAt,
      );

  /// 20 Nov, 14:30
  static String formatEta(DateTime value) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final hour = value.hour.toString().padLeft(2, '0');
    final minute = value.minute.toString().padLeft(2, '0');
    return '${value.day} ${months[value.month - 1]}, $hour:$minute';
  }
}
