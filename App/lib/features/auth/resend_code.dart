import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/localization/app_localizations.dart';

/// Counts down to the moment the server will send another email code.
mixin ResendCooldown<T extends StatefulWidget> on State<T> {
  Timer? _cooldownTimer;
  int secondsLeft = 0;

  void startCooldown(int seconds) {
    _cooldownTimer?.cancel();
    setState(() => secondsLeft = seconds);
    if (seconds <= 0) return;
    _cooldownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() => secondsLeft--);
      if (secondsLeft <= 0) timer.cancel();
    });
  }

  void resetCooldown() {
    _cooldownTimer?.cancel();
    secondsLeft = 0;
  }

  @override
  void dispose() {
    _cooldownTimer?.cancel();
    super.dispose();
  }
}

/// Asks for a new code; disabled while the countdown runs.
class ResendCodeButton extends StatelessWidget {
  const ResendCodeButton({super.key, required this.secondsLeft, required this.onPressed});

  final int secondsLeft;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return TextButton(
      onPressed: secondsLeft > 0 ? null : onPressed,
      child: Text(secondsLeft > 0
          ? l10n.translate('resendCodeIn').replaceFirst('{0}', '$secondsLeft')
          : l10n.translate('resendCode')),
    );
  }
}
