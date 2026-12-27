import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'recovery_screen.dart';
import 'resend_code.dart';

/// Sign in and registration for the role chosen on the welcome screen.
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.onBack});

  final VoidCallback onBack;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with ResendCooldown<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _cnic = TextEditingController();
  final _businessName = TextEditingController();
  final _code = TextEditingController();
  bool _codeSent = false;

  /// The address or account the current code was sent for.
  String _codeFor = '';
  bool _registering = false;
  bool _hidePassword = true;

  @override
  void dispose() {
    for (final controller in [_code, _identifier, _password, _name, _phone, _email, _cnic, _businessName]) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _email.addListener(_forgetCodeOnChange);
    _identifier.addListener(_forgetCodeOnChange);
  }

  /// A code belongs to one account, so changing the address starts over.
  void _forgetCodeOnChange() {
    if (!_codeSent || _codeFor == (_registering ? _email : _identifier).text) return;
    setState(_forgetCode);
  }

  void _forgetCode() {
    _code.clear();
    _codeSent = false;
    resetCooldown();
  }

  void _codeWasSent(String account) {
    if (!mounted) return;
    setState(() {
      _code.clear();
      _codeFor = account;
      _codeSent = true;
    });
    startCooldown(context.read<AuthProvider>().codeWaitSeconds);
  }

  /// Asks for another code. The one already sent stays usable if this fails.
  Future<void> _resend() async {
    final auth = context.read<AuthProvider>();
    if (_registering) {
      final email = _email.text;
      if (await auth.requestCode(email)) _codeWasSent(email);
    } else {
      await _signIn(null);
    }
  }

  Future<void> _signIn(String? code) async {
    final auth = context.read<AuthProvider>();
    final identifier = _identifier.text;
    final ok = await auth.login(identifier, _password.text, code);
    if (!ok && auth.errorCode == 'EMAIL_CODE_REQUIRED') _codeWasSent(identifier);
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    final auth = context.read<AuthProvider>();
    final language = context.read<AppStateProvider>().languageCode;
    if (_registering) {
      if (!_codeSent) {
        final email = _email.text;
        if (await auth.requestCode(email)) _codeWasSent(email);
        return;
      }
      await auth.register(
        emailCode: _code.text.trim(),
        name: _name.text,
        phone: _phone.text,
        email: _email.text,
        password: _password.text,
        languageCode: language,
        cnicNumber: auth.selectedRole == UserRole.driver ? _cnic.text : null,
        businessName: auth.selectedRole == UserRole.cargoOwner ? _businessName.text : null,
      );
    } else {
      await _signIn(_codeSent ? _code.text.trim() : null);
    }
    // On success the root shell swaps this screen for the signed-in app.
  }

  void _setMode(bool registering) {
    if (_registering == registering) return;
    context.read<AuthProvider>().clearError();
    setState(() {
      _forgetCode();
      _registering = registering;
    });
  }

  String? _required(String? value, AppLocalizations l10n) =>
      (value == null || value.trim().isEmpty) ? l10n.translate('fieldRequired') : null;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final auth = context.watch<AuthProvider>();
    final isDriver = auth.selectedRole == UserRole.driver;

    return Scaffold(
      backgroundColor: AppColors.page,
      body: SingleChildScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(
              onBack: widget.onBack,
              backLabel: MaterialLocalizations.of(context).backButtonTooltip,
              role: isDriver ? l10n.translate('truckDriver') : l10n.translate('cargoOwner'),
              roleIcon: isDriver ? Icons.local_shipping_rounded : Icons.inventory_2_rounded,
              title: _registering ? l10n.translate('createAccount') : l10n.translate('signIn'),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _ModeSwitch(
                      registering: _registering,
                      signInLabel: l10n.translate('signIn'),
                      registerLabel: l10n.translate('createAccount'),
                      onChanged: _setMode,
                    ),
                    const SizedBox(height: 16),
                    Text(
                      _registering ? l10n.translate('createAccountLead') : l10n.translate('signInLead'),
                      style: AppTypography.bodyLarge(color: AppColors.textBody),
                    ),
                    const SizedBox(height: 20),
                    if (_registering) ...[
                      _field(_name, l10n.translate('fullName'),
                          icon: Icons.person_outline_rounded,
                          autofill: AutofillHints.name,
                          validator: (v) => _required(v, l10n)),
                      _field(_phone, l10n.translate('phoneNumber'),
                          icon: Icons.phone_outlined,
                          keyboard: TextInputType.phone,
                          autofill: AutofillHints.telephoneNumber,
                          validator: (v) => _required(v, l10n)),
                      _field(_email, l10n.translate('email'),
                          icon: Icons.mail_outline_rounded,
                          keyboard: TextInputType.emailAddress,
                          autofill: AutofillHints.email,
                          validator: (v) => Validators.isEmail((v ?? '').trim()) ? null : l10n.translate('invalidEmail')),
                      if (isDriver)
                        _field(_cnic, l10n.translate('cnic'),
                            icon: Icons.badge_outlined,
                            hint: '37405-1234567-1',
                            keyboard: TextInputType.number,
                            validator: (v) => Validators.isCnic((v ?? '').trim()) ? null : l10n.translate('invalidCnic')),
                      if (!isDriver)
                        _field(_businessName, l10n.translate('businessNameOptional'), icon: Icons.storefront_outlined),
                    ] else
                      _field(_identifier, l10n.translate('emailOrPhone'),
                          icon: Icons.person_outline_rounded,
                          keyboard: TextInputType.emailAddress,
                          autofill: AutofillHints.username,
                          validator: (v) => _required(v, l10n)),
                    _field(
                      _password,
                      l10n.translate('password'),
                      icon: Icons.lock_outline_rounded,
                      obscure: _hidePassword,
                      autofill: _registering ? AutofillHints.newPassword : AutofillHints.password,
                      helper: _registering ? l10n.translate('passwordRule') : null,
                      suffix: IconButton(
                        tooltip: _hidePassword ? l10n.translate('showPassword') : l10n.translate('hidePassword'),
                        icon: Icon(_hidePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                        onPressed: () => setState(() => _hidePassword = !_hidePassword),
                      ),
                      validator: (v) {
                        if (!_registering) return _required(v, l10n);
                        return Validators.isPassword(v ?? '') ? null : l10n.translate('passwordRule');
                      },
                    ),
                    if (!_registering)
                      Align(
                        alignment: AlignmentDirectional.centerEnd,
                        child: TextButton(
                          onPressed: () => Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => const RecoveryScreen()),
                          ),
                          child: Text(l10n.translate('forgotPassword')),
                        ),
                      ),
                    const SizedBox(height: 8),
                    if (_codeSent) ...[
                      _field(_code, l10n.translate('resetToken'),
                          icon: Icons.key_rounded,
                          keyboard: TextInputType.number,
                          autofill: AutofillHints.oneTimeCode,
                          validator: (v) => Validators.isEmailCode(v ?? '') ? null : l10n.translate('invalidCode')),
                      ResendCodeButton(secondsLeft: secondsLeft, onPressed: auth.isLoading ? null : _resend),
                    ],
                    if (auth.error != null) ErrorBanner(message: auth.error!),
                    FilledButton(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                        shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                        textStyle: AppTypography.labelLarge(fontSize: 17).copyWith(fontWeight: FontWeight.w800),
                      ),
                      onPressed: auth.isLoading ? null : _submit,
                      child: auth.isLoading
                          ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                          : Text(_registering && !_codeSent ? l10n.translate('sendRecovery') : _registering ? l10n.translate('createAccount') : l10n.translate('signIn')),
                    ),
                    const SizedBox(height: 12),
                    TextButton(
                      onPressed: () => _setMode(!_registering),
                      child: Text(
                        _registering ? l10n.translate('haveAccount') : l10n.translate('noAccount'),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    IconData? icon,
    TextInputType? keyboard,
    bool obscure = false,
    String? hint,
    String? helper,
    String? autofill,
    Widget? suffix,
    String? Function(String?)? validator,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: TextFormField(
          controller: controller,
          keyboardType: keyboard,
          obscureText: obscure,
          validator: validator,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          autofillHints: autofill == null ? null : [autofill],
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(
            label: FitText(label),
            hintText: hint,
            helperText: helper,
            helperMaxLines: 3,
            errorMaxLines: 3,
            prefixIcon: icon == null ? null : Icon(icon),
            suffixIcon: suffix,
          ),
        ),
      );
}

class _Header extends StatelessWidget {
  const _Header({
    required this.onBack,
    required this.backLabel,
    required this.role,
    required this.roleIcon,
    required this.title,
  });

  final VoidCallback onBack;
  final String backLabel;
  final String role;
  final IconData roleIcon;
  final String title;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(AppShapes.radiusExtraLarge)),
      child: SizedBox(
        // The words in the header grow with the system font size
        height: 90 + MediaQuery.textScalerOf(context).scale(120) + MediaQuery.paddingOf(context).top,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              'assets/images/auth-header.jpg',
              fit: BoxFit.cover,
              excludeFromSemantics: true,
              errorBuilder: (_, __, ___) => const ColoredBox(color: AppColors.inkSoft),
            ),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x80111311), Color(0x14111311), Color(0xD9111311)],
                  stops: [0, 0.45, 1],
                ),
              ),
            ),
            SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      button: true,
                      label: backLabel,
                      excludeSemantics: true,
                      child: Material(
                        color: Colors.white,
                        shape: const CircleBorder(),
                        child: InkWell(
                          customBorder: const CircleBorder(),
                          onTap: onBack,
                          child: const SizedBox.square(
                            dimension: 48,
                            child: Icon(Icons.arrow_back_rounded, color: AppColors.ink),
                          ),
                        ),
                      ),
                    ),
                    const Spacer(),
                    Padding(
                      padding: const EdgeInsetsDirectional.only(start: 8),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(color: AppColors.saffron, borderRadius: AppShapes.roundedPill),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(roleIcon, size: 18, color: AppColors.ink),
                                const SizedBox(width: 6),
                                Text(role, style: AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            title,
                            style: AppTypography.headlineLarge(color: Colors.white).copyWith(fontWeight: FontWeight.w800),
                          ),
                          Text(
                            AppConstants.appName,
                            style: AppTypography.bodyMedium(color: const Color(0xFFECEBE4)),
                          ),
                        ],
                      ),
                    ),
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

class _ModeSwitch extends StatelessWidget {
  const _ModeSwitch({
    required this.registering,
    required this.signInLabel,
    required this.registerLabel,
    required this.onChanged,
  });

  final bool registering;
  final String signInLabel;
  final String registerLabel;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    Widget tab(String label, bool value) {
      final selected = registering == value;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => onChanged(value),
            child: AnimatedContainer(
              duration: AppMotion.of(context, AppMotion.standard),
              curve: AppMotion.easeOut,
              constraints: const BoxConstraints(minHeight: 48),
              alignment: Alignment.center,
              padding: const EdgeInsets.symmetric(horizontal: 8),
              decoration: BoxDecoration(
                color: selected ? AppColors.card : Colors.transparent,
                borderRadius: BorderRadius.circular(12),
                boxShadow: selected ? const [BoxShadow(color: Color(0x14302808), blurRadius: 6, offset: Offset(0, 2))] : null,
              ),
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: AppTypography.labelLarge(color: selected ? AppColors.ink : AppColors.textBody)
                    .copyWith(fontWeight: FontWeight.w800),
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: AppColors.soft, borderRadius: AppShapes.roundedMedium),
      child: Row(children: [tab(signInLabel, false), const SizedBox(width: 4), tab(registerLabel, true)]),
    );
  }
}
