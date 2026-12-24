import 'package:flutter/material.dart';

/// SmartHaul "Saffron" colours. See DESIGN.md at the repo root.
///
/// The older names (primary, secondary, surfaceContainer...) are kept and mapped onto the
/// new palette so every screen picks it up before its own restyle.
class AppColors {
  // Brand
  static const Color saffron = Color(0xFFFFC21A); // primary action fill, always with ink text
  static const Color saffronPressed = Color(0xFFF2B300);
  static const Color saffronTint = Color(0xFFFFF1C2);
  static const Color ink = Color(0xFF111311);
  static const Color inkSoft = Color(0xFF2A2C29);

  // Surfaces
  static const Color page = Color(0xFFF8F6EF);
  static const Color card = Color(0xFFFFFFFF);
  static const Color soft = Color(0xFFF1EEE4);
  static const Color line = Color(0xFFE9E4D4);

  // Text
  static const Color textBody = Color(0xFF4B4A43); // 8.6:1 on white
  static const Color textMeta = Color(0xFF6A685F); // 5.4:1 on white
  static const Color textDisabled = Color(0xFF75726A);

  // Status tones (background, foreground) — DESIGN.md "Status"
  static const Color skyBg = Color(0xFFDDF1FB);
  static const Color skyFg = Color(0xFF0A5878);
  static const Color blueBg = Color(0xFFE3EEFF);
  static const Color blueFg = Color(0xFF0B4FA0);
  static const Color tealBg = Color(0xFFDDF3EF);
  static const Color tealFg = Color(0xFF0B5A50);
  static const Color orangeBg = Color(0xFFFFE6D9);
  static const Color orangeFg = Color(0xFF9A3300);
  static const Color greenBg = Color(0xFFE2F5E6);
  static const Color greenFg = Color(0xFF146B2E);
  static const Color redBg = Color(0xFFFDE6E6);
  static const Color redFg = Color(0xFFA61B1B);
  static const Color amberBg = Color(0xFFFFF1CC);
  static const Color amberFg = Color(0xFF6B4500);
  static const Color neutralBg = Color(0xFFEDEDEA);
  static const Color neutralFg = Color(0xFF3A3A40);

  // Legacy names mapped to the new palette
  static const Color primary = ink;
  static const Color primaryDark = Color(0xFF000000);
  static const Color onPrimary = Color(0xFFFFFFFF);
  static const Color primaryContainer = saffronTint;
  static const Color onPrimaryContainer = ink;
  static const Color primaryFixed = saffronTint;
  static const Color primaryFixedDim = Color(0xFFD9D1B8);

  static const Color secondary = greenFg;
  static const Color secondaryDark = Color(0xFF0F5A25);
  static const Color onSecondary = Color(0xFFFFFFFF);
  static const Color secondaryContainer = greenBg;
  static const Color onSecondaryContainer = greenFg;
  static const Color secondaryFixed = greenBg;
  static const Color secondaryFixedDim = Color(0xFFBFE6C8);

  static const Color tertiary = amberFg;
  static const Color onTertiary = Color(0xFFFFFFFF);
  static const Color tertiaryContainer = amberBg;
  static const Color onTertiaryContainer = amberFg;
  static const Color tertiaryFixed = amberBg;
  static const Color tertiaryFixedDim = Color(0xFFF5D98A);

  static const Color error = redFg;
  static const Color errorDark = Color(0xFF8C1616);
  static const Color onError = Color(0xFFFFFFFF);
  static const Color errorContainer = redBg;
  static const Color onErrorContainer = Color(0xFF5C1010);

  static const Color background = page;
  static const Color surface = page;
  static const Color surfaceBright = card;
  static const Color surfaceDim = soft;
  static const Color surfaceContainerLowest = card;
  static const Color surfaceContainerLow = Color(0xFFFCFBF7);
  static const Color surfaceContainer = soft;
  static const Color surfaceContainerHigh = soft;
  static const Color surfaceContainerHighest = line;

  static const Color inverseSurface = ink;
  static const Color inverseOnSurface = Color(0xFFFFFFFF);
  static const Color inversePrimary = saffron;

  static const Color outline = line;
  static const Color outlineVariant = soft;
  static const Color surfaceTint = Colors.transparent;

  static const Color textPrimary = ink;
  static const Color textSecondary = textBody;
  static const Color textMuted = textMeta;
  static const Color onSurface = ink;
  static const Color onSurfaceVariant = textBody;

  // Depth: cards sit flat on the tinted page; floating things get a warm shadow
  static const List<BoxShadow> cardShadow = [
    BoxShadow(color: Color.fromRGBO(60, 48, 10, 0.05), offset: Offset(0, 1), blurRadius: 2),
  ];

  static const List<BoxShadow> elevationLevel2 = [
    BoxShadow(color: Color.fromRGBO(60, 48, 10, 0.14), offset: Offset(0, 24), blurRadius: 60),
  ];
}
