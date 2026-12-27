import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'api_service.dart';
import 'rtsp_view.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  MediaKit.ensureInitialized();
  runApp(const QuanGiaApp());
}

const _appTitle = 'MÁY TÍNH MŨI NÉ SMART';

class _RoomMeta {
  final String id;
  final String shortLabel;
  final String iconKey;
  final int accentValue;
  final String imageKey;

  const _RoomMeta({
    required this.id,
    required this.shortLabel,
    required this.iconKey,
    required this.accentValue,
    required this.imageKey,
  });

  IconData get icon => _roomIconFor(iconKey);
  Color get accent => Color(accentValue);
  String get imageAsset => _roomImageFor(imageKey);

  Map<String, dynamic> toJson() => {
        'id': id,
        'shortLabel': shortLabel,
        'iconKey': iconKey,
        'accentValue': accentValue,
        'imageKey': imageKey,
      };

  factory _RoomMeta.fromJson(Map<String, dynamic> j) => _RoomMeta(
        id: (j['id'] ?? '').toString(),
        shortLabel: (j['shortLabel'] ?? j['id'] ?? '').toString(),
        iconKey: (j['iconKey'] ?? 'sofa').toString(),
        accentValue: j['accentValue'] is int ? j['accentValue'] as int : 0xFF38BDF8,
        imageKey: (j['imageKey'] ?? 'all').toString(),
      );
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

const _cameraBrands = ['Yoosee', 'Tapo', 'Imou', 'Ezviz', 'Hikvision', 'Dahua', 'Khác'];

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
  bool _loading = false;
  bool _tuyaConnected = false;
  String? _error;
  String _lastUpdated = _formatClock(DateTime.now());

  String _selectedRoom = 'Tất cả';
  String _activeCameraId = '';
  List<_RoomMeta> _customRooms = List<_RoomMeta>.from(_defaultEditableRooms);
  List<HomeDevice> _devices = [];
  List<HomeCamera> _cameras = [];

  final _urlCtrl = TextEditingController();
  final _pwCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _urlCtrl.dispose();
    _pwCtrl.dispose();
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
    }
    _urlCtrl.text = _api.baseUrl;
    if (_api.baseUrl.isNotEmpty && _api.sessionCookie.isNotEmpty) {
      await _refresh(silent: true);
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
      final (devs, cams, tuya) = await _api.fetchState();
      if (!mounted) return;
      setState(() {
        _devices = devs;
        _cameras = cams;
        _tuyaConnected = tuya;
        _loggedIn = true;
        _error = null;
        _lastUpdated = _formatClock(DateTime.now());
      });
    } catch (e) {
      if (!mounted) return;
      if (e.toString().contains('UNAUTHORIZED')) {
        setState(() => _loggedIn = false);
      } else {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _doLogin() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _api.saveBaseUrl(_urlCtrl.text);
      final ok = await _api.login(_pwCtrl.text);
      if (!ok) {
        setState(() => _error = 'Sai mật khẩu hoặc không đúng địa chỉ VPS.');
        return;
      }
      _pwCtrl.clear();
      await _refresh();
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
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
    for (final c in _cameras) {
      if (c.room.isNotEmpty && !known.contains(c.room)) {
        known.add(c.room);
        list.add(_RoomMeta(
          id: c.room,
          shortLabel: c.room,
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

  List<HomeCamera> get _roomCameras => _selectedRoom == 'Tất cả'
      ? _cameras
      : _cameras.where((c) => c.room == _selectedRoom).toList();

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

  Future<void> _openCamerasSheet() async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF10161E),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Camera theo khu vực',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  TextButton.icon(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      await _openAddCameraDialog();
                    },
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text('Thêm'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (_cameras.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 20),
                  child: Text('Chưa có camera nào.', textAlign: TextAlign.center),
                )
              else
                ..._cameras.map((cam) => ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        Icons.videocam,
                        color: cam.online ? const Color(0xFF34D399) : const Color(0xFF64748B),
                      ),
                      title: Text(cam.name),
                      subtitle: Text('${cam.room} · ${cam.brand} · ${cam.id}'),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            tooltip: 'Cài link RTSP trên máy',
                            icon: const Icon(Icons.edit, size: 19),
                            onPressed: () => _configureRtsp(cam),
                          ),
                          IconButton(
                            tooltip: 'Xóa',
                            icon: const Icon(Icons.delete_outline, color: Color(0xFFF87171), size: 19),
                            onPressed: () async {
                              await _api.deleteCamera(cam.id);
                              if (ctx.mounted) Navigator.pop(ctx);
                              await _refresh();
                            },
                          ),
                        ],
                      ),
                      onTap: () => _openRtspPlayer(cam),
                    )),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openAddCameraDialog() async {
    final nameCtrl = TextEditingController();
    String room = _selectedRoom == 'Tất cả' ? 'Sân vườn' : _selectedRoom;
    String brand = 'Yoosee';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          title: const Text('Thêm camera'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Tên camera'),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _customRooms.any((r) => r.id == room)
                    ? room
                    : (_customRooms.isNotEmpty ? _customRooms.first.id : 'Khác'),
                decoration: const InputDecoration(labelText: 'Khu vực'),
                items: (_customRooms.isNotEmpty
                        ? _customRooms.map((r) => r.id).toList()
                        : ['Khác'])
                    .map((id) => DropdownMenuItem(value: id, child: Text(id)))
                    .toList(),
                onChanged: (v) => setLocal(() => room = v ?? room),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: brand,
                decoration: const InputDecoration(labelText: 'Hãng'),
                items: _cameraBrands
                    .map((b) => DropdownMenuItem(value: b, child: Text(b)))
                    .toList(),
                onChanged: (v) => setLocal(() => brand = v ?? brand),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Lưu')),
          ],
        ),
      ),
    );
    if (ok == true && nameCtrl.text.trim().isNotEmpty) {
      try {
        await _api.addCamera(nameCtrl.text.trim(), room, brand);
        await _refresh();
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
      }
    }
  }

  Future<void> _configureRtsp(HomeCamera cam) async {
    final (savedUrl, savedProto) = await _api.loadRtspConfig(cam.id);
    final urlCtrl = TextEditingController(text: savedUrl);
    String proto = savedProto;
    if (!mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          title: Text('RTSP · ${cam.name}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: urlCtrl,
                decoration: const InputDecoration(
                  labelText: 'Link RTSP (lưu riêng trên máy)',
                  hintText: 'rtsp://USER:PASS@IP:554/onvif2',
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: proto,
                decoration: const InputDecoration(labelText: 'Giao thức'),
                items: const [
                  DropdownMenuItem(value: 'udp', child: Text('UDP (khuyên dùng cho Yoosee)')),
                  DropdownMenuItem(value: 'tcp', child: Text('TCP (Tapo / Imou / Hikvision)')),
                ],
                onChanged: (v) => setLocal(() => proto = v ?? 'udp'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Lưu')),
          ],
        ),
      ),
    );
    if (ok == true) {
      await _api.saveRtspConfig(cam.id, urlCtrl.text, proto);
      _showSnack('Đã lưu link RTSP trên điện thoại.');
    }
  }

  Future<void> _openRtspPlayer(HomeCamera cam) async {
    final (url, proto) = await _api.loadRtspConfig(cam.id);
    if (url.isEmpty) {
      await _configureRtsp(cam);
      return;
    }
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => RtspLiveView(title: cam.name, rtspUrl: url, transport: proto),
      ),
    );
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
    final camCount = _cameras.where((c) => c.room == room.id).length;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF111720),
        title: const Text('Xóa khu vực?'),
        content: Text(
          devCount > 0 || camCount > 0
              ? 'Xóa "${room.id}"? ($devCount thiết bị, $camCount camera sẽ chuyển sang khu vực còn lại.)'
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
    final aiUrlCtrl = TextEditingController(text: _api.aiServerUrl);
    final apiKeyCtrl = TextEditingController(text: _api.assistantApiKey);
    bool hideKey = true;
    String testStatus = '';
    bool testing = false;
    String tab = initialTab;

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
                          tabChip('ai', 'AI & API'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    if (tab == 'general') ...[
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
                      actionTile(
                        icon: Icons.videocam_outlined,
                        accent: const Color(0xFF38BDF8),
                        title: 'Camera',
                        subtitle: 'Xem trực tiếp và thêm/sửa camera',
                        badge: '${_cameras.length} cam',
                        badgeColor: const Color(0xFF38BDF8),
                        onTap: () {
                          Navigator.pop(ctx);
                          _openCamerasSheet();
                        },
                      ),
                      actionTile(
                        icon: Icons.cloud_outlined,
                        accent: _tuyaConnected ? const Color(0xFF34D399) : const Color(0xFF94A3B8),
                        title: 'Trạng thái Tuya',
                        subtitle: 'Chạm để đồng bộ lại thiết bị từ VPS',
                        badge: _tuyaConnected ? 'Đã nối' : 'Chưa nối',
                        badgeColor: _tuyaConnected ? const Color(0xFF34D399) : const Color(0xFF94A3B8),
                        onTap: () async {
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
                          final camCount = _cameras.where((c) => c.room == r.id).length;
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
                                        'Nhãn: ${r.shortLabel} · $devCount thiết bị · $camCount cam',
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

                    if (tab == 'ai') ...[
                      const Text(
                        'Cả APK và AI (Xiaozhi) đều kết nối qua VPS trung tâm. X-Api-Key chỉ lưu trên máy bạn.',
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
                      const SizedBox(height: 12),
                      const Text(
                        'Endpoint để dán vào Xiaozhi / AI Tool (kèm header X-Api-Key):',
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF9FB0C3)),
                      ),
                      endpointTile('GET Trạng thái thiết bị & camera', statusUrl),
                      endpointTile('POST Bật/tắt thiết bị', setUrl),
                      endpointTile('POST Gửi lệnh IR/RF ESP32-S3', hwUrl),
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
                                      await _api.saveBaseUrl(vpsCtrl.text);
                                      await _api.saveAiConfig(aiUrlCtrl.text, apiKeyCtrl.text);
                                      final msg = await _api.testAssistantApi().catchError((e) => 'Lỗi: $e');
                                      setLocal(() {
                                        testing = false;
                                        testStatus = msg;
                                      });
                                    },
                              child: Text(testing ? 'Đang thử...' : 'Test API AI'),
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
                                await _api.saveBaseUrl(vpsCtrl.text);
                                await _api.saveAiConfig(aiUrlCtrl.text, apiKeyCtrl.text);
                                _urlCtrl.text = _api.baseUrl;
                                if (ctx.mounted) Navigator.pop(ctx);
                                _showSnack('Đã lưu cấu hình VPS & API AI.');
                              },
                              child: const Text('Lưu cấu hình', style: TextStyle(fontWeight: FontWeight.w700)),
                            ),
                          ),
                        ],
                      ),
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
                                    'Đăng nhập để điều khiển thiết bị',
                                    style: TextStyle(color: Color(0xFF8B9BB0), fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 18),
                        TextField(
                          controller: _urlCtrl,
                          keyboardType: TextInputType.url,
                          decoration: InputDecoration(
                            labelText: 'Địa chỉ VPS',
                            hintText: 'http://IP_VPS/home',
                            filled: true,
                            fillColor: const Color(0xFF090D12),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _pwCtrl,
                          obscureText: true,
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu',
                            filled: true,
                            fillColor: const Color(0xFF090D12),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12.5)),
                        ],
                        const SizedBox(height: 16),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF090D12),
                            minimumSize: const Size.fromHeight(44),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          onPressed: _loading ? null : _doLogin,
                          child: Text(
                            _loading ? 'Đang đăng nhập...' : 'Đăng nhập',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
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

    final rooms = _rooms;
    final activeRoom = _activeRoom;
    final visible = _visibleDevices;
    final roomCams = _roomCameras;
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
                          setState(() => _loggedIn = false);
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
                                  child: Text(
                                    'Chưa có thiết bị nào trong $_selectedRoom. Bấm + Thêm để tạo mới.',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.82)),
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

                  // Inline connected camera video frame for the active room
                  if (roomCams.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Builder(
                      builder: (_) {
                        final inlineCam = roomCams.firstWhere(
                          (c) => c.id == _activeCameraId,
                          orElse: () => roomCams.first,
                        );
                        String fallbackImg = activeRoom.imageAsset;
                        for (final rm in rooms) {
                          if (rm.id == inlineCam.room) {
                            fallbackImg = rm.imageAsset;
                            break;
                          }
                        }
                        final liveUrl = _api.baseUrl.isNotEmpty
                            ? '${_api.baseUrl}/api/camera/live?id=${Uri.encodeComponent(inlineCam.id)}'
                            : '';

                        return Container(
                          clipBehavior: Clip.antiAlias,
                          decoration: BoxDecoration(
                            color: const Color(0xFF0D131B),
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.48),
                                blurRadius: 24,
                                offset: const Offset(0, 12),
                                spreadRadius: -10,
                              ),
                            ],
                          ),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 28,
                                      height: 28,
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF38BDF8).withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.35)),
                                      ),
                                      child: const Icon(Icons.videocam_outlined, size: 15, color: Color(0xFF38BDF8)),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            inlineCam.name,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Colors.white),
                                          ),
                                          Text(
                                            '${inlineCam.room} · ${inlineCam.brand}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontSize: 10.5, color: Color(0xFF8B9BB0)),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (roomCams.length > 1) ...[
                                      for (var idx = 0; idx < roomCams.length; idx++) ...[
                                        InkWell(
                                          onTap: () => setState(() => _activeCameraId = roomCams[idx].id),
                                          borderRadius: BorderRadius.circular(7),
                                          child: Container(
                                            height: 25,
                                            padding: const EdgeInsets.symmetric(horizontal: 7),
                                            margin: const EdgeInsets.only(right: 4),
                                            alignment: Alignment.center,
                                            decoration: BoxDecoration(
                                              color: roomCams[idx].id == inlineCam.id
                                                  ? const Color(0xFFF59E0B).withValues(alpha: 0.18)
                                                  : Colors.white.withValues(alpha: 0.05),
                                              borderRadius: BorderRadius.circular(7),
                                              border: Border.all(
                                                color: roomCams[idx].id == inlineCam.id
                                                    ? const Color(0xFFF59E0B).withValues(alpha: 0.6)
                                                    : Colors.white.withValues(alpha: 0.12),
                                              ),
                                            ),
                                            child: Text(
                                              'C${idx + 1}',
                                              style: TextStyle(
                                                fontSize: 10.5,
                                                fontWeight: FontWeight.w600,
                                                color: roomCams[idx].id == inlineCam.id
                                                    ? const Color(0xFFFCD34D)
                                                    : const Color(0xFF9FB0C3),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ],
                                    InkWell(
                                      onTap: () => _openRtspPlayer(inlineCam),
                                      borderRadius: BorderRadius.circular(7),
                                      child: Container(
                                        height: 26,
                                        padding: const EdgeInsets.symmetric(horizontal: 8),
                                        alignment: Alignment.center,
                                        decoration: BoxDecoration(
                                          color: Colors.white.withValues(alpha: 0.07),
                                          borderRadius: BorderRadius.circular(7),
                                          border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
                                        ),
                                        child: const Text(
                                          'Xem lớn',
                                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: Colors.white),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              InkWell(
                                onTap: () => _openRtspPlayer(inlineCam),
                                child: ConstrainedBox(
                                  constraints: const BoxConstraints(maxHeight: 225),
                                  child: AspectRatio(
                                    aspectRatio: 16 / 9,
                                    child: Stack(
                                      fit: StackFit.expand,
                                      children: [
                                        if (liveUrl.isNotEmpty)
                                          Image.network(
                                            liveUrl,
                                            headers: _api.sessionCookie.isNotEmpty
                                                ? {'Cookie': _api.sessionCookie}
                                                : null,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, __, ___) =>
                                                Image.asset(fallbackImg, fit: BoxFit.cover),
                                          )
                                        else
                                          Image.asset(fallbackImg, fit: BoxFit.cover),
                                        Container(
                                          decoration: const BoxDecoration(
                                            gradient: LinearGradient(
                                              begin: Alignment.topCenter,
                                              end: Alignment.bottomCenter,
                                              colors: [
                                                Color(0x38070A0F),
                                                Color(0x00070A0F),
                                                Color(0xA6070A0F),
                                              ],
                                            ),
                                          ),
                                        ),
                                        Positioned(
                                          right: 10,
                                          bottom: 8,
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                            decoration: BoxDecoration(
                                              color: Colors.black.withValues(alpha: 0.65),
                                              borderRadius: BorderRadius.circular(6),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Container(
                                                  width: 6,
                                                  height: 6,
                                                  decoration: BoxDecoration(
                                                    shape: BoxShape.circle,
                                                    color: inlineCam.online
                                                        ? const Color(0xFF34D399)
                                                        : const Color(0xFF94A3B8),
                                                  ),
                                                ),
                                                const SizedBox(width: 5),
                                                Text(
                                                  '$_lastUpdated · RTSP',
                                                  style: const TextStyle(
                                                    fontSize: 10,
                                                    fontFamily: 'monospace',
                                                    color: Colors.white,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],

                  const SizedBox(height: 12),

                  // Realtime status line
                  Wrap(
                    spacing: 16,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.sensors, size: 15, color: Color(0xFF34D399)),
                          SizedBox(width: 5),
                          Text(
                            'Trực tiếp',
                            style: TextStyle(
                              fontSize: 12,
                              color: Color(0xFF34D399),
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.access_time, size: 14, color: Color(0xFF5D6C80)),
                          const SizedBox(width: 5),
                          Text(
                            'Cập nhật $_lastUpdated',
                            style: const TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                          ),
                        ],
                      ),
                    ],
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
