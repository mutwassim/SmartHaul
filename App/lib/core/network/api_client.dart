import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import '../config/app_config.dart';
import 'api_exception.dart';

/// The only place that talks HTTP. Adds the bearer token, unwraps the
/// `{ success, data }` envelope and turns failures into [ApiException].
class ApiClient {
  ApiClient({http.Client? client, this.onUnauthorized}) : _client = client ?? http.Client();

  final http.Client _client;

  /// Called when the backend rejects the token (expired, revoked or suspended).
  void Function()? onUnauthorized;

  String? token;

  Future<dynamic> get(String path, {Map<String, String>? query}) =>
      _send('GET', path, query: query);

  Future<dynamic> post(String path, {Object? body}) => _send('POST', path, body: body);

  Future<dynamic> put(String path, {Object? body}) => _send('PUT', path, body: body);

  Future<dynamic> delete(String path) => _send('DELETE', path);

  /// A photo as a multipart part. The backend accepts only JPEG and PNG, so the
  /// content type is set from the extension, not left to a default.
  static Future<http.MultipartFile> imagePart(String field, String path) {
    final isPng = path.toLowerCase().endsWith('.png');
    return http.MultipartFile.fromPath(
      field,
      path,
      contentType: MediaType('image', isPng ? 'png' : 'jpeg'),
    );
  }

  /// Web- and mobile-safe photo multipart part built from in-memory bytes.
  static http.MultipartFile imageBytesPart(
    String field,
    List<int> bytes, {
    required String filename,
    String? mimeType,
  }) {
    final isPng = (mimeType?.toLowerCase().contains('png') ?? false) ||
        filename.toLowerCase().endsWith('.png');
    final cleanName = filename.trim().isEmpty
        ? (isPng ? 'document.png' : 'document.jpg')
        : (filename.contains('.') ? filename : '$filename.${isPng ? 'png' : 'jpg'}');
    return http.MultipartFile.fromBytes(
      field,
      bytes,
      filename: cleanName,
      contentType: MediaType('image', isPng ? 'png' : 'jpeg'),
    );
  }

  /// Multipart upload for photos and documents.
  Future<dynamic> upload(
    String path, {
    Map<String, String> fields = const {},
    List<http.MultipartFile> files = const [],
  }) async {
    final request = http.MultipartRequest('POST', _uri(path))
      ..headers.addAll(_headers(json: false))
      ..fields.addAll(fields)
      ..files.addAll(files);
    return _finish(() async => http.Response.fromStream(await _client.send(request)));
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('${AppConfig.apiBaseUrl}$path');
    return query == null || query.isEmpty ? uri : uri.replace(queryParameters: query);
  }

  Map<String, String> _headers({bool json = true}) => {
        'Accept': 'application/json',
        if (json) 'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  /// Lists the screens show whole. They are read 100 rows a request (the
  /// server's maximum), and never in more than [_maxListPages] requests.
  static const _wholeLists = ['/payments', '/notifications', '/shipments'];
  static const _maxListPages = 50;

  Future<dynamic> _send(
    String method,
    String path, {
    Map<String, String>? query,
    Object? body,
  }) {
    final whole = method == 'GET' && _wholeLists.contains(path) && query?['page'] == null;
    if (whole) query = {'limit': '100', ...?query};
    final request = http.Request(method, _uri(path, query))
      ..headers.addAll(_headers(json: body != null));
    if (body != null) request.body = jsonEncode(body);
    return _finish(() async => http.Response.fromStream(await _client.send(request)),
        listPath: whole ? path : null, query: query);
  }

  Future<dynamic> _finish(Future<http.Response> Function() call, {String? listPath, Map<String, String>? query}) async {
    final http.Response response;
    try {
      response = await call().timeout(AppConfig.requestTimeout);
    } on TimeoutException {
      throw const ApiException(ApiException.networkCode, 'The server took too long to answer.', 0);
    } on IOException {
      throw const ApiException(ApiException.networkCode, 'No connection to the server.', 0);
    } on http.ClientException {
      throw const ApiException(ApiException.networkCode, 'No connection to the server.', 0);
    }

    final decoded = _decode(response);
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (listPath != null && decoded is Map<String, dynamic> && decoded['pagination'] is Map) {
        final pages = (decoded['pagination']['totalPages'] as num?)?.toInt() ?? 1;
        final total = pages > _maxListPages ? _maxListPages : pages;
        List<dynamic> items(dynamic data) => (listPath == '/notifications' ? data['notifications'] : data) as List<dynamic>;
        for (var page = 2; page <= total; page++) {
          final more = await get(listPath, query: {...?query, 'page': page.toString()});
          items(decoded['data']).addAll(items(more));
        }
      }
      return decoded is Map<String, dynamic> && decoded.containsKey('data') ? decoded['data'] : decoded;
    }

    final error = decoded is Map<String, dynamic> ? decoded['error'] : null;
    final exception = ApiException(
      error is Map ? (error['code']?.toString() ?? 'HTTP_ERROR') : 'HTTP_ERROR',
      error is Map ? (error['message']?.toString() ?? 'Request failed.') : 'Request failed.',
      response.statusCode,
      error is Map ? error['details'] : null,
    );
    if (exception.isUnauthorized) onUnauthorized?.call();
    throw exception;
  }

  dynamic _decode(http.Response response) {
    if (response.bodyBytes.isEmpty) return null;
    try {
      return jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      return null;
    }
  }
}
