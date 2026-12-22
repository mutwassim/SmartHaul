import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/utils/validators.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';

/// Password recovery: request a reset token, then set a new password (FR-SV-3).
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
    final error = _message ?? auth.error;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.translate('forgotPassword'))),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              _requested ? l10n.translate('recoveryTokenHint') : l10n.translate('recoveryRequestHint'),
              style: AppTypography.bodyMedium(color: AppColors.textSecondary),
            ),
            const SizedBox(height: 16),
            if (!_requested)
              TextField(
                controller: _identifier,
                decoration: InputDecoration(labelText: l10n.translate('emailOrPhone'), border: const OutlineInputBorder()),
              )
            else ...[
              TextField(
                controller: _token,
                decoration: InputDecoration(labelText: l10n.translate('resetToken'), border: const OutlineInputBorder()),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _password,
                obscureText: true,
                decoration: InputDecoration(labelText: l10n.translate('newPassword'), border: const OutlineInputBorder()),
              ),
            ],
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(error, style: AppTypography.bodyMedium(color: AppColors.error)),
              ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: auth.isLoading ? null : (_requested ? _reset : _request),
              child: Text(_requested ? l10n.translate('resetPassword') : l10n.translate('sendRecovery')),
            ),
          ],
        ),
      ),
    );
  }
}
