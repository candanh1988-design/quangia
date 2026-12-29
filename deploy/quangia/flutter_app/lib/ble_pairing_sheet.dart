import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import 'package:permission_handler/permission_handler.dart';

const _bleServiceUuid = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const _bleRxCharUuid = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const _bleTxCharUuid = '1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101';

const _defaultRelayDefs = <(String, String, int, int)>[
  ('quat_phong_ngu', 'QUẠT', 4, 20),
  ('den_phong_ngu', 'ĐÈN', 5, 21),
  ('den_ngu', 'ĐÈN NGỦ', 6, 7),
];

class BlePairingSheet extends StatefulWidget {
  final String pairBundle;
  final String uid;
  final bool isFirebaseMode;
  final bool isOnboarding;
  final VoidCallback? onLogout;
  final Future<void> Function({
    required String nodeId,
    required String board,
    required String ip,
    required String ssid,
  })? onProvisionComplete;

  const BlePairingSheet({
    super.key,
    required this.pairBundle,
    required this.uid,
    required this.isFirebaseMode,
    this.isOnboarding = false,
    this.onLogout,
    this.onProvisionComplete,
  });

  @override
  State<BlePairingSheet> createState() => _BlePairingSheetState();
}

class _BlePairingSheetState extends State<BlePairingSheet>
    with SingleTickerProviderStateMixin {
  String _tab = 'ble';
  // Steps: 'scan' -> 'wifi' -> 'connecting'
  String _step = 'scan';

  final _ssidCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _inlinePassCtrl = TextEditingController();
  final _inlinePassFocus = FocusNode();
  bool _hidePass = true;
  bool _showManualWifi = false;
  String? _selectedWifiSsid;
  String _connectingSsid = '';

  bool _scanning = false;
  bool _autoScanPaused = false;
  bool _wifiScanning = false;
  bool _wifiScanDone = false;
  bool _connecting = false;
  bool _sending = false;
  bool _completingProvision = false;
  bool _provisionDone = false;
  String? _error;
  String? _statusMsg;

  final List<ScanResult> _found = [];
  final List<Map<String, dynamic>> _scannedWifi = [];
  StreamSubscription<List<ScanResult>>? _scanSub;
  StreamSubscription<BluetoothConnectionState>? _connSub;
  StreamSubscription<List<int>>? _txSub;
  Timer? _statusTimer;
  Timer? _wifiScanTimer;
  Timer? _rescanTimer;
  Timer? _wifiFallbackFinishTimer;

  BluetoothDevice? _device;
  String _connectedBoardName = 'MTMN-SMART';
  BluetoothCharacteristic? _rxChar;
  BluetoothCharacteristic? _txChar;
  Map<String, dynamic>? _espStatus;

  late final AnimationController _pulseCtrl;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1800),
    )..repeat();
    // Auto-start continuous BLE scanning when opening the screen
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _startContinuousScan();
    });
  }

  @override
  void dispose() {
    _autoScanPaused = true;
    _rescanTimer?.cancel();
    _statusTimer?.cancel();
    _wifiScanTimer?.cancel();
    _wifiFallbackFinishTimer?.cancel();
    _scanSub?.cancel();
    _txSub?.cancel();
    _connSub?.cancel();
    _pulseCtrl.dispose();
    FlutterBluePlus.stopScan().catchError((_) {});
    _device?.disconnect().catchError((_) {});
    _ssidCtrl.dispose();
    _passCtrl.dispose();
    _inlinePassCtrl.dispose();
    _inlinePassFocus.dispose();
    super.dispose();
  }

  Future<bool> _ensureBleReady() async {
    final supported = await FlutterBluePlus.isSupported;
    if (!supported) {
      if (mounted) {
        setState(() {
          _error = 'Thiết bị này không hỗ trợ Bluetooth BLE.';
          _autoScanPaused = true;
        });
      }
      return false;
    }

    final statuses = await [
      Permission.bluetoothScan,
      Permission.bluetoothConnect,
      Permission.locationWhenInUse,
    ].request();

    final scanDenied =
        statuses[Permission.bluetoothScan]?.isPermanentlyDenied == true ||
            statuses[Permission.bluetoothScan]?.isDenied == true;
    final connDenied =
        statuses[Permission.bluetoothConnect]?.isPermanentlyDenied == true ||
            statuses[Permission.bluetoothConnect]?.isDenied == true;
    if (scanDenied || connDenied) {
      if (mounted) {
        setState(() {
          _error =
              'Hãy cấp quyền Bluetooth cho ứng dụng để tự động quét mạch ESP32 ở gần.';
          _autoScanPaused = true;
        });
      }
      return false;
    }

    final adapterState = await FlutterBluePlus.adapterState.first;
    if (adapterState != BluetoothAdapterState.on) {
      try {
        await FlutterBluePlus.turnOn();
      } catch (_) {
        if (mounted) {
          setState(() {
            _error = 'Vui lòng bật Bluetooth trên điện thoại để tự động quét mạch.';
            _autoScanPaused = true;
          });
        }
        return false;
      }
    }
    return true;
  }

  void _scheduleNextScan() {
    _rescanTimer?.cancel();
    if (!mounted ||
        _autoScanPaused ||
        _tab != 'ble' ||
        _step != 'scan' ||
        _device != null ||
        _connecting) {
      return;
    }
    _rescanTimer = Timer(const Duration(milliseconds: 900), () {
      if (mounted &&
          !_autoScanPaused &&
          _tab == 'ble' &&
          _step == 'scan' &&
          _device == null &&
          !_connecting) {
        _startScanOnce();
      }
    });
  }

  Future<void> _startContinuousScan() async {
    _autoScanPaused = false;
    if (mounted) setState(() => _error = null);
    await _startScanOnce();
  }

  Future<void> _startScanOnce() async {
    if (_scanning || _connecting || _step != 'scan' || _tab != 'ble') return;
    if (!await _ensureBleReady()) return;
    if (!mounted || _step != 'scan' || _tab != 'ble' || _connecting) return;

    setState(() {
      _scanning = true;
      _error = null;
      _statusMsg = _found.isEmpty
          ? 'Đang tự động quét liên tục các mạch ở gần...'
          : 'Chạm vào mạch bên dưới để kết nối và chọn WiFi.';
    });

    await _scanSub?.cancel();
    _scanSub = FlutterBluePlus.scanResults.listen((results) {
      if (!mounted) return;
      final matched = <ScanResult>[];
      for (final r in results) {
        final name = r.device.platformName.isNotEmpty
            ? r.device.platformName
            : r.advertisementData.advName;
        final hasUuid = r.advertisementData.serviceUuids
            .any((u) => u == Guid(_bleServiceUuid));
        if (name.toUpperCase().contains('MTMN') ||
            name.toUpperCase().contains('ESP32') ||
            hasUuid) {
          matched.add(r);
        }
      }
      matched.sort((a, b) => b.rssi.compareTo(a.rssi));
      setState(() {
        _found
          ..clear()
          ..addAll(matched);
        if (_found.isNotEmpty) {
          _statusMsg = 'Tìm thấy ${_found.length} mạch! Chạm vào tên mạch để kết nối.';
        }
      });
    });

    try {
      await FlutterBluePlus.startScan(timeout: const Duration(seconds: 6));
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Không thể quét Bluetooth: $e';
          _autoScanPaused = true;
        });
      }
    } finally {
      if (mounted) {
        setState(() => _scanning = false);
        _scheduleNextScan();
      }
    }
  }

  Future<void> _disconnectDevice({bool restartScan = false}) async {
    _statusTimer?.cancel();
    _statusTimer = null;
    _wifiScanTimer?.cancel();
    _wifiScanTimer = null;
    _wifiFallbackFinishTimer?.cancel();
    _wifiFallbackFinishTimer = null;
    await _txSub?.cancel();
    _txSub = null;
    await _connSub?.cancel();
    _connSub = null;
    try {
      await _device?.disconnect();
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _device = null;
      _rxChar = null;
      _txChar = null;
      _espStatus = null;
      _wifiScanning = false;
      _wifiScanDone = false;
      _scannedWifi.clear();
      _selectedWifiSsid = null;
      _inlinePassCtrl.clear();
      _step = 'scan';
    });
    if (restartScan) {
      _startContinuousScan();
    }
  }

  Future<void> _finishProvisioning({
    bool manual = false,
  }) async {
    if (_provisionDone || _completingProvision) return;
    _statusTimer?.cancel();
    _wifiFallbackFinishTimer?.cancel();
    final cb = widget.onProvisionComplete;
    if (cb == null) {
      if (mounted && !widget.isOnboarding) Navigator.pop(context);
      return;
    }

    setState(() {
      _completingProvision = true;
      _error = null;
      _statusMsg = manual
          ? 'Đang tạo 3 thiết bị mặc định và vào ứng dụng...'
          : 'Kết nối thành công! Đang khởi tạo 3 thiết bị mặc định...';
    });

    try {
      final nodeId = (_espStatus?['node'] ?? 'esp32_c3_super_mini').toString();
      final board = (_espStatus?['board'] ?? 'ESP32-C3 Super Mini').toString();
      final ip = (_espStatus?['ip'] ?? '').toString();
      final ssid = (_espStatus?['ssid'] ?? _connectingSsid).toString();
      await cb(nodeId: nodeId, board: board, ip: ip, ssid: ssid);
      if (!mounted) return;
      _provisionDone = true;
      if (!widget.isOnboarding) {
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _completingProvision = false;
          _error =
              'Lỗi khởi tạo thiết bị mặc định: ${e.toString().replaceFirst('Exception: ', '')}';
        });
      }
    }
  }

  void _parseEspBytes(List<int> bytes) {
    if (bytes.isEmpty || !mounted) return;
    try {
      final raw = utf8.decode(bytes).trim();
      if (!raw.startsWith('{')) return;
      final obj = jsonDecode(raw);
      if (obj is! Map<String, dynamic>) return;

      final msgType = obj['type']?.toString() ?? '';
      if (msgType == 'wifi_start') {
        setState(() {
          _scannedWifi.clear();
          _wifiScanDone = false;
          _wifiScanning = true;
        });
        return;
      }
      if (msgType == 'wifi_item') {
        final netSsid = obj['ssid']?.toString().trim() ?? '';
        if (netSsid.isEmpty) return;
        final rssi = (obj['rssi'] is num) ? (obj['rssi'] as num).toInt() : -80;
        final enc = obj['enc'] == true;
        setState(() {
          _scannedWifi.removeWhere((n) => n['ssid'] == netSsid);
          _scannedWifi.add({'ssid': netSsid, 'rssi': rssi, 'enc': enc});
          _scannedWifi
              .sort((a, b) => (b['rssi'] as int).compareTo(a['rssi'] as int));
        });
        return;
      }
      if (msgType == 'wifi_done') {
        _wifiScanTimer?.cancel();
        setState(() {
          _wifiScanning = false;
          _wifiScanDone = true;
          _statusMsg = _scannedWifi.isEmpty
              ? 'Chưa thấy mạng WiFi 2.4GHz nào. Bạn có thể quét lại hoặc nhập thủ công.'
              : 'Chọn mạng WiFi nhà bạn để mạch tự động kết nối.';
        });
        return;
      }

      final prevWifi = _espStatus?['wifi'] == true;
      setState(() => _espStatus = obj);

      if (_step == 'connecting' && !_provisionDone) {
        final wifiOk = obj['wifi'] == true;
        final fbOk = obj['fb'] == true;
        if (wifiOk && fbOk) {
          _finishProvisioning();
        } else if (wifiOk && !prevWifi) {
          _wifiFallbackFinishTimer?.cancel();
          _wifiFallbackFinishTimer = Timer(const Duration(seconds: 6), () {
            if (mounted && _step == 'connecting' && !_provisionDone) {
              _finishProvisioning();
            }
          });
        }
      }
    } catch (_) {}
  }

  Future<void> _scanWifiViaEsp() async {
    if (_rxChar == null || _wifiScanning) return;
    setState(() {
      _error = null;
      _scannedWifi.clear();
      _wifiScanDone = false;
      _wifiScanning = true;
      _selectedWifiSsid = null;
      _statusMsg = 'Đang tự động quét các mạng WiFi 2.4GHz quanh mạch...';
    });
    _wifiScanTimer?.cancel();
    _wifiScanTimer = Timer(const Duration(seconds: 12), () {
      if (!mounted) return;
      setState(() {
        _wifiScanning = false;
        _wifiScanDone = true;
        if (_scannedWifi.isEmpty) {
          _error =
              'Chưa nhận được danh sách WiFi từ mạch. Bấm Quét lại hoặc tự nhập tên mạng bên dưới.';
        }
      });
    });
    try {
      await _sendBleLine('SCANWIFI');
    } catch (e) {
      _wifiScanTimer?.cancel();
      if (mounted) {
        setState(() {
          _wifiScanning = false;
          _error = e.toString().replaceFirst('Exception: ', '');
        });
      }
    }
  }

  Future<void> _connectDevice(BluetoothDevice dev, String displayName) async {
    if (_connecting) return;
    _rescanTimer?.cancel();
    await FlutterBluePlus.stopScan().catchError((_) {});
    await _disconnectDevice(restartScan: false);

    setState(() {
      _connecting = true;
      _connectedBoardName = displayName;
      _error = null;
      _statusMsg = 'Đang kết nối tới $displayName...';
    });

    try {
      await dev.connect(timeout: const Duration(seconds: 12));
      try {
        await dev.requestMtu(247);
      } catch (_) {}

      final services = await dev.discoverServices();
      BluetoothCharacteristic? rx;
      BluetoothCharacteristic? tx;
      for (final s in services) {
        if (s.uuid == Guid(_bleServiceUuid)) {
          for (final c in s.characteristics) {
            if (c.uuid == Guid(_bleRxCharUuid)) rx = c;
            if (c.uuid == Guid(_bleTxCharUuid)) tx = c;
          }
        }
      }

      if (rx == null || tx == null) {
        await dev.disconnect();
        throw Exception('Thiết bị này không đúng dịch vụ MTMN-SMART.');
      }

      _connSub = dev.connectionState.listen((state) {
        if (state == BluetoothConnectionState.disconnected && mounted) {
          setState(() {
            _device = null;
            _rxChar = null;
            _txChar = null;
            if (_step == 'wifi') {
              _step = 'scan';
              _error = 'Mất kết nối Bluetooth với mạch. Đang quét lại...';
            }
          });
          if (_step == 'scan') _scheduleNextScan();
        }
      });

      await tx.setNotifyValue(true);
      _txSub = tx.onValueReceived.listen(_parseEspBytes);
      try {
        final initial = await tx.read();
        _parseEspBytes(initial);
      } catch (_) {}

      if (!mounted) return;
      setState(() {
        _device = dev;
        _rxChar = rx;
        _txChar = tx;
        _connecting = false;
        _step = 'wifi';
        _statusMsg = 'Đã kết nối! Đang tự động quét mạng WiFi gần đây...';
      });

      // Automatically trigger Wi-Fi scan right after connecting!
      await Future.delayed(const Duration(milliseconds: 250));
      if (mounted && _rxChar != null) {
        _scanWifiViaEsp();
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _connecting = false;
          _error =
              'Lỗi kết nối BLE: ${e.toString().replaceFirst('Exception: ', '')}';
          _statusMsg = null;
        });
        _scheduleNextScan();
      }
    }
  }

  Future<void> _sendBleLine(String line) async {
    final rx = _rxChar;
    if (rx == null) throw Exception('Chưa kết nối Bluetooth tới ESP32.');
    final payload = utf8.encode(line.endsWith('\n') ? line : '$line\n');
    const chunkSize = 80;
    for (var i = 0; i < payload.length; i += chunkSize) {
      final end =
          (i + chunkSize < payload.length) ? i + chunkSize : payload.length;
      await rx.write(payload.sublist(i, end), withoutResponse: false);
      if (end < payload.length) {
        await Future.delayed(const Duration(milliseconds: 35));
      }
    }
  }

  Future<void> _connectToWifi(String rawSsid, String password) async {
    final ssid = rawSsid.trim();
    if (ssid.isEmpty) {
      setState(() => _error = 'Vui lòng chọn hoặc nhập tên WiFi 2.4GHz.');
      return;
    }
    if (_rxChar == null) {
      setState(() {
        _error = 'Chưa kết nối Bluetooth tới mạch.';
        _step = 'scan';
      });
      _startContinuousScan();
      return;
    }

    _wifiScanTimer?.cancel();
    _wifiFallbackFinishTimer?.cancel();
    FocusScope.of(context).unfocus();

    setState(() {
      _sending = true;
      _error = null;
      _connectingSsid = ssid;
      _ssidCtrl.text = ssid;
      _step = 'connecting';
      _statusMsg = 'Đang gửi WiFi "$ssid" và kết nối mạng cho mạch...';
    });

    try {
      if (widget.isFirebaseMode && widget.pairBundle.isNotEmpty) {
        await _sendBleLine('PAIR ${widget.pairBundle}');
        await Future.delayed(const Duration(milliseconds: 140));
      }
      await _sendBleLine('WIFI $ssid|$password');
      await Future.delayed(const Duration(milliseconds: 350));
      await _sendBleLine('STATUS');

      if (!mounted) return;
      setState(() {
        _sending = false;
        _statusMsg = 'Đang chờ mạch kết nối WiFi "$ssid" và đồng bộ Cloud...';
      });

      _statusTimer?.cancel();
      var count = 0;
      _statusTimer = Timer.periodic(const Duration(seconds: 2), (t) {
        count++;
        if (!mounted || _rxChar == null || _provisionDone || count > 22) {
          t.cancel();
          return;
        }
        _sendBleLine('STATUS').catchError((_) {});
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = e.toString().replaceFirst('Exception: ', '');
          _step = 'wifi';
        });
      }
    }
  }

  Future<void> _toggleBleRelay(String id) async {
    try {
      await _sendBleLine('TOGGLE $id');
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    }
  }

  Widget _tabChip(String id, IconData icon, String label) {
    final active = _tab == id;
    return Expanded(
      child: InkWell(
        onTap: () {
          setState(() => _tab = id);
          if (id == 'ble' && _step == 'scan' && _device == null) {
            _startContinuousScan();
          } else if (id != 'ble') {
            _rescanTimer?.cancel();
            FlutterBluePlus.stopScan().catchError((_) {});
          }
        },
        borderRadius: BorderRadius.circular(9),
        child: Container(
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? const Color(0xFFF59E0B) : Colors.transparent,
            borderRadius: BorderRadius.circular(9),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 14,
                color:
                    active ? const Color(0xFF090D12) : const Color(0xFF8B9BB0),
              ),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: active
                      ? const Color(0xFF090D12)
                      : const Color(0xFF8B9BB0),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStepIndicator() {
    final idx = _step == 'scan' ? 0 : (_step == 'wifi' ? 1 : 2);
    const labels = ['1. Quét BLE', '2. Chọn WiFi', '3. Kết nối'];
    return Row(
      children: List.generate(3, (i) {
        final active = i == idx;
        final done = i < idx;
        return Expanded(
          child: Container(
            margin: EdgeInsets.only(right: i < 2 ? 6 : 0),
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
            decoration: BoxDecoration(
              color: done
                  ? const Color(0xFF0B1F19)
                  : active
                      ? const Color(0xFF211A0B)
                      : const Color(0xFF0B1017),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: done
                    ? const Color(0xFF1D6E52)
                    : active
                        ? const Color(0xFFF59E0B).withValues(alpha: 0.6)
                        : const Color(0xFF1E2836),
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (done)
                  const Padding(
                    padding: EdgeInsets.only(right: 4),
                    child: Icon(Icons.check_circle,
                        size: 13, color: Color(0xFF34D399)),
                  ),
                Flexible(
                  child: Text(
                    labels[i],
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: done
                          ? const Color(0xFF6EE7B7)
                          : active
                              ? const Color(0xFFFCD34D)
                              : const Color(0xFF64748B),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      }),
    );
  }

  Widget _buildDefaultDevicesPreview() {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFF090D12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF1E2836)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            '3 thiết bị mặc định sẽ tự tạo sau khi kết nối:',
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: Color(0xFFCBD5E1),
            ),
          ),
          const SizedBox(height: 8),
          ..._defaultRelayDefs.map((item) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 5),
              child: Row(
                children: [
                  const Icon(Icons.memory, size: 14, color: Color(0xFFF59E0B)),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      item.$2,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  Text(
                    'Relay GPIO ${item.$3} · Cảm ứng GPIO ${item.$4}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontFamily: 'monospace',
                      color: Color(0xFF9FB0C3),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildRadarHeader() {
    return Center(
      child: SizedBox(
        width: 112,
        height: 112,
        child: AnimatedBuilder(
          animation: _pulseCtrl,
          builder: (_, __) {
            final t1 = _pulseCtrl.value;
            final t2 = (_pulseCtrl.value + 0.5) % 1.0;
            return Stack(
              alignment: Alignment.center,
              children: [
                if (_scanning || _connecting) ...[
                  _pulseRing(t1),
                  _pulseRing(t2),
                ],
                Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: const Color(0xFF0C2236),
                    border: Border.all(
                      color: const Color(0xFF38BDF8).withValues(alpha: 0.7),
                      width: 1.5,
                    ),
                  ),
                  child: Icon(
                    _connecting
                        ? Icons.bluetooth_connected
                        : Icons.bluetooth_searching,
                    color: const Color(0xFF7DD3FC),
                    size: 26,
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _pulseRing(double progress) {
    final size = 56.0 + (56.0 * progress);
    final opacity = (1.0 - progress).clamp(0.0, 1.0) * 0.45;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: const Color(0xFF38BDF8).withValues(alpha: opacity),
          width: 1.5,
        ),
      ),
    );
  }

  Widget _buildProgressRow(String label, bool done, bool active,
      {String? detail}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          SizedBox(
            width: 22,
            height: 22,
            child: done
                ? const Icon(Icons.check_circle,
                    size: 20, color: Color(0xFF34D399))
                : active
                    ? const Padding(
                        padding: EdgeInsets.all(2),
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Color(0xFFF59E0B),
                        ),
                      )
                    : const Icon(Icons.radio_button_unchecked,
                        size: 20, color: Color(0xFF475569)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: done
                        ? const Color(0xFF6EE7B7)
                        : active
                            ? Colors.white
                            : const Color(0xFF64748B),
                  ),
                ),
                if (detail != null && detail.isNotEmpty)
                  Text(
                    detail,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF8B9BB0),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final devMap = (_espStatus?['devices'] is Map)
        ? Map<String, dynamic>.from(_espStatus!['devices'] as Map)
        : <String, dynamic>{};
    final wifiOk = _espStatus?['wifi'] == true;
    final fbOk = _espStatus?['fb'] == true;
    final espIp = (_espStatus?['ip'] ?? '').toString();

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          16,
          14,
          16,
          MediaQuery.of(context).viewInsets.bottom + 18,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: const Color(0xFF38BDF8)
                                .withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: const Color(0xFF38BDF8)
                                  .withValues(alpha: 0.4),
                            ),
                          ),
                          child: const Icon(
                            Icons.bluetooth_searching,
                            color: Color(0xFF7DD3FC),
                            size: 20,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                widget.isOnboarding
                                    ? 'Kết nối mạch ESP32 đầu tiên'
                                    : 'Ghép đôi ESP32 tự động',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 15.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              Text(
                                widget.isOnboarding
                                    ? 'Quét BLE → Chọn WiFi → Tự tạo 3 thiết bị'
                                    : 'Kết nối nhanh qua Bluetooth BLE & WiFi',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: Color(0xFF8B9BB0),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (widget.isOnboarding && widget.onLogout != null)
                    TextButton.icon(
                      onPressed: widget.onLogout,
                      icon: const Icon(Icons.logout,
                          size: 16, color: Color(0xFF9FB0C3)),
                      label: const Text(
                        'Đăng xuất',
                        style:
                            TextStyle(fontSize: 12, color: Color(0xFF9FB0C3)),
                      ),
                    )
                  else if (!widget.isOnboarding)
                    IconButton(
                      icon: const Icon(Icons.close, size: 20),
                      onPressed: () => Navigator.pop(context),
                    ),
                ],
              ),
              const SizedBox(height: 12),

              // Tab switcher
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: const Color(0xFF090D12),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF1E2836)),
                ),
                child: Row(
                  children: [
                    _tabChip('ble', Icons.bluetooth, 'Bluetooth (Tự động)'),
                    _tabChip('ap', Icons.wifi, 'WiFi MTMN-SETUP'),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              if (_tab == 'ble') ...[
                _buildStepIndicator(),
                const SizedBox(height: 14),

                // STEP 1: CONTINUOUS BLE SCAN
                if (_step == 'scan') ...[
                  _buildRadarHeader(),
                  const SizedBox(height: 8),
                  Text(
                    _connecting
                        ? 'Đang kết nối tới $_connectedBoardName...'
                        : (_scanning
                            ? 'Đang quét tìm mạch ESP32 ở gần...'
                            : (_autoScanPaused
                                ? 'Đã tạm dừng quét Bluetooth'
                                : 'Đang chờ lượt quét tiếp theo...')),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Chạm trực tiếp vào biểu tượng mạch khi xuất hiện để kết nối và chọn WiFi.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11.5, color: Color(0xFF8B9BB0)),
                  ),
                  const SizedBox(height: 12),

                  if (_found.isNotEmpty) ...[
                    ..._found.map((r) {
                      final name = r.device.platformName.isNotEmpty
                          ? r.device.platformName
                          : (r.advertisementData.advName.isNotEmpty
                              ? r.advertisementData.advName
                              : 'MTMN-SMART');
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Material(
                          color: const Color(0xFF0B1420),
                          borderRadius: BorderRadius.circular(14),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(14),
                            onTap: _connecting
                                ? null
                                : () => _connectDevice(r.device, name),
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: const Color(0xFF38BDF8)
                                      .withValues(alpha: 0.45),
                                ),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF0C2236),
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(
                                        color: const Color(0xFF38BDF8)
                                            .withValues(alpha: 0.5),
                                      ),
                                    ),
                                    child: const Icon(
                                      Icons.memory,
                                      color: Color(0xFF7DD3FC),
                                      size: 24,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w800,
                                            color: Colors.white,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          'ESP32-C3 · Tín hiệu ${r.rssi} dBm · Chạm để kết nối',
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: Color(0xFF9FB0C3),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const Icon(
                                    Icons.chevron_right,
                                    color: Color(0xFFF59E0B),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      );
                    }),
                  ] else ...[
                    Container(
                      padding: const EdgeInsets.symmetric(
                          vertical: 14, horizontal: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: const Text(
                        'Chưa phát hiện mạch MTMN-SMART. Hãy cấp nguồn cho ESP32-C3 (đặt gần điện thoại dưới 3m).',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 11.5,
                          color: Color(0xFF8B9BB0),
                          height: 1.4,
                        ),
                      ),
                    ),
                  ],

                  if (_autoScanPaused) ...[
                    const SizedBox(height: 10),
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFF59E0B),
                        foregroundColor: const Color(0xFF090D12),
                        minimumSize: const Size.fromHeight(42),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(11),
                        ),
                      ),
                      onPressed: _startContinuousScan,
                      icon: const Icon(Icons.radar, size: 18),
                      label: const Text(
                        'Quét Bluetooth lại',
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  _buildDefaultDevicesPreview(),
                ],

                // STEP 2: AUTO WIFI SCAN & SELECTION
                if (_step == 'wifi') ...[
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0B1815),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFF1D6E52)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.memory,
                            size: 20, color: Color(0xFF34D399)),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Đã kết nối: $_connectedBoardName',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                              const Text(
                                'Chọn WiFi 2.4GHz bên dưới để mạch tự vào mạng',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: Color(0xFF6EE7B7),
                                ),
                              ),
                            ],
                          ),
                        ),
                        TextButton(
                          onPressed: () => _disconnectDevice(restartScan: true),
                          child: const Text('Đổi mạch',
                              style: TextStyle(fontSize: 11.5)),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Mạng WiFi 2.4GHz gần mạch',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                      TextButton.icon(
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        onPressed: _wifiScanning ? null : _scanWifiViaEsp,
                        icon: _wifiScanning
                            ? const SizedBox(
                                width: 12,
                                height: 12,
                                child: CircularProgressIndicator(
                                  strokeWidth: 1.8,
                                  color: Color(0xFF7DD3FC),
                                ),
                              )
                            : const Icon(Icons.refresh,
                                size: 15, color: Color(0xFF7DD3FC)),
                        label: Text(
                          _wifiScanning ? 'Đang quét...' : 'Quét lại',
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF7DD3FC),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),

                  if (_wifiScanning && _scannedWifi.isEmpty)
                    Container(
                      padding: const EdgeInsets.symmetric(vertical: 22),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: const Column(
                        children: [
                          SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Color(0xFF38BDF8),
                            ),
                          ),
                          SizedBox(height: 8),
                          Text(
                            'Mạch đang tự động quét WiFi quanh đây...',
                            style: TextStyle(
                              fontSize: 12,
                              color: Color(0xFF9FB0C3),
                            ),
                          ),
                        ],
                      ),
                    )
                  else if (_scannedWifi.isEmpty && _wifiScanDone)
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: const Text(
                        'Chưa thấy mạng WiFi 2.4GHz nào. Hãy bấm Quét lại hoặc mở phần Nhập tên WiFi ẩn bên dưới.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 11.5,
                          color: Color(0xFF8B9BB0),
                        ),
                      ),
                    )
                  else
                    Column(
                      children: _scannedWifi.map((net) {
                        final netSsid = net['ssid'] as String;
                        final rssi = net['rssi'] as int;
                        final enc = net['enc'] == true;
                        final isSelected = _selectedWifiSsid == netSsid;
                        return Container(
                          margin: const EdgeInsets.only(bottom: 7),
                          decoration: BoxDecoration(
                            color: isSelected
                                ? const Color(0xFF1A160B)
                                : const Color(0xFF090D12),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: isSelected
                                  ? const Color(0xFFF59E0B)
                                  : const Color(0xFF1E2836),
                            ),
                          ),
                          child: Column(
                            children: [
                              InkWell(
                                borderRadius: BorderRadius.circular(12),
                                onTap: () {
                                  if (!enc) {
                                    _connectToWifi(netSsid, '');
                                    return;
                                  }
                                  setState(() {
                                    _selectedWifiSsid =
                                        isSelected ? null : netSsid;
                                    _inlinePassCtrl.clear();
                                    _error = null;
                                  });
                                  if (!isSelected) {
                                    WidgetsBinding.instance
                                        .addPostFrameCallback((_) {
                                      if (mounted) {
                                        _inlinePassFocus.requestFocus();
                                      }
                                    });
                                  }
                                },
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 11),
                                  child: Row(
                                    children: [
                                      Icon(
                                        Icons.wifi,
                                        size: 18,
                                        color: rssi >= -60
                                            ? const Color(0xFF34D399)
                                            : (rssi >= -75
                                                ? const Color(0xFFFCD34D)
                                                : const Color(0xFFF87171)),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              netSsid,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 13.5,
                                                fontWeight: FontWeight.w700,
                                                color: Colors.white,
                                              ),
                                            ),
                                            Text(
                                              enc
                                                  ? 'Có mật khẩu · $rssi dBm'
                                                  : 'WiFi mở · Chạm để tự kết nối',
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: enc
                                                    ? const Color(0xFF8B9BB0)
                                                    : const Color(0xFF6EE7B7),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if (enc)
                                        Icon(
                                          Icons.lock,
                                          size: 14,
                                          color: isSelected
                                              ? const Color(0xFFF59E0B)
                                              : const Color(0xFF64748B),
                                        )
                                      else
                                        const Text(
                                          'Kết nối',
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w800,
                                            color: Color(0xFF34D399),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                              if (isSelected && enc)
                                Padding(
                                  padding:
                                      const EdgeInsets.fromLTRB(12, 0, 12, 12),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      TextField(
                                        controller: _inlinePassCtrl,
                                        focusNode: _inlinePassFocus,
                                        obscureText: _hidePass,
                                        onSubmitted: (v) =>
                                            _connectToWifi(netSsid, v),
                                        decoration: InputDecoration(
                                          labelText: 'Mật khẩu của "$netSsid"',
                                          isDense: true,
                                          filled: true,
                                          fillColor: const Color(0xFF10161E),
                                          border: OutlineInputBorder(
                                            borderRadius:
                                                BorderRadius.circular(10),
                                          ),
                                          suffixIcon: IconButton(
                                            icon: Icon(
                                              _hidePass
                                                  ? Icons.visibility
                                                  : Icons.visibility_off,
                                              size: 18,
                                            ),
                                            onPressed: () => setState(
                                              () => _hidePass = !_hidePass,
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                      FilledButton.icon(
                                        style: FilledButton.styleFrom(
                                          backgroundColor:
                                              const Color(0xFFF59E0B),
                                          foregroundColor:
                                              const Color(0xFF090D12),
                                          minimumSize:
                                              const Size.fromHeight(40),
                                          shape: RoundedRectangleBorder(
                                            borderRadius:
                                                BorderRadius.circular(10),
                                          ),
                                        ),
                                        onPressed: _sending
                                            ? null
                                            : () => _connectToWifi(
                                                  netSsid,
                                                  _inlinePassCtrl.text,
                                                ),
                                        icon: const Icon(Icons.wifi, size: 17),
                                        label: const Text(
                                          'Kết nối mạng ngay',
                                          style: TextStyle(
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),

                  const SizedBox(height: 6),
                  TextButton.icon(
                    onPressed: () =>
                        setState(() => _showManualWifi = !_showManualWifi),
                    icon: Icon(
                      _showManualWifi
                          ? Icons.keyboard_arrow_up
                          : Icons.keyboard_arrow_down,
                      size: 18,
                      color: const Color(0xFF9FB0C3),
                    ),
                    label: const Text(
                      'Nhập tên WiFi ẩn / thủ công',
                      style: TextStyle(fontSize: 12, color: Color(0xFF9FB0C3)),
                    ),
                  ),
                  if (_showManualWifi) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          TextField(
                            controller: _ssidCtrl,
                            decoration: InputDecoration(
                              labelText: 'Tên WiFi 2.4GHz',
                              isDense: true,
                              filled: true,
                              fillColor: const Color(0xFF10161E),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _passCtrl,
                            obscureText: _hidePass,
                            decoration: InputDecoration(
                              labelText: 'Mật khẩu (để trống nếu WiFi mở)',
                              isDense: true,
                              filled: true,
                              fillColor: const Color(0xFF10161E),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                          FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xFFF59E0B),
                              foregroundColor: const Color(0xFF090D12),
                            ),
                            onPressed: _sending
                                ? null
                                : () => _connectToWifi(
                                      _ssidCtrl.text,
                                      _passCtrl.text,
                                    ),
                            child: const Text(
                              'Kết nối WiFi này',
                              style: TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  if (!widget.isOnboarding) ...[
                    const SizedBox(height: 14),
                    const Text(
                      'Thử bật/tắt 3 kênh mặc định qua Bluetooth:',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF9FB0C3),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _defaultRelayDefs.map((item) {
                        final isOn = devMap[item.$1] == 'on';
                        return OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            backgroundColor: isOn
                                ? const Color(0xFFF59E0B)
                                    .withValues(alpha: 0.16)
                                : const Color(0xFF090D12),
                            side: BorderSide(
                              color: isOn
                                  ? const Color(0xFFF59E0B)
                                  : const Color(0xFF1E2836),
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(9),
                            ),
                          ),
                          onPressed: () => _toggleBleRelay(item.$1),
                          icon: Icon(
                            Icons.power_settings_new,
                            size: 15,
                            color: isOn
                                ? const Color(0xFFF59E0B)
                                : const Color(0xFF64748B),
                          ),
                          label: Text(
                            item.$2,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: isOn
                                  ? const Color(0xFFFDE68A)
                                  : const Color(0xFFCBD5E1),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                ],

                // STEP 3: CONNECTING TO WIFI & AUTO-ENTER APP
                if (_step == 'connecting') ...[
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFF090D12),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFF1E2836)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          'Đang kết nối mạch vào "$_connectingSsid"',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 10),
                        _buildProgressRow(
                          'Đã gửi thông tin WiFi & tài khoản',
                          !_sending,
                          _sending,
                        ),
                        _buildProgressRow(
                          'ESP32-C3 kết nối WiFi "$_connectingSsid"',
                          wifiOk,
                          !_sending && !wifiOk,
                          detail: wifiOk && espIp.isNotEmpty
                              ? 'Địa chỉ IP: $espIp'
                              : 'Đang chờ mạch nhận IP từ router...',
                        ),
                        _buildProgressRow(
                          'Đồng bộ Cloud & tạo 3 thiết bị mặc định',
                          _provisionDone || (wifiOk && fbOk),
                          wifiOk && !fbOk && !_provisionDone,
                          detail:
                              'QUẠT (GPIO 4/20) · ĐÈN (GPIO 5/21) · ĐÈN NGỦ (GPIO 6/7)',
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: _completingProvision
                                    ? null
                                    : () {
                                        _statusTimer?.cancel();
                                        _wifiFallbackFinishTimer?.cancel();
                                        setState(() {
                                          _step = 'wifi';
                                          _error = null;
                                        });
                                      },
                                child: const Text(
                                  'Đổi WiFi khác',
                                  style: TextStyle(fontSize: 12),
                                ),
                              ),
                            ),
                            if (wifiOk) ...[
                              const SizedBox(width: 8),
                              Expanded(
                                child: FilledButton(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: const Color(0xFFF59E0B),
                                    foregroundColor: const Color(0xFF090D12),
                                  ),
                                  onPressed: _completingProvision
                                      ? null
                                      : () => _finishProvisioning(manual: true),
                                  child: Text(
                                    _completingProvision
                                        ? 'Đang tạo...'
                                        : 'Vào ứng dụng ngay',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ],

                if (_statusMsg != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0C1B29),
                      borderRadius: BorderRadius.circular(9),
                      border: Border.all(
                        color: const Color(0xFF38BDF8).withValues(alpha: 0.35),
                      ),
                    ),
                    child: Text(
                      _statusMsg!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFFBAE6FD),
                      ),
                    ),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF2A1216),
                      borderRadius: BorderRadius.circular(9),
                      border: Border.all(
                        color: const Color(0xFFF87171).withValues(alpha: 0.4),
                      ),
                    ),
                    child: Text(
                      _error!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFFFECACA),
                      ),
                    ),
                  ),
                ],
              ],

              // AP Fallback Tab
              if (_tab == 'ap') ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF090D12),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFF1E2836)),
                  ),
                  child: const Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '3 bước ghép đôi qua WiFi ESP32:',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      SizedBox(height: 8),
                      Text(
                        '1. Bấm Chép Mã ghép đôi nhanh bên dưới.',
                        style: TextStyle(
                          fontSize: 12,
                          color: Color(0xFF9FB0C3),
                          height: 1.4,
                        ),
                      ),
                      Text(
                        '2. Kết nối WiFi điện thoại vào mạng MTMN-SMART-SETUP (giữ nút BOOT 3 giây nếu cần bật lại).',
                        style: TextStyle(
                          fontSize: 12,
                          color: Color(0xFF9FB0C3),
                          height: 1.4,
                        ),
                      ),
                      Text(
                        '3. Trang cài đặt 192.168.4.1 tự mở → chọn WiFi nhà, nhập mật khẩu và dán Mã ghép đôi.',
                        style: TextStyle(
                          fontSize: 12,
                          color: Color(0xFF9FB0C3),
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: const Color(0xFF090D12),
                    borderRadius: BorderRadius.circular(11),
                    border: Border.all(color: const Color(0xFF1E2836)),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Mã ghép đôi nhanh (bảo mật)',
                              style: TextStyle(
                                fontSize: 11,
                                color: Color(0xFF8B9BB0),
                              ),
                            ),
                            Text(
                              widget.pairBundle.isNotEmpty
                                  ? 'MTMN1.${widget.uid.length > 6 ? widget.uid.substring(0, 6) : widget.uid}•••••'
                                  : 'Chưa đăng nhập Firebase',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontFamily: 'monospace',
                              ),
                            ),
                          ],
                        ),
                      ),
                      FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFF59E0B),
                          foregroundColor: const Color(0xFF090D12),
                        ),
                        onPressed: widget.pairBundle.isEmpty
                            ? null
                            : () async {
                                await Clipboard.setData(
                                  ClipboardData(text: widget.pairBundle),
                                );
                                if (!context.mounted) return;
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content:
                                        Text('Đã sao chép Mã ghép đôi nhanh.'),
                                  ),
                                );
                              },
                        icon: const Icon(Icons.copy, size: 15),
                        label: const Text(
                          'Chép',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                if (widget.isOnboarding &&
                    widget.onProvisionComplete != null) ...[
                  const SizedBox(height: 12),
                  _buildDefaultDevicesPreview(),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFFF59E0B),
                      foregroundColor: const Color(0xFF090D12),
                      minimumSize: const Size.fromHeight(44),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(11),
                      ),
                    ),
                    onPressed: _completingProvision
                        ? null
                        : () => _finishProvisioning(manual: true),
                    icon: const Icon(Icons.check_circle_outline, size: 18),
                    label: Text(
                      _completingProvision
                          ? 'Đang tạo 3 thiết bị mặc định...'
                          : 'Tôi đã kết nối mạch — Tạo 3 thiết bị mặc định & Vào app',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}
