import '../constants/app_constants.dart';
import '../models/enum_codec.dart';
import '../models/json_utils.dart';
import '../models/user_model.dart';
import '../network/api_client.dart';

class AuthSession {
  const AuthSession(this.user, this.token);

  final UserModel user;
  final String token;
}

/// Registration, login, recovery and the signed-in user's profile
/// (FR-SV-1 to FR-SV-4, FR-CO-1, FR-DR-2).
class AuthRepository {
  AuthRepository(this._api);

  final ApiClient _api;

  Future<AuthSession> login({
    required String identifier,
    required String password,
    required UserRole role,
    String? deviceToken,
  }) async {
    final data = asMap(await _api.post('/auth/login', body: {
      'identifier': identifier,
      'password': password,
      'role': userRoleToApi(role),
      if (deviceToken != null) 'deviceToken': deviceToken,
      'platform': 'android',
    }));
    return _session(data);
  }

  Future<AuthSession> register({
    required UserRole role,
    required String name,
    required String phone,
    required String email,
    required String password,
    String? cnicNumber,
    String? businessName,
    String? businessAddress,
    required String languageCode,
  }) async {
    final data = asMap(await _api.post('/auth/register', body: {
      'role': userRoleToApi(role),
      'name': name,
      'phone': phone,
      'email': email,
      'password': password,
      if (cnicNumber != null && cnicNumber.isNotEmpty) 'cnicNumber': cnicNumber,
      if (businessName != null && businessName.isNotEmpty) 'businessName': businessName,
      if (businessAddress != null && businessAddress.isNotEmpty) 'businessAddress': businessAddress,
      'preferredLanguage': languageCode == 'ur' ? 'UR' : 'EN',
    }));
    return _session(data);
  }

  Future<void> logout() => _api.post('/auth/logout');

  Future<void> requestPasswordRecovery(String identifier, UserRole role) =>
      _api.post('/auth/password-recovery/request', body: {
        'identifier': identifier,
        'role': userRoleToApi(role),
      });

  Future<void> resetPassword(String token, String newPassword) =>
      _api.post('/auth/password-recovery/reset', body: {'token': token, 'newPassword': newPassword});

  Future<UserModel> fetchProfile() async => UserModel.fromJson(asMap(await _api.get('/users/me')));

  /// Saves the fields given; others are left as they are (FR-CO-1, FR-DR-2).
  Future<UserModel> updateProfile(Map<String, dynamic> changes) async =>
      UserModel.fromJson(asMap(await _api.put('/users/me', body: changes)));

  Future<void> registerDeviceToken(String token) =>
      _api.post('/notifications/device-token', body: {'token': token, 'platform': 'android'});

  AuthSession _session(Map<String, dynamic> data) =>
      AuthSession(UserModel.fromJson(asMap(data['user'])), asString(data['token']));
}
