import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_colors.dart';
import 'app_shapes.dart';

/// Material theme for the "Saffron" design. See DESIGN.md.
///
/// Primary actions (FilledButton, ElevatedButton) are saffron with ink text; secondary actions
/// sit on the soft fill. Touch targets are 48 px or more, driver actions 56 px.
class AppTheme {
  static ThemeData get lightTheme {
    final urdu = GoogleFonts.notoNastaliqUrdu().fontFamily;
    final textTheme = GoogleFonts.outfitTextTheme().apply(
      bodyColor: AppColors.ink,
      displayColor: AppColors.ink,
      fontFamilyFallback: [if (urdu != null) urdu],
    );

    final primaryButton = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(64, AppShapes.dominantActionHeight)),
      padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 20)),
      shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium)),
      elevation: const WidgetStatePropertyAll(0),
      textStyle: WidgetStatePropertyAll(
        GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.w800)
            .copyWith(fontFamilyFallback: [if (urdu != null) urdu]),
      ),
      backgroundColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.disabled)) return AppColors.soft;
        if (states.contains(WidgetState.pressed)) return AppColors.saffronPressed;
        return AppColors.saffron;
      }),
      foregroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled) ? AppColors.textDisabled : AppColors.ink,
      ),
      overlayColor: const WidgetStatePropertyAll(Color(0x14111311)),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      primaryColor: AppColors.ink,
      scaffoldBackgroundColor: AppColors.page,
      splashFactory: InkSparkle.splashFactory,
      colorScheme: const ColorScheme(
        brightness: Brightness.light,
        primary: AppColors.ink,
        onPrimary: AppColors.onPrimary,
        primaryContainer: AppColors.saffronTint,
        onPrimaryContainer: AppColors.ink,
        secondary: AppColors.saffron,
        onSecondary: AppColors.ink,
        secondaryContainer: AppColors.saffronTint,
        onSecondaryContainer: AppColors.ink,
        tertiary: AppColors.tertiary,
        onTertiary: AppColors.onTertiary,
        tertiaryContainer: AppColors.tertiaryContainer,
        onTertiaryContainer: AppColors.onTertiaryContainer,
        error: AppColors.error,
        onError: AppColors.onError,
        errorContainer: AppColors.errorContainer,
        onErrorContainer: AppColors.onErrorContainer,
        surface: AppColors.page,
        onSurface: AppColors.ink,
        onSurfaceVariant: AppColors.textBody,
        surfaceContainerLowest: AppColors.card,
        surfaceContainerLow: AppColors.surfaceContainerLow,
        surfaceContainer: AppColors.soft,
        surfaceContainerHigh: AppColors.soft,
        surfaceContainerHighest: AppColors.line,
        outline: AppColors.line,
        outlineVariant: AppColors.soft,
        inverseSurface: AppColors.ink,
        onInverseSurface: Colors.white,
        surfaceTint: Colors.transparent,
      ),
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.page,
        foregroundColor: AppColors.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: textTheme.titleLarge?.copyWith(fontSize: 22, fontWeight: FontWeight.w800),
      ),
      cardTheme: CardTheme(
        color: AppColors.card,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedLarge),
        margin: EdgeInsets.zero,
      ),
      filledButtonTheme: FilledButtonThemeData(style: primaryButton),
      elevatedButtonTheme: ElevatedButtonThemeData(style: primaryButton),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.ink,
          backgroundColor: AppColors.soft,
          disabledForegroundColor: AppColors.textDisabled,
          minimumSize: const Size(64, AppShapes.minTouchTarget),
          padding: const EdgeInsets.symmetric(horizontal: 18),
          side: BorderSide.none,
          shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
          textStyle: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w700),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: AppColors.ink,
          minimumSize: const Size(48, AppShapes.minTouchTarget),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
          textStyle: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w700),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(minimumSize: const Size(48, 48), foregroundColor: AppColors.ink),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.card,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: AppShapes.roundedMedium,
          borderSide: const BorderSide(color: AppColors.line, width: 2),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: AppShapes.roundedMedium,
          borderSide: const BorderSide(color: AppColors.line, width: 2),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: AppShapes.roundedMedium,
          borderSide: const BorderSide(color: AppColors.ink, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: AppShapes.roundedMedium,
          borderSide: const BorderSide(color: AppColors.error, width: 2),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: AppShapes.roundedMedium,
          borderSide: const BorderSide(color: AppColors.error, width: 2),
        ),
        labelStyle: const TextStyle(color: AppColors.textBody, fontSize: 16),
        floatingLabelStyle: const TextStyle(color: AppColors.ink, fontWeight: FontWeight.w600),
        hintStyle: const TextStyle(color: AppColors.textMeta, fontSize: 16),
        errorStyle: const TextStyle(color: AppColors.error, fontSize: 14, fontWeight: FontWeight.w600),
        errorMaxLines: 3,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: AppColors.card,
        selectedColor: AppColors.ink,
        secondarySelectedColor: AppColors.ink,
        labelStyle: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.ink),
        secondaryLabelStyle: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white),
        checkmarkColor: Colors.white,
        side: BorderSide.none,
        shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedPill),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(48, 44)),
          backgroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? AppColors.card : AppColors.soft,
          ),
          foregroundColor: const WidgetStatePropertyAll(AppColors.ink),
          side: const WidgetStatePropertyAll(BorderSide.none),
          shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: AppShapes.roundedPill)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: AppColors.ink,
        contentTextStyle: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w600, color: Colors.white),
        actionTextColor: AppColors.saffron,
        shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
      ),
      dialogTheme: DialogTheme(
        backgroundColor: AppColors.card,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        titleTextStyle: textTheme.titleLarge?.copyWith(fontSize: 22, fontWeight: FontWeight.w800),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: AppColors.card,
        surfaceTintColor: Colors.transparent,
        showDragHandle: true,
        dragHandleColor: Color(0xFFD9D4C4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.selected) ? AppColors.saffron : Colors.white,
        ),
        trackColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.selected) ? AppColors.ink : AppColors.line,
        ),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: AppColors.ink,
        linearTrackColor: AppColors.soft,
      ),
      dividerTheme: const DividerThemeData(color: AppColors.soft, thickness: 1, space: 1),
    );
  }
}
