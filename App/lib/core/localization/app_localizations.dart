import 'package:flutter/material.dart';
import 'en_strings.dart';
import 'ur_strings.dart';

class AppLocalizations {
  final Locale locale;

  AppLocalizations(this.locale);

  /// The language on screen, for text made without a BuildContext (models, the background notice).
  static AppLocalizations current = AppLocalizations(const Locale('en'));

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        AppLocalizations(const Locale('en'));
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  static const List<Locale> supportedLocales = [
    Locale('en', ''),
    Locale('ur', ''),
  ];

  bool get isUrdu => locale.languageCode == 'ur';

  String translate(String key) {
    if (isUrdu) {
      return UrStrings.values[key] ?? EnStrings.values[key] ?? key;
    }
    return EnStrings.values[key] ?? key;
  }
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) => ['en', 'ur'].contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async {
    return AppLocalizations.current = AppLocalizations(locale);
  }

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}
