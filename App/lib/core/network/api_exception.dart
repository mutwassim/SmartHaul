/// An error returned by the backend or raised before it could answer.
/// [code] is the machine-readable code of the response envelope (SI-1.3).
class ApiException implements Exception {
  const ApiException(this.code, this.message, this.statusCode, [this.details]);

  static const String networkCode = 'NETWORK_ERROR';

  final String code;
  final String message;
  final int statusCode;

  /// Field-level validation messages, when the backend sent them.
  final Object? details;

  bool get isUnauthorized => statusCode == 401;
  bool get isNetwork => code == networkCode;

  @override
  String toString() => message;
}
