import 'dart:async';

import '../constants/app_constants.dart';
import '../models/user_model.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';
import '../repositories/auth_repository.dart';
import '../storage/session_store.dart';
import 'async_notifier.dart';

/// Where the app gets the Firebase device token (FR-NC, SI-3.2).
abstract class PushTokenSource {
  String? get token;
  Stream<String> get tokenRefreshes;
}

enum AuthStatus { unknown, signedOut, signedIn }

/// The session: who is signed in, restoring it at launch and ending it on
/// logout, suspension or an expired token (FR-SV-2, FR-SV-6, FR-SV-7).
class AuthProvider extends AsyncNotifier {
  AuthProvider(this._auth, this._api, this._store, {PushTokenSource? push}) : _push = push {
    _api.onUnauthorized = _expire;
  }

  final AuthRepository _auth;
  final ApiClient _api;
  final SessionStore _store;
  final PushTokenSource? _push;

  StreamSubscription<String>? _tokenRefresh;

  AuthStatus status = AuthStatus.unknown;
  UserModel? user;

  /// Role picked on the sign-in screens before the user is known.
  UserRole selectedRole = UserRole.cargoOwner;

  /// Called after the session ends so feature providers can drop their data.
  void Function()? onSignedOut;

  UserRole get role => user?.role ?? selectedRole;
  String? get token => _api.token;
  bool get isSignedIn => status == AuthStatus.signedIn;

  void selectRole(UserRole role) {
    selectedRole = role;
    notifyListeners();
  }

  /// Signs the user back in from the saved token, if there is one.
  Future<void> restore() async {
    final token = _store.token;
    if (token == null) {
      status = AuthStatus.signedOut;
      notifyListeners();
      return;
    }
    _api.token = token;
    try {
      user = await _auth.fetchProfile();
      status = AuthStatus.signedIn;
      _watchPushToken();
    } on ApiException catch (exception) {
      // A rejected token is dropped; after a network failure it is kept so the
      // next launch can try again.
      _api.token = null;
      if (!exception.isNetwork) await _store.clearSession();
      status = AuthStatus.signedOut;
    }
    notifyListeners();
  }

  /// Saves profile changes and keeps the signed-in user in step (FR-CO-1, FR-DR-2).
  Future<bool> updateProfile(Map<String, dynamic> changes) => run(() async {
        user = await _auth.updateProfile(changes);
      });

  /// Emails a code to the new address. The server answers a change without a code
  /// by sending one, so that answer is the success here (FR-CO-1).
  Future<bool> requestEmailChangeCode(String email, String password) => run(() async {
        try {
          user = await _auth.updateProfile({'email': email.trim(), 'currentPassword': password});
        } on ApiException catch (exception) {
          if (exception.code != 'EMAIL_CODE_REQUIRED') rethrow;
          codeWaitSeconds = AuthRepository.codeWait(exception.details);
        }
      });

  /// Re-fetches the signed-in user so server-side changes (such as admin
  /// verification approval) take effect without restarting the app.
  Future<void> refreshProfile() async {
    if (status != AuthStatus.signedIn || _api.token == null) return;
    try {
      user = await _auth.fetchProfile();
      notifyListeners();
    } on ApiException {
      // Keep the current cached profile on transient errors; 401 is handled by _api.onUnauthorized.
    }
  }

  /// Seconds until another email code can be sent, from the last request.
  int codeWaitSeconds = AuthRepository.defaultCodeWait;

  Future<bool> requestCode(String email) => run(() async {
        codeWaitSeconds = await _auth.requestCode(email, selectedRole);
      });

  Future<bool> login(String identifier, String password, [String? emailCode]) => run(() async {
        final AuthSession session;
        try {
          session = await _auth.login(
            identifier: identifier.trim(),
            emailCode: emailCode,
            password: password,
            role: selectedRole,
            deviceToken: _push?.token,
          );
        } on ApiException catch (exception) {
          if (exception.code == 'EMAIL_CODE_REQUIRED') codeWaitSeconds = AuthRepository.codeWait(exception.details);
          rethrow;
        }
        await _start(session);
      });

  Future<bool> register({
    String? emailCode,
    required String name,
    required String phone,
    required String email,
    required String password,
    required String languageCode,
    String? cnicNumber,
    String? businessName,
    String? businessAddress,
  }) =>
      run(() async {
        final session = await _auth.register(
          emailCode: emailCode,
          role: selectedRole,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password: password,
          cnicNumber: cnicNumber?.trim(),
          businessName: businessName?.trim(),
          businessAddress: businessAddress?.trim(),
          languageCode: languageCode,
        );
        await _start(session);
      });

  Future<bool> requestRecovery(String identifier) =>
      run(() async {
        codeWaitSeconds = await _auth.requestPasswordRecovery(identifier.trim(), selectedRole);
      });

  Future<bool> resetPassword(String token, String newPassword, String identifier) =>
      run(() => _auth.resetPassword(token.trim(), newPassword, identifier.trim(), selectedRole));

  Future<void> logout() async {
    try {
      await _auth.logout(_push?.token);
    } on ApiException {
      // The session ends on this device either way.
    }
    await _end();
  }

  DateTime _lastRefresh = DateTime.now();

  Future<void> recordActivity() async {
    final previous = _api.token;
    final activeUser = user;
    if (!isSignedIn || previous == null || activeUser == null ||
        DateTime.now().difference(_lastRefresh) < const Duration(minutes: 5)) {
      return;
    }
    _lastRefresh = DateTime.now();
    try {
      final response = await _api.post('/auth/refresh');
      if (_api.token != previous || !isSignedIn) return;
      final refreshed = response['token'] as String;
      _api.token = refreshed;
      await _store.saveSession(refreshed, activeUser.role.name);
    } on ApiException {
      // The API client handles revocation. Keep the valid token on transient failures.
    }
  }

  Future<void> _start(AuthSession session) async {
    _api.token = session.token;
    await _store.saveSession(session.token, session.user.role.name);
    user = session.user;
    status = AuthStatus.signedIn;
    _watchPushToken();
  }

  /// The backend rejected the token: expired, revoked or account suspended.
  void _expire() {
    if (status == AuthStatus.signedIn) unawaited(_end());
  }

  Future<void> _end() async {
    await _tokenRefresh?.cancel();
    _tokenRefresh = null;
    _api.token = null;
    await _store.clearSession();
    user = null;
    status = AuthStatus.signedOut;
    onSignedOut?.call();
    notifyListeners();
  }

  void _watchPushToken() {
    _tokenRefresh?.cancel();
    _tokenRefresh = _push?.tokenRefreshes.listen((token) async {
      try {
        await _auth.registerDeviceToken(token);
      } on ApiException {
        // Registered at the next login.
      }
    });
  }

  @override
  void dispose() {
    _tokenRefresh?.cancel();
    super.dispose();
  }
}
