import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/route_map.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/services/reverse_geocoder.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';

/// What the picker returns: a point, and the resolved or saved address.
class PickedLocation {
  const PickedLocation(this.lat, this.lng, {this.address, this.city});
  final double lat;
  final double lng;
  final String? address;
  final String? city;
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
  GeocodedAddress? _resolved;
  bool _resolving = false;
  int _lookupSeq = 0;

  Future<void> _selectPoint(LatLng tapped) async {
    final seq = ++_lookupSeq;
    setState(() {
      _point = tapped;
      _resolved = null;
      _resolving = true;
    });
    final found = await ReverseGeocoder.lookup(tapped.latitude, tapped.longitude);
    if (!mounted || seq != _lookupSeq) return;
    setState(() {
      _resolved = found;
      _resolving = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final places = context.watch<CargoProvider>().previousPlaces;
    final point = _point;

    final String statusText;
    if (point == null) {
      statusText = l10n.translate('tapMapToChoose');
    } else if (_resolving) {
      statusText = l10n.translate('findingAddress');
    } else if (_resolved != null) {
      statusText = _resolved!.display;
    } else {
      statusText = l10n.translate('addressUnavailable');
    }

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
                  onTap: (_, tapped) => _selectPoint(tapped),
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
                      if (_resolving)
                        const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5),
                        )
                      else
                        Icon(point == null ? Icons.touch_app_rounded : Icons.place_rounded, color: AppColors.ink),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          statusText,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.titleMedium(),
                        ),
                      ),
                    ]),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: (point == null || _resolving)
                          ? null
                          : () => Navigator.of(context).pop(PickedLocation(
                                point.latitude,
                                point.longitude,
                                address: _resolved?.street,
                                city: _resolved?.city,
                              )),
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
