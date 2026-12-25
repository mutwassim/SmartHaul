/// Decodes an OSRM route (Google encoded polyline, precision 5) into
/// latitude and longitude pairs (FR-RT-3).
List<(double, double)> decodePolyline(String encoded) {
  final points = <(double, double)>[];
  var index = 0;
  var lat = 0;
  var lng = 0;
  while (index < encoded.length) {
    final deltas = <int>[];
    for (var axis = 0; axis < 2; axis++) {
      var result = 0;
      var shift = 0;
      int byte;
      do {
        if (index >= encoded.length) return points;
        byte = encoded.codeUnitAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      // Avoid bitwise `~`, which produces an unsigned 32-bit int on Flutter Web (JS).
      final half = result >> 1;
      deltas.add((result & 1) != 0 ? -half - 1 : half);
    }
    lat += deltas[0];
    lng += deltas[1];
    points.add((lat / 1e5, lng / 1e5));
  }
  return points;
}
