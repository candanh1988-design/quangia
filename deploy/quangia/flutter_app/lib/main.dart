import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api_service.dart';
import 'ble_pairing_sheet.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const QuanGiaApp());
}

const _appTitle = 'MTMN SMART';

class _RoomMeta {
  final String docId;
  final String id;
  final String shortLabel;
  final String iconKey;
  final int accentValue;
  final String imageKey;

  const _RoomMeta({
    this.docId = '',
    required this.id,
    required this.shortLabel,
    required this.iconKey,
    required this.accentValue,
    required this.imageKey,
  });

  IconData get icon => _roomIconFor(iconKey);
  Color get accent => Color(accentValue);
  String get imageAsset => _roomImageFor(imageKey);
  String get accentHex =>
      '#${(accentValue & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

  Map<String, dynamic> toJson() => {
        'docId': docId,
        'id': id,
        'shortLabel': shortLabel,
        'iconKey': iconKey,
        'accentValue': accentValue,
        'imageKey': imageKey,
      };

  factory _RoomMeta.fromJson(Map<String, dynamic> j) => _RoomMeta(
        docId: (j['docId'] ?? '').toString(),
        id: (j['id'] ?? '').toString(),
        shortLabel: (j['shortLabel'] ?? j['id'] ?? '').toString(),
        iconKey: (j['iconKey'] ?? 'sofa').toString(),
        accentValue: j['accentValue'] is int ? j['accentValue'] as int : 0xFF38BDF8,
        imageKey: (j['imageKey'] ?? 'all').toString(),
      );

  factory _RoomMeta.fromRemote(RemoteRoom r) {
    final hex = r.accentHex.replaceFirst('#', '');
    final parsed = int.tryParse(hex, radix: 16);
    return _RoomMeta(
      docId: r.docId,
      id: r.name,
      shortLabel: r.shortLabel,
      iconKey: r.iconKey,
      accentValue: parsed != null ? (0xFF000000 | parsed) : 0xFFF59E0B,
      imageKey: r.imageKey,
    );
  }
}

IconData _roomIconFor(String key) {
  switch (key) {
    case 'home':
      return Icons.home_outlined;
    case 'sofa':
      return Icons.chair_outlined;
    case 'chef':
      return Icons.kitchen_outlined;
    case 'bath':
      return Icons.bathtub_outlined;
    case 'bed':
      return Icons.bed_outlined;
    case 'garden':
      return Icons.park_outlined;
    case 'work':
      return Icons.work_outline;
    case 'car':
      return Icons.directions_car_outlined;
    case 'tv':
      return Icons.tv_outlined;
    case 'layers':
      return Icons.layers_outlined;
    default:
      return Icons.wb_sunny_outlined;
  }
}

String _roomImageFor(String key) {
  switch (key) {
    case 'living':
      return 'assets/rooms/living.jpg';
    case 'kitchen':
      return 'assets/rooms/kitchen.jpg';
    case 'bathroom':
      return 'assets/rooms/bathroom.jpg';
    case 'bedroom':
      return 'assets/rooms/bedroom.jpg';
    case 'garden':
      return 'assets/rooms/garden.jpg';
    default:
      return 'assets/rooms/all.jpg';
  }
}

const _roomIconChoices = <(String, String)>[
  ('sofa', 'Sofa'),
  ('chef', 'Bếp'),
  ('bath', 'Tắm'),
  ('bed', 'Ngủ'),
  ('garden', 'Vườn'),
  ('work', 'Làm việc'),
  ('car', 'Gara'),
  ('tv', 'Giải trí'),
  ('sun', 'Ban công'),
  ('layers', 'Tầng'),
];

const _roomImageChoices = <(String, String)>[
  ('living', 'Phòng khách'),
  ('kitchen', 'Nhà bếp'),
  ('bathroom', 'Phòng tắm'),
  ('bedroom', 'Phòng ngủ'),
  ('garden', 'Sân vườn'),
  ('all', 'Tổng quan'),
];

const _roomAccentChoices = <int>[
  0xFFF59E0B,
  0xFFFB923C,
  0xFF38BDF8,
  0xFFA78BFA,
  0xFF34D399,
  0xFFFB7185,
];

const _allRoomMeta = _RoomMeta(
  id: 'Tất cả',
  shortLabel: 'Tất cả',
  iconKey: 'home',
  accentValue: 0xFFF59E0B,
  imageKey: 'all',
);

const _defaultEditableRooms = <_RoomMeta>[
  _RoomMeta(id: 'Phòng khách', shortLabel: 'Khách', iconKey: 'sofa', accentValue: 0xFFF59E0B, imageKey: 'living'),
  _RoomMeta(id: 'Nhà bếp', shortLabel: 'Bếp', iconKey: 'chef', accentValue: 0xFFFB923C, imageKey: 'kitchen'),
  _RoomMeta(id: 'Phòng tắm', shortLabel: 'Tắm', iconKey: 'bath', accentValue: 0xFF38BDF8, imageKey: 'bathroom'),
  _RoomMeta(id: 'Phòng ngủ', shortLabel: 'Ngủ', iconKey: 'bed', accentValue: 0xFFA78BFA, imageKey: 'bedroom'),
  _RoomMeta(id: 'Sân vườn', shortLabel: 'Vườn', iconKey: 'garden', accentValue: 0xFF34D399, imageKey: 'garden'),
];

class _KindMeta {
  final String id;
  final String label;
  final IconData icon;
  final Color accent;

  const _KindMeta(this.id, this.label, this.icon, this.accent);
}

const _kinds = <_KindMeta>[
  _KindMeta('light', 'Đèn chiếu sáng', Icons.lightbulb_outline, Color(0xFFF59E0B)),
  _KindMeta('lamp_garden', 'Đèn sân vườn', Icons.yard_outlined, Color(0xFFFBBF24)),
  _KindMeta('fan', 'Quạt', Icons.air, Color(0xFF38BDF8)),
  _KindMeta('washer', 'Máy giặt', Icons.local_laundry_service_outlined, Color(0xFF60A5FA)),
  _KindMeta('tv', 'Tivi', Icons.tv_outlined, Color(0xFFA78BFA)),
  _KindMeta('ac', 'Điều hòa', Icons.ac_unit, Color(0xFF22D3EE)),
  _KindMeta('heater', 'Bình nóng lạnh', Icons.water_drop_outlined, Color(0xFFFB7185)),
  _KindMeta('sprinkler', 'Vòi tưới cây', Icons.grass_outlined, Color(0xFF34D399)),
  _KindMeta('rice_cooker', 'Nồi cơm điện', Icons.rice_bowl_outlined, Color(0xFFFB923C)),
  _KindMeta('switch', 'Ổ cắm / Công tắc', Icons.power_settings_new, Color(0xFF34D399)),
];

class QuanGiaApp extends StatelessWidget {
  const QuanGiaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: _appTitle,
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark(useMaterial3: true).copyWith(
        scaffoldBackgroundColor: const Color(0xFF070A0F),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFFF59E0B),
          surface: Color(0xFF10161E),
        ),
      ),
      home: const HomeShell(),
    );
  }
}

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  final ApiService _api = ApiService();
  bool _booting = true;
  bool _loggedIn = false;
  bool _devicesLoaded = false;
  bool _onboardingBypassed = false;
  bool _loading = false;
  bool _seedingSample = false;
  bool _tuyaConnected = false;
  String? _error;
  String _lastUpdated = _formatClock(DateTime.now());

  String _selectedRoom = 'Tất cả';
  List<_RoomMeta> _customRooms = List<_RoomMeta>.from(_defaultEditableRooms);
  List<HomeDevice> _devices = [];
  List<HardwareNodeConfig> _hardwareNodes = [];

  final _emailCtrl = TextEditingController();
  final _emailPassCtrl = TextEditingController();
  bool _isSignUpMode = false;
  bool _hideEmailPw = true;
  String _loginHintMsg = '';

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _emailCtrl.dispose();
    _emailPassCtrl.dispose();
    super.dispose();
  }

  static String _formatClock(DateTime dt) {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(dt.hour)}:${two(dt.minute)}:${two(dt.second)}';
  }

  Future<void> _init() async {
    await _api.loadConfig();
    final savedRooms = await _api.loadRoomsJson();
    if (savedRooms != null && savedRooms.isNotEmpty) {
      try {
        final parsed = jsonDecode(savedRooms);
        if (parsed is List && parsed.isNotEmpty) {
          _customRooms = parsed
              .whereType<Map>()
              .map((e) => _RoomMeta.fromJson(Map<String, dynamic>.from(e)))
              .where((r) => r.id.isNotEmpty)
              .toList();
        }
      } catch (_) {}
    } else if (_api.isFirebaseLinked) {
      _customRooms = [];
    } else {
      _customRooms = List<_RoomMeta>.from(_defaultEditableRooms);
    }

    if (_api.hasSavedSession) {
      await _refresh(silent: true);
    } else {
      final localDevs = await _api.loadLocalDevices();
      _devices = localDevs;
      _loggedIn = true;
      _devicesLoaded = true;
      _onboardingBypassed = localDevs.isNotEmpty;
    }
    if (mounted) setState(() => _booting = false);
  }

  Future<void> _saveCustomRooms() async {
    try {
      await _api.saveRoomsJson(
        jsonEncode(_customRooms.map((r) => r.toJson()).toList()),
      );
    } catch (_) {}
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final (devs, tuya) = await _api.fetchState();
      List<_RoomMeta>? nextRooms;
      List<HardwareNodeConfig>? nextHardware;
      if (_api.isFirebaseLinked) {
        final remoteRooms = await _api.fetchRoomsFirebase();
        nextRooms = remoteRooms.map(_RoomMeta.fromRemote).toList();
        try {
          nextHardware = await _api.fetchHardwareNodesFirebase();
        } catch (_) {}
      }
      if (!mounted) return;
      setState(() {
        _devices = devs;
        if (nextRooms != null) {
          _customRooms = nextRooms;
        }
        if (nextHardware != null) {
          _hardwareNodes = nextHardware;
        }
        _tuyaConnected = tuya;
        _loggedIn = true;
        _devicesLoaded = true;
        _error = null;
        _lastUpdated = _formatClock(DateTime.now());
      });
    } catch (e) {
      if (!mounted) return;
      if (e.toString().contains('UNAUTHORIZED')) {
        await _api.logout();
        if (!mounted) return;
        final localDevs = await _api.loadLocalDevices();
        if (!mounted) return;
        setState(() {
          _devices = localDevs;
          _loggedIn = true;
          _devicesLoaded = true;
          _onboardingBypassed = localDevs.isNotEmpty;
          _error = null;
        });
      } else {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _seedSampleHome() async {
    if (_seedingSample) return;
    setState(() => _seedingSample = true);
    try {
      await _api.seedSampleHomeFirebase();
      await _refresh(silent: true);
      _showSnack('Đã khởi tạo phòng và thiết bị mẫu.');
    } catch (e) {
      _showSnack(e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _seedingSample = false);
    }
  }

  Future<void> _enterLocalMode() async {
    final localDevs = await _api.loadLocalDevices();
    if (!mounted) return;
    setState(() {
      _devices = localDevs;
      _loggedIn = true;
      _devicesLoaded = true;
      _onboardingBypassed = localDevs.isNotEmpty;
      _error = null;
      _loginHintMsg = '';
    });
  }

  Future<void> _doEmailAuth() async {
    setState(() {
      _loading = true;
      _error = null;
      _loginHintMsg = '';
    });
    try {
      if (_isSignUpMode) {
        await _api.registerWithEmail(_emailCtrl.text, _emailPassCtrl.text);
        if (!mounted) return;
        setState(() {
          _isSignUpMode = false;
          _loginHintMsg =
              'Đã tạo tài khoản và gửi email xác minh! Mở hộp thư (kể cả Spam) bấm link xác minh rồi bấm Đăng nhập.';
        });
      } else {
        await _api.loginWithEmail(_emailCtrl.text, _emailPassCtrl.text);
        await _refresh();
        if (_devices.isEmpty) {
          await _api.provisionDefaultEsp32HomeFirebase(
            createRooms: _customRooms.isEmpty,
            createDevices: true,
            seedHardware: false,
          );
          await _refresh(silent: true);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _doPasswordReset() async {
    setState(() {
      _loading = true;
      _error = null;
      _loginHintMsg = '';
    });
    try {
      await _api.sendPasswordResetEmail(_emailCtrl.text);
      if (mounted) {
        setState(() {
          _loginHintMsg = 'Đã gửi email đặt lại mật khẩu. Vui lòng kiểm tra hộp thư.';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _doResendVerify() async {
    setState(() {
      _loading = true;
      _error = null;
      _loginHintMsg = '';
    });
    try {
      await _api.resendPendingEmailVerification();
      if (mounted) {
        setState(() {
          _loginHintMsg = 'Đã gửi lại email xác minh. Hãy kiểm tra hộp thư (kể cả Spam).';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _doGoogleLogin() async {
    setState(() {
      _loading = true;
      _error = null;
      _loginHintMsg = '';
    });
    try {
      await _api.loginWithGoogle();
      await _refresh();
      if (_devices.isEmpty) {
        await _api.provisionDefaultEsp32HomeFirebase(
          createRooms: _customRooms.isEmpty,
          createDevices: true,
          seedHardware: false,
        );
        await _refresh(silent: true);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  _KindMeta _kindMeta(String kind) {
    for (final k in _kinds) {
      if (k.id == kind) return k;
    }
    return _kinds.last;
  }

  List<_RoomMeta> get _rooms {
    final list = <_RoomMeta>[_allRoomMeta, ..._customRooms];
    final known = list.map((r) => r.id).toSet();
    for (final d in _devices) {
      if (d.room.isNotEmpty && !known.contains(d.room)) {
        known.add(d.room);
        list.add(_RoomMeta(
          id: d.room,
          shortLabel: d.room,
          iconKey: 'sun',
          accentValue: 0xFF38BDF8,
          imageKey: 'all',
        ));
      }
    }
    return list;
  }

  _RoomMeta get _activeRoom {
    for (final r in _rooms) {
      if (r.id == _selectedRoom) return r;
    }
    return _allRoomMeta;
  }

  List<HomeDevice> get _visibleDevices => _selectedRoom == 'Tất cả'
      ? _devices
      : _devices.where((d) => d.room == _selectedRoom).toList();

  Future<void> _toggleDevice(HomeDevice d) async {
    final next = !d.isOn;
    try {
      await _api.setDevice(d.id, next);
      await _refresh(silent: true);
    } catch (e) {
      _showSnack(e.toString().replaceFirst('Exception: ', ''));
    }
  }

  void _showSnack(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: const Color(0xFF16202C),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _handleProvisionComplete({
    required String nodeId,
    required String board,
    required String ip,
    required String ssid,
  }) async {
    if (_api.isFirebaseLinked) {
      await _api.provisionDefaultEsp32HomeFirebase(
        nodeId: nodeId,
        board: board,
        ip: ip,
        ssid: ssid,
        createRooms: _customRooms.isEmpty,
        createDevices: _devices.isEmpty,
        seedHardware: true,
      );
      await _refresh(silent: true);
    } else {
      final seeded = await _api.provisionDefaultLocalDevices();
      if (_customRooms.isEmpty) {
        _customRooms = List<_RoomMeta>.from(_defaultEditableRooms);
      }
      _devices = seeded;
      _devicesLoaded = true;
    }
    if (!mounted) return;
    setState(() {
      _selectedRoom = 'Phòng ngủ';
      _onboardingBypassed = true;
    });
    _showSnack('Đã kết nối mạch và khởi tạo 3 thiết bị mặc định (QUẠT, ĐÈN, ĐÈN NGỦ).');
  }

  Future<void> _openBlePairingSheet() async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF10161E),
      builder: (_) => BlePairingSheet(
        pairBundle: _api.pairBundle,
        uid: _api.firebaseUid,
        isFirebaseMode: _api.isFirebaseMode,
        onProvisionComplete: _handleProvisionComplete,
      ),
    );
    if (_api.isFirebaseMode) {
      await _refresh(silent: true);
    }
  }

  Widget _buildIconPicker(String selected, ValueChanged<String> onSelect) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: _kinds.map((k) {
        final active = k.id == selected;
        return InkWell(
          onTap: () => onSelect(k.id),
          borderRadius: BorderRadius.circular(10),
          child: Container(
            width: 48,
            height: 44,
            decoration: BoxDecoration(
              color: active ? const Color(0xFFF59E0B).withValues(alpha: 0.14) : const Color(0xFF090D12),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: active ? const Color(0xFFF59E0B) : const Color(0xFF1E2836),
              ),
            ),
            child: Tooltip(
              message: k.label,
              child: Icon(
                k.icon,
                size: 22,
                color: active ? k.accent : const Color(0xFF64748B),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildRoomPresetChips(String currentRoom, ValueChanged<String> onSelect) {
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      children: _customRooms.map((r) {
        final active = currentRoom.trim() == r.id;
        return InkWell(
          onTap: () => onSelect(r.id),
          borderRadius: BorderRadius.circular(8),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: active ? const Color(0xFFF59E0B).withValues(alpha: 0.16) : const Color(0xFF151D28),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: active ? const Color(0xFFF59E0B).withValues(alpha: 0.65) : const Color(0xFF1E2836),
              ),
            ),
            child: Text(
              r.id,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: active ? const Color(0xFFFCD34D) : const Color(0xFF8B9BB0),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }

  Future<void> _openAddDeviceDialog() async {
    final nameCtrl = TextEditingController();
    final roomCtrl = TextEditingController(
      text: _selectedRoom == 'Tất cả' ? 'Phòng ngủ' : _selectedRoom,
    );
    String kind = 'light';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: Color(0xFF2C3A4E)),
          ),
          title: const Text('Thêm thiết bị', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Tên thiết bị', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                TextField(
                  controller: nameCtrl,
                  decoration: InputDecoration(
                    hintText: 'Ví dụ: Đèn ngủ',
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                  ),
                ),
                const SizedBox(height: 14),
                const Text('Khu vực', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                _buildRoomPresetChips(roomCtrl.text, (v) => setLocal(() => roomCtrl.text = v)),
                const SizedBox(height: 8),
                TextField(
                  controller: roomCtrl,
                  onChanged: (_) => setLocal(() {}),
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                  ),
                ),
                const SizedBox(height: 14),
                const Text('Biểu tượng', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                _buildIconPicker(kind, (v) => setLocal(() => kind = v)),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFF59E0B),
                foregroundColor: const Color(0xFF090D12),
              ),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Thêm thiết bị', style: TextStyle(fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      ),
    );
    if (ok == true && nameCtrl.text.trim().isNotEmpty) {
      try {
        final room = roomCtrl.text.trim().isEmpty ? 'Phòng khách' : roomCtrl.text.trim();
        await _api.addDevice(nameCtrl.text.trim(), room, kind);
        await _refresh();
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
      }
    }
  }

  Future<void> _openEditDeviceDialog(HomeDevice device) async {
    final nameCtrl = TextEditingController(text: device.name);
    final roomCtrl = TextEditingController(text: device.room);
    String kind = device.kind;
    String? err;

    final action = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: Color(0xFF2C3A4E)),
          ),
          title: const Text('Chỉnh sửa thiết bị', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Tên thiết bị', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                TextField(
                  controller: nameCtrl,
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                  ),
                ),
                const SizedBox(height: 14),
                const Text('Khu vực', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                _buildRoomPresetChips(roomCtrl.text, (v) => setLocal(() => roomCtrl.text = v)),
                const SizedBox(height: 8),
                TextField(
                  controller: roomCtrl,
                  onChanged: (_) => setLocal(() {}),
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                  ),
                ),
                const SizedBox(height: 14),
                const Text('Biểu tượng', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                _buildIconPicker(kind, (v) => setLocal(() => kind = v)),
                if (err != null) ...[
                  const SizedBox(height: 10),
                  Text(err!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12)),
                ],
              ],
            ),
          ),
          actionsAlignment: MainAxisAlignment.spaceBetween,
          actions: [
            TextButton.icon(
              onPressed: () => Navigator.pop(ctx, 'delete'),
              icon: const Icon(Icons.delete_outline, size: 17, color: Color(0xFFFCA5A5)),
              label: const Text('Xóa', style: TextStyle(color: Color(0xFFFCA5A5))),
            ),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextButton(onPressed: () => Navigator.pop(ctx, 'cancel'), child: const Text('Hủy')),
                const SizedBox(width: 4),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFFF59E0B),
                    foregroundColor: const Color(0xFF090D12),
                  ),
                  onPressed: () {
                    if (nameCtrl.text.trim().isEmpty) {
                      setLocal(() => err = 'Vui lòng nhập tên thiết bị.');
                      return;
                    }
                    Navigator.pop(ctx, 'save');
                  },
                  child: const Text('Lưu', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ],
        ),
      ),
    );

    if (action == 'save') {
      try {
        final room = roomCtrl.text.trim().isEmpty ? device.room : roomCtrl.text.trim();
        await _api.renameDevice(device.id, nameCtrl.text.trim(), room, kind);
        await _refresh();
        _showSnack('Đã cập nhật thiết bị.');
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
      }
    } else if (action == 'delete') {
      if (!mounted) return;
      final confirm = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          title: const Text('Xóa thiết bị?'),
          content: Text('Bạn có chắc muốn xóa "${device.name}"?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFFEF4444)),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Xóa'),
            ),
          ],
        ),
      );
      if (confirm == true) {
        try {
          await _api.deleteDevice(device.id);
          await _refresh();
        } catch (e) {
          _showSnack(e.toString().replaceFirst('Exception: ', ''));
        }
      }
    }
  }

  Future<void> _openRoomEditorDialog({_RoomMeta? existing}) async {
    final nameCtrl = TextEditingController(text: existing?.id ?? '');
    final shortCtrl = TextEditingController(text: existing?.shortLabel ?? '');
    String iconKey = existing?.iconKey ?? 'sofa';
    String imageKey = existing?.imageKey ?? 'living';
    int accentVal = existing?.accentValue ?? 0xFF38BDF8;
    String? err;

    final result = await showDialog<_RoomMeta>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: Color(0xFF2C3A4E)),
          ),
          title: Text(
            existing == null ? 'Thêm khu vực mới' : 'Sửa khu vực',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Tên khu vực', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                TextField(
                  controller: nameCtrl,
                  onChanged: (_) => setLocal(() => err = null),
                  decoration: InputDecoration(
                    hintText: 'Ví dụ: Phòng làm việc',
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                  ),
                ),
                const SizedBox(height: 12),
                const Text('Tên ngắn (dưới icon)', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                TextField(
                  controller: shortCtrl,
                  decoration: InputDecoration(
                    hintText: 'Ví dụ: Làm việc',
                    filled: true,
                    fillColor: const Color(0xFF090D12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                  ),
                ),
                const SizedBox(height: 12),
                const Text('Biểu tượng', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: _roomIconChoices.map((pair) {
                    final active = iconKey == pair.$1;
                    return InkWell(
                      onTap: () => setLocal(() => iconKey = pair.$1),
                      borderRadius: BorderRadius.circular(9),
                      child: Container(
                        width: 52,
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        decoration: BoxDecoration(
                          color: active ? const Color(0xFFF59E0B).withValues(alpha: 0.16) : const Color(0xFF090D12),
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(
                            color: active ? const Color(0xFFF59E0B) : const Color(0xFF1E2836),
                          ),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              _roomIconFor(pair.$1),
                              size: 18,
                              color: active ? const Color(0xFFFCD34D) : const Color(0xFF8B9BB0),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              pair.$2,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 9.5,
                                color: active ? const Color(0xFFFCD34D) : const Color(0xFF8B9BB0),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                const Text('Màu nhấn', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: _roomAccentChoices.map((val) {
                    final active = accentVal == val;
                    return GestureDetector(
                      onTap: () => setLocal(() => accentVal = val),
                      child: Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          color: Color(val),
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: active ? Colors.white : Colors.transparent,
                            width: 2.2,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                const Text('Ảnh nền khu vực', style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                GridView.count(
                  crossAxisCount: 3,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  crossAxisSpacing: 6,
                  mainAxisSpacing: 6,
                  childAspectRatio: 1.5,
                  children: _roomImageChoices.map((pair) {
                    final active = imageKey == pair.$1;
                    return GestureDetector(
                      onTap: () => setLocal(() => imageKey = pair.$1),
                      child: Container(
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(
                            color: active ? const Color(0xFFF59E0B) : const Color(0xFF1E2836),
                            width: active ? 2 : 1,
                          ),
                        ),
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Image.asset(_roomImageFor(pair.$1), fit: BoxFit.cover),
                            Align(
                              alignment: Alignment.bottomCenter,
                              child: Container(
                                width: double.infinity,
                                color: Colors.black.withValues(alpha: 0.62),
                                padding: const EdgeInsets.symmetric(vertical: 2),
                                child: Text(
                                  pair.$2,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w600, color: Colors.white),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
                if (err != null) ...[
                  const SizedBox(height: 10),
                  Text(err!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Hủy')),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFF59E0B),
                foregroundColor: const Color(0xFF090D12),
              ),
              onPressed: () {
                final clean = nameCtrl.text.trim();
                if (clean.isEmpty) {
                  setLocal(() => err = 'Vui lòng nhập tên khu vực.');
                  return;
                }
                if (clean.toLowerCase() == 'tất cả') {
                  setLocal(() => err = 'Không thể dùng tên "Tất cả".');
                  return;
                }
                final dup = _customRooms.any(
                  (r) => r.id.toLowerCase() == clean.toLowerCase() && r.id != existing?.id,
                );
                if (dup) {
                  setLocal(() => err = 'Khu vực này đã tồn tại.');
                  return;
                }
                final shortLabel = shortCtrl.text.trim().isNotEmpty
                    ? shortCtrl.text.trim()
                    : clean.split(' ').last;
                Navigator.pop(
                  ctx,
                  _RoomMeta(
                    docId: existing?.docId ?? '',
                    id: clean,
                    shortLabel: shortLabel,
                    iconKey: iconKey,
                    accentValue: accentVal,
                    imageKey: imageKey,
                  ),
                );
              },
              child: Text(existing == null ? 'Thêm' : 'Lưu', style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      ),
    );

    if (result == null) return;

    if (_api.isFirebaseLinked) {
      try {
        final affectedIds = existing != null && existing.id != result.id
            ? _devices.where((d) => d.room == existing.id).map((d) => d.id).toList()
            : <String>[];
        await _api.saveRoomFirebase(
          docId: existing?.docId,
          name: result.id,
          shortLabel: result.shortLabel,
          iconKey: result.iconKey,
          accentHex: result.accentHex,
          imageKey: result.imageKey,
          order: _customRooms.length,
          renamedDeviceIds: affectedIds,
        );
        if (existing != null && _selectedRoom == existing.id) {
          _selectedRoom = result.id;
        }
        await _refresh(silent: true);
        _showSnack(existing == null
            ? 'Đã thêm khu vực "${result.id}".'
            : 'Đã cập nhật khu vực "${result.id}".');
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
      }
      return;
    }

    if (existing != null) {
      setState(() {
        _customRooms = _customRooms
            .map((r) => r.id == existing.id ? result : r)
            .toList();
        if (_selectedRoom == existing.id) _selectedRoom = result.id;
      });
      await _saveCustomRooms();
      if (existing.id != result.id) {
        final affected = _devices.where((d) => d.room == existing.id).toList();
        for (final d in affected) {
          try {
            await _api.renameDevice(d.id, d.name, result.id, d.kind);
          } catch (_) {}
        }
        if (affected.isNotEmpty) await _refresh(silent: true);
      }
      _showSnack('Đã cập nhật khu vực "${result.id}".');
    } else {
      setState(() => _customRooms = [..._customRooms, result]);
      await _saveCustomRooms();
      _showSnack('Đã thêm khu vực "${result.id}".');
    }
  }

  Future<void> _deleteCustomRoom(_RoomMeta room) async {
    final devCount = _devices.where((d) => d.room == room.id).length;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF111720),
        title: const Text('Xóa khu vực?'),
        content: Text(
          devCount > 0
              ? 'Xóa "${room.id}"? ($devCount thiết bị sẽ chuyển sang khu vực còn lại.)'
              : 'Bạn có chắc muốn xóa khu vực "${room.id}"?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFFEF4444)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    final remaining = _customRooms.where((r) => r.id != room.id).toList();
    final fallbackRoom = remaining.isNotEmpty ? remaining.first.id : 'Khác';

    if (_api.isFirebaseLinked) {
      try {
        final affectedIds = _devices
            .where((d) => d.room == room.id)
            .map((d) => d.id)
            .toList();
        await _api.deleteRoomFirebase(
          docId: room.docId,
          fallbackRoom: fallbackRoom,
          affectedDeviceIds: affectedIds,
        );
        if (_selectedRoom == room.id) _selectedRoom = 'Tất cả';
        await _refresh(silent: true);
        _showSnack('Đã xóa khu vực "${room.id}".');
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
      }
      return;
    }

    setState(() {
      _customRooms = remaining;
      if (_selectedRoom == room.id) _selectedRoom = 'Tất cả';
    });
    await _saveCustomRooms();
    final affected = _devices.where((d) => d.room == room.id).toList();
    for (final d in affected) {
      try {
        await _api.renameDevice(d.id, d.name, fallbackRoom, d.kind);
      } catch (_) {}
    }
    if (affected.isNotEmpty) await _refresh(silent: true);
    _showSnack('Đã xóa khu vực "${room.id}".');
  }

  Future<void> _openSettingsSheet({String initialTab = 'general'}) async {
    final vpsCtrl = TextEditingController(text: _api.baseUrl);
    final vpsPwCtrl = TextEditingController();
    final fbSwitchTokenCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final emailPassCtrl = TextEditingController();
    final aiUrlCtrl = TextEditingController(text: _api.aiServerUrl);
    final apiKeyCtrl = TextEditingController(text: _api.assistantApiKey);
    final nodeCtrl = TextEditingController(text: _api.nodeId);
    String modeDraft = _api.isFirebaseMode ? 'firebase' : 'vps';
    bool hideKey = true;
    bool hideEmailPw = true;
    bool isSignUpMode = false;
    bool switchingMode = false;
    String modeError = '';
    String emailHintMsg = '';
    String testStatus = '';
    bool testing = false;

    final connectedNodes =
        _hardwareNodes.where((n) => n.connected).toList();
    HardwareNodeConfig? hwDraft =
        connectedNodes.isNotEmpty ? connectedNodes.first.copy() : null;
    bool savingHw = false;
    String hwError = '';
    String hwSuccess = '';

    String tab =
        (initialTab == 'hardware' && hwDraft == null) ? 'general' : initialTab;

    String gpioLabel(int p) {
      if (p == -1) return 'Tắt (Không dùng)';
      if (p == 2) return 'GPIO 2 (Strapping)';
      if (p == 7) return 'GPIO 7 (TTP223 #3)';
      if (p == 20) return 'GPIO 20 (TTP223 #1)';
      if (p == 21) return 'GPIO 21 (TTP223 #2)';
      return 'GPIO $p';
    }

    String? findDupMsg(HardwareNodeConfig? d) {
      if (d == null) return null;
      final pairs = <(int, String)>[
        (d.r1Pin, 'Kênh 1'),
        (d.r2Pin, 'Kênh 2'),
        (d.r3Pin, 'Kênh 3'),
        (d.r4Pin, 'Kênh 4'),
        (d.t1Pin, 'Nút 1'),
        (d.t2Pin, 'Nút 2'),
        (d.t3Pin, 'Nút 3'),
        (d.irRx, 'Thu IR'),
        (d.irTx, 'Phát IR'),
        (d.rfRx, 'Thu RF 433'),
        (d.rfTx, 'Phát RF 433'),
      ];
      final used = <int, String>{};
      for (final item in pairs) {
        if (item.$1 < 0) continue;
        final prev = used[item.$1];
        if (prev != null) {
          return 'Trùng chân GPIO ${item.$1} giữa "$prev" và "${item.$2}".';
        }
        used[item.$1] = item.$2;
      }
      return null;
    }

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF10161E),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          final cleanBase = vpsCtrl.text.trim().replaceAll(RegExp(r'/+$'), '');
          final statusUrl = '$cleanBase/api/assistant/status';
          final setUrl = '$cleanBase/api/assistant/devices/set';
          final hwUrl = '$cleanBase/api/hardware/command';

          Widget endpointTile(String label, String url) => Container(
                margin: const EdgeInsets.only(top: 6),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: const Color(0xFF090D12),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFF1E2836)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF8B9BB0))),
                          Text(
                            url,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: 'Sao chép',
                      icon: const Icon(Icons.copy, size: 16),
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: url));
                        _showSnack('Đã sao chép $label');
                      },
                    ),
                  ],
                ),
              );

          Widget actionTile({
            required IconData icon,
            required Color accent,
            required String title,
            required String subtitle,
            String? badge,
            Color? badgeColor,
            required VoidCallback onTap,
          }) =>
              InkWell(
                onTap: onTap,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0B1017),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFF1E2836)),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: accent.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: accent.withValues(alpha: 0.36)),
                        ),
                        child: Icon(icon, size: 18, color: accent),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: Colors.white)),
                            const SizedBox(height: 1),
                            Text(subtitle, style: const TextStyle(fontSize: 11.5, color: Color(0xFF8B9BB0))),
                          ],
                        ),
                      ),
                      if (badge != null)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: (badgeColor ?? const Color(0xFF94A3B8)).withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: (badgeColor ?? const Color(0xFF94A3B8)).withValues(alpha: 0.42),
                            ),
                          ),
                          child: Text(
                            badge,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: badgeColor ?? const Color(0xFFCBD5E1),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              );

          Widget tabChip(String id, String label) {
            final active = tab == id;
            return Expanded(
              child: InkWell(
                onTap: () => setLocal(() => tab = id),
                borderRadius: BorderRadius.circular(9),
                child: Container(
                  height: 36,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: active ? const Color(0xFFF59E0B) : Colors.transparent,
                    borderRadius: BorderRadius.circular(9),
                  ),
                  child: Text(
                    label,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: active ? const Color(0xFF090D12) : const Color(0xFF8B9BB0),
                    ),
                  ),
                ),
              ),
            );
          }

          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                16,
                14,
                16,
                MediaQuery.of(ctx).viewInsets.bottom + 16,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Cấu hình hệ thống',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, size: 20),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: Row(
                        children: [
                          tabChip('general', 'Chung'),
                          tabChip('rooms', 'Khu vực'),
                          if (hwDraft != null) tabChip('hardware', 'Chân ESP32'),
                          tabChip('ai', 'Firebase & AI'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    if (tab == 'general') ...[
                      if (hwDraft != null)
                        actionTile(
                          icon: Icons.memory,
                          accent: const Color(0xFF34D399),
                          title: 'Thiết lập danh sách chân ${hwDraft!.board}',
                          subtitle:
                              'Đã kết nối${hwDraft!.ip.isNotEmpty ? ' · IP ${hwDraft!.ip}' : ''}${hwDraft!.ssid.isNotEmpty ? ' · WiFi ${hwDraft!.ssid}' : ''}',
                          badge: '11 GPIO',
                          badgeColor: const Color(0xFF34D399),
                          onTap: () => setLocal(() => tab = 'hardware'),
                        ),
                      actionTile(
                        icon: Icons.bluetooth_searching,
                        accent: const Color(0xFF38BDF8),
                        title: 'Ghép đôi ESP32 tự động',
                        subtitle: 'Quét Bluetooth BLE hoặc WiFi MTMN-SMART-SETUP',
                        badge: hwDraft != null ? 'Đã nối' : 'Tuya Mode',
                        badgeColor: const Color(0xFF38BDF8),
                        onTap: () {
                          Navigator.pop(ctx);
                          _openBlePairingSheet();
                        },
                      ),
                      actionTile(
                        icon: Icons.add,
                        accent: const Color(0xFFF59E0B),
                        title: 'Thêm thiết bị',
                        subtitle: 'Tạo công tắc, đèn, quạt mới',
                        onTap: () {
                          Navigator.pop(ctx);
                          _openAddDeviceDialog();
                        },
                      ),
                      if (_api.isFirebaseMode &&
                          _customRooms.isEmpty &&
                          _devices.isEmpty)
                        actionTile(
                          icon: Icons.auto_awesome,
                          accent: const Color(0xFFF59E0B),
                          title: 'Khởi tạo dữ liệu mẫu',
                          subtitle: 'Tạo nhanh 5 phòng và 2 công tắc mẫu',
                          onTap: () async {
                            Navigator.pop(ctx);
                            await _seedSampleHome();
                          },
                        ),
                      actionTile(
                        icon: Icons.cloud_outlined,
                        accent: _api.isFirebaseLinked || _tuyaConnected
                            ? const Color(0xFF34D399)
                            : const Color(0xFFF59E0B),
                        title: _api.isFirebaseLinked
                            ? 'Đã liên kết Firebase Cloud'
                            : (_api.isFirebaseMode
                                ? 'Chưa liên kết tài khoản Firebase'
                                : 'Trạng thái Tuya'),
                        subtitle: _api.isFirebaseLinked
                            ? (_api.firebaseEmail.isNotEmpty
                                ? _api.firebaseEmail
                                : 'Đồng bộ Cloud Firestore')
                            : (_api.isFirebaseMode
                                ? 'Chạm để liên kết đồng bộ từ xa (tùy chọn)'
                                : 'Chạm để đồng bộ lại thiết bị từ VPS'),
                        badge: _api.isFirebaseLinked
                            ? 'Trực tuyến'
                            : (_api.isFirebaseMode
                                ? 'Liên kết'
                                : (_tuyaConnected ? 'Đã nối' : 'Chưa nối')),
                        badgeColor: (_api.isFirebaseLinked || _tuyaConnected)
                            ? const Color(0xFF34D399)
                            : const Color(0xFFF59E0B),
                        onTap: () async {
                          if (_api.isFirebaseMode && !_api.isFirebaseLinked) {
                            setLocal(() => tab = 'ai');
                            return;
                          }
                          await _refresh();
                          if (ctx.mounted) setLocal(() {});
                        },
                      ),
                      actionTile(
                        icon: Icons.refresh,
                        accent: const Color(0xFF9FB0C3),
                        title: 'Làm mới dữ liệu',
                        subtitle: 'Cập nhật lần cuối: $_lastUpdated',
                        onTap: () async {
                          await _refresh();
                          if (ctx.mounted) setLocal(() {});
                        },
                      ),
                      actionTile(
                        icon: Icons.layers_outlined,
                        accent: const Color(0xFFA78BFA),
                        title: 'Quản lý khu vực',
                        subtitle: 'Thêm, sửa tên, đổi ảnh hoặc xóa khu vực',
                        badge: '${_customRooms.length} phòng',
                        badgeColor: const Color(0xFFA78BFA),
                        onTap: () => setLocal(() => tab = 'rooms'),
                      ),
                    ],

                    if (tab == 'rooms') ...[
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Expanded(
                            child: Text(
                              'Thêm, sửa hoặc xóa khu vực hiển thị trên trang chủ.',
                              style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                            ),
                          ),
                          const SizedBox(width: 8),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xFFF59E0B),
                              foregroundColor: const Color(0xFF090D12),
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                            ),
                            onPressed: () async {
                              await _openRoomEditorDialog();
                              if (ctx.mounted) setLocal(() {});
                            },
                            icon: const Icon(Icons.add, size: 16),
                            label: const Text('Thêm', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      if (_customRooms.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 20),
                          child: Text('Chưa có khu vực nào.', textAlign: TextAlign.center),
                        )
                      else
                        ..._customRooms.map((r) {
                          final devCount = _devices.where((d) => d.room == r.id).length;
                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0B1017),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFF1E2836)),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 48,
                                  height: 38,
                                  clipBehavior: Clip.antiAlias,
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                                  ),
                                  child: Stack(
                                    fit: StackFit.expand,
                                    children: [
                                      Image.asset(r.imageAsset, fit: BoxFit.cover),
                                      Container(
                                        color: Colors.black.withValues(alpha: 0.45),
                                        alignment: Alignment.center,
                                        child: Icon(r.icon, size: 16, color: r.accent),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        r.id,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                                      ),
                                      Text(
                                        'Nhãn: ${r.shortLabel} · $devCount thiết bị',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontSize: 11, color: Color(0xFF8B9BB0)),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Sửa khu vực',
                                  icon: const Icon(Icons.edit_outlined, size: 18, color: Color(0xFFCBD5E1)),
                                  onPressed: () async {
                                    await _openRoomEditorDialog(existing: r);
                                    if (ctx.mounted) setLocal(() {});
                                  },
                                ),
                                IconButton(
                                  tooltip: 'Xóa khu vực',
                                  icon: const Icon(Icons.delete_outline, size: 18, color: Color(0xFFFCA5A5)),
                                  onPressed: () async {
                                    await _deleteCustomRoom(r);
                                    if (ctx.mounted) setLocal(() {});
                                  },
                                ),
                              ],
                            ),
                          );
                        }),
                    ],

                    if (tab == 'hardware' && hwDraft != null) ...[
                      if (connectedNodes.length > 1) ...[
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: connectedNodes.map((n) {
                            final active = n.nodeId == hwDraft!.nodeId;
                            return ChoiceChip(
                              label: Text('${n.board} (${n.nodeId})', style: const TextStyle(fontSize: 11.5)),
                              selected: active,
                              onSelected: (_) {
                                setLocal(() {
                                  hwDraft = n.copy();
                                  hwError = '';
                                  hwSuccess = '';
                                });
                              },
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 10),
                      ],
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0B1815),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF1D6E52)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.memory, color: Color(0xFF34D399), size: 20),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    hwDraft!.board,
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Colors.white),
                                  ),
                                  Text(
                                    'WiFi: ${hwDraft!.ssid.isNotEmpty ? hwDraft!.ssid : 'Đã nối'} · IP: ${hwDraft!.ip.isNotEmpty ? hwDraft!.ip : 'Đang cập nhật'}',
                                    style: const TextStyle(fontSize: 11, color: Color(0xFFA7F3D0)),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0E2D24),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: const Color(0xFF1D6E52)),
                              ),
                              child: const Text(
                                'Đã kết nối',
                                style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Color(0xFF34D399)),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFF090D12),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF1E2836)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Danh sách 11 chân GPIO có thể thiết lập trên ESP32-C3:',
                              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFFCBD5E1)),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: HardwareNodeConfig.safeC3Gpios.map((pin) {
                                final d = hwDraft!;
                                final roles = <String>[
                                  if (d.r1Pin == pin) 'Kênh 1',
                                  if (d.r2Pin == pin) 'Kênh 2',
                                  if (d.r3Pin == pin) 'Kênh 3',
                                  if (d.r4Pin == pin) 'Kênh 4',
                                  if (d.t1Pin == pin) 'Nút 1',
                                  if (d.t2Pin == pin) 'Nút 2',
                                  if (d.t3Pin == pin) 'Nút 3',
                                  if (d.irRx == pin) 'IR Thu',
                                  if (d.irTx == pin) 'IR Phát',
                                  if (d.rfRx == pin) 'RF Thu',
                                  if (d.rfTx == pin) 'RF Phát',
                                ];
                                final conflict = roles.length > 1;
                                final free = roles.isEmpty;
                                return Container(
                                  width: 84,
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: conflict
                                        ? const Color(0xFF2A1216)
                                        : free
                                            ? const Color(0xFF0B1815)
                                            : const Color(0xFF111824),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(
                                      color: conflict
                                          ? const Color(0xFFF87171)
                                          : free
                                              ? const Color(0xFF1D6E52)
                                              : const Color(0xFF232F3E),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'GPIO $pin',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          fontFamily: 'monospace',
                                          color: conflict
                                              ? const Color(0xFFFECACA)
                                              : free
                                                  ? const Color(0xFF6EE7B7)
                                                  : Colors.white,
                                        ),
                                      ),
                                      Text(
                                        free ? 'Còn trống' : roles.join(' + '),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontSize: 10, color: Color(0xFF9FB0C3)),
                                      ),
                                    ],
                                  ),
                                );
                              }).toList(),
                            ),
                            const SizedBox(height: 6),
                            const Text(
                              'Chân cố định hệ thống: GPIO 8 (LED), GPIO 9 (BOOT), GPIO 11–17 (Flash), GPIO 18–19 (USB).',
                              style: TextStyle(fontSize: 10.5, color: Color(0xFF8B9BB0)),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        '1. 4 Kênh Ngõ ra (Relay / Đèn / Quạt)',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFF59E0B)),
                      ),
                      const SizedBox(height: 6),
                      ...[1, 2, 3, 4].map((ch) {
                        final d = hwDraft!;
                        final pinVal = ch == 1 ? d.r1Pin : ch == 2 ? d.r2Pin : ch == 3 ? d.r3Pin : d.r4Pin;
                        final lowVal = ch == 1 ? d.r1Low : ch == 2 ? d.r2Low : ch == 3 ? d.r3Low : d.r4Low;
                        final idVal = ch == 1 ? d.r1Id : ch == 2 ? d.r2Id : ch == 3 ? d.r3Id : d.r4Id;
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0B1017),
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(color: const Color(0xFF1E2836)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Kênh $ch · ${pinVal == -1 ? 'Đã tắt' : 'GPIO $pinVal'}',
                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 6),
                              Row(
                                children: [
                                  Expanded(
                                    child: DropdownButtonFormField<int>(
                                      value: pinVal,
                                      isExpanded: true,
                                      decoration: const InputDecoration(
                                        labelText: 'Chân GPIO',
                                        isDense: true,
                                        border: OutlineInputBorder(),
                                      ),
                                      items: [
                                        DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                        ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(
                                              value: g,
                                              child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)),
                                            )),
                                      ],
                                      onChanged: (v) {
                                        if (v == null) return;
                                        setLocal(() {
                                          if (ch == 1) d.r1Pin = v;
                                          if (ch == 2) d.r2Pin = v;
                                          if (ch == 3) d.r3Pin = v;
                                          if (ch == 4) d.r4Pin = v;
                                          hwError = '';
                                          hwSuccess = '';
                                        });
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: DropdownButtonFormField<bool>(
                                      value: lowVal,
                                      isExpanded: true,
                                      decoration: const InputDecoration(
                                        labelText: 'Kiểu kích',
                                        isDense: true,
                                        border: OutlineInputBorder(),
                                      ),
                                      items: const [
                                        DropdownMenuItem(value: true, child: Text('Active LOW', style: TextStyle(fontSize: 12))),
                                        DropdownMenuItem(value: false, child: Text('Active HIGH', style: TextStyle(fontSize: 12))),
                                      ],
                                      onChanged: (v) {
                                        if (v == null) return;
                                        setLocal(() {
                                          if (ch == 1) d.r1Low = v;
                                          if (ch == 2) d.r2Low = v;
                                          if (ch == 3) d.r3Low = v;
                                          if (ch == 4) d.r4Low = v;
                                          hwSuccess = '';
                                        });
                                      },
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              TextFormField(
                                key: ValueKey('${d.nodeId}_r${ch}_id'),
                                initialValue: idVal,
                                style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                                decoration: const InputDecoration(
                                  labelText: 'ID thiết bị Firebase',
                                  isDense: true,
                                  border: OutlineInputBorder(),
                                ),
                                onChanged: (v) {
                                  if (ch == 1) d.r1Id = v;
                                  if (ch == 2) d.r2Id = v;
                                  if (ch == 3) d.r3Id = v;
                                  if (ch == 4) d.r4Id = v;
                                  hwSuccess = '';
                                },
                              ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 6),
                      const Text(
                        '2. 3 Nút cảm ứng TTP223 / Cảm biến Radar',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFF59E0B)),
                      ),
                      const SizedBox(height: 6),
                      ...[1, 2, 3].map((tb) {
                        final d = hwDraft!;
                        final pinVal = tb == 1 ? d.t1Pin : (tb == 2 ? d.t2Pin : d.t3Pin);
                        final relVal = tb == 1 ? d.t1Rel : (tb == 2 ? d.t2Rel : d.t3Rel);
                        final hiVal = tb == 1 ? d.t1Hi : (tb == 2 ? d.t2Hi : d.t3Hi);
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0B1017),
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(color: const Color(0xFF1E2836)),
                          ),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: DropdownButtonFormField<int>(
                                      value: pinVal,
                                      isExpanded: true,
                                      decoration: InputDecoration(
                                        labelText: 'Nút #$tb · GPIO',
                                        isDense: true,
                                        border: const OutlineInputBorder(),
                                      ),
                                      items: [
                                        DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                        ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(
                                              value: g,
                                              child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)),
                                            )),
                                      ],
                                      onChanged: (v) {
                                        if (v == null) return;
                                        setLocal(() {
                                          if (tb == 1) d.t1Pin = v;
                                          if (tb == 2) d.t2Pin = v;
                                          if (tb == 3) d.t3Pin = v;
                                          hwError = '';
                                          hwSuccess = '';
                                        });
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: DropdownButtonFormField<int>(
                                      value: relVal,
                                      isExpanded: true,
                                      decoration: const InputDecoration(
                                        labelText: 'Điều khiển kênh',
                                        isDense: true,
                                        border: OutlineInputBorder(),
                                      ),
                                      items: [
                                        DropdownMenuItem(value: 0, child: Text('Kênh 1 (${d.r1Id})', style: const TextStyle(fontSize: 12))),
                                        DropdownMenuItem(value: 1, child: Text('Kênh 2 (${d.r2Id})', style: const TextStyle(fontSize: 12))),
                                        DropdownMenuItem(value: 2, child: Text('Kênh 3 (${d.r3Id})', style: const TextStyle(fontSize: 12))),
                                        DropdownMenuItem(value: 3, child: Text('Kênh 4 (${d.r4Id})', style: const TextStyle(fontSize: 12))),
                                      ],
                                      onChanged: (v) {
                                        if (v == null) return;
                                        setLocal(() {
                                          if (tb == 1) d.t1Rel = v;
                                          if (tb == 2) d.t2Rel = v;
                                          if (tb == 3) d.t3Rel = v;
                                          hwSuccess = '';
                                        });
                                      },
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              DropdownButtonFormField<bool>(
                                value: hiVal,
                                isExpanded: true,
                                decoration: const InputDecoration(
                                  labelText: 'Mức kích ngõ vào',
                                  isDense: true,
                                  border: OutlineInputBorder(),
                                ),
                                items: const [
                                  DropdownMenuItem(value: true, child: Text('Active HIGH (TTP223 / RCWL-0516)', style: TextStyle(fontSize: 12))),
                                  DropdownMenuItem(value: false, child: Text('Active LOW (Nút nhấn GND)', style: TextStyle(fontSize: 12))),
                                ],
                                onChanged: (v) {
                                  if (v == null) return;
                                  setLocal(() {
                                    if (tb == 1) d.t1Hi = v;
                                    if (tb == 2) d.t2Hi = v;
                                    if (tb == 3) d.t3Hi = v;
                                    hwSuccess = '';
                                  });
                                },
                              ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 6),
                      const Text(
                        '3. Hồng ngoại IR & RF 433MHz (H34A-433)',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFF59E0B)),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0B1017),
                          borderRadius: BorderRadius.circular(11),
                          border: Border.all(color: const Color(0xFF1E2836)),
                        ),
                        child: Column(
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    value: hwDraft!.irRx,
                                    isExpanded: true,
                                    decoration: const InputDecoration(labelText: 'Thu IR', isDense: true, border: OutlineInputBorder()),
                                    items: [
                                      DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                      ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(value: g, child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)))),
                                    ],
                                    onChanged: (v) => setLocal(() {
                                      if (v != null) hwDraft!.irRx = v;
                                      hwError = '';
                                      hwSuccess = '';
                                    }),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    value: hwDraft!.irTx,
                                    isExpanded: true,
                                    decoration: const InputDecoration(labelText: 'Phát IR', isDense: true, border: OutlineInputBorder()),
                                    items: [
                                      DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                      ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(value: g, child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)))),
                                    ],
                                    onChanged: (v) => setLocal(() {
                                      if (v != null) hwDraft!.irTx = v;
                                      hwError = '';
                                      hwSuccess = '';
                                    }),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    value: hwDraft!.rfRx,
                                    isExpanded: true,
                                    decoration: const InputDecoration(labelText: 'Thu RF 433', isDense: true, border: OutlineInputBorder()),
                                    items: [
                                      DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                      ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(value: g, child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)))),
                                    ],
                                    onChanged: (v) => setLocal(() {
                                      if (v != null) hwDraft!.rfRx = v;
                                      hwError = '';
                                      hwSuccess = '';
                                    }),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    value: hwDraft!.rfTx,
                                    isExpanded: true,
                                    decoration: const InputDecoration(labelText: 'Phát RF (H34A)', isDense: true, border: OutlineInputBorder()),
                                    items: [
                                      DropdownMenuItem(value: -1, child: Text(gpioLabel(-1), style: const TextStyle(fontSize: 12))),
                                      ...HardwareNodeConfig.safeC3Gpios.map((g) => DropdownMenuItem(value: g, child: Text(gpioLabel(g), style: const TextStyle(fontSize: 12)))),
                                    ],
                                    onChanged: (v) => setLocal(() {
                                      if (v != null) hwDraft!.rfTx = v;
                                      hwError = '';
                                      hwSuccess = '';
                                    }),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      if (hwError.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(hwError, style: const TextStyle(fontSize: 12, color: Color(0xFFFCA5A5))),
                      ],
                      if (hwSuccess.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(hwSuccess, style: const TextStyle(fontSize: 12, color: Color(0xFF34D399))),
                      ],
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          OutlinedButton(
                            onPressed: savingHw
                                ? null
                                : () => setLocal(() {
                                      hwDraft!
                                        ..r1Pin = 4
                                        ..r2Pin = 5
                                        ..r3Pin = 6
                                        ..r4Pin = -1
                                        ..r1Low = true
                                        ..r2Low = true
                                        ..r3Low = true
                                        ..r4Low = true
                                        ..t1Pin = 20
                                        ..t2Pin = 21
                                        ..t3Pin = 7
                                        ..t1Rel = 0
                                        ..t2Rel = 1
                                        ..t3Rel = 2
                                        ..t1Hi = true
                                        ..t2Hi = true
                                        ..t3Hi = true
                                        ..irRx = 0
                                        ..irTx = 1
                                        ..rfRx = 3
                                        ..rfTx = 10;
                                      hwError = '';
                                      hwSuccess = '';
                                    }),
                            child: const Text('Mặc định', style: TextStyle(fontSize: 12)),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton(
                              style: FilledButton.styleFrom(
                                backgroundColor: const Color(0xFFF59E0B),
                                foregroundColor: const Color(0xFF090D12),
                              ),
                              onPressed: savingHw
                                  ? null
                                  : () async {
                                      final dup = findDupMsg(hwDraft);
                                      if (dup != null) {
                                        setLocal(() => hwError = dup);
                                        return;
                                      }
                                      setLocal(() {
                                        savingHw = true;
                                        hwError = '';
                                        hwSuccess = '';
                                      });
                                      try {
                                        final rev = await _api.saveHardwareNodePinsFirebase(hwDraft!);
                                        hwDraft!.applyRev = rev;
                                        await _refresh(silent: true);
                                        if (ctx.mounted) {
                                          setLocal(() {
                                            savingHw = false;
                                            hwSuccess = 'Đã gửi sơ đồ chân mới! ESP32-C3 sẽ khởi động lại sau 5–20 giây.';
                                          });
                                        }
                                      } catch (e) {
                                        if (ctx.mounted) {
                                          setLocal(() {
                                            savingHw = false;
                                            hwError = e.toString().replaceFirst('Exception: ', '');
                                          });
                                        }
                                      }
                                    },
                              child: Text(
                                savingHw ? 'Đang gửi...' : 'Lưu chân xuống ESP32-C3',
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],

                    if (tab == 'ai') ...[
                      Container(
                        padding: const EdgeInsets.all(4),
                        decoration: BoxDecoration(
                          color: const Color(0xFF090D12),
                          borderRadius: BorderRadius.circular(11),
                          border: Border.all(color: const Color(0xFF1E2836)),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: InkWell(
                                onTap: () => setLocal(() {
                                  modeDraft = 'firebase';
                                  modeError = '';
                                  testStatus = '';
                                }),
                                borderRadius: BorderRadius.circular(8),
                                child: Container(
                                  height: 34,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: modeDraft == 'firebase'
                                        ? const Color(0xFFF59E0B)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    'Firebase (Mặc định)',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: modeDraft == 'firebase'
                                          ? const Color(0xFF090D12)
                                          : const Color(0xFF8B9BB0),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            Expanded(
                              child: InkWell(
                                onTap: () => setLocal(() {
                                  modeDraft = 'vps';
                                  modeError = '';
                                  testStatus = '';
                                }),
                                borderRadius: BorderRadius.circular(8),
                                child: Container(
                                  height: 34,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: modeDraft == 'vps'
                                        ? const Color(0xFFF59E0B)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    'VPS riêng',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: modeDraft == 'vps'
                                          ? const Color(0xFF090D12)
                                          : const Color(0xFF8B9BB0),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (modeDraft == 'firebase' && !_api.isFirebaseMode) ...[
                        const Text(
                          'Chuyển ứng dụng về kết nối mặc định qua Firebase Cloud Firestore.',
                          style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                        ),
                        const SizedBox(height: 10),
                        if (_api.firebaseRefreshToken.isEmpty) ...[
                          TextField(
                            controller: fbSwitchTokenCtrl,
                            obscureText: true,
                            decoration: const InputDecoration(
                              labelText: 'Token kết nối Firebase',
                              hintText: 'Dán token từ bản Web',
                              border: OutlineInputBorder(),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ] else ...[
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0B1815),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: const Color(0xFF1D6E52)),
                            ),
                            child: const Text(
                              'Đã có phiên Firebase lưu sẵn. Bấm nút bên dưới để chuyển lại ngay.',
                              style: TextStyle(fontSize: 12, color: Color(0xFF6EE7B7)),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (modeError.isNotEmpty) ...[
                          Text(
                            modeError,
                            style: const TextStyle(fontSize: 12, color: Color(0xFFFCA5A5)),
                          ),
                          const SizedBox(height: 8),
                        ],
                        FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(42),
                          ),
                          onPressed: switchingMode
                              ? null
                              : () async {
                                  setLocal(() {
                                    switchingMode = true;
                                    modeError = '';
                                  });
                                  try {
                                    if (_api.firebaseRefreshToken.isNotEmpty &&
                                        fbSwitchTokenCtrl.text.trim().isEmpty) {
                                      await _api.setConnectionMode('firebase');
                                    } else {
                                      await _api.loginWithFirebaseToken(
                                          fbSwitchTokenCtrl.text);
                                    }
                                    await _refresh();
                                    if (ctx.mounted) Navigator.pop(ctx);
                                    _showSnack('Đã chuyển sang chế độ Firebase.');
                                  } catch (e) {
                                    if (ctx.mounted) {
                                      setLocal(() {
                                        switchingMode = false;
                                        modeError = e
                                            .toString()
                                            .replaceFirst('Exception: ', '');
                                      });
                                    }
                                  }
                                },
                          child: Text(
                            switchingMode
                                ? 'Đang kết nối...'
                                : 'Chuyển & Kết nối Firebase',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                      ] else if (modeDraft == 'firebase' && !_api.isFirebaseLinked) ...[
                        const Text(
                          'Đăng nhập hoặc tạo tài khoản Email để đồng bộ điều khiển từ xa qua Firebase Cloud (không cần SHA-1, nhiều người dùng riêng biệt).',
                          style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0), height: 1.4),
                        ),
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.all(3),
                          decoration: BoxDecoration(
                            color: const Color(0xFF090D12),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFF1E2836)),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: InkWell(
                                  onTap: switchingMode
                                      ? null
                                      : () => setLocal(() {
                                            isSignUpMode = false;
                                            modeError = '';
                                            emailHintMsg = '';
                                          }),
                                  borderRadius: BorderRadius.circular(8),
                                  child: Container(
                                    height: 32,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: !isSignUpMode
                                          ? const Color(0xFF1E293B)
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng nhập',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: !isSignUpMode
                                            ? Colors.white
                                            : const Color(0xFF8B9BB0),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              Expanded(
                                child: InkWell(
                                  onTap: switchingMode
                                      ? null
                                      : () => setLocal(() {
                                            isSignUpMode = true;
                                            modeError = '';
                                            emailHintMsg = '';
                                          }),
                                  borderRadius: BorderRadius.circular(8),
                                  child: Container(
                                    height: 32,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: isSignUpMode
                                          ? const Color(0xFF1E293B)
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng ký',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: isSignUpMode
                                            ? Colors.white
                                            : const Color(0xFF8B9BB0),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: emailCtrl,
                          keyboardType: TextInputType.emailAddress,
                          autocorrect: false,
                          decoration: const InputDecoration(
                            labelText: 'Email',
                            hintText: 'ban@example.com',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: emailPassCtrl,
                          obscureText: hideEmailPw,
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu',
                            hintText: isSignUpMode ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu',
                            border: const OutlineInputBorder(),
                            suffixIcon: IconButton(
                              icon: Icon(
                                hideEmailPw ? Icons.visibility : Icons.visibility_off,
                                size: 18,
                              ),
                              onPressed: () => setLocal(() => hideEmailPw = !hideEmailPw),
                            ),
                          ),
                        ),
                        if (emailHintMsg.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0B1815),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: const Color(0xFF1D6E52)),
                            ),
                            child: Text(
                              emailHintMsg,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF6EE7B7),
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
                        if (modeError.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Text(
                            modeError,
                            style: const TextStyle(
                              fontSize: 12,
                              color: Color(0xFFFCA5A5),
                              height: 1.35,
                            ),
                          ),
                        ],
                        const SizedBox(height: 10),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(44),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(11),
                            ),
                          ),
                          onPressed: switchingMode
                              ? null
                              : () async {
                                  setLocal(() {
                                    switchingMode = true;
                                    modeError = '';
                                    emailHintMsg = '';
                                  });
                                  try {
                                    if (isSignUpMode) {
                                      await _api.registerWithEmail(
                                        emailCtrl.text,
                                        emailPassCtrl.text,
                                      );
                                      if (ctx.mounted) {
                                        setLocal(() {
                                          switchingMode = false;
                                          isSignUpMode = false;
                                          emailHintMsg =
                                              'Đã tạo tài khoản và gửi email xác minh! Hãy mở hộp thư (kể cả Spam) bấm link xác minh rồi bấm Đăng nhập.';
                                        });
                                      }
                                    } else {
                                      await _api.loginWithEmail(
                                        emailCtrl.text,
                                        emailPassCtrl.text,
                                      );
                                      await _refresh();
                                      if (_devices.isEmpty) {
                                        await _api.provisionDefaultEsp32HomeFirebase(
                                          createRooms: _customRooms.isEmpty,
                                          createDevices: true,
                                          seedHardware: false,
                                        );
                                        await _refresh(silent: true);
                                      }
                                      if (ctx.mounted) Navigator.pop(ctx);
                                      _showSnack('Đã đăng nhập và liên kết Firebase Cloud!');
                                    }
                                  } catch (e) {
                                    if (ctx.mounted) {
                                      setLocal(() {
                                        switchingMode = false;
                                        modeError = e
                                            .toString()
                                            .replaceFirst('Exception: ', '');
                                      });
                                    }
                                  }
                                },
                          child: Text(
                            switchingMode
                                ? 'Đang xử lý...'
                                : (isSignUpMode
                                    ? 'Tạo tài khoản & Gửi email xác minh'
                                    : 'Đăng nhập bằng Email'),
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            if (!isSignUpMode)
                              TextButton(
                                onPressed: switchingMode
                                    ? null
                                    : () async {
                                        setLocal(() {
                                          switchingMode = true;
                                          modeError = '';
                                          emailHintMsg = '';
                                        });
                                        try {
                                          await _api.sendPasswordResetEmail(
                                            emailCtrl.text,
                                          );
                                          if (ctx.mounted) {
                                            setLocal(() {
                                              switchingMode = false;
                                              emailHintMsg =
                                                  'Đã gửi email đặt lại mật khẩu. Hãy kiểm tra hộp thư.';
                                            });
                                          }
                                        } catch (e) {
                                          if (ctx.mounted) {
                                            setLocal(() {
                                              switchingMode = false;
                                              modeError = e
                                                  .toString()
                                                  .replaceFirst('Exception: ', '');
                                            });
                                          }
                                        }
                                      },
                                child: const Text(
                                  'Quên mật khẩu?',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                                ),
                              )
                            else
                              const SizedBox.shrink(),
                            if (_api.hasPendingEmailVerification)
                              TextButton(
                                onPressed: switchingMode
                                    ? null
                                    : () async {
                                        setLocal(() {
                                          switchingMode = true;
                                          modeError = '';
                                          emailHintMsg = '';
                                        });
                                        try {
                                          await _api.resendPendingEmailVerification();
                                          if (ctx.mounted) {
                                            setLocal(() {
                                              switchingMode = false;
                                              emailHintMsg =
                                                  'Đã gửi lại email xác minh. Hãy kiểm tra hộp thư (kể cả Spam).';
                                            });
                                          }
                                        } catch (e) {
                                          if (ctx.mounted) {
                                            setLocal(() {
                                              switchingMode = false;
                                              modeError = e
                                                  .toString()
                                                  .replaceFirst('Exception: ', '');
                                            });
                                          }
                                        }
                                      },
                                child: const Text(
                                  'Gửi lại email xác minh',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF7DD3FC)),
                                ),
                              ),
                          ],
                        ),
                        const Divider(color: Color(0xFF1E2836), height: 22),
                        FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(44),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          onPressed: switchingMode
                              ? null
                              : () async {
                                  setLocal(() {
                                    switchingMode = true;
                                    modeError = '';
                                    emailHintMsg = '';
                                  });
                                  try {
                                    await _api.loginWithGoogle();
                                    await _refresh();
                                    if (_devices.isEmpty) {
                                      await _api.provisionDefaultEsp32HomeFirebase(
                                        createRooms: _customRooms.isEmpty,
                                        createDevices: true,
                                        seedHardware: false,
                                      );
                                      await _refresh(silent: true);
                                    }
                                    if (ctx.mounted) Navigator.pop(ctx);
                                    _showSnack('Đã đăng nhập Google và liên kết Firebase Cloud!');
                                  } catch (e) {
                                    if (ctx.mounted) {
                                      setLocal(() {
                                        switchingMode = false;
                                        modeError = e
                                            .toString()
                                            .replaceFirst('Exception: ', '');
                                      });
                                    }
                                  }
                                },
                          icon: const Icon(Icons.login, size: 18),
                          label: Text(
                            switchingMode
                                ? 'Đang đăng nhập...'
                                : 'Đăng nhập bằng Google (1 chạm)',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(height: 12),
                        const Text(
                          'Hoặc dán Token kết nối từ bản Web (dự phòng):',
                          style: TextStyle(fontSize: 11.5, color: Color(0xFF64748B)),
                        ),
                        const SizedBox(height: 6),
                        TextField(
                          controller: fbSwitchTokenCtrl,
                          obscureText: true,
                          decoration: const InputDecoration(
                            labelText: 'Token kết nối Firebase',
                            hintText: 'Dán token từ bản Web',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(40),
                          ),
                          onPressed: switchingMode
                              ? null
                              : () async {
                                  setLocal(() {
                                    switchingMode = true;
                                    modeError = '';
                                    emailHintMsg = '';
                                  });
                                  try {
                                    await _api.loginWithFirebaseToken(
                                        fbSwitchTokenCtrl.text);
                                    await _refresh();
                                    if (_devices.isEmpty) {
                                      await _api.provisionDefaultEsp32HomeFirebase(
                                        createRooms: _customRooms.isEmpty,
                                        createDevices: true,
                                        seedHardware: false,
                                      );
                                      await _refresh(silent: true);
                                    }
                                    if (ctx.mounted) Navigator.pop(ctx);
                                    _showSnack('Đã liên kết tài khoản Firebase Cloud!');
                                  } catch (e) {
                                    if (ctx.mounted) {
                                      setLocal(() {
                                        switchingMode = false;
                                        modeError = e
                                            .toString()
                                            .replaceFirst('Exception: ', '');
                                      });
                                    }
                                  }
                                },
                          child: Text(
                            switchingMode
                                ? 'Đang liên kết...'
                                : 'Liên kết bằng Token',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                      ] else if (modeDraft == 'firebase') ...[
                        const Text(
                          'Ứng dụng đang đồng bộ trực tiếp qua Firebase Cloud Firestore (mặc định, không cần VPS).',
                          style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                        ),
                        const SizedBox(height: 8),
                        FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFF0C2236),
                            foregroundColor: const Color(0xFF7DD3FC),
                          ),
                          onPressed: () {
                            Navigator.pop(ctx);
                            _openBlePairingSheet();
                          },
                          icon: const Icon(Icons.bluetooth_searching, size: 17),
                          label: const Text('Mở trình ghép đôi ESP32 tự động', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                        ),
                        const SizedBox(height: 8),
                        endpointTile('User UID (dùng cho ESP32 / Android)', _api.firebaseUid),
                        endpointTile('Firestore REST Endpoint (devices)', _api.firestoreDevicesEndpoint),
                        const SizedBox(height: 12),
                        TextField(
                          controller: nodeCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Mã bo mạch ESP32 (NODE_ID)',
                            hintText: 'esp32_s3_phong_ngu',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: aiUrlCtrl,
                          keyboardType: TextInputType.url,
                          decoration: const InputDecoration(
                            labelText: 'Địa chỉ AI / Xiaozhi Server (tùy chọn)',
                            hintText: 'https://xiaozhi.example.com',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: vpsCtrl,
                          keyboardType: TextInputType.url,
                          decoration: const InputDecoration(
                            labelText: 'Địa chỉ VPS cũ / Cầu nối Tuya (tùy chọn)',
                            hintText: 'Để trống nếu chạy độc lập bằng Firebase',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        if (testStatus.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(
                            testStatus,
                            style: TextStyle(
                              fontSize: 12,
                              color: testStatus.startsWith('OK')
                                  ? const Color(0xFF34D399)
                                  : const Color(0xFFFCA5A5),
                            ),
                          ),
                        ],
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: testing
                                    ? null
                                    : () async {
                                        setLocal(() {
                                          testing = true;
                                          testStatus = 'Đang kiểm tra...';
                                        });
                                        final msg = await _api
                                            .testAssistantApi()
                                            .catchError((e) => 'Lỗi: $e');
                                        setLocal(() {
                                          testing = false;
                                          testStatus = msg;
                                        });
                                      },
                                child: Text(testing ? 'Đang thử...' : 'Kiểm tra Firebase'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: FilledButton(
                                style: FilledButton.styleFrom(
                                  backgroundColor: const Color(0xFFF59E0B),
                                  foregroundColor: const Color(0xFF090D12),
                                ),
                                onPressed: () async {
                                  await _api.saveSystemSettingsFirebase(
                                    nodeIdDraft: nodeCtrl.text,
                                    aiUrlDraft: aiUrlCtrl.text,
                                    vpsUrlDraft: vpsCtrl.text,
                                  );
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  _showSnack('Đã lưu cấu hình lên Firebase.');
                                },
                                child: const Text('Lưu cấu hình',
                                    style: TextStyle(fontWeight: FontWeight.w700)),
                              ),
                            ),
                          ],
                        ),
                      ] else ...[
                        const Text(
                          'Chế độ VPS riêng: kết nối & chỉnh sửa địa chỉ VPS khi cần. Mặc định ứng dụng dùng Firebase.',
                          style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: vpsCtrl,
                          keyboardType: TextInputType.url,
                          decoration: const InputDecoration(
                            labelText: 'Địa chỉ VPS',
                            hintText: 'http://IP_VPS/home',
                            border: OutlineInputBorder(),
                          ),
                          onChanged: (_) => setLocal(() {}),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: vpsPwCtrl,
                          obscureText: true,
                          decoration: const InputDecoration(
                            labelText: 'Mật khẩu VPS (cần khi đăng nhập / chuyển sang VPS)',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: aiUrlCtrl,
                          keyboardType: TextInputType.url,
                          decoration: const InputDecoration(
                            labelText: 'Địa chỉ AI / Xiaozhi Server (tùy chọn)',
                            hintText: 'http://IP_VPS/xiaozhi',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: apiKeyCtrl,
                          obscureText: hideKey,
                          decoration: InputDecoration(
                            labelText: 'API Key (X-Api-Key từ CREDENTIALS.txt)',
                            border: const OutlineInputBorder(),
                            suffixIcon: IconButton(
                              icon: Icon(hideKey ? Icons.visibility : Icons.visibility_off, size: 18),
                              onPressed: () => setLocal(() => hideKey = !hideKey),
                            ),
                          ),
                        ),
                        if (!_api.isFirebaseMode) ...[
                          const SizedBox(height: 12),
                          const Text(
                            'Endpoint để dán vào Xiaozhi / AI Tool (kèm header X-Api-Key):',
                            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF9FB0C3)),
                          ),
                          endpointTile('GET Trạng thái thiết bị', statusUrl),
                          endpointTile('POST Bật/tắt thiết bị', setUrl),
                          endpointTile('POST Gửi lệnh IR/RF ESP32-S3', hwUrl),
                        ],
                        if (modeError.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(
                            modeError,
                            style: const TextStyle(fontSize: 12, color: Color(0xFFFCA5A5)),
                          ),
                        ],
                        if (testStatus.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(
                            testStatus,
                            style: TextStyle(
                              fontSize: 12,
                              color: testStatus.startsWith('OK')
                                  ? const Color(0xFF34D399)
                                  : const Color(0xFFFCA5A5),
                            ),
                          ),
                        ],
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: testing || switchingMode
                                    ? null
                                    : () async {
                                        await _api.saveBaseUrl(vpsCtrl.text);
                                        await _api.saveAiConfig(
                                            aiUrlCtrl.text, apiKeyCtrl.text);
                                        if (_api.isFirebaseMode) {
                                          if (ctx.mounted) Navigator.pop(ctx);
                                          _showSnack('Đã lưu địa chỉ VPS (vẫn giữ Firebase).');
                                          return;
                                        }
                                        setLocal(() {
                                          testing = true;
                                          testStatus = 'Đang kiểm tra...';
                                        });
                                        final msg = await _api
                                            .testAssistantApi()
                                            .catchError((e) => 'Lỗi: $e');
                                        setLocal(() {
                                          testing = false;
                                          testStatus = msg;
                                        });
                                      },
                                child: Text(_api.isFirebaseMode
                                    ? 'Chỉ lưu VPS'
                                    : (testing ? 'Đang thử...' : 'Test API AI')),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: FilledButton(
                                style: FilledButton.styleFrom(
                                  backgroundColor: const Color(0xFFF59E0B),
                                  foregroundColor: const Color(0xFF090D12),
                                ),
                                onPressed: switchingMode
                                    ? null
                                    : () async {
                                        setLocal(() {
                                          switchingMode = true;
                                          modeError = '';
                                        });
                                        try {
                                          await _api.saveBaseUrl(vpsCtrl.text);
                                          await _api.saveAiConfig(
                                              aiUrlCtrl.text, apiKeyCtrl.text);
                                          if (vpsPwCtrl.text.isNotEmpty ||
                                              _api.isFirebaseMode) {
                                            final ok =
                                                await _api.login(vpsPwCtrl.text);
                                            if (!ok) {
                                              if (ctx.mounted) {
                                                setLocal(() {
                                                  switchingMode = false;
                                                  modeError =
                                                      'Sai mật khẩu hoặc không đúng địa chỉ VPS.';
                                                });
                                              }
                                              return;
                                            }
                                            await _refresh();
                                          }
                                          if (ctx.mounted) Navigator.pop(ctx);
                                          _showSnack(
                                              'Đã lưu & kết nối chế độ VPS riêng.');
                                        } catch (e) {
                                          if (ctx.mounted) {
                                            setLocal(() {
                                              switchingMode = false;
                                              modeError = e
                                                  .toString()
                                                  .replaceFirst('Exception: ', '');
                                            });
                                          }
                                        }
                                      },
                                child: Text(
                                  switchingMode
                                      ? 'Đang nối...'
                                      : (_api.isFirebaseMode ||
                                              vpsPwCtrl.text.isNotEmpty
                                          ? 'Lưu & Kết nối VPS'
                                          : 'Lưu cấu hình'),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _headerIconButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
    bool spinning = false,
  }) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          height: 36,
          width: 36,
          decoration: BoxDecoration(
            color: const Color(0xFF10161E).withValues(alpha: 0.92),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: const Color(0xFF232F3E)),
          ),
          alignment: Alignment.center,
          child: spinning
              ? const SizedBox(
                  width: 15,
                  height: 15,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF9FB0C3)),
                )
              : Icon(icon, size: 17, color: const Color(0xFF9FB0C3)),
        ),
      ),
    );
  }

  Widget _headerPillButton({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
    bool accentGreen = false,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: accentGreen
              ? const Color(0xFF0E2D24).withValues(alpha: 0.95)
              : const Color(0xFF10161E).withValues(alpha: 0.92),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: accentGreen ? const Color(0xFF1D6E52) : const Color(0xFF232F3E),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: accentGreen ? const Color(0xFF34D399) : const Color(0xFF9FB0C3)),
            const SizedBox(width: 5),
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: accentGreen ? const Color(0xFF34D399) : const Color(0xFFE2E8F0),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildToggleSwitch({
    required bool isOn,
    required Color accent,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        width: 50,
        height: 28,
        padding: const EdgeInsets.all(2),
        decoration: BoxDecoration(
          color: isOn
              ? const Color(0xFF090D12).withValues(alpha: 0.42)
              : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: isOn
                ? Colors.white.withValues(alpha: 0.38)
                : Colors.white.withValues(alpha: 0.16),
          ),
        ),
        child: AnimatedAlign(
          duration: const Duration(milliseconds: 160),
          alignment: isOn ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            width: 22,
            height: 22,
            decoration: const BoxDecoration(
              color: Color(0xFF090D12),
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: isOn
                ? Container(
                    width: 2,
                    height: 9,
                    decoration: BoxDecoration(
                      color: accent,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  )
                : Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFF64748B), width: 1.5),
                    ),
                  ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_booting) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!_loggedIn) {
      return Scaffold(
        body: Stack(
          fit: StackFit.expand,
          children: [
            Opacity(
              opacity: 0.2,
              child: Image.asset('assets/rooms/all.jpg', fit: BoxFit.cover),
            ),
            Container(color: const Color(0xFF070A0F).withValues(alpha: 0.8)),
            Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 380),
                  child: Container(
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10161E).withValues(alpha: 0.95),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFF1E2836)),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: const Color(0xFFF59E0B).withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.45)),
                              ),
                              child: const Icon(Icons.home_outlined, color: Color(0xFFF59E0B), size: 22),
                            ),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    _appTitle,
                                    style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Colors.white),
                                  ),
                                  SizedBox(height: 2),
                                  Text(
                                    'Kết nối mặc định qua Firebase Cloud',
                                    style: TextStyle(color: Color(0xFF8B9BB0), fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(3),
                          decoration: BoxDecoration(
                            color: const Color(0xFF090D12),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFF1E2836)),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: InkWell(
                                  onTap: _loading
                                      ? null
                                      : () => setState(() {
                                            _isSignUpMode = false;
                                            _error = null;
                                            _loginHintMsg = '';
                                          }),
                                  borderRadius: BorderRadius.circular(8),
                                  child: Container(
                                    height: 34,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: !_isSignUpMode
                                          ? const Color(0xFF1E293B)
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng nhập',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: !_isSignUpMode
                                            ? Colors.white
                                            : const Color(0xFF8B9BB0),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              Expanded(
                                child: InkWell(
                                  onTap: _loading
                                      ? null
                                      : () => setState(() {
                                            _isSignUpMode = true;
                                            _error = null;
                                            _loginHintMsg = '';
                                          }),
                                  borderRadius: BorderRadius.circular(8),
                                  child: Container(
                                    height: 34,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: _isSignUpMode
                                          ? const Color(0xFF1E293B)
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng ký',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: _isSignUpMode
                                            ? Colors.white
                                            : const Color(0xFF8B9BB0),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _emailCtrl,
                          keyboardType: TextInputType.emailAddress,
                          autocorrect: false,
                          decoration: InputDecoration(
                            labelText: 'Email',
                            hintText: 'ban@example.com',
                            filled: true,
                            fillColor: const Color(0xFF090D12),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _emailPassCtrl,
                          obscureText: _hideEmailPw,
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu',
                            hintText: _isSignUpMode ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu',
                            filled: true,
                            fillColor: const Color(0xFF090D12),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                            suffixIcon: IconButton(
                              icon: Icon(
                                _hideEmailPw ? Icons.visibility : Icons.visibility_off,
                                size: 18,
                              ),
                              onPressed: () => setState(() => _hideEmailPw = !_hideEmailPw),
                            ),
                          ),
                        ),
                        if (_loginHintMsg.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0B1815),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: const Color(0xFF1D6E52)),
                            ),
                            child: Text(
                              _loginHintMsg,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF6EE7B7),
                                height: 1.35,
                              ),
                            ),
                          ),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 10),
                          Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12.5)),
                        ],
                        const SizedBox(height: 14),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(44),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          onPressed: _loading ? null : _doEmailAuth,
                          child: Text(
                            _loading
                                ? 'Đang xử lý...'
                                : (_isSignUpMode
                                    ? 'Tạo tài khoản & Gửi email xác minh'
                                    : 'Đăng nhập bằng Email'),
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            if (!_isSignUpMode)
                              TextButton(
                                onPressed: _loading ? null : _doPasswordReset,
                                child: const Text(
                                  'Quên mật khẩu?',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                                ),
                              )
                            else
                              const SizedBox.shrink(),
                            if (_api.hasPendingEmailVerification)
                              TextButton(
                                onPressed: _loading ? null : _doResendVerify,
                                child: const Text(
                                  'Gửi lại xác minh',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF7DD3FC)),
                                ),
                              ),
                          ],
                        ),
                        const Divider(color: Color(0xFF1E2836), height: 20),
                        FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(42),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          onPressed: _loading ? null : _doGoogleLogin,
                          icon: const Icon(Icons.login, size: 18),
                          label: const Text(
                            'Đăng nhập bằng Google (1 chạm)',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(height: 10),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(42),
                            side: const BorderSide(color: Color(0xFF334155)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          onPressed: _loading ? null : _enterLocalMode,
                          icon: const Icon(Icons.bluetooth_searching, size: 18, color: Color(0xFF7DD3FC)),
                          label: const Text(
                            'Vào app ngay (quét ESP32 trực tiếp)',
                            style: TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF7DD3FC)),
                          ),
                        ),
                        const SizedBox(height: 10),
                        const Text(
                          'Không cần token. Bạn có thể ghép đôi ESP32 trước rồi đăng nhập Email/Google sau trong Cấu hình.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Color(0xFF64748B), fontSize: 11, height: 1.35),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    }

    if (_devicesLoaded && _devices.isEmpty && !_onboardingBypassed) {
      return Scaffold(
        backgroundColor: const Color(0xFF070A0F),
        body: BlePairingSheet(
          isOnboarding: true,
          pairBundle: _api.pairBundle,
          uid: _api.firebaseUid,
          isFirebaseMode: _api.isFirebaseMode,
          onLogout: _api.isFirebaseLinked
              ? () async {
                  await _api.logout();
                  if (!mounted) return;
                  setState(() {
                    _loggedIn = false;
                    _devicesLoaded = false;
                    _onboardingBypassed = false;
                    _devices = [];
                    _hardwareNodes = [];
                    _customRooms = List<_RoomMeta>.from(_defaultEditableRooms);
                    _selectedRoom = 'Tất cả';
                  });
                }
              : null,
          onProvisionComplete: _handleProvisionComplete,
        ),
      );
    }

    final rooms = _rooms;
    final activeRoom = _activeRoom;
    final visible = _visibleDevices;
    final onCount = visible.where((d) => d.isOn).length;

    return Scaffold(
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Subtle full-viewport twilight room ambience
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 450),
            child: Opacity(
              key: ValueKey(activeRoom.imageAsset),
              opacity: 0.24,
              child: SizedBox.expand(
                child: Image.asset(activeRoom.imageAsset, fit: BoxFit.cover),
              ),
            ),
          ),
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color(0xEB070A0F),
                  Color(0xF2070A0F),
                  Color(0xD8070A0F),
                ],
                stops: [0.0, 0.72, 1.0],
              ),
            ),
          ),
          SafeArea(
            child: RefreshIndicator(
              onRefresh: _refresh,
              color: const Color(0xFFF59E0B),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
                children: [
                  // Clean single-row header: Logo + Title + Cấu hình + Đăng xuất
                  Row(
                    children: [
                      Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: const Color(0xFFF59E0B).withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(11),
                          border: Border.all(
                            color: const Color(0xFFF59E0B).withValues(alpha: 0.45),
                          ),
                        ),
                        child: const Icon(Icons.home_outlined, color: Color(0xFFF59E0B), size: 20),
                      ),
                      const SizedBox(width: 10),
                      const Expanded(
                        child: Text(
                          _appTitle,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.2,
                            color: Colors.white,
                            height: 1.2,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      _headerIconButton(
                        icon: Icons.bluetooth_searching,
                        tooltip: 'Ghép đôi ESP32',
                        onTap: _openBlePairingSheet,
                      ),
                      const SizedBox(width: 6),
                      _headerIconButton(
                        icon: Icons.settings_outlined,
                        tooltip: 'Cấu hình hệ thống',
                        onTap: () => _openSettingsSheet(),
                      ),
                      const SizedBox(width: 6),
                      _headerIconButton(
                        icon: Icons.logout,
                        tooltip: 'Đăng xuất',
                        onTap: () async {
                          await _api.logout();
                          setState(() {
                            _loggedIn = false;
                            _devicesLoaded = false;
                            _onboardingBypassed = false;
                            _devices = [];
                            _hardwareNodes = [];
                            _customRooms = _api.isFirebaseMode
                                ? []
                                : List<_RoomMeta>.from(_defaultEditableRooms);
                            _selectedRoom = 'Tất cả';
                          });
                        },
                      ),
                    ],
                  ),

                  const SizedBox(height: 18),

                  // Circular room switcher row (all 6 fit cleanly on phone)
                  SizedBox(
                    height: 70,
                    child: rooms.length <= 6
                        ? Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: rooms.map((r) {
                              final active = r.id == _selectedRoom;
                              return Expanded(
                                child: GestureDetector(
                                  onTap: () => setState(() => _selectedRoom = r.id),
                                  child: Column(
                                    children: [
                                      AnimatedContainer(
                                        duration: const Duration(milliseconds: 180),
                                        width: 44,
                                        height: 44,
                                        decoration: BoxDecoration(
                                          color: active ? Colors.white : const Color(0xFF151E2A),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: active ? Colors.white : const Color(0xFF222F40),
                                          ),
                                          boxShadow: active
                                              ? [
                                                  BoxShadow(
                                                    color: Colors.white.withValues(alpha: 0.16),
                                                    blurRadius: 16,
                                                  ),
                                                ]
                                              : null,
                                        ),
                                        child: Icon(
                                          r.icon,
                                          size: 20,
                                          color: active ? const Color(0xFF0B111A) : const Color(0xFFA5B4C7),
                                        ),
                                      ),
                                      const SizedBox(height: 5),
                                      Text(
                                        r.shortLabel,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w600,
                                          color: active ? Colors.white : const Color(0xFF8B9BB0),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            }).toList(),
                          )
                        : ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: rooms.length,
                            separatorBuilder: (_, __) => const SizedBox(width: 10),
                            itemBuilder: (_, i) {
                              final r = rooms[i];
                              final active = r.id == _selectedRoom;
                              return GestureDetector(
                                onTap: () => setState(() => _selectedRoom = r.id),
                                child: SizedBox(
                                  width: 54,
                                  child: Column(
                                    children: [
                                      AnimatedContainer(
                                        duration: const Duration(milliseconds: 180),
                                        width: 44,
                                        height: 44,
                                        decoration: BoxDecoration(
                                          color: active ? Colors.white : const Color(0xFF151E2A),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: active ? Colors.white : const Color(0xFF222F40),
                                          ),
                                        ),
                                        child: Icon(
                                          r.icon,
                                          size: 20,
                                          color: active ? const Color(0xFF0B111A) : const Color(0xFFA5B4C7),
                                        ),
                                      ),
                                      const SizedBox(height: 5),
                                      Text(
                                        r.shortLabel,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w600,
                                          color: active ? Colors.white : const Color(0xFF8B9BB0),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),

                  const SizedBox(height: 10),

                  // Unified room photo banner with compact floating glass device controls
                  Container(
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      color: const Color(0xFF10161E),
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.55),
                          blurRadius: 28,
                          offset: const Offset(0, 14),
                          spreadRadius: -10,
                        ),
                      ],
                    ),
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: Image.asset(activeRoom.imageAsset, fit: BoxFit.cover),
                        ),
                        Positioned.fill(
                          child: Container(
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [
                                  Color(0x47070A0F),
                                  Color(0x24070A0F),
                                  Color(0xAD070A0F),
                                  Color(0xDB070A0F),
                                ],
                                stops: [0.0, 0.36, 0.76, 1.0],
                              ),
                            ),
                          ),
                        ),
                        Positioned.fill(
                          child: Container(
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.centerLeft,
                                end: Alignment.centerRight,
                                colors: [
                                  Color(0x6B070A0F),
                                  Color(0x10070A0F),
                                ],
                              ),
                            ),
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              // Top row inside photo: room title + compact Thêm
                              Row(
                                children: [
                                  Container(
                                    width: 34,
                                    height: 34,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF090D12).withValues(alpha: 0.60),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: Colors.white.withValues(alpha: 0.20)),
                                    ),
                                    child: Icon(activeRoom.icon, color: activeRoom.accent, size: 17),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          activeRoom.id == 'Tất cả' ? 'Tất cả khu vực' : activeRoom.id,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 16.5,
                                            fontWeight: FontWeight.w800,
                                            color: Colors.white,
                                            shadows: [
                                              Shadow(
                                                color: Color(0xB3000000),
                                                blurRadius: 8,
                                                offset: Offset(0, 2),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(height: 1),
                                        Text(
                                          '$onCount đang bật · ${visible.length} thiết bị',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: Colors.white.withValues(alpha: 0.86),
                                            shadows: const [
                                              Shadow(
                                                color: Color(0xB3000000),
                                                blurRadius: 6,
                                                offset: Offset(0, 1),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  InkWell(
                                    onTap: _openAddDeviceDialog,
                                    borderRadius: BorderRadius.circular(8),
                                    child: Container(
                                      height: 27,
                                      padding: const EdgeInsets.symmetric(horizontal: 8),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF090D12).withValues(alpha: 0.62),
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: Colors.white.withValues(alpha: 0.24)),
                                      ),
                                      child: const Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(Icons.add, size: 13, color: Colors.white),
                                          SizedBox(width: 3),
                                          Text(
                                            'Thêm',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              ),

                              const SizedBox(height: 36),

                              if (_error != null)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: Text(
                                    _error!,
                                    style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12),
                                  ),
                                ),

                              if (visible.isEmpty)
                                Container(
                                  padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 12),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF090D12).withValues(alpha: 0.50),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
                                  ),
                                  child: (_api.isFirebaseMode &&
                                          _customRooms.isEmpty &&
                                          _devices.isEmpty)
                                      ? Column(
                                          children: [
                                            Text(
                                              'Tài khoản Firebase đã sẵn sàng. Bạn có thể tạo phòng & thiết bị mẫu hoặc bấm + Thêm.',
                                              textAlign: TextAlign.center,
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: Colors.white.withValues(alpha: 0.86),
                                              ),
                                            ),
                                            const SizedBox(height: 10),
                                            FilledButton.icon(
                                              style: FilledButton.styleFrom(
                                                backgroundColor: const Color(0xFFF59E0B),
                                                foregroundColor: const Color(0xFF090D12),
                                              ),
                                              onPressed: _seedingSample ? null : _seedSampleHome,
                                              icon: const Icon(Icons.auto_awesome, size: 16),
                                              label: Text(
                                                _seedingSample
                                                    ? 'Đang khởi tạo...'
                                                    : 'Khởi tạo phòng & thiết bị mẫu',
                                                style: const TextStyle(
                                                    fontSize: 12, fontWeight: FontWeight.w700),
                                              ),
                                            ),
                                            const SizedBox(height: 6),
                                            OutlinedButton.icon(
                                              onPressed: _openBlePairingSheet,
                                              icon: const Icon(Icons.bluetooth_searching, size: 16, color: Color(0xFF38BDF8)),
                                              label: const Text('Ghép đôi ESP32', style: TextStyle(fontSize: 12, color: Color(0xFFBAE6FD))),
                                            ),
                                          ],
                                        )
                                      : Text(
                                          'Chưa có thiết bị nào trong $_selectedRoom. Bấm + Thêm để tạo mới.',
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: Colors.white.withValues(alpha: 0.82),
                                          ),
                                        ),
                                )
                              else
                                GridView.builder(
                                  shrinkWrap: true,
                                  physics: const NeverScrollableScrollPhysics(),
                                  itemCount: visible.length,
                                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: 2,
                                    crossAxisSpacing: 8,
                                    mainAxisSpacing: 8,
                                    mainAxisExtent: 98,
                                  ),
                                  itemBuilder: (_, i) {
                                    final d = visible[i];
                                    final meta = _kindMeta(d.kind);
                                    final accent = meta.accent;
                                    final isWarm = d.kind == 'light' ||
                                        d.kind == 'lamp_garden' ||
                                        d.kind == 'rice_cooker';
                                    final barColor = isWarm ? Colors.white : const Color(0xFFFDE047);
                                    final cardRadius = BorderRadius.circular(13);

                                    return AnimatedContainer(
                                      duration: const Duration(milliseconds: 260),
                                      curve: Curves.easeOutCubic,
                                      decoration: BoxDecoration(
                                        borderRadius: cardRadius,
                                        gradient: d.isOn
                                            ? LinearGradient(
                                                begin: Alignment.topCenter,
                                                end: Alignment.bottomCenter,
                                                stops: const [0.0, 0.54, 1.0],
                                                colors: [
                                                  accent.withValues(alpha: 0.14),
                                                  accent.withValues(alpha: 0.38),
                                                  accent.withValues(alpha: 0.86),
                                                ],
                                              )
                                            : LinearGradient(
                                                begin: Alignment.topCenter,
                                                end: Alignment.bottomCenter,
                                                colors: [
                                                  const Color(0xFF0C121A).withValues(alpha: 0.24),
                                                  const Color(0xFF0C121A).withValues(alpha: 0.50),
                                                ],
                                              ),
                                        border: Border.all(
                                          width: d.isOn ? 1.2 : 1.0,
                                          color: d.isOn
                                              ? accent.withValues(alpha: 0.82)
                                              : Colors.white.withValues(alpha: 0.18),
                                        ),
                                        boxShadow: d.isOn
                                            ? [
                                                BoxShadow(
                                                  color: accent.withValues(alpha: 0.48),
                                                  blurRadius: 16,
                                                  offset: const Offset(0, 6),
                                                  spreadRadius: -7,
                                                ),
                                              ]
                                            : null,
                                      ),
                                      child: ClipRRect(
                                        borderRadius: cardRadius,
                                        child: Material(
                                          color: Colors.transparent,
                                          child: InkWell(
                                            borderRadius: cardRadius,
                                            splashColor: accent.withValues(alpha: 0.24),
                                            highlightColor: Colors.white.withValues(alpha: 0.06),
                                            onTap: () => _toggleDevice(d),
                                            child: Stack(
                                              children: [
                                                Padding(
                                                  padding: const EdgeInsets.fromLTRB(8, 8, 8, 11),
                                                  child: Column(
                                                    crossAxisAlignment: CrossAxisAlignment.start,
                                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                    children: [
                                                      Row(
                                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                        crossAxisAlignment: CrossAxisAlignment.start,
                                                        children: [
                                                          Container(
                                                            width: 28,
                                                            height: 28,
                                                            decoration: BoxDecoration(
                                                              color: d.isOn
                                                                  ? const Color(0xFF070A0F).withValues(alpha: 0.34)
                                                                  : Colors.white.withValues(alpha: 0.08),
                                                              borderRadius: BorderRadius.circular(8),
                                                              border: Border.all(
                                                                color: d.isOn
                                                                    ? Colors.white.withValues(alpha: 0.26)
                                                                    : Colors.white.withValues(alpha: 0.14),
                                                              ),
                                                            ),
                                                            child: Icon(
                                                              meta.icon,
                                                              size: 16,
                                                              color: d.isOn ? accent : const Color(0xFF94A3B8),
                                                            ),
                                                          ),
                                                          AnimatedContainer(
                                                            duration: const Duration(milliseconds: 160),
                                                            width: 36,
                                                            height: 19,
                                                            padding: const EdgeInsets.all(2),
                                                            decoration: BoxDecoration(
                                                              color: d.isOn
                                                                  ? const Color(0xFF090D12).withValues(alpha: 0.44)
                                                                  : Colors.white.withValues(alpha: 0.10),
                                                              borderRadius: BorderRadius.circular(999),
                                                              border: Border.all(
                                                                color: d.isOn
                                                                    ? Colors.white.withValues(alpha: 0.40)
                                                                    : Colors.white.withValues(alpha: 0.22),
                                                              ),
                                                            ),
                                                            child: AnimatedAlign(
                                                              duration: const Duration(milliseconds: 160),
                                                              alignment: d.isOn
                                                                  ? Alignment.centerRight
                                                                  : Alignment.centerLeft,
                                                              child: Container(
                                                                width: 13,
                                                                height: 13,
                                                                decoration: const BoxDecoration(
                                                                  color: Color(0xFF090D12),
                                                                  shape: BoxShape.circle,
                                                                ),
                                                                alignment: Alignment.center,
                                                                child: d.isOn
                                                                    ? Container(
                                                                        width: 1.8,
                                                                        height: 6,
                                                                        decoration: BoxDecoration(
                                                                          color: accent,
                                                                          borderRadius: BorderRadius.circular(2),
                                                                        ),
                                                                      )
                                                                    : Container(
                                                                        width: 5,
                                                                        height: 5,
                                                                        decoration: BoxDecoration(
                                                                          shape: BoxShape.circle,
                                                                          border: Border.all(
                                                                            color: const Color(0xFF94A3B8),
                                                                            width: 1.3,
                                                                          ),
                                                                        ),
                                                                      ),
                                                              ),
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                      Text(
                                                        d.name,
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: const TextStyle(
                                                          fontSize: 12.5,
                                                          fontWeight: FontWeight.w700,
                                                          color: Colors.white,
                                                          letterSpacing: 0.2,
                                                          shadows: [
                                                            Shadow(
                                                              color: Color(0x80000000),
                                                              blurRadius: 5,
                                                              offset: Offset(0, 1),
                                                            ),
                                                          ],
                                                        ),
                                                      ),
                                                      Container(
                                                        padding: const EdgeInsets.only(top: 4),
                                                        decoration: BoxDecoration(
                                                          border: Border(
                                                            top: BorderSide(
                                                              color: d.isOn
                                                                  ? Colors.white.withValues(alpha: 0.25)
                                                                  : Colors.white.withValues(alpha: 0.14),
                                                            ),
                                                          ),
                                                        ),
                                                        child: Row(
                                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                          children: [
                                                            Expanded(
                                                              child: Row(
                                                                children: [
                                                                  Container(
                                                                    width: 5,
                                                                    height: 5,
                                                                    decoration: BoxDecoration(
                                                                      shape: BoxShape.circle,
                                                                      color: d.isOn
                                                                          ? barColor
                                                                          : Colors.white.withValues(alpha: 0.40),
                                                                      boxShadow: d.isOn
                                                                          ? [
                                                                              BoxShadow(
                                                                                color: barColor.withValues(alpha: 0.9),
                                                                                blurRadius: 5,
                                                                              ),
                                                                            ]
                                                                          : null,
                                                                    ),
                                                                  ),
                                                                  const SizedBox(width: 4),
                                                                  Flexible(
                                                                    child: Text(
                                                                      d.isOn ? 'Đang bật' : 'Đang tắt',
                                                                      maxLines: 1,
                                                                      overflow: TextOverflow.ellipsis,
                                                                      style: TextStyle(
                                                                        fontSize: 10,
                                                                        fontWeight: FontWeight.w600,
                                                                        color: Colors.white.withValues(alpha: 0.90),
                                                                        shadows: const [
                                                                          Shadow(
                                                                            color: Color(0x80000000),
                                                                            blurRadius: 3,
                                                                            offset: Offset(0, 1),
                                                                          ),
                                                                        ],
                                                                      ),
                                                                    ),
                                                                  ),
                                                                ],
                                                              ),
                                                            ),
                                                            InkWell(
                                                              onTap: () => _openEditDeviceDialog(d),
                                                              borderRadius: BorderRadius.circular(5),
                                                              child: Padding(
                                                                padding: const EdgeInsets.all(2),
                                                                child: Icon(
                                                                  Icons.edit_outlined,
                                                                  size: 13,
                                                                  color: Colors.white.withValues(alpha: 0.85),
                                                                ),
                                                              ),
                                                            ),
                                                          ],
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                                Positioned(
                                                  bottom: 4,
                                                  left: 0,
                                                  right: 0,
                                                  child: Center(
                                                    child: AnimatedContainer(
                                                      duration: const Duration(milliseconds: 260),
                                                      width: 20,
                                                      height: 2.5,
                                                      decoration: BoxDecoration(
                                                        borderRadius: BorderRadius.circular(999),
                                                        color: d.isOn
                                                            ? barColor
                                                            : Colors.white.withValues(alpha: 0.28),
                                                        boxShadow: d.isOn
                                                            ? [
                                                                BoxShadow(
                                                                  color: barColor.withValues(alpha: 0.85),
                                                                  blurRadius: 8,
                                                                ),
                                                              ]
                                                            : null,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ),
                                    );
                                  },
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),

                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
