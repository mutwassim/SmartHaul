import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../common/widgets/status_pill.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/models/user_model.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import '../auth/resend_code.dart';

/// View and update the signed-in user's details: cargo owners their contact
/// and business details (FR-CO-1), drivers their contact number and service
/// area (FR-DR-2).
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> with ResendCooldown<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _password = TextEditingController();
  final _code = TextEditingController();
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
    _phone.addListener(() => setState(() {}));
    _email.addListener(_emailEdited);
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<AuthProvider>().refreshProfile());
  }

  bool _codeSent = false;

  /// The address the current code was sent to.
  String _codeFor = '';

  /// Letter case does not make another address.
  bool _emailChanged(UserModel? user) => _email.text.trim().toLowerCase() != (user?.email ?? '').toLowerCase();
  bool _phoneChanged(UserModel? user) => _phone.text.trim() != user?.phone;

  /// A code belongs to one address, so changing the address starts over.
  void _emailEdited() {
    setState(() {
      if (_codeSent && _codeFor != _email.text.trim()) _forgetCode();
    });
  }

  void _forgetCode() {
    _code.clear();
    _codeSent = false;
    resetCooldown();
  }

  Future<void> _sendCode() async {
    final auth = context.read<AuthProvider>();
    final email = _email.text.trim();
    if (!await auth.requestEmailChangeCode(email, _password.text) || !mounted) return;
    setState(() {
      _code.clear();
      _codeFor = email;
      _codeSent = true;
    });
    startCooldown(auth.codeWaitSeconds);
  }

  @override
  void dispose() {
    for (final controller in [_password, _code, _name, _phone, _email, _businessName, _businessAddress, _serviceArea]) {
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
    if (_emailChanged(user) && !_codeSent) return _sendCode();
    final isCargoOwner = user.role == UserRole.cargoOwner;

    final changes = <String, dynamic>{
      if (_name.text.trim() != user.fullName) 'name': _name.text.trim(),
      if (_phoneChanged(user)) 'phone': _phone.text.trim(),
      if (_emailChanged(user)) 'email': _email.text.trim(),
      if (isCargoOwner) 'businessName': _businessName.text.trim(),
      if (isCargoOwner) 'businessAddress': _businessAddress.text.trim(),
      if (user.role == UserRole.driver) 'serviceArea': parseAreas(_serviceArea.text),
    };
    if (changes.containsKey('email') || changes.containsKey('phone')) changes['currentPassword'] = _password.text;
    if (changes.containsKey('email')) changes['emailCode'] = _code.text.trim();
    final ok = await auth.updateProfile(changes);
    if (!mounted || !ok) return;
    _password.clear();
    setState(_forgetCode);
    messenger.showSnackBar(SnackBar(content: Text(l10n.translate('profileSaved'))));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final appState = context.watch<AppStateProvider>();
    final auth = context.watch<AuthProvider>();
    final user = auth.user;
    final role = user?.role ?? auth.role;
    final isCargoOwner = role == UserRole.cargoOwner;
    final isDriver = role == UserRole.driver;

    String? requiredField(String? v) => (v == null || v.trim().length < 2) ? l10n.translate('fieldRequired') : null;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('myProfile'), showBackButton: true),
      body: SafeArea(
        child: Form(
          key: _formKey,
          // Not a lazy list: every field must stay built so the form can check all of them
          child: SingleChildScrollView(
            padding: AppShapes.screenPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (user != null) ...[_ProfileHeader(user: user), const SizedBox(height: 12)],
                if (auth.error != null) ErrorBanner(message: auth.error!),
                SectionCard(title: l10n.translate('contactDetails'), children: [
                  _field(_name, l10n.translate('fullName'),
                      helper: isDriver ? l10n.translate('nameChangeReverify') : null, validator: requiredField),
                  _field(_phone, l10n.translate('phoneNumber'),
                      keyboard: TextInputType.phone,
                      validator: (v) => Validators.isPhone(v ?? '') ? null : l10n.translate('invalidPhone')),
                  _field(_email, l10n.translate('email'),
                      keyboard: TextInputType.emailAddress,
                      validator: (v) => Validators.isEmail((v ?? '').trim()) ? null : l10n.translate('invalidEmail')),
                ]),
                if (isCargoOwner)
                  SectionCard(title: l10n.translate('businessDetails'), children: [
                    _field(_businessName, l10n.translate('businessNameOptional')),
                    _field(_businessAddress, l10n.translate('businessAddress'), lines: 2),
                  ]),
                if (isDriver)
                  SectionCard(title: l10n.translate('workArea'), children: [
                    _field(_serviceArea, l10n.translate('serviceArea'), helper: l10n.translate('serviceAreaHint')),
                  ]),
                SectionCard(title: l10n.translate('appLanguage'), children: [
                  Row(children: [
                    Expanded(
                      child: _LanguageOption(
                        label: 'English',
                        selected: !appState.isUrdu,
                        onTap: () => appState.setLanguage('en'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _LanguageOption(
                        label: 'اردو',
                        urdu: true,
                        selected: appState.isUrdu,
                        onTap: () => appState.setLanguage('ur'),
                      ),
                    ),
                  ]),
                ]),
                if (_phoneChanged(user) || _emailChanged(user))
                  SectionCard(title: l10n.translate('confirmContactChange'), children: [
                    _field(_password, l10n.translate('password'),
                        obscure: true,
                        validator: (v) => (v ?? '').isEmpty ? l10n.translate('fieldRequired') : null),
                    if (_emailChanged(user) && !_codeSent)
                      OutlinedButton(
                        onPressed: auth.isLoading ? null : _save,
                        child: Text(l10n.translate('sendRecovery')),
                      ),
                    if (_emailChanged(user) && _codeSent) ...[
                      _field(_code, l10n.translate('resetToken'),
                          keyboard: TextInputType.number,
                          validator: (v) => Validators.isEmailCode(v ?? '') ? null : l10n.translate('invalidCode')),
                      ResendCodeButton(secondsLeft: secondsLeft, onPressed: auth.isLoading ? null : _sendCode),
                    ],
                  ]),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: BottomAction(
        child: FilledButton(
          onPressed: auth.isLoading ? null : _save,
          child: BusyLabel(busy: auth.isLoading, text: l10n.translate('saveProfile')),
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    String? helper,
    int lines = 1,
    TextInputType? keyboard,
    bool obscure = false,
    String? Function(String?)? validator,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: controller,
          keyboardType: keyboard,
          obscureText: obscure,
          maxLines: lines,
          decoration: InputDecoration(label: FitText(label), helperText: helper, helperMaxLines: 3),
          validator: validator,
        ),
      );
}

/// Who is signed in: initials, name, role and whether the account is verified.
class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({required this.user});

  final UserModel user;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final name = user.fullName.trim();
    final initials = name.isEmpty
        ? '?'
        : name.split(RegExp(r'\s+')).map((part) => part[0]).take(2).join().toUpperCase();
    final (Color bg, Color fg, IconData icon, String key) = switch (user.verificationStatus) {
      VerificationStatus.verified => (AppColors.greenBg, AppColors.greenFg, Icons.verified_user_rounded, 'docVERIFIED'),
      VerificationStatus.pending => (AppColors.skyBg, AppColors.skyFg, Icons.schedule_rounded, 'docPENDING'),
      VerificationStatus.rejected => (AppColors.redBg, AppColors.redFg, Icons.cancel_rounded, 'docREJECTED'),
      VerificationStatus.suspended => (AppColors.redBg, AppColors.redFg, Icons.pause_circle_rounded, 'accountSuspended'),
    };
    return Container(
      padding: AppShapes.cardPadding,
      decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: AppShapes.roundedLarge),
      child: Row(children: [
        ExcludeSemantics(
          child: Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: const BoxDecoration(color: AppColors.saffron, shape: BoxShape.circle),
            child: Text(initials, style: AppTypography.headlineMedium(fontWeight: FontWeight.w800)),
          ),
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(user.fullName, style: AppTypography.headlineSmall(fontWeight: FontWeight.w800)),
            Text(
              l10n.translate(user.role == UserRole.driver ? 'truckDriver' : 'cargoOwner'),
              style: AppTypography.bodySmall(color: AppColors.textBody, fontSize: 15),
            ),
            const SizedBox(height: 8),
            TonePill(background: bg, foreground: fg, icon: icon, label: l10n.translate(key)),
          ]),
        ),
      ]),
    );
  }
}

class _LanguageOption extends StatelessWidget {
  const _LanguageOption({
    required this.label,
    required this.selected,
    required this.onTap,
    this.urdu = false,
  });

  final String label;
  final bool selected;
  final bool urdu;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? AppColors.saffronTint : AppColors.page,
      borderRadius: AppShapes.roundedMedium,
      child: InkWell(
        borderRadius: AppShapes.roundedMedium,
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          decoration: BoxDecoration(
            borderRadius: AppShapes.roundedMedium,
            border: Border.all(
              color: selected ? AppColors.saffron : AppColors.soft,
              width: selected ? 2 : 1,
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: FitText(
                  label,
                  style: urdu
                      ? AppTypography.urduLabel(color: AppColors.ink, fontSize: 16)
                      : AppTypography.labelLarge(color: AppColors.ink),
                ),
              ),
              if (selected) ...[
                const SizedBox(width: 6),
                const Icon(Icons.check_circle_rounded, size: 18, color: AppColors.ink),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
