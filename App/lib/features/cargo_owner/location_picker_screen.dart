import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/route_map.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// What the picker returns: a point, and the address when a previous place was chosen.
class PickedLocation {
  const PickedLocation(this.lat, this.lng, {this.address});
  final double lat;
  final double lng;
  final String? address;
}

/// Choose a pickup or drop-off point on the map, or a place used before (FR-CO-2).
class LocationPickerScreen extends StatefulWidget {
  const LocationPickerScreen({super.key, required this.title, required this.initialLat, required this.initialLng});

  final String title;
  final double initialLat;
  final double initialLng;

  @override
  State<LocationPickerScreen> createState() => _LocationPickerScreenState();
}

class _LocationPickerScreenState extends State<LocationPickerScreen> {
  LatLng? _point;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final places = context.watch<CargoProvider>().previousPlaces;
    final point = _point;

    return Scaffold(
      appBar: SmartHaulAppBar(title: widget.title, showBackButton: true),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              flex: 3,
              child: FlutterMap(
                options: MapOptions(
                  initialCenter: LatLng(widget.initialLat, widget.initialLng),
                  initialZoom: 12,
                  onTap: (_, tapped) => setState(() => _point = tapped),
                ),
                children: [
                  TileLayer(urlTemplate: osmTileUrl, userAgentPackageName: osmUserAgent),
                  if (point != null)
                    MarkerLayer(markers: [
                      Marker(point: point, width: 36, height: 36, child: const Icon(Icons.place, color: AppColors.error, size: 36)),
                    ]),
                  SimpleAttributionWidget(source: const Text('OpenStreetMap contributors')),
                ],
              ),
            ),
            Padding(
              padding: AppShapes.screenPadding,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(
                  point == null
                      ? l10n.translate('tapMapToChoose')
                      : '${point.latitude.toStringAsFixed(5)}, ${point.longitude.toStringAsFixed(5)}',
                  style: AppTypography.bodyMedium(),
                ),
                const SizedBox(height: 8),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: AppColors.primary, foregroundColor: AppColors.onPrimary),
                  onPressed: point == null
                      ? null
                      : () => Navigator.of(context).pop(PickedLocation(point.latitude, point.longitude)),
                  child: Text(l10n.translate('usePoint')),
                ),
              ]),
            ),
            if (places.isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(l10n.translate('previousPlaces'), style: AppTypography.titleMedium()),
                ),
              ),
              Expanded(
                flex: 2,
                child: ListView(
                  children: [
                    for (final place in places)
                      ListTile(
                        leading: const Icon(Icons.history),
                        title: Text(place.address),
                        onTap: () => Navigator.of(context).pop(PickedLocation(place.lat, place.lng, address: place.address)),
                      ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
