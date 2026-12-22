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
}
