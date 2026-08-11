import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../config.dart';
import 'models.dart';

/// Client gọi Go API — dùng chung RESTful backend với web (Phase 4 spec).
/// Token giữ trong memory + SharedPreferences (demo; production dùng
/// flutter_secure_storage + refresh flow như web).
class ApiClient {
  ApiClient._();
  static final ApiClient I = ApiClient._();

  String? _token;
  AppUser? user;

  Future<void> init() async {
    final sp = await SharedPreferences.getInstance();
    _token = sp.getString('access_token');
    if (_token != null) {
      try {
        final me = await _get('/me', auth: true);
        user = AppUser.fromJson(me['user'] as Map<String, dynamic>);
      } catch (_) {
        _token = null; // token cũ hết hạn
      }
    }
  }

  bool get loggedIn => _token != null;

  Map<String, String> _headers({bool auth = false}) => {
        'Content-Type': 'application/json',
        if (auth && _token != null) 'Authorization': 'Bearer $_token',
      };

  Future<Map<String, dynamic>> _get(String path, {bool auth = false}) async {
    final res = await http.get(Uri.parse('${AppConfig.apiBase}$path'),
        headers: _headers(auth: auth));
    return _decode(res);
  }

  Future<Map<String, dynamic>> _send(String method, String path, Object body,
      {bool auth = false}) async {
    final req = http.Request(method, Uri.parse('${AppConfig.apiBase}$path'))
      ..headers.addAll(_headers(auth: auth))
      ..body = jsonEncode(body);
    final res = await http.Response.fromStream(await req.send());
    return _decode(res);
  }

  Map<String, dynamic> _decode(http.Response res) {
    final body = res.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      final msg = (body['error'] as Map<String, dynamic>?)?['message'] as String?;
      throw ApiException(res.statusCode, msg ?? 'Lỗi ${res.statusCode}');
    }
    return body;
  }

  // ---- Auth ----

  Future<AppUser> login(String identifier, String password) async {
    final body = await _send('POST', '/auth/login',
        {'identifier': identifier, 'password': password});
    return _storeAuth(body);
  }

  Future<AppUser> register(String email, String username, String password) async {
    final body = await _send('POST', '/auth/register',
        {'email': email, 'username': username, 'password': password});
    return _storeAuth(body);
  }

  Future<AppUser> _storeAuth(Map<String, dynamic> body) async {
    _token = body['access_token'] as String;
    user = AppUser.fromJson(body['user'] as Map<String, dynamic>);
    final sp = await SharedPreferences.getInstance();
    await sp.setString('access_token', _token!);
    return user!;
  }

  Future<void> logout() async {
    _token = null;
    user = null;
    final sp = await SharedPreferences.getInstance();
    await sp.remove('access_token');
  }

  // ---- Quán ----

  Future<List<Quan>> quanInBbox(
      double minLng, double minLat, double maxLng, double maxLat) async {
    final body = await _get(
        '/restaurants?bbox=$minLng,$minLat,$maxLng,$maxLat&limit=300');
    final features = body['features'] as List? ?? const [];
    return features
        .map((f) => Quan.fromFeature(f as Map<String, dynamic>))
        .toList();
  }

  Future<List<Quan>> nearby(double lat, double lng) async {
    final body = await _get(
        '/restaurants/nearby?lat=$lat&lng=$lng&radius_m=2000&limit=20',
        auth: loggedIn);
    final items = body['items'] as List? ?? const [];
    return items.map((j) => Quan.fromNearby(j as Map<String, dynamic>)).toList();
  }

  Future<VoteResult> vote(String quanId, int value, {String? reason}) async {
    final body = await _send(
        'PUT',
        '/restaurants/$quanId/vote',
        {'value': value, if (reason != null) 'reason': reason},
        auth: true);
    return VoteResult.fromJson(body);
  }

  Future<VoteResult> unvote(String quanId) async {
    final body =
        await _send('DELETE', '/restaurants/$quanId/vote', {}, auth: true);
    return VoteResult.fromJson(body);
  }
}

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);

  bool get needLogin => status == 401;

  @override
  String toString() => message;
}
