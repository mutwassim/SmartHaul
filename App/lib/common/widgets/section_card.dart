import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// White rounded card that groups related details or fields, with an optional heading.
class SectionCard extends StatelessWidget {
  const SectionCard({super.key, this.title, this.onTap, required this.children});

  final String? title;
  final VoidCallback? onTap;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final heading = title;
    final body = Padding(
      padding: AppShapes.cardPadding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (heading != null) ...[
            Semantics(header: true, child: Text(heading, style: AppTypography.titleLarge())),
            const SizedBox(height: 16),
          ],
          ...children,
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: AppColors.card,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          borderRadius: AppShapes.roundedLarge,
          side: const BorderSide(color: AppColors.line),
        ),
        child: onTap == null ? body : InkWell(onTap: onTap, child: body),
      ),
    );
  }
}

/// Icon, small label and value on one line of a [SectionCard].
class FactRow extends StatelessWidget {
  const FactRow({super.key, required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: AppColors.soft, borderRadius: AppShapes.roundedSmall),
            child: Icon(icon, size: 22, color: AppColors.ink),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: AppTypography.labelMedium(color: AppColors.textMeta)),
                Text(value, style: AppTypography.titleMedium()),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Quiet explanation inside a screen: soft or saffron-tinted box with an icon.
class InfoNote extends StatelessWidget {
  const InfoNote({super.key, required this.icon, required this.message, this.background = AppColors.saffronTint, this.foreground = AppColors.ink});

  final IconData icon;
  final String message;
  final Color background;
  final Color foreground;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: background, borderRadius: AppShapes.roundedMedium),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 22, color: foreground),
          const SizedBox(width: 12),
          Expanded(child: Text(message, style: AppTypography.bodySmall(color: foreground, fontSize: 15))),
        ],
      ),
    );
  }
}

/// Button label that turns into a spinner while the action runs.
class BusyLabel extends StatelessWidget {
  const BusyLabel({super.key, required this.busy, required this.text});

  final bool busy;
  final String text;

  @override
  Widget build(BuildContext context) => busy
      ? SizedBox(
          width: 22,
          height: 22,
          child: CircularProgressIndicator(strokeWidth: 2.5, semanticsLabel: text),
        )
      : Text(text, textAlign: TextAlign.center);
}

/// The screen's one main action, kept within thumb reach at the bottom.
class BottomAction extends StatelessWidget {
  const BottomAction({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.page,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: SizedBox(width: double.infinity, child: child),
        ),
      ),
    );
  }
}
