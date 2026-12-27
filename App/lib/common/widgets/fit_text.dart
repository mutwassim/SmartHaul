import 'package:flutter/material.dart';

/// A short label that always stays on one line. On a narrow phone, or with a large system font,
/// it gets slightly smaller instead of breaking inside a word or losing its end.
class FitText extends StatelessWidget {
  const FitText(this.text, {super.key, this.style, this.alignment = AlignmentDirectional.centerStart});

  final String text;
  final TextStyle? style;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) => FittedBox(
        fit: BoxFit.scaleDown,
        alignment: alignment,
        child: Text(text, maxLines: 1, softWrap: false, style: style),
      );
}

/// Equal boxes side by side, or one below the other when each would get less than [minWidth].
/// [minWidth] grows with the system font size.
class AdaptiveRow extends StatelessWidget {
  const AdaptiveRow({super.key, required this.children, required this.minWidth, this.gap = 12});

  final List<Widget> children;
  final double minWidth;
  final double gap;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final each = (box.maxWidth - gap * (children.length - 1)) / children.length;
        if (each >= MediaQuery.textScalerOf(context).scale(minWidth)) {
          return Row(children: [
            for (final (i, child) in children.indexed) ...[
              if (i > 0) SizedBox(width: gap),
              Expanded(child: child),
            ],
          ]);
        }
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final (i, child) in children.indexed) ...[
            if (i > 0) SizedBox(height: gap),
            child,
          ],
        ]);
      });
}
