import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';
import 'recovery_screen.dart';

/// Sign in and registration for the role chosen on the welcome screen
/// (FR-SV-1, FR-SV-2, FR-CO-1, FR-DR-1).
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.onBack});

  final VoidCallback onBack;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _cnic = TextEditingController();
  final _businessName = TextEditingController();
  bool _registering = false;
  bool _hidePassword = true;

  @override
  void dispose() {
    for (final controller in [_identifier, _password, _name, _phone, _email, _cnic, _businessName]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = context.read<AuthProvider>();
    final language = context.read<AppStateProvider>().languageCode;
    if (_registering) {
      await auth.register(
        name: _name.text,
        phone: _phone.text,
        email: _email.text,
        password: _password.text,
        languageCode: language,
        cnicNumber: auth.selectedRole == UserRole.driver ? _cnic.text : null,
        businessName: auth.selectedRole == UserRole.cargoOwner ? _businessName.text : null,
      );
    } else {
      await auth.login(_identifier.text, _password.text);
    }
    // On success the root shell swaps this screen for the signed-in app.
  }

  String? _required(String? value, AppLocalizations l10n) =>
      (value == null || value.trim().isEmpty) ? l10n.translate('fieldRequired') : null;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final auth = context.watch<AuthProvider>();
    final isDriver = auth.selectedRole == UserRole.driver;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        elevation: 0,
        leading: BackButton(onPressed: widget.onBack),
        title: Text(
          _registering ? l10n.translate('createAccount') : l10n.translate('signIn'),
          style: AppTypography.titleLarge(color: AppColors.primary),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  isDriver ? l10n.translate('truckDriver') : l10n.translate('cargoOwner'),
                  style: AppTypography.labelLarge(color: AppColors.secondary),
                ),
                const SizedBox(height: 16),
                if (_registering) ...[
                  _field(_name, l10n.translate('fullName'), validator: (v) => _required(v, l10n)),
                  _field(_phone, l10n.translate('phoneNumber'),
                      keyboard: TextInputType.phone, validator: (v) => _required(v, l10n)),
                  _field(_email, l10n.translate('email'),
                      keyboard: TextInputType.emailAddress,
                      validator: (v) => Validators.isEmail((v ?? '').trim()) ? null : l10n.translate('invalidEmail')),
                  if (isDriver)
                    _field(_cnic, l10n.translate('cnic'),
                        hint: '37405-1234567-1',
                        validator: (v) => Validators.isCnic((v ?? '').trim()) ? null : l10n.translate('invalidCnic')),
                  if (!isDriver) _field(_businessName, l10n.translate('businessNameOptional')),
                ] else
                  _field(_identifier, l10n.translate('emailOrPhone'), validator: (v) => _required(v, l10n)),
                _field(
                  _password,
                  l10n.translate('password'),
                  obscure: _hidePassword,
                  suffix: IconButton(
                    icon: Icon(_hidePassword ? Icons.visibility : Icons.visibility_off),
                    onPressed: () => setState(() => _hidePassword = !_hidePassword),
                  ),
                  validator: (v) {
                    if (!_registering) return _required(v, l10n);
                    return Validators.isPassword(v ?? '') ? null : l10n.translate('passwordRule');
                  },
                ),
                if (auth.error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(auth.error!, style: AppTypography.bodyMedium(color: AppColors.error)),
                  ),
                FilledButton(
                  onPressed: auth.isLoading ? null : _submit,
                  child: auth.isLoading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                      : Text(_registering ? l10n.translate('createAccount') : l10n.translate('signIn')),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () {
                    auth.clearError();
                    setState(() => _registering = !_registering);
                  },
                  child: Text(_registering ? l10n.translate('haveAccount') : l10n.translate('noAccount')),
                ),
                if (!_registering)
                  TextButton(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const RecoveryScreen()),
                    ),
                    child: Text(l10n.translate('forgotPassword')),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    TextInputType? keyboard,
    bool obscure = false,
    String? hint,
    Widget? suffix,
    String? Function(String?)? validator,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: controller,
          keyboardType: keyboard,
          obscureText: obscure,
          validator: validator,
          decoration: InputDecoration(labelText: label, hintText: hint, suffixIcon: suffix, border: const OutlineInputBorder()),
        ),
      );
}
