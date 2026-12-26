import '../../core/localization/app_localizations.dart';

/// Display-only clean-up of messages that come from the server.
///
/// Removes internal requirement references such as "(FR-AD-5)" or "(BR-3, SEC-14)" and
/// replaces vague or technical messages with a plain sentence in the user's language.
/// Specific messages (for example "Wrong password.") are shown as they are.
String friendlyMessage(String raw, AppLocalizations l10n) {
  final cleaned = raw
      .replaceAll(RegExp(r'\s*\((?:(?:FR|BR|UI|UC|SEC|NFR|OE|USE|PERF|REL|SR)-[A-Z0-9-]+(?:,\s*)?)+\)'), '')
      .replaceAll(RegExp(r'\s+([.,])'), r'$1')
      .trim();

  switch (cleaned) {
    case 'No connection to the server.':
      return l10n.translate('errorNoConnection');
    case 'The server took too long to answer.':
      return l10n.translate('errorTimeout');
    case '':
    case 'HTTP_ERROR':
    case 'Request failed.':
    case 'Internal Server Error':
    case 'Bad Request':
    case 'An unexpected error occurred':
      return l10n.translate('errorGeneric');
  }
  return cleaned;
}
