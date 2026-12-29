import 'dart:convert';
import 'package:google_sign_in/google_sign_in.dart';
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

class RemoteRoom {
  final String docId;
  final String name;
  final String shortLabel;
  final String iconKey;
  final String accentHex;
  final String imageKey;
  final int order;

  RemoteRoom({
    required this.docId,
    required this.name,
    required this.shortLabel,
    required this.iconKey,
    required this.accentHex,
    required this.imageKey,
    required this.order,
  });
}

class HardwareNodeConfig {
  final String nodeId;
  final String board;
  final bool connected;
  final String ip;
  final String ssid;
  int r1Pin;
  int r2Pin;
  int r3Pin;
  int r4Pin;
  String r1Id;
  String r2Id;
  String r3Id;
  String r4Id;
  bool r1Low;
  bool r2Low;
  bool r3Low;
  bool r4Low;
  int t1Pin;
  int t2Pin;
  int t3Pin;
  int t1Rel;
  int t2Rel;
  int t3Rel;
  bool t1Hi;
  bool t2Hi;
  bool t3Hi;
  int irRx;
  int irTx;
  int rfRx;
  int rfTx;
  int applyRev;

  static const safeC3Gpios = <int>[0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21];

  HardwareNodeConfig({
    required this.nodeId,
    required this.board,
    required this.connected,
    required this.ip,
    required this.ssid,
    required this.r1Pin,
    required this.r2Pin,
    required this.r3Pin,
    required this.r4Pin,
    required this.r1Id,
    required this.r2Id,
    required this.r3Id,
    required this.r4Id,
    required this.r1Low,
    required this.r2Low,
    required this.r3Low,
    required this.r4Low,
    required this.t1Pin,
    required this.t2Pin,
    this.t3Pin = 7,
    required this.t1Rel,
    required this.t2Rel,
    this.t3Rel = 2,
    required this.t1Hi,
    required this.t2Hi,
    this.t3Hi = true,
    required this.irRx,
    required this.irTx,
    required this.rfRx,
    required this.rfTx,
    required this.applyRev,
  });

  HardwareNodeConfig copy() => HardwareNodeConfig(
        nodeId: nodeId,
        board: board,
        connected: connected,
        ip: ip,
        ssid: ssid,
        r1Pin: r1Pin,
        r2Pin: r2Pin,
        r3Pin: r3Pin,
        r4Pin: r4Pin,
        r1Id: r1Id,
        r2Id: r2Id,
        r3Id: r3Id,
        r4Id: r4Id,
        r1Low: r1Low,
        r2Low: r2Low,
        r3Low: r3Low,
        r4Low: r4Low,
        t1Pin: t1Pin,
        t2Pin: t2Pin,
        t3Pin: t3Pin,
        t1Rel: t1Rel,
        t2Rel: t2Rel,
        t3Rel: t3Rel,
        t1Hi: t1Hi,
        t2Hi: t2Hi,
        t3Hi: t3Hi,
        irRx: irRx,
        irTx: irTx,
        rfRx: rfRx,
        rfTx: rfTx,
        applyRev: applyRev,
      );
}

class ApiService {
  // Cấu hình Firebase công khai (phân quyền bảo vệ bởi Firestore Security Rules)
  static const firebaseProjectId = 'glowing-frame-ntpdm';
  static const firebaseDatabaseId =
      'ai-studio-qungianh-f359b8fa-8fda-4f6e-bce5-04e21b7394d5';
  static const firebaseApiKey = 'AIzaSyAECUaxPILmlsvYEYRmMb9rEY_UDD0mVjs';
  static const googleWebClientId = String.fromEnvironment(
    'GOOGLE_WEB_CLIENT_ID',
    defaultValue:
        '1016714479663-asuot0c7echa1cr5ti6sjl9ogunpi2j9.apps.googleusercontent.com',
  );

  static String get firestoreRoot =>
      'https://firestore.googleapis.com/v1/projects/$firebaseProjectId/databases/$firebaseDatabaseId/documents';

  static String get firestoreDatabasePath =>
      'projects/$firebaseProjectId/databases/$firebaseDatabaseId/documents';

  static const _kMode = 'qg_connection_mode';
  static const _kFbRefresh = 'qg_fb_refresh_token';
  static const _kFbIdToken = 'qg_fb_id_token';
  static const _kFbExpiry = 'qg_fb_expiry_ms';
  static const _kFbUid = 'qg_fb_uid';
  static const _kFbEmail = 'qg_fb_email';

  static const _kBaseUrl = 'qg_base_url';
  static const _kCookie = 'qg_session_cookie';
  static const _kAiUrl = 'qg_ai_server_url';
  static const _kApiKey = 'qg_assistant_api_key';
  static const _kNodeId = 'qg_node_id';
  static const _kRooms = 'qg_custom_rooms_v1';
  static const _kLocalDevices = 'qg_local_devices_v1';

  String connectionMode = 'firebase'; // 'firebase' hoặc 'vps'
  String firebaseRefreshToken = '';
  String firebaseIdToken = '';
  int firebaseExpiryMs = 0;
  String firebaseUid = '';
  String firebaseEmail = '';

  String baseUrl = '';
  String sessionCookie = '';
  String aiServerUrl = '';
  String assistantApiKey = '';
  String nodeId = 'esp32_s3_phong_ngu';

  bool get isFirebaseMode => connectionMode != 'vps';

  bool get isFirebaseLinked => isFirebaseMode && firebaseRefreshToken.isNotEmpty;

  bool get hasSavedSession => isFirebaseMode
      ? firebaseRefreshToken.isNotEmpty
      : (baseUrl.isNotEmpty && sessionCookie.isNotEmpty);

  String get firestoreDevicesEndpoint =>
      '$firestoreRoot/users/$firebaseUid/devices';

  Future<void> loadConfig() async {
    final prefs = await SharedPreferences.getInstance();
    connectionMode = (prefs.getString(_kMode) ?? 'firebase').trim();
    if (connectionMode != 'vps') connectionMode = 'firebase';
    firebaseRefreshToken = (prefs.getString(_kFbRefresh) ?? '').trim();
    firebaseIdToken = (prefs.getString(_kFbIdToken) ?? '').trim();
    firebaseExpiryMs = prefs.getInt(_kFbExpiry) ?? 0;
    firebaseUid = (prefs.getString(_kFbUid) ?? '').trim();
    firebaseEmail = (prefs.getString(_kFbEmail) ?? '').trim();

    baseUrl = (prefs.getString(_kBaseUrl) ?? '').trim();
    sessionCookie = prefs.getString(_kCookie) ?? '';
    aiServerUrl = (prefs.getString(_kAiUrl) ?? '').trim();
    assistantApiKey = (prefs.getString(_kApiKey) ?? '').trim();
    nodeId = _sanitizeId(prefs.getString(_kNodeId) ?? 'esp32_s3_phong_ngu');
  }

  Future<void> setConnectionMode(String mode) async {
    connectionMode = mode == 'vps' ? 'vps' : 'firebase';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kMode, connectionMode);
  }

  Future<String?> loadRoomsJson() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_kRooms);
  }

  Future<void> saveRoomsJson(String jsonStr) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kRooms, jsonStr);
  }

  Future<List<HomeDevice>> loadLocalDevices() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kLocalDevices);
    if (raw == null || raw.isEmpty) return [];
    try {
      final parsed = jsonDecode(raw);
      if (parsed is List) {
        return parsed
            .whereType<Map>()
            .map((e) => HomeDevice.fromJson(Map<String, dynamic>.from(e)))
            .where((d) => d.id.isNotEmpty)
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> saveLocalDevices(List<HomeDevice> devs) async {
    final prefs = await SharedPreferences.getInstance();
    final list = devs
        .map((d) => {
              'id': d.id,
              'name': d.name,
              'room': d.room,
              'kind': d.kind,
              'state': d.isOn ? 'on' : 'off',
              'source': d.source,
              'online': d.online,
            })
        .toList();
    await prefs.setString(_kLocalDevices, jsonEncode(list));
  }

  Future<List<HomeDevice>> provisionDefaultLocalDevices() async {
    final existing = await loadLocalDevices();
    if (existing.isNotEmpty) return existing;
    final defaults = [
      HomeDevice(
        id: 'quat_phong_ngu',
        name: 'QUẠT',
        room: 'Phòng ngủ',
        kind: 'fan',
        isOn: false,
        source: 'esp32',
        online: true,
      ),
      HomeDevice(
        id: 'den_phong_ngu',
        name: 'ĐÈN',
        room: 'Phòng ngủ',
        kind: 'light',
        isOn: false,
        source: 'esp32',
        online: true,
      ),
      HomeDevice(
        id: 'den_ngu',
        name: 'ĐÈN NGỦ',
        room: 'Phòng ngủ',
        kind: 'light',
        isOn: false,
        source: 'esp32',
        online: true,
      ),
    ];
    await saveLocalDevices(defaults);
    return defaults;
  }

  Future<void> saveBaseUrl(String url) async {
    final cleaned = url.trim().replaceAll(RegExp(r'/+$'), '');
    final prefs = await SharedPreferences.getInstance();
    baseUrl = cleaned;
    await prefs.setString(_kBaseUrl, cleaned);
  }

  Future<void> saveAiConfig(String serverUrl, String apiKey,
      {String? nextNodeId}) async {
    final cleanedUrl = serverUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final cleanedKey = apiKey.trim();
    final cleanedNode =
        nextNodeId != null ? _sanitizeId(nextNodeId) : nodeId;
    final prefs = await SharedPreferences.getInstance();
    aiServerUrl = cleanedUrl;
    assistantApiKey = cleanedKey;
    nodeId = cleanedNode;
    await prefs.setString(_kAiUrl, cleanedUrl);
    await prefs.setString(_kApiKey, cleanedKey);
    await prefs.setString(_kNodeId, cleanedNode);
  }

  Future<void> _saveFirebaseSession({
    required String refreshToken,
    required String idToken,
    required int expiryMs,
    required String uid,
    required String email,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    firebaseRefreshToken = refreshToken;
    firebaseIdToken = idToken;
    firebaseExpiryMs = expiryMs;
    firebaseUid = uid;
    firebaseEmail = email;
    await prefs.setString(_kFbRefresh, refreshToken);
    await prefs.setString(_kFbIdToken, idToken);
    await prefs.setInt(_kFbExpiry, expiryMs);
    await prefs.setString(_kFbUid, uid);
    await prefs.setString(_kFbEmail, email);
  }

  Future<void> _clearFirebaseSession() async {
    await _saveFirebaseSession(
      refreshToken: '',
      idToken: '',
      expiryMs: 0,
      uid: '',
      email: '',
    );
  }

  Map<String, dynamic> _decodeJwtPayload(String jwt) {
    try {
      final parts = jwt.split('.');
      if (parts.length != 3) return {};
      final normalized = base64Url.normalize(parts[1]);
      final decoded = utf8.decode(base64Url.decode(normalized));
      final obj = jsonDecode(decoded);
      if (obj is Map<String, dynamic>) return obj;
    } catch (_) {}
    return {};
  }

  String get pairBundle => (firebaseUid.isNotEmpty && firebaseRefreshToken.isNotEmpty)
      ? 'MTMN1.$firebaseUid.$firebaseRefreshToken'
      : '';

  Future<void> loginWithFirebaseToken(String input) async {
    var cleanToken = input.trim();
    if (cleanToken.startsWith('MTMN1.')) {
      final rest = cleanToken.substring(6);
      final dot = rest.indexOf('.');
      if (dot > 0 && dot + 1 < rest.length) {
        cleanToken = rest.substring(dot + 1).trim();
      }
    }
    if (cleanToken.isEmpty) {
      throw Exception('Vui lòng dán Token kết nối từ bản Web.');
    }
    await setConnectionMode('firebase');
    await _exchangeRefreshToken(cleanToken);
    await _ensureUserProfileDoc();
  }

  Future<void> loginWithGoogle() async {
    final googleSignIn = GoogleSignIn(
      scopes: const ['email', 'profile'],
      serverClientId: googleWebClientId.isNotEmpty ? googleWebClientId : null,
    );
    GoogleSignInAccount? account;
    try {
      account = await googleSignIn.signIn();
    } catch (e) {
      final msg = e.toString();
      if (msg.contains('ApiException: 10') ||
          msg.contains('DEVELOPER_ERROR') ||
          msg.contains('sign_in_failed')) {
        throw Exception(
          'Google Sign-In bị từ chối (mã 10): SHA-1 của bản APK này chưa khớp hoặc thiếu package "com.mtmnsmart.quangia_nha" trên Firebase Console. Mở GitHub Actions → Build Android APK để lấy SHA-1 mới nhất (hoặc dùng Đăng nhập bằng Email).\nChi tiết: $msg',
        );
      }
      throw Exception('Lỗi đăng nhập Google: $msg');
    }
    if (account == null) {
      throw Exception('Đã hủy đăng nhập Google.');
    }

    final gAuth = await account.authentication;
    final idTok = gAuth.idToken ?? '';
    final accessTok = gAuth.accessToken ?? '';
    if (idTok.isEmpty && accessTok.isEmpty) {
      throw Exception(
        'Không nhận được token Google. Hãy kiểm tra lại SHA-1 / Web Client ID trong Firebase Console.',
      );
    }

    final postBody = idTok.isNotEmpty
        ? 'id_token=${Uri.encodeQueryComponent(idTok)}&providerId=google.com'
        : 'access_token=${Uri.encodeQueryComponent(accessTok)}&providerId=google.com';

    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=$firebaseApiKey',
    );
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'postBody': postBody,
            'requestUri': 'http://localhost',
            'returnIdpCredential': true,
            'returnSecureToken': true,
          }),
        )
        .timeout(const Duration(seconds: 15));

    if (resp.statusCode != 200) {
      final err = _extractFirestoreError(resp.bodyBytes);
      throw Exception(
        'Đăng nhập Firebase bằng Google thất bại (${resp.statusCode})${err != null ? ': $err' : ''}.',
      );
    }

    final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final fbIdToken = (data['idToken'] ?? '').toString();
    final fbRefresh = (data['refreshToken'] ?? '').toString();
    final uid = (data['localId'] ?? '').toString();
    final expiresIn =
        int.tryParse((data['expiresIn'] ?? '3600').toString()) ?? 3600;
    final email = (data['email'] ?? account.email).toString();
    if (fbIdToken.isEmpty || fbRefresh.isEmpty || uid.isEmpty) {
      throw Exception('Phản hồi xác thực Google/Firebase không đầy đủ.');
    }

    final claims = _decodeJwtPayload(fbIdToken);
    if (claims['email_verified'] != true) {
      throw Exception('Tài khoản Google này chưa xác minh email.');
    }

    await setConnectionMode('firebase');
    final expiryMs =
        DateTime.now().millisecondsSinceEpoch + (expiresIn * 1000);
    await _saveFirebaseSession(
      refreshToken: fbRefresh,
      idToken: fbIdToken,
      expiryMs: expiryMs,
      uid: uid,
      email: email,
    );
    await _ensureUserProfileDoc();
  }

  String _pendingVerifyIdToken = '';
  bool get hasPendingEmailVerification => _pendingVerifyIdToken.isNotEmpty;

  String _mapFirebaseAuthError(String raw) {
    final code = raw.split(':').first.trim().toUpperCase();
    switch (code) {
      case 'INVALID_LOGIN_CREDENTIALS':
      case 'EMAIL_NOT_FOUND':
      case 'INVALID_PASSWORD':
        return 'Email hoặc mật khẩu không đúng.';
      case 'INVALID_EMAIL':
        return 'Địa chỉ email không hợp lệ.';
      case 'EMAIL_EXISTS':
        return 'Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.';
      case 'WEAK_PASSWORD':
        return 'Mật khẩu quá yếu (cần ít nhất 6 ký tự).';
      case 'USER_DISABLED':
        return 'Tài khoản này đã bị vô hiệu hóa.';
      case 'TOO_MANY_ATTEMPTS_TRY_LATER':
        return 'Bạn thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.';
      case 'OPERATION_NOT_ALLOWED':
        return 'Chưa bật đăng nhập Email/Password trong Firebase Console.';
      default:
        return raw.isNotEmpty ? raw : 'Không thể xác thực Firebase.';
    }
  }

  Future<void> sendEmailVerification(String idToken) async {
    final tok = idToken.trim();
    if (tok.isEmpty) {
      throw Exception('Không tìm thấy phiên để gửi email xác minh.');
    }
    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=$firebaseApiKey',
    );
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'requestType': 'VERIFY_EMAIL',
            'idToken': tok,
          }),
        )
        .timeout(const Duration(seconds: 15));
    if (resp.statusCode != 200) {
      final err = _extractFirestoreError(resp.bodyBytes) ?? '';
      throw Exception(_mapFirebaseAuthError(err));
    }
  }

  Future<void> resendPendingEmailVerification() async {
    await sendEmailVerification(_pendingVerifyIdToken);
  }

  Future<void> sendPasswordResetEmail(String email) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      throw Exception('Vui lòng nhập email hợp lệ để đặt lại mật khẩu.');
    }
    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=$firebaseApiKey',
    );
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'requestType': 'PASSWORD_RESET',
            'email': cleanEmail,
          }),
        )
        .timeout(const Duration(seconds: 15));
    if (resp.statusCode != 200) {
      final err = _extractFirestoreError(resp.bodyBytes) ?? '';
      throw Exception(_mapFirebaseAuthError(err));
    }
  }

  Future<void> registerWithEmail(String email, String password) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      throw Exception('Vui lòng nhập địa chỉ email hợp lệ.');
    }
    if (password.length < 6) {
      throw Exception('Mật khẩu cần ít nhất 6 ký tự.');
    }

    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$firebaseApiKey',
    );
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'email': cleanEmail,
            'password': password,
            'returnSecureToken': true,
          }),
        )
        .timeout(const Duration(seconds: 15));

    if (resp.statusCode != 200) {
      final err = _extractFirestoreError(resp.bodyBytes) ?? '';
      throw Exception(_mapFirebaseAuthError(err));
    }

    final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final fbIdToken = (data['idToken'] ?? '').toString();
    if (fbIdToken.isEmpty) {
      throw Exception('Đăng ký thất bại: phản hồi từ Firebase không đầy đủ.');
    }

    _pendingVerifyIdToken = fbIdToken;
    await sendEmailVerification(fbIdToken);
  }

  Future<void> loginWithEmail(String email, String password) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      throw Exception('Vui lòng nhập địa chỉ email hợp lệ.');
    }
    if (password.isEmpty) {
      throw Exception('Vui lòng nhập mật khẩu.');
    }

    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$firebaseApiKey',
    );
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'email': cleanEmail,
            'password': password,
            'returnSecureToken': true,
          }),
        )
        .timeout(const Duration(seconds: 15));

    if (resp.statusCode != 200) {
      final err = _extractFirestoreError(resp.bodyBytes) ?? '';
      throw Exception(_mapFirebaseAuthError(err));
    }

    final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final fbIdToken = (data['idToken'] ?? '').toString();
    final fbRefresh = (data['refreshToken'] ?? '').toString();
    final uid = (data['localId'] ?? '').toString();
    final expiresIn =
        int.tryParse((data['expiresIn'] ?? '3600').toString()) ?? 3600;
    final resolvedEmail = (data['email'] ?? cleanEmail).toString();
    if (fbIdToken.isEmpty || fbRefresh.isEmpty || uid.isEmpty) {
      throw Exception('Phản hồi xác thực Firebase không đầy đủ.');
    }

    final claims = _decodeJwtPayload(fbIdToken);
    if (claims['email_verified'] != true) {
      _pendingVerifyIdToken = fbIdToken;
      throw Exception(
        'Email chưa được xác minh. Hãy mở hộp thư (kể cả Spam) bấm link xác minh rồi đăng nhập lại.',
      );
    }

    _pendingVerifyIdToken = '';
    await setConnectionMode('firebase');
    final expiryMs =
        DateTime.now().millisecondsSinceEpoch + (expiresIn * 1000);
    await _saveFirebaseSession(
      refreshToken: fbRefresh,
      idToken: fbIdToken,
      expiryMs: expiryMs,
      uid: uid,
      email: resolvedEmail,
    );
    await _ensureUserProfileDoc();
  }

  Future<void> _exchangeRefreshToken(String refreshToken) async {
    final uri = Uri.parse(
        'https://securetoken.googleapis.com/v1/token?key=$firebaseApiKey');
    final resp = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/x-www-form-urlencoded'},
          body:
              'grant_type=refresh_token&refresh_token=${Uri.encodeQueryComponent(refreshToken)}',
        )
        .timeout(const Duration(seconds: 12));

    if (resp.statusCode != 200) {
      if (resp.statusCode == 400 || resp.statusCode == 401) {
        throw Exception('Token kết nối không hợp lệ hoặc đã hết hạn.');
      }
      throw Exception('Lỗi xác thực Firebase (${resp.statusCode}).');
    }

    final data = jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final idToken = (data['id_token'] ?? '').toString();
    final nextRefresh = (data['refresh_token'] ?? refreshToken).toString();
    final uid = (data['user_id'] ?? '').toString();
    final expiresIn = int.tryParse((data['expires_in'] ?? '3600').toString()) ?? 3600;
    if (idToken.isEmpty || uid.isEmpty) {
      throw Exception('Phản hồi xác thực Firebase không đầy đủ.');
    }

    final claims = _decodeJwtPayload(idToken);
    final emailVerified = claims['email_verified'] == true;
    final email = (claims['email'] ?? '$uid@user.local').toString();
    if (!emailVerified) {
      throw Exception(
          'Tài khoản chưa xác minh email. Vui lòng kiểm tra hộp thư xác minh hoặc đăng nhập bằng Google.');
    }

    final expiryMs =
        DateTime.now().millisecondsSinceEpoch + (expiresIn * 1000);
    await _saveFirebaseSession(
      refreshToken: nextRefresh,
      idToken: idToken,
      expiryMs: expiryMs,
      uid: uid,
      email: email,
    );
  }

  Future<String> _ensureFreshIdToken() async {
    if (firebaseRefreshToken.isEmpty) {
      throw Exception('UNAUTHORIZED');
    }
    final now = DateTime.now().millisecondsSinceEpoch;
    if (firebaseIdToken.isEmpty ||
        firebaseUid.isEmpty ||
        now >= firebaseExpiryMs - 60000) {
      try {
        await _exchangeRefreshToken(firebaseRefreshToken);
      } catch (_) {
        throw Exception('UNAUTHORIZED');
      }
    }
    return firebaseIdToken;
  }

  Map<String, String> _fbHeaders({bool jsonBody = false}) {
    final h = <String, String>{
      'Authorization': 'Bearer $firebaseIdToken',
    };
    if (jsonBody) h['Content-Type'] = 'application/json';
    return h;
  }

  Future<void> _ensureUserProfileDoc() async {
    final token = await _ensureFreshIdToken();
    final getUrl = Uri.parse('$firestoreRoot/users/$firebaseUid');
    final resp = await http
        .get(getUrl, headers: {'Authorization': 'Bearer $token'})
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 200) return;
    if (resp.statusCode == 401 || resp.statusCode == 403) {
      throw Exception('UNAUTHORIZED');
    }
    if (resp.statusCode == 404) {
      final safeEmail = firebaseEmail.isNotEmpty
          ? firebaseEmail
          : '$firebaseUid@user.local';
      await _commitWrites([
        {
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid',
            'fields': {
              'uid': {'stringValue': firebaseUid},
              'email': {'stringValue': safeEmail},
              'displayName': {'stringValue': ''},
              'photoURL': {'stringValue': ''},
            },
          },
          'updateTransforms': [
            {'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'},
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
          'currentDocument': {'exists': false},
        }
      ]);
    }
  }

  Future<void> _commitWrites(List<Map<String, dynamic>> writes) async {
    await _ensureFreshIdToken();
    final uri = Uri.parse('$firestoreRoot:commit');
    final resp = await http
        .post(
          uri,
          headers: _fbHeaders(jsonBody: true),
          body: jsonEncode({'writes': writes}),
        )
        .timeout(const Duration(seconds: 12));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(
          _extractFirestoreError(resp.bodyBytes) ??
              'Lỗi Firestore (${resp.statusCode})');
    }
  }

  String _sanitizeId(String raw) {
    final cleaned =
        raw.trim().replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    if (cleaned.isEmpty) return 'esp32_s3_phong_ngu';
    return cleaned.length > 64 ? cleaned.substring(0, 64) : cleaned;
  }

  String _makeDocId(String prefix) {
    final ts = DateTime.now().millisecondsSinceEpoch.toRadixString(36);
    final rand = (DateTime.now().microsecond % 1296).toRadixString(36);
    return '${prefix}_${ts}_$rand';
  }

  String _strField(Map<String, dynamic>? fields, String key,
      [String fallback = '']) {
    if (fields == null) return fallback;
    final entry = fields[key];
    if (entry is Map && entry['stringValue'] != null) {
      return entry['stringValue'].toString();
    }
    return fallback;
  }

  bool _boolField(Map<String, dynamic>? fields, String key,
      [bool fallback = true]) {
    if (fields == null) return fallback;
    final entry = fields[key];
    if (entry is Map && entry['booleanValue'] is bool) {
      return entry['booleanValue'] as bool;
    }
    return fallback;
  }

  int _intField(Map<String, dynamic>? fields, String key, [int fallback = 0]) {
    if (fields == null) return fallback;
    final entry = fields[key];
    if (entry is Map) {
      if (entry['integerValue'] != null) {
        return int.tryParse(entry['integerValue'].toString()) ?? fallback;
      }
      if (entry['doubleValue'] is num) {
        return (entry['doubleValue'] as num).toInt();
      }
    }
    return fallback;
  }

  String _docIdFromName(String name) {
    final idx = name.lastIndexOf('/');
    return idx >= 0 ? name.substring(idx + 1) : name;
  }

  Future<String> testAssistantApi() async {
    if (isFirebaseMode) {
      try {
        final (devs, _) = await fetchState();
        return 'OK · Đã kết nối Firestore (${devs.length} thiết bị)';
      } catch (e) {
        return 'Lỗi Firestore: ${e.toString().replaceFirst('Exception: ', '')}';
      }
    }
    if (baseUrl.isEmpty) return 'Chưa nhập địa chỉ VPS.';
    if (assistantApiKey.isEmpty) return 'Chưa nhập X-Api-Key.';
    final resp = await http
        .get(
          _uri('/api/assistant/status'),
          headers: {'X-Api-Key': assistantApiKey},
        )
        .timeout(const Duration(seconds: 8));
    if (resp.statusCode == 200) {
      final data =
          jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
      final devCount = (data['devices'] as List?)?.length ?? 0;
      return 'OK · AI kết nối thành công ($devCount thiết bị)';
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

  Map<String, String> _headers({bool jsonBody = false}) {
    final h = <String, String>{};
    if (jsonBody) h['Content-Type'] = 'application/json';
    if (sessionCookie.isNotEmpty) h['Cookie'] = sessionCookie;
    return h;
  }

  Uri _uri(String path) => Uri.parse('$baseUrl$path');

  Future<bool> login(String password) async {
    if (baseUrl.isEmpty) throw Exception('Chưa nhập địa chỉ VPS.');
    await setConnectionMode('vps');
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
    _pendingVerifyIdToken = '';
    if (isFirebaseMode) {
      try {
        await GoogleSignIn().signOut();
      } catch (_) {}
      await _clearFirebaseSession();
      return;
    }
    if (baseUrl.isNotEmpty && sessionCookie.isNotEmpty) {
      try {
        await http
            .post(_uri('/api/logout'), headers: _headers())
            .timeout(const Duration(seconds: 5));
      } catch (_) {}
    }
    await saveCookie('');
  }

  Future<(List<HomeDevice>, bool)> fetchState() async {
    if (isFirebaseMode && !isFirebaseLinked) {
      return (await loadLocalDevices(), false);
    }
    if (isFirebaseMode) {
      await _ensureUserProfileDoc();
      final token = await _ensureFreshIdToken();
      final uri = Uri.parse(
          '$firestoreRoot/users/$firebaseUid/devices?pageSize=100');
      final resp = await http
          .get(uri, headers: {'Authorization': 'Bearer $token'})
          .timeout(const Duration(seconds: 12));
      if (resp.statusCode == 401 || resp.statusCode == 403) {
        throw Exception('UNAUTHORIZED');
      }
      if (resp.statusCode != 200) {
        throw Exception('Lỗi Firestore (${resp.statusCode})');
      }
      final data =
          jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
      final docs = (data['documents'] as List?) ?? [];
      final list = docs.whereType<Map>().map((doc) {
        final docMap = Map<String, dynamic>.from(doc);
        final fields = docMap['fields'] is Map
            ? Map<String, dynamic>.from(docMap['fields'] as Map)
            : <String, dynamic>{};
        return HomeDevice(
          id: _docIdFromName((docMap['name'] ?? '').toString()),
          name: _strField(fields, 'name', 'Thiết bị'),
          room: _strField(fields, 'room', 'Phòng khách'),
          kind: _strField(fields, 'kind', 'switch'),
          isOn: _strField(fields, 'state', 'off') == 'on',
          source: _strField(fields, 'source', 'firebase'),
          online: _boolField(fields, 'online', true),
        );
      }).toList()
        ..sort((a, b) => a.name.compareTo(b.name));
      return (list, true);
    }

    if (baseUrl.isEmpty) throw Exception('Chưa cấu hình VPS.');
    final resp = await http
        .get(_uri('/api/state'), headers: _headers())
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode != 200) {
      throw Exception('Lỗi máy chủ (${resp.statusCode})');
    }

    final data =
        jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final devs = ((data['devices'] as List?) ?? [])
        .map((e) => HomeDevice.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    final tuyaMap = data['tuya'];
    final tuyaOk = tuyaMap is Map && tuyaMap['connected'] == true;
    return (devs, tuyaOk);
  }

  Future<List<RemoteRoom>> fetchRoomsFirebase() async {
    if (!isFirebaseLinked) return [];
    final token = await _ensureFreshIdToken();
    final uri =
        Uri.parse('$firestoreRoot/users/$firebaseUid/rooms?pageSize=30');
    final resp = await http
        .get(uri, headers: {'Authorization': 'Bearer $token'})
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401 || resp.statusCode == 403) {
      throw Exception('UNAUTHORIZED');
    }
    if (resp.statusCode != 200) return [];

    final data =
        jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final docs = (data['documents'] as List?) ?? [];
    final list = docs.whereType<Map>().map((doc) {
      final docMap = Map<String, dynamic>.from(doc);
      final fields = docMap['fields'] is Map
          ? Map<String, dynamic>.from(docMap['fields'] as Map)
          : <String, dynamic>{};
      final docId = _docIdFromName((docMap['name'] ?? '').toString());
      final name = _strField(fields, 'name', docId);
      return RemoteRoom(
        docId: docId,
        name: name,
        shortLabel: _strField(fields, 'short', name),
        iconKey: _strField(fields, 'iconKey', 'sofa'),
        accentHex: _strField(fields, 'accent', '#f59e0b'),
        imageKey: _strField(fields, 'imageKey', 'all'),
        order: _intField(fields, 'order', 0),
      );
    }).toList()
      ..sort((a, b) => a.order.compareTo(b.order));
    return list;
  }

  Future<void> saveRoomFirebase({
    String? docId,
    required String name,
    required String shortLabel,
    required String iconKey,
    required String accentHex,
    required String imageKey,
    required int order,
    List<String> renamedDeviceIds = const [],
  }) async {
    final targetId = (docId != null && docId.isNotEmpty)
        ? docId
        : _makeDocId('room');
    final isCreate = docId == null || docId.isEmpty;
    final writes = <Map<String, dynamic>>[];

    if (isCreate) {
      writes.add({
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/rooms/$targetId',
          'fields': {
            'ownerId': {'stringValue': firebaseUid},
            'name': {'stringValue': name},
            'short': {'stringValue': shortLabel},
            'iconKey': {'stringValue': iconKey},
            'accent': {'stringValue': accentHex},
            'imageKey': {'stringValue': imageKey},
            'order': {'integerValue': order.toString()},
          },
        },
        'updateTransforms': [
          {'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'},
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
        'currentDocument': {'exists': false},
      });
    } else {
      writes.add({
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/rooms/$targetId',
          'fields': {
            'name': {'stringValue': name},
            'short': {'stringValue': shortLabel},
            'iconKey': {'stringValue': iconKey},
            'accent': {'stringValue': accentHex},
            'imageKey': {'stringValue': imageKey},
          },
        },
        'updateMask': {
          'fieldPaths': ['name', 'short', 'iconKey', 'accent', 'imageKey'],
        },
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
        'currentDocument': {'exists': true},
      });
    }

    for (final devId in renamedDeviceIds) {
      writes.add({
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/devices/$devId',
          'fields': {
            'room': {'stringValue': name},
          },
        },
        'updateMask': {'fieldPaths': ['room']},
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
        'currentDocument': {'exists': true},
      });
    }

    await _commitWrites(writes);
  }

  Future<void> deleteRoomFirebase({
    required String docId,
    required String fallbackRoom,
    required List<String> affectedDeviceIds,
  }) async {
    final writes = <Map<String, dynamic>>[
      {'delete': '$firestoreDatabasePath/users/$firebaseUid/rooms/$docId'},
    ];
    for (final devId in affectedDeviceIds) {
      writes.add({
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/devices/$devId',
          'fields': {
            'room': {'stringValue': fallbackRoom},
          },
        },
        'updateMask': {'fieldPaths': ['room']},
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
        'currentDocument': {'exists': true},
      });
    }
    await _commitWrites(writes);
  }

  Future<void> seedSampleHomeFirebase() async {
    await provisionDefaultEsp32HomeFirebase(
      createRooms: true,
      createDevices: true,
      seedHardware: false,
    );
  }

  Future<void> provisionDefaultEsp32HomeFirebase({
    String nodeId = 'esp32_c3_super_mini',
    String board = 'ESP32-C3 Super Mini',
    String ip = '',
    String ssid = '',
    bool createRooms = true,
    bool createDevices = true,
    bool seedHardware = true,
  }) async {
    await _ensureUserProfileDoc();
    final writes = <Map<String, dynamic>>[];

    if (createRooms) {
      final sampleRooms = [
        ('room_khach', 'Phòng khách', 'Khách', 'sofa', '#f59e0b', 'living', 0),
        ('room_bep', 'Nhà bếp', 'Bếp', 'chef', '#fb923c', 'kitchen', 1),
        ('room_tam', 'Phòng tắm', 'Tắm', 'bath', '#38bdf8', 'bathroom', 2),
        ('room_ngu', 'Phòng ngủ', 'Ngủ', 'bed', '#a78bfa', 'bedroom', 3),
        ('room_vuon', 'Sân vườn', 'Vườn', 'garden', '#34d399', 'garden', 4),
      ];
      for (final r in sampleRooms) {
        writes.add({
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid/rooms/${r.$1}',
            'fields': {
              'ownerId': {'stringValue': firebaseUid},
              'name': {'stringValue': r.$2},
              'short': {'stringValue': r.$3},
              'iconKey': {'stringValue': r.$4},
              'accent': {'stringValue': r.$5},
              'imageKey': {'stringValue': r.$6},
              'order': {'integerValue': r.$7.toString()},
            },
          },
          'updateTransforms': [
            {'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'},
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
        });
      }
    }

    if (createDevices) {
      final sampleDevices = [
        ('quat_phong_ngu', 'QUẠT', 'Phòng ngủ', 'fan', 'off'),
        ('den_phong_ngu', 'ĐÈN', 'Phòng ngủ', 'light', 'off'),
        ('den_ngu', 'ĐÈN NGỦ', 'Phòng ngủ', 'light', 'off'),
      ];
      for (final d in sampleDevices) {
        writes.add({
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid/devices/${d.$1}',
            'fields': {
              'ownerId': {'stringValue': firebaseUid},
              'name': {'stringValue': d.$2},
              'room': {'stringValue': d.$3},
              'kind': {'stringValue': d.$4},
              'state': {'stringValue': d.$5},
              'source': {'stringValue': 'esp32'},
              'online': {'booleanValue': true},
            },
          },
          'updateTransforms': [
            {'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'},
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
        });
      }
    }

    if (seedHardware) {
      final safeNodeId = _sanitizeId(nodeId.isEmpty ? 'esp32_c3_super_mini' : nodeId);
      final safeBoard = (board.trim().isEmpty ? 'ESP32-C3 Super Mini' : board.trim());
      final clippedBoard = safeBoard.length > 64 ? safeBoard.substring(0, 64) : safeBoard;
      final safeIp = ip.trim().length > 45 ? ip.trim().substring(0, 45) : ip.trim();
      final safeSsid = ssid.trim().length > 64 ? ssid.trim().substring(0, 64) : ssid.trim();
      writes.add({
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/hardware/$safeNodeId',
          'fields': {
            'ownerId': {'stringValue': firebaseUid},
            'board': {'stringValue': clippedBoard},
            'connected': {'booleanValue': true},
            'ip': {'stringValue': safeIp},
            'ssid': {'stringValue': safeSsid},
            'r1Pin': {'integerValue': '4'},
            'r2Pin': {'integerValue': '5'},
            'r3Pin': {'integerValue': '6'},
            'r4Pin': {'integerValue': '-1'},
            'r1Id': {'stringValue': 'quat_phong_ngu'},
            'r2Id': {'stringValue': 'den_phong_ngu'},
            'r3Id': {'stringValue': 'den_ngu'},
            'r4Id': {'stringValue': 'den_san_vuon'},
            'r1Low': {'booleanValue': true},
            'r2Low': {'booleanValue': true},
            'r3Low': {'booleanValue': true},
            'r4Low': {'booleanValue': true},
            't1Pin': {'integerValue': '20'},
            't2Pin': {'integerValue': '21'},
            't3Pin': {'integerValue': '7'},
            't1Rel': {'integerValue': '0'},
            't2Rel': {'integerValue': '1'},
            't3Rel': {'integerValue': '2'},
            't1Hi': {'booleanValue': true},
            't2Hi': {'booleanValue': true},
            't3Hi': {'booleanValue': true},
            'irRx': {'integerValue': '0'},
            'irTx': {'integerValue': '1'},
            'rfRx': {'integerValue': '3'},
            'rfTx': {'integerValue': '10'},
            'applyRev': {'integerValue': '0'},
          },
        },
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
      });
    }

    if (writes.isNotEmpty) {
      await _commitWrites(writes);
    }
  }

  Future<void> saveSystemSettingsFirebase({
    required String nodeIdDraft,
    required String aiUrlDraft,
    required String vpsUrlDraft,
  }) async {
    final cleanNode = _sanitizeId(nodeIdDraft);
    final cleanAi = aiUrlDraft.trim().replaceAll(RegExp(r'/+$'), '');
    final cleanVps = vpsUrlDraft.trim().replaceAll(RegExp(r'/+$'), '');
    await saveAiConfig(cleanAi, assistantApiKey, nextNodeId: cleanNode);
    await saveBaseUrl(cleanVps);
    await _commitWrites([
      {
        'update': {
          'name': '$firestoreDatabasePath/users/$firebaseUid/settings/system',
          'fields': {
            'ownerId': {'stringValue': firebaseUid},
            'aiServerUrl': {'stringValue': cleanAi},
            'vpsUrl': {'stringValue': cleanVps},
            'nodeId': {'stringValue': cleanNode},
            'connectionMode': {'stringValue': connectionMode},
          },
        },
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
      }
    ]);
  }

  int _safeC3Pin(int v, int fallback) {
    if (v == -1 || HardwareNodeConfig.safeC3Gpios.contains(v)) return v;
    return fallback;
  }

  String _sanitizeDeviceKey(String raw, String fallback) {
    final cleaned = raw
        .trim()
        .replaceAll(RegExp(r'\s+'), '_')
        .replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
    if (cleaned.isEmpty) return fallback;
    return cleaned.length > 40 ? cleaned.substring(0, 40) : cleaned;
  }

  Future<List<HardwareNodeConfig>> fetchHardwareNodesFirebase() async {
    if (!isFirebaseMode || firebaseUid.isEmpty) return [];
    final token = await _ensureFreshIdToken();
    final uri =
        Uri.parse('$firestoreRoot/users/$firebaseUid/hardware?pageSize=10');
    final resp = await http
        .get(uri, headers: {'Authorization': 'Bearer $token'})
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401 || resp.statusCode == 403) {
      throw Exception('UNAUTHORIZED');
    }
    if (resp.statusCode != 200) return [];

    final data =
        jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
    final docs = (data['documents'] as List?) ?? [];
    return docs.whereType<Map>().map((doc) {
      final docMap = Map<String, dynamic>.from(doc);
      final fields = docMap['fields'] is Map
          ? Map<String, dynamic>.from(docMap['fields'] as Map)
          : <String, dynamic>{};
      final nodeId = _docIdFromName((docMap['name'] ?? '').toString());
      return HardwareNodeConfig(
        nodeId: nodeId,
        board: _strField(fields, 'board', 'ESP32-C3 Super Mini'),
        connected: _boolField(fields, 'connected', false),
        ip: _strField(fields, 'ip', ''),
        ssid: _strField(fields, 'ssid', ''),
        r1Pin: _safeC3Pin(_intField(fields, 'r1Pin', 4), 4),
        r2Pin: _safeC3Pin(_intField(fields, 'r2Pin', 5), 5),
        r3Pin: _safeC3Pin(_intField(fields, 'r3Pin', 6), 6),
        r4Pin: _safeC3Pin(_intField(fields, 'r4Pin', -1), -1),
        r1Id: _sanitizeDeviceKey(
            _strField(fields, 'r1Id', 'quat_phong_ngu'), 'quat_phong_ngu'),
        r2Id: _sanitizeDeviceKey(
            _strField(fields, 'r2Id', 'den_phong_ngu'), 'den_phong_ngu'),
        r3Id: _sanitizeDeviceKey(_strField(fields, 'r3Id', 'den_ngu'), 'den_ngu'),
        r4Id: _sanitizeDeviceKey(
            _strField(fields, 'r4Id', 'den_san_vuon'), 'den_san_vuon'),
        r1Low: _boolField(fields, 'r1Low', true),
        r2Low: _boolField(fields, 'r2Low', true),
        r3Low: _boolField(fields, 'r3Low', true),
        r4Low: _boolField(fields, 'r4Low', true),
        t1Pin: _safeC3Pin(_intField(fields, 't1Pin', 20), 20),
        t2Pin: _safeC3Pin(_intField(fields, 't2Pin', 21), 21),
        t3Pin: _safeC3Pin(_intField(fields, 't3Pin', 7), 7),
        t1Rel: _intField(fields, 't1Rel', 0).clamp(0, 3),
        t2Rel: _intField(fields, 't2Rel', 1).clamp(0, 3),
        t3Rel: _intField(fields, 't3Rel', 2).clamp(0, 3),
        t1Hi: _boolField(fields, 't1Hi', true),
        t2Hi: _boolField(fields, 't2Hi', true),
        t3Hi: _boolField(fields, 't3Hi', true),
        irRx: _safeC3Pin(_intField(fields, 'irRx', 0), 0),
        irTx: _safeC3Pin(_intField(fields, 'irTx', 1), 1),
        rfRx: _safeC3Pin(_intField(fields, 'rfRx', 3), 3),
        rfTx: _safeC3Pin(_intField(fields, 'rfTx', 10), 10),
        applyRev: _intField(fields, 'applyRev', 0).clamp(0, 10000000),
      );
    }).toList();
  }

  Future<int> saveHardwareNodePinsFirebase(HardwareNodeConfig node) async {
    final nextRev = (node.applyRev + 1).clamp(1, 10000000);
    await _commitWrites([
      {
        'update': {
          'name':
              '$firestoreDatabasePath/users/$firebaseUid/hardware/${node.nodeId}',
          'fields': {
            'r1Pin': {'integerValue': node.r1Pin.toString()},
            'r2Pin': {'integerValue': node.r2Pin.toString()},
            'r3Pin': {'integerValue': node.r3Pin.toString()},
            'r4Pin': {'integerValue': node.r4Pin.toString()},
            'r1Id': {
              'stringValue': _sanitizeDeviceKey(node.r1Id, 'quat_phong_ngu')
            },
            'r2Id': {
              'stringValue': _sanitizeDeviceKey(node.r2Id, 'den_phong_ngu')
            },
            'r3Id': {'stringValue': _sanitizeDeviceKey(node.r3Id, 'den_ngu')},
            'r4Id': {
              'stringValue': _sanitizeDeviceKey(node.r4Id, 'den_san_vuon')
            },
            'r1Low': {'booleanValue': node.r1Low},
            'r2Low': {'booleanValue': node.r2Low},
            'r3Low': {'booleanValue': node.r3Low},
            'r4Low': {'booleanValue': node.r4Low},
            't1Pin': {'integerValue': node.t1Pin.toString()},
            't2Pin': {'integerValue': node.t2Pin.toString()},
            't3Pin': {'integerValue': node.t3Pin.toString()},
            't1Rel': {'integerValue': node.t1Rel.toString()},
            't2Rel': {'integerValue': node.t2Rel.toString()},
            't3Rel': {'integerValue': node.t3Rel.toString()},
            't1Hi': {'booleanValue': node.t1Hi},
            't2Hi': {'booleanValue': node.t2Hi},
            't3Hi': {'booleanValue': node.t3Hi},
            'irRx': {'integerValue': node.irRx.toString()},
            'irTx': {'integerValue': node.irTx.toString()},
            'rfRx': {'integerValue': node.rfRx.toString()},
            'rfTx': {'integerValue': node.rfTx.toString()},
            'applyRev': {'integerValue': nextRev.toString()},
          },
        },
        'updateMask': {
          'fieldPaths': [
            'r1Pin',
            'r2Pin',
            'r3Pin',
            'r4Pin',
            'r1Id',
            'r2Id',
            'r3Id',
            'r4Id',
            'r1Low',
            'r2Low',
            'r3Low',
            'r4Low',
            't1Pin',
            't2Pin',
            't3Pin',
            't1Rel',
            't2Rel',
            't3Rel',
            't1Hi',
            't2Hi',
            't3Hi',
            'irRx',
            'irTx',
            'rfRx',
            'rfTx',
            'applyRev',
          ],
        },
        'updateTransforms': [
          {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
        ],
        'currentDocument': {'exists': true},
      }
    ]);
    return nextRev;
  }

  Future<void> setDevice(String id, bool on) async {
    if (isFirebaseMode && !isFirebaseLinked) {
      final devs = await loadLocalDevices();
      final next = devs
          .map((d) => d.id == id
              ? HomeDevice(
                  id: d.id,
                  name: d.name,
                  room: d.room,
                  kind: d.kind,
                  isOn: on,
                  source: d.source,
                  online: d.online,
                )
              : d)
          .toList();
      await saveLocalDevices(next);
      return;
    }
    if (isFirebaseMode) {
      await _commitWrites([
        {
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid/devices/$id',
            'fields': {
              'state': {'stringValue': on ? 'on' : 'off'},
            },
          },
          'updateMask': {'fieldPaths': ['state']},
          'updateTransforms': [
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
          'currentDocument': {'exists': true},
        }
      ]);
      return;
    }

    final resp = await http
        .post(
          _uri('/api/devices/set'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'id': id, 'on': on}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(
          _extractError(resp.bodyBytes) ?? 'Không thể điều khiển thiết bị.');
    }
  }

  Future<void> addDevice(String name, String room, String kind) async {
    if (isFirebaseMode && !isFirebaseLinked) {
      final devs = await loadLocalDevices();
      devs.add(HomeDevice(
        id: _makeDocId('dev'),
        name: name,
        room: room,
        kind: kind,
        isOn: false,
        source: 'esp32',
        online: true,
      ));
      await saveLocalDevices(devs);
      return;
    }
    if (isFirebaseMode) {
      final newId = _makeDocId('dev');
      await _commitWrites([
        {
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid/devices/$newId',
            'fields': {
              'ownerId': {'stringValue': firebaseUid},
              'name': {'stringValue': name},
              'room': {'stringValue': room},
              'kind': {'stringValue': kind},
              'state': {'stringValue': 'off'},
              'source': {'stringValue': 'firebase'},
              'online': {'booleanValue': true},
            },
          },
          'updateTransforms': [
            {'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'},
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
          'currentDocument': {'exists': false},
        }
      ]);
      return;
    }

    final resp = await http
        .post(
          _uri('/api/devices/add'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'name': name, 'room': room, 'kind': kind}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(
          _extractError(resp.bodyBytes) ?? 'Không thể thêm thiết bị.');
    }
  }

  Future<void> renameDevice(
      String id, String name, String room, String kind) async {
    if (isFirebaseMode && !isFirebaseLinked) {
      final devs = await loadLocalDevices();
      final next = devs
          .map((d) => d.id == id
              ? HomeDevice(
                  id: d.id,
                  name: name,
                  room: room,
                  kind: kind,
                  isOn: d.isOn,
                  source: d.source,
                  online: d.online,
                )
              : d)
          .toList();
      await saveLocalDevices(next);
      return;
    }
    if (isFirebaseMode) {
      await _commitWrites([
        {
          'update': {
            'name': '$firestoreDatabasePath/users/$firebaseUid/devices/$id',
            'fields': {
              'name': {'stringValue': name},
              'room': {'stringValue': room},
              'kind': {'stringValue': kind},
            },
          },
          'updateMask': {
            'fieldPaths': ['name', 'room', 'kind'],
          },
          'updateTransforms': [
            {'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'},
          ],
          'currentDocument': {'exists': true},
        }
      ]);
      return;
    }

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
      throw Exception(
          _extractError(resp.bodyBytes) ?? 'Không thể cập nhật thiết bị.');
    }
  }

  Future<void> deleteDevice(String id) async {
    if (isFirebaseMode && !isFirebaseLinked) {
      final devs = await loadLocalDevices();
      devs.removeWhere((d) => d.id == id);
      await saveLocalDevices(devs);
      return;
    }
    if (isFirebaseMode) {
      final token = await _ensureFreshIdToken();
      final uri =
          Uri.parse('$firestoreRoot/users/$firebaseUid/devices/$id');
      final resp = await http
          .delete(uri, headers: {'Authorization': 'Bearer $token'})
          .timeout(const Duration(seconds: 10));
      if (resp.statusCode == 401 || resp.statusCode == 403) {
        throw Exception('UNAUTHORIZED');
      }
      if (resp.statusCode >= 400) {
        throw Exception(_extractFirestoreError(resp.bodyBytes) ??
            'Không thể xóa thiết bị.');
      }
      return;
    }

    final resp = await http
        .post(
          _uri('/api/devices/delete'),
          headers: _headers(jsonBody: true),
          body: jsonEncode({'id': id}),
        )
        .timeout(const Duration(seconds: 10));
    if (resp.statusCode == 401) throw Exception('UNAUTHORIZED');
    if (resp.statusCode >= 400) {
      throw Exception(
          _extractError(resp.bodyBytes) ?? 'Không thể xóa thiết bị.');
    }
  }

  String? _extractError(List<int> bodyBytes) {
    try {
      final m = jsonDecode(utf8.decode(bodyBytes));
      if (m is Map && m['error'] != null) return m['error'].toString();
    } catch (_) {}
    return null;
  }

  String? _extractFirestoreError(List<int> bodyBytes) {
    try {
      final m = jsonDecode(utf8.decode(bodyBytes));
      if (m is Map && m['error'] is Map && m['error']['message'] != null) {
        return m['error']['message'].toString();
      }
    } catch (_) {}
    return null;
  }
}
