import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class HomeDevice {
  final String id;
  final String name;
  final String room;
  final String kind;
  final bool isOn;
  final String source;
  final bool online;

  HomeDevice({
    required this.id,
    required this.name,
    required this.room,
    required this.kind,
    required this.isOn,
    required this.source,
    required this.online,
  });

  factory HomeDevice.fromJson(Map<String, dynamic> j) => HomeDevice(
        id: (j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        room: (j['room'] ?? 'Khác').toString(),
        kind: (j['kind'] ?? 'switch').toString(),
        isOn: (j['state'] ?? 'off').toString() == 'on',
        source: (j['source'] ?? 'local').toString(),
        online: j['online'] != false,
      );
}

class HomeCamera {
  final String id;
  final String name;
  final String room;
  final String brand;
  final bool online;

  HomeCamera({
    required this.id,
    required this.name,
    required this.room,
    required this.brand,
    required this.online,
  });

  factory HomeCamera.fromJson(Map<String, dynamic> j) => HomeCamera(
        id: (j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        room: (j['room'] ?? 'Khác').toString(),
        brand: (j['brand'] ?? 'Khác').toString(),
        online: j['online'] == true,
      );
}

class ApiService {
  static const _kBaseUrl = 'qg_base_url';
  static const _kCookie = 'qg_session_cookie';
  static const _kAiUrl = 'qg_ai_server_url';
  static const _kApiKey = 'qg_assistant_api_key';
  static const _kRooms = 'qg_custom_rooms_v1';
  static const _kRtspPrefix = 'qg_rtsp_';
  static const _kProtoPrefix = 'qg_rtsp_proto_';

  String baseUrl = '';
  String sessionCookie = '';
  String aiServerUrl = '';
  String assistantApiKey = '';

  Future<void> loadConfig() async {
    final prefs = await SharedPreferences.getInstance();
    baseUrl = (prefs.getString(_kBaseUrl) ?? '').trim();
    sessionCookie = prefs.getString(_kCookie) ?? '';
    aiServerUrl = (prefs.getString(_kAiUrl) ?? '').trim();
    assistantApiKey = (prefs.getString(_kApiKey) ?? '').trim();
  }

  Future<String?> loadRoomsJson() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_kRooms);
  }

  Future<void> saveRoomsJson(String jsonStr) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kRooms, jsonStr);
  }

  Future<void> saveBaseUrl(String url) async {
    final cleaned = url.trim().replaceAll(RegExp(r'/+$'), '');
    final prefs = await SharedPreferences.getInstance();
    baseUrl = cleaned;
    await prefs.setString(_kBaseUrl, cleaned);
  }

  Future<void> saveAiConfig(String serverUrl, String apiKey) async {
    final cleanedUrl = serverUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final cleanedKey = apiKey.trim();
    final prefs = await SharedPreferences.getInstance();
    aiServerUrl = cleanedUrl;
    assistantApiKey = cleanedKey;
    await prefs.setString(_kAiUrl, cleanedUrl);
    await prefs.setString(_kApiKey, cleanedKey);
  }

  Future<String> testAssistantApi() async {
    if (baseUrl.isEmpty) return 'Chưa nhập địa chỉ VPS.';
    if (assistantApiKey.isEmpty) return 'Chưa nhập X-Api-Key.';
    final resp = await http
        .get(
          _uri('/api/assistant/status'),
          headers: {'X-Api-Key': assistantApiKey},
        )
        .timeout(const Duration(seconds: 8));
    if (resp.statusCode == 200) {
      final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
      final devCount = (data['devices'] as List?)?.length ?? 0;
      final camCount = (data['cameras'] as List?)?.length ?? 0;
      return 'OK · AI kết nối thành công ($devCount thiết bị, $camCount camera)';
    }
    if (resp.statusCode == 401) {
      return 'Sai X-Api-Key (HTTP 401).';
    }
    return 'Lỗi máy chủ (HTTP ${resp.statusCode}).';
  }

  Future<void> saveCookie(String cookie) async {
    final prefs = await SharedPreferences.getInstance();
    sessionCookie = cookie;
    await prefs.setString(_kCookie, cookie);
  }

  Future<void> saveRtspConfig(String camId, String url, String transport) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('$_kRtspPrefix$camId', url.trim());
    await prefs.setString('$_kProtoPrefix$camId', transport == 'tcp' ? 'tcp' : 'udp');
  }

  Future<(String, String)> loadRtspConfig(String camId) async {
    final prefs = await SharedPreferences.getInstance();
    final url = prefs.getString('$_kRtspPrefix$camId') ?? '';
    final proto = prefs.getString('$_kProtoPrefix$camId') ?? 'udp';
    return (url, proto);
  }

  Map<String, String> _headers({bool jsonBody = false}) {
    final h = <String, String>{};
    if (jsonBody) h['Content-Type'] = 'application/json';
    if (sessionCookie.isNotEmpty) h['Cookie'] = sessionCookie;
    return h;
  }

  Uri _uri(String path) => Uri.parse('$baseUrl$path');

  Future<bool> login(String password) async {
    if (baseUrl.isEmpty) throw Exception('Chưa nhập địa chỉ VPS.');
    final resp = await http
        .post(
          _uri('/api/login'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'password': password}),
        )
        .timeout(const Duration(seconds: 10));

    if (resp.statusCode == 200) {
      final rawCookie = resp.headers['set-cookie'];
      if (rawCookie != null && rawCookie.isNotEmpty) {
        final pair = rawCookie.split(';').first.trim();
        await saveCookie(pair);
      }
      return true;
    }
    return false;
  }

  Future<void> logout() async {
    if (baseUrl.isNotEmpty && sessionCookie.isNotEmpty) {
      try {
        await http
            .post(_uri('/api/logout'), headers: _headers())
            .timeout(const Duration(seconds: 5));
      } catch (_) {}
    }
    await saveCookie('');
  }

  Future<(List<HomeDevice>, List<HomeCamera>, bool)> fetchState() async {
    if (baseUrl.isEmpty) throw Exception('Chưa cấu hình VPS.');
    final resp = await http
        .get(_uri('/api/state'), headers: _headers())
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode != 200) throw Exception('Lỗi máy chủ (${resp.statusCode})');

    final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final devs = ((data['devices'] as List?) ?? [])
        .map((e) => HomeDevice.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    final cams = ((data['cameras'] as List?) ?? [])
        .map((e) => HomeCamera.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    final tuyaMap = data['tuya'];
    final tuyaOk = tuyaMap is Map && tuyaMap['connected'] == true;
    return (devs, cams, tuyaOk);
  }

  Future<void> setDevice(String id, bool on) async {
    final resp = await http
        .post(
          _uri('/api/devices/set'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'id': id, 'on': on}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể điều khiển thiết bị.');
    }
  }

  Future<void> addDevice(String name, String room, String kind) async {
    final resp = await http
        .post(
          _uri('/api/devices/add'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'name': name, 'room': room, 'kind': kind}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể thêm thiết bị.');
    }
  }

  Future<void> renameDevice(String id, String name, String room, String kind) async {
    final resp = await http
        .post(
          _uri('/api/devices/rename'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({
            'id': id,
            'name': name,
            'room': room,
            'kind': kind,
          }),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể cập nhật thiết bị.');
    }
  }

  Future<void> deleteDevice(String id) async {
    final resp = await http
        .post(
          _uri('/api/devices/delete'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'id': id}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể xóa thiết bị.');
    }
  }

  Future<void> addCamera(String name, String room, String brand) async {
    final resp = await http
        .post(
          _uri('/api/cameras/add'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'name': name, 'room': room, 'brand': brand}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể thêm camera.');
    }
  }

  Future<void> deleteCamera(String id) async {
    final resp = await http
        .post(
          _uri('/api/cameras/delete'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'id': id}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(_extractError(resp.bodyBytes) ?? 'Không thể xóa camera.');
    }
  }

  String? _extractError(List<int> bodyBytes) {
    try {
      final m = jsonDecode(utf8.decode(bodyBytes));
      if (m is Map && m['error'] != null) return m['error'].toString();
    } catch (_) {}
    return null;
  }
}
