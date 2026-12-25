import 'package:flutter/material.dart';

/// Shape, spacing and touch sizes. See DESIGN.md.
class AppShapes {
  // Radius scale: chips 10, buttons 16, cards 24, panels 32
  static const double radiusSmall = 10.0;
  static const double radiusMedium = 16.0;
  static const double radiusLarge = 24.0;
  static const double radiusExtraLarge = 32.0;
  static const double radiusPill = 9999.0;

  static const double minTouchTarget = 48.0;
  static const double dominantActionHeight = 56.0;

  static final BorderRadius roundedSmall = BorderRadius.circular(radiusSmall);
  static final BorderRadius roundedMedium = BorderRadius.circular(radiusMedium);
  static final BorderRadius roundedLarge = BorderRadius.circular(radiusLarge);
  static final BorderRadius roundedXLarge = BorderRadius.circular(radiusExtraLarge);
  static final BorderRadius roundedPill = BorderRadius.circular(radiusPill);

  static const EdgeInsets screenPadding = EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0);
  static const EdgeInsets cardPadding = EdgeInsets.all(20.0);
}

/// Motion values. Under 300 ms; screens honour "reduce motion" through [AppMotion.of].
class AppMotion {
  static const Duration press = Duration(milliseconds: 140);
  static const Duration standard = Duration(milliseconds: 200);
  static const Duration sheet = Duration(milliseconds: 280);
  static const Curve easeOut = Cubic(0.23, 1, 0.32, 1);
  static const Curve drawer = Cubic(0.32, 0.72, 0, 1);

  /// Returns [d], or zero when the user has asked the system to reduce motion.
  static Duration of(BuildContext context, Duration d) =>
      MediaQuery.maybeDisableAnimationsOf(context) ?? false ? Duration.zero : d;
}
