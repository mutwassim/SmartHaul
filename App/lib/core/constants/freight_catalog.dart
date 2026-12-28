import '../localization/app_localizations.dart';

/// Vehicle and cargo types of SRS Appendix B (Tables B-4 and B-5). The backend
/// holds the same table in Backend/src/config/constants.js and checks every
/// request against it; keep the two in step.
class VehicleSpec {
  const VehicleSpec(this.code, this.minCapacity, this.maxCapacity, this.compatibleCargos);

  final String code;
  final double minCapacity;
  final double maxCapacity;
  final List<String> compatibleCargos;

  String get label => FreightCatalog.vehicleLabel(code);
}

/// A pickup or drop-off city. The map pin is the city centre; the hub text
/// the owner types carries the exact address.
class CityPoint {
  const CityPoint(this.name, this.lat, this.lng);

  final String name;
  final double lat;
  final double lng;
}

class FreightCatalog {
  FreightCatalog._();

  static const List<VehicleSpec> vehicles = [
    VehicleSpec('OPEN_BODY', 1, 3,
        ['GENERAL_GOODS', 'CONSTRUCTION_MATERIAL', 'AGRICULTURAL_PRODUCE']),
    VehicleSpec('MAZDA_MGV', 3, 8,
        ['GENERAL_GOODS', 'PACKAGED_GOODS', 'FURNITURE', 'CONSTRUCTION_MATERIAL']),
    VehicleSpec('HEAVY_SIX_WHEELER', 8, 16,
        ['GENERAL_GOODS', 'BULK_GOODS', 'CONSTRUCTION_MATERIAL', 'MACHINERY']),
    VehicleSpec('HEAVY_TEN_TWELVE_WHEELER', 16, 30,
        ['BULK_GOODS', 'CONSTRUCTION_MATERIAL', 'MACHINERY', 'INDUSTRIAL_RAW_MATERIAL']),
    VehicleSpec('TRAILER_FLATBED', 20, 40,
        ['CONTAINERS', 'MACHINERY', 'OVERSIZED_AND_INDUSTRIAL_CARGO']),
    VehicleSpec('CONTAINER_MOUNTED', 20, 30,
        ['CONTAINERISED_GOODS', 'EXPORT_AND_IMPORT_CONSIGNMENTS']),
    VehicleSpec('REFRIGERATED', 1, 15,
        ['PERISHABLE_GOODS', 'PHARMACEUTICAL_GOODS', 'TEMPERATURE_CONTROLLED_CARGO']),
    VehicleSpec('TANKER', 10, 30, ['LIQUIDS_AND_BULK_FLUID']),
    VehicleSpec('DUMPER', 10, 25, ['LOOSE_BULK_SAND_GRAVEL_EARTH']),
  ];

  static const List<CityPoint> cities = [
    CityPoint('Lahore', 31.5204, 74.3587),
    CityPoint('Islamabad', 33.6844, 73.0479),
    CityPoint('Karachi', 24.8607, 67.0011),
    CityPoint('Faisalabad', 31.4504, 73.1350),
    CityPoint('Multan', 30.1575, 71.5249),
    CityPoint('Rawalpindi', 33.5651, 73.0169),
    CityPoint('Peshawar', 34.0151, 71.5249),
    CityPoint('Gujranwala', 32.1877, 74.1945),
    CityPoint('Sialkot', 32.4945, 74.5229),
    CityPoint('Quetta', 30.1798, 66.9750),
    CityPoint('Gwadar', 25.1216, 62.3254),
  ];

  static VehicleSpec? vehicle(String? code) {
    for (final spec in vehicles) {
      if (spec.code == code) return spec;
    }
    return null;
  }

  /// Names in the language on screen, from the string files (USE-13).
  static String vehicleLabel(String? code) => _named('vehicle_', code);

  static String cargoLabel(String? code) => _named('cargo_', code);

  static String _named(String prefix, String? code) {
    final text = AppLocalizations.current.translate('$prefix$code');
    return text == '$prefix$code' ? humanise(code) : text; // a code this version does not know
  }

  /// GENERAL_GOODS -> General goods
  static String humanise(String? code) {
    if (code == null || code.isEmpty) return '';
    final words = code.toLowerCase().replaceAll('_', ' ');
    return words[0].toUpperCase() + words.substring(1);
  }
}
