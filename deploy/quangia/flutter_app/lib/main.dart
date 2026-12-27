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

const _rooms = ['Tất cả', 'Phòng khách', 'Nhà bếp', 'Phòng tắm', 'Phòng ngủ', 'Sân vườn'];
const _kinds = [
  ('light', 'Đèn', Icons.lightbulb_outline, Color(0xFFF59E0B)),
  ('fan', 'Quạt', Icons.air, Color(0xFF38BDF8)),
  ('tv', 'Tivi', Icons.tv, Color(0xFFA78BFA)),
  ('ac', 'Điều hòa', Icons.ac_unit, Color(0xFF22D3EE)),
  ('washer', 'Máy giặt', Icons.local_laundry_service, Color(0xFF60A5FA)),
  ('switch', 'Công tắc', Icons.power_settings_new, Color(0xFF34D399)),
];
const _cameraBrands = ['Yoosee', 'Tapo', 'Imou', 'Ezviz', 'Hikvision', 'Dahua', 'Khác'];

class QuanGiaApp extends StatelessWidget {
  const QuanGiaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Quản Gia Nhà',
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

  Color _accentFor(String kind) {
    for (final k in _kinds) {
      if (k.$1 == kind) return k.$4;
    }
    return const Color(0xFF34D399);
  }

  IconData _iconFor(String kind) {
    for (final k in _kinds) {
      if (k.$1 == kind) return k.$3;
    }
    return Icons.power_settings_new;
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
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _openAddDeviceDialog() async {
    final nameCtrl = TextEditingController();
    String room = _selectedRoom == 'Tất cả' ? 'Phòng ngủ' : _selectedRoom;
    String kind = 'light';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: const Color(0xFF111720),
          title: const Text('Thêm thiết bị'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Tên thiết bị'),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: room,
                  decoration: const InputDecoration(labelText: 'Khu vực'),
                  items: _rooms
                      .skip(1)
                      .map((r) => DropdownMenuItem(value: r, child: Text(r)))
                      .toList(),
                  onChanged: (v) => setLocal(() => room = v ?? room),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: kind,
                  decoration: const InputDecoration(labelText: 'Loại thiết bị'),
                  items: _kinds
                      .map((k) => DropdownMenuItem(value: k.$1, child: Text(k.$2)))
                      .toList(),
                  onChanged: (v) => setLocal(() => kind = v ?? kind),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Thêm')),
          ],
        ),
      ),
    );
    if (ok == true && nameCtrl.text.trim().isNotEmpty) {
      try {
        await _api.addDevice(nameCtrl.text.trim(), room, kind);
        await _refresh();
      } catch (e) {
        _showSnack(e.toString().replaceFirst('Exception: ', ''));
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
                items: _rooms
                    .skip(1)
                    .map((r) => DropdownMenuItem(value: r, child: Text(r)))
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
          final statusUrl = '${vpsCtrl.text.trim().replaceAll(RegExp(r'/+$'), '')}/api/assistant/status';
          final setUrl = '${vpsCtrl.text.trim().replaceAll(RegExp(r'/+$'), '')}/api/assistant/devices/set';
          final hwUrl = '${vpsCtrl.text.trim().replaceAll(RegExp(r'/+$'), '')}/api/hardware/command';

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
                            onPressed: () async {
                              await _api.saveBaseUrl(vpsCtrl.text);
                              await _api.saveAiConfig(aiUrlCtrl.text, apiKeyCtrl.text);
                              _urlCtrl.text = _api.baseUrl;
                              if (ctx.mounted) Navigator.pop(ctx);
                              _showSnack('Đã lưu cấu hình VPS & API AI.');
                            },
                            child: const Text('Lưu cấu hình'),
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

  @override
  Widget build(BuildContext context) {
    if (_booting) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!_loggedIn) {
      return Scaffold(
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 380),
              child: Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: const Color(0xFF10161E),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFF1E2836)),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text('Quản Gia Nhà',
                        style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 6),
                    const Text('Kết nối tới VPS Ubuntu của bạn',
                        style: TextStyle(color: Color(0xFF8B9BB0), fontSize: 13)),
                    const SizedBox(height: 18),
                    TextField(
                      controller: _urlCtrl,
                      keyboardType: TextInputType.url,
                      decoration: const InputDecoration(
                        labelText: 'Địa chỉ VPS',
                        hintText: 'http://IP_VPS/home',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _pwCtrl,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Mật khẩu',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12.5)),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _loading ? null : _doLogin,
                      child: Text(_loading ? 'Đang đăng nhập...' : 'Đăng nhập'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    final visible = _visibleDevices;
    final onCount = visible.where((d) => d.isOn).length;

    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF070A0F),
        title: const Text('Quản Gia Nhà', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
        actions: [
          IconButton(tooltip: 'Thêm thiết bị', onPressed: _openAddDeviceDialog, icon: const Icon(Icons.add)),
          IconButton(tooltip: 'Camera', onPressed: _openCamerasSheet, icon: const Icon(Icons.videocam_outlined)),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                color: _tuyaConnected ? const Color(0xFF0E2D24) : const Color(0xFF151E2A),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: _tuyaConnected ? const Color(0xFF1D6E52) : const Color(0xFF232F3E),
                ),
              ),
              alignment: Alignment.center,
              child: Text(
                _tuyaConnected ? 'Tuya · OK' : 'Tuya',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: _tuyaConnected ? const Color(0xFF34D399) : Colors.white70,
                ),
              ),
            ),
          ),
          IconButton(tooltip: 'Cấu hình VPS & AI', onPressed: _openSettingsSheet, icon: const Icon(Icons.settings_outlined)),
          IconButton(tooltip: 'Làm mới', onPressed: _refresh, icon: const Icon(Icons.refresh)),
          IconButton(
            tooltip: 'Đăng xuất',
            onPressed: () async {
              await _api.logout();
              setState(() => _loggedIn = false);
            },
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SizedBox(
              height: 44,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _rooms.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (_, i) {
                  final r = _rooms[i];
                  final active = r == _selectedRoom;
                  return ChoiceChip(
                    label: Text(r),
                    selected: active,
                    selectedColor: Colors.white,
                    labelStyle: TextStyle(
                      color: active ? const Color(0xFF070A0F) : const Color(0xFF9FB0C3),
                      fontWeight: FontWeight.w700,
                    ),
                    onSelected: (_) => setState(() => _selectedRoom = r),
                  );
                },
              ),
            ),
            const SizedBox(height: 16),
            Text(
              '$_selectedRoom · $onCount đang bật / ${visible.length} thiết bị',
              style: const TextStyle(color: Color(0xFF8B9BB0), fontSize: 13),
            ),
            const SizedBox(height: 12),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5))),
              ),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: visible.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: 0.98,
              ),
              itemBuilder: (_, i) {
                final d = visible[i];
                final accent = _accentFor(d.kind);
                return Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D1219),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: d.isOn ? accent.withValues(alpha: 0.5) : const Color(0xFF1E2836),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: d.isOn ? accent.withValues(alpha: 0.16) : const Color(0xFF17202C),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Icon(_iconFor(d.kind), color: d.isOn ? accent : const Color(0xFF64748B)),
                          ),
                          Switch(
                            value: d.isOn,
                            activeTrackColor: accent,
                            onChanged: (_) => _toggleDevice(d),
                          ),
                        ],
                      ),
                      Text(
                        d.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                      ),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              '${d.room} · ${d.isOn ? "Đang bật" : "Đang tắt"}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                color: d.isOn ? accent : const Color(0xFF64748B),
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          InkWell(
                            onTap: () async {
                              await _api.deleteDevice(d.id);
                              await _refresh();
                            },
                            child: const Icon(Icons.delete_outline, size: 17, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ],
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
