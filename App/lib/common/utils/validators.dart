/// Client-side checks that mirror the backend rules, so obvious mistakes are
/// caught before a request is made (SEC-1). The backend stays the authority.
class Validators {
  Validators._();

  static final RegExp _password = RegExp(r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$');
  static final RegExp _cnic = RegExp(r'^\d{5}-\d{7}-\d$');
  static final RegExp _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

  static bool isPassword(String value) => _password.hasMatch(value);
  static bool isCnic(String value) => _cnic.hasMatch(value);
  static bool isEmail(String value) => _email.hasMatch(value);

  /// The six digits of an emailed code.
  static bool isEmailCode(String value) => RegExp(r'^\d{6}$').hasMatch(value.trim());

  /// Same rule as the server: 03XXXXXXXXX, 92XXXXXXXXXX, 00… or +… with 10 to 15 digits.
  static bool isPhone(String value) {
    var p = value.replaceAll(RegExp(r'[\s\-().]'), '');
    if (p.startsWith('00')) p = '+${p.substring(2)}';
    if (RegExp(r'^03\d{9}$').hasMatch(p)) return true;
    if (RegExp(r'^92\d{10}$').hasMatch(p)) return true;
    return RegExp(r'^\+\d{10,15}$').hasMatch(p);
  }
}
