import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/error_banner.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/constants/freight_catalog.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_shapes.dart';

/// The owner-driver's vehicle: add it once, then mark it Available or
/// Unavailable for matching (FR-DR-2).
class VehicleScreen extends StatefulWidget {
  const VehicleScreen({super.key});

  @override
  State<VehicleScreen> createState() => _VehicleScreenState();
}

class _VehicleScreenState extends State<VehicleScreen> {
  final _formKey = GlobalKey<FormState>();
  final _plate = TextEditingController();
  final _capacity = TextEditingController();
  final _model = TextEditingController();
  final _year = TextEditingController();
  VehicleSpec _type = FreightCatalog.vehicles[2];

  @override
  void dispose() {
    for (final controller in [_plate, _capacity, _model, _year]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final ok = await context.read<DriverProvider>().addVehicle(
          registrationNumber: _plate.text.trim(),
          vehicleType: _type.code,
          ratedCapacity: double.parse(_capacity.text),
          model: _model.text.trim(),
          year: int.parse(_year.text),
        );
    if (ok && mounted) Navigator.of(context).pop();
  }

  String? _required(String? value) =>
      (value == null || value.trim().isEmpty) ? AppLocalizations.of(context).translate('fieldRequired') : null;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final driver = context.watch<DriverProvider>();
    final vehicle = driver.vehicle;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('myVehicle'), showBackButton: true),
      body: SafeArea(
        child: ListView(
          padding: AppShapes.screenPadding,
          children: [
            if (driver.error != null) ErrorBanner(message: driver.error!),
            if (vehicle != null) ...[
              ListTile(
                leading: const Icon(Icons.local_shipping),
                title: Text(vehicle.registrationNumber),
                subtitle: Text('${FreightCatalog.vehicleLabel(vehicle.vehicleType)} · ${vehicle.ratedCapacity} MT · ${vehicle.model} ${vehicle.year}'),
              ),
              SwitchListTile(
                title: Text(l10n.translate('availableForLoads')),
                value: vehicle.isAvailable,
                onChanged: driver.isLoading || vehicle.availabilityStatus == 'ASSIGNED' ? null : driver.setAvailability,
              ),
            ] else
              Form(
                key: _formKey,
                child: Column(children: [
                  TextFormField(controller: _plate, decoration: InputDecoration(labelText: l10n.translate('registrationNumber'), border: const OutlineInputBorder()), validator: _required),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<VehicleSpec>(
                    value: _type,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.translate('vehicleType'), border: const OutlineInputBorder()),
                    items: [for (final v in FreightCatalog.vehicles) DropdownMenuItem(value: v, child: Text(v.label, overflow: TextOverflow.ellipsis))],
                    onChanged: (v) => setState(() => _type = v!),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _capacity,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(labelText: '${l10n.translate('ratedCapacity')} (MT)', border: const OutlineInputBorder()),
                    validator: (v) => (double.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(controller: _model, decoration: InputDecoration(labelText: l10n.translate('modelLabel'), border: const OutlineInputBorder()), validator: _required),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _year,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: l10n.translate('vehicleYear'), border: const OutlineInputBorder()),
                    validator: (v) {
                      final year = int.tryParse(v ?? '');
                      return year != null && year >= 1980 && year <= DateTime.now().year + 1 ? null : l10n.translate('fieldRequired');
                    },
                  ),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: driver.isLoading ? null : _save, child: Text(l10n.translate('addVehicle'))),
                ]),
              ),
          ],
        ),
      ),
    );
  }
}
