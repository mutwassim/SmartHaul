import 'package:url_launcher/url_launcher.dart';

/// Hands a destination to a map application on the phone (FR-RT-13). On Android the
/// system lists every installed map app so the driver picks one; elsewhere, or when none
/// handles the request, the Google Maps web address opens.
class NavigationLauncher {
  NavigationLauncher._();

  static Future<bool> open(double latitude, double longitude, {String? label}) async {
    final point = '$latitude,$longitude';
    final geo = Uri.parse('geo:$point?q=$point${label == null ? '' : '(${Uri.encodeComponent(label)})'}');
    try {
      if (await launchUrl(geo, mode: LaunchMode.externalApplication)) return true;
    } catch (_) {
      // No application handles geo: here; fall through to the web address.
    }
    final web = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$point&travelmode=driving');
    try {
      return await launchUrl(web, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}
