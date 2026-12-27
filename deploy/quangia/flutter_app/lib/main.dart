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

const _appTitle = 'HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ';

class _RoomMeta {
  final String id;
  final String shortLabel;
  final IconData icon;
  final Color accent;
  final String imageAsset;

  const _RoomMeta({
    required this.id,
    required this.shortLabel,
    required this.icon,
    required this.accent,
    required this.imageAsset,
  });
}

const _roomPresets = <_RoomMeta>[
  _RoomMeta(
    id: 'Tất cả',
    shortLabel: 'Tất cả',
    icon: Icons.home_outlined,
    accent: Color(0xFFF59E0B),
    imageAsset: 'assets/rooms/all.jpg',
  ),
  _RoomMeta(
    id: 'Phòng khách',
    shortLabel: 'Khách',
    icon: Icons.chair_outlined,
    accent: Color(0xFFF59E0B),
    imageAsset: 'assets/rooms/living.jpg',
  ),
  _RoomMeta(
    id: 'Nhà bếp',
    shortLabel: 'Bếp',
    icon: Icons.kitchen_outlined,
    accent: Color(0xFFFB923C),
    imageAsset: 'assets/rooms/kitchen.jpg',
  ),
  _RoomMeta(
    id: 'Phòng tắm',
    shortLabel: 'Tắm',
    icon: Icons.bathtub_outlined,
    accent: Color(0xFF38BDF8),
    imageAsset: 'assets/rooms/bathroom.jpg',
  ),
  _RoomMeta(
    id: 'Phòng ngủ',
    shortLabel: 'Ngủ',
    icon: Icons.bed_outlined,
    accent: Color(0xFFA78BFA),
    imageAsset: 'assets/rooms/bedroom.jpg',
  ),
  _RoomMeta(
    id: 'Sân vườn',
    shortLabel: 'Vườn',
    icon: Icons.park_outlined,
    accent: Color(0xFF34D399),
    imageAsset: 'assets/rooms/garden.jpg',
  ),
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
    _urlCtrl.text = _api.baseUrl;
    if (_api.baseUrl.isNotEmpty && _api.sessionCookie.isNotEmpty) {
      await _refresh(silent: true);
    }
    if (mounted) setState(() => _booting = false);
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
    final list = List<_RoomMeta>.from(_roomPresets);
    final known = list.map((r) => r.id).toSet();
    for (final d in _devices) {
      if (d.room.isNotEmpty && !known.contains(d.room)) {
        known.add(d.room);
        list.add(_RoomMeta(
          id: d.room,
          shortLabel: d.room,
          icon: Icons.wb_sunny_outlined,
          accent: const Color(0xFF38BDF8),
          imageAsset: 'assets/rooms/all.jpg',
        ));
      }
    }
    for (final c in _cameras) {
      if (c.room.isNotEmpty && !known.contains(c.room)) {
        known.add(c.room);
        list.add(_RoomMeta(
          id: c.room,
          shortLabel: c.room,
          icon: Icons.wb_sunny_outlined,
          accent: const Color(0xFF38BDF8),
          imageAsset: 'assets/rooms/all.jpg',
        ));
      }
    }
    return list;
  }

  _RoomMeta get _activeRoom {
    for (final r in _rooms) {
      if (r.id == _selectedRoom) return r;
    }
    return _roomPresets.first;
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
      children: _roomPresets.skip(1).map((r) {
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
                initialValue: room,
                decoration: const InputDecoration(labelText: 'Khu vực'),
                items: _roomPresets
                    .skip(1)
                    .map((r) => DropdownMenuItem(value: r.id, child: Text(r.id)))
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

  Future<void> _openSettingsSheet() async {
    final vpsCtrl = TextEditingController(text: _api.baseUrl);
    final aiUrlCtrl = TextEditingController(text: _api.aiServerUrl);
    final apiKeyCtrl = TextEditingController(text: _api.assistantApiKey);
    bool hideKey = true;
    String testStatus = '';
    bool testing = false;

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

          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                16,
                16,
                16,
                MediaQuery.of(ctx).viewInsets.bottom + 16,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Cấu hình kết nối & API AI',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Cả APK và AI (Xiaozhi) đều kết nối qua VPS trung tâm. X-Api-Key chỉ lưu trên máy bạn.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF8B9BB0)),
                    ),
                    const SizedBox(height: 14),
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
                  // Header row 1: logo + full Vietnamese title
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
                    ],
                  ),
                  const SizedBox(height: 10),

                  // Header row 2: web-style action buttons
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        _headerPillButton(
                          icon: Icons.add,
                          label: 'Thêm',
                          onTap: _openAddDeviceDialog,
                        ),
                        const SizedBox(width: 8),
                        _headerPillButton(
                          icon: Icons.videocam_outlined,
                          label: 'Camera',
                          onTap: _openCamerasSheet,
                        ),
                        const SizedBox(width: 8),
                        _headerPillButton(
                          icon: Icons.cloud_outlined,
                          label: _tuyaConnected ? 'Tuya · Đã nối' : 'Tuya',
                          accentGreen: _tuyaConnected,
                          onTap: _refresh,
                        ),
                        const SizedBox(width: 8),
                        _headerIconButton(
                          icon: Icons.settings_outlined,
                          tooltip: 'Cấu hình AI & API',
                          onTap: _openSettingsSheet,
                        ),
                        const SizedBox(width: 8),
                        _headerIconButton(
                          icon: Icons.refresh,
                          tooltip: 'Làm mới',
                          onTap: _refresh,
                          spinning: _loading,
                        ),
                        const SizedBox(width: 8),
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
                  ),

                  const SizedBox(height: 18),

                  // Circular room switcher row (matching web)
                  SizedBox(
                    height: 76,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: rooms.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 12),
                      itemBuilder: (_, i) {
                        final r = rooms[i];
                        final active = r.id == _selectedRoom;
                        return GestureDetector(
                          onTap: () => setState(() => _selectedRoom = r.id),
                          child: SizedBox(
                            width: 58,
                            child: Column(
                              children: [
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 180),
                                  width: 48,
                                  height: 48,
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
                                              blurRadius: 18,
                                            ),
                                          ]
                                        : null,
                                  ),
                                  child: Icon(
                                    r.icon,
                                    size: 21,
                                    color: active ? const Color(0xFF0B111A) : const Color(0xFFA5B4C7),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  r.shortLabel,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 12,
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

                  // Room hero photo banner (matching web)
                  Container(
                    height: 164,
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      color: const Color(0xFF10161E),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                    ),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Image.asset(activeRoom.imageAsset, fit: BoxFit.cover),
                        Container(
                          decoration: const BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                Color(0x14070A0F),
                                Color(0x55070A0F),
                                Color(0xE0070A0F),
                              ],
                              stops: [0.0, 0.45, 1.0],
                            ),
                          ),
                        ),
                        Container(
                          decoration: const BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.centerLeft,
                              end: Alignment.centerRight,
                              colors: [
                                Color(0x9E070A0F),
                                Color(0x1F070A0F),
                              ],
                            ),
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.end,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF090D12).withValues(alpha: 0.65),
                                      borderRadius: BorderRadius.circular(13),
                                      border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
                                    ),
                                    child: Icon(activeRoom.icon, color: activeRoom.accent, size: 22),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          activeRoom.id == 'Tất cả' ? 'Tất cả khu vực' : activeRoom.id,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 21,
                                            fontWeight: FontWeight.w800,
                                            color: Colors.white,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          '$onCount đang bật · ${visible.length} thiết bị',
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            color: Colors.white.withValues(alpha: 0.82),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  if (_selectedRoom != 'Tất cả' && roomCams.isNotEmpty)
                                    InkWell(
                                      onTap: () => _openRtspPlayer(roomCams.first),
                                      borderRadius: BorderRadius.circular(11),
                                      child: Container(
                                        height: 36,
                                        padding: const EdgeInsets.symmetric(horizontal: 12),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF090D12).withValues(alpha: 0.68),
                                          borderRadius: BorderRadius.circular(11),
                                          border: Border.all(color: Colors.white.withValues(alpha: 0.24)),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            const Icon(Icons.videocam_outlined, size: 15, color: Colors.white),
                                            const SizedBox(width: 6),
                                            Text(
                                              roomCams.length > 1
                                                  ? 'Xem ${roomCams.length} camera'
                                                  : 'Xem camera',
                                              style: const TextStyle(
                                                fontSize: 12.5,
                                                fontWeight: FontWeight.w600,
                                                color: Colors.white,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  InkWell(
                                    onTap: _openAddDeviceDialog,
                                    borderRadius: BorderRadius.circular(11),
                                    child: Container(
                                      height: 36,
                                      padding: const EdgeInsets.symmetric(horizontal: 12),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF090D12).withValues(alpha: 0.68),
                                        borderRadius: BorderRadius.circular(11),
                                        border: Border.all(color: Colors.white.withValues(alpha: 0.24)),
                                      ),
                                      child: const Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(Icons.add, size: 15, color: Colors.white),
                                          SizedBox(width: 5),
                                          Text(
                                            'Thêm thiết bị',
                                            style: TextStyle(
                                              fontSize: 12.5,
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
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),

                  // Realtime status line
                  Container(
                    padding: const EdgeInsets.only(bottom: 12),
                    decoration: const BoxDecoration(
                      border: Border(bottom: BorderSide(color: Color(0xFF1C2532))),
                    ),
                    child: Wrap(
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
                                fontSize: 12.5,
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
                              style: const TextStyle(fontSize: 12.5, color: Color(0xFF8B9BB0)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 18),

                  // Devices heading
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Thiết bị',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                      Text(
                        '${visible.length} thiết bị',
                        style: const TextStyle(fontSize: 12.5, color: Color(0xFF8B9BB0)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12.5)),
                    ),

                  if (visible.isEmpty)
                    Container(
                      padding: const EdgeInsets.symmetric(vertical: 34, horizontal: 16),
                      decoration: BoxDecoration(
                        color: const Color(0xFF10161E).withValues(alpha: 0.85),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: Text(
                        'Chưa có thiết bị nào trong $_selectedRoom. Bấm + Thêm thiết bị để tạo mới.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 13, color: Color(0xFF8B9BB0)),
                      ),
                    )
                  else
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: visible.length,
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 2,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                        mainAxisExtent: 202,
                      ),
                      itemBuilder: (_, i) {
                        final d = visible[i];
                        final meta = _kindMeta(d.kind);
                        final accent = meta.accent;
                        final isWarm = d.kind == 'light' ||
                            d.kind == 'lamp_garden' ||
                            d.kind == 'rice_cooker';
                        final barColor = isWarm ? Colors.white : const Color(0xFFFDE047);

                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 260),
                          clipBehavior: Clip.antiAlias,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(18),
                            gradient: d.isOn
                                ? LinearGradient(
                                    begin: Alignment.topCenter,
                                    end: Alignment.bottomCenter,
                                    stops: const [0.0, 0.52, 1.0],
                                    colors: [
                                      accent.withValues(alpha: 0.12),
                                      accent.withValues(alpha: 0.36),
                                      accent.withValues(alpha: 0.84),
                                    ],
                                  )
                                : LinearGradient(
                                    begin: Alignment.topCenter,
                                    end: Alignment.bottomCenter,
                                    colors: [
                                      Colors.white.withValues(alpha: 0.015),
                                      Colors.white.withValues(alpha: 0.055),
                                    ],
                                  ),
                            border: Border(
                              top: BorderSide(
                                color: d.isOn
                                    ? accent.withValues(alpha: 0.55)
                                    : Colors.white.withValues(alpha: 0.10),
                              ),
                              left: BorderSide(
                                color: d.isOn
                                    ? accent.withValues(alpha: 0.60)
                                    : Colors.white.withValues(alpha: 0.10),
                              ),
                              right: BorderSide(
                                color: d.isOn
                                    ? accent.withValues(alpha: 0.60)
                                    : Colors.white.withValues(alpha: 0.10),
                              ),
                              bottom: BorderSide(
                                width: d.isOn ? 1.5 : 1.0,
                                color: d.isOn
                                    ? accent.withValues(alpha: 0.96)
                                    : Colors.white.withValues(alpha: 0.22),
                              ),
                            ),
                            boxShadow: d.isOn
                                ? [
                                    BoxShadow(
                                      color: accent.withValues(alpha: 0.45),
                                      blurRadius: 24,
                                      offset: const Offset(0, 10),
                                      spreadRadius: -8,
                                    ),
                                  ]
                                : null,
                          ),
                          child: Stack(
                            children: [
                              Padding(
                                padding: const EdgeInsets.fromLTRB(14, 14, 14, 20),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            GestureDetector(
                                              onTap: () => _toggleDevice(d),
                                              child: Container(
                                                width: 44,
                                                height: 44,
                                                decoration: BoxDecoration(
                                                  color: d.isOn
                                                      ? const Color(0xFF070A0F).withValues(alpha: 0.34)
                                                      : Colors.white.withValues(alpha: 0.04),
                                                  borderRadius: BorderRadius.circular(12),
                                                  border: Border.all(
                                                    color: d.isOn
                                                        ? Colors.white.withValues(alpha: 0.24)
                                                        : Colors.white.withValues(alpha: 0.10),
                                                  ),
                                                ),
                                                child: Icon(
                                                  meta.icon,
                                                  size: 24,
                                                  color: d.isOn ? accent : const Color(0xFF64748B),
                                                ),
                                              ),
                                            ),
                                            _buildToggleSwitch(
                                              isOn: d.isOn,
                                              accent: accent,
                                              onTap: () => _toggleDevice(d),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          d.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w700,
                                            color: Colors.white,
                                            letterSpacing: 0.2,
                                            shadows: d.isOn
                                                ? const [
                                                    Shadow(
                                                      color: Color(0x73000000),
                                                      blurRadius: 6,
                                                      offset: Offset(0, 1),
                                                    ),
                                                  ]
                                                : null,
                                          ),
                                        ),
                                      ],
                                    ),
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${d.room} · ${d.source == "tuya" ? "Tuya" : "Nội bộ"}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: d.isOn
                                                ? Colors.white.withValues(alpha: 0.90)
                                                : const Color(0xFF8B9BB0),
                                            shadows: d.isOn
                                                ? const [
                                                    Shadow(
                                                      color: Color(0x73000000),
                                                      blurRadius: 4,
                                                      offset: Offset(0, 1),
                                                    ),
                                                  ]
                                                : null,
                                          ),
                                        ),
                                        const SizedBox(height: 10),
                                        Container(
                                          padding: const EdgeInsets.only(top: 9),
                                          decoration: BoxDecoration(
                                            border: Border(
                                              top: BorderSide(
                                                color: d.isOn
                                                    ? Colors.white.withValues(alpha: 0.26)
                                                    : Colors.white.withValues(alpha: 0.08),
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
                                                      width: 6,
                                                      height: 6,
                                                      decoration: BoxDecoration(
                                                        shape: BoxShape.circle,
                                                        color: d.isOn
                                                            ? barColor
                                                            : const Color(0xFF475569),
                                                        boxShadow: d.isOn
                                                            ? [
                                                                BoxShadow(
                                                                  color: barColor.withValues(alpha: 0.9),
                                                                  blurRadius: 8,
                                                                ),
                                                              ]
                                                            : null,
                                                      ),
                                                    ),
                                                    const SizedBox(width: 6),
                                                    Flexible(
                                                      child: Text(
                                                        d.isOn ? 'Đang bật' : 'Đang tắt',
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: TextStyle(
                                                          fontSize: 12,
                                                          fontWeight: FontWeight.w600,
                                                          color: d.isOn
                                                              ? Colors.white
                                                              : const Color(0xFF64748B),
                                                          shadows: d.isOn
                                                              ? const [
                                                                  Shadow(
                                                                    color: Color(0x73000000),
                                                                    blurRadius: 4,
                                                                    offset: Offset(0, 1),
                                                                  ),
                                                                ]
                                                              : null,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              InkWell(
                                                onTap: () => _openEditDeviceDialog(d),
                                                borderRadius: BorderRadius.circular(8),
                                                child: Padding(
                                                  padding: const EdgeInsets.all(4),
                                                  child: Icon(
                                                    Icons.edit_outlined,
                                                    size: 16,
                                                    color: d.isOn
                                                        ? Colors.white.withValues(alpha: 0.92)
                                                        : const Color(0xFF7C8EA3),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                              Positioned(
                                bottom: 7,
                                left: 0,
                                right: 0,
                                child: Center(
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 260),
                                    width: 28,
                                    height: 4,
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(999),
                                      color: d.isOn
                                          ? barColor
                                          : Colors.white.withValues(alpha: 0.20),
                                      boxShadow: d.isOn
                                          ? [
                                              BoxShadow(
                                                color: barColor.withValues(alpha: 0.85),
                                                blurRadius: 10,
                                              ),
                                            ]
                                          : null,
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
              ),
            ),
          ),
        ],
      ),
    );
  }
}
