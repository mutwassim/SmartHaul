import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// What survives an app restart: the session token, the role it belongs to
/// and the chosen language.
class SessionStore {
  SessionStore(this._prefs, {FlutterSecureStorage? secure, String? initialToken})
      : _secure = secure, _token = initialToken;

  final FlutterSecureStorage? _secure;
  String? _token;

  final SharedPreferences _prefs;

  static Future<SessionStore> open() async {
    const secure = FlutterSecureStorage();
    final prefs = await SharedPreferences.getInstance();
    // Pre-verification tokens are invalid after migration.
    await prefs.remove(_tokenKey);
    return SessionStore(prefs, secure: secure, initialToken: await secure.read(key: _tokenKey));
  }

  static const String _tokenKey = 'auth_token';
  static const String _roleKey = 'auth_role';
  static const String _languageKey = 'language_code';

  String? get token => _token;
  String? get role => _prefs.getString(_roleKey);
  String get languageCode => _prefs.getString(_languageKey) ?? 'en';

  Future<void> saveSession(String token, String role) async {
    await _secure?.write(key: _tokenKey, value: token);
    _token = token;
    await _prefs.setString(_roleKey, role);
  }

  Future<void> clearSession() async {
    _token = null;
    await _secure?.delete(key: _tokenKey);
    await _prefs.remove(_roleKey);
  }

  Future<void> saveLanguage(String code) => _prefs.setString(_languageKey, code);
}
