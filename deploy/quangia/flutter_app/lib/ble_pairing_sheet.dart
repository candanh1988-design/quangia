import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import 'package:permission_handler/permission_handler.dart';

const _bleServiceUuid = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const _bleRxCharUuid = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const _bleTxCharUuid = '1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101';

const _relayLabels = <(String, String)>[
  ('quat_phong_ngu', 'Quạt phòng ngủ (K1)'),
  ('den_phong_ngu', 'Đèn phòng ngủ (K2)'),
  ('den_ngu', 'Đèn ngủ (K3)'),
  ('den_san_vuon', 'Đèn sân vườn (K4)'),
];

class BlePairingSheet extends StatefulWidget {
  final String pairBundle;
  final String uid;
  final bool isFirebaseMode;

  const BlePairingSheet({
    super.key,
    required this.pairBundle,
    required this.uid,
    required this.isFirebaseMode,
  });

  @override
  State<BlePairingSheet> createState() => _BlePairingSheetState();
}

class _BlePairingSheetState extends State<BlePairingSheet> {
  String _tab = 'ble';
  final _ssidCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _hidePass = true;

  bool _scanning = false;
  bool _wifiScanning = false;
  bool _wifiScanDone = false;
  bool _connecting = false;
  bool _sending = false;
  String? _error;
  String? _statusMsg;

  final List<ScanResult> _found = [];
  final List<Map<String, dynamic>> _scannedWifi = [];
  StreamSubscription<List<ScanResult>>? _scanSub;
  StreamSubscription<BluetoothConnectionState>? _connSub;
  StreamSubscription<List<int>>? _txSub;
  Timer? _statusTimer;
  Timer? _wifiScanTimer;

  BluetoothDevice? _device;
  BluetoothCharacteristic? _rxChar;
  BluetoothCharacteristic? _txChar;
  Map<String, dynamic>? _espStatus;

  @override
  void dispose() {
    _statusTimer?.cancel();
    _wifiScanTimer?.cancel();
    _scanSub?.cancel();
    _txSub?.cancel();
    _connSub?.cancel();
    _device?.disconnect();
    _ssidCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<bool> _ensureBleReady() async {
    final supported = await FlutterBluePlus.isSupported;
    if (!supported) {
      setState(() => _error = 'Thiết bị này không hỗ trợ Bluetooth BLE.');
      return false;
    }

    final statuses = await [
      Permission.bluetoothScan,
      Permission.bluetoothConnect,
      Permission.locationWhenInUse,
    ].request();

    final scanDenied = statuses[Permission.bluetoothScan]?.isPermanentlyDenied == true ||
        statuses[Permission.bluetoothScan]?.isDenied == true;
    final connDenied = statuses[Permission.bluetoothConnect]?.isPermanentlyDenied == true ||
        statuses[Permission.bluetoothConnect]?.isDenied == true;
    if (scanDenied || connDenied) {
      setState(() {
        _error = 'Hãy cấp quyền Bluetooth cho ứng dụng để quét tìm mạch ESP32.';
      });
      return false;
    }

    final adapterState = await FlutterBluePlus.adapterState.first;
    if (adapterState != BluetoothAdapterState.on) {
      try {
        await FlutterBluePlus.turnOn();
      } catch (_) {
        setState(() => _error = 'Vui lòng bật Bluetooth trên điện thoại trước khi quét.');
        return false;
      }
    }
    return true;
  }

  Future<void> _startScan() async {
    if (_scanning) return;
    setState(() {
      _error = null;
      _statusMsg = null;
      _found.clear();
    });
    if (!await _ensureBleReady()) return;

    setState(() {
      _scanning = true;
      _statusMsg = 'Đang tìm mạch MTMN-SMART ở gần...';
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
        if (name.toUpperCase().contains('MTMN') || hasUuid) {
          matched.add(r);
        }
      }
      setState(() {
        _found
          ..clear()
          ..addAll(matched);
      });
    });

    try {
      await FlutterBluePlus.startScan(timeout: const Duration(seconds: 7));
    } catch (e) {
      if (mounted) {
        setState(() => _error = 'Không thể quét Bluetooth: $e');
      }
    } finally {
      if (mounted) {
        setState(() {
          _scanning = false;
          if (_found.isEmpty && _error == null) {
            _statusMsg = 'Chưa thấy mạch MTMN-SMART. Hãy kiểm tra nguồn ESP32 và thử lại.';
          } else if (_found.isNotEmpty) {
            _statusMsg = 'Chọn thiết bị MTMN-SMART bên dưới để kết nối.';
          }
        });
      }
    }
  }

  Future<void> _disconnectDevice() async {
    _statusTimer?.cancel();
    _statusTimer = null;
    _wifiScanTimer?.cancel();
    _wifiScanTimer = null;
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
    });
  }

  void _parseEspBytes(List<int> bytes) {
    if (bytes.isEmpty || !mounted) return;
    try {
      final raw = utf8.decode(bytes).trim();
      if (!raw.startsWith('{')) return;
      final obj = jsonDecode(raw);
      if (obj is Map<String, dynamic>) {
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
            _scannedWifi.sort((a, b) => (b['rssi'] as int).compareTo(a['rssi'] as int));
          });
          return;
        }
        if (msgType == 'wifi_done') {
          _wifiScanTimer?.cancel();
          setState(() {
            _wifiScanning = false;
            _wifiScanDone = true;
            _statusMsg = 'Chọn tên WiFi 2.4GHz bên trên, nhập mật khẩu rồi bấm gửi.';
          });
          return;
        }
        setState(() => _espStatus = obj);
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
      _statusMsg = 'Đang nhờ ESP32 quét các mạng WiFi 2.4GHz quanh đây...';
    });
    _wifiScanTimer?.cancel();
    _wifiScanTimer = Timer(const Duration(seconds: 12), () {
      if (!mounted) return;
      setState(() {
        _wifiScanning = false;
        _wifiScanDone = true;
        _error = 'Chưa nhận được danh sách WiFi từ ESP32. Bạn vẫn có thể tự nhập tên WiFi.';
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

  Future<void> _connectDevice(BluetoothDevice dev) async {
    if (_connecting) return;
    await FlutterBluePlus.stopScan();
    await _disconnectDevice();

    setState(() {
      _connecting = true;
      _error = null;
      _statusMsg = 'Đang kết nối tới ${dev.platformName.isNotEmpty ? dev.platformName : 'MTMN-SMART'}...';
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
        throw Exception('Thiết bị không đúng dịch vụ MTMN-SMART.');
      }

      _connSub = dev.connectionState.listen((state) {
        if (state == BluetoothConnectionState.disconnected && mounted) {
          setState(() {
            _device = null;
            _rxChar = null;
            _txChar = null;
          });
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
        _statusMsg = 'Đã kết nối BLE! Nhập WiFi nhà bạn rồi bấm Gửi cấu hình.';
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Lỗi kết nối BLE: ${e.toString().replaceFirst('Exception: ', '')}';
          _statusMsg = null;
        });
      }
    } finally {
      if (mounted) setState(() => _connecting = false);
    }
  }

  Future<void> _sendBleLine(String line) async {
    final rx = _rxChar;
    if (rx == null) throw Exception('Chưa kết nối Bluetooth tới ESP32.');
    final payload = utf8.encode(line.endsWith('\n') ? line : '$line\n');
    const chunkSize = 80;
    for (var i = 0; i < payload.length; i += chunkSize) {
      final end = (i + chunkSize < payload.length) ? i + chunkSize : payload.length;
      await rx.write(payload.sublist(i, end), withoutResponse: false);
      if (end < payload.length) {
        await Future.delayed(const Duration(milliseconds: 35));
      }
    }
  }

  Future<void> _provisionOverBle() async {
    final ssid = _ssidCtrl.text.trim();
    if (ssid.isEmpty) {
      setState(() => _error = 'Vui lòng nhập tên WiFi nhà bạn.');
      return;
    }
    if (_rxChar == null) {
      setState(() => _error = 'Hãy quét và kết nối mạch MTMN-SMART trước.');
      return;
    }

    setState(() {
      _sending = true;
      _error = null;
      _statusMsg = 'Đang gửi WiFi & tài khoản sang ESP32...';
    });

    try {
      if (widget.isFirebaseMode && widget.pairBundle.isNotEmpty) {
        await _sendBleLine('PAIR ${widget.pairBundle}');
        await Future.delayed(const Duration(milliseconds: 120));
      }
      await _sendBleLine('WIFI $ssid|${_passCtrl.text}');
      await Future.delayed(const Duration(milliseconds: 300));
      await _sendBleLine('STATUS');

      if (!mounted) return;
      setState(() {
        _statusMsg = 'Đã gửi xong! Đang chờ ESP32 nối WiFi & Firebase...';
      });

      _statusTimer?.cancel();
      var count = 0;
      _statusTimer = Timer.periodic(const Duration(seconds: 2), (t) {
        count++;
        if (_rxChar == null || count > 8) {
          t.cancel();
          return;
        }
        _sendBleLine('STATUS').catchError((_) {});
      });
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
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
        onTap: () => setState(() => _tab = id),
        borderRadius: BorderRadius.circular(9),
        child: Container(
          height: 38,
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
                size: 15,
                color: active ? const Color(0xFF090D12) : const Color(0xFF8B9BB0),
              ),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: active ? const Color(0xFF090D12) : const Color(0xFF8B9BB0),
                ),
              ),
            ],
          ),
        ),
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
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Row(
                    children: [
                      Icon(Icons.bluetooth_searching, color: Color(0xFF38BDF8), size: 20),
                      SizedBox(width: 8),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Ghép đôi ESP32 tự động',
                            style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
                          ),
                          Text(
                            'Kết nối nhanh kiểu Tuya — BLE & WiFi',
                            style: TextStyle(fontSize: 11, color: Color(0xFF8B9BB0)),
                          ),
                        ],
                      ),
                    ],
                  ),
                  IconButton(
                    icon: const Icon(Icons.close, size: 20),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: const Color(0xFF090D12),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF1E2836)),
                ),
                child: Row(
                  children: [
                    _tabChip('ble', Icons.bluetooth, 'Bluetooth (1 chạm)'),
                    _tabChip('ap', Icons.wifi, 'WiFi MTMN-SETUP'),
                  ],
                ),
              ),
              const SizedBox(height: 14),

              if (_tab == 'ble') ...[
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFF0C2236),
                    foregroundColor: const Color(0xFF7DD3FC),
                    minimumSize: const Size.fromHeight(42),
                    side: BorderSide(color: const Color(0xFF38BDF8).withValues(alpha: 0.45)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                  ),
                  onPressed: _scanning ? null : _startScan,
                  icon: _scanning
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF7DD3FC)),
                        )
                      : const Icon(Icons.radar, size: 18),
                  label: Text(
                    _scanning ? 'Đang quét ESP32...' : 'Quét tìm MTMN-SMART quanh đây',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                ),

                if (_found.isNotEmpty && _device == null) ...[
                  const SizedBox(height: 10),
                  ..._found.map((r) {
                    final name = r.device.platformName.isNotEmpty
                        ? r.device.platformName
                        : (r.advertisementData.advName.isNotEmpty
                            ? r.advertisementData.advName
                            : 'MTMN-SMART');
                    return Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(11),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: ListTile(
                        dense: true,
                        leading: const Icon(Icons.memory, color: Color(0xFF38BDF8)),
                        title: Text(name, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                        subtitle: Text('Tín hiệu: ${r.rssi} dBm', style: const TextStyle(fontSize: 11, color: Color(0xFF8B9BB0))),
                        trailing: FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF090D12),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          onPressed: _connecting ? null : () => _connectDevice(r.device),
                          child: Text(_connecting ? 'Đang nối...' : 'Kết nối', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                        ),
                      ),
                    );
                  }),
                ],

                if (_device != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0B1815),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFF1D6E52)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Row(
                              children: [
                                Icon(Icons.bluetooth_connected, size: 17, color: Color(0xFF34D399)),
                                SizedBox(width: 6),
                                Text('Đã nối BLE: MTMN-SMART', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                              ],
                            ),
                            TextButton(
                              onPressed: _disconnectDevice,
                              child: const Text('Ngắt', style: TextStyle(fontSize: 12)),
                            ),
                          ],
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                wifiOk ? 'WiFi: Đã nối ($espIp)' : 'WiFi: Chờ kết nối',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  color: wifiOk ? const Color(0xFF34D399) : const Color(0xFFFCD34D),
                                ),
                              ),
                            ),
                            Expanded(
                              child: Text(
                                fbOk ? 'Firebase: Sẵn sàng' : 'Firebase: Đang chờ',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  color: fbOk ? const Color(0xFF34D399) : const Color(0xFFFCD34D),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Tên WiFi nhà bạn (2.4GHz)',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF9FB0C3)),
                      ),
                      TextButton.icon(
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        onPressed: _wifiScanning ? null : _scanWifiViaEsp,
                        icon: _wifiScanning
                            ? const SizedBox(
                                width: 12,
                                height: 12,
                                child: CircularProgressIndicator(strokeWidth: 1.8, color: Color(0xFF7DD3FC)),
                              )
                            : const Icon(Icons.refresh, size: 14, color: Color(0xFF7DD3FC)),
                        label: Text(
                          _wifiScanning ? 'Đang quét...' : 'Quét WiFi',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF7DD3FC)),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: _ssidCtrl,
                    decoration: InputDecoration(
                      hintText: 'Bấm Quét WiFi hoặc gõ tên mạng 2.4GHz',
                      filled: true,
                      fillColor: const Color(0xFF090D12),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                    ),
                  ),
                  if (_wifiScanning || _scannedWifi.isNotEmpty || _wifiScanDone) ...[
                    const SizedBox(height: 8),
                    Container(
                      constraints: const BoxConstraints(maxHeight: 170),
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: const Color(0xFF090D12),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFF1E2836)),
                      ),
                      child: (_wifiScanning && _scannedWifi.isEmpty)
                          ? const Padding(
                              padding: EdgeInsets.symmetric(vertical: 12),
                              child: Center(
                                child: Text(
                                  'ESP32 đang quét mạng WiFi 2.4GHz...',
                                  style: TextStyle(fontSize: 11.5, color: Color(0xFF9FB0C3)),
                                ),
                              ),
                            )
                          : _scannedWifi.isEmpty
                              ? const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 8),
                                  child: Center(
                                    child: Text(
                                      'Chưa thấy mạng WiFi 2.4GHz. Hãy bấm Quét WiFi lại hoặc tự nhập.',
                                      style: TextStyle(fontSize: 11.5, color: Color(0xFF8B9BB0)),
                                    ),
                                  ),
                                )
                              : ListView.builder(
                                  shrinkWrap: true,
                                  itemCount: _scannedWifi.length,
                                  itemBuilder: (ctx, idx) {
                                    final net = _scannedWifi[idx];
                                    final netSsid = net['ssid'] as String;
                                    final rssi = net['rssi'] as int;
                                    final enc = net['enc'] == true;
                                    final selected = _ssidCtrl.text.trim() == netSsid;
                                    return InkWell(
                                      borderRadius: BorderRadius.circular(8),
                                      onTap: () => setState(() => _ssidCtrl.text = netSsid),
                                      child: Container(
                                        margin: const EdgeInsets.only(bottom: 4),
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                        decoration: BoxDecoration(
                                          color: selected
                                              ? const Color(0xFFF59E0B).withValues(alpha: 0.16)
                                              : const Color(0xFF111720),
                                          borderRadius: BorderRadius.circular(8),
                                          border: Border.all(
                                            color: selected ? const Color(0xFFF59E0B) : Colors.transparent,
                                          ),
                                        ),
                                        child: Row(
                                          children: [
                                            Icon(
                                              Icons.wifi,
                                              size: 15,
                                              color: rssi >= -60
                                                  ? const Color(0xFF34D399)
                                                  : (rssi >= -75 ? const Color(0xFFFCD34D) : const Color(0xFFF87171)),
                                            ),
                                            const SizedBox(width: 8),
                                            Expanded(
                                              child: Text(
                                                netSsid,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                                              ),
                                            ),
                                            Text('$rssi dBm', style: const TextStyle(fontSize: 10.5, color: Color(0xFF8B9BB0))),
                                            if (enc) ...[
                                              const SizedBox(width: 4),
                                              const Icon(Icons.lock, size: 12, color: Color(0xFF64748B)),
                                            ],
                                            if (selected) ...[
                                              const SizedBox(width: 4),
                                              const Icon(Icons.check, size: 14, color: Color(0xFFF59E0B)),
                                            ],
                                          ],
                                        ),
                                      ),
                                    );
                                  },
                                ),
                    ),
                  ],
                  const SizedBox(height: 10),
                  TextField(
                    controller: _passCtrl,
                    obscureText: _hidePass,
                    decoration: InputDecoration(
                      labelText: 'Mật khẩu WiFi',
                      filled: true,
                      fillColor: const Color(0xFF090D12),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(11)),
                      suffixIcon: IconButton(
                        icon: Icon(_hidePass ? Icons.visibility : Icons.visibility_off, size: 18),
                        onPressed: () => setState(() => _hidePass = !_hidePass),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFFF59E0B),
                      foregroundColor: const Color(0xFF090D12),
                      minimumSize: const Size.fromHeight(44),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                    ),
                    onPressed: _sending ? null : _provisionOverBle,
                    icon: const Icon(Icons.send, size: 17),
                    label: Text(
                      _sending ? 'Đang gửi cấu hình...' : 'Gửi WiFi & Tài khoản sang ESP32',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Thử bật/tắt trực tiếp qua Bluetooth (kể cả khi mất mạng):',
                    style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF9FB0C3)),
                  ),
                  const SizedBox(height: 8),
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 8,
                    mainAxisSpacing: 8,
                    childAspectRatio: 3.1,
                    children: _relayLabels.map((item) {
                      final isOn = devMap[item.$1] == 'on';
                      return OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          backgroundColor: isOn
                              ? const Color(0xFFF59E0B).withValues(alpha: 0.16)
                              : const Color(0xFF090D12),
                          side: BorderSide(
                            color: isOn ? const Color(0xFFF59E0B) : const Color(0xFF1E2836),
                          ),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                        ),
                        onPressed: () => _toggleBleRelay(item.$1),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                item.$2,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w600,
                                  color: isOn ? const Color(0xFFFDE68A) : const Color(0xFFCBD5E1),
                                ),
                              ),
                            ),
                            Icon(
                              Icons.power_settings_new,
                              size: 15,
                              color: isOn ? const Color(0xFFF59E0B) : const Color(0xFF64748B),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
                  if (wifiOk && fbOk) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0E2D24),
                        borderRadius: BorderRadius.circular(9),
                        border: Border.all(color: const Color(0xFF1D6E52)),
                      ),
                      child: const Text(
                        'Kết nối thành công! Vào Cấu hình → Chân ESP32 ngay trong app để xem và đổi danh sách 11 chân GPIO.',
                        style: TextStyle(fontSize: 11.5, color: Color(0xFFA7F3D0)),
                      ),
                    ),
                  ],
                ],

                if (_statusMsg != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0C1B29),
                      borderRadius: BorderRadius.circular(9),
                      border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.35)),
                    ),
                    child: Text(_statusMsg!, style: const TextStyle(fontSize: 12, color: Color(0xFFBAE6FD))),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF2A1216),
                      borderRadius: BorderRadius.circular(9),
                      border: Border.all(color: const Color(0xFFF87171).withValues(alpha: 0.4)),
                    ),
                    child: Text(_error!, style: const TextStyle(fontSize: 12, color: Color(0xFFFECACA))),
                  ),
                ],
              ],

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
                      Text('3 bước ghép đôi qua WiFi ESP32:', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                      SizedBox(height: 8),
                      Text('1. Bấm Chép Mã ghép đôi nhanh bên dưới.', style: TextStyle(fontSize: 12, color: Color(0xFF9FB0C3), height: 1.4)),
                      Text('2. Kết nối WiFi điện thoại vào mạng MTMN-SMART-SETUP (giữ nút BOOT 3 giây nếu cần bật lại).', style: TextStyle(fontSize: 12, color: Color(0xFF9FB0C3), height: 1.4)),
                      Text('3. Trang cài đặt 192.168.4.1 tự mở → chọn WiFi nhà, nhập mật khẩu và dán Mã ghép đôi.', style: TextStyle(fontSize: 12, color: Color(0xFF9FB0C3), height: 1.4)),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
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
                            const Text('Mã ghép đôi nhanh (bảo mật)', style: TextStyle(fontSize: 11, color: Color(0xFF8B9BB0))),
                            Text(
                              widget.pairBundle.isNotEmpty
                                  ? 'MTMN1.${widget.uid.length > 6 ? widget.uid.substring(0, 6) : widget.uid}•••••'
                                  : 'Chưa đăng nhập Firebase',
                              style: const TextStyle(fontSize: 12.5, fontFamily: 'monospace'),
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
                                await Clipboard.setData(ClipboardData(text: widget.pairBundle));
                                if (!context.mounted) return;
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Đã sao chép Mã ghép đôi nhanh.')),
                                );
                              },
                        icon: const Icon(Icons.copy, size: 15),
                        label: const Text('Chép', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
