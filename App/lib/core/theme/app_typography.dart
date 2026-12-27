import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_colors.dart';

/// Type scale: Outfit for Latin text, Noto Nastaliq Urdu for Urdu. See DESIGN.md.
///
/// Every style carries Nastaliq as a fallback font, so Urdu words render in Nastaliq
/// wherever they appear, without each screen choosing a font by locale.
class AppTypography {
  /// True when [text] has Urdu letters. Names and shipment numbers stay in Latin letters on the Urdu
  /// screens; the larger Urdu heading style would make them too wide.
  static bool isUrduText(String text) => RegExp('[\u0600-\u06FF]').hasMatch(text);

  static String? get _urduFamily => GoogleFonts.notoNastaliqUrdu().fontFamily;

  static TextStyle _outfit({
    required double fontSize,
    required FontWeight fontWeight,
    required double height,
    required Color color,
    double letterSpacing = 0,
  }) =>
      GoogleFonts.outfit(
        fontSize: fontSize,
        fontWeight: fontWeight,
        height: height,
        letterSpacing: letterSpacing,
        color: color,
      ).copyWith(fontFamilyFallback: urduFallback);

  /// Buttons, chips and messages in the app theme: Outfit, with the Urdu font for Urdu letters.
  static TextStyle label({required double fontSize, required FontWeight fontWeight, Color? color}) =>
      GoogleFonts.outfit(fontSize: fontSize, fontWeight: fontWeight, color: color)
          .copyWith(fontFamilyFallback: urduFallback);

  static List<String> get urduFallback => [if (_urduFamily != null) _urduFamily!];

  static TextStyle displaySmall({
    Color color = AppColors.textPrimary,
    double fontSize = 30,
    FontWeight fontWeight = FontWeight.w800,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.15, letterSpacing: -0.03 * fontSize, color: color);

  static TextStyle headlineLarge({
    Color color = AppColors.textPrimary,
    double fontSize = 26,
    FontWeight fontWeight = FontWeight.w800,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.2, letterSpacing: -0.025 * fontSize, color: color);

  static TextStyle headlineMedium({
    Color color = AppColors.textPrimary,
    double fontSize = 22,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.25, letterSpacing: -0.02 * fontSize, color: color);

  static TextStyle headlineSmall({
    Color color = AppColors.textPrimary,
    double fontSize = 19,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, letterSpacing: -0.01 * fontSize, color: color);

  static TextStyle titleLarge({
    Color color = AppColors.textPrimary,
    double fontSize = 19,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, letterSpacing: -0.01 * fontSize, color: color);

  static TextStyle titleMedium({
    Color color = AppColors.textPrimary,
    double fontSize = 17,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.35, color: color);

  static TextStyle bodyLarge({
    Color color = AppColors.textPrimary,
    double fontSize = 17,
    FontWeight fontWeight = FontWeight.w400,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.5, color: color);

  static TextStyle bodyMedium({
    Color color = AppColors.textSecondary,
    double fontSize = 16,
    FontWeight fontWeight = FontWeight.w400,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.5, color: color);

  static TextStyle bodySmall({
    Color color = AppColors.textSecondary,
    double fontSize = 14,
    FontWeight fontWeight = FontWeight.w500,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.45, color: color);

  static TextStyle labelLarge({
    Color color = AppColors.textPrimary,
    double fontSize = 16,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, color: color);

  static TextStyle labelMedium({
    Color color = AppColors.textSecondary,
    double fontSize = 14,
    FontWeight fontWeight = FontWeight.w600,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, color: color);

  static TextStyle labelSmall({
    Color color = AppColors.textSecondary,
    double fontSize = 12,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, letterSpacing: 0.01 * fontSize, color: color);

  /// Tracking numbers, plates and amounts: tabular figures so digits line up.
  static TextStyle telematicCode({
    Color color = AppColors.textPrimary,
    double fontSize = 14,
    FontWeight fontWeight = FontWeight.w600,
  }) =>
      _outfit(fontSize: fontSize, fontWeight: fontWeight, height: 1.3, letterSpacing: 0.02 * fontSize, color: color)
          .copyWith(fontFeatures: const [FontFeature.tabularFigures()]);

  // Urdu (Noto Nastaliq Urdu). Nastaliq needs generous line height.
  static TextStyle _nastaliq(double fontSize, FontWeight fontWeight, Color color, double height) =>
      GoogleFonts.notoNastaliqUrdu(fontSize: fontSize, fontWeight: fontWeight, height: height, color: color);

  static TextStyle urduHeadlineLarge({
    Color color = AppColors.textPrimary,
    double fontSize = 24,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _nastaliq(fontSize, fontWeight, color, 1.9);

  static TextStyle urduHeadlineMedium({
    Color color = AppColors.textPrimary,
    double fontSize = 20,
    FontWeight fontWeight = FontWeight.w700,
  }) =>
      _nastaliq(fontSize, fontWeight, color, 1.9);

  static TextStyle urduTitle({
    Color color = AppColors.textPrimary,
    double fontSize = 17,
    FontWeight fontWeight = FontWeight.w600,
  }) =>
      _nastaliq(fontSize, fontWeight, color, 1.9);

  static TextStyle urduBody({
    Color color = AppColors.textSecondary,
    double fontSize = 15,
    FontWeight fontWeight = FontWeight.w500,
  }) =>
      _nastaliq(fontSize, fontWeight, color, 1.9);

  static TextStyle urduLabel({
    Color color = AppColors.textPrimary,
    double fontSize = 13,
    FontWeight fontWeight = FontWeight.w600,
  }) =>
      _nastaliq(fontSize, fontWeight, color, 1.8);
}
