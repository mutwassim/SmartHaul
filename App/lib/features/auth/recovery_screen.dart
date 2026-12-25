import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../common/widgets/error_banner.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Password recovery: request a reset token, then set a new password.
/// The token reaches the user from SmartHaul support, so both steps live here.
class RecoveryScreen extends StatefulWidget {
  const RecoveryScreen({super.key});

  @override
  State<RecoveryScreen> createState() => _RecoveryScreenState();
}

class _RecoveryScreenState extends State<RecoveryScreen> {
  final _identifier = TextEditingController();
  final _token = TextEditingController();
  final _password = TextEditingController();
  bool _requested = false;
  bool _hidePassword = true;
  String? _message;

  @override
  void dispose() {
    _identifier.dispose();
    _token.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _request() async {
    final auth = context.read<AuthProvider>();
    final ok = await auth.requestRecovery(_identifier.text);
    if (ok && mounted) setState(() => _requested = true);
  }

  Future<void> _reset() async {
    final l10n = AppLocalizations.of(context);
    if (!Validators.isPassword(_password.text)) {
      setState(() => _message = l10n.translate('passwordRule'));
      return;
    }
    setState(() => _message = null);
    final auth = context.read<AuthProvider>();
    final ok = await auth.resetPassword(_token.text, _password.text);
    if (ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.translate('passwordResetDone'))));
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final auth = context.watch<AuthProvider>();
    // A password-rule problem belongs under the password field; server errors go in the banner.
    final passwordProblem = _message;
    final serverError = auth.error;

    return Scaffold(
      backgroundColor: AppColors.page,
      appBar: AppBar(
        backgroundColor: AppColors.page,
        title: Text(l10n.translate('forgotPassword')),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
          children: [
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
              TextField(
                controller: _identifier,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.username],
                decoration: InputDecoration(
                  labelText: l10n.translate('emailOrPhone'),
                  prefixIcon: const Icon(Icons.person_outline_rounded),
                ),
              )
            else ...[
              TextField(
                controller: _token,
                autofillHints: const [AutofillHints.oneTimeCode],
                decoration: InputDecoration(
                  labelText: l10n.translate('resetToken'),
                  prefixIcon: const Icon(Icons.key_rounded),
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _password,
                obscureText: _hidePassword,
                autofillHints: const [AutofillHints.newPassword],
                onChanged: (_) {
                  if (_message != null) setState(() => _message = null);
                },
                decoration: InputDecoration(
                  labelText: l10n.translate('newPassword'),
                  prefixIcon: const Icon(Icons.lock_outline_rounded),
                  helperText: passwordProblem == null ? l10n.translate('passwordRule') : null,
                  helperMaxLines: 2,
                  errorText: passwordProblem,
                  errorMaxLines: 3,
                  suffixIcon: IconButton(
                    tooltip: _hidePassword ? l10n.translate('showPassword') : l10n.translate('hidePassword'),
                    icon: Icon(_hidePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => _hidePassword = !_hidePassword),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 20),
            if (serverError != null) ErrorBanner(message: serverError),
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
              onPressed: auth.isLoading ? null : (_requested ? _reset : _request),
              child: auth.isLoading
                  ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                  : Text(_requested ? l10n.translate('resetPassword') : l10n.translate('sendRecovery')),
            ),
          ],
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
          Text(label, style: AppTypography.labelLarge(color: on ? AppColors.ink : AppColors.textMeta)),
        ],
      );
    }

    return Semantics(
      label: '$current / 2',
      child: Row(
        children: [
          dot(1, first),
          Expanded(
            child: Container(height: 2, margin: const EdgeInsets.symmetric(horizontal: 10), color: AppColors.line),
          ),
          dot(2, second),
        ],
      ),
    );
  }
}
