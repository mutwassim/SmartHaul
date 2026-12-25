import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/route_map.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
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
                      // The tip of the pin, not its middle, sits on the chosen point
                      Marker(
                        point: point,
                        width: 48,
                        height: 48,
                        alignment: Alignment.topCenter,
                        child: const Icon(Icons.place_rounded, color: AppColors.ink, size: 48),
                      ),
                    ]),
                  SimpleAttributionWidget(source: const Text('OpenStreetMap contributors')),
                ],
              ),
            ),
            Material(
              color: AppColors.card,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(children: [
                      Icon(point == null ? Icons.touch_app_rounded : Icons.place_rounded, color: AppColors.ink),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          point == null
                              ? l10n.translate('tapMapToChoose')
                              : '${point.latitude.toStringAsFixed(5)}, ${point.longitude.toStringAsFixed(5)}',
                          style: AppTypography.titleMedium(),
                        ),
                      ),
                    ]),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: point == null
                          ? null
                          : () => Navigator.of(context).pop(PickedLocation(point.latitude, point.longitude)),
                      child: Text(l10n.translate('usePoint')),
                    ),
                    if (places.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      Text(l10n.translate('previousPlaces'), style: AppTypography.labelMedium(color: AppColors.textMeta)),
                      ConstrainedBox(
                        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.24),
                        child: ListView(
                          shrinkWrap: true,
                          children: [
                            for (final place in places)
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                minTileHeight: 56,
                                leading: const Icon(Icons.history_rounded, color: AppColors.textMeta),
                                title: Text(place.address, style: AppTypography.bodyMedium(color: AppColors.ink)),
                                onTap: () =>
                                    Navigator.of(context).pop(PickedLocation(place.lat, place.lng, address: place.address)),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
