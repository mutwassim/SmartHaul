import 'json_utils.dart';

class VehicleModel {
  const VehicleModel({
    required this.id,
    required this.registrationNumber,
    required this.vehicleType,
    required this.ratedCapacity,
    required this.model,
    required this.year,
    required this.availabilityStatus,
  });

  factory VehicleModel.fromJson(Map<String, dynamic> json) => VehicleModel(
        id: asString(json['id']),
        registrationNumber: asString(json['registrationNumber']),
        vehicleType: asString(json['vehicleType']),
        ratedCapacity: asDouble(json['ratedCapacity']),
        model: asString(json['model']),
        year: asInt(json['year']),
        availabilityStatus: asString(json['availabilityStatus']),
      );

  final String id;
  final String registrationNumber;
  final String vehicleType; // backend code, see FreightCatalog
  final double ratedCapacity;
  final String model;
  final int year;
  final String availabilityStatus; // AVAILABLE, ASSIGNED, INACTIVE, UNDER_MAINTENANCE

  bool get isAvailable => availabilityStatus == 'AVAILABLE';
}
