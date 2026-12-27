import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import '../../features/profile/documents_screen.dart';

/// Shown to unverified users with a way to reach the document upload (FR-SV-9).
class VerificationBanner extends StatelessWidget {
  const VerificationBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    if (user == null || user.isVerified) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 14),
      decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: AppShapes.roundedMedium),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Icon(Icons.badge_outlined, color: AppColors.ink, size: 24),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(
              l10n.translate('verificationPending'),
              style: AppTypography.bodySmall(color: AppColors.ink, fontSize: 15),
            ),
            TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DocumentsScreen())),
              child: Text(l10n.translate('uploadDocument')),
            ),
          ]),
        ),
      ]),
    );
  }
}
