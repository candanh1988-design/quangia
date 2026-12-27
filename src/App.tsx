import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bath,
  BedDouble,
  Briefcase,
  Car,
  Check,
  ChefHat,
  Clock,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  Home,
  Layers,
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
  Tv,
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
  rooms: 'qg_clean_rooms_v1',
  tuya: 'qg_clean_tuya_v1',
  aiConfig: 'qg_clean_ai_config_v1',
} as const;

type RoomIconKey = 'home' | 'sofa' | 'chef' | 'bath' | 'bed' | 'garden' | 'sun' | 'work' | 'car' | 'tv' | 'layers';
type RoomImageKey = 'all' | 'living' | 'kitchen' | 'bathroom' | 'bedroom' | 'garden';
type SettingsTab = 'general' | 'rooms' | 'ai';

interface RoomConfig {
  id: string;
  short: string;
  iconKey: RoomIconKey;
  accent: string;
  imageKey: RoomImageKey;
}

const ROOM_IMAGE_MAP: Record<RoomImageKey, string> = {
  all: ALL_ROOMS_IMAGE,
  living: ROOM_PRESETS[0].image,
  kitchen: ROOM_PRESETS[1].image,
  bathroom: ROOM_PRESETS[2].image,
  bedroom: ROOM_PRESETS[3].image,
  garden: ROOM_PRESETS[4].image,
};

const ROOM_IMAGE_OPTIONS: Array<{ key: RoomImageKey; label: string }> = [
  { key: 'living', label: 'Phòng khách' },
  { key: 'kitchen', label: 'Nhà bếp' },
  { key: 'bathroom', label: 'Phòng tắm' },
  { key: 'bedroom', label: 'Phòng ngủ' },
  { key: 'garden', label: 'Sân vườn' },
  { key: 'all', label: 'Tổng quan' },
];

const ROOM_ICON_OPTIONS: Array<{ key: RoomIconKey; label: string }> = [
  { key: 'sofa', label: 'Sofa' },
  { key: 'chef', label: 'Bếp' },
  { key: 'bath', label: 'Tắm' },
  { key: 'bed', label: 'Ngủ' },
  { key: 'garden', label: 'Vườn' },
  { key: 'work', label: 'Làm việc' },
  { key: 'car', label: 'Gara' },
  { key: 'tv', label: 'Giải trí' },
  { key: 'sun', label: 'Ban công' },
  { key: 'layers', label: 'Tầng' },
];

const ROOM_ACCENT_OPTIONS = ['#f59e0b', '#fb923c', '#38bdf8', '#a78bfa', '#34d399', '#fb7185'] as const;

const INITIAL_ROOMS: RoomConfig[] = [
  { id: 'Phòng khách', short: 'Khách', iconKey: 'sofa', accent: '#f59e0b', imageKey: 'living' },
  { id: 'Nhà bếp', short: 'Bếp', iconKey: 'chef', accent: '#fb923c', imageKey: 'kitchen' },
  { id: 'Phòng tắm', short: 'Tắm', iconKey: 'bath', accent: '#38bdf8', imageKey: 'bathroom' },
  { id: 'Phòng ngủ', short: 'Ngủ', iconKey: 'bed', accent: '#a78bfa', imageKey: 'bedroom' },
  { id: 'Sân vườn', short: 'Vườn', iconKey: 'garden', accent: '#34d399', imageKey: 'garden' },
];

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

function RoomIconGlyph({
  iconKey,
  className = 'h-5 w-5',
}: {
  iconKey: RoomIconKey;
  className?: string;
}) {
  if (iconKey === 'home') return <Home className={className} />;
  if (iconKey === 'sofa') return <Sofa className={className} />;
  if (iconKey === 'chef') return <ChefHat className={className} />;
  if (iconKey === 'bath') return <Bath className={className} />;
  if (iconKey === 'bed') return <BedDouble className={className} />;
  if (iconKey === 'garden') return <TreePine className={className} />;
  if (iconKey === 'work') return <Briefcase className={className} />;
  if (iconKey === 'car') return <Car className={className} />;
  if (iconKey === 'tv') return <Tv className={className} />;
  if (iconKey === 'layers') return <Layers className={className} />;
  return <Sun className={className} />;
}

export default function App() {
  const [devices, setDevices] = useState<Device[]>(() =>
    loadStored<Device[]>(STORAGE_KEYS.devices, INITIAL_DEVICES)
  );
  const [cameras, setCameras] = useState<CameraItem[]>(() =>
    loadStored<CameraItem[]>(STORAGE_KEYS.cameras, INITIAL_CAMERAS)
  );
  const [roomConfigs, setRoomConfigs] = useState<RoomConfig[]>(() => {
    const stored = loadStored<RoomConfig[]>(STORAGE_KEYS.rooms, INITIAL_ROOMS);
    return Array.isArray(stored) && stored.length > 0 ? stored : INITIAL_ROOMS;
  });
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

  // Unified Settings modal (Chung, Khu vực, AI & API)
  const [showAiModal, setShowAiModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');

  // Room management form state (inside Cấu hình -> Khu vực)
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [roomShortDraft, setRoomShortDraft] = useState('');
  const [roomIconDraft, setRoomIconDraft] = useState<RoomIconKey>('sofa');
  const [roomAccentDraft, setRoomAccentDraft] = useState<string>('#f59e0b');
  const [roomImageDraft, setRoomImageDraft] = useState<RoomImageKey>('living');
  const [roomFormError, setRoomFormError] = useState('');
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);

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
    try {
      window.localStorage.setItem(STORAGE_KEYS.rooms, JSON.stringify(roomConfigs));
    } catch {
      // ignore storage quota errors
    }
  }, [roomConfigs]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const rooms = useMemo(() => {
    const base: Array<{ id: string; short: string; iconKey: RoomIconKey; accent: string; image: string }> = [
      { id: 'Tất cả', short: 'Tất cả', iconKey: 'home', accent: '#f59e0b', image: ALL_ROOMS_IMAGE },
      ...roomConfigs.map((r) => ({
        id: r.id,
        short: r.short || r.id,
        iconKey: r.iconKey,
        accent: r.accent,
        image: ROOM_IMAGE_MAP[r.imageKey] ?? ALL_ROOMS_IMAGE,
      })),
    ];
    const known = new Set(base.map((r) => r.id));
    [...devices, ...cameras].forEach((item) => {
      if (item.room && !known.has(item.room)) {
        known.add(item.room);
        base.push({
          id: item.room,
          short: item.room,
          iconKey: 'sun',
          accent: '#38bdf8',
          image: ALL_ROOMS_IMAGE,
        });
      }
    });
    return base;
  }, [roomConfigs, devices, cameras]);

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

  useEffect(() => {
    if (!showCameraModal && roomCameras.length === 0) return;
    const tick = () => setCameraClock(formatClock(new Date()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [showCameraModal, roomCameras.length]);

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

  const openSettingsModal = (tab: SettingsTab = 'general') => {
    setAiVpsDraft(aiConfig.vpsUrl);
    setAiServerDraft(aiConfig.aiServerUrl);
    setAiKeyDraft(aiConfig.apiKey);
    setAiSavedNotice(false);
    setCopiedEndpoint('');
    setShowRoomForm(false);
    setConfirmDeleteRoomId(null);
    setRoomFormError('');
    setSettingsTab(tab);
    setShowAiModal(true);
  };

  const openAddRoomForm = () => {
    setEditingRoomId(null);
    setRoomNameDraft('');
    setRoomShortDraft('');
    setRoomIconDraft('sofa');
    setRoomAccentDraft('#38bdf8');
    setRoomImageDraft('living');
    setRoomFormError('');
    setConfirmDeleteRoomId(null);
    setShowRoomForm(true);
  };

  const openEditRoomForm = (room: RoomConfig) => {
    setEditingRoomId(room.id);
    setRoomNameDraft(room.id);
    setRoomShortDraft(room.short);
    setRoomIconDraft(room.iconKey);
    setRoomAccentDraft(room.accent);
    setRoomImageDraft(room.imageKey);
    setRoomFormError('');
    setConfirmDeleteRoomId(null);
    setShowRoomForm(true);
  };

  const submitRoomForm = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = roomNameDraft.trim();
    const cleanShort = roomShortDraft.trim() || cleanName.split(' ').slice(-1)[0] || cleanName;
    if (!cleanName) {
      setRoomFormError('Vui lòng nhập tên khu vực.');
      return;
    }
    if (cleanName.toLowerCase() === 'tất cả') {
      setRoomFormError('Không thể dùng tên "Tất cả".');
      return;
    }
    const duplicate = roomConfigs.some(
      (r) => r.id.toLowerCase() === cleanName.toLowerCase() && r.id !== editingRoomId
    );
    if (duplicate) {
      setRoomFormError('Khu vực này đã tồn tại.');
      return;
    }
    const nextRoom: RoomConfig = {
      id: cleanName,
      short: cleanShort.slice(0, 12),
      iconKey: roomIconDraft,
      accent: roomAccentDraft,
      imageKey: roomImageDraft,
    };
    if (editingRoomId) {
      setRoomConfigs((prev) => prev.map((r) => (r.id === editingRoomId ? nextRoom : r)));
      if (editingRoomId !== cleanName) {
        setDevices((prev) =>
          prev.map((d) => (d.room === editingRoomId ? { ...d, room: cleanName } : d))
        );
        setCameras((prev) =>
          prev.map((c) => (c.room === editingRoomId ? { ...c, room: cleanName } : c))
        );
        if (selectedRoom === editingRoomId) {
          setSelectedRoom(cleanName);
        }
      }
    } else {
      setRoomConfigs((prev) => [...prev, nextRoom]);
    }
    setLastUpdated(formatClock(new Date()));
    setShowRoomForm(false);
    setEditingRoomId(null);
  };

  const deleteRoomConfig = (roomId: string) => {
    const remaining = roomConfigs.filter((r) => r.id !== roomId);
    const fallbackRoom = remaining[0]?.id ?? 'Khác';
    setRoomConfigs(remaining);
    setDevices((prev) => prev.map((d) => (d.room === roomId ? { ...d, room: fallbackRoom } : d)));
    setCameras((prev) => prev.map((c) => (c.room === roomId ? { ...c, room: fallbackRoom } : c)));
    if (selectedRoom === roomId) {
      setSelectedRoom('Tất cả');
    }
    setConfirmDeleteRoomId(null);
    setLastUpdated(formatClock(new Date()));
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
              <h1 className="text-base font-bold tracking-tight text-white">MÁY TÍNH MŨI NÉ SMART</h1>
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
        {/* Top bar — clean single row: Title + Cấu hình + Đăng xuất */}
        <header className="flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#f59e0b]">
              <SmartHomeMark />
            </span>
            <span className="min-w-0 truncate text-[14px] leading-snug font-bold tracking-tight text-white sm:text-[16px]">MÁY TÍNH MŨI NÉ SMART</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => openSettingsModal('general')}
              aria-label="Cấu hình"
              title="Cấu hình"
              className="inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 px-2.5 text-[12.5px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#f59e0b]/60 hover:text-white sm:h-[38px] sm:px-3"
            >
              <Settings className="h-4 w-4 text-[#f59e0b]" />
              <span className="hidden sm:inline">Cấu hình</span>
            </button>

            <button
              type="button"
              onClick={() => setLoggedOut(true)}
              className="inline-flex h-[36px] w-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#232f3e] bg-[#10161e]/90 text-[13px] font-semibold text-[#e2e8f0] transition-colors hover:border-[#334459] hover:bg-[#161f2b] sm:h-[38px] sm:w-auto sm:px-3"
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
                  <RoomIconGlyph iconKey={room.iconKey} className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px]" />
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

        {/* Room hero photo banner with embedded compact glass device controls */}
        <section
          aria-live="polite"
          className="relative mt-2.5 flex min-h-[210px] flex-col justify-between gap-4 overflow-hidden rounded-[20px] border border-white/15 bg-[#10161e] p-3 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.88)] sm:min-h-[260px] sm:gap-7 sm:p-4"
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
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,10,15,0.28)_0%,rgba(7,10,15,0.14)_36%,rgba(7,10,15,0.68)_76%,rgba(7,10,15,0.86)_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(7,10,15,0.42)_0%,rgba(7,10,15,0.06)_60%)]"
          />

          {/* Top row inside photo: room title + compact Thêm button */}
          <div className="relative z-10 flex min-w-0 items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/20 bg-[#090d12]/60 backdrop-blur-md sm:h-10 sm:w-10 sm:rounded-[12px]"
                style={{ color: activeRoom.accent }}
              >
                <RoomIconGlyph iconKey={activeRoom.iconKey} className="h-[16px] w-[16px] sm:h-[19px] sm:w-[19px]" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-[16px] leading-tight font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)] sm:text-[20px]">
                  {activeRoom.id === 'Tất cả' ? 'Tất cả khu vực' : activeRoom.id}
                </h1>
                <p className="mt-0.5 text-[10.5px] text-white/85 tabular-nums drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)] sm:text-[12px]">
                  {onCount} đang bật · {visibleDevices.length} thiết bị
                </p>
              </div>
            </div>

            <div className="relative z-10 flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex h-[27px] items-center gap-1 rounded-[8px] border border-white/24 bg-[#090d12]/60 px-2 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:border-white/40 hover:bg-[#0f1722]/85 sm:h-[30px] sm:gap-1.5 sm:px-2.5 sm:text-[11.5px]"
              >
                <Plus className="h-3 w-3" />
                <span>Thêm</span>
              </button>
            </div>
          </div>

          {/* Floating compact glowing glass device cards inside room photo */}
          <div className="relative z-10">
            {visibleDevices.length === 0 ? (
              <div className="rounded-[12px] border border-white/15 bg-[#090d12]/45 px-3 py-4 text-center text-[12px] text-white/80 backdrop-blur-md">
                Chưa có thiết bị nào trong <strong className="text-white">{selectedRoom}</strong>. Bấm{' '}
                <strong className="text-white">+ Thêm</strong> để tạo mới.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4">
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
                      className="relative flex min-h-[96px] flex-col justify-between overflow-hidden rounded-[13px] border p-2 pb-3 backdrop-blur-md transition-all duration-300 sm:min-h-[106px] sm:p-2.5 sm:pb-3.5"
                      style={{
                        background: isOn
                          ? `linear-gradient(180deg, ${meta.accent}1f 0%, ${meta.accent}59 54%, ${meta.accent}d6 100%)`
                          : 'linear-gradient(180deg, rgba(12,18,26,0.22) 0%, rgba(12,18,26,0.48) 100%)',
                        borderColor: isOn ? `${meta.accent}9e` : 'rgba(255,255,255,0.16)',
                        borderBottomColor: isOn ? `${meta.accent}f2` : 'rgba(255,255,255,0.28)',
                        boxShadow: isOn
                          ? `0 8px 20px -8px ${meta.accent}99, inset 0 -1px 0 rgba(255,255,255,0.5)`
                          : 'inset 0 -1px 0 rgba(255,255,255,0.1)',
                      }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleDevice(device.id)}
                            aria-label={`${isOn ? 'Tắt' : 'Bật'} ${device.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border transition-colors sm:h-8 sm:w-8"
                            style={{
                              background: isOn ? 'rgba(7,10,15,0.34)' : 'rgba(255,255,255,0.08)',
                              borderColor: isOn ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.14)',
                            }}
                          >
                            <DeviceProductIcon kind={device.kind} isOn={isOn} size={18} />
                          </button>

                          {/* Compact toggle switch with dark circular thumb + I/O bar */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOn}
                            aria-label={`Công tắc ${device.name}`}
                            onClick={() => toggleDevice(device.id)}
                            className="relative mt-0.5 inline-flex h-[19px] w-[36px] shrink-0 items-center rounded-full border transition-colors"
                            style={{
                              background: isOn ? 'rgba(9,13,18,0.44)' : 'rgba(255,255,255,0.10)',
                              borderColor: isOn ? 'rgba(255,255,255,0.40)' : 'rgba(255,255,255,0.22)',
                            }}
                          >
                            <span
                              className={`flex h-[13px] w-[13px] items-center justify-center rounded-full bg-[#090d12] shadow transition-transform duration-150 ${
                                isOn ? 'translate-x-[18px]' : 'translate-x-[2px]'
                              }`}
                            >
                              {isOn ? (
                                <span
                                  className="h-[6px] w-[1.8px] rounded-full"
                                  style={{ backgroundColor: meta.accent }}
                                />
                              ) : (
                                <span className="h-[5px] w-[5px] rounded-full border-[1.3px] border-[#94a3b8]" />
                              )}
                            </span>
                          </button>
                        </div>

                        <h3 className="mt-1.5 truncate text-[12px] font-bold tracking-wide text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)] sm:text-[13px]">
                          {device.name}
                        </h3>
                      </div>

                      <div className="mt-1.5">
                        <div
                          className={`flex items-center justify-between border-t pt-1 ${
                            isOn ? 'border-white/25' : 'border-white/15'
                          }`}
                        >
                          <span className="inline-flex min-w-0 items-center gap-1 truncate text-[10px] font-semibold text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: isOn ? barColor : 'rgba(255,255,255,0.4)',
                                boxShadow: isOn ? `0 0 6px ${barColor}` : 'none',
                              }}
                            />
                            <span className="truncate">{isOn ? 'Đang bật' : 'Đang tắt'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditModal(device)}
                            aria-label={`Chỉnh sửa ${device.name}`}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-black/25 hover:text-white"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>

                      {/* Bottom glowing indicator bar */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-[4px] left-1/2 h-[2.5px] w-[20px] -translate-x-1/2 rounded-full transition-all duration-300"
                        style={{
                          backgroundColor: isOn ? barColor : 'rgba(255,255,255,0.28)',
                          boxShadow: isOn ? `0 0 8px ${barColor}` : 'none',
                        }}
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Inline connected camera video frame for the active room */}
        {roomCameras.length > 0 && (() => {
          const inlineCam = roomCameras.find((c) => c.id === activeCameraId) ?? roomCameras[0];
          const inlineCamImg =
            rooms.find((r) => r.id === inlineCam.room)?.image ?? activeRoom.image ?? ALL_ROOMS_IMAGE;
          return (
            <section
              aria-label={`Camera ${inlineCam.name}`}
              className="mt-3 overflow-hidden rounded-[20px] border border-white/14 bg-[#0d131b] shadow-[0_20px_44px_-24px_rgba(0,0,0,0.85)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2 sm:px-4 sm:py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[#38bdf8]/35 bg-[#38bdf8]/12 text-[#38bdf8]">
                    <Video className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-bold text-white sm:text-[13.5px]">
                      {inlineCam.name}
                    </p>
                    <p className="truncate text-[10.5px] text-[#8b9bb0]">
                      {inlineCam.room} · {inlineCam.brand}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {roomCameras.length > 1 &&
                    roomCameras.map((cam, idx) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => setActiveCameraId(cam.id)}
                        className={`h-[26px] rounded-[7px] border px-2 text-[10.5px] font-semibold transition-colors ${
                          cam.id === inlineCam.id
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/18 text-[#fcd34d]'
                            : 'border-white/12 bg-white/5 text-[#9fb0c3] hover:text-white'
                        }`}
                      >
                        Cam {idx + 1}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCameraId(inlineCam.id);
                      setShowCameraForm(false);
                      setShowCameraModal(true);
                    }}
                    className="inline-flex h-[26px] items-center gap-1 rounded-[7px] border border-white/16 bg-white/6 px-2 text-[10.5px] font-semibold text-white transition-colors hover:border-white/35 hover:bg-white/12"
                  >
                    <span>Xem lớn</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveCameraId(inlineCam.id);
                  setShowCameraForm(false);
                  setShowCameraModal(true);
                }}
                className="group relative block aspect-[16/9] max-h-[250px] w-full overflow-hidden bg-[#06090e] text-left sm:max-h-[310px]"
              >
                <img
                  src={inlineCamImg}
                  alt={inlineCam.name}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,10,15,0.22)_0%,transparent_40%,rgba(7,10,15,0.65)_100%)]" />
                <div className="absolute right-2.5 bottom-2.5 flex items-center gap-1.5 rounded-[7px] bg-black/65 px-2 py-1 font-mono text-[10.5px] text-white backdrop-blur-sm">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      inlineCam.online ? 'bg-[#34d399]' : 'bg-[#94a3b8]'
                    }`}
                  />
                  <span>{cameraClock || lastUpdated}</span>
                </div>
              </button>
            </section>
          );
        })()}

        {/* Realtime status line */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#8b9bb0] tabular-nums sm:mt-3.5 sm:text-[13px]">
          <span className="inline-flex items-center gap-1.5 text-[#34d399]">
            <Radio className="h-3.5 w-3.5" />
            Trực tiếp
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#5d6c80]" />
            Cập nhật {lastUpdated}
          </span>
        </div>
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
                  {roomConfigs.map((r) => (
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
                  {roomConfigs.map((r) => (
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
              <strong className="text-white">Cài đặt ứng dụng</strong> để mở nhanh MÁY TÍNH MŨI NÉ SMART.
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
                    {roomConfigs.map((r) => (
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
                        src={rooms.find((r) => r.id === activeCamera.room)?.image ?? ALL_ROOMS_IMAGE}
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

      {/* Unified Settings Modal: Chung (moved header actions), Khu vực (add/edit/delete), AI & API */}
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
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#f59e0b]">
                  <Settings className="h-4 w-4" />
                </span>
                <h2 className="text-base font-bold text-white">Cấu hình hệ thống</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Settings tabs */}
            <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-[12px] border border-[#1e2836] bg-[#090d12] p-1">
              {[
                { id: 'general' as const, label: 'Chung' },
                { id: 'rooms' as const, label: 'Khu vực' },
                { id: 'ai' as const, label: 'AI & API' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSettingsTab(t.id);
                    setShowRoomForm(false);
                    setConfirmDeleteRoomId(null);
                  }}
                  className={`min-h-[36px] rounded-[9px] text-[12.5px] font-semibold transition-colors ${
                    settingsTab === t.id
                      ? 'bg-[#f59e0b] text-[#090d12]'
                      : 'text-[#8b9bb0] hover:bg-[#151d28] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {settingsTab === 'general' && (
              <div className="space-y-2.5">
                <p className="mb-2 text-[12px] text-[#8b9bb0]">
                  Các nút điều khiển nhanh đã được gom gọn vào đây để màn hình chính thông thoáng hơn.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setShowAiModal(false);
                    openAddModal();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#f59e0b]/50 hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#f59e0b]/35 bg-[#f59e0b]/12 text-[#f59e0b]">
                      <Plus className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Thêm thiết bị</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Tạo công tắc, đèn, quạt mới</span>
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAiModal(false);
                    setShowCameraForm(false);
                    if (roomCameras.length > 0 && !roomCameras.some((c) => c.id === activeCameraId)) {
                      setActiveCameraId(roomCameras[0].id);
                    }
                    setShowCameraModal(true);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#38bdf8]/50 hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#38bdf8]/35 bg-[#38bdf8]/12 text-[#38bdf8]">
                      <Video className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Camera</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Xem trực tiếp và thêm/sửa camera</span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-[8px] border border-[#232f3e] bg-[#151d28] px-2 py-0.5 text-[11px] font-semibold text-[#cbd5e1] tabular-nums">
                    {cameras.length} cam
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAiModal(false);
                    setShowTuyaModal(true);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#34d399]/50 hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${
                        tuyaConnected
                          ? 'border-[#1d6e52] bg-[#0e2d24] text-[#34d399]'
                          : 'border-[#2c3a4e] bg-[#151d28] text-[#9fb0c3]'
                      }`}
                    >
                      <Cloud className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Kết nối Tuya</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Đồng bộ tài khoản Tuya / Smart Life</span>
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-[8px] border px-2 py-0.5 text-[11px] font-semibold ${
                      tuyaConnected
                        ? 'border-[#1d6e52] bg-[#0e2d24] text-[#34d399]'
                        : 'border-[#2c3a4e] bg-[#151d28] text-[#94a3b8]'
                    }`}
                  >
                    {tuyaConnected ? 'Đã nối' : 'Chưa nối'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleRefresh}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#334459] hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#2c3a4e] bg-[#151d28] text-[#9fb0c3]">
                      <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Làm mới dữ liệu</span>
                      <span className="block text-[11.5px] text-[#8b9bb0] tabular-nums">
                        Cập nhật lần cuối: {lastUpdated}
                      </span>
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAiModal(false);
                    void handleInstallClick();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#334459] hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#2c3a4e] bg-[#151d28] text-[#9fb0c3]">
                      <Download className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Cài ứng dụng</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Ghim lên màn hình chính điện thoại</span>
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsTab('rooms')}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#a78bfa]/50 hover:bg-[#121a24]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#a78bfa]/35 bg-[#a78bfa]/12 text-[#a78bfa]">
                      <Layers className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Quản lý khu vực</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Thêm, sửa tên, đổi ảnh hoặc xóa khu vực</span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-[8px] border border-[#232f3e] bg-[#151d28] px-2 py-0.5 text-[11px] font-semibold text-[#cbd5e1] tabular-nums">
                    {roomConfigs.length} phòng
                  </span>
                </button>
              </div>
            )}

            {settingsTab === 'rooms' && (
              <div>
                {showRoomForm ? (
                  <form onSubmit={submitRoomForm} className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        {editingRoomId ? `Sửa khu vực: ${editingRoomId}` : 'Thêm khu vực mới'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowRoomForm(false)}
                        className="text-xs font-semibold text-[#8b9bb0] hover:text-white"
                      >
                        Quay lại
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="room-name" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                          Tên khu vực
                        </label>
                        <input
                          id="room-name"
                          value={roomNameDraft}
                          onChange={(e) => {
                            setRoomNameDraft(e.target.value);
                            setRoomFormError('');
                          }}
                          maxLength={40}
                          placeholder="Ví dụ: Phòng làm việc"
                          className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="room-short" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">
                          Tên ngắn (dưới icon)
                        </label>
                        <input
                          id="room-short"
                          value={roomShortDraft}
                          onChange={(e) => setRoomShortDraft(e.target.value)}
                          maxLength={12}
                          placeholder="Ví dụ: Làm việc"
                          className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Biểu tượng</span>
                      <div className="grid grid-cols-5 gap-1.5">
                        {ROOM_ICON_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setRoomIconDraft(opt.key)}
                            title={opt.label}
                            className={`flex flex-col items-center gap-1 rounded-[10px] border py-2 text-[10px] transition-colors ${
                              roomIconDraft === opt.key
                                ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                                : 'border-[#1e2836] bg-[#090d12] text-[#8b9bb0] hover:border-[#2c3a4e]'
                            }`}
                          >
                            <RoomIconGlyph iconKey={opt.key} className="h-4 w-4" />
                            <span className="truncate px-1">{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Màu nhấn</span>
                      <div className="flex flex-wrap gap-2">
                        {ROOM_ACCENT_OPTIONS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setRoomAccentDraft(color)}
                            aria-label={`Chọn màu ${color}`}
                            className={`h-8 w-8 rounded-full border-2 transition-transform ${
                              roomAccentDraft === color ? 'scale-110 border-white' : 'border-transparent opacity-75'
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Ảnh nền khu vực</span>
                      <div className="grid grid-cols-3 gap-2">
                        {ROOM_IMAGE_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setRoomImageDraft(opt.key)}
                            className={`relative h-[58px] overflow-hidden rounded-[10px] border-2 transition-colors ${
                              roomImageDraft === opt.key ? 'border-[#f59e0b]' : 'border-[#1e2836] opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={ROOM_IMAGE_MAP[opt.key]}
                              alt={opt.label}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1 py-0.5 text-[10px] font-semibold text-white">
                              {opt.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {roomFormError && <p className="text-xs text-[#fecaca]">{roomFormError}</p>}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowRoomForm(false)}
                        className="min-h-[38px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3.5 text-xs font-semibold text-[#eef2f6]"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="min-h-[38px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                      >
                        {editingRoomId ? 'Lưu khu vực' : 'Thêm khu vực'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <p className="text-[12px] text-[#8b9bb0]">
                        Tùy chỉnh danh sách khu vực hiển thị trên màn hình chính.
                      </p>
                      <button
                        type="button"
                        onClick={openAddRoomForm}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-[9px] bg-[#f59e0b] px-2.5 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Thêm
                      </button>
                    </div>

                    {roomConfigs.length === 0 ? (
                      <div className="rounded-[12px] border border-dashed border-[#2c3a4e] bg-[#090d12] px-4 py-6 text-center text-xs text-[#8b9bb0]">
                        Chưa có khu vực nào. Bấm <strong>+ Thêm</strong> để tạo mới.
                      </div>
                    ) : (
                      roomConfigs.map((room) => {
                        const devCount = devices.filter((d) => d.room === room.id).length;
                        const camCount = cameras.filter((c) => c.room === room.id).length;
                        const isConfirming = confirmDeleteRoomId === room.id;
                        return (
                          <div
                            key={room.id}
                            className="rounded-[12px] border border-[#1e2836] bg-[#0b1017] p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div className="relative h-11 w-14 shrink-0 overflow-hidden rounded-[9px] border border-white/15">
                                  <img
                                    src={ROOM_IMAGE_MAP[room.imageKey] ?? ALL_ROOMS_IMAGE}
                                    alt={room.id}
                                    className="h-full w-full object-cover"
                                  />
                                  <span
                                    className="absolute inset-0 flex items-center justify-center bg-black/45"
                                    style={{ color: room.accent }}
                                  >
                                    <RoomIconGlyph iconKey={room.iconKey} className="h-4 w-4" />
                                  </span>
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[13.5px] font-semibold text-white">
                                    {room.id}
                                  </p>
                                  <p className="truncate text-[11px] text-[#8b9bb0] tabular-nums">
                                    Nhãn: {room.short} · {devCount} thiết bị · {camCount} cam
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditRoomForm(room)}
                                  aria-label={`Sửa ${room.id}`}
                                  title="Sửa khu vực"
                                  className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#232f3e] bg-[#151d28] text-[#cbd5e1] hover:border-[#f59e0b]/60 hover:text-white"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteRoomId(isConfirming ? null : room.id)
                                  }
                                  aria-label={`Xóa ${room.id}`}
                                  title="Xóa khu vực"
                                  className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#f87171]/35 bg-[#f87171]/10 text-[#fecaca] hover:bg-[#f87171]/20"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isConfirming && (
                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#f87171]/35 bg-[#2a1216]/70 px-3 py-2 text-[11.5px] text-[#fecaca]">
                                <span>
                                  {devCount > 0 || camCount > 0
                                    ? `Xóa "${room.id}"? ${devCount} thiết bị, ${camCount} cam sẽ chuyển sang khu vực khác.`
                                    : `Xác nhận xóa khu vực "${room.id}"?`}
                                </span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoomId(null)}
                                    className="rounded-[7px] border border-[#2c3a4e] bg-[#151d28] px-2.5 py-1 text-[11px] font-semibold text-[#eef2f6]"
                                  >
                                    Hủy
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteRoomConfig(room.id)}
                                    className="rounded-[7px] bg-[#ef4444] px-2.5 py-1 text-[11px] font-bold text-white"
                                  >
                                    Xóa
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {settingsTab === 'ai' && (
              <>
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
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
