import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import 'resend_code.dart';

/// Password recovery: request a reset token, then set a new password.
/// The code reaches the verified mailbox, so both steps live here.
class RecoveryScreen extends StatefulWidget {
  const RecoveryScreen({super.key});

  @override
  State<RecoveryScreen> createState() => _RecoveryScreenState();
}

class _RecoveryScreenState extends State<RecoveryScreen> with ResendCooldown<RecoveryScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _token = TextEditingController();
  final _confirmation = TextEditingController();
  final _password = TextEditingController();
  bool _requested = false;
  bool _hidePassword = true;

  @override
  void dispose() {
    _identifier.dispose();
    _token.dispose();
    _confirmation.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _request() async {
    if (!_requested && !_formKey.currentState!.validate()) return;
    final auth = context.read<AuthProvider>();
    final ok = await auth.requestRecovery(_identifier.text);
    if (!ok || !mounted) return;
    setState(() => _requested = true);
    startCooldown(auth.codeWaitSeconds);
  }

  /// Back to step 1, for a mistyped email or phone number.
  void _changeAccount() {
    context.read<AuthProvider>().clearError();
    setState(() {
      _requested = false;
      _token.clear();
      _password.clear();
      _confirmation.clear();
      resetCooldown();
    });
  }

  Future<void> _reset() async {
    if (!_formKey.currentState!.validate()) return;
    final l10n = AppLocalizations.of(context);
    final auth = context.read<AuthProvider>();
    final ok = await auth.resetPassword(_token.text, _password.text, _identifier.text);
    if (ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.translate('passwordResetDone'))));
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final auth = context.watch<AuthProvider>();
    final serverError = auth.error;

    return Scaffold(
      backgroundColor: AppColors.page,
      appBar: AppBar(
        backgroundColor: AppColors.page,
        title: Text(l10n.translate('forgotPassword')),
      ),
      body: SafeArea(
        child: Form(
          key: _formKey,
          // Not a lazy list: every field must stay built so the form can check all of them
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _Steps(
              current: _requested ? 2 : 1,
              first: l10n.translate('recoveryStepRequest'),
              second: l10n.translate('recoveryStepReset'),
            ),
            const SizedBox(height: 20),
            Text(
              _requested ? l10n.translate('recoveryTokenHint') : l10n.translate('recoveryRequestHint'),
              style: AppTypography.bodyLarge(color: AppColors.textBody),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: AppShapes.roundedMedium),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.support_agent_rounded, color: AppColors.ink),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(l10n.translate('recoveryNote'), style: AppTypography.bodyMedium(color: AppColors.ink)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            if (!_requested)
              TextFormField(
                key: const Key('recoveryIdentifier'),
                controller: _identifier,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.username],
                autovalidateMode: AutovalidateMode.onUserInteraction,
                validator: (v) => (v ?? '').trim().isEmpty ? l10n.translate('fieldRequired') : null,
                decoration: InputDecoration(
                  label: FitText(l10n.translate('emailOrPhone')),
                  prefixIcon: const Icon(Icons.person_outline_rounded),
                ),
              )
            else ...[
              ResendCodeButton(secondsLeft: secondsLeft, onPressed: auth.isLoading ? null : _request),
              TextButton(
                onPressed: auth.isLoading ? null : _changeAccount,
                child: Text(l10n.translate('useOtherAccount')),
              ),
              TextFormField(
                controller: _token,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                autovalidateMode: AutovalidateMode.onUserInteraction,
                validator: (v) => Validators.isEmailCode(v ?? '') ? null : l10n.translate('invalidCode'),
                decoration: InputDecoration(
                  label: FitText(l10n.translate('resetToken')),
                  prefixIcon: const Icon(Icons.key_rounded),
                ),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _password,
                obscureText: _hidePassword,
                autofillHints: const [AutofillHints.newPassword],
                autovalidateMode: AutovalidateMode.onUserInteraction,
                validator: (v) => Validators.isPassword(v ?? '') ? null : l10n.translate('passwordRule'),
                decoration: InputDecoration(
                  label: FitText(l10n.translate('newPassword')),
                  prefixIcon: const Icon(Icons.lock_outline_rounded),
                  helperText: l10n.translate('passwordRule'),
                  helperMaxLines: 2,
                  errorMaxLines: 3,
                  suffixIcon: IconButton(
                    tooltip: _hidePassword ? l10n.translate('showPassword') : l10n.translate('hidePassword'),
                    icon: Icon(_hidePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => _hidePassword = !_hidePassword),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _confirmation,
                obscureText: _hidePassword,
                autofillHints: const [AutofillHints.newPassword],
                autovalidateMode: AutovalidateMode.onUserInteraction,
                validator: (v) => v == _password.text ? null : l10n.translate('passwordMismatch'),
                decoration: InputDecoration(
                  label: FitText(l10n.translate('confirmPassword')),
                  prefixIcon: const Icon(Icons.lock_outline_rounded),
                ),
              ),
            ],
            const SizedBox(height: 20),
            if (serverError != null) ErrorBanner(message: serverError),
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                textStyle: AppTypography.labelLarge(fontSize: 17).copyWith(fontWeight: FontWeight.w800),
              ),
              onPressed: auth.isLoading ? null : (_requested ? _reset : _request),
              child: auth.isLoading
                  ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                  : Text(_requested ? l10n.translate('resetPassword') : l10n.translate('sendRecovery')),
            ),
          ])),
        ),
      ),
    );
  }
}

class _Steps extends StatelessWidget {
  const _Steps({required this.current, required this.first, required this.second});

  final int current;
  final String first;
  final String second;

  @override
  Widget build(BuildContext context) {
    Widget dot(int n, String label) {
      final on = current >= n;
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          AnimatedContainer(
            duration: AppMotion.of(context, AppMotion.standard),
            width: 30,
            height: 30,
            alignment: Alignment.center,
            decoration: BoxDecoration(shape: BoxShape.circle, color: on ? AppColors.saffron : AppColors.soft),
            child: Text('$n', style: AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
          ),
          const SizedBox(width: 8),
          Flexible(child: FitText(label, style: AppTypography.labelLarge(color: on ? AppColors.ink : AppColors.textMeta))),
        ],
      );
    }

    return Semantics(
      label: '$current / 2',
      child: Row(
        children: [
          Flexible(flex: 4, child: dot(1, first)),
          Expanded(
            child: Container(height: 2, margin: const EdgeInsets.symmetric(horizontal: 10), color: AppColors.line),
          ),
          Flexible(flex: 4, child: dot(2, second)),
        ],
      ),
    );
  }
}
