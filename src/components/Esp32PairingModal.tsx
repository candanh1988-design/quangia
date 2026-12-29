import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bluetooth,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Power,
  Radio,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';

const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const BLE_RX_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const BLE_TX_CHAR_UUID = '1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101';

const RELAY_LABELS: Array<{ id: string; label: string }> = [
  { id: 'quat_phong_ngu', label: 'Quạt phòng ngủ (K1)' },
  { id: 'den_phong_ngu', label: 'Đèn phòng ngủ (K2)' },
  { id: 'den_ngu', label: 'Đèn ngủ (K3)' },
  { id: 'den_san_vuon', label: 'Đèn sân vườn (K4)' },
];

interface WebBleCharacteristic extends EventTarget {
  value?: DataView | null;
  readValue(): Promise<DataView>;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<WebBleCharacteristic>;
}

interface WebBleService {
  getCharacteristic(uuid: string): Promise<WebBleCharacteristic>;
}

interface WebBleServer {
  connected: boolean;
  connect(): Promise<WebBleServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<WebBleService>;
}

interface WebBleDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: WebBleServer;
}

interface WebBluetoothApi {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
  }): Promise<WebBleDevice>;
}

interface EspBleStatus {
  node?: string;
  board?: string;
  wifi?: boolean;
  ssid?: string;
  ip?: string;
  fb?: boolean;
  setupap?: boolean;
  devices?: Record<string, string>;
}

interface ScannedWifiNetwork {
  ssid: string;
  rssi: number;
  enc: boolean;
}

interface Esp32PairingModalProps {
  open: boolean;
  onClose: () => void;
  uid: string;
  refreshToken: string;
}

function getWebBluetooth(): WebBluetoothApi | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: WebBluetoothApi };
  return nav.bluetooth ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getSignalColor(rssi: number): string {
  if (rssi >= -60) return 'text-[#34d399]';
  if (rssi >= -75) return 'text-[#fcd34d]';
  return 'text-[#f87171]';
}

export default function Esp32PairingModal({
  open,
  onClose,
  uid,
  refreshToken,
}: Esp32PairingModalProps) {
  const hasWebBle = getWebBluetooth() !== null;
  const [tab, setTab] = useState<'ble' | 'ap'>(() => (hasWebBle ? 'ble' : 'ap'));
  const [ssid, setSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [bleBusy, setBleBusy] = useState(false);
  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiScanDone, setWifiScanDone] = useState(false);
  const [scannedNetworks, setScannedNetworks] = useState<ScannedWifiNetwork[]>([]);
  const [bleConnectedName, setBleConnectedName] = useState('');
  const [bleStatusText, setBleStatusText] = useState('');
  const [bleError, setBleError] = useState('');
  const [espStatus, setEspStatus] = useState<EspBleStatus | null>(null);
  const [copiedBundle, setCopiedBundle] = useState(false);

  const bleDeviceRef = useRef<WebBleDevice | null>(null);
  const rxCharRef = useRef<WebBleCharacteristic | null>(null);
  const txCharRef = useRef<WebBleCharacteristic | null>(null);
  const notifyHandlerRef = useRef<((ev: Event) => void) | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const scanTimeoutRef = useRef<number | null>(null);
  const passInputRef = useRef<HTMLInputElement | null>(null);

  const clearScanTimeout = () => {
    if (scanTimeoutRef.current !== null) {
      window.clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
  };

  const cleanupBle = () => {
    clearScanTimeout();
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (txCharRef.current && notifyHandlerRef.current) {
      txCharRef.current.removeEventListener('characteristicvaluechanged', notifyHandlerRef.current);
    }
    notifyHandlerRef.current = null;
    txCharRef.current = null;
    rxCharRef.current = null;
    if (bleDeviceRef.current?.gatt?.connected) {
      try {
        bleDeviceRef.current.gatt.disconnect();
      } catch {
        // ignore disconnect error
      }
    }
    bleDeviceRef.current = null;
    setBleConnectedName('');
    setWifiScanning(false);
  };

  useEffect(() => {
    if (!open) {
      cleanupBle();
      setBleError('');
      setBleStatusText('');
      setEspStatus(null);
      setCopiedBundle(false);
      setScannedNetworks([]);
      setWifiScanDone(false);
    } else {
      setTab(getWebBluetooth() ? 'ble' : 'ap');
    }
    return () => {
      cleanupBle();
    };
  }, [open]);

  if (!open) return null;

  const pairBundle = uid && refreshToken ? `MTMN1.${uid}.${refreshToken}` : '';

  const parseEspPayload = (dv?: DataView | null) => {
    if (!dv) return;
    try {
      const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      const text = new TextDecoder().decode(bytes).trim();
      if (!text.startsWith('{')) return;
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const msgType = typeof parsed.type === 'string' ? parsed.type : '';

      if (msgType === 'wifi_start') {
        setScannedNetworks([]);
        setWifiScanDone(false);
        setWifiScanning(true);
        return;
      }
      if (msgType === 'wifi_item') {
        const netSsid = typeof parsed.ssid === 'string' ? parsed.ssid.trim() : '';
        if (!netSsid) return;
        const rssi = typeof parsed.rssi === 'number' ? parsed.rssi : -80;
        const enc = Boolean(parsed.enc);
        setScannedNetworks((prev) => {
          const filtered = prev.filter((n) => n.ssid !== netSsid);
          return [...filtered, { ssid: netSsid, rssi, enc }].sort((a, b) => b.rssi - a.rssi);
        });
        return;
      }
      if (msgType === 'wifi_done') {
        clearScanTimeout();
        setWifiScanning(false);
        setWifiScanDone(true);
        setBleStatusText('Chọn tên WiFi 2.4GHz nhà bạn bên trên, nhập mật khẩu rồi bấm gửi.');
        return;
      }

      setEspStatus(parsed as EspBleStatus);
    } catch {
      // ignore non-JSON or partial notification
    }
  };

  const sendBleLine = async (line: string) => {
    const ch = rxCharRef.current;
    if (!ch) throw new Error('Chưa kết nối tới ESP32 qua Bluetooth.');
    const bytes = new TextEncoder().encode(line.endsWith('\n') ? line : `${line}\n`);
    const chunkSize = 80;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      if (ch.writeValueWithResponse) {
        await ch.writeValueWithResponse(slice);
      } else {
        await ch.writeValue(slice);
      }
      if (offset + chunkSize < bytes.length) {
        await sleep(35);
      }
    }
  };

  const ensureBleConnected = async (): Promise<boolean> => {
    if (rxCharRef.current && bleDeviceRef.current?.gatt?.connected) {
      return true;
    }
    const bt = getWebBluetooth();
    if (!bt) {
      setTab('ap');
      return false;
    }

    setBleStatusText('Đang mở hộp thoại chọn Bluetooth MTMN-SMART...');
    cleanupBle();

    const device = await bt.requestDevice({
      filters: [{ namePrefix: 'MTMN' }, { services: [BLE_SERVICE_UUID] }],
      optionalServices: [BLE_SERVICE_UUID],
    });
    bleDeviceRef.current = device;

    device.addEventListener('gattserverdisconnected', () => {
      clearScanTimeout();
      setBleConnectedName('');
      setWifiScanning(false);
      rxCharRef.current = null;
      txCharRef.current = null;
    });

    setBleStatusText(`Đang kết nối tới ${device.name || 'MTMN-SMART'}...`);
    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Không thể khởi tạo kết nối GATT tới ESP32.');
    }

    const service = await server.getPrimaryService(BLE_SERVICE_UUID);
    const rxChar = await service.getCharacteristic(BLE_RX_CHAR_UUID);
    const txChar = await service.getCharacteristic(BLE_TX_CHAR_UUID);
    rxCharRef.current = rxChar;
    txCharRef.current = txChar;

    const onNotify = (ev: Event) => {
      const target = ev.target as WebBleCharacteristic;
      parseEspPayload(target.value);
    };
    notifyHandlerRef.current = onNotify;
    txChar.addEventListener('characteristicvaluechanged', onNotify);
    await txChar.startNotifications();

    try {
      const initialDv = await txChar.readValue();
      parseEspPayload(initialDv);
    } catch {
      // optional initial read
    }

    setBleConnectedName(device.name || 'MTMN-SMART');
    return true;
  };

  const startStatusPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
    }
    let checks = 0;
    pollTimerRef.current = window.setInterval(() => {
      checks += 1;
      if (!rxCharRef.current || checks > 8) {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        return;
      }
      void sendBleLine('STATUS').catch(() => {});
    }, 2500);
  };

  const scanWifiViaEsp32 = async () => {
    if (wifiScanning || bleBusy) return;
    setBleError('');
    setBleBusy(true);
    try {
      const ok = await ensureBleConnected();
      if (!ok) return;

      setScannedNetworks([]);
      setWifiScanDone(false);
      setWifiScanning(true);
      setBleStatusText('Đang nhờ ESP32 quét các mạng WiFi 2.4GHz quanh đây...');

      clearScanTimeout();
      scanTimeoutRef.current = window.setTimeout(() => {
        setWifiScanning(false);
        setWifiScanDone(true);
        setBleStatusText('');
        setBleError(
          'Chưa nhận được danh sách WiFi từ ESP32. Hãy kiểm tra mạch đã nạp bản firmware mới hỗ trợ SCANWIFI, hoặc tự nhập tên WiFi bên trên.',
        );
      }, 12000);

      await sendBleLine('SCANWIFI');
    } catch (err) {
      clearScanTimeout();
      setWifiScanning(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('chosen')) {
        setBleStatusText('');
      } else {
        setBleError(msg || 'Không thể kết nối ESP32 để quét WiFi.');
        setBleStatusText('');
      }
    } finally {
      setBleBusy(false);
    }
  };

  const connectAndPairBle = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const bt = getWebBluetooth();
    if (!bt) {
      setTab('ap');
      return;
    }
    const cleanSsid = ssid.trim();
    if (!pairBundle) {
      setBleError('Không đọc được phiên đăng nhập Google. Hãy đăng nhập lại.');
      return;
    }

    // Nếu chưa nhập WiFi thì tự kết nối Bluetooth rồi quét luôn danh sách WiFi quanh ESP32
    if (!cleanSsid) {
      await scanWifiViaEsp32();
      return;
    }

    setBleBusy(true);
    setBleError('');

    try {
      const ok = await ensureBleConnected();
      if (!ok) return;

      setBleStatusText('Đang gửi tài khoản Firebase & WiFi sang ESP32...');
      await sendBleLine(`PAIR ${pairBundle}`);
      await sleep(120);
      await sendBleLine(`WIFI ${cleanSsid}|${wifiPass}`);
      await sleep(300);
      await sendBleLine('STATUS');

      setBleStatusText('Đã gửi cấu hình sang ESP32! Đang chờ ESP32 nối WiFi & Firebase...');
      startStatusPolling();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('chosen')) {
        setBleStatusText('');
      } else {
        setBleError(msg || 'Không thể kết nối Bluetooth tới ESP32.');
        setBleStatusText('');
      }
    } finally {
      setBleBusy(false);
    }
  };

  const selectScannedWifi = (netSsid: string) => {
    setSsid(netSsid);
    setBleError('');
    window.setTimeout(() => passInputRef.current?.focus(), 60);
  };

  const toggleBleRelay = async (id: string) => {
    setBleError('');
    try {
      await sendBleLine(`TOGGLE ${id}`);
    } catch (err) {
      setBleError(err instanceof Error ? err.message : 'Lỗi gửi lệnh BLE.');
    }
  };

  const copyPairBundle = async () => {
    if (!pairBundle) return;
    try {
      await navigator.clipboard.writeText(pairBundle);
      setCopiedBundle(true);
      window.setTimeout(() => setCopiedBundle(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#38bdf8]">
              <Bluetooth className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Ghép đôi ESP32 tự động</h2>
              <p className="text-[11px] text-[#8b9bb0]">Kết nối nhanh kiểu Tuya — không cần nạp lại code</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-[12px] border border-[#1e2836] bg-[#090d12] p-1">
          <button
            type="button"
            onClick={() => setTab('ble')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[11.5px] font-semibold transition-colors ${
              tab === 'ble'
                ? 'bg-[#f59e0b] text-[#090d12]'
                : 'text-[#8b9bb0] hover:bg-[#151d28] hover:text-white'
            }`}
          >
            <Bluetooth className="h-3.5 w-3.5 shrink-0" />
            <span>Bluetooth (1 chạm)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('ap')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[11.5px] font-semibold transition-colors ${
              tab === 'ap'
                ? 'bg-[#f59e0b] text-[#090d12]'
                : 'text-[#8b9bb0] hover:bg-[#151d28] hover:text-white'
            }`}
          >
            <Wifi className="h-3.5 w-3.5 shrink-0" />
            <span>WiFi ESP32 (iPhone)</span>
          </button>
        </div>

        {tab === 'ble' && (
          <div className="space-y-3.5">
            {!hasWebBle ? (
              <div className="space-y-3 rounded-[12px] border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-3.5 text-[12.5px] leading-relaxed text-[#fde68a]">
                <p>
                  Trình duyệt hiện tại (như iPhone Safari) chưa hỗ trợ quét Bluetooth trực tiếp trên Web. Bạn hãy dùng tab{' '}
                  <strong className="text-white">WiFi ESP32 (iPhone)</strong> để ghép đôi cực nhanh bằng WiFi phát ra từ mạch, hoặc mở Web bằng{' '}
                  <strong className="text-white">Chrome trên Android / Máy tính</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('ap')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[#f59e0b] px-3.5 text-xs font-bold text-[#090d12]"
                >
                  <Wifi className="h-3.5 w-3.5" />
                  <span>Chuyển sang ghép đôi bằng WiFi ESP32</span>
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={connectAndPairBle} className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="pair-wifi-ssid" className="text-xs font-semibold text-[#8b9bb0]">
                        Tên WiFi nhà bạn (2.4GHz)
                      </label>
                      <button
                        type="button"
                        onClick={scanWifiViaEsp32}
                        disabled={bleBusy || wifiScanning}
                        className="inline-flex items-center gap-1 rounded-md border border-[#38bdf8]/40 bg-[#0c2236] px-2.5 py-1 text-[11px] font-semibold text-[#7DD3FC] transition-colors hover:bg-[#123250] disabled:opacity-60"
                      >
                        {wifiScanning ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        <span>{wifiScanning ? 'Đang quét...' : 'Quét WiFi'}</span>
                      </button>
                    </div>
                    <input
                      id="pair-wifi-ssid"
                      value={ssid}
                      onChange={(e) => setSsid(e.target.value)}
                      placeholder="Bấm Quét WiFi hoặc gõ tên mạng 2.4GHz"
                      className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                    />
                    {(wifiScanning || scannedNetworks.length > 0 || wifiScanDone) && (
                      <div className="mt-2 rounded-[10px] border border-[#1e2836] bg-[#090d12] p-2">
                        {wifiScanning && scannedNetworks.length === 0 ? (
                          <div className="flex items-center justify-center gap-2 py-3 text-xs text-[#9fb0c3]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38bdf8]" />
                            <span>ESP32 đang quét mạng WiFi 2.4GHz quanh đây...</span>
                          </div>
                        ) : scannedNetworks.length === 0 ? (
                          <p className="py-2 text-center text-xs text-[#8b9bb0]">
                            Không tìm thấy mạng WiFi 2.4GHz nào. Hãy bấm Quét WiFi lại hoặc tự gõ tên.
                          </p>
                        ) : (
                          <div className="max-h-[168px] space-y-1 overflow-y-auto pr-0.5">
                            {scannedNetworks.map((net) => {
                              const selected = ssid.trim() === net.ssid;
                              return (
                                <button
                                  key={net.ssid}
                                  type="button"
                                  onClick={() => selectScannedWifi(net.ssid)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] border px-2.5 py-2 text-left text-xs transition-colors ${
                                    selected
                                      ? 'border-[#f59e0b] bg-[#f59e0b]/14 text-white'
                                      : 'border-transparent bg-[#111720] text-[#cbd5e1] hover:border-[#2c3a4e] hover:bg-[#151d28]'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <Wifi className={`h-3.5 w-3.5 shrink-0 ${getSignalColor(net.rssi)}`} />
                                    <span className="truncate font-medium">{net.ssid}</span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-[#8b9bb0]">
                                    <span>{net.rssi} dBm</span>
                                    {net.enc && <Lock className="h-3 w-3 text-[#64748b]" />}
                                    {selected && <Check className="h-3.5 w-3.5 text-[#f59e0b]" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                    {!bleConnectedName && !wifiScanning && scannedNetworks.length === 0 && (
                      <p className="mt-1 text-[10.5px] text-[#64748b]">
                        Trình duyệt sẽ kết nối Bluetooth tới ESP32 để nhờ mạch quét danh sách WiFi 2.4GHz thật quanh nhà bạn.
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="pair-wifi-pass" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                      Mật khẩu WiFi
                    </label>
                    <div className="relative">
                      <input
                        ref={passInputRef}
                        id="pair-wifi-pass"
                        type={showPass ? 'text' : 'password'}
                        value={wifiPass}
                        onChange={(e) => setWifiPass(e.target.value)}
                        placeholder="Nhập mật khẩu WiFi"
                        className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] pr-10 pl-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Hiện hoặc ẩn mật khẩu"
                        className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-[#8b9bb0] hover:text-white"
                      >
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {bleError && (
                    <p className="rounded-[9px] border border-[#f87171]/35 bg-[#2a1216]/70 px-3 py-2 text-xs text-[#fecaca]">
                      {bleError}
                    </p>
                  )}

                  {bleStatusText && (
                    <p className="rounded-[9px] border border-[#38bdf8]/35 bg-[#0c1b29]/70 px-3 py-2 text-xs text-[#bae6fd]">
                      {bleStatusText}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={bleBusy || wifiScanning}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[11px] bg-[#f59e0b] px-4 text-sm font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
                  >
                    {bleBusy || wifiScanning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Bluetooth className="h-4 w-4" />
                    )}
                    <span>
                      {bleConnectedName
                        ? ssid.trim()
                          ? 'Gửi WiFi & Tài khoản qua Bluetooth'
                          : 'Quét danh sách WiFi quanh ESP32'
                        : ssid.trim()
                          ? 'Kết nối & Ghép đôi MTMN-SMART'
                          : 'Quét & Ghép đôi MTMN-SMART'}
                    </span>
                  </button>
                </form>

                {bleConnectedName && (
                  <div className="space-y-3 rounded-[13px] border border-[#1d6e52]/70 bg-[#0b1815] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Radio className="h-4 w-4 text-[#34d399]" />
                        <span className="text-xs font-bold text-white">Đã nối BLE: {bleConnectedName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={cleanupBle}
                        className="rounded-md border border-[#2c3a4e] bg-[#151d28] px-2 py-1 text-[11px] text-[#cbd5e1] hover:text-white"
                      >
                        Ngắt BLE
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                      <div className="rounded-[9px] border border-[#1e2836] bg-[#090d12] px-2.5 py-2">
                        <span className="block text-[#8b9bb0]">WiFi ESP32</span>
                        <span className={espStatus?.wifi ? 'font-semibold text-[#34d399]' : 'text-[#fcd34d]'}>
                          {espStatus?.wifi ? `Đã nối (${espStatus.ip || 'OK'})` : 'Đang kết nối...'}
                        </span>
                      </div>
                      <div className="rounded-[9px] border border-[#1e2836] bg-[#090d12] px-2.5 py-2">
                        <span className="block text-[#8b9bb0]">Đồng bộ Firebase</span>
                        <span className={espStatus?.fb ? 'font-semibold text-[#34d399]' : 'text-[#fcd34d]'}>
                          {espStatus?.fb ? 'Sẵn sàng 2 chiều' : 'Đang xác thực...'}
                        </span>
                      </div>
                    </div>

                    {espStatus?.wifi && espStatus?.fb && (
                      <p className="rounded-[9px] border border-[#1d6e52] bg-[#0e2d24]/70 px-2.5 py-2 text-[11px] font-medium text-[#a7f3d0]">
                        Kết nối thành công! Vào <strong className="text-white">Cấu hình → Chân ESP32</strong> ngay trong ứng dụng để xem và đổi danh sách 11 chân GPIO.
                      </p>
                    )}

                    {espStatus?.wifi && espStatus?.ip && (
                      <p className="rounded-[9px] border border-[#1e2836] bg-[#090d12] px-2.5 py-2 text-[11px] text-[#9fb0c3]">
                        Hoặc mở trực tiếp trong mạng LAN:{' '}
                        <span className="font-mono text-[#fcd34d]">http://{espStatus.ip}/pins</span>.
                      </p>
                    )}

                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold text-[#9fb0c3]">
                        Thử bật/tắt trực tiếp qua Bluetooth (không cần Internet):
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {RELAY_LABELS.map((r) => {
                          const isOn = espStatus?.devices?.[r.id] === 'on';
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => toggleBleRelay(r.id)}
                              className={`flex items-center justify-between gap-1.5 rounded-[9px] border px-2.5 py-2 text-left text-[11.5px] font-semibold transition-colors ${
                                isOn
                                  ? 'border-[#f59e0b]/70 bg-[#f59e0b]/18 text-[#fde68a]'
                                  : 'border-[#1e2836] bg-[#090d12] text-[#cbd5e1] hover:border-[#2c3a4e]'
                              }`}
                            >
                              <span className="truncate">{r.label}</span>
                              <Power className={`h-3.5 w-3.5 shrink-0 ${isOn ? 'text-[#f59e0b]' : 'text-[#64748b]'}`} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'ap' && (
          <div className="space-y-3">
            <div className="rounded-[12px] border border-[#1e2836] bg-[#090d12] p-3.5 text-[12.5px] leading-relaxed text-[#cbd5e1]">
              <p className="mb-2 font-bold text-white">3 bước ghép đôi nhanh trên iPhone & mọi điện thoại:</p>
              <ol className="list-decimal space-y-1.5 pl-4 text-[#9fb0c3]">
                <li>
                  Bấm nút bên dưới để chép <strong className="text-white">Mã ghép đôi nhanh</strong> của riêng tài khoản bạn.
                </li>
                <li>
                  Vào <strong className="text-white">Cài đặt WiFi</strong> trên điện thoại → chọn WiFi tên{' '}
                  <strong className="text-[#fcd34d]">MTMN-SMART-SETUP</strong> (mạch mới cấp nguồn sẽ tự phát, hoặc giữ nút{' '}
                  <strong className="text-white">BOOT 3 giây</strong> để bật lại).
                </li>
                <li>
                  Trang cài đặt (<span className="font-mono text-white">192.168.4.1</span>) tự mở ra → chọn WiFi nhà, nhập mật khẩu WiFi và{' '}
                  <strong className="text-white">dán Mã ghép đôi</strong> → bấm <strong className="text-white">Lưu &amp; Kết nối ngay</strong>.
                </li>
              </ol>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] text-[#8b9bb0]">Mã ghép đôi nhanh (gồm UID + Token bảo mật)</p>
                <p className="truncate font-mono text-xs text-[#eef2f6]">
                  {pairBundle ? `MTMN1.${uid.slice(0, 6)}•••••` : 'Chưa có thông tin đăng nhập'}
                </p>
              </div>
              <button
                type="button"
                disabled={!pairBundle}
                onClick={copyPairBundle}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[9px] bg-[#f59e0b] px-3 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-50"
              >
                {copiedBundle ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Đã chép
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Chép Mã ghép đôi
                  </>
                )}
              </button>
            </div>

            <p className="text-[11.5px] text-[#8b9bb0]">
              Sau khi lưu xong, đèn LED xanh trên mạch ESP32-C3 Super Mini sáng đứng liên tục nghĩa là đã tự nối vào Firebase nhà bạn thành công.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
