import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// SmartHaul mark: an S drawn as one road from pickup to drop-off (DESIGN.md "Logo").
class AppLogoMark extends StatelessWidget {
  const AppLogoMark({super.key, this.size = 36, this.inverted = false});

  final double size;

  /// false: ink S on saffron. true: saffron S on ink.
  final bool inverted;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: CustomPaint(painter: _LogoPainter(inverted: inverted)),
      ),
    );
  }
}

/// Mark plus the "SmartHaul" wordmark.
class AppLogo extends StatelessWidget {
  const AppLogo({super.key, this.size = 36, this.color = AppColors.ink});

  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'SmartHaul',
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppLogoMark(size: size),
          SizedBox(width: size * 0.28),
          ExcludeSemantics(
            child: Text(
              'SmartHaul',
              style: TextStyle(
                fontSize: size * 0.66,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.03 * size * 0.66,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LogoPainter extends CustomPainter {
  _LogoPainter({required this.inverted});

  final bool inverted;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 64;
    final background = Paint()..color = inverted ? AppColors.ink : AppColors.saffron;
    canvas.drawRRect(
      RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(18 * s)),
      background,
    );

    // M44 18 H27 a8 8 0 0 0 0 16 h10 a8 8 0 0 1 0 16 H20
    final road = Path()
      ..moveTo(44 * s, 18 * s)
      ..lineTo(27 * s, 18 * s)
      ..arcToPoint(Offset(27 * s, 34 * s), radius: Radius.circular(8 * s), clockwise: false)
      ..lineTo(37 * s, 34 * s)
      ..arcToPoint(Offset(37 * s, 50 * s), radius: Radius.circular(8 * s), clockwise: true)
      ..lineTo(20 * s, 50 * s);

    canvas.drawPath(
      road,
      Paint()
        ..color = inverted ? AppColors.saffron : AppColors.ink
        ..style = PaintingStyle.stroke
        ..strokeWidth = 7 * s
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_LogoPainter oldDelegate) => oldDelegate.inverted != inverted;
}
