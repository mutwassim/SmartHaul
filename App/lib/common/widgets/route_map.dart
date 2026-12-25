import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../utils/polyline.dart';

/// OpenStreetMap tiles used by every map in the app (CON-5, ADR-5).
const String osmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const String osmUserAgent = 'com.smarthaul.smarthaul';

/// Road route between pickup and drop-off with both markers and the
/// OpenStreetMap attribution (FR-CO-4, FR-RT-3). Without a road route the
/// line is dashed and straight, matching the "approximate" label.
class RouteMap extends StatelessWidget {
  const RouteMap({
    super.key,
    required this.pickupLat,
    required this.pickupLng,
    required this.dropoffLat,
    required this.dropoffLng,
    this.polyline,
    this.height = 220,
  });

  final double pickupLat;
  final double pickupLng;
  final double dropoffLat;
  final double dropoffLng;
  final String? polyline;
  final double height;

  @override
  Widget build(BuildContext context) {
    final pickup = LatLng(pickupLat, pickupLng);
    final dropoff = LatLng(dropoffLat, dropoffLng);
    final road = polyline == null ? const <(double, double)>[] : decodePolyline(polyline!);
    final isRoad = road.length > 1;
    final points = isRoad ? [for (final (lat, lng) in road) LatLng(lat, lng)] : [pickup, dropoff];

    return SizedBox(
      height: height,
      child: ClipRRect(
        borderRadius: AppShapes.roundedMedium,
        child: FlutterMap(
          options: MapOptions(
            initialCameraFit: CameraFit.coordinates(coordinates: points, padding: const EdgeInsets.all(32)),
            interactionOptions: InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
          ),
          children: [
            TileLayer(urlTemplate: osmTileUrl, userAgentPackageName: osmUserAgent),
            PolylineLayer(
              polylines: [
                Polyline(
                  points: points,
                  strokeWidth: 4,
                  color: AppColors.primary,
                  pattern: isRoad ? StrokePattern.solid() : StrokePattern.dashed(segments: const [10, 8]),
                ),
              ],
            ),
            MarkerLayer(
              markers: [
                Marker(point: pickup, width: 28, height: 28, child: const _Pin(color: AppColors.secondary, icon: Icons.trip_origin)),
                Marker(point: dropoff, width: 28, height: 28, alignment: Alignment.topCenter, child: const _Pin(color: AppColors.error, icon: Icons.place)),
              ],
            ),
            SimpleAttributionWidget(source: const Text('OpenStreetMap contributors')),
          ],
        ),
      ),
    );
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.color, required this.icon});

  final Color color;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Icon(icon, color: color, size: 28);
}
