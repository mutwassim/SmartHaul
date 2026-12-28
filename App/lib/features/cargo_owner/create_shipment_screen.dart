import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../common/widgets/route_map.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/constants/freight_catalog.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/repositories/shipment_repository.dart';
import '../../core/services/reverse_geocoder.dart';
import '../../core/state/cargo_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'location_picker_screen.dart';

/// Create a shipment, preview its route, then save it as a draft or publish it
/// (FR-CO-2 to FR-CO-5).
class CreateShipmentScreen extends StatefulWidget {
  const CreateShipmentScreen({super.key});

  @override
  State<CreateShipmentScreen> createState() => _CreateShipmentScreenState();
}

class _CreateShipmentScreenState extends State<CreateShipmentScreen> {
  final _formKey = GlobalKey<FormState>();
  final _pickupHub = TextEditingController();
  final _dropoffHub = TextEditingController();
  final _weight = TextEditingController();
  final _dimensions = TextEditingController();

  CityPoint _pickupCity = FreightCatalog.cities[0];
  CityPoint _dropoffCity = FreightCatalog.cities[1];
  VehicleSpec _vehicle = FreightCatalog.vehicles[2];
  String? _cargo;
  DateTime? _deliveryDate;
  bool _checkDate = false;

  /// Pickup taken from the phone's position, the map or a previous place instead of the city's centre (FR-CO-2).
  bool _pickupFromMap = false;
  double? _gpsLat;
  double? _gpsLng;

  /// Drop-off chosen on the map or from a previous place (FR-CO-2).
  double? _dropLat;
  double? _dropLng;

  bool _locating = false;

  static CityPoint? _matchCity(String? raw, {double? lat, double? lng}) {
    if (raw != null && raw.trim().isNotEmpty) {
      final lower = raw.trim().toLowerCase();
      for (final c in FreightCatalog.cities) {
        if (c.name.toLowerCase() == lower) return c;
      }
      for (final c in FreightCatalog.cities) {
        if (lower.contains(c.name.toLowerCase())) return c;
      }
    }
    if (lat != null && lng != null) {
      CityPoint? nearest;
      var bestDistSq = double.infinity;
      for (final c in FreightCatalog.cities) {
        final dLat = c.lat - lat;
        final dLng = c.lng - lng;
        final distSq = dLat * dLat + dLng * dLng;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = c;
        }
      }
      return nearest;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    _cargo = _vehicle.compatibleCargos.first;
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<CargoProvider>().clearRoutePreview());
  }

  @override
  void dispose() {
    _pickupHub.dispose();
    _dropoffHub.dispose();
    _weight.dispose();
    _dimensions.dispose();
    super.dispose();
  }

  NewShipment _build() => NewShipment(
        pickupAddress: '${_pickupHub.text.trim()}, ${_pickupCity.name}',
        pickupLat: _gpsLat ?? _pickupCity.lat,
        pickupLng: _gpsLng ?? _pickupCity.lng,
        dropoffAddress: '${_dropoffHub.text.trim()}, ${_dropoffCity.name}',
        dropoffLat: _dropLat ?? _dropoffCity.lat,
        dropoffLng: _dropLng ?? _dropoffCity.lng,
        cargoType: _cargo!,
        cargoWeight: double.parse(_weight.text),
        requiredVehicleType: _vehicle.code,
        expectedDeliveryDate: _deliveryDate!,
        cargoDimensions: _dimensions.text.trim(),
      );

  Future<void> _preview() => context.read<CargoProvider>().previewRoute(
        pickupLat: _gpsLat ?? _pickupCity.lat,
        pickupLng: _gpsLng ?? _pickupCity.lng,
        dropoffLat: _dropLat ?? _dropoffCity.lat,
        dropoffLng: _dropLng ?? _dropoffCity.lng,
      );

  /// Opens the map and previous places; a previous place also fills the address (FR-CO-2).
  Future<void> _choosePlace({required bool pickup}) async {
    final l10n = AppLocalizations.of(context);
    final cargo = context.read<CargoProvider>();
    final city = pickup ? _pickupCity : _dropoffCity;
    final picked = await Navigator.of(context).push<PickedLocation>(MaterialPageRoute(
      builder: (_) => LocationPickerScreen(
        title: l10n.translate(pickup ? 'choosePickup' : 'chooseDropoff'),
        initialLat: (pickup ? _gpsLat : _dropLat) ?? city.lat,
        initialLng: (pickup ? _gpsLng : _dropLng) ?? city.lng,
      ),
    ));
    if (picked == null || !mounted) return;
    setState(() {
      final address = picked.address;
      final matchedCity = _matchCity(picked.city, lat: picked.lat, lng: picked.lng);
      if (address != null && address.isNotEmpty) {
        if (picked.city != null) {
          if (pickup) {
            _pickupHub.text = address;
            if (matchedCity != null) _pickupCity = matchedCity;
          } else {
            _dropoffHub.text = address;
            if (matchedCity != null) _dropoffCity = matchedCity;
          }
        } else {
          // "Street, City": the city goes to the city list when it is one we know
          final cut = address.lastIndexOf(',');
          final street = cut < 0 ? address : address.substring(0, cut).trim();
          final cityMatch = _matchCity(cut < 0 ? null : address.substring(cut + 1), lat: picked.lat, lng: picked.lng);
          if (pickup) {
            _pickupHub.text = street;
            if (cityMatch != null) _pickupCity = cityMatch;
          } else {
            _dropoffHub.text = street;
            if (cityMatch != null) _dropoffCity = cityMatch;
          }
        }
      } else if (matchedCity != null) {
        if (pickup) {
          _pickupCity = matchedCity;
        } else {
          _dropoffCity = matchedCity;
        }
      }
      if (pickup) {
        _pickupFromMap = true;
        _gpsLat = picked.lat;
        _gpsLng = picked.lng;
      } else {
        _dropLat = picked.lat;
        _dropLng = picked.lng;
      }
    });
    cargo.clearRoutePreview();
  }

  Future<void> _useCurrentLocation() async {
    if (_locating) return;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final cargo = context.read<CargoProvider>();
    setState(() => _locating = true);
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      if (!await Geolocator.isLocationServiceEnabled() ||
          permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        messenger.showSnackBar(SnackBar(content: Text(l10n.translate('locationUnavailable'))));
        return;
      }
      final position = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high));
      final geocoded = await ReverseGeocoder.lookup(position.latitude, position.longitude);
      if (!mounted) return;
      setState(() {
        _pickupFromMap = false;
        _gpsLat = position.latitude;
        _gpsLng = position.longitude;
        if (geocoded != null) {
          _pickupHub.text = geocoded.street;
        }
        final matchedCity = _matchCity(
          geocoded?.city,
          lat: position.latitude,
          lng: position.longitude,
        );
        if (matchedCity != null) _pickupCity = matchedCity;
      });
      cargo.clearRoutePreview();
      messenger.showSnackBar(SnackBar(content: Text(l10n.translate('locationFilled'))));
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.translate('locationUnavailable'))));
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _deliveryDate ?? now.add(const Duration(days: 2)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (picked != null) setState(() => _deliveryDate = picked);
  }

  Future<void> _submit({required bool publish}) async {
    final l10n = AppLocalizations.of(context);
    setState(() => _checkDate = true);
    if (!_formKey.currentState!.validate()) return;
    if (_deliveryDate == null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.translate('chooseDeliveryDate'))));
      return;
    }
    final cargo = context.read<CargoProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final ok = await cargo.create(_build(), publish: publish);
    if (!mounted || !ok) return;
    messenger.showSnackBar(SnackBar(content: Text(l10n.translate(!publish
        ? 'draftSaved'
        : cargo.noVehicleMatches
            ? 'publishedNoMatch'
            : 'shipmentPublished'))));
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cargo = context.watch<CargoProvider>();
    final preview = cargo.routePreview;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('newShipmentTitle'), showBackButton: true),
      body: SafeArea(
        child: Form(
          key: _formKey,
          // Not a lazy list: every field must stay built so the form can check all of them
          child: SingleChildScrollView(
            padding: AppShapes.screenPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SectionCard(title: l10n.translate('sectionPickup'), children: [
                  _cityPicker(l10n.translate('pickupCity'), _pickupCity, (c) => setState(() {
                        _pickupCity = c;
                        _gpsLat = null;
                        _gpsLng = null;
                      })),
                  _text(_pickupHub, l10n.translate('pickupAddress')),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Wrap(spacing: 8, runSpacing: 8, children: [
                      OutlinedButton.icon(
                        icon: _locating
                            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                            : Icon(_gpsLat == null || _pickupFromMap ? Icons.my_location : Icons.check_circle),
                        label: Text(l10n.translate(_locating
                            ? 'findingAddress'
                            : (_gpsLat == null || _pickupFromMap ? 'useMyLocation' : 'locationFilled'))),
                        onPressed: _locating ? null : _useCurrentLocation,
                      ),
                      OutlinedButton.icon(
                        icon: Icon(_gpsLat != null && _pickupFromMap ? Icons.check_circle : Icons.map_outlined),
                        label: Text(l10n.translate(_gpsLat != null && _pickupFromMap ? 'placeChosen' : 'chooseOnMap')),
                        onPressed: () => _choosePlace(pickup: true),
                      ),
                    ]),
                  ),
                ]),
                SectionCard(title: l10n.translate('sectionDropoff'), children: [
                  _cityPicker(l10n.translate('dropoffCity'), _dropoffCity, (c) => setState(() {
                        _dropoffCity = c;
                        _dropLat = null;
                        _dropLng = null;
                      })),
                  _text(_dropoffHub, l10n.translate('dropoffAddress')),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: OutlinedButton.icon(
                        icon: Icon(_dropLat == null ? Icons.map_outlined : Icons.check_circle),
                        label: Text(l10n.translate(_dropLat == null ? 'chooseOnMap' : 'placeChosen')),
                        onPressed: () => _choosePlace(pickup: false),
                      ),
                    ),
                  ),
                ]),
                SectionCard(title: l10n.translate('sectionCargo'), children: [
                  DropdownButtonFormField<VehicleSpec>(
                    value: _vehicle,
                    decoration: InputDecoration(label: FitText(l10n.translate('vehicleRequired'))),
                    isExpanded: true,
                    items: [
                      for (final v in FreightCatalog.vehicles) DropdownMenuItem(value: v, child: FitText(v.label)),
                    ],
                    onChanged: (v) => setState(() {
                      _vehicle = v!;
                      _cargo = _vehicle.compatibleCargos.first;
                    }),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    key: ValueKey(_vehicle.code),
                    value: _cargo,
                    decoration: InputDecoration(label: FitText(l10n.translate('cargoType'))),
                    isExpanded: true,
                    items: [
                      for (final c in _vehicle.compatibleCargos) DropdownMenuItem(value: c, child: FitText(FreightCatalog.cargoLabel(c))),
                    ],
                    onChanged: (c) => setState(() => _cargo = c),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _weight,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(
                      label: FitText('${l10n.translate('weightTonnes')} (${_vehicle.minCapacity}–${_vehicle.maxCapacity})'),
                    ),
                    validator: (value) {
                      final text = (value ?? '').trim();
                      // Up to two decimals (FR-CO-2)
                      if (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(text)) return l10n.translate('weightDecimals');
                      final weight = double.tryParse(text);
                      if (weight == null || weight <= 0 || weight > _vehicle.maxCapacity) {
                        return '${l10n.translate('weightRange')} ${_vehicle.maxCapacity} ${l10n.translate('tonneUnit')}';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _dimensions,
                    decoration: InputDecoration(
                      label: FitText(l10n.translate('cargoDimensions')),
                      hintText: l10n.translate('cargoDimensionsHint'),
                    ),
                    validator: (v) => (v ?? '').trim().length > 100 ? l10n.translate('dimensionsTooLong') : null,
                  ),
                ]),
                SectionCard(title: l10n.translate('sectionDelivery'), children: [
                  OutlinedButton.icon(
                    icon: const Icon(Icons.event_rounded),
                    label: Text(_deliveryDate == null
                        ? l10n.translate('expectedDelivery')
                        : _deliveryDate!.toIso8601String().substring(0, 10)),
                    onPressed: _pickDate,
                  ),
                  if (_checkDate && _deliveryDate == null)
                    Text(l10n.translate('chooseDeliveryDate'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.alt_route_rounded),
                    label: Text(l10n.translate('previewRoute')),
                    onPressed: cargo.isLoading ? null : _preview,
                  ),
                  if (preview != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        '${preview.distanceKm.toStringAsFixed(0)} km · ${preview.durationMinutes ~/ 60} h ${preview.durationMinutes % 60} min'
                        '${preview.isApproximate ? ' (${l10n.translate('approximate')})' : ''}',
                        style: AppTypography.titleMedium(color: AppColors.primary),
                      ),
                    ),
                  // Road route on the map before publishing (FR-CO-4, FR-RT-3)
                  if (preview != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: RouteMap(
                        pickupLat: _gpsLat ?? _pickupCity.lat,
                        pickupLng: _gpsLng ?? _pickupCity.lng,
                        dropoffLat: _dropLat ?? _dropoffCity.lat,
                        dropoffLng: _dropLng ?? _dropoffCity.lng,
                        polyline: preview.polyline,
                      ),
                    ),
                ]),
                if (cargo.error != null) ErrorBanner(message: cargo.error!),
                FilledButton(
                  onPressed: cargo.isLoading ? null : () => _submit(publish: true),
                  child: BusyLabel(busy: cargo.isLoading, text: l10n.translate('publishRequisition')),
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: cargo.isLoading ? null : () => _submit(publish: false),
                  child: Text(l10n.translate('saveDraft')),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _text(TextEditingController controller, String label) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: controller,
          decoration: InputDecoration(label: FitText(label)),
          validator: (v) => (v == null || v.trim().length < 3) ? AppLocalizations.of(context).translate('fieldRequired') : null,
        ),
      );

  Widget _cityPicker(String label, CityPoint value, ValueChanged<CityPoint> onChanged) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: DropdownButtonFormField<CityPoint>(
          value: value,
          decoration: InputDecoration(label: FitText(label)),
          items: [for (final c in FreightCatalog.cities) DropdownMenuItem(value: c, child: Text(c.name))],
          onChanged: (c) {
            onChanged(c!);
            context.read<CargoProvider>().clearRoutePreview();
          },
        ),
      );
}
