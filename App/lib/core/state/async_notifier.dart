import 'package:flutter/foundation.dart';

import '../network/api_exception.dart';

/// Loading and error handling shared by the feature providers, so no screen
/// repeats a try/catch. A provider calls [run] around every backend action.
abstract class AsyncNotifier extends ChangeNotifier {
  bool _isLoading = false;
  bool _disposed = false;
  String? _error;
  String? errorCode;

  bool get isLoading => _isLoading;

  /// Message of the last failed action, or null.
  String? get error => _error;

  /// Runs [action]; true when it finished, false with [error] set when it failed.
  Future<bool> run(Future<void> Function() action) async {
    _isLoading = true;
    _error = null;
    errorCode = null;
    notifyListeners();
    try {
      await action();
      return true;
    } on ApiException catch (exception) {
      _error = exception.message;
      errorCode = exception.code;
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  void clearError() {
    if (_error == null) return;
    _error = null;
    notifyListeners();
  }

  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
