import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bath,
  BedDouble,
  Check,
  ChefHat,
  Clock,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  Home,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Sofa,
  Sun,
  Trash2,
  TreePine,
  Video,
  X,
} from 'lucide-react';
import {
  ALL_ROOMS_IMAGE,
  DEVICE_KINDS,
  DeviceProductIcon,
  ROOM_PRESETS,
  getKindMeta,
  type DeviceKind,
} from './components/DeviceIcon';

interface Device {
  id: string;
  name: string;
  room: string;
  kind: DeviceKind;
  state: 'on' | 'off';
  source: 'local' | 'tuya';
  online: boolean;
}

interface CameraItem {
  id: string;
  name: string;
  room: string;
  brand: string;
  online: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STORAGE_KEYS = {
  devices: 'qg_clean_devices_v1',
  cameras: 'qg_clean_cameras_v1',
  tuya: 'qg_clean_tuya_v1',
  aiConfig: 'qg_clean_ai_config_v1',
} as const;

interface AiConfig {
  vpsUrl: string;
  aiServerUrl: string;
  apiKey: string;
}

const CAMERA_BRANDS = ['Yoosee', 'Tapo', 'Imou', 'Ezviz', 'Hikvision', 'Dahua', 'Khác'] as const;

const INITIAL_DEVICES: Device[] = [
  {
    id: 'quat_phong_ngu',
    name: 'QUẠT',
    room: 'Phòng ngủ',
    kind: 'fan',
    state: 'on',
    source: 'tuya',
    online: true,
  },
  {
    id: 'den_phong_ngu',
    name: 'ĐÈN',
    room: 'Phòng ngủ',
    kind: 'light',
    state: 'on',
    source: 'tuya',
    online: true,
  },
];

const INITIAL_CAMERAS: CameraItem[] = [
  {
    id: 'cam_cong',
    name: 'Camera Yoosee cổng',
    room: 'Sân vườn',
    brand: 'Yoosee',
    online: true,
  },
];

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function slugifyCameraId(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return cleaned.length >= 2 ? cleaned : `cam_${Date.now().toString(36).slice(-5)}`;
}

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function SmartHomeMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5" />
      <path d="M12 11.5v4" />
      <path d="M9.6 13.1a3.5 3.5 0 1 0 4.8 0" />
    </svg>
  );
}

function RoomIconGlyph({ roomId, className = 'h-5 w-5' }: { roomId: string; className?: string }) {
  if (roomId === 'Tất cả') return <Home className={className} />;
  if (roomId === 'Phòng khách') return <Sofa className={className} />;
  if (roomId === 'Nhà bếp') return <ChefHat className={className} />;
  if (roomId === 'Phòng tắm') return <Bath className={className} />;
  if (roomId === 'Phòng ngủ') return <BedDouble className={className} />;
  if (roomId === 'Sân vườn') return <TreePine className={className} />;
  return <Sun className={className} />;
}

export default function App() {
  const [devices, setDevices] = useState<Device[]>(() =>
    loadStored<Device[]>(STORAGE_KEYS.devices, INITIAL_DEVICES)
  );
  const [cameras, setCameras] = useState<CameraItem[]>(() =>
    loadStored<CameraItem[]>(STORAGE_KEYS.cameras, INITIAL_CAMERAS)
  );
  const [tuyaConnected, setTuyaConnected] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.tuya, true)
  );
  const [selectedRoom, setSelectedRoom] = useState<string>('Tất cả');
  const [lastUpdated, setLastUpdated] = useState<string>(() => formatClock(new Date()));
  const [refreshing, setRefreshing] = useState(false);

  // Auth view (only shown if user clicks Đăng xuất)
  const [loggedOut, setLoggedOut] = useState(false);
  const [loginPassword, setLoginPassword] = useState('');

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);

  // Add device modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addName, setAddName] = useState('');
  const [addRoom, setAddRoom] = useState('Phòng ngủ');
  const [addKind, setAddKind] = useState<DeviceKind>('light');
  const [addError, setAddError] = useState('');

  // Edit device modal
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editName, setEditName] = useState('');
  const [editRoom, setEditRoom] = useState('Phòng ngủ');
  const [editKind, setEditKind] = useState<DeviceKind>('light');
  const [editError, setEditError] = useState('');

  // Tuya modal
  const [showTuyaModal, setShowTuyaModal] = useState(false);
  const [tuyaUserCode, setTuyaUserCode] = useState('');

  // Camera modal
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [activeCameraId, setActiveCameraId] = useState<string>(INITIAL_CAMERAS[0].id);
  const [cameraClock, setCameraClock] = useState('');
  const [showCameraForm, setShowCameraForm] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraItem | null>(null);
  const [camName, setCamName] = useState('');
  const [camRoom, setCamRoom] = useState('Phòng khách');
  const [camBrand, setCamBrand] = useState<string>('Yoosee');
  const [camIdInput, setCamIdInput] = useState('');
  const [camError, setCamError] = useState('');

  // AI & VPS settings modal
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() =>
    loadStored<AiConfig>(STORAGE_KEYS.aiConfig, {
      vpsUrl: 'http://IP_VPS/home',
      aiServerUrl: 'http://IP_VPS/xiaozhi',
      apiKey: '',
    })
  );
  const [aiVpsDraft, setAiVpsDraft] = useState(aiConfig.vpsUrl);
  const [aiServerDraft, setAiServerDraft] = useState(aiConfig.aiServerUrl);
  const [aiKeyDraft, setAiKeyDraft] = useState(aiConfig.apiKey);
  const [showAiKey, setShowAiKey] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState('');
  const [aiSavedNotice, setAiSavedNotice] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.aiConfig, JSON.stringify(aiConfig));
    } catch {
      // ignore storage quota errors
    }
  }, [aiConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.devices, JSON.stringify(devices));
    } catch {
      // ignore storage quota errors
    }
  }, [devices]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cameras, JSON.stringify(cameras));
    } catch {
      // ignore storage quota errors
    }
  }, [cameras]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.tuya, JSON.stringify(tuyaConnected));
    } catch {
      // ignore storage quota errors
    }
  }, [tuyaConnected]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    if (!showCameraModal) return;
    const tick = () => setCameraClock(formatClock(new Date()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [showCameraModal]);

  const rooms = useMemo(() => {
    const base: Array<{ id: string; short: string; accent: string; image: string }> = [
      { id: 'Tất cả', short: 'Tất cả', accent: '#f59e0b', image: ALL_ROOMS_IMAGE },
      ...ROOM_PRESETS.map((r) => ({ id: r.id, short: r.short, accent: r.accent, image: r.image })),
    ];
    const known = new Set(base.map((r) => r.id));
    [...devices, ...cameras].forEach((item) => {
      if (item.room && !known.has(item.room)) {
        known.add(item.room);
        base.push({ id: item.room, short: item.room, accent: '#38bdf8', image: ALL_ROOMS_IMAGE });
      }
    });
    return base;
  }, [devices, cameras]);

  const uniqueRoomImages = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.image))),
    [rooms]
  );

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoom) ?? rooms[0],
    [rooms, selectedRoom]
  );

  const visibleDevices = useMemo(
    () => (selectedRoom === 'Tất cả' ? devices : devices.filter((d) => d.room === selectedRoom)),
    [devices, selectedRoom]
  );

  const onCount = useMemo(
    () => visibleDevices.filter((d) => d.state === 'on').length,
    [visibleDevices]
  );

  const roomCameras = useMemo(
    () => (selectedRoom === 'Tất cả' ? cameras : cameras.filter((c) => c.room === selectedRoom)),
    [cameras, selectedRoom]
  );

  const activeCamera = useMemo(
    () => cameras.find((c) => c.id === activeCameraId) ?? cameras[0] ?? null,
    [cameras, activeCameraId]
  );

  const handleRefresh = () => {
    setRefreshing(true);
    window.setTimeout(() => {
      setLastUpdated(formatClock(new Date()));
      setRefreshing(false);
    }, 320);
  };

  const handleInstallClick = async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        await installPrompt.userChoice;
        setInstallPrompt(null);
        return;
      } catch {
        // fall through to info modal
      }
    }
    setShowInstallModal(true);
  };

  const toggleDevice = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, state: d.state === 'on' ? 'off' : 'on' } : d))
    );
    setLastUpdated(formatClock(new Date()));
  };

  const openAddModal = () => {
    setAddName('');
    setAddRoom(selectedRoom === 'Tất cả' ? 'Phòng ngủ' : selectedRoom);
    setAddKind('light');
    setAddError('');
    setShowAddModal(true);
  };

  const submitAddDevice = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = addName.trim();
    if (!cleanName) {
      setAddError('Vui lòng nhập tên thiết bị.');
      return;
    }
    const nextDevice: Device = {
      id: `dev_${Date.now().toString(36)}`,
      name: cleanName,
      room: addRoom.trim() || 'Phòng khách',
      kind: addKind,
      state: 'off',
      source: tuyaConnected ? 'tuya' : 'local',
      online: true,
    };
    setDevices((prev) => [...prev, nextDevice]);
    setLastUpdated(formatClock(new Date()));
    setShowAddModal(false);
  };

  const openEditModal = (device: Device) => {
    setEditingDevice(device);
    setEditName(device.name);
    setEditRoom(device.room);
    setEditKind(device.kind);
    setEditError('');
  };

  const submitEditDevice = (e: FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    const cleanName = editName.trim();
    if (!cleanName) {
      setEditError('Vui lòng nhập tên thiết bị.');
      return;
    }
    setDevices((prev) =>
      prev.map((d) =>
        d.id === editingDevice.id
          ? { ...d, name: cleanName, room: editRoom.trim() || d.room, kind: editKind }
          : d
      )
    );
    setLastUpdated(formatClock(new Date()));
    setEditingDevice(null);
  };

  const deleteEditingDevice = () => {
    if (!editingDevice) return;
    setDevices((prev) => prev.filter((d) => d.id !== editingDevice.id));
    setLastUpdated(formatClock(new Date()));
    setEditingDevice(null);
  };

  const handleLogin = (e: FormEvent) => {
    e.preventDefault();
    setLoginPassword('');
    setLoggedOut(false);
  };

  if (loggedOut) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070a0f] px-4 text-[#eef2f6]">
        <img
          src={ALL_ROOMS_IMAGE}
          alt=""
          className="pointer-events-none fixed inset-0 h-full w-full scale-105 object-cover opacity-20 blur-2xl"
        />
        <div className="pointer-events-none fixed inset-0 bg-[#070a0f]/80" />
        <form
          onSubmit={handleLogin}
          className="relative z-10 w-full max-w-[360px] rounded-[20px] border border-[#1e2836] bg-[#10161e]/95 p-6 shadow-2xl backdrop-blur-md"
        >
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#f59e0b]">
              <SmartHomeMark />
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Quản Gia Nhà</h1>
              <p className="text-xs text-[#8b9bb0]">Đăng nhập để điều khiển thiết bị</p>
            </div>
          </div>
          <label htmlFor="qg-login-pw" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
            Mật khẩu
          </label>
          <div className="relative mb-4">
            <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5d6c80]" />
            <input
              id="qg-login-pw"
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] pr-3 pl-9 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-[11px] bg-[#f59e0b] text-sm font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24]"
          >
            Đăng nhập
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#070a0f] text-[#eef2f6]">
      {/* Subtle full-viewport twilight room ambience matching screenshot */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        {uniqueRoomImages.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            className={`absolute inset-0 h-full w-full scale-110 object-cover transition-opacity duration-700 ${
              activeRoom.image === src ? 'opacity-28' : 'opacity-0'
            }`}
          />
        ))}
        <div className="absolute inset-0 bg-[radial-gradient(900px_480px_at_50%_-80px,rgba(15,23,34,0.68),transparent_72%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,10,15,0.92)_0%,rgba(7,10,15,0.95)_84%,rgba(7,10,15,0.55)_100%)]" />
      </div>

      {/* Main centered shell */}
      <div className="relative z-10 mx-auto max-w-[820px] px-3.5 pt-3 pb-10 sm:px-5 sm:pt-3.5 sm:pb-12">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#f59e0b]">
              <SmartHomeMark />
            </span>
            <span className="min-w-0 text-[13px] leading-snug font-bold tracking-tight text-white sm:text-[15.5px]">HỆ THỐNG NHÀ THÔNG MINH MÁY TÍNH MŨI NÉ</span>
          </div>

          <div className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[13px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#334459] hover:bg-[#161f2b] sm:h-[38px] sm:w-auto sm:px-3"
              aria-label="Cài ứng dụng"
              title="Cài ứng dụng"
            >
              <Download className="h-4 w-4 text-[#9fb0c3]" />
              <span className="hidden sm:inline">Cài ứng dụng</span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[13px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#334459] hover:bg-[#161f2b] sm:h-[38px] sm:w-auto sm:px-3"
              aria-label="Thêm thiết bị"
              title="Thêm thiết bị"
            >
              <Plus className="h-4 w-4 text-[#9fb0c3]" />
              <span className="hidden sm:inline">Thêm</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowCameraForm(false);
                if (roomCameras.length > 0 && !roomCameras.some((c) => c.id === activeCameraId)) {
                  setActiveCameraId(roomCameras[0].id);
                }
                setShowCameraModal(true);
              }}
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[13px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#334459] hover:bg-[#161f2b] sm:h-[38px] sm:w-auto sm:px-3"
              aria-label="Camera"
              title="Camera"
            >
              <Video className="h-4 w-4 text-[#9fb0c3]" />
              <span className="hidden sm:inline">Camera</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTuyaModal(true)}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] border px-2.5 text-[12px] font-semibold transition-colors sm:h-[38px] sm:px-3 sm:text-[13px] ${
                tuyaConnected
                  ? 'border-[#1d6e52] bg-[#0e2d24]/95 text-[#34d399] hover:bg-[#12382d]'
                  : 'border-[#232f3e] bg-[#10161e]/90 text-[#e2e8f0] hover:border-[#334459]'
              }`}
            >
              <Cloud className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span className="sm:hidden">{tuyaConnected ? 'Tuya · OK' : 'Tuya'}</span>
              <span className="hidden sm:inline">{tuyaConnected ? 'Tuya · Đã nối' : 'Tuya'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAiVpsDraft(aiConfig.vpsUrl);
                setAiServerDraft(aiConfig.aiServerUrl);
                setAiKeyDraft(aiConfig.apiKey);
                setAiSavedNotice(false);
                setCopiedEndpoint('');
                setShowAiModal(true);
              }}
              aria-label="Cấu hình AI & API"
              title="Cấu hình AI & API"
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[#9fb0c3] transition-colors hover:border-[#334459] hover:text-white sm:h-[38px] sm:w-[38px]"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Làm mới"
              title="Làm mới"
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[#9fb0c3] transition-colors hover:border-[#334459] hover:text-white sm:h-[38px] sm:w-[38px]"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setLoggedOut(true)}
              className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[13px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#334459] hover:bg-[#161f2b] sm:h-[38px] sm:w-auto sm:px-3"
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              <LogOut className="h-4 w-4 text-[#9fb0c3]" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </header>

        {/* Circular room switcher row */}
        <nav aria-label="Chọn khu vực" className="no-scrollbar mt-3.5 flex items-start justify-between gap-1.5 overflow-x-auto pb-1 sm:mt-5 sm:justify-start sm:gap-3 sm:pb-2">
          {rooms.map((room) => {
            const active = room.id === selectedRoom;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setSelectedRoom(room.id)}
                aria-pressed={active}
                aria-label={room.id}
                className="flex min-w-[46px] shrink-0 flex-col items-center gap-1 sm:min-w-[56px] sm:gap-1.5"
              >
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all sm:h-12 sm:w-12 ${
                    active
                      ? 'border-white bg-white text-[#0b111a] shadow-[0_0_24px_rgba(255,255,255,0.16)]'
                      : 'border-[#222f40] bg-[#151e2a] text-[#a5b4c7] hover:border-[#34475f] hover:text-white'
                  }`}
                >
                  <RoomIconGlyph roomId={room.id} className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" />
                </span>
                <span
                  className={`max-w-[54px] truncate text-[11px] font-semibold sm:max-w-[66px] sm:text-[12px] ${
                    active ? 'text-white' : 'text-[#8b9bb0]'
                  }`}
                >
                  {room.short}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Room hero photo banner */}
        <section
          aria-live="polite"
          className="relative mt-2.5 flex min-h-[132px] flex-wrap items-end justify-between gap-3 overflow-hidden rounded-[18px] border border-white/14 bg-[#10161e] p-4 shadow-[0_24px_48px_-28px_rgba(0,0,0,0.85)] sm:min-h-[176px] sm:gap-4 sm:rounded-[20px] sm:p-5"
        >
          {uniqueRoomImages.map((src) => (
            <img
              key={src}
              src={src}
              alt=""
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                activeRoom.image === src ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ))}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,10,15,0.08)_0%,rgba(7,10,15,0.34)_48%,rgba(7,10,15,0.88)_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(7,10,15,0.62)_0%,rgba(7,10,15,0.12)_65%)]"
          />

          <div className="relative z-10 flex min-w-0 items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-white/18 bg-[#090d12]/60 backdrop-blur-md sm:h-12 sm:w-12 sm:rounded-[14px]"
              style={{ color: activeRoom.accent }}
            >
              <RoomIconGlyph roomId={activeRoom.id} className="h-[19px] w-[19px] sm:h-[22px] sm:w-[22px]" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[20px] leading-tight font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] sm:text-[24px]">
                {activeRoom.id === 'Tất cả' ? 'Tất cả khu vực' : activeRoom.id}
              </h1>
              <p className="mt-0.5 text-[12.5px] text-white/80 tabular-nums drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)] sm:text-[13.5px]">
                {onCount} đang bật · {visibleDevices.length} thiết bị
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2">
            {selectedRoom !== 'Tất cả' && roomCameras.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveCameraId(roomCameras[0].id);
                  setShowCameraForm(false);
                  setShowCameraModal(true);
                }}
                className="inline-flex h-[36px] items-center gap-1.5 rounded-[10px] border border-white/22 bg-[#090d12]/65 px-3 text-[12.5px] font-semibold text-white backdrop-blur-md transition-colors hover:border-white/38 hover:bg-[#0f1722]/85 sm:h-[40px] sm:rounded-[11px] sm:px-3.5 sm:text-[13px]"
              >
                <Video className="h-3.5 w-3.5" />
                {roomCameras.length > 1 ? `Xem ${roomCameras.length} camera` : 'Xem camera'}
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-[36px] items-center gap-1.5 rounded-[10px] border border-white/22 bg-[#090d12]/65 px-3 text-[12.5px] font-semibold text-white backdrop-blur-md transition-colors hover:border-white/38 hover:bg-[#0f1722]/85 sm:h-[40px] sm:rounded-[11px] sm:px-3.5 sm:text-[13px]"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm thiết bị
            </button>
          </div>
        </section>

        {/* Realtime status line */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#1c2532] pb-2.5 text-[12.5px] text-[#8b9bb0] tabular-nums sm:mt-3.5 sm:pb-3.5 sm:text-[13px]">
          <span className="inline-flex items-center gap-1.5 text-[#34d399]">
            <Radio className="h-3.5 w-3.5" />
            Trực tiếp
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#5d6c80]" />
            Cập nhật {lastUpdated}
          </span>
        </div>

        {/* Devices section */}
        <section className="mt-3.5 sm:mt-5" aria-labelledby="devicesHeading">
          <div className="mb-2.5 flex items-center justify-between sm:mb-3.5">
            <h2 id="devicesHeading" className="text-[15px] font-bold tracking-tight text-white sm:text-[16px]">
              Thiết bị
            </h2>
            <span className="text-[12.5px] text-[#8b9bb0] tabular-nums sm:text-[13px]">
              {visibleDevices.length} thiết bị
            </span>
          </div>

          {visibleDevices.length === 0 ? (
            <div className="rounded-[18px] border border-[#1e2836] bg-[#10161e]/85 px-4 py-10 text-center text-[13.5px] text-[#8b9bb0]">
              Chưa có thiết bị nào trong <strong className="text-white">{selectedRoom}</strong>. Bấm{' '}
              <strong className="text-white">+ Thêm thiết bị</strong> để tạo mới.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4">
              {visibleDevices.map((device) => {
                const isOn = device.state === 'on';
                const meta = getKindMeta(device.kind);
                const isWarm =
                  device.kind === 'light' ||
                  device.kind === 'lamp_garden' ||
                  device.kind === 'rice_cooker';
                const barColor = isWarm ? '#ffffff' : '#fde047';
                return (
                  <article
                    key={device.id}
                    className="relative flex min-h-[188px] flex-col justify-between overflow-hidden rounded-[18px] border p-3.5 pb-5 backdrop-blur-md transition-all duration-300 sm:min-h-[204px] sm:p-4 sm:pb-5"
                    style={{
                      background: isOn
                        ? `linear-gradient(180deg, ${meta.accent}1a 0%, ${meta.accent}52 52%, ${meta.accent}cc 100%)`
                        : 'linear-gradient(180deg, rgba(255,255,255,0.015) 0%, rgba(255,255,255,0.055) 100%)',
                      borderColor: isOn ? `${meta.accent}99` : 'rgba(255,255,255,0.10)',
                      borderBottomColor: isOn ? `${meta.accent}ee` : 'rgba(255,255,255,0.22)',
                      boxShadow: isOn
                        ? `0 12px 30px -10px ${meta.accent}8c, inset 0 -1px 0 rgba(255,255,255,0.45)`
                        : 'none',
                    }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleDevice(device.id)}
                          aria-label={`${isOn ? 'Tắt' : 'Bật'} ${device.name}`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border transition-colors"
                          style={{
                            background: isOn ? 'rgba(7,10,15,0.34)' : 'rgba(255,255,255,0.04)',
                            borderColor: isOn ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.10)',
                          }}
                        >
                          <DeviceProductIcon kind={device.kind} isOn={isOn} size={30} />
                        </button>

                        {/* Toggle switch with dark circular thumb + I/O bar */}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOn}
                          aria-label={`Công tắc ${device.name}`}
                          onClick={() => toggleDevice(device.id)}
                          className="relative mt-0.5 inline-flex h-[28px] w-[52px] shrink-0 items-center rounded-full border transition-colors"
                          style={{
                            background: isOn ? 'rgba(9,13,18,0.42)' : 'rgba(255,255,255,0.06)',
                            borderColor: isOn ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.16)',
                          }}
                        >
                          <span
                            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#090d12] shadow transition-transform duration-150 ${
                              isOn ? 'translate-x-[27px]' : 'translate-x-[2px]'
                            }`}
                          >
                            {isOn ? (
                              <span
                                className="h-[9px] w-[2px] rounded-full"
                                style={{ backgroundColor: meta.accent }}
                              />
                            ) : (
                              <span className="h-[8px] w-[8px] rounded-full border-[1.5px] border-[#64748b]" />
                            )}
                          </span>
                        </button>
                      </div>

                      <h3
                        className={`mt-3.5 truncate text-[15px] font-bold tracking-wide text-white ${
                          isOn ? 'drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]' : ''
                        }`}
                      >
                        {device.name}
                      </h3>
                    </div>

                    <div className="mt-6">
                      <p
                        className={`truncate pb-3 text-[12.5px] ${
                          isOn
                            ? 'text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                            : 'text-[#8b9bb0]'
                        }`}
                      >
                        {device.room} · {device.source === 'tuya' ? 'Tuya' : 'Nội bộ'}
                      </p>
                      <div
                        className={`flex items-center justify-between border-t pt-3 ${
                          isOn ? 'border-white/25' : 'border-white/[0.08]'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${
                            isOn
                              ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                              : 'text-[#64748b]'
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: isOn ? barColor : '#475569',
                              boxShadow: isOn ? `0 0 8px ${barColor}` : 'none',
                            }}
                          />
                          {isOn ? 'Đang bật' : 'Đang tắt'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditModal(device)}
                          aria-label={`Chỉnh sửa ${device.name}`}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                            isOn
                              ? 'text-white/90 hover:bg-black/20 hover:text-white'
                              : 'text-[#7c8ea3] hover:bg-white/8 hover:text-white'
                          }`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Bottom glowing indicator bar matching reference switch card */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[7px] left-1/2 h-[4px] w-[28px] -translate-x-1/2 rounded-full transition-all duration-300"
                      style={{
                        backgroundColor: isOn ? barColor : 'rgba(255,255,255,0.20)',
                        boxShadow: isOn ? `0 0 10px ${barColor}` : 'none',
                      }}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add Device Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[460px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Thêm thiết bị</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAddDevice} className="space-y-4">
              <div>
                <label htmlFor="add-dev-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Tên thiết bị
                </label>
                <input
                  id="add-dev-name"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  maxLength={80}
                  required
                  placeholder="Ví dụ: Đèn ngủ"
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="add-dev-room" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Khu vực
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {ROOM_PRESETS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAddRoom(r.id)}
                      className={`rounded-[8px] border px-2.5 py-1 text-[11px] font-semibold ${
                        addRoom.trim() === r.id
                          ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fcd34d]'
                          : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'
                      }`}
                    >
                      {r.id}
                    </button>
                  ))}
                </div>
                <input
                  id="add-dev-room"
                  value={addRoom}
                  onChange={(e) => setAddRoom(e.target.value)}
                  maxLength={60}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Biểu tượng</span>
                <div className="grid grid-cols-5 gap-2">
                  {DEVICE_KINDS.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setAddKind(k.id)}
                      title={k.label}
                      className={`flex flex-col items-center gap-1 rounded-[10px] border p-2 transition-colors ${
                        addKind === k.id
                          ? 'border-[#f59e0b] bg-[#f59e0b]/12'
                          : 'border-[#1e2836] bg-[#090d12] hover:border-[#2c3a4e]'
                      }`}
                    >
                      <DeviceProductIcon kind={k.id} isOn={addKind === k.id} size={26} />
                    </button>
                  ))}
                </div>
              </div>
              {addError && <p className="text-xs text-[#fecaca]">{addError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[40px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                >
                  Thêm thiết bị
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Device Modal */}
      {editingDevice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setEditingDevice(null)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[460px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Chỉnh sửa thiết bị</h2>
              <button
                type="button"
                onClick={() => setEditingDevice(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitEditDevice} className="space-y-4">
              <div>
                <label htmlFor="edit-dev-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Tên thiết bị
                </label>
                <input
                  id="edit-dev-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={80}
                  required
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-dev-room" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Khu vực
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {ROOM_PRESETS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setEditRoom(r.id)}
                      className={`rounded-[8px] border px-2.5 py-1 text-[11px] font-semibold ${
                        editRoom.trim() === r.id
                          ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fcd34d]'
                          : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'
                      }`}
                    >
                      {r.id}
                    </button>
                  ))}
                </div>
                <input
                  id="edit-dev-room"
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  maxLength={60}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Biểu tượng</span>
                <div className="grid grid-cols-5 gap-2">
                  {DEVICE_KINDS.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setEditKind(k.id)}
                      title={k.label}
                      className={`flex flex-col items-center gap-1 rounded-[10px] border p-2 transition-colors ${
                        editKind === k.id
                          ? 'border-[#f59e0b] bg-[#f59e0b]/12'
                          : 'border-[#1e2836] bg-[#090d12] hover:border-[#2c3a4e]'
                      }`}
                    >
                      <DeviceProductIcon kind={k.id} isOn={editKind === k.id} size={26} />
                    </button>
                  ))}
                </div>
              </div>
              {editError && <p className="text-xs text-[#fecaca]">{editError}</p>}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={deleteEditingDevice}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3 text-xs font-semibold text-[#fecaca]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDevice(null)}
                    className="min-h-[40px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tuya Modal */}
      {showTuyaModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowTuyaModal(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Kết nối Tuya</h2>
              <button
                type="button"
                onClick={() => setShowTuyaModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {tuyaConnected ? (
              <div className="space-y-4">
                <div className="rounded-[12px] border border-[#1d6e52] bg-[#0e2d24]/70 px-3.5 py-3 text-sm text-[#34d399]">
                  Đã kết nối tài khoản Tuya / Smart Life.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTuyaConnected(false);
                      setShowTuyaModal(false);
                    }}
                    className="min-h-[40px] rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3.5 text-xs font-semibold text-[#fecaca]"
                  >
                    Ngắt kết nối
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLastUpdated(formatClock(new Date()));
                      setShowTuyaModal(false);
                    }}
                    className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12]"
                  >
                    Đồng bộ
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setTuyaConnected(true);
                  setShowTuyaModal(false);
                }}
                className="space-y-3"
              >
                <label htmlFor="tuya-code" className="block text-xs font-semibold text-[#8b9bb0]">
                  User Code Tuya / Smart Life
                </label>
                <input
                  id="tuya-code"
                  value={tuyaUserCode}
                  onChange={(e) => setTuyaUserCode(e.target.value)}
                  placeholder="Ví dụ: AbC1234"
                  required
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] w-full rounded-[11px] bg-[#f59e0b] text-sm font-bold text-[#090d12]"
                >
                  Kết nối lại
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Install App Modal */}
      {showInstallModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowInstallModal(false)}
        >
          <div
            className="w-full max-w-[380px] rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Cài ứng dụng</h2>
              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-[#9fb0c3]">
              Trên điện thoại hoặc máy tính, mở menu trình duyệt và chọn{' '}
              <strong className="text-white">Thêm vào màn hình chính</strong> hoặc{' '}
              <strong className="text-white">Cài đặt ứng dụng</strong> để mở nhanh Quản Gia Nhà.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                className="min-h-[38px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12]"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Modal (multi-camera with rooms) */}
      {showCameraModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => {
            setShowCameraModal(false);
            setShowCameraForm(false);
          }}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[740px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="truncate text-base font-bold text-white">
                {showCameraForm
                  ? editingCamera
                    ? 'Chỉnh sửa camera'
                    : 'Thêm camera mới'
                  : activeCamera
                    ? activeCamera.name
                    : 'Quản lý camera'}
              </h2>
              <div className="flex items-center gap-2">
                {!showCameraForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCamera(null);
                      setCamName('');
                      setCamRoom(selectedRoom !== 'Tất cả' ? selectedRoom : 'Phòng khách');
                      setCamBrand('Yoosee');
                      setCamIdInput('');
                      setCamError('');
                      setShowCameraForm(true);
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-[#2c3a4e] bg-[#151d28] px-2.5 text-xs font-semibold text-[#eef2f6] hover:border-[#f59e0b]/60"
                  >
                    <Plus className="h-3.5 w-3.5" /> Thêm camera
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowCameraModal(false);
                    setShowCameraForm(false);
                  }}
                  aria-label="Đóng camera"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {showCameraForm ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleanName = camName.trim();
                  const cleanRoom = camRoom.trim() || 'Khác';
                  if (!cleanName) {
                    setCamError('Vui lòng nhập tên camera.');
                    return;
                  }
                  if (editingCamera) {
                    setCameras((prev) =>
                      prev.map((c) =>
                        c.id === editingCamera.id
                          ? { ...c, name: cleanName, room: cleanRoom, brand: camBrand }
                          : c
                      )
                    );
                    setActiveCameraId(editingCamera.id);
                  } else {
                    let nextId = slugifyCameraId(camIdInput.trim() || cleanName);
                    if (cameras.some((c) => c.id === nextId)) {
                      nextId = `${nextId}_${Date.now().toString(36).slice(-3)}`;
                    }
                    setCameras((prev) => [
                      ...prev,
                      { id: nextId, name: cleanName, room: cleanRoom, brand: camBrand, online: false },
                    ]);
                    setActiveCameraId(nextId);
                  }
                  setShowCameraForm(false);
                }}
                className="space-y-3.5"
              >
                <div>
                  <label htmlFor="cam-name" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                    Tên camera
                  </label>
                  <input
                    id="cam-name"
                    value={camName}
                    onChange={(e) => setCamName(e.target.value)}
                    maxLength={80}
                    placeholder="Ví dụ: Camera phòng khách"
                    className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cam-room" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                    Khu vực
                  </label>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {ROOM_PRESETS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setCamRoom(r.id)}
                        className={`rounded-[8px] border px-2.5 py-1 text-[11px] font-semibold ${
                          camRoom.trim() === r.id
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fcd34d]'
                            : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'
                        }`}
                      >
                        {r.id}
                      </button>
                    ))}
                  </div>
                  <input
                    id="cam-room"
                    value={camRoom}
                    onChange={(e) => setCamRoom(e.target.value)}
                    maxLength={60}
                    className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cam-brand" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                    Hãng camera
                  </label>
                  <select
                    id="cam-brand"
                    value={camBrand}
                    onChange={(e) => setCamBrand(e.target.value)}
                    className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                  >
                    {CAMERA_BRANDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cam-id" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                    Mã camera (CAMERA_ID, tùy chọn)
                  </label>
                  <input
                    id="cam-id"
                    value={camIdInput}
                    onChange={(e) => setCamIdInput(e.target.value)}
                    disabled={!!editingCamera}
                    maxLength={48}
                    placeholder="Ví dụ: cam_khach"
                    className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 font-mono text-sm text-white disabled:opacity-60 focus:border-[#f59e0b] focus:outline-none"
                  />
                </div>
                {camError && <p className="text-xs text-[#fecaca]">{camError}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCameraForm(false)}
                    className="min-h-[38px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3.5 text-xs font-semibold text-[#eef2f6]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12]"
                  >
                    {editingCamera ? 'Lưu' : 'Thêm camera'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {cameras.map((cam) => {
                    const isCur = activeCamera?.id === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => setActiveCameraId(cam.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-semibold ${
                          isCur
                            ? 'border-[#f59e0b]/55 bg-[#f59e0b]/15 text-white'
                            : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${cam.online ? 'bg-[#34d399]' : 'bg-[#5d6c80]'}`}
                        />
                        <span>{cam.name}</span>
                        <span className={`text-[11px] font-normal ${isCur ? 'text-[#fcd34d]' : 'text-[#5d6c80]'}`}>
                          {cam.room}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeCamera ? (
                  <>
                    <div className="relative aspect-video w-full overflow-hidden rounded-[14px] border border-[#1e2836] bg-[#070a0f]">
                      <img
                        src={ROOM_PRESETS.find((r) => r.id === activeCamera.room)?.image ?? ALL_ROOMS_IMAGE}
                        alt={activeCamera.name}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute right-3 bottom-3 rounded-md bg-black/65 px-2 py-1 font-mono text-[11px] text-white backdrop-blur-sm">
                        {cameraClock} · {activeCamera.room}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8b9bb0]">
                      <span>
                        Khu vực: <strong className="text-white">{activeCamera.room}</strong> · Hãng:{' '}
                        <strong className="text-white">{activeCamera.brand}</strong> ·{' '}
                        <code className="rounded bg-[#090d12] px-1.5 py-0.5 text-[#fcd34d]">
                          CAMERA_ID=&quot;{activeCamera.id}&quot;
                        </code>
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCamera(activeCamera);
                            setCamName(activeCamera.name);
                            setCamRoom(activeCamera.room);
                            setCamBrand(activeCamera.brand);
                            setCamIdInput(activeCamera.id);
                            setCamError('');
                            setShowCameraForm(true);
                          }}
                          className="min-h-[36px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3 text-xs font-semibold text-white"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setCameras((prev) => prev.filter((c) => c.id !== activeCamera.id))}
                          className="min-h-[36px] rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3 text-xs font-semibold text-[#fecaca]"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-[14px] border border-dashed border-[#2c3a4e] bg-[#090d12] px-4 py-10 text-center text-xs text-[#8b9bb0]">
                    Chưa có camera nào. Bấm <strong>+ Thêm camera</strong> để thêm theo khu vực.
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* AI & API Configuration Modal */}
      {showAiModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setShowAiModal(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[540px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Cấu hình kết nối &amp; API AI</h2>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-[12.5px] leading-relaxed text-[#8b9bb0]">
              AI (Xiaozhi hoặc trợ lý riêng) kết nối trực tiếp vào VPS bằng header{' '}
              <code className="rounded bg-[#090d12] px-1.5 py-0.5 text-[#fcd34d]">X-Api-Key</code>{' '}
              (lấy trong <code className="rounded bg-[#090d12] px-1.5 py-0.5 text-[#eef2f6]">/opt/quangia/CREDENTIALS.txt</code>).
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAiConfig({
                  vpsUrl: aiVpsDraft.trim().replace(/\/+$/, ''),
                  aiServerUrl: aiServerDraft.trim().replace(/\/+$/, ''),
                  apiKey: aiKeyDraft.trim(),
                });
                setAiSavedNotice(true);
              }}
              className="space-y-3.5"
            >
              <div>
                <label htmlFor="ai-vps-url" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                  Địa chỉ VPS (Backend API)
                </label>
                <input
                  id="ai-vps-url"
                  value={aiVpsDraft}
                  onChange={(e) => {
                    setAiVpsDraft(e.target.value);
                    setAiSavedNotice(false);
                  }}
                  placeholder="http://IP_VPS/home"
                  className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 font-mono text-[13px] text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ai-server-url" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                  Địa chỉ AI / Xiaozhi Server
                </label>
                <input
                  id="ai-server-url"
                  value={aiServerDraft}
                  onChange={(e) => {
                    setAiServerDraft(e.target.value);
                    setAiSavedNotice(false);
                  }}
                  placeholder="http://IP_VPS/xiaozhi"
                  className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 font-mono text-[13px] text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ai-api-key" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                  API Key (chỉ lưu trên trình duyệt này)
                </label>
                <div className="relative">
                  <input
                    id="ai-api-key"
                    type={showAiKey ? 'text' : 'password'}
                    value={aiKeyDraft}
                    onChange={(e) => {
                      setAiKeyDraft(e.target.value);
                      setAiSavedNotice(false);
                    }}
                    placeholder="Dán X-Api-Key nếu cần ghi chú cục bộ"
                    className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] pr-10 pl-3 font-mono text-[13px] text-white focus:border-[#f59e0b] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAiKey((v) => !v)}
                    aria-label={showAiKey ? 'Ẩn API Key' : 'Hiện API Key'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-[#8b9bb0] hover:text-white"
                  >
                    {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <span className="block text-xs font-semibold text-[#9fb0c3]">
                  Endpoint cho Xiaozhi / AI Tool (sao chép nhanh)
                </span>
                {[
                  {
                    id: 'status',
                    label: 'GET Trạng thái thiết bị & camera',
                    url: `${(aiVpsDraft.trim() || 'http://172.18.0.1:8100').replace(/\/+$/, '')}/api/assistant/status`,
                  },
                  {
                    id: 'set',
                    label: 'POST Bật/tắt thiết bị',
                    url: `${(aiVpsDraft.trim() || 'http://172.18.0.1:8100').replace(/\/+$/, '')}/api/assistant/devices/set`,
                  },
                  {
                    id: 'hw',
                    label: 'POST Gửi lệnh IR/RF ESP32-S3',
                    url: `${(aiVpsDraft.trim() || 'http://172.18.0.1:8100').replace(/\/+$/, '')}/api/hardware/command`,
                  },
                ].map((ep) => (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#8b9bb0]">{ep.label}</p>
                      <p className="truncate font-mono text-[12px] text-[#eef2f6]">{ep.url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(ep.url);
                          setCopiedEndpoint(ep.id);
                          window.setTimeout(() => setCopiedEndpoint(''), 1800);
                        } catch {
                          // ignore clipboard errors
                        }
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#232f3e] bg-[#151d28] px-2.5 text-[11px] font-semibold text-[#eef2f6] hover:border-[#f59e0b]/60"
                    >
                      {copiedEndpoint === ep.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#34d399]" /> Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Chép
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>

              {aiSavedNotice && (
                <p className="rounded-[9px] border border-[#1d6e52] bg-[#0e2d24]/70 px-3 py-2 text-xs text-[#34d399]">
                  Đã lưu cấu hình AI trên trình duyệt này.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAiModal(false)}
                  className="min-h-[40px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                >
                  Lưu cấu hình
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
