import 'package:flutter/widgets.dart';

import '../storage/session_store.dart';

/// Interface language and the selected bottom-navigation tab (FR-SV-10).
class AppStateProvider extends ChangeNotifier {
  AppStateProvider(this._store) : _languageCode = _store.languageCode;

  final SessionStore _store;
  String _languageCode;
  int selectedNavIndex = 0;

  String get languageCode => _languageCode;
  Locale get locale => Locale(_languageCode);
  bool get isUrdu => _languageCode == 'ur';

  Future<void> setLanguage(String code) async {
    if (code == _languageCode) return;
    _languageCode = code;
    notifyListeners();
    await _store.saveLanguage(code);
  }

  Future<void> toggleLanguage() => setLanguage(isUrdu ? 'en' : 'ur');

  void setNavIndex(int index) {
    if (index == selectedNavIndex) return;
    selectedNavIndex = index;
    notifyListeners();
  }
}
