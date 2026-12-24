import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';

/// Illustration + one line of guidance (+ optional next step) for lists with nothing in them.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.image, required this.message, this.action});

  /// File name in assets/images, e.g. 'empty-loads.png'.
  final String image;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Image.asset(
            'assets/images/$image',
            width: 220,
            excludeFromSemantics: true,
            errorBuilder: (_, __, ___) => const SizedBox(height: 8),
          ),
          const SizedBox(height: 12),
          Text(
            message,
            textAlign: TextAlign.center,
            style: AppTypography.bodyLarge(color: AppColors.textBody),
          ),
          if (action != null) ...[
            const SizedBox(height: 14),
            action!,
          ],
        ],
      ),
    );
  }
}
