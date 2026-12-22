import 'package:shared_preferences/shared_preferences.dart';

/// What survives an app restart: the session token, the role it belongs to
/// and the chosen language.
class SessionStore {
  SessionStore(this._prefs);

  final SharedPreferences _prefs;

  static Future<SessionStore> open() async => SessionStore(await SharedPreferences.getInstance());

  static const String _tokenKey = 'auth_token';
  static const String _roleKey = 'auth_role';
  static const String _languageKey = 'language_code';

  String? get token => _prefs.getString(_tokenKey);
  String? get role => _prefs.getString(_roleKey);
  String get languageCode => _prefs.getString(_languageKey) ?? 'en';

  Future<void> saveSession(String token, String role) async {
    await _prefs.setString(_tokenKey, token);
    await _prefs.setString(_roleKey, role);
  }

  Future<void> clearSession() async {
    await _prefs.remove(_tokenKey);
    await _prefs.remove(_roleKey);
  }

  Future<void> saveLanguage(String code) => _prefs.setString(_languageKey, code);
}
