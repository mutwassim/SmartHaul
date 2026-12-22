import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// View and update the signed-in user's details: cargo owners their contact
/// and business details (FR-CO-1), drivers their contact number and service
/// area (FR-DR-2).
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _businessName = TextEditingController();
  final _businessAddress = TextEditingController();
  final _serviceArea = TextEditingController();

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    if (user != null) {
      _name.text = user.fullName;
      _phone.text = user.phone;
      _email.text = user.email ?? '';
      _businessName.text = user.companyName ?? '';
      _businessAddress.text = user.businessAddress ?? '';
      _serviceArea.text = user.serviceArea.join(', ');
    }
  }

  @override
  void dispose() {
    for (final controller in [_name, _phone, _email, _businessName, _businessAddress, _serviceArea]) {
      controller.dispose();
    }
    super.dispose();
  }

  /// Regions typed as "Lahore, Faisalabad" (FR-DR-2).
  static List<String> parseAreas(String text) =>
      [for (final part in text.split(',')) if (part.trim().isNotEmpty) part.trim()];

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final l10n = AppLocalizations.of(context);
    final auth = context.read<AuthProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final user = auth.user;
    if (user == null) return;
    final isCargoOwner = user.role == UserRole.cargoOwner;

    final changes = <String, dynamic>{
      if (_name.text.trim() != user.fullName) 'name': _name.text.trim(),
      if (_phone.text.trim() != user.phone) 'phone': _phone.text.trim(),
      if (_email.text.trim().toLowerCase() != (user.email ?? '')) 'email': _email.text.trim(),
      if (isCargoOwner) 'businessName': _businessName.text.trim(),
      if (isCargoOwner) 'businessAddress': _businessAddress.text.trim(),
      if (user.role == UserRole.driver) 'serviceArea': parseAreas(_serviceArea.text),
    };
    final ok = await auth.updateProfile(changes);
    if (!mounted || !ok) return;
    messenger.showSnackBar(SnackBar(content: Text(l10n.translate('profileSaved'))));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final auth = context.watch<AuthProvider>();
    final role = auth.user?.role ?? auth.role;
    final isCargoOwner = role == UserRole.cargoOwner;
    final isDriver = role == UserRole.driver;

    String? requiredField(String? v) => (v == null || v.trim().length < 2) ? l10n.translate('fieldRequired') : null;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('myProfile'), showBackButton: true),
      body: SafeArea(
        child: Form(
          key: _formKey,
          child: ListView(
            padding: AppShapes.screenPadding,
            children: [
              if (auth.error != null) ErrorBanner(message: auth.error!),
              _field(_name, l10n.translate('fullName'), validator: requiredField),
              if (isDriver)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(l10n.translate('nameChangeReverify'), style: AppTypography.bodySmall(color: AppColors.textSecondary)),
                ),
              _field(_phone, l10n.translate('phoneNumber'),
                  keyboard: TextInputType.phone,
                  validator: (v) => Validators.isPhone(v ?? '') ? null : l10n.translate('invalidPhone')),
              _field(_email, l10n.translate('email'),
                  keyboard: TextInputType.emailAddress,
                  validator: (v) => Validators.isEmail((v ?? '').trim()) ? null : l10n.translate('invalidEmail')),
              if (isCargoOwner) ...[
                _field(_businessName, l10n.translate('businessNameOptional')),
                _field(_businessAddress, l10n.translate('businessAddress'), lines: 2),
              ],
              if (isDriver)
                _field(_serviceArea, l10n.translate('serviceArea'), hint: l10n.translate('serviceAreaHint')),
              const SizedBox(height: 8),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  foregroundColor: AppColors.onPrimary,
                  minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                ),
                onPressed: auth.isLoading ? null : _save,
                child: Text(l10n.translate('saveProfile')),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    String? hint,
    int lines = 1,
    TextInputType? keyboard,
    String? Function(String?)? validator,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: controller,
          keyboardType: keyboard,
          maxLines: lines,
          decoration: InputDecoration(labelText: label, hintText: hint, border: const OutlineInputBorder()),
          validator: validator,
        ),
      );
}
