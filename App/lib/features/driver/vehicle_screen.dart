import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/dispose_later.dart';
import '../../common/utils/money.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../common/widgets/status_pill.dart';
import '../../core/constants/freight_catalog.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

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

  /// Model and year can change later; type, plate and capacity are fixed (FR-DR-2).
  Future<void> _editDetails() async {
    final l10n = AppLocalizations.of(context);
    final driver = context.read<DriverProvider>();
    final vehicle = driver.vehicle;
    if (vehicle == null) return;
    final model = TextEditingController(text: vehicle.model);
    final year = TextEditingController(text: '${vehicle.year}');
    final formKey = GlobalKey<FormState>();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l10n.translate('editVehicle')),
        content: Form(
          key: formKey,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(l10n.translate('vehicleFixedFields')),
            const SizedBox(height: 12),
            TextFormField(
              controller: model,
              decoration: InputDecoration(label: FitText(l10n.translate('modelLabel'))),
              validator: (v) => (v ?? '').trim().length >= 2 ? null : l10n.translate('fieldRequired'),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: year,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(label: FitText(l10n.translate('vehicleYear'))),
              validator: (v) {
                final y = int.tryParse(v ?? '');
                return y != null && y >= 1980 && y <= DateTime.now().year + 1 ? null : l10n.translate('fieldRequired');
              },
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(l10n.translate('cancel'))),
          FilledButton(
            onPressed: () {
              if (formKey.currentState!.validate()) Navigator.of(dialog).pop(true);
            },
            child: Text(l10n.translate('submit')),
          ),
        ],
      ),
    );
    final newModel = model.text.trim();
    final newYear = int.tryParse(year.text) ?? vehicle.year;
    disposeLater([model, year]);
    if (confirmed == true) await driver.updateVehicleDetails(model: newModel, year: newYear);
  }

  /// Colour, icon and label for the vehicle's state (DESIGN.md "Status").
  Widget _availabilityPill(String status, AppLocalizations l10n) {
    final (Color bg, Color fg, IconData icon, String key) = switch (status) {
      'AVAILABLE' => (AppColors.greenBg, AppColors.greenFg, Icons.check_circle_rounded, 'vehicleAvailable'),
      'ASSIGNED' => (AppColors.blueBg, AppColors.blueFg, Icons.link_rounded, 'vehicleAssigned'),
      'UNDER_MAINTENANCE' => (AppColors.amberBg, AppColors.amberFg, Icons.build_rounded, 'vehicleMaintenance'),
      _ => (AppColors.neutralBg, AppColors.neutralFg, Icons.pause_circle_rounded, 'vehicleInactive'),
    };
    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: TonePill(background: bg, foreground: fg, icon: icon, label: l10n.translate(key)),
    );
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
              Container(
                padding: AppShapes.cardPadding,
                decoration: BoxDecoration(color: AppColors.ink, borderRadius: AppShapes.roundedLarge),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    const Icon(Icons.local_shipping_rounded, color: AppColors.saffron, size: 32),
                    const Spacer(),
                    Flexible(flex: 4, child: _availabilityPill(vehicle.availabilityStatus, l10n)),
                  ]),
                  const SizedBox(height: 16),
                  Text(
                    vehicle.registrationNumber,
                    style: AppTypography.telematicCode(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    FreightCatalog.vehicleLabel(vehicle.vehicleType),
                    style: AppTypography.bodyMedium(color: const Color(0xFFD9D6CC)),
                  ),
                ]),
              ),
              const SizedBox(height: 12),
              SectionCard(children: [
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(l10n.translate('availableForLoads'), style: AppTypography.titleMedium()),
                  subtitle: vehicle.availabilityStatus == 'ASSIGNED'
                      ? Text(l10n.translate('vehicleOnTrip'), style: AppTypography.bodySmall(color: AppColors.textMeta))
                      : null,
                  value: vehicle.isAvailable,
                  onChanged: driver.isLoading || vehicle.availabilityStatus == 'ASSIGNED' ? null : driver.setAvailability,
                ),
              ]),
              SectionCard(children: [
                FactRow(
                  icon: Icons.scale_outlined,
                  label: l10n.translate('capacityLabel'),
                  value: '${tonnes(vehicle.ratedCapacity)} ${l10n.translate('tonneUnit')}',
                ),
                FactRow(icon: Icons.directions_car_outlined, label: l10n.translate('modelLabel'), value: vehicle.model),
                FactRow(icon: Icons.event_outlined, label: l10n.translate('vehicleYear'), value: '${vehicle.year}'),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  icon: const Icon(Icons.edit_outlined),
                  label: Text(l10n.translate('editVehicle')),
                  onPressed: driver.isLoading ? null : _editDetails,
                ),
              ]),
            ] else ...[
              InfoNote(icon: Icons.local_shipping_outlined, message: l10n.translate('addVehicleLead')),
              SectionCard(children: [
                Form(
                  key: _formKey,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    TextFormField(controller: _plate, decoration: InputDecoration(label: FitText(l10n.translate('registrationNumber'))), validator: _required),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<VehicleSpec>(
                      value: _type,
                      isExpanded: true,
                      decoration: InputDecoration(label: FitText(l10n.translate('vehicleType'))),
                      items: [for (final v in FreightCatalog.vehicles) DropdownMenuItem(value: v, child: Text(v.label, overflow: TextOverflow.ellipsis))],
                      onChanged: (v) => setState(() => _type = v!),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _capacity,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(label: FitText('${l10n.translate('ratedCapacity')} (${l10n.translate('tonneUnit')})')),
                      validator: (v) => (double.tryParse(v ?? '') ?? 0) > 0 ? null : l10n.translate('fieldRequired'),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(controller: _model, decoration: InputDecoration(label: FitText(l10n.translate('modelLabel'))), validator: _required),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _year,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(label: FitText(l10n.translate('vehicleYear'))),
                      validator: (v) {
                        final year = int.tryParse(v ?? '');
                        return year != null && year >= 1980 && year <= DateTime.now().year + 1 ? null : l10n.translate('fieldRequired');
                      },
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: driver.isLoading ? null : _save,
                      child: BusyLabel(busy: driver.isLoading, text: l10n.translate('addVehicle')),
                    ),
                  ]),
                ),
              ]),
            ],
          ],
        ),
      ),
    );
  }
}
