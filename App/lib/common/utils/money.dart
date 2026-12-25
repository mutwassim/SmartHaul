import '../../core/constants/app_constants.dart';

/// 1250000 -> "Rs. 1,250,000". Grouped digits are easier to check at a glance.
String money(double value) {
  final digits = value.abs().toStringAsFixed(0);
  final grouped = digits.replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => '${m[1]},');
  return '${AppConstants.currencySymbol} ${value < 0 ? '-' : ''}$grouped';
}

/// 14.0 -> "14", 22.5 -> "22.5".
String tonnes(double value) => value == value.roundToDouble() ? value.toStringAsFixed(0) : '$value';
