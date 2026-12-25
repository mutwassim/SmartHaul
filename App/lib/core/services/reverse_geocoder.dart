import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:http/http.dart' as http;

/// A human-readable street/area address and optional city resolved from GPS or map coordinates.
class GeocodedAddress {
  const GeocodedAddress({required this.street, this.city, required this.display});

  /// Street, neighbourhood or landmark part (without duplicating the city).
  final String street;

  /// City or district name returned by the geocoder, if available.
  final String? city;

  /// Human-readable label shown to the user on the map picker.
  final String display;
}

/// Converts latitude/longitude into a readable address using OpenStreetMap Nominatim.
class ReverseGeocoder {
  ReverseGeocoder._();

  static const Duration _timeout = Duration(seconds: 8);

  static Future<GeocodedAddress?> lookup(double lat, double lng) async {
    final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
      'format': 'jsonv2',
      'lat': lat.toStringAsFixed(6),
      'lon': lng.toStringAsFixed(6),
      'addressdetails': '1',
      'accept-language': 'en',
    });

    try {
      final headers = <String, String>{
        'Accept': 'application/json',
        if (!kIsWeb) 'User-Agent': 'SmartHaul/1.0 (com.smarthaul.smarthaul)',
      };
      final response = await http.get(uri, headers: headers).timeout(_timeout);
      if (response.statusCode != 200) return null;

      final body = jsonDecode(response.body);
      if (body is! Map<String, dynamic>) return null;
      return parseNominatim(body);
    } catch (_) {
      return null;
    }
  }

  /// Parses a Nominatim `/reverse?format=jsonv2&addressdetails=1` payload into a clean address.
  static GeocodedAddress? parseNominatim(Map<String, dynamic> json) {
    final addr = json['address'];
    final map = addr is Map<String, dynamic> ? addr : const <String, dynamic>{};

    String? pick(List<String> keys) {
      for (final key in keys) {
        final raw = map[key];
        if (raw is String && raw.trim().isNotEmpty) return raw.trim();
      }
      return null;
    }

    final city = pick(['city', 'town', 'village', 'municipality', 'state_district', 'county', 'state']);
    final state = pick(['state']);
    final resolvedCity = (city != null &&
            state != null &&
            state.toLowerCase().contains('islamabad') &&
            !city.toLowerCase().contains('islamabad'))
        ? 'Islamabad'
        : city;
    final houseNumber = pick(['house_number']);
    final road = pick(['road', 'pedestrian', 'footway', 'highway']);
    final placeName = (json['name'] is String && (json['name'] as String).trim().isNotEmpty)
        ? (json['name'] as String).trim()
        : pick(['amenity', 'building', 'shop', 'office', 'industrial', 'commercial']);
    final area = pick(['neighbourhood', 'suburb', 'quarter', 'city_district', 'hamlet', 'residential']);

    final parts = <String>[];
    void addUnique(String? value) {
      if (value == null || value.isEmpty) return;
      final lower = value.toLowerCase();
      if (resolvedCity != null && lower == resolvedCity.toLowerCase()) return;
      if (parts.any((p) => p.toLowerCase() == lower)) return;
      parts.add(value);
    }

    addUnique(placeName);
    if (houseNumber != null && road != null) {
      addUnique('$houseNumber $road');
    } else {
      addUnique(road);
    }
    addUnique(area);

    String street = parts.join(', ');
    if (street.isEmpty) {
      final rawDisplay = (json['display_name'] as String?)?.trim() ?? '';
      if (rawDisplay.isEmpty) return null;
      final segments = rawDisplay
          .split(',')
          .map((s) => s.trim())
          .where((s) => s.isNotEmpty && s.toLowerCase() != 'pakistan' && !RegExp(r'^\d{4,6}$').hasMatch(s))
          .toList();
      if (segments.isEmpty) return null;
      street = segments.take(3).join(', ');
    }

    final display = (resolvedCity != null && !street.toLowerCase().contains(resolvedCity.toLowerCase()))
        ? '$street, $resolvedCity'
        : street;

    return GeocodedAddress(street: street, city: resolvedCity, display: display);
  }
}
