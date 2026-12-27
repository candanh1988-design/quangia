import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bath,
  BedDouble,
  Bell,
  ChefHat,
  Clock,
  Cloud,
  Database,
  Eye,
  EyeOff,
  Globe,
  History,
  Home,
  KeyRound,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  Pencil,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Sofa,
  Sun,
  Trash2,
  TreePine,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ALL_ROOMS_IMAGE,
  DEVICE_KINDS,
  DeviceProductIcon,
  ROOM_PRESETS,
  getKindMeta,
  type DeviceKind,
} from './DeviceIcon';

interface Device {
  id: string;
  name: string;
  room: string;
  kind: DeviceKind;
  state: 'on' | 'off';
  source: 'local' | 'tuya';
  online: boolean;
  customName?: boolean;
  updated: string;
}

interface HomeEvent {
  id: number;
  ts: string;
  type: string;
  source: string;
  title: string;
  detail: string;
  person: string;
  snapshot: string;
}

interface CameraItem {
  id: string;
  name: string;
  room: string;
  brand: string;
  online: boolean;
}

const CAMERA_BRANDS = ['Yoosee', 'Tapo', 'Imou', 'Ezviz', 'Hikvision', 'Dahua', 'Khác'] as const;

const INITIAL_CAMERAS: CameraItem[] = [
  { id: 'cam_cong', name: 'Camera Yoosee cổng', room: 'Sân vườn', brand: 'Yoosee', online: true },
];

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

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function hashPreviewPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const INITIAL_DEVICES: Device[] = [
  { id: 'den_demo', name: 'Đèn phòng khách', room: 'Phòng khách', kind: 'light', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'quat_demo', name: 'Quạt đứng', room: 'Phòng khách', kind: 'fan', state: 'off', source: 'local', online: true, updated: nowIso() },
  { id: 'tv_khach', name: 'Tivi phòng khách', room: 'Phòng khách', kind: 'tv', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'den_bep', name: 'Đèn bếp', room: 'Nhà bếp', kind: 'light', state: 'off', source: 'local', online: true, updated: nowIso() },
  { id: 'noi_com', name: 'Nồi cơm điện', room: 'Nhà bếp', kind: 'rice_cooker', state: 'off', source: 'local', online: true, updated: nowIso() },
  { id: 'binh_nong_lanh', name: 'Bình nóng lạnh', room: 'Phòng tắm', kind: 'heater', state: 'off', source: 'local', online: true, updated: nowIso() },
  { id: 'may_giat', name: 'Máy giặt cửa trước', room: 'Phòng tắm', kind: 'washer', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'den_ngu', name: 'Đèn ngủ đầu giường', room: 'Phòng ngủ', kind: 'light', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'dieu_hoa_ngu', name: 'Điều hòa phòng ngủ', room: 'Phòng ngủ', kind: 'ac', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'den_san_vuon', name: 'Đèn trụ sân vườn', room: 'Sân vườn', kind: 'lamp_garden', state: 'on', source: 'local', online: true, updated: nowIso() },
  { id: 'tuoi_san_vuon', name: 'Vòi tưới tự động', room: 'Sân vườn', kind: 'sprinkler', state: 'off', source: 'local', online: true, updated: nowIso() },
];

const SAMPLE_TUYA_DEVICES: Device[] = [
  { id: 'tuya_eb91a01', name: 'Ổ cắm phụ phòng ngủ', room: 'Phòng ngủ', kind: 'switch', state: 'off', source: 'tuya', online: true, updated: nowIso() },
  { id: 'tuya_eb91a02', name: 'Đèn dây sân vườn', room: 'Sân vườn', kind: 'lamp_garden', state: 'on', source: 'tuya', online: true, updated: nowIso() },
  { id: 'tuya_eb91a03', name: 'Quạt trần phòng ngủ', room: 'Phòng ngủ', kind: 'fan', state: 'off', source: 'tuya', online: true, updated: nowIso() },
];

function RoomIconGlyph({ roomId, className = 'h-5 w-5' }: { roomId: string; className?: string }) {
  if (roomId === 'Tất cả') return <Home className={className} />;
  if (roomId === 'Phòng khách') return <Sofa className={className} />;
  if (roomId === 'Nhà bếp') return <ChefHat className={className} />;
  if (roomId === 'Phòng tắm') return <Bath className={className} />;
  if (roomId === 'Phòng ngủ') return <BedDouble className={className} />;
  if (roomId === 'Sân vườn') return <TreePine className={className} />;
  return <Sun className={className} />;
}

function SmartHomeEmblem({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5" />
      <path d="M12 11.5v4" />
      <path d="M9.6 13.1a3.5 3.5 0 1 0 4.8 0" />
    </svg>
  );
}

function EventIconBadge({ ev }: { ev: HomeEvent }) {
  const type = ev.type.toLowerCase();
  const isTurnOn = ev.title.toLowerCase().startsWith('bật');
  if (type === 'tuya') {
    return (
      <div className="mt-0.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#34d399]/15 text-[#34d399]">
        <Cloud className="h-[17px] w-[17px]" />
      </div>
    );
  }
  if (type === 'device') {
    return (
      <div className={`mt-0.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] ${isTurnOn ? 'bg-[#f59e0b]/15 text-[#f59e0b]' : 'bg-[#17202c] text-[#8b9bb0]'}`}>
        <Power className="h-[17px] w-[17px]" />
      </div>
    );
  }
  if (type === 'sensor' || type === 'door' || type === 'motion') {
    return (
      <div className="mt-0.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#38bdf8]/15 text-[#38bdf8]">
        <Activity className="h-[17px] w-[17px]" />
      </div>
    );
  }
  return (
    <div className="mt-0.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#17202c] text-[#8b9bb0]">
      <Bell className="h-[17px] w-[17px]" />
    </div>
  );
}

export function LiveSimulator() {
  const [viewportMode, setViewportMode] = useState<'mobile' | 'desktop'>('desktop');
  const [offlineSim, setOfflineSim] = useState(false);

  const [previewSalt] = useState(() => {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
  });
  const [configuredHash, setConfiguredHash] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [devices, setDevices] = useState<Device[]>(INITIAL_DEVICES);
  const [cameras, setCameras] = useState<CameraItem[]>(INITIAL_CAMERAS);
  const [activeCameraId, setActiveCameraId] = useState<string>(INITIAL_CAMERAS[0].id);
  const [showCameraForm, setShowCameraForm] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraItem | null>(null);
  const [camName, setCamName] = useState('');
  const [camRoom, setCamRoom] = useState('Phòng khách');
  const [camBrand, setCamBrand] = useState<string>('Yoosee');
  const [camIdInput, setCamIdInput] = useState('');
  const [camError, setCamError] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string>('Tất cả');
  const [hiddenTuyaIds, setHiddenTuyaIds] = useState<string[]>([]);
  const [events, setEvents] = useState<HomeEvent[]>([]);
  const nextEventId = useRef(1);

  const [tuyaConnected, setTuyaConnected] = useState(false);
  const [tuyaUserCode, setTuyaUserCode] = useState('');
  const [showTuyaModal, setShowTuyaModal] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [addName, setAddName] = useState('');
  const [addRoom, setAddRoom] = useState('Phòng ngủ');
  const [addKind, setAddKind] = useState<DeviceKind>('light');
  const [addError, setAddError] = useState('');

  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameRoom, setRenameRoom] = useState('');
  const [renameKind, setRenameKind] = useState<DeviceKind>('light');
  const [renameError, setRenameError] = useState('');

  const [deletingDevice, setDeletingDevice] = useState<Device | null>(null);

  const [bannerError, setBannerError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string>('Chưa cập nhật');
  const [refreshing, setRefreshing] = useState(false);

  const [ingestTitle, setIngestTitle] = useState('Có chuyển động tại Camera Yoosee cổng');
  const [ingestDetail, setIngestDetail] = useState('Thay đổi 6.4% · ảnh chụp mẫu (xem thử)');
  const [previewSnapshot, setPreviewSnapshot] = useState<{ src: string; title: string; meta: string } | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraClock, setCameraClock] = useState('');

  useEffect(() => {
    if (!showCameraModal) return;
    const tick = () => setCameraClock(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [showCameraModal]);

  const rooms = useMemo(() => {
    const base: Array<{ id: string; short: string; glow: string; accent: string; image: string }> = [
      { id: 'Tất cả', short: 'Tất cả', glow: 'rgba(245,158,11,0.14)', accent: '#f59e0b', image: ALL_ROOMS_IMAGE },
      ...ROOM_PRESETS.map((r) => ({ id: r.id, short: r.short, glow: r.glow, accent: r.accent, image: r.image })),
    ];
    const known = new Set(base.map((r) => r.id));
    [...devices, ...cameras].forEach((item) => {
      if (item.room && !known.has(item.room)) {
        known.add(item.room);
        base.push({ id: item.room, short: item.room, glow: 'rgba(56,189,248,0.14)', accent: '#38bdf8', image: ALL_ROOMS_IMAGE });
      }
    });
    return base;
  }, [devices, cameras]);

  const roomCameras = useMemo(
    () => (selectedRoom === 'Tất cả' ? cameras : cameras.filter((c) => c.room === selectedRoom)),
    [cameras, selectedRoom]
  );

  const activeCamera = useMemo(
    () => cameras.find((c) => c.id === activeCameraId) ?? cameras[0] ?? null,
    [cameras, activeCameraId]
  );

  const uniqueRoomImages = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.image))),
    [rooms]
  );

  const activeRoomMeta = useMemo(
    () => rooms.find((r) => r.id === selectedRoom) ?? rooms[0],
    [rooms, selectedRoom]
  );

  const visibleDevices = useMemo(
    () => (selectedRoom === 'Tất cả' ? devices : devices.filter((d) => d.room === selectedRoom)),
    [devices, selectedRoom]
  );

  const pushEvent = useCallback((type: string, source: string, title: string, detail: string, snapshot = '', person = '') => {
    setEvents((prev) => [
      { id: nextEventId.current++, ts: nowIso(), type, source, title, detail, person, snapshot },
      ...prev,
    ].slice(0, 30));
  }, []);

  const performRefresh = useCallback((manual = false) => {
    if (!authenticated) return;
    if (manual) setRefreshing(true);
    window.setTimeout(() => {
      if (offlineSim) setBannerError('Mất kết nối tới máy chủ. Vui lòng kiểm tra mạng.');
      else {
        setBannerError('');
        setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
      }
      if (manual) setRefreshing(false);
    }, manual ? 200 : 0);
  }, [authenticated, offlineSim]);

  useEffect(() => {
    if (!authenticated) return;
    setBannerError(offlineSim ? 'Mất kết nối tới máy chủ. Vui lòng kiểm tra mạng.' : '');
  }, [offlineSim, authenticated]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (!passwordInput) { setLoginError('Vui lòng nhập mật khẩu.'); return; }
    if (offlineSim) { setLoginError('Mất kết nối tới máy chủ. Vui lòng thử lại.'); return; }
    setLoginBusy(true);
    try {
      const candidateHash = await hashPreviewPassword(passwordInput, previewSalt);
      if (!configuredHash) {
        if (passwordInput.length < 4) { setLoginError('Mật khẩu thử nghiệm cần ít nhất 4 ký tự.'); return; }
        setConfiguredHash(candidateHash);
        setPasswordInput('');
        setAuthenticated(true);
        setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
        return;
      }
      if (candidateHash !== configuredHash) { setLoginError('Mật khẩu không đúng.'); return; }
      setPasswordInput('');
      setAuthenticated(true);
      setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleToggleDevice = (id: string) => {
    if (offlineSim) { setBannerError('Mất kết nối khi gửi lệnh điều khiển.'); return; }
    setBannerError('');
    const ts = nowIso();
    setDevices((prev) =>
      prev.map((dev) => {
        if (dev.id !== id) return dev;
        const nextState: 'on' | 'off' = dev.state === 'on' ? 'off' : 'on';
        pushEvent(
          'device',
          dev.source === 'tuya' ? 'tuya' : 'web',
          `${nextState === 'on' ? 'Bật' : 'Tắt'} ${dev.name}`,
          `${dev.room} · ${dev.id}: ${dev.state} -> ${nextState}`
        );
        return { ...dev, state: nextState, updated: ts };
      })
    );
    setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
  };

  const openAddModal = () => {
    const defaultRoom = selectedRoom === 'Tất cả' ? 'Phòng ngủ' : selectedRoom;
    setAddName('');
    setAddRoom(defaultRoom);
    setAddKind(defaultRoom === 'Sân vườn' ? 'lamp_garden' : defaultRoom === 'Phòng tắm' ? 'washer' : 'light');
    setAddError('');
    setShowAddModal(true);
  };

  const handleSaveAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = addName.trim();
    const cleanRoom = addRoom.trim() || 'Phòng khách';
    if (!cleanName) { setAddError('Tên thiết bị không được để trống.'); return; }
    const newId = `dev_${Math.random().toString(16).slice(2, 8)}`;
    setDevices((prev) => [
      ...prev,
      { id: newId, name: cleanName, room: cleanRoom, kind: addKind, state: 'off', source: 'local', online: true, customName: true, updated: nowIso() },
    ]);
    pushEvent('device', 'web', `Thêm ${cleanName}`, `${cleanRoom} · loại ${addKind}`);
    setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
    setShowAddModal(false);
  };

  const handleOpenRename = (device: Device) => {
    setEditingDevice(device);
    setRenameName(device.name);
    setRenameRoom(device.room);
    setRenameKind(device.kind);
    setRenameError('');
  };

  const handleSaveRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    const cleanName = renameName.trim();
    const cleanRoom = renameRoom.trim() || editingDevice.room;
    if (!cleanName) { setRenameError('Tên thiết bị không được để trống.'); return; }
    setDevices((prev) =>
      prev.map((d) =>
        d.id === editingDevice.id
          ? { ...d, name: cleanName, room: cleanRoom, kind: renameKind, customName: true, updated: nowIso() }
          : d
      )
    );
    pushEvent('device', 'web', 'Cập nhật thiết bị', `${editingDevice.name} -> ${cleanName} · ${cleanRoom}`);
    setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
    setEditingDevice(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingDevice) return;
    setDevices((prev) => prev.filter((d) => d.id !== deletingDevice.id));
    if (deletingDevice.source === 'tuya') {
      setHiddenTuyaIds((prev) => (prev.includes(deletingDevice.id) ? prev : [...prev, deletingDevice.id]));
    }
    pushEvent('device', 'web', `Xóa ${deletingDevice.name}`, `${deletingDevice.room} · ${deletingDevice.id}`);
    setLastUpdated(`Cập nhật ${formatClock(new Date())}`);
    setDeletingDevice(null);
  };

  const syncSampleTuya = (hiddenOverride?: string[]) => {
    const blocked = new Set(hiddenOverride ?? hiddenTuyaIds);
    setDevices((prev) => {
      const byId = new Map(prev.map((d) => [d.id, d]));
      for (const sample of SAMPLE_TUYA_DEVICES) {
        if (blocked.has(sample.id)) continue;
        if (!byId.has(sample.id)) byId.set(sample.id, { ...sample, updated: nowIso() });
      }
      return Array.from(byId.values());
    });
  };

  const handleConnectTuyaPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tuyaUserCode.trim()) return;
    setTuyaConnected(true);
    syncSampleTuya();
    pushEvent('tuya', 'tuya', 'Đã kết nối tài khoản Tuya (xem thử)', `Đồng bộ ${SAMPLE_TUYA_DEVICES.length} thiết bị mẫu.`);
    setShowTuyaModal(false);
  };

  const handleRestoreHidden = () => {
    const count = hiddenTuyaIds.length;
    setHiddenTuyaIds([]);
    syncSampleTuya([]);
    pushEvent('tuya', 'web', 'Khôi phục thiết bị Tuya đã ẩn', `Đã mở khóa ${count} thiết bị.`);
  };

  const handleLogout = () => {
    setAuthenticated(false);
    setBannerError('');
    setLoginError('');
    setPasswordInput('');
    setShowTuyaModal(false);
  };

  const onCount = visibleDevices.filter((d) => d.state === 'on').length;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1e2836] pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-[#eef2f6]">Mô phỏng giao diện /home/</h1>
          <p className="mt-0.5 text-sm text-[#8b9bb0]">
            Chọn khu vực theo thanh icon tròn (bao gồm <strong>Phòng ngủ</strong>, <strong>Sân vườn</strong>), thêm thiết bị và đổi icon sản phẩm thật.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-[10px] border border-[#1e2836] bg-[#111720] p-1">
            <button
              type="button"
              onClick={() => setViewportMode('mobile')}
              className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                viewportMode === 'mobile' ? 'bg-[#1e2836] text-[#eef2f6]' : 'text-[#8b9bb0] hover:text-[#eef2f6]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Điện thoại
            </button>
            <button
              type="button"
              onClick={() => setViewportMode('desktop')}
              className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                viewportMode === 'desktop' ? 'bg-[#1e2836] text-[#eef2f6]' : 'text-[#8b9bb0] hover:text-[#eef2f6]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> Rộng
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOfflineSim((v) => !v)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              offlineSim
                ? 'border-[#f87171]/45 bg-[#f87171]/12 text-[#fecaca]'
                : 'border-[#1e2836] bg-[#111720] text-[#8b9bb0] hover:text-[#eef2f6]'
            }`}
          >
            {offlineSim ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            {offlineSim ? 'Đang giả lập mất mạng' : 'Giả lập mất mạng'}
          </button>
        </div>
      </div>

      {/* Main layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className={`min-w-0 ${viewportMode === 'mobile' ? 'lg:col-span-6 lg:flex lg:justify-center' : 'lg:col-span-8'}`}>
          <div
            className={`relative w-full overflow-hidden rounded-[22px] border border-[#1e2836] bg-[#090d12] ${
              viewportMode === 'mobile' ? 'mx-auto max-w-[396px]' : ''
            }`}
          >
            <div className="relative z-20 flex items-center justify-between gap-2 border-b border-[#1e2836] bg-[#0e141c] px-4 py-2.5 text-xs text-[#8b9bb0]">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[#5d6c80]" />
                <span className="truncate">http://&lt;IP_VPS&gt;/home/</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-[#8b9bb0]">
                {authenticated ? (offlineSim ? 'SSE lỗi' : 'SSE trực tiếp') : 'Khách'}
              </span>
            </div>

            {authenticated && (
              <div className="pointer-events-none absolute inset-0 top-[38px] z-0 overflow-hidden" aria-hidden="true">
                {uniqueRoomImages.map((src) => (
                  <img
                    key={src}
                    src={src}
                    alt=""
                    className={`absolute -inset-5 h-[calc(100%+40px)] w-[calc(100%+40px)] scale-105 object-cover blur-2xl saturate-110 transition-opacity duration-500 ${
                      activeRoomMeta.image === src ? 'opacity-30' : 'opacity-0'
                    }`}
                  />
                ))}
                <div className="absolute inset-0 bg-gradient-to-b from-[#090d12]/45 via-[#090d12]/78 to-[#090d12]/96" />
              </div>
            )}

            {!authenticated ? (
              <div className="px-5 py-11">
                <div className="mx-auto max-w-[348px] rounded-[20px] border border-[#1e2836] bg-gradient-to-b from-[#131a24] to-[#111720] p-7">
                  <div className="mb-4 inline-flex h-[52px] w-[52px] items-center justify-center rounded-[14px] border border-[#f59e0b]/30 bg-gradient-to-br from-[#f59e0b]/20 to-[#f59e0b]/5 text-[#f59e0b]">
                    <SmartHomeEmblem size={26} />
                  </div>
                  <h2 className="text-[22px] font-bold tracking-tight text-[#eef2f6]">Quản Gia Nhà</h2>
                  <p className="mt-1.5 text-sm text-[#8b9bb0]">
                    {configuredHash
                      ? 'Nhập lại mật khẩu thử nghiệm bạn vừa đặt để đăng nhập.'
                      : 'Tạo mật khẩu thử nghiệm để xem điều khiển theo phòng và icon sản phẩm thật.'}
                  </p>
                  <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                    <div>
                      <label htmlFor="sim-password" className="mb-2 block text-xs font-semibold text-[#8b9bb0]">
                        {configuredHash ? 'Mật khẩu truy cập' : 'Mật khẩu thử nghiệm'}
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[#5d6c80]" />
                        <input
                          id="sim-password"
                          type={showPassword ? 'text' : 'password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder={configuredHash ? 'Nhập mật khẩu' : 'Ví dụ: nha12345'}
                          className="min-h-[50px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] pl-11 pr-12 text-base text-[#eef2f6] placeholder-[#5d6c80] focus:border-[#f59e0b] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          className="absolute right-1 flex h-10 w-10 items-center justify-center rounded-lg text-[#8b9bb0] hover:text-[#eef2f6]"
                        >
                          {showPassword ? <EyeOff className="h-[19px] w-[19px]" /> : <Eye className="h-[19px] w-[19px]" />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loginBusy}
                      className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[11px] bg-[#f59e0b] px-4 text-sm font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
                    >
                      <LogIn className="h-[18px] w-[18px]" />
                      <span>{loginBusy ? 'Đang kiểm tra...' : configuredHash ? 'Đăng nhập' : 'Đặt mật khẩu & vào thử'}</span>
                    </button>
                  </form>
                  {loginError && (
                    <div role="alert" className="mt-3.5 flex items-center gap-2 rounded-[11px] border border-[#f87171]/35 bg-[#f87171]/12 px-3 py-2.5 text-xs text-[#fecaca]">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" />
                      <span>{loginError}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="relative z-10 px-4 pb-6">
                {/* Header */}
                <div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-white/10">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#f59e0b]/28 bg-gradient-to-br from-[#f59e0b]/20 to-[#f59e0b]/5 text-[#f59e0b]">
                      <SmartHomeEmblem size={19} />
                    </span>
                    <span className="truncate text-base font-bold text-[#eef2f6]">Quản Gia Nhà</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={openAddModal}
                      className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-[#1e2836] bg-[#111720] px-2.5 text-xs font-semibold text-[#eef2f6] hover:bg-[#182230]"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#f59e0b]" />
                      {viewportMode === 'desktop' && <span>Thêm</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCameraModal(true)}
                      aria-label="Xem trực tiếp camera"
                      className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-[#1e2836] bg-[#111720] px-2.5 text-xs font-semibold text-[#eef2f6] hover:bg-[#182230]"
                    >
                      <Video className="h-3.5 w-3.5 text-[#34d399]" />
                      {viewportMode === 'desktop' && <span>Camera</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTuyaModal(true)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-semibold whitespace-nowrap ${
                        tuyaConnected ? 'border-[#34d399]/35 bg-[#111720] text-[#a7f3d0]' : 'border-[#1e2836] bg-[#111720] text-[#eef2f6] hover:bg-[#182230]'
                      }`}
                    >
                      <Cloud className={`h-3.5 w-3.5 ${tuyaConnected ? 'text-[#34d399]' : 'text-[#8b9bb0]'}`} />
                      <span>{tuyaConnected ? 'Tuya · Đã nối' : 'Tuya'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => performRefresh(true)}
                      aria-label="Làm mới trạng thái"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#1e2836] bg-[#111720] text-[#8b9bb0] hover:bg-[#182230] hover:text-[#eef2f6]"
                    >
                      <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      aria-label="Đăng xuất"
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-[#1e2836] bg-[#111720] text-xs font-semibold text-[#eef2f6] hover:bg-[#182230] ${
                        viewportMode === 'mobile' ? 'w-9 px-0' : 'px-2.5'
                      }`}
                    >
                      <LogOut className="h-4 w-4 text-[#8b9bb0]" />
                      {viewportMode === 'desktop' && <span>Thoát</span>}
                    </button>
                  </div>
                </div>

                {bannerError && (
                  <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-[11px] border border-[#f87171]/35 bg-[#f87171]/12 px-3 py-2 text-xs text-[#fecaca]">
                    <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" />{bannerError}</span>
                    <button type="button" onClick={() => performRefresh(true)} className="shrink-0 rounded-[8px] border border-[#f87171]/40 px-2 py-1 font-semibold">Thử lại</button>
                  </div>
                )}

                {/* Circular room switcher row matching reference */}
                <nav aria-label="Chọn khu vực" className="flex items-start gap-2.5 overflow-x-auto pt-4 pb-2">
                  {rooms.map((room) => {
                    const active = room.id === selectedRoom;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => setSelectedRoom(room.id)}
                        aria-pressed={active}
                        aria-label={room.id}
                        className="flex min-w-[54px] shrink-0 flex-col items-center gap-1.5"
                      >
                        <span
                          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-all ${
                            active
                              ? 'border-white bg-white text-[#0b111a]'
                              : 'border-[#243244] bg-[#17212e] text-[#a6b5c8] hover:border-[#34475f] hover:text-[#eef2f6]'
                          }`}
                        >
                          <RoomIconGlyph roomId={room.id} className="h-5 w-5" />
                        </span>
                        <span className={`max-w-[64px] truncate text-[11px] font-semibold ${active ? 'text-[#eef2f6]' : 'text-[#8b9bb0]'}`}>
                          {room.short}
                        </span>
                      </button>
                    );
                  })}
                </nav>

                {/* Room hero photo banner */}
                <section
                  aria-live="polite"
                  className="relative mt-2 flex min-h-[176px] flex-wrap items-end justify-between gap-3 overflow-hidden rounded-[20px] border border-white/12 bg-[#111720] p-4 shadow-[0_18px_40px_-22px_rgba(0,0,0,0.75)]"
                >
                  {uniqueRoomImages.map((src) => (
                    <img
                      key={src}
                      src={src}
                      alt=""
                      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                        activeRoomMeta.image === src ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  ))}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(9,13,18,0.12)_0%,rgba(9,13,18,0.42)_48%,rgba(9,13,18,0.88)_100%)]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(9,13,18,0.58)_0%,rgba(9,13,18,0.1)_62%)]"
                  />
                  <div className="relative z-10 flex min-w-0 items-center gap-3.5">
                    <div
                      style={{ color: activeRoomMeta.accent }}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-white/20 bg-[#090d12]/55 backdrop-blur-md"
                    >
                      <RoomIconGlyph roomId={activeRoomMeta.id} className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)]">
                        {activeRoomMeta.id === 'Tất cả' ? 'Tất cả khu vực' : activeRoomMeta.id}
                      </h2>
                      <p className="text-xs text-[#eef2f6]/85 tabular-nums drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)]">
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
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-white/22 bg-[#090d12]/60 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:border-white/35 hover:bg-[#0f1722]/80"
                      >
                        <Video className="h-3.5 w-3.5" />
                        {roomCameras.length > 1 ? `Xem ${roomCameras.length} camera` : 'Xem camera'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openAddModal}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-white/22 bg-[#090d12]/60 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:border-white/35 hover:bg-[#0f1722]/80"
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm thiết bị
                    </button>
                  </div>
                </section>

                {/* Realtime strip */}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[#1e2836] pb-3 text-[11.5px] text-[#8b9bb0] tabular-nums">
                  <span className={`inline-flex items-center gap-1.5 ${!offlineSim ? 'text-[#a7f3d0]' : 'text-[#fecaca]'}`}>
                    <Radio className={`h-3.5 w-3.5 ${!offlineSim ? 'text-[#34d399]' : 'text-[#f87171]'}`} />
                    {!offlineSim ? 'Trực tiếp' : 'Đang kết nối lại...'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#5d6c80]" />
                    {lastUpdated}
                  </span>
                </div>

                {/* Devices */}
                <div className="mt-4 mb-2.5 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#eef2f6]">Thiết bị</h3>
                  <span className="text-xs text-[#8b9bb0] tabular-nums">{visibleDevices.length} thiết bị</span>
                </div>

                {visibleDevices.length === 0 ? (
                  <div className="rounded-[16px] border border-[#1e2836] bg-[#111720] px-4 py-8 text-center text-xs text-[#8b9bb0]">
                    Chưa có thiết bị nào trong {selectedRoom}. Bấm <strong>Thêm thiết bị</strong> để tạo mới.
                  </div>
                ) : (
                  <div className={`grid gap-3 ${viewportMode === 'mobile' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    {visibleDevices.map((device) => {
                      const isOn = device.state === 'on';
                      const meta = getKindMeta(device.kind);
                      return (
                        <article
                          key={device.id}
                          style={isOn ? { background: `linear-gradient(145deg, ${meta.softBg}, #111720 64%)`, borderColor: meta.border } : undefined}
                          className={`flex flex-col gap-3.5 rounded-[18px] border p-4 transition-colors ${
                            isOn ? '' : 'border-[#1e2836] bg-[#111720] hover:border-[#2c3a4e] hover:bg-[#151d28]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex min-w-0 items-center gap-3">
                              <div
                                style={isOn ? { borderColor: meta.border } : undefined}
                                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[15px] border ${
                                  isOn ? 'bg-[#090d12]/45' : 'border-[#1e2836] bg-[#141d28]'
                                }`}
                              >
                                <DeviceProductIcon kind={device.kind} isOn={isOn} size={42} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate text-[15.5px] font-bold text-[#eef2f6]">{device.name}</div>
                                <div className="mt-0.5 truncate text-xs text-[#8b9bb0]">
                                  {device.room} · {device.source === 'tuya' ? 'Tuya' : meta.label}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isOn}
                              aria-label={`${isOn ? 'Tắt' : 'Bật'} ${device.name}`}
                              onClick={() => handleToggleDevice(device.id)}
                              className="flex min-h-[44px] min-w-[58px] shrink-0 items-center justify-center"
                            >
                              <span
                                style={isOn ? { backgroundColor: meta.accent, borderColor: meta.accent } : undefined}
                                className={`relative h-[32px] w-[56px] rounded-full border transition-colors ${
                                  isOn ? '' : 'border-[#2e3d52] bg-[#222d3d]'
                                }`}
                              >
                                <span
                                  style={isOn ? { color: meta.accent } : undefined}
                                  className={`absolute left-[3px] top-[3px] flex h-6 w-6 items-center justify-center rounded-full transition-transform duration-200 ${
                                    isOn ? 'translate-x-6 bg-[#090d12]' : 'translate-x-0 bg-[#cbd5e1] text-[#090d12]'
                                  }`}
                                >
                                  {isOn ? <span className="h-2.5 w-[2px] rounded-full bg-current" /> : <span className="h-2.5 w-2.5 rounded-full border-[1.75px] border-current" />}
                                </span>
                              </span>
                            </button>
                          </div>

                          <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
                            <span style={isOn ? { color: meta.accent } : undefined} className={`inline-flex items-center gap-1.5 text-xs font-semibold ${isOn ? '' : 'text-[#8b9bb0]'}`}>
                              <Power className="h-3.5 w-3.5" />
                              {isOn ? 'Đang bật' : 'Đang tắt'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenRename(device)}
                                aria-label={`Chỉnh sửa ${device.name}`}
                                title="Đổi tên / icon"
                                className="flex h-8 w-8 items-center justify-center rounded-[9px] text-[#5d6c80] hover:bg-[#1b2533] hover:text-[#eef2f6]"
                              >
                                <Pencil className="h-[15px] w-[15px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingDevice(device)}
                                aria-label={`Xóa ${device.name}`}
                                title="Xóa thiết bị"
                                className="flex h-8 w-8 items-center justify-center rounded-[9px] text-[#5d6c80] hover:bg-[#f87171]/15 hover:text-[#f87171]"
                              >
                                <Trash2 className="h-[15px] w-[15px]" />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Events */}
                <div className="mt-6 mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[#8b9bb0]" />
                    <h3 className="text-sm font-bold text-[#eef2f6]">Hoạt động gần nhất</h3>
                  </div>
                  {events.length > 0 && <span className="text-xs text-[#8b9bb0] tabular-nums">{events.length} mục</span>}
                </div>
                <div className="overflow-hidden rounded-[16px] border border-[#1e2836] bg-[#111720]">
                  {events.length === 0 ? (
                    <div className="px-4 py-7 text-center text-xs text-[#8b9bb0]">Chưa có sự kiện nào. Thử bật/tắt, thêm hoặc chỉnh icon thiết bị.</div>
                  ) : (
                    <div className="divide-y divide-[#1e2836]">
                      {events.map((ev) => (
                        <div key={ev.id} className="flex items-start gap-3 px-4 py-3">
                          <EventIconBadge ev={ev} />
                          <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#eef2f6]">{ev.title}</p>
                              <p className="mt-0.5 text-xs text-[#8b9bb0]">{[ev.type, ev.source, ev.person, ev.detail].filter(Boolean).join(' · ')}</p>
                              {ev.snapshot && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewSnapshot({
                                      src: ev.snapshot,
                                      title: ev.title,
                                      meta: [ev.source, ev.person, ev.detail, formatShortTime(ev.ts)].filter(Boolean).join(' · '),
                                    })
                                  }
                                  className="mt-2 block overflow-hidden rounded-[10px] border border-[#2c3a4e] bg-[#090d12] transition-transform hover:scale-[1.015] hover:border-[#f59e0b]"
                                  aria-label={`Xem ảnh chụp ${ev.title}`}
                                >
                                  <img src={ev.snapshot} alt={ev.title} className="h-[80px] w-[142px] object-cover" />
                                </button>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-[#8b9bb0] tabular-nums">{formatShortTime(ev.ts)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right rail */}
        <aside className={`space-y-4 ${viewportMode === 'mobile' ? 'lg:col-span-6' : 'lg:col-span-4'}`}>
          <div className="rounded-[16px] border border-[#1e2836] bg-[#111720] p-5">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#f59e0b]" />
              <h2 className="text-sm font-bold text-[#eef2f6]">Kiến trúc &amp; thiết bị</h2>
            </div>
            <dl className="mt-3 divide-y divide-[#1e2836] text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="inline-flex items-center gap-2 text-[#8b9bb0]"><Cloud className="h-3.5 w-3.5 text-[#5d6c80]" />SDK</dt>
                <dd className="font-mono text-xs text-[#eef2f6]">tuya-device-sharing-sdk</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="inline-flex items-center gap-2 text-[#8b9bb0]"><Radio className="h-3.5 w-3.5 text-[#5d6c80]" />Realtime</dt>
                <dd className="text-xs text-[#eef2f6]">MQTT → SSE /api/stream</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="inline-flex items-center gap-2 text-[#8b9bb0]"><Database className="h-3.5 w-3.5 text-[#5d6c80]" />Khu vực</dt>
                <dd className="text-xs text-[#eef2f6]">Khách · Bếp · Tắm · Ngủ · Vườn</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="inline-flex items-center gap-2 text-[#8b9bb0]"><ShieldCheck className="h-3.5 w-3.5 text-[#5d6c80]" />Icon sản phẩm</dt>
                <dd className="text-xs text-[#eef2f6]">10 loại SVG sắc nét</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="inline-flex items-center gap-2 text-[#8b9bb0]"><KeyRound className="h-3.5 w-3.5 text-[#5d6c80]" />Thao tác</dt>
                <dd className="text-xs text-[#eef2f6]">Thêm · Đổi tên/icon · Xóa</dd>
              </div>
            </dl>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!authenticated) return;
              if (offlineSim) { setBannerError('Mất kết nối khi gửi sự kiện ingest.'); return; }
              const gardenImg = ROOM_PRESETS.find((r) => r.id === 'Sân vườn')?.image ?? ALL_ROOMS_IMAGE;
              pushEvent('camera', 'Camera Yoosee cổng', ingestTitle.trim() || 'Có khách đến', ingestDetail.trim(), gardenImg, 'Khách / Chưa nhận diện');
            }}
            className="rounded-[16px] border border-[#1e2836] bg-[#111720] p-5"
          >
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#38bdf8]" />
              <h2 className="text-sm font-bold text-[#eef2f6]">Thử báo khách từ Camera Yoosee</h2>
            </div>
            <div className="mt-3 space-y-3">
              <input value={ingestTitle} onChange={(e) => setIngestTitle(e.target.value)} className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              <input value={ingestDetail} onChange={(e) => setIngestDetail(e.target.value)} className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              <button
                type="submit"
                disabled={!authenticated}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#1e2836] bg-[#17202c] px-4 text-xs font-semibold text-[#eef2f6] hover:bg-[#1e293b] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {authenticated ? 'Gửi báo khách kèm ảnh mẫu' : 'Đăng nhập bản xem thử trước'}
              </button>
            </div>
          </form>

          <div className="rounded-[16px] border border-[#1e2836] bg-[#111720] p-5">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-[#8b9bb0]" />
              <h2 className="text-sm font-bold text-[#eef2f6]">API Endpoints</h2>
            </div>
            <ul className="mt-3 space-y-1.5 font-mono text-[11.5px] text-[#8b9bb0]">
              <li><span className="text-[#f59e0b]">POST</span> /api/devices/add · thêm thiết bị</li>
              <li><span className="text-[#f59e0b]">POST</span> /api/devices/rename · tên/phòng/icon</li>
              <li><span className="text-[#f59e0b]">POST</span> /api/devices/delete · xóa/ẩn</li>
              <li><span className="text-[#f59e0b]">POST</span> /api/devices/set · bật/tắt</li>
              <li><span className="text-[#34d399]">GET</span>  /api/stream · SSE realtime</li>
              <li><span className="text-[#34d399]">GET</span>  /api/tuya/status · trạng thái SDK</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Add Device Modal */}
      {showAddModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setShowAddModal(false)}>
          <div className="max-h-[90dvh] w-full max-w-[470px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#eef2f6]">Thêm thiết bị thông minh</h2>
              <button type="button" onClick={() => setShowAddModal(false)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSaveAdd} className="space-y-4">
              <div>
                <label htmlFor="sim-add-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Tên thiết bị</label>
                <input id="sim-add-name" value={addName} onChange={(e) => setAddName(e.target.value)} maxLength={80} placeholder="Ví dụ: Máy giặt ban công" className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              </div>
              <div>
                <label htmlFor="sim-add-room" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Khu vực</label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {ROOM_PRESETS.map((r) => (
                    <button key={r.id} type="button" onClick={() => setAddRoom(r.id)} className={`rounded-[9px] border px-2.5 py-1 text-xs font-semibold ${addRoom === r.id ? 'border-white bg-white text-[#090d12]' : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'}`}>
                      {r.id}
                    </button>
                  ))}
                </div>
                <input id="sim-add-room" value={addRoom} onChange={(e) => setAddRoom(e.target.value)} maxLength={60} className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Chọn biểu tượng sản phẩm</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {DEVICE_KINDS.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setAddKind(k.id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-[12px] border p-2.5 text-[11px] font-semibold ${
                        addKind === k.id ? 'border-[#f59e0b] bg-[#f59e0b]/12 text-[#eef2f6]' : 'border-[#1e2836] bg-[#0d131b] text-[#8b9bb0]'
                      }`}
                    >
                      <DeviceProductIcon kind={k.id} isOn={addKind === k.id} size={34} />
                      <span className="text-center">{k.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              {addError && <p className="text-xs text-[#fecaca]">{addError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="min-h-[42px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]">Hủy</button>
                <button type="submit" className="min-h-[42px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]">Thêm thiết bị</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename / Edit Modal */}
      {editingDevice && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setEditingDevice(null)}>
          <div className="max-h-[90dvh] w-full max-w-[470px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#eef2f6]">Chỉnh sửa thiết bị</h2>
              <button type="button" onClick={() => setEditingDevice(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSaveRename} className="space-y-4">
              <div>
                <label htmlFor="sim-rename-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Tên thiết bị</label>
                <input id="sim-rename-name" value={renameName} onChange={(e) => setRenameName(e.target.value)} maxLength={80} className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              </div>
              <div>
                <label htmlFor="sim-rename-room" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Khu vực</label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {ROOM_PRESETS.map((r) => (
                    <button key={r.id} type="button" onClick={() => setRenameRoom(r.id)} className={`rounded-[9px] border px-2.5 py-1 text-xs font-semibold ${renameRoom === r.id ? 'border-white bg-white text-[#090d12]' : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0]'}`}>
                      {r.id}
                    </button>
                  ))}
                </div>
                <input id="sim-rename-room" value={renameRoom} onChange={(e) => setRenameRoom(e.target.value)} maxLength={60} className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">Biểu tượng sản phẩm</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {DEVICE_KINDS.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setRenameKind(k.id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-[12px] border p-2.5 text-[11px] font-semibold ${
                        renameKind === k.id ? 'border-[#f59e0b] bg-[#f59e0b]/12 text-[#eef2f6]' : 'border-[#1e2836] bg-[#0d131b] text-[#8b9bb0]'
                      }`}
                    >
                      <DeviceProductIcon kind={k.id} isOn={renameKind === k.id} size={34} />
                      <span className="text-center">{k.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              {renameError && <p className="text-xs text-[#fecaca]">{renameError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingDevice(null)} className="min-h-[42px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]">Hủy</button>
                <button type="submit" className="min-h-[42px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]">Lưu thay đổi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deletingDevice && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setDeletingDevice(null)}>
          <div className="w-full max-w-[420px] rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#eef2f6]">Xóa thiết bị</h2>
              <button type="button" onClick={() => setDeletingDevice(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-sm text-[#8b9bb0]">
              {deletingDevice.source === 'tuya'
                ? `Bạn có chắc muốn xóa "${deletingDevice.name}" khỏi giao diện? Thiết bị Tuya này sẽ được ẩn khỏi các lần đồng bộ sau (có thể khôi phục trong mục Tuya).`
                : `Bạn có chắc muốn xóa "${deletingDevice.name}" khỏi danh sách?`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDeletingDevice(null)} className="min-h-[42px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-4 text-xs font-semibold text-[#eef2f6]">Hủy</button>
              <button type="button" onClick={handleConfirmDelete} className="min-h-[42px] rounded-[10px] bg-[#dc2626] px-4 text-xs font-bold text-white hover:bg-[#ef4444]">Xóa thiết bị</button>
            </div>
          </div>
        </div>
      )}

      {/* Tuya Modal */}
      {showTuyaModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setShowTuyaModal(false)}>
          <div className="w-full max-w-[440px] rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#eef2f6]">Tuya Device Sharing SDK</h2>
              <button type="button" onClick={() => setShowTuyaModal(false)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
            </div>
            <p className="mb-4 rounded-[10px] border border-[#1e2836] bg-[#0e141c] px-3 py-2.5 text-xs text-[#8b9bb0]">
              Chế độ xem thử trình duyệt: dùng thiết bị mẫu để kiểm tra luồng UI. Khi chạy trên VPS với <span className="font-mono text-[#eef2f6]">tuya_bridge.py</span>, mã QR thật và MQTT Tuya sẽ hoạt động trực tiếp.
            </p>
            {tuyaConnected ? (
              <div className="space-y-4">
                <dl className="overflow-hidden rounded-[11px] border border-[#1e2836] text-xs">
                  <div className="flex justify-between border-b border-[#1e2836] px-3.5 py-2.5"><dt className="text-[#8b9bb0]">Trạng thái</dt><dd className="font-semibold text-[#34d399]">Đã kết nối (mô phỏng)</dd></div>
                  <div className="flex justify-between border-b border-[#1e2836] px-3.5 py-2.5"><dt className="text-[#8b9bb0]">User Code</dt><dd className="font-mono text-[#eef2f6]">{tuyaUserCode || 'demo'}</dd></div>
                  <div className="flex justify-between px-3.5 py-2.5"><dt className="text-[#8b9bb0]">Thiết bị đã ẩn</dt><dd className="font-mono text-[#eef2f6]">{hiddenTuyaIds.length}</dd></div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { syncSampleTuya(); pushEvent('tuya', 'tuya', 'Đồng bộ Tuya (xem thử)', 'Đã cập nhật thiết bị mẫu.'); }} className="min-h-[42px] flex-1 rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12]">Đồng bộ ngay</button>
                  {hiddenTuyaIds.length > 0 && (
                    <button type="button" onClick={handleRestoreHidden} className="min-h-[42px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3.5 text-xs font-semibold text-[#eef2f6]">Hiện lại đã ẩn ({hiddenTuyaIds.length})</button>
                  )}
                  <button type="button" onClick={() => { setTuyaConnected(false); pushEvent('tuya', 'tuya', 'Đã ngắt kết nối Tuya (xem thử)', 'Đã xóa phiên mẫu.'); }} className="min-h-[42px] rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3.5 text-xs font-semibold text-[#fecaca]">Ngắt kết nối</button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConnectTuyaPreview} className="space-y-4">
                <div>
                  <label htmlFor="sim-tuya-code" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">User Code Tuya / Smart Life</label>
                  <input id="sim-tuya-code" value={tuyaUserCode} onChange={(e) => setTuyaUserCode(e.target.value)} placeholder="Ví dụ: AbC1234" required className="min-h-[46px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
                </div>
                <button type="submit" className="min-h-[46px] w-full rounded-[11px] bg-[#f59e0b] px-4 text-sm font-bold text-[#090d12] hover:bg-[#fbbf24]">Kết nối &amp; nạp thiết bị Tuya mẫu</button>
              </form>
            )}
          </div>
        </div>
      )}

      {previewSnapshot && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={() => setPreviewSnapshot(null)}>
          <div className="max-h-[90dvh] w-full max-w-[640px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="truncate text-base font-bold text-[#eef2f6]">{previewSnapshot.title}</h2>
              <button type="button" onClick={() => setPreviewSnapshot(null)} aria-label="Đóng ảnh" className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
            </div>
            <img src={previewSnapshot.src} alt={previewSnapshot.title} className="max-h-[68dvh] w-full rounded-[12px] border border-[#1e2836] bg-[#090d12] object-contain" />
            {previewSnapshot.meta && <p className="mt-2.5 text-xs text-[#8b9bb0]">{previewSnapshot.meta}</p>}
          </div>
        </div>
      )}

      {showCameraModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={() => { setShowCameraModal(false); setShowCameraForm(false); }}>
          <div className="max-h-[90dvh] w-full max-w-[740px] overflow-y-auto rounded-[18px] border border-[#2c3a4e] bg-[#111720] p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="truncate text-base font-bold text-[#eef2f6]">
                {showCameraForm ? (editingCamera ? 'Chỉnh sửa camera' : 'Thêm camera mới') : (activeCamera ? `${activeCamera.name} (xem thử)` : 'Quản lý camera')}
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
                <button type="button" onClick={() => { setShowCameraModal(false); setShowCameraForm(false); }} aria-label="Đóng camera" className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b9bb0] hover:bg-[#1b2533]"><X className="h-4 w-4" /></button>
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
                    setCameras((prev) => prev.map((c) => (c.id === editingCamera.id ? { ...c, name: cleanName, room: cleanRoom, brand: camBrand } : c)));
                    setActiveCameraId(editingCamera.id);
                    pushEvent('camera', cleanName, `Cập nhật camera ${cleanName}`, `Khu vực: ${cleanRoom} · Hãng: ${camBrand}`);
                  } else {
                    let nextId = slugifyCameraId(camIdInput.trim() || cleanName);
                    if (cameras.some((c) => c.id === nextId)) {
                      nextId = `${nextId}_${Date.now().toString(36).slice(-3)}`;
                    }
                    const created: CameraItem = { id: nextId, name: cleanName, room: cleanRoom, brand: camBrand, online: false };
                    setCameras((prev) => [...prev, created]);
                    setActiveCameraId(nextId);
                    pushEvent('camera', cleanName, `Thêm camera ${cleanName}`, `Khu vực: ${cleanRoom} · Hãng: ${camBrand} · CAMERA_ID=${nextId}`);
                  }
                  setShowCameraForm(false);
                }}
                className="space-y-3.5"
              >
                <div>
                  <label htmlFor="sim-cam-name" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">Tên camera</label>
                  <input id="sim-cam-name" value={camName} onChange={(e) => setCamName(e.target.value)} maxLength={80} placeholder="Ví dụ: Camera phòng khách" className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="sim-cam-room" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">Khu vực</label>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {ROOM_PRESETS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setCamRoom(r.id)}
                        className={`rounded-[8px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          camRoom.trim() === r.id ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fcd34d]' : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0] hover:text-[#eef2f6]'
                        }`}
                      >
                        {r.id}
                      </button>
                    ))}
                  </div>
                  <input id="sim-cam-room" value={camRoom} onChange={(e) => setCamRoom(e.target.value)} maxLength={60} placeholder="Hoặc nhập tên khu vực khác" className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="sim-cam-brand" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">Hãng camera</label>
                  <select id="sim-cam-brand" value={camBrand} onChange={(e) => setCamBrand(e.target.value)} className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-sm text-[#eef2f6] focus:border-[#f59e0b] focus:outline-none">
                    {CAMERA_BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="sim-cam-id" className="mb-1 block text-xs font-semibold text-[#8b9bb0]">Mã camera (CAMERA_ID, tùy chọn)</label>
                  <input id="sim-cam-id" value={camIdInput} onChange={(e) => setCamIdInput(e.target.value)} disabled={!!editingCamera} maxLength={48} placeholder="Tự tạo nếu để trống, ví dụ: cam_khach" className="min-h-[42px] w-full rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 font-mono text-sm text-[#eef2f6] disabled:opacity-60 focus:border-[#f59e0b] focus:outline-none" />
                  <p className="mt-1.5 text-[11px] text-[#8b9bb0]">Link RTSP và mật khẩu chỉ lưu trong <code className="text-[#eef2f6]">camera_agent.env</code> trên máy LAN nhà bạn, không lưu trên VPS.</p>
                </div>
                {camError && <p className="rounded-[9px] border border-[#f87171]/40 bg-[#f87171]/12 px-3 py-2 text-xs text-[#fecaca]">{camError}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setShowCameraForm(false)} className="min-h-[38px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3.5 text-xs font-semibold text-[#eef2f6]">Hủy</button>
                  <button type="submit" className="min-h-[38px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]">{editingCamera ? 'Lưu thay đổi' : 'Thêm camera'}</button>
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
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-semibold transition-colors ${
                          isCur ? 'border-[#f59e0b]/55 bg-[#f59e0b]/15 text-[#eef2f6]' : 'border-[#1e2836] bg-[#151d28] text-[#8b9bb0] hover:text-[#eef2f6]'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${cam.online ? 'bg-[#34d399]' : 'bg-[#5d6c80]'}`} />
                        <span>{cam.name}</span>
                        <span className={`text-[11px] font-normal ${isCur ? 'text-[#fcd34d]' : 'text-[#5d6c80]'}`}>{cam.room}</span>
                      </button>
                    );
                  })}
                </div>

                {activeCamera ? (
                  <>
                    <div className="relative aspect-video w-full overflow-hidden rounded-[14px] border border-[#1e2836] bg-[#070a0f]">
                      <img
                        src={ROOM_PRESETS.find((r) => r.id === activeCamera.room)?.image ?? ALL_ROOMS_IMAGE}
                        alt={`Khung hình xem thử ${activeCamera.name}`}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute right-3 bottom-3 rounded-md bg-black/65 px-2 py-1 font-mono text-[11px] text-[#eef2f6] backdrop-blur-sm">
                        {cameraClock} · {activeCamera.room} · Mô phỏng
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8b9bb0]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${activeCamera.online ? 'bg-[#34d399]' : 'bg-[#5d6c80]'}`} />
                        {activeCamera.online ? 'Đang phát mẫu trực tiếp' : 'Chưa kết nối camera_agent.py (mô phỏng)'}
                      </span>
                      <div className="flex flex-wrap gap-2">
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
                          className="min-h-[36px] rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3 text-xs font-semibold text-[#eef2f6]"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCameras((prev) => prev.filter((c) => c.id !== activeCamera.id));
                            pushEvent('camera', activeCamera.name, `Đã xóa camera ${activeCamera.name}`, `Khu vực: ${activeCamera.room}`);
                          }}
                          className="min-h-[36px] rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3 text-xs font-semibold text-[#fecaca]"
                        >
                          Xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const camImg = ROOM_PRESETS.find((r) => r.id === activeCamera.room)?.image ?? ALL_ROOMS_IMAGE;
                            pushEvent('camera', activeCamera.name, `Chụp trực tiếp từ ${activeCamera.name}`, `Khu vực: ${activeCamera.room} (xem thử)`, camImg, 'Chụp từ web');
                            setShowCameraModal(false);
                          }}
                          className="min-h-[36px] rounded-[10px] bg-[#f59e0b] px-3.5 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
                        >
                          Chụp &amp; lưu ảnh
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#1e2836] bg-[#151d28] px-3 py-2 text-[11.5px] text-[#8b9bb0]">
                      <span>Khu vực: <strong className="text-[#eef2f6]">{activeCamera.room}</strong> · Hãng: <strong className="text-[#eef2f6]">{activeCamera.brand}</strong></span>
                      <span>
                        Trong <code className="rounded bg-[#090d12] px-1.5 py-0.5 text-[#eef2f6]">camera_agent.env</code>:{' '}
                        <code className="rounded bg-[#090d12] px-1.5 py-0.5 text-[#fcd34d]">CAMERA_ID=&quot;{activeCamera.id}&quot;</code>
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="rounded-[14px] border border-dashed border-[#2c3a4e] bg-[#090d12] px-4 py-10 text-center text-xs text-[#8b9bb0]">
                    Chưa có camera nào. Bấm <strong>Thêm camera</strong> để khai báo theo từng khu vực.
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
