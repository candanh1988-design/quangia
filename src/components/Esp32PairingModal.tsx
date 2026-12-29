import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bluetooth,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Power,
  Radar,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';

const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const BLE_RX_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const BLE_TX_CHAR_UUID = '1c95d5e3-d8f7-4e3a-a7c5-9b2a1c4f0101';

const DEFAULT_CHANNELS: Array<{ id: string; label: string; relayPin: number; touchPin: number }> = [
  { id: 'quat_phong_ngu', label: 'QUẠT', relayPin: 4, touchPin: 20 },
  { id: 'den_phong_ngu', label: 'ĐÈN', relayPin: 5, touchPin: 21 },
  { id: 'den_ngu', label: 'ĐÈN NGỦ', relayPin: 6, touchPin: 7 },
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
  watchAdvertisements?: () => Promise<void>;
}

interface WebBleAdvertisementEvent extends Event {
  device: WebBleDevice;
  name?: string;
  rssi?: number;
}

interface WebBluetoothApi {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
  }): Promise<WebBleDevice>;
  getDevices?: () => Promise<WebBleDevice[]>;
  addEventListener?: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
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

interface DiscoveredBoard {
  id: string;
  name: string;
  rssi?: number;
  device: WebBleDevice;
}

export interface ProvisionCompletePayload {
  nodeId: string;
  board: string;
  ip: string;
  ssid: string;
}

interface Esp32PairingModalProps {
  open: boolean;
  mode?: 'modal' | 'onboarding';
  onClose?: () => void;
  onSignOut?: () => void;
  onProvisionComplete?: (info: ProvisionCompletePayload) => Promise<void> | void;
  uid: string;
  refreshToken: string;
  hasHardwareOnline?: boolean;
}

type FlowStep = 'scan' | 'wifi' | 'connecting';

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

function sanitizeNodeId(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length >= 1 ? cleaned : 'esp32_c3_super_mini';
}

export default function Esp32PairingModal({
  open,
  mode = 'modal',
  onClose,
  onSignOut,
  onProvisionComplete,
  uid,
  refreshToken,
  hasHardwareOnline = false,
}: Esp32PairingModalProps) {
  const isOnboarding = mode === 'onboarding';
  const hasWebBle = getWebBluetooth() !== null;

  const [tab, setTab] = useState<'ble' | 'ap'>(() => (hasWebBle ? 'ble' : 'ap'));
  const [step, setStep] = useState<FlowStep>('scan');

  const [discoveredBoards, setDiscoveredBoards] = useState<DiscoveredBoard[]>([]);
  const [selectedBoardName, setSelectedBoardName] = useState('');
  const [bleBusy, setBleBusy] = useState(false);

  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiScanDone, setWifiScanDone] = useState(false);
  const [scannedNetworks, setScannedNetworks] = useState<ScannedWifiNetwork[]>([]);
  const [selectedSsid, setSelectedSsid] = useState('');
  const [manualSsid, setManualSsid] = useState('');
  const [showManualWifi, setShowManualWifi] = useState(false);
  const [wifiPass, setWifiPass] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [bleStatusText, setBleStatusText] = useState('');
  const [bleError, setBleError] = useState('');
  const [espStatus, setEspStatus] = useState<EspBleStatus | null>(null);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [connectChecks, setConnectChecks] = useState(0);
  const [wifiConnectedSinceMs, setWifiConnectedSinceMs] = useState<number | null>(null);

  const bleDeviceRef = useRef<WebBleDevice | null>(null);
  const rxCharRef = useRef<WebBleCharacteristic | null>(null);
  const txCharRef = useRef<WebBleCharacteristic | null>(null);
  const notifyHandlerRef = useRef<((ev: Event) => void) | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const scanTimeoutRef = useRef<number | null>(null);
  const passInputRef = useRef<HTMLInputElement | null>(null);
  const completedRef = useRef(false);

  const pairBundle = uid && refreshToken ? `MTMN1.${uid}.${refreshToken}` : '';

  const clearScanTimeout = useCallback(() => {
    if (scanTimeoutRef.current !== null) {
      window.clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
  }, []);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const cleanupBle = useCallback(() => {
    clearScanTimeout();
    clearPollTimer();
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
    setSelectedBoardName('');
    setWifiScanning(false);
  }, [clearPollTimer, clearScanTimeout]);

  const sendBleLine = useCallback(async (line: string) => {
    const ch = rxCharRef.current;
    if (!ch) throw new Error('Chưa kết nối tới mạch ESP32 qua Bluetooth.');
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
  }, []);

  const parseEspPayload = useCallback(
    (dv?: DataView | null) => {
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
          setBleStatusText('Chọn mạng WiFi nhà bạn bên dưới để tự động kết nối.');
          return;
        }

        const nextStatus = parsed as EspBleStatus;
        setEspStatus(nextStatus);
        if (nextStatus.wifi) {
          setWifiConnectedSinceMs((prev) => prev ?? Date.now());
        }
      } catch {
        // ignore partial/non-JSON notifications
      }
    },
    [clearScanTimeout],
  );

  // Passive discovery of previously authorized MTMN boards (works without a click in Chrome/Edge)
  useEffect(() => {
    if (!open || tab !== 'ble' || step !== 'scan') return;
    const bt = getWebBluetooth();
    if (!bt?.getDevices) return;

    let cancelled = false;
    const cleanups: Array<() => void> = [];

    const checkKnownDevices = async () => {
      try {
        const devices = await bt.getDevices!();
        if (cancelled) return;
        for (const dev of devices) {
          const rawName = dev.name || '';
          if (!rawName.toUpperCase().includes('MTMN')) continue;
          setDiscoveredBoards((prev) => {
            if (prev.some((b) => b.id === dev.id)) return prev;
            return [...prev, { id: dev.id, name: rawName || 'MTMN-SMART', device: dev }];
          });

          if (dev.watchAdvertisements) {
            const onAdv = (ev: Event) => {
              const adv = ev as WebBleAdvertisementEvent;
              if (cancelled) return;
              const boardName = adv.name || dev.name || 'MTMN-SMART';
              setDiscoveredBoards((prev) => {
                const others = prev.filter((b) => b.id !== dev.id);
                return [
                  ...others,
                  { id: dev.id, name: boardName, rssi: adv.rssi, device: dev },
                ];
              });
            };
            dev.addEventListener('advertisementreceived', onAdv);
            cleanups.push(() => dev.removeEventListener('advertisementreceived', onAdv));
            void dev.watchAdvertisements().catch(() => {});
          }
        }
      } catch {
        // ignore browser restrictions
      }
    };

    void checkKnownDevices();
    const timer = window.setInterval(() => {
      void checkKnownDevices();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      for (const fn of cleanups) fn();
    };
  }, [open, tab, step]);

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      cleanupBle();
      setStep('scan');
      setBleError('');
      setBleStatusText('');
      setEspStatus(null);
      setCopiedBundle(false);
      setScannedNetworks([]);
      setWifiScanDone(false);
      setSelectedSsid('');
      setManualSsid('');
      setWifiPass('');
      setShowManualWifi(false);
      setFinishing(false);
      setConnectChecks(0);
      setWifiConnectedSinceMs(null);
      completedRef.current = false;
    } else {
      setTab(getWebBluetooth() ? 'ble' : 'ap');
      setStep('scan');
      completedRef.current = false;
    }
    return () => {
      cleanupBle();
    };
  }, [open, cleanupBle]);

  const finishProvisioning = useCallback(
    async (statusSnapshot?: EspBleStatus | null, fallbackSsid?: string) => {
      if (completedRef.current || !onProvisionComplete) return;
      completedRef.current = true;
      setFinishing(true);
      clearPollTimer();
      try {
        await onProvisionComplete({
          nodeId: sanitizeNodeId(statusSnapshot?.node),
          board: statusSnapshot?.board || 'ESP32-C3 Super Mini',
          ip: statusSnapshot?.ip || '',
          ssid: statusSnapshot?.ssid || fallbackSsid || selectedSsid || manualSsid.trim(),
        });
      } catch (err) {
        completedRef.current = false;
        setBleError(err instanceof Error ? err.message : 'Không thể khởi tạo 3 thiết bị mặc định.');
      } finally {
        setFinishing(false);
      }
    },
    [clearPollTimer, manualSsid, onProvisionComplete, selectedSsid],
  );

  // Auto-enter app once ESP32 connects to Wi-Fi and Firebase (or Wi-Fi is up + ready)
  useEffect(() => {
    if (!open || step !== 'connecting' || completedRef.current) return;
    if (espStatus?.wifi && espStatus?.fb) {
      void finishProvisioning(espStatus);
      return;
    }
    // If Wi-Fi connected and Firebase auth is taking slightly longer, finish automatically after 6s
    if (espStatus?.wifi && wifiConnectedSinceMs !== null) {
      const elapsed = Date.now() - wifiConnectedSinceMs;
      if (elapsed >= 6000) {
        void finishProvisioning(espStatus);
        return;
      }
      const timer = window.setTimeout(() => {
        if (!completedRef.current) {
          void finishProvisioning(espStatus);
        }
      }, 6000 - elapsed);
      return () => window.clearTimeout(timer);
    }
  }, [open, step, espStatus, wifiConnectedSinceMs, finishProvisioning]);

  // Also detect ESP32 coming online on Firestore (especially useful for AP mode on iPhone)
  useEffect(() => {
    if (!open || !isOnboarding || !hasHardwareOnline || completedRef.current) return;
    if (tab === 'ap' || step === 'connecting') {
      void finishProvisioning(espStatus);
    }
  }, [open, isOnboarding, hasHardwareOnline, tab, step, espStatus, finishProvisioning]);

  const triggerWifiScan = useCallback(async () => {
    setBleError('');
    setScannedNetworks([]);
    setWifiScanDone(false);
    setWifiScanning(true);
    setBleStatusText('Đang tự động quét các mạng WiFi 2.4GHz gần mạch...');

    clearScanTimeout();
    scanTimeoutRef.current = window.setTimeout(() => {
      setWifiScanning(false);
      setWifiScanDone(true);
      setBleStatusText('');
      setBleError(
        'Chưa nhận được danh sách WiFi từ mạch. Kiểm tra firmware hỗ trợ SCANWIFI hoặc bấm nhập tên WiFi thủ công.',
      );
      setShowManualWifi(true);
    }, 13000);

    try {
      await sendBleLine('SCANWIFI');
    } catch (err) {
      clearScanTimeout();
      setWifiScanning(false);
      setBleError(err instanceof Error ? err.message : 'Không thể yêu cầu ESP32 quét WiFi.');
    }
  }, [clearScanTimeout, sendBleLine]);

  const connectToBoard = useCallback(
    async (device: WebBleDevice) => {
      setBleBusy(true);
      setBleError('');
      setEspStatus(null);
      setWifiConnectedSinceMs(null);
      setConnectChecks(0);
      const label = device.name || 'MTMN-SMART';

      try {
        cleanupBle();
        bleDeviceRef.current = device;
        setBleStatusText(`Đang kết nối Bluetooth tới ${label}...`);

        device.addEventListener('gattserverdisconnected', () => {
          clearScanTimeout();
          clearPollTimer();
          setWifiScanning(false);
          rxCharRef.current = null;
          txCharRef.current = null;
          if (!completedRef.current) {
            setSelectedBoardName('');
          }
        });

        const server = await device.gatt?.connect();
        if (!server) {
          throw new Error('Không thể khởi tạo kết nối GATT tới mạch ESP32.');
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

        setSelectedBoardName(label);
        setStep('wifi');
        setBleBusy(false);

        // Immediately and automatically scan nearby Wi-Fi networks via ESP32
        await sleep(180);
        await triggerWifiScan();
      } catch (err) {
        setBleBusy(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('chosen')) {
          setBleStatusText('');
        } else {
          setBleError(msg || 'Không thể kết nối tới mạch ESP32.');
          setBleStatusText('');
        }
      }
    },
    [cleanupBle, clearScanTimeout, clearPollTimer, parseEspPayload, triggerWifiScan],
  );

  const openBlePickerAndConnect = async () => {
    const bt = getWebBluetooth();
    if (!bt) {
      setTab('ap');
      return;
    }
    setBleError('');
    setBleBusy(true);
    setBleStatusText('Chọn mạch MTMN-SMART trong hộp thoại Bluetooth...');
    try {
      const device = await bt.requestDevice({
        filters: [{ namePrefix: 'MTMN' }, { services: [BLE_SERVICE_UUID] }],
        optionalServices: [BLE_SERVICE_UUID],
      });
      const label = device.name || 'MTMN-SMART';
      setDiscoveredBoards((prev) => {
        const others = prev.filter((b) => b.id !== device.id);
        return [...others, { id: device.id, name: label, device }];
      });
      await connectToBoard(device);
    } catch (err) {
      setBleBusy(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('chosen')) {
        setBleStatusText('');
      } else {
        setBleError(msg || 'Không thể quét Bluetooth.');
        setBleStatusText('');
      }
    }
  };

  const sendWifiAndConnect = async (targetSsid: string, targetPass: string) => {
    const cleanSsid = targetSsid.trim();
    if (!cleanSsid) {
      setBleError('Vui lòng chọn hoặc nhập tên mạng WiFi.');
      return;
    }
    if (!pairBundle) {
      setBleError('Không đọc được phiên đăng nhập Google. Vui lòng đăng nhập lại.');
      return;
    }

    setBleBusy(true);
    setBleError('');
    setStep('connecting');
    setSelectedSsid(cleanSsid);
    setConnectChecks(0);
    setWifiConnectedSinceMs(null);
    setBleStatusText(`Đang gửi cấu hình WiFi "${cleanSsid}" sang mạch ESP32-C3...`);

    try {
      await sendBleLine(`PAIR ${pairBundle}`);
      await sleep(140);
      await sendBleLine(`WIFI ${cleanSsid}|${targetPass}`);
      await sleep(350);
      await sendBleLine('STATUS');
      setBleStatusText('Đã gửi xong! Mạch đang tự kết nối vào WiFi & Firebase...');

      clearPollTimer();
      let checks = 0;
      pollTimerRef.current = window.setInterval(() => {
        checks += 1;
        setConnectChecks(checks);
        if (!rxCharRef.current || checks > 18) {
          clearPollTimer();
          return;
        }
        void sendBleLine('STATUS').catch(() => {});
      }, 2000);
    } catch (err) {
      setStep('wifi');
      setBleError(err instanceof Error ? err.message : 'Không gửi được WiFi sang ESP32.');
      setBleStatusText('');
    } finally {
      setBleBusy(false);
    }
  };

  const handleSelectWifi = (net: ScannedWifiNetwork) => {
    setBleError('');
    setShowManualWifi(false);
    setSelectedSsid(net.ssid);
    setWifiPass('');

    // Open Wi-Fi (no password): immediately connect!
    if (!net.enc) {
      void sendWifiAndConnect(net.ssid, '');
      return;
    }
    window.setTimeout(() => passInputRef.current?.focus(), 60);
  };

  const handleSubmitPassword = (e: FormEvent) => {
    e.preventDefault();
    const target = showManualWifi ? manualSsid : selectedSsid;
    void sendWifiAndConnect(target, wifiPass);
  };

  const backToBoardScan = () => {
    cleanupBle();
    setStep('scan');
    setScannedNetworks([]);
    setWifiScanDone(false);
    setSelectedSsid('');
    setWifiPass('');
    setBleError('');
    setBleStatusText('');
    setEspStatus(null);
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

  if (!open) return null;

  const content = (
    <div
      className={`w-full overflow-y-auto rounded-[22px] border border-[#2c3a4e] bg-[#10161e]/95 p-5 shadow-2xl backdrop-blur-md ${
        isOnboarding ? 'max-h-[92dvh] max-w-[460px]' : 'max-h-[90dvh] max-w-[520px]'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {step !== 'scan' && tab === 'ble' ? (
            <button
              type="button"
              onClick={backToBoardScan}
              aria-label="Quay lại quét mạch"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#232f3e] bg-[#151d28] text-[#cbd5e1] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#38bdf8]">
              <Bluetooth className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-white">
              {step === 'scan'
                ? isOnboarding
                  ? 'Kết nối thiết bị đầu tiên'
                  : 'Ghép đôi ESP32-C3'
                : step === 'wifi'
                  ? 'Chọn mạng WiFi'
                  : 'Đang kết nối mạng...'}
            </h2>
            <p className="truncate text-[11px] text-[#8b9bb0]">
              {step === 'scan'
                ? 'Tự động tìm mạch MTMN-SMART qua Bluetooth'
                : step === 'wifi'
                  ? `Đã nối: ${selectedBoardName || 'MTMN-SMART'} · Tự quét WiFi 2.4GHz`
                  : `WiFi: ${selectedSsid || 'Đang cấu hình'}`}
            </p>
          </div>
        </div>

        {isOnboarding ? (
          onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[9px] border border-[#232f3e] bg-[#151d28] px-2.5 text-[11px] font-semibold text-[#9fb0c3] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          )
        ) : (
          onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
            >
              <X className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Mode Switcher (only on step 1 scan) */}
      {step === 'scan' && (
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
            <span>Bluetooth</span>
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
            <span>WiFi AP (iPhone)</span>
          </button>
        </div>
      )}

      {/* TAB: BLE */}
      {tab === 'ble' && (
        <>
          {!hasWebBle ? (
            <div className="space-y-3 rounded-[14px] border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-4 text-[12.5px] leading-relaxed text-[#fde68a]">
              <p>
                Trình duyệt hiện tại (như Safari trên iPhone) chưa hỗ trợ quét Bluetooth trực tiếp trên Web. Bạn hãy chuyển sang tab{' '}
                <strong className="text-white">WiFi AP (iPhone)</strong> để ghép đôi nhanh với mạch{' '}
                <strong className="text-white">MTMN-SMART-SETUP</strong>.
              </p>
              <button
                type="button"
                onClick={() => setTab('ap')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12]"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>Dùng WiFi AP (iPhone)</span>
              </button>
            </div>
          ) : step === 'scan' ? (
            /* STEP 1: Continuous BLE scan radar + discovered board cards */
            <div className="space-y-4">
              <div className="relative flex flex-col items-center justify-center rounded-[16px] border border-[#1e2836] bg-[#090d12] px-4 py-6 text-center">
                <div className="relative mb-3 flex h-20 w-20 items-center justify-center">
                  <span className="absolute inset-0 animate-ping rounded-full border border-[#38bdf8]/40 [animation-duration:2.2s]" />
                  <span className="absolute inset-2 animate-pulse rounded-full border border-[#38bdf8]/50 bg-[#38bdf8]/10" />
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-[#38bdf8]/70 bg-[#0c2236] text-[#38bdf8]">
                    <Radar className="h-6 w-6" />
                  </span>
                </div>
                <p className="text-sm font-bold text-white">Đang quét thiết bị Bluetooth gần bạn...</p>
                <p className="mt-1 max-w-[300px] text-[11.5px] leading-relaxed text-[#8b9bb0]">
                  Cấp nguồn cho mạch <strong className="text-[#cbd5e1]">ESP32-C3 (MTMN-SMART)</strong> ở gần điện thoại để mạch hiện lên bên dưới.
                </p>

                <button
                  type="button"
                  disabled={bleBusy}
                  onClick={openBlePickerAndConnect}
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[11px] bg-[#f59e0b] px-4 text-sm font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
                >
                  {bleBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bluetooth className="h-4 w-4" />
                  )}
                  <span>{bleBusy ? 'Đang kết nối mạch...' : 'Quét & Chọn mạch MTMN-SMART'}</span>
                </button>
              </div>

              {/* Discovered boards list (icon + name) */}
              {discoveredBoards.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11.5px] font-semibold text-[#9fb0c3]">
                    Mạch tìm thấy ({discoveredBoards.length}) — chạm để kết nối:
                  </p>
                  {discoveredBoards.map((board) => (
                    <button
                      key={board.id}
                      type="button"
                      disabled={bleBusy}
                      onClick={() => void connectToBoard(board.device)}
                      className="flex w-full items-center justify-between gap-3 rounded-[13px] border border-[#38bdf8]/45 bg-[#0c1b29] px-3.5 py-3 text-left transition-colors hover:border-[#f59e0b] hover:bg-[#132536] disabled:opacity-60"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-[#38bdf8]/45 bg-[#38bdf8]/15 text-[#38bdf8]">
                          <Cpu className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-white">
                            {board.name}
                          </span>
                          <span className="block text-[11px] text-[#7dd3fc]">
                            {board.rssi !== undefined ? `Tín hiệu ${board.rssi} dBm · ` : ''}Chạm để kết nối &amp; chọn WiFi
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 rounded-[9px] bg-[#f59e0b] px-3 py-1.5 text-[11.5px] font-bold text-[#090d12]">
                        Kết nối
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Preview of 3 default ESP32-C3 channels */}
              <div className="rounded-[12px] border border-[#1e2836] bg-[#0b1017] p-3">
                <p className="mb-2 text-[11px] font-semibold text-[#8b9bb0]">
                  Sau khi nối mạng, app tự tạo sẵn 3 thiết bị ESP32-C3:
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEFAULT_CHANNELS.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-[9px] border border-[#1e2836] bg-[#090d12] px-2 py-2 text-center"
                    >
                      <span className="block text-[11.5px] font-bold text-white">{ch.label}</span>
                      <span className="block font-mono text-[10px] text-[#fcd34d]">R: GPIO {ch.relayPin}</span>
                      <span className="block font-mono text-[10px] text-[#7dd3fc]">Cảm: GPIO {ch.touchPin}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : step === 'wifi' ? (
            /* STEP 2: Auto-scanned WiFi list immediately after connecting board */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-[11px] border border-[#1d6e52]/70 bg-[#0b1815] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Cpu className="h-4 w-4 shrink-0 text-[#34d399]" />
                  <span className="truncate text-xs font-bold text-white">
                    {selectedBoardName || 'MTMN-SMART'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={wifiScanning}
                  onClick={() => void triggerWifiScan()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[#38bdf8]/40 bg-[#0c2236] px-2.5 py-1 text-[11px] font-semibold text-[#7dd3fc] hover:bg-[#123250] disabled:opacity-60"
                >
                  {wifiScanning ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  <span>{wifiScanning ? 'Đang quét...' : 'Quét lại'}</span>
                </button>
              </div>

              <div className="rounded-[12px] border border-[#1e2836] bg-[#090d12] p-2">
                {wifiScanning && scannedNetworks.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-7 text-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[#38bdf8]" />
                    <p className="text-xs font-semibold text-white">Đang quét WiFi 2.4GHz gần mạch...</p>
                    <p className="text-[11px] text-[#8b9bb0]">Danh sách sẽ tự hiện ngay bên dưới</p>
                  </div>
                ) : scannedNetworks.length === 0 ? (
                  <div className="py-5 text-center text-xs text-[#8b9bb0]">
                    <p>Chưa tìm thấy mạng WiFi 2.4GHz.</p>
                    <button
                      type="button"
                      onClick={() => void triggerWifiScan()}
                      className="mt-2 inline-flex items-center gap-1 rounded-[8px] border border-[#38bdf8]/45 bg-[#0c2236] px-3 py-1.5 text-[11.5px] font-semibold text-[#7dd3fc]"
                    >
                      <RefreshCw className="h-3 w-3" /> Quét lại
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[270px] space-y-1.5 overflow-y-auto pr-0.5">
                    {scannedNetworks.map((net) => {
                      const isSelected = selectedSsid === net.ssid && !showManualWifi;
                      return (
                        <div
                          key={net.ssid}
                          className={`rounded-[10px] border transition-colors ${
                            isSelected
                              ? 'border-[#f59e0b] bg-[#f59e0b]/10'
                              : 'border-[#1e2836] bg-[#111720] hover:border-[#2c3a4e]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectWifi(net)}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <Wifi className={`h-4 w-4 shrink-0 ${getSignalColor(net.rssi)}`} />
                              <span className="truncate text-[13px] font-semibold text-white">
                                {net.ssid}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-[#8b9bb0]">
                              <span className="tabular-nums">{net.rssi} dBm</span>
                              {net.enc ? (
                                <Lock className="h-3 w-3 text-[#64748b]" />
                              ) : (
                                <span className="rounded bg-[#0e2d24] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#34d399]">
                                  Mở
                                </span>
                              )}
                              {isSelected && <Check className="h-3.5 w-3.5 text-[#f59e0b]" />}
                            </span>
                          </button>

                          {isSelected && net.enc && (
                            <form onSubmit={handleSubmitPassword} className="space-y-2 border-t border-[#f59e0b]/25 px-3 pt-2.5 pb-3">
                              <div className="relative">
                                <input
                                  ref={passInputRef}
                                  type={showPass ? 'text' : 'password'}
                                  value={wifiPass}
                                  onChange={(e) => setWifiPass(e.target.value)}
                                  placeholder={`Nhập mật khẩu WiFi "${net.ssid}"`}
                                  className="min-h-[40px] w-full rounded-[9px] border border-[#2c3a4e] bg-[#090d12] pr-10 pl-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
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
                              <button
                                type="submit"
                                disabled={bleBusy}
                                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[9px] bg-[#f59e0b] text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                              >
                                <Wifi className="h-3.5 w-3.5" />
                                <span>Kết nối mạng &amp; Vào ứng dụng</span>
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Manual hidden SSID fallback */}
              <div className="pt-0.5">
                {!showManualWifi ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowManualWifi(true);
                      setSelectedSsid('');
                    }}
                    className="text-[11.5px] font-semibold text-[#8b9bb0] underline-offset-2 hover:text-white hover:underline"
                  >
                    Không thấy WiFi nhà bạn? Tự nhập tên WiFi ẩn
                  </button>
                ) : (
                  <form
                    onSubmit={handleSubmitPassword}
                    className="space-y-2 rounded-[11px] border border-[#2c3a4e] bg-[#0b1017] p-3"
                  >
                    <input
                      value={manualSsid}
                      onChange={(e) => setManualSsid(e.target.value)}
                      placeholder="Tên WiFi 2.4GHz"
                      className="min-h-[38px] w-full rounded-[9px] border border-[#1e2836] bg-[#090d12] px-3 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                    />
                    <div className="relative">
                      <input
                        type={showPass ? 'text' : 'password'}
                        value={wifiPass}
                        onChange={(e) => setWifiPass(e.target.value)}
                        placeholder="Mật khẩu WiFi (để trống nếu không có)"
                        className="min-h-[38px] w-full rounded-[9px] border border-[#1e2836] bg-[#090d12] pr-9 pl-3 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Hiện hoặc ẩn mật khẩu"
                        className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-[#8b9bb0]"
                      >
                        {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={bleBusy || !manualSsid.trim()}
                      className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-[9px] bg-[#f59e0b] text-xs font-bold text-[#090d12] disabled:opacity-50"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      <span>Kết nối WiFi này</span>
                    </button>
                  </form>
                )}
              </div>

              {wifiScanDone && !isOnboarding && (
                <div className="space-y-1.5 rounded-[11px] border border-[#1e2836] bg-[#0b1017] p-2.5">
                  <p className="text-[10.5px] font-semibold text-[#8b9bb0]">Thử nhanh 3 relay qua Bluetooth:</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DEFAULT_CHANNELS.map((ch) => {
                      const isOn = espStatus?.devices?.[ch.id] === 'on';
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => void toggleBleRelay(ch.id)}
                          className={`flex items-center justify-center gap-1 rounded-[8px] border px-2 py-1.5 text-[11px] font-semibold ${
                            isOn
                              ? 'border-[#f59e0b] bg-[#f59e0b]/18 text-[#fde68a]'
                              : 'border-[#1e2836] bg-[#090d12] text-[#cbd5e1]'
                          }`}
                        >
                          <Power className={`h-3 w-3 ${isOn ? 'text-[#f59e0b]' : 'text-[#64748b]'}`} />
                          <span>{ch.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* STEP 3: Auto connecting WiFi & Firebase, then auto-entering app */
            <div className="space-y-3.5">
              <div className="rounded-[14px] border border-[#1e2836] bg-[#090d12] p-4">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#38bdf8]/40 bg-[#0c2236] text-[#38bdf8]">
                    {espStatus?.wifi && espStatus?.fb ? (
                      <Check className="h-5 w-5 text-[#34d399]" />
                    ) : (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">
                      {espStatus?.wifi && espStatus?.fb
                        ? 'Kết nối thành công!'
                        : espStatus?.wifi
                          ? 'Đã nối WiFi — đang đồng bộ Firebase...'
                          : `Đang kết nối "${selectedSsid}"...`}
                    </p>
                    <p className="text-[11.5px] text-[#8b9bb0]">
                      {espStatus?.ip
                        ? `IP ESP32-C3: ${espStatus.ip}`
                        : 'Vui lòng giữ điện thoại gần mạch khoảng 5–15 giây'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2.5 text-[#34d399]">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Đã gửi tài khoản &amp; WiFi sang {selectedBoardName || 'ESP32-C3'}</span>
                  </div>
                  <div className={`flex items-center gap-2.5 ${espStatus?.wifi ? 'text-[#34d399]' : 'text-[#cbd5e1]'}`}>
                    {espStatus?.wifi ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#f59e0b]" />
                    )}
                    <span>
                      {espStatus?.wifi
                        ? `Đã kết nối WiFi${espStatus.ip ? ` (${espStatus.ip})` : ''}`
                        : 'Mạch ESP32-C3 đang kết nối WiFi nhà...'}
                    </span>
                  </div>
                  <div className={`flex items-center gap-2.5 ${espStatus?.fb || finishing ? 'text-[#34d399]' : 'text-[#8b9bb0]'}`}>
                    {espStatus?.fb ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : espStatus?.wifi ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#38bdf8]" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-[#334155]" />
                    )}
                    <span>Đồng bộ Firebase &amp; tạo 3 thiết bị mặc định (3 Relay + 3 cảm ứng)</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearPollTimer();
                    setStep('wifi');
                  }}
                  className="min-h-[38px] rounded-[10px] border border-[#2c3a4e] bg-[#151d28] px-3 text-xs font-semibold text-[#cbd5e1] hover:text-white"
                >
                  Đổi WiFi khác
                </button>
                {(espStatus?.wifi || connectChecks >= 8) && (
                  <button
                    type="button"
                    disabled={finishing}
                    onClick={() => void finishProvisioning(espStatus)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                  >
                    {finishing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Vào ứng dụng ngay</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {bleError && (
            <p className="mt-3 rounded-[9px] border border-[#f87171]/35 bg-[#2a1216]/70 px-3 py-2 text-xs text-[#fecaca]">
              {bleError}
            </p>
          )}
          {bleStatusText && step === 'scan' && (
            <p className="mt-3 rounded-[9px] border border-[#38bdf8]/35 bg-[#0c1b29]/70 px-3 py-2 text-xs text-[#bae6fd]">
              {bleStatusText}
            </p>
          )}
        </>
      )}

      {/* TAB: WiFi AP Fallback (iPhone / Safari) */}
      {tab === 'ap' && (
        <div className="space-y-3">
          <div className="rounded-[12px] border border-[#1e2836] bg-[#090d12] p-3.5 text-[12.5px] leading-relaxed text-[#cbd5e1]">
            <p className="mb-2 font-bold text-white">Ghép đôi qua WiFi ESP32 (iPhone / Safari):</p>
            <ol className="list-decimal space-y-1.5 pl-4 text-[#9fb0c3]">
              <li>
                Bấm nút bên dưới để chép <strong className="text-white">Mã ghép đôi nhanh</strong>.
              </li>
              <li>
                Vào Cài đặt WiFi trên điện thoại → chọn{' '}
                <strong className="text-[#fcd34d]">MTMN-SMART-SETUP</strong> (hoặc giữ nút BOOT 3 giây).
              </li>
              <li>
                Trang <span className="font-mono text-white">192.168.4.1</span> tự mở → chọn WiFi nhà, nhập mật khẩu và{' '}
                <strong className="text-white">dán Mã ghép đôi</strong> → bấm <strong className="text-white">Lưu &amp; Kết nối ngay</strong>.
              </li>
            </ol>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] text-[#8b9bb0]">Mã ghép đôi nhanh</p>
              <p className="truncate font-mono text-xs text-[#eef2f6]">
                {pairBundle ? `MTMN1.${uid.slice(0, 6)}•••••` : 'Chưa có thông tin đăng nhập'}
              </p>
            </div>
            <button
              type="button"
              disabled={!pairBundle}
              onClick={() => void copyPairBundle()}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[9px] bg-[#f59e0b] px-3 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-50"
            >
              {copiedBundle ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Đã chép
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Chép
                </>
              )}
            </button>
          </div>

          {isOnboarding && onProvisionComplete && (
            <button
              type="button"
              disabled={finishing}
              onClick={() => void finishProvisioning(null)}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[11px] border border-[#34d399]/50 bg-[#0e2d24] px-4 text-xs font-bold text-[#a7f3d0] hover:bg-[#133b2f] disabled:opacity-60"
            >
              {finishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>Tôi đã kết nối mạch — Tạo 3 thiết bị mặc định &amp; Vào app</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (isOnboarding) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070a0f] p-4">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(640px_380px_at_50%_0%,rgba(56,189,248,0.12),transparent_70%)]" />
        <div className="relative z-10 flex w-full justify-center">{content}</div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      {content}
    </div>
  );
}
