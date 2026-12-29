import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bath,
  BedDouble,
  Bluetooth,
  Briefcase,
  Car,
  Check,
  ChefHat,
  Cloud,
  Cpu,
  Download,
  Home,
  Layers,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Sofa,
  Sparkles,
  Sun,
  Trash2,
  TreePine,
  Tv,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  onAuthStateChanged,
  OperationType,
  signInWithPopup,
  signOut,
  type User,
} from './firebase';
import {
  ALL_ROOMS_IMAGE,
  DEVICE_KINDS,
  DeviceProductIcon,
  ROOM_PRESETS,
  type DeviceKind,
  getKindMeta,
} from './components/DeviceIcon';
import Esp32PairingModal, { type ProvisionCompletePayload } from './components/Esp32PairingModal';
import { OfflineIndicator } from './components/OfflineIndicator';

interface Device {
  id: string;
  name: string;
  room: string;
  kind: DeviceKind;
  state: 'on' | 'off';
  source: 'firebase' | 'esp32' | 'local' | 'tuya';
  online: boolean;
  gpioPin?: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type RoomIconKey =
  | 'home'
  | 'sofa'
  | 'chef'
  | 'bath'
  | 'bed'
  | 'garden'
  | 'sun'
  | 'work'
  | 'car'
  | 'tv'
  | 'layers';
type RoomImageKey = 'all' | 'living' | 'kitchen' | 'bathroom' | 'bedroom' | 'garden';
type SettingsTab = 'general' | 'rooms' | 'hardware';

type LedMode = 'relay_any' | 'relay_1' | 'relay_2' | 'relay_3' | 'relay_4' | 'wifi' | 'pulse' | 'off';

const VALID_LED_MODES = new Set<LedMode>([
  'relay_any',
  'relay_1',
  'relay_2',
  'relay_3',
  'relay_4',
  'wifi',
  'pulse',
  'off',
]);

interface HardwareNode {
  nodeId: string;
  board: string;
  connected: boolean;
  ip: string;
  ssid: string;
  r1Pin: number;
  r2Pin: number;
  r3Pin: number;
  r4Pin: number;
  r1Id: string;
  r2Id: string;
  r3Id: string;
  r4Id: string;
  r1Low: boolean;
  r2Low: boolean;
  r3Low: boolean;
  r4Low: boolean;
  t1Pin: number;
  t2Pin: number;
  t3Pin: number;
  t1Rel: number;
  t2Rel: number;
  t3Rel: number;
  t1Hi: boolean;
  t2Hi: boolean;
  t3Hi: boolean;
  irRx: number;
  irTx: number;
  rfRx: number;
  rfTx: number;
  ledMode: LedMode;
  applyRev: number;
  updatedAtMs: number;
}

const HW_ONLINE_TIMEOUT_MS = 30000;

function isHardwareOnline(node: HardwareNode | null | undefined, nowMs: number): boolean {
  if (!node || !node.connected || !node.updatedAtMs) return false;
  return nowMs - node.updatedAtMs < HW_ONLINE_TIMEOUT_MS;
}

function formatHeartbeatAgo(updatedAtMs: number, nowMs: number): string {
  if (!updatedAtMs) return 'chưa rõ';
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSec < 3) return 'vừa xong';
  if (diffSec < 60) return `${diffSec}s trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} giờ trước`;
}

const SAFE_C3_GPIOS = [0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21] as const;

const FIXED_CHANNEL_DEFS = [
  { id: 'k1', defaultName: 'Nút 1', slot: 1 as const },
  { id: 'k2', defaultName: 'Nút 2', slot: 2 as const },
  { id: 'k3', defaultName: 'Nút 3', slot: 3 as const },
  { id: 'k4', defaultName: 'Nút 4', slot: 4 as const },
] as const;

function getFixedChannelSlot(id: string): 1 | 2 | 3 | 4 | null {
  const found = FIXED_CHANNEL_DEFS.find((c) => c.id === id);
  return found ? found.slot : null;
}

function getNextChannelSlot(devices: Device[]): { id: string; defaultName: string; slot: 1 | 2 | 3 | 4 | null } {
  const existingIds = new Set(devices.map((d) => d.id));
  for (const ch of FIXED_CHANNEL_DEFS) {
    if (!existingIds.has(ch.id)) return ch;
  }
  let n = 5;
  while (existingIds.has(`k${n}`)) n += 1;
  return { id: `k${n}`, defaultName: `Nút ${n}`, slot: null };
}

function sanitizeDeviceKey(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function getSafeC3PinLabel(gpio: number): string {
  if (gpio === -1) return 'Tắt (Không dùng)';
  if (gpio === 2) return 'GPIO 2 (Strapping - hạn chế)';
  if (gpio === 7) return 'GPIO 7 (TTP223 #3 mặc định)';
  if (gpio === 20) return 'GPIO 20 (TTP223 #1 / U0RX)';
  if (gpio === 21) return 'GPIO 21 (TTP223 #2 / U0TX)';
  return `GPIO ${gpio}`;
}

function getRelaySlotForDevice(node: HardwareNode | null, deviceId: string): 1 | 2 | 3 | 4 | null {
  if (!node) return null;
  if (node.r1Id === deviceId) return 1;
  if (node.r2Id === deviceId) return 2;
  if (node.r3Id === deviceId) return 3;
  if (node.r4Id === deviceId) return 4;
  return null;
}

function getDeviceGpioPin(device: Device, node: HardwareNode | null): number {
  if (
    typeof device.gpioPin === 'number' &&
    (device.gpioPin === -1 || (SAFE_C3_GPIOS as readonly number[]).includes(device.gpioPin))
  ) {
    return device.gpioPin;
  }
  const slot = getRelaySlotForDevice(node, device.id);
  if (slot === 1) return node!.r1Pin;
  if (slot === 2) return node!.r2Pin;
  if (slot === 3) return node!.r3Pin;
  if (slot === 4) return node!.r4Pin;
  return -1;
}

function getUsedGpioPins(
  devices: Device[],
  node: HardwareNode | null,
  excludeDeviceId?: string,
): Set<number> {
  const used = new Set<number>();
  for (const dev of devices) {
    if (excludeDeviceId && dev.id === excludeDeviceId) continue;
    if (typeof dev.gpioPin === 'number' && dev.gpioPin >= 0) {
      used.add(dev.gpioPin);
    }
  }
  if (node) {
    const relaySlots: Array<{ id: string; pin: number }> = [
      { id: node.r1Id, pin: node.r1Pin },
      { id: node.r2Id, pin: node.r2Pin },
      { id: node.r3Id, pin: node.r3Pin },
      { id: node.r4Id, pin: node.r4Pin },
    ];
    for (const slot of relaySlots) {
      if (excludeDeviceId && slot.id === excludeDeviceId) continue;
      if (slot.pin >= 0) used.add(slot.pin);
    }
    const otherPins = [node.t1Pin, node.t2Pin, node.t3Pin, node.irRx, node.irTx, node.rfRx, node.rfTx];
    for (const p of otherPins) {
      if (p >= 0) used.add(p);
    }
  }
  return used;
}

function findFreeRelaySlot(node: HardwareNode | null): 1 | 2 | 3 | 4 | null {
  if (!node) return null;
  if (node.r1Pin === -1) return 1;
  if (node.r2Pin === -1) return 2;
  if (node.r3Pin === -1) return 3;
  if (node.r4Pin === -1) return 4;
  return null;
}

interface RoomConfig {
  docId: string;
  id: string; // display name matching device.room
  short: string;
  iconKey: RoomIconKey;
  accent: string;
  imageKey: RoomImageKey;
  order: number;
}

const VALID_ICON_KEYS = new Set<RoomIconKey>([
  'home',
  'sofa',
  'chef',
  'bath',
  'bed',
  'garden',
  'sun',
  'work',
  'car',
  'tv',
  'layers',
]);

const VALID_IMAGE_KEYS = new Set<RoomImageKey>([
  'all',
  'living',
  'kitchen',
  'bathroom',
  'bedroom',
  'garden',
]);

const VALID_DEVICE_KINDS = new Set<DeviceKind>(DEVICE_KINDS.map((k) => k.id));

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

const SAMPLE_ROOMS: Array<Omit<RoomConfig, 'order'> & { order: number }> = [
  { docId: 'room_khach', id: 'Phòng khách', short: 'Khách', iconKey: 'sofa', accent: '#f59e0b', imageKey: 'living', order: 0 },
  { docId: 'room_bep', id: 'Nhà bếp', short: 'Bếp', iconKey: 'chef', accent: '#fb923c', imageKey: 'kitchen', order: 1 },
  { docId: 'room_tam', id: 'Phòng tắm', short: 'Tắm', iconKey: 'bath', accent: '#38bdf8', imageKey: 'bathroom', order: 2 },
  { docId: 'room_ngu', id: 'Phòng ngủ', short: 'Ngủ', iconKey: 'bed', accent: '#a78bfa', imageKey: 'bedroom', order: 3 },
  { docId: 'room_vuon', id: 'Sân vườn', short: 'Vườn', iconKey: 'garden', accent: '#34d399', imageKey: 'garden', order: 4 },
];

const SAMPLE_DEVICES: Device[] = [
  {
    id: 'k1',
    name: 'Nút 1',
    room: 'Phòng ngủ',
    kind: 'fan',
    state: 'off',
    source: 'esp32',
    online: true,
  },
  {
    id: 'k2',
    name: 'Nút 2',
    room: 'Phòng ngủ',
    kind: 'light',
    state: 'off',
    source: 'esp32',
    online: true,
  },
  {
    id: 'k3',
    name: 'Nút 3',
    room: 'Phòng ngủ',
    kind: 'light',
    state: 'off',
    source: 'esp32',
    online: true,
  },
];

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function sanitizeNodeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length >= 1 ? cleaned : 'esp32_s3_phong_ngu';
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
  // Firebase Auth readiness & current user
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Real-time Firestore collections
  const [devices, setDevices] = useState<Device[]>([]);
  const [devicesLoaded, setDevicesLoaded] = useState(false);
  const [onboardingBypassed, setOnboardingBypassed] = useState(false);
  const [roomConfigs, setRoomConfigs] = useState<RoomConfig[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<string>('Tất cả');
  const [lastUpdated, setLastUpdated] = useState<string>(() => formatClock(new Date()));
  const [refreshing, setRefreshing] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isPwaInstalled, setIsPwaInstalled] = useState(false);
  const [isIOSDevice, setIsIOSDevice] = useState(false);

  // Add device modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addChannelId, setAddChannelId] = useState('k1');
  const [addName, setAddName] = useState('Nút 1');
  const [addRoom, setAddRoom] = useState('Phòng ngủ');
  const [addKind, setAddKind] = useState<DeviceKind>('light');
  const [addGpioPin, setAddGpioPin] = useState<number>(-1);
  const [addError, setAddError] = useState('');
  const [savingDevice, setSavingDevice] = useState(false);

  // Edit device modal
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editName, setEditName] = useState('');
  const [editRoom, setEditRoom] = useState('Phòng ngủ');
  const [editKind, setEditKind] = useState<DeviceKind>('light');
  const [editGpioPin, setEditGpioPin] = useState<number>(-1);
  const [editError, setEditError] = useState('');

  // Unified Settings modal (Chung, Khu vực, Chân ESP32) & ESP32 Pairing Wizard
  const [showAiModal, setShowAiModal] = useState(false);
  const [showPairModal, setShowPairModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');

  // Room management form state
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [editingRoomDocId, setEditingRoomDocId] = useState<string | null>(null);
  const [editingRoomOldName, setEditingRoomOldName] = useState<string | null>(null);
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [roomShortDraft, setRoomShortDraft] = useState('');
  const [roomIconDraft, setRoomIconDraft] = useState<RoomIconKey>('sofa');
  const [roomAccentDraft, setRoomAccentDraft] = useState<string>('#f59e0b');
  const [roomImageDraft, setRoomImageDraft] = useState<RoomImageKey>('living');
  const [roomFormError, setRoomFormError] = useState('');
  const [confirmDeleteRoomDocId, setConfirmDeleteRoomDocId] = useState<string | null>(null);
  const [savingRoom, setSavingRoom] = useState(false);


  // Connected ESP32 hardware pin configurations synced via users/{uid}/hardware
  const [hardwareNodes, setHardwareNodes] = useState<HardwareNode[]>([]);
  const [selectedHwNodeId, setSelectedHwNodeId] = useState<string>('');
  const [hwDraft, setHwDraft] = useState<HardwareNode | null>(null);
  const [savingHwPins, setSavingHwPins] = useState(false);
  const [hwPinsError, setHwPinsError] = useState('');
  const [hwPinsSavedNotice, setHwPinsSavedNotice] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  if (fatalError) {
    throw fatalError;
  }

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileReady(false);
        setDevices([]);
        setDevicesLoaded(false);
        setOnboardingBypassed(false);
        setRoomConfigs([]);
        setHardwareNodes([]);
        setHwDraft(null);
      }
    });
    return unsub;
  }, []);

  // Ensure /users/{uid} exists before attaching subcollection listeners (Master Gate invariant)
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    const ensureProfile = async () => {
      const userPath = `users/${user.uid}`;
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        const safeEmail = (user.email || `${user.uid}@user.local`).slice(0, 254);
        const safeName = (user.displayName || '').slice(0, 100);
        const safePhoto = (user.photoURL || '').slice(0, 500);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            email: safeEmail,
            displayName: safeName,
            photoURL: safePhoto,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const data = snap.data();
          if (data.displayName !== safeName || data.photoURL !== safePhoto || data.email !== safeEmail) {
            await updateDoc(userRef, {
              email: safeEmail,
              displayName: safeName,
              photoURL: safePhoto,
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (!cancelled) {
          setProfileReady(true);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, userPath);
        } catch (wrapped) {
          if (!cancelled && wrapped instanceof Error) {
            setFatalError(wrapped);
          }
        }
      }
    };
    void ensureProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Real-time Firestore listeners (rooms, devices, settings) gated on auth & profileReady
  useEffect(() => {
    if (!authReady || !user || !profileReady) return;
    const uid = user.uid;

    const roomsPath = `users/${uid}/rooms`;
    const roomsQ = query(collection(db, 'users', uid, 'rooms'), where('ownerId', '==', uid), limit(30));
    const unsubRooms = onSnapshot(
      roomsQ,
      (snapshot) => {
        const list: RoomConfig[] = snapshot.docs
          .map((d) => {
            const raw = d.data();
            const iconRaw = String(raw.iconKey || 'sofa') as RoomIconKey;
            const imgRaw = String(raw.imageKey || 'all') as RoomImageKey;
            const accentRaw = typeof raw.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accent)
              ? raw.accent
              : '#f59e0b';
            return {
              docId: d.id,
              id: String(raw.name || d.id).slice(0, 40),
              short: String(raw.short || raw.name || d.id).slice(0, 12),
              iconKey: VALID_ICON_KEYS.has(iconRaw) ? iconRaw : 'sofa',
              accent: accentRaw,
              imageKey: VALID_IMAGE_KEYS.has(imgRaw) ? imgRaw : 'all',
              order: typeof raw.order === 'number' ? raw.order : 0,
            };
          })
          .sort((a, b) => a.order - b.order);
        setRoomConfigs(list);
        setLastUpdated(formatClock(new Date()));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, roomsPath);
        } catch (wrapped) {
          if (wrapped instanceof Error) setFatalError(wrapped);
        }
      }
    );

    const devicesPath = `users/${uid}/devices`;
    const devicesQ = query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid), limit(100));
    const unsubDevices = onSnapshot(
      devicesQ,
      (snapshot) => {
        const list: Device[] = snapshot.docs
          .map((d): Device => {
            const raw = d.data();
            const kindRaw = String(raw.kind || 'switch') as DeviceKind;
            const sourceRaw = String(raw.source || 'firebase');
            const validSource: Device['source'] =
              sourceRaw === 'esp32' || sourceRaw === 'local' || sourceRaw === 'tuya'
                ? sourceRaw
                : 'firebase';
            const rawPin =
              typeof raw.gpioPin === 'number' ? Math.trunc(raw.gpioPin) : undefined;
            const validPin =
              rawPin !== undefined && (rawPin === -1 || (SAFE_C3_GPIOS as readonly number[]).includes(rawPin))
                ? rawPin
                : undefined;
            return {
              id: d.id,
              name: String(raw.name || 'Thiết bị').slice(0, 80),
              room: String(raw.room || 'Phòng khách').slice(0, 60),
              kind: VALID_DEVICE_KINDS.has(kindRaw) ? kindRaw : 'switch',
              state: raw.state === 'on' ? 'on' : 'off',
              source: validSource,
              online: raw.online !== false,
              ...(validPin !== undefined ? { gpioPin: validPin } : {}),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
        setDevices(list);
        setDevicesLoaded(true);
        setLastUpdated(formatClock(new Date()));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, devicesPath);
        } catch (wrapped) {
          if (wrapped instanceof Error) setFatalError(wrapped);
        }
      }
    );

    const hwPath = `users/${uid}/hardware`;
    const hwQ = query(collection(db, 'users', uid, 'hardware'), where('ownerId', '==', uid), limit(10));
    const unsubHardware = onSnapshot(
      hwQ,
      (snapshot) => {
        const toPin = (v: unknown, fallback: number): number => {
          const n = typeof v === 'number' ? Math.trunc(v) : Number(v);
          return n === -1 || (SAFE_C3_GPIOS as readonly number[]).includes(n) ? n : fallback;
        };
        const toRelIdx = (v: unknown, fallback: number): number => {
          const n = typeof v === 'number' ? Math.trunc(v) : Number(v);
          return n >= 0 && n <= 3 ? n : fallback;
        };
        const list: HardwareNode[] = snapshot.docs.map((d) => {
            const raw = d.data();
            const updatedAtMs =
              raw.updatedAt && typeof raw.updatedAt.toMillis === 'function'
                ? raw.updatedAt.toMillis()
                : 0;
            return {
              nodeId: d.id,
              board: String(raw.board || 'ESP32-C3 Super Mini').slice(0, 64),
              connected: raw.connected === true,
              ip: String(raw.ip || '').slice(0, 45),
              ssid: String(raw.ssid || '').slice(0, 64),
              r1Pin: toPin(raw.r1Pin, 4),
              r2Pin: toPin(raw.r2Pin, 5),
              r3Pin: toPin(raw.r3Pin, 6),
              r4Pin: toPin(raw.r4Pin, -1),
              r1Id: sanitizeDeviceKey(String(raw.r1Id || 'k1'), 'k1'),
              r2Id: sanitizeDeviceKey(String(raw.r2Id || 'k2'), 'k2'),
              r3Id: sanitizeDeviceKey(String(raw.r3Id || 'k3'), 'k3'),
              r4Id: sanitizeDeviceKey(String(raw.r4Id || 'k4'), 'k4'),
              r1Low: raw.r1Low !== false,
              r2Low: raw.r2Low !== false,
              r3Low: raw.r3Low !== false,
              r4Low: raw.r4Low !== false,
              t1Pin: toPin(raw.t1Pin, 20),
              t2Pin: toPin(raw.t2Pin, 21),
              t3Pin: toPin(raw.t3Pin, 7),
              t1Rel: toRelIdx(raw.t1Rel, 0),
              t2Rel: toRelIdx(raw.t2Rel, 1),
              t3Rel: toRelIdx(raw.t3Rel, 2),
              t1Hi: raw.t1Hi !== false,
              t2Hi: raw.t2Hi !== false,
              t3Hi: raw.t3Hi !== false,
              irRx: toPin(raw.irRx, 0),
              irTx: toPin(raw.irTx, 1),
              rfRx: toPin(raw.rfRx, 3),
              rfTx: toPin(raw.rfTx, 10),
              ledMode: VALID_LED_MODES.has(raw.ledMode as LedMode) ? (raw.ledMode as LedMode) : 'wifi',
              applyRev: typeof raw.applyRev === 'number' ? Math.max(0, Math.trunc(raw.applyRev)) : 0,
              updatedAtMs,
            };
        });
        setHardwareNodes(list);
        if (list.length > 0) {
          setSelectedHwNodeId((prev) => (prev && list.some((n) => n.nodeId === prev) ? prev : list[0].nodeId));
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, hwPath);
        } catch (wrapped) {
          if (wrapped instanceof Error) setFatalError(wrapped);
        }
      }
    );

    return () => {
      unsubRooms();
      unsubDevices();
      unsubHardware();
    };
  }, [authReady, user, profileReady]);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsPwaInstalled(standalone);
    setIsIOSDevice(/iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()));

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const installedHandler = () => {
      setIsPwaInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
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
    devices.forEach((item) => {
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
  }, [roomConfigs, devices]);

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

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Bạn đã đóng cửa sổ đăng nhập Google.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Trình duyệt đang chặn cửa sổ đăng nhập. Hãy mở bằng Chrome/Safari hoặc cho phép popup.');
      } else if (msg.includes('unauthorized-domain')) {
        setAuthError('Tên miền này chưa được cấp phép trong Firebase Authentication (Authorized domains).');
      } else {
        setAuthError('Không thể đăng nhập Google. Vui lòng thử lại.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore signOut errors
    }
  };

  const seedSampleHome = async () => {
    if (!user || seedingSample) return;
    setSeedingSample(true);
    const uid = user.uid;
    try {
      const batch = writeBatch(db);
      for (const r of SAMPLE_ROOMS) {
        batch.set(doc(db, 'users', uid, 'rooms', r.docId), {
          ownerId: uid,
          name: r.id,
          short: r.short,
          iconKey: r.iconKey,
          accent: r.accent,
          imageKey: r.imageKey,
          order: r.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const d of SAMPLE_DEVICES) {
        batch.set(doc(db, 'users', uid, 'devices', d.id), {
          ownerId: uid,
          name: d.name,
          room: d.room,
          kind: d.kind,
          state: d.state,
          source: d.source,
          online: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setLastUpdated(formatClock(new Date()));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/rooms`);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSeedingSample(false);
    }
  };

  const handleProvisionComplete = async (info: ProvisionCompletePayload) => {
    if (!user) return;
    const uid = user.uid;
    const nodeId = sanitizeNodeId(info.nodeId || 'esp32_c3_super_mini');
    const batch = writeBatch(db);

    if (roomConfigs.length === 0) {
      for (const r of SAMPLE_ROOMS) {
        batch.set(doc(db, 'users', uid, 'rooms', r.docId), {
          ownerId: uid,
          name: r.id,
          short: r.short,
          iconKey: r.iconKey,
          accent: r.accent,
          imageKey: r.imageKey,
          order: r.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (devices.length === 0) {
      for (const d of SAMPLE_DEVICES) {
        batch.set(doc(db, 'users', uid, 'devices', d.id), {
          ownerId: uid,
          name: d.name,
          room: d.room,
          kind: d.kind,
          state: 'off',
          source: 'esp32',
          online: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const hwRef = doc(db, 'users', uid, 'hardware', nodeId);
    const hwSnap = await getDoc(hwRef);
    const baseHw = {
      ownerId: uid,
      board: (info.board || 'ESP32-C3 Super Mini').slice(0, 64),
      connected: true,
      ip: (info.ip || '').slice(0, 45),
      ssid: (info.ssid || '').slice(0, 64),
      r1Pin: 4,
      r2Pin: 5,
      r3Pin: 6,
      r4Pin: -1,
      r1Id: 'k1',
      r2Id: 'k2',
      r3Id: 'k3',
      r4Id: 'k4',
      r1Low: true,
      r2Low: true,
      r3Low: true,
      r4Low: true,
      t1Pin: 20,
      t2Pin: 21,
      t3Pin: 7,
      t1Rel: 0,
      t2Rel: 1,
      t3Rel: 2,
      t1Hi: true,
      t2Hi: true,
      t3Hi: true,
      irRx: 0,
      irTx: 1,
      rfRx: 3,
      rfTx: 10,
      ledMode: 'wifi' as LedMode,
      applyRev: hwSnap.exists()
        ? Math.min(Number(hwSnap.data().applyRev || 0) + 1, 10000000)
        : 1,
      updatedAt: serverTimestamp(),
    };
    if (hwSnap.exists()) {
      batch.update(hwRef, {
        board: baseHw.board,
        connected: baseHw.connected,
        ip: baseHw.ip,
        ssid: baseHw.ssid,
        r1Pin: baseHw.r1Pin,
        r2Pin: baseHw.r2Pin,
        r3Pin: baseHw.r3Pin,
        r4Pin: baseHw.r4Pin,
        r1Id: baseHw.r1Id,
        r2Id: baseHw.r2Id,
        r3Id: baseHw.r3Id,
        r4Id: baseHw.r4Id,
        r1Low: baseHw.r1Low,
        r2Low: baseHw.r2Low,
        r3Low: baseHw.r3Low,
        r4Low: baseHw.r4Low,
        t1Pin: baseHw.t1Pin,
        t2Pin: baseHw.t2Pin,
        t3Pin: baseHw.t3Pin,
        t1Rel: baseHw.t1Rel,
        t2Rel: baseHw.t2Rel,
        t3Rel: baseHw.t3Rel,
        t1Hi: baseHw.t1Hi,
        t2Hi: baseHw.t2Hi,
        t3Hi: baseHw.t3Hi,
        irRx: baseHw.irRx,
        irTx: baseHw.irTx,
        rfRx: baseHw.rfRx,
        rfTx: baseHw.rfTx,
        ledMode: baseHw.ledMode,
        applyRev: baseHw.applyRev,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(hwRef, baseHw);
    }

    await batch.commit();
    setSelectedRoom('Phòng ngủ');
    setOnboardingBypassed(true);
    setShowPairModal(false);
    setLastUpdated(formatClock(new Date()));
  };

  const handleRefresh = async () => {
    if (!user) return;
    setRefreshing(true);
    const uid = user.uid;
    try {
      await getDocs(query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid), limit(100)));
      setLastUpdated(formatClock(new Date()));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/devices`);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setRefreshing(false);
    }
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

  const toggleDevice = async (device: Device) => {
    if (!user) return;
    const nextState = device.state === 'on' ? 'off' : 'on';
    const path = `users/${user.uid}/devices/${device.id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'devices', device.id), {
        state: nextState,
        updatedAt: serverTimestamp(),
      });
      setLastUpdated(formatClock(new Date()));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    }
  };

  const connectedHardwareNodes = useMemo(
    () => hardwareNodes.filter((n) => n.connected),
    [hardwareNodes]
  );

  const activeHwNode = useMemo(
    () => hardwareNodes.find((n) => n.nodeId === selectedHwNodeId) ?? hardwareNodes[0] ?? null,
    [hardwareNodes, selectedHwNodeId]
  );

  const activeHwOnline = isHardwareOnline(activeHwNode, nowMs);

  const availablePinsForAdd = useMemo(() => {
    const used = getUsedGpioPins(devices, activeHwNode);
    return SAFE_C3_GPIOS.filter((pin) => !used.has(pin));
  }, [devices, activeHwNode]);

  const availablePinsForEdit = useMemo(() => {
    if (!editingDevice) return SAFE_C3_GPIOS.slice();
    const used = getUsedGpioPins(devices, activeHwNode, editingDevice.id);
    return SAFE_C3_GPIOS.filter((pin) => !used.has(pin));
  }, [devices, activeHwNode, editingDevice]);

  const openAddModal = () => {
    const nextCh = getNextChannelSlot(devices);
    setAddChannelId(nextCh.id);
    setAddName(nextCh.defaultName);
    setAddRoom(selectedRoom === 'Tất cả' ? (roomConfigs[0]?.id ?? 'Phòng ngủ') : selectedRoom);
    setAddKind('light');
    setAddGpioPin(-1);
    setAddError('');
    setShowAddModal(true);
  };

  const submitAddDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || savingDevice) return;
    const nextCh = getNextChannelSlot(devices);
    const newId = devices.some((d) => d.id === addChannelId) ? nextCh.id : (addChannelId || nextCh.id);
    const cleanName = (addName.trim() || nextCh.defaultName).slice(0, 80);
    const cleanRoom = (addRoom.trim() || roomConfigs[0]?.id || 'Phòng khách').slice(0, 60);
    if (addGpioPin !== -1 && !availablePinsForAdd.includes(addGpioPin as (typeof SAFE_C3_GPIOS)[number])) {
      setAddError(`Chân GPIO ${addGpioPin} đã được sử dụng. Vui lòng chọn chân khác.`);
      return;
    }
    setSavingDevice(true);
    const path = `users/${user.uid}/devices/${newId}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'devices', newId), {
        ownerId: user.uid,
        name: cleanName,
        room: cleanRoom,
        kind: addKind,
        state: 'off',
        source: addGpioPin >= 0 ? 'esp32' : 'firebase',
        online: true,
        gpioPin: addGpioPin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (activeHwNode) {
        const fixedSlot = getFixedChannelSlot(newId);
        const nextRev = Math.min((activeHwNode.applyRev ?? 0) + 1, 10000000);
        const slotPin =
          fixedSlot === 1
            ? activeHwNode.r1Pin
            : fixedSlot === 2
              ? activeHwNode.r2Pin
              : fixedSlot === 3
                ? activeHwNode.r3Pin
                : fixedSlot === 4
                  ? activeHwNode.r4Pin
                  : -1;
        const slotId =
          fixedSlot === 1
            ? activeHwNode.r1Id
            : fixedSlot === 2
              ? activeHwNode.r2Id
              : fixedSlot === 3
                ? activeHwNode.r3Id
                : fixedSlot === 4
                  ? activeHwNode.r4Id
                  : '';
        if (fixedSlot && (slotPin === -1 || slotId === newId)) {
          await updateDoc(doc(db, 'users', user.uid, 'hardware', activeHwNode.nodeId), {
            [`r${fixedSlot}Pin`]: addGpioPin,
            [`r${fixedSlot}Id`]: newId,
            applyRev: nextRev,
            updatedAt: serverTimestamp(),
          });
        } else if (addGpioPin >= 0) {
          const freeSlot = findFreeRelaySlot(activeHwNode);
          if (freeSlot) {
            await updateDoc(doc(db, 'users', user.uid, 'hardware', activeHwNode.nodeId), {
              [`r${freeSlot}Pin`]: addGpioPin,
              [`r${freeSlot}Id`]: sanitizeDeviceKey(newId, newId),
              applyRev: nextRev,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      setLastUpdated(formatClock(new Date()));
      setShowAddModal(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingDevice(false);
    }
  };

  const openEditModal = (device: Device) => {
    setEditingDevice(device);
    setEditName(device.name);
    setEditRoom(device.room);
    setEditKind(device.kind);
    setEditGpioPin(getDeviceGpioPin(device, activeHwNode));
    setEditError('');
  };

  const submitEditDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !editingDevice || savingDevice) return;
    const cleanName = editName.trim().slice(0, 80);
    const cleanRoom = (editRoom.trim() || editingDevice.room).slice(0, 60);
    if (!cleanName) {
      setEditError('Vui lòng nhập tên thiết bị.');
      return;
    }
    if (editGpioPin !== -1 && !availablePinsForEdit.includes(editGpioPin as (typeof SAFE_C3_GPIOS)[number])) {
      setEditError(`Chân GPIO ${editGpioPin} đã được sử dụng. Vui lòng chọn chân khác.`);
      return;
    }
    setSavingDevice(true);
    const path = `users/${user.uid}/devices/${editingDevice.id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'devices', editingDevice.id), {
        name: cleanName,
        room: cleanRoom,
        kind: editKind,
        source: editGpioPin >= 0 ? 'esp32' : editingDevice.source,
        gpioPin: editGpioPin,
        updatedAt: serverTimestamp(),
      });
      if (activeHwNode) {
        const mappedSlot = getRelaySlotForDevice(activeHwNode, editingDevice.id);
        const nextRev = Math.min((activeHwNode.applyRev ?? 0) + 1, 10000000);
        if (mappedSlot) {
          await updateDoc(doc(db, 'users', user.uid, 'hardware', activeHwNode.nodeId), {
            [`r${mappedSlot}Pin`]: editGpioPin,
            applyRev: nextRev,
            updatedAt: serverTimestamp(),
          });
        } else if (editGpioPin >= 0) {
          const freeSlot = findFreeRelaySlot(activeHwNode);
          if (freeSlot) {
            await updateDoc(doc(db, 'users', user.uid, 'hardware', activeHwNode.nodeId), {
              [`r${freeSlot}Pin`]: editGpioPin,
              [`r${freeSlot}Id`]: sanitizeDeviceKey(editingDevice.id, editingDevice.id),
              applyRev: nextRev,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      setLastUpdated(formatClock(new Date()));
      setEditingDevice(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingDevice(false);
    }
  };

  const deleteEditingDevice = async () => {
    if (!user || !editingDevice || savingDevice) return;
    setSavingDevice(true);
    const path = `users/${user.uid}/devices/${editingDevice.id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'devices', editingDevice.id));
      if (activeHwNode) {
        const mappedSlot = getRelaySlotForDevice(activeHwNode, editingDevice.id);
        if (mappedSlot) {
          const nextRev = Math.min((activeHwNode.applyRev ?? 0) + 1, 10000000);
          await updateDoc(doc(db, 'users', user.uid, 'hardware', activeHwNode.nodeId), {
            [`r${mappedSlot}Pin`]: -1,
            applyRev: nextRev,
            updatedAt: serverTimestamp(),
          });
        }
      }
      setLastUpdated(formatClock(new Date()));
      setEditingDevice(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingDevice(false);
    }
  };

  const findDuplicateGpio = (draft: HardwareNode | null): { gpio: number; labels: [string, string] } | null => {
    if (!draft) return null;
    const entries: Array<{ pin: number; label: string }> = [
      { pin: draft.r1Pin, label: 'Kênh 1' },
      { pin: draft.r2Pin, label: 'Kênh 2' },
      { pin: draft.r3Pin, label: 'Kênh 3' },
      { pin: draft.r4Pin, label: 'Kênh 4' },
      { pin: draft.t1Pin, label: 'Nút cảm ứng 1' },
      { pin: draft.t2Pin, label: 'Nút cảm ứng 2' },
      { pin: draft.t3Pin, label: 'Nút cảm ứng 3' },
      { pin: draft.irRx, label: 'Thu IR' },
      { pin: draft.irTx, label: 'Phát IR' },
      { pin: draft.rfRx, label: 'Thu RF 433' },
      { pin: draft.rfTx, label: 'Phát RF 433' },
    ];
    const seen = new Map<number, string>();
    for (const item of entries) {
      if (item.pin < 0) continue;
      const existingLabel = seen.get(item.pin);
      if (existingLabel) {
        return { gpio: item.pin, labels: [existingLabel, item.label] };
      }
      seen.set(item.pin, item.label);
    }
    return null;
  };

  const openSettingsModal = (tab: SettingsTab = 'general') => {
    setShowRoomForm(false);
    setConfirmDeleteRoomDocId(null);
    setRoomFormError('');
    setHwPinsError('');
    setHwPinsSavedNotice(false);
    if (activeHwNode) {
      setHwDraft({ ...activeHwNode });
    }
    setSettingsTab(tab === 'hardware' && connectedHardwareNodes.length === 0 ? 'general' : tab);
    setShowAiModal(true);
  };

  const saveHardwarePins = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !hwDraft || savingHwPins) return;
    const dup = findDuplicateGpio(hwDraft);
    if (dup) {
      setHwPinsError(`Trùng chân GPIO ${dup.gpio} giữa "${dup.labels[0]}" và "${dup.labels[1]}". Mỗi chân chỉ gắn 1 chức năng.`);
      return;
    }
    setSavingHwPins(true);
    setHwPinsError('');
    setHwPinsSavedNotice(false);
    const uid = user.uid;
    const nextRev = Math.min((activeHwNode?.applyRev ?? hwDraft.applyRev ?? 0) + 1, 10000000);
    const path = `users/${uid}/hardware/${hwDraft.nodeId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'hardware', hwDraft.nodeId), {
        r1Pin: hwDraft.r1Pin,
        r2Pin: hwDraft.r2Pin,
        r3Pin: hwDraft.r3Pin,
        r4Pin: hwDraft.r4Pin,
        r1Id: sanitizeDeviceKey(hwDraft.r1Id, 'k1'),
        r2Id: sanitizeDeviceKey(hwDraft.r2Id, 'k2'),
        r3Id: sanitizeDeviceKey(hwDraft.r3Id, 'k3'),
        r4Id: sanitizeDeviceKey(hwDraft.r4Id, 'k4'),
        r1Low: hwDraft.r1Low,
        r2Low: hwDraft.r2Low,
        r3Low: hwDraft.r3Low,
        r4Low: hwDraft.r4Low,
        t1Pin: hwDraft.t1Pin,
        t2Pin: hwDraft.t2Pin,
        t3Pin: hwDraft.t3Pin,
        t1Rel: hwDraft.t1Rel,
        t2Rel: hwDraft.t2Rel,
        t3Rel: hwDraft.t3Rel,
        t1Hi: hwDraft.t1Hi,
        t2Hi: hwDraft.t2Hi,
        t3Hi: hwDraft.t3Hi,
        irRx: hwDraft.irRx,
        irTx: hwDraft.irTx,
        rfRx: hwDraft.rfRx,
        rfTx: hwDraft.rfTx,
        ledMode: hwDraft.ledMode,
        applyRev: nextRev,
        updatedAt: serverTimestamp(),
      });
      setHwDraft((prev) => (prev ? { ...prev, applyRev: nextRev } : prev));
      setHwPinsSavedNotice(true);
      setLastUpdated(formatClock(new Date()));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingHwPins(false);
    }
  };

  const openAddRoomForm = () => {
    setEditingRoomDocId(null);
    setEditingRoomOldName(null);
    setRoomNameDraft('');
    setRoomShortDraft('');
    setRoomIconDraft('sofa');
    setRoomAccentDraft('#38bdf8');
    setRoomImageDraft('living');
    setRoomFormError('');
    setConfirmDeleteRoomDocId(null);
    setShowRoomForm(true);
  };

  const openEditRoomForm = (room: RoomConfig) => {
    setEditingRoomDocId(room.docId);
    setEditingRoomOldName(room.id);
    setRoomNameDraft(room.id);
    setRoomShortDraft(room.short);
    setRoomIconDraft(room.iconKey);
    setRoomAccentDraft(room.accent);
    setRoomImageDraft(room.imageKey);
    setRoomFormError('');
    setConfirmDeleteRoomDocId(null);
    setShowRoomForm(true);
  };

  const submitRoomForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || savingRoom) return;
    const cleanName = roomNameDraft.trim().slice(0, 40);
    const cleanShort = (roomShortDraft.trim() || cleanName.split(' ').slice(-1)[0] || cleanName).slice(0, 12);
    if (!cleanName) {
      setRoomFormError('Vui lòng nhập tên khu vực.');
      return;
    }
    if (cleanName.toLowerCase() === 'tất cả') {
      setRoomFormError('Không thể dùng tên "Tất cả".');
      return;
    }
    const duplicate = roomConfigs.some(
      (r) => r.id.toLowerCase() === cleanName.toLowerCase() && r.docId !== editingRoomDocId
    );
    if (duplicate) {
      setRoomFormError('Khu vực này đã tồn tại.');
      return;
    }

    setSavingRoom(true);
    const uid = user.uid;
    try {
      if (editingRoomDocId) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid, 'rooms', editingRoomDocId), {
          name: cleanName,
          short: cleanShort,
          iconKey: roomIconDraft,
          accent: roomAccentDraft,
          imageKey: roomImageDraft,
          updatedAt: serverTimestamp(),
        });
        if (editingRoomOldName && editingRoomOldName !== cleanName) {
          devices
            .filter((d) => d.room === editingRoomOldName)
            .forEach((d) => {
              batch.update(doc(db, 'users', uid, 'devices', d.id), {
                room: cleanName,
                updatedAt: serverTimestamp(),
              });
            });
        }
        await batch.commit();
        if (editingRoomOldName && selectedRoom === editingRoomOldName) {
          setSelectedRoom(cleanName);
        }
      } else {
        const newRoomDocId = makeDocId('room');
        const nextOrder = roomConfigs.length > 0 ? Math.max(...roomConfigs.map((r) => r.order)) + 1 : 0;
        await setDoc(doc(db, 'users', uid, 'rooms', newRoomDocId), {
          ownerId: uid,
          name: cleanName,
          short: cleanShort,
          iconKey: roomIconDraft,
          accent: roomAccentDraft,
          imageKey: roomImageDraft,
          order: Math.min(nextOrder, 10000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setLastUpdated(formatClock(new Date()));
      setShowRoomForm(false);
      setEditingRoomDocId(null);
      setEditingRoomOldName(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/rooms`);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingRoom(false);
    }
  };

  const deleteRoomConfig = async (room: RoomConfig) => {
    if (!user || savingRoom) return;
    setSavingRoom(true);
    const uid = user.uid;
    const remaining = roomConfigs.filter((r) => r.docId !== room.docId);
    const fallbackRoom = remaining[0]?.id ?? 'Khác';
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'rooms', room.docId));
      devices
        .filter((d) => d.room === room.id)
        .forEach((d) => {
          batch.update(doc(db, 'users', uid, 'devices', d.id), {
            room: fallbackRoom,
            updatedAt: serverTimestamp(),
          });
        });
      await batch.commit();
      if (selectedRoom === room.id) {
        setSelectedRoom('Tất cả');
      }
      setConfirmDeleteRoomDocId(null);
      setLastUpdated(formatClock(new Date()));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/rooms/${room.docId}`);
      } catch (wrapped) {
        if (wrapped instanceof Error) setFatalError(wrapped);
      }
    } finally {
      setSavingRoom(false);
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070a0f] text-[#eef2f6]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#f59e0b] border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070a0f] px-4 text-[#eef2f6]">
        <img
          src={ALL_ROOMS_IMAGE}
          alt=""
          className="pointer-events-none fixed inset-0 h-full w-full scale-105 object-cover opacity-20 blur-2xl"
        />
        <div className="pointer-events-none fixed inset-0 bg-[#070a0f]/80" />
        <div className="relative z-10 w-full max-w-[380px] rounded-[20px] border border-[#1e2836] bg-[#10161e]/95 p-6 shadow-2xl backdrop-blur-md">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#f59e0b]">
              <SmartHomeMark />
            </span>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">MTMN SMART</h1>
              <p className="text-xs text-[#8b9bb0]">Điều khiển & đồng bộ trực tiếp qua Firebase</p>
            </div>
          </div>

          {authError && (
            <p className="mb-3 rounded-[9px] border border-[#f87171]/35 bg-[#2a1216]/70 px-3 py-2 text-xs text-[#fecaca]">
              {authError}
            </p>
          )}

          <button
            type="button"
            disabled={authLoading}
            onClick={handleGoogleLogin}
            className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-[11px] bg-[#f59e0b] text-sm font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
          >
            <Cloud className="h-4 w-4" />
            <span>{authLoading ? 'Đang đăng nhập...' : 'Đăng nhập bằng Google'}</span>
          </button>
        </div>
      </div>
    );
  }

  // Show loading spinner while initial Firestore device list loads
  if (!profileReady || !devicesLoaded) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#070a0f] text-[#eef2f6]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#f59e0b] border-t-transparent" />
        <p className="text-xs text-[#8b9bb0]">Đang kiểm tra thiết bị...</p>
      </div>
    );
  }

  // Mandatory continuous Bluetooth scan & Wi-Fi setup gate when app has zero devices
  if (devices.length === 0 && !onboardingBypassed) {
    return (
      <Esp32PairingModal
        open
        mode="onboarding"
        uid={user.uid}
        refreshToken={user.refreshToken}
        hasHardwareOnline={connectedHardwareNodes.length > 0}
        onSignOut={handleSignOut}
        onProvisionComplete={handleProvisionComplete}
      />
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#070a0f] text-[#eef2f6]">
      {/* Subtle full-viewport twilight room ambience */}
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
            <div className="min-w-0">
              <span className="block truncate text-[14px] leading-tight font-bold tracking-tight text-white sm:text-[16px]">
                MTMN SMART
              </span>
              <button
                type="button"
                onClick={() => {
                  if (activeHwNode) {
                    openSettingsModal('hardware');
                  } else {
                    setShowPairModal(true);
                  }
                }}
                className="mt-0.5 inline-flex items-center gap-1.5 text-[10.5px] font-medium leading-none transition-opacity hover:opacity-85"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    activeHwNode
                      ? activeHwOnline
                        ? 'animate-pulse bg-[#34d399]'
                        : 'bg-[#f87171]'
                      : 'bg-[#f59e0b]'
                  }`}
                />
                <span
                  className={
                    activeHwNode
                      ? activeHwOnline
                        ? 'text-[#6ee7b7]'
                        : 'text-[#fca5a5]'
                      : 'text-[#fcd34d]'
                  }
                >
                  {activeHwNode
                    ? activeHwOnline
                      ? `Đã kết nối · ${formatHeartbeatAgo(activeHwNode.updatedAtMs, nowMs)}`
                      : `Ngoại tuyến · ${formatHeartbeatAgo(activeHwNode.updatedAtMs, nowMs)}`
                    : 'Chưa nối mạch'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!isPwaInstalled && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                aria-label="Cài ứng dụng"
                title="Cài ứng dụng lên màn hình chính"
                className={`inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border px-2.5 text-[12.5px] font-semibold transition-colors sm:h-[38px] sm:px-3 ${
                  installPrompt
                    ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fcd34d] hover:bg-[#f59e0b]/25'
                    : 'border-[#232f3e] bg-[#10161e]/90 text-[#e2e8f0] hover:border-[#f59e0b]/60 hover:text-white'
                }`}
              >
                <Download className="h-4 w-4 text-[#f59e0b]" />
                <span className="hidden sm:inline">Cài app</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPairModal(true)}
              aria-label="Ghép đôi ESP32"
              title="Ghép đôi ESP32"
              className="inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#38bdf8]/40 bg-[#10161e]/90 px-2.5 text-[12.5px] font-semibold text-[#bae6fd] transition-colors hover:border-[#38bdf8]/75 hover:text-white sm:h-[38px] sm:px-3"
            >
              <Bluetooth className="h-4 w-4 text-[#38bdf8]" />
              <span className="hidden sm:inline">Ghép ESP32</span>
            </button>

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
              onClick={handleSignOut}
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
        <nav
          aria-label="Chọn khu vực"
          className="no-scrollbar mt-3.5 flex items-start justify-between gap-1.5 overflow-x-auto pb-1 sm:mt-5 sm:justify-start sm:gap-3 sm:pb-2"
        >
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
              <div className="rounded-[12px] border border-white/15 bg-[#090d12]/55 px-3 py-4 text-center text-[12px] text-white/85 backdrop-blur-md">
                {roomConfigs.length === 0 && devices.length === 0 ? (
                  <div className="flex flex-col items-center gap-2.5">
                    <p>Tài khoản Firebase đã sẵn sàng. Bạn có thể tạo phòng & thiết bị mẫu hoặc ghép nối bo ESP32.</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        disabled={seedingSample}
                        onClick={seedSampleHome}
                        className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#f59e0b] px-3 py-1.5 text-[11.5px] font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{seedingSample ? 'Đang khởi tạo...' : 'Khởi tạo phòng & thiết bị mẫu'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPairModal(true)}
                        className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#38bdf8]/50 bg-[#0c1b29]/80 px-3 py-1.5 text-[11.5px] font-semibold text-[#bae6fd] transition-colors hover:bg-[#13293d]"
                      >
                        <Bluetooth className="h-3.5 w-3.5 text-[#38bdf8]" />
                        <span>Ghép đôi ESP32</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <span>
                    Chưa có thiết bị nào trong <strong className="text-white">{selectedRoom}</strong>. Bấm{' '}
                    <strong className="text-white">+ Thêm</strong> để tạo mới.
                  </span>
                )}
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
                            onClick={() => toggleDevice(device)}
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
                            onClick={() => toggleDevice(device)}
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
                            <span className="truncate">
                              {isOn ? 'Đang bật' : 'Đang tắt'}
                              {(() => {
                                const assignedPin = getDeviceGpioPin(device, activeHwNode);
                                return assignedPin >= 0 ? ` · G${assignedPin}` : '';
                              })()}
                            </span>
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
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[#8b9bb0]">ID thiết bị (cố định)</span>
                <span className="rounded-[7px] border border-[#f59e0b]/40 bg-[#f59e0b]/12 px-2 py-0.5 font-mono text-xs font-bold text-[#fcd34d]">
                  {addChannelId}
                </span>
              </div>
              <div>
                <label htmlFor="add-dev-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Tên công tắc (có thể đổi sau)
                </label>
                <input
                  id="add-dev-name"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  maxLength={80}
                  required
                  placeholder="Ví dụ: Nút 1"
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="add-dev-room" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Khu vực
                </label>
                {roomConfigs.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {roomConfigs.map((r) => (
                      <button
                        key={r.docId}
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
                )}
                <input
                  id="add-dev-room"
                  value={addRoom}
                  onChange={(e) => setAddRoom(e.target.value)}
                  maxLength={60}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="add-dev-gpio" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Chân GPIO công tắc
                </label>
                <select
                  id="add-dev-gpio"
                  value={addGpioPin}
                  onChange={(e) => {
                    setAddGpioPin(Number(e.target.value));
                    setAddError('');
                  }}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                >
                  <option value={-1}>Không gắn chân (chỉ điều khiển app)</option>
                  {availablePinsForAdd.map((pin) => (
                    <option key={pin} value={pin}>
                      {getSafeC3PinLabel(pin)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#8b9bb0]">
                  {availablePinsForAdd.length > 0
                    ? `Còn ${availablePinsForAdd.length} chân trống — các chân đã dùng đã được ẩn tự động.`
                    : 'Tất cả chân GPIO an toàn trên mạch đã được gắn thiết bị.'}
                </p>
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
                  disabled={savingDevice}
                  className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                >
                  {savingDevice ? 'Đang lưu...' : 'Thêm thiết bị'}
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
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[#8b9bb0]">ID cố định (không đổi)</span>
                <span className="rounded-[7px] border border-[#2c3a4e] bg-[#151d28] px-2 py-0.5 font-mono text-xs font-bold text-[#fcd34d]">
                  {editingDevice.id}
                </span>
              </div>
              <div>
                <label htmlFor="edit-dev-name" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Tên công tắc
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
                {roomConfigs.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {roomConfigs.map((r) => (
                      <button
                        key={r.docId}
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
                )}
                <input
                  id="edit-dev-room"
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  maxLength={60}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-dev-gpio" className="mb-1.5 block text-xs font-semibold text-[#8b9bb0]">
                  Chân GPIO công tắc
                </label>
                <select
                  id="edit-dev-gpio"
                  value={editGpioPin}
                  onChange={(e) => {
                    setEditGpioPin(Number(e.target.value));
                    setEditError('');
                  }}
                  className="min-h-[44px] w-full rounded-[11px] border border-[#1e2836] bg-[#090d12] px-3.5 text-sm text-white focus:border-[#f59e0b] focus:outline-none"
                >
                  <option value={-1}>Không gắn chân (chỉ điều khiển app)</option>
                  {availablePinsForEdit.map((pin) => (
                    <option key={pin} value={pin}>
                      {getSafeC3PinLabel(pin)}
                      {editingDevice && pin === getDeviceGpioPin(editingDevice, activeHwNode)
                        ? ' (đang dùng cho công tắc này)'
                        : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#8b9bb0]">
                  Các chân đang gắn cho công tắc hoặc cảm biến khác đã được ẩn.
                </p>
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
                  disabled={savingDevice}
                  onClick={deleteEditingDevice}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[#f87171]/40 bg-[#f87171]/12 px-3 text-xs font-semibold text-[#fecaca] disabled:opacity-60"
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
                    disabled={savingDevice}
                    className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            </form>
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
            {isIOSDevice ? (
              <ol className="space-y-2 text-[13px] leading-relaxed text-[#9fb0c3]">
                <li>
                  1. Mở trang này bằng <strong className="text-white">Safari</strong>.
                </li>
                <li>
                  2. Bấm biểu tượng <strong className="text-white">Chia sẻ</strong> (ô vuông có mũi tên lên).
                </li>
                <li>
                  3. Kéo xuống chọn <strong className="text-white">Thêm vào MH chính</strong> → bấm{' '}
                  <strong className="text-white">Thêm</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-[13px] leading-relaxed text-[#9fb0c3]">
                <li>
                  1. Mở trang này bằng <strong className="text-white">Chrome</strong> trên Android (hoặc Chrome/Edge trên máy tính).
                </li>
                <li>
                  2. Bấm menu <strong className="text-white">⋮</strong> ở góc trên bên phải.
                </li>
                <li>
                  3. Chọn <strong className="text-white">Cài đặt ứng dụng</strong> hoặc{' '}
                  <strong className="text-white">Thêm vào màn hình chính</strong>.
                </li>
              </ol>
            )}
            <p className="mt-3 rounded-[9px] border border-[#1d6e52]/60 bg-[#0b1815] px-3 py-2 text-[11.5px] text-[#6ee7b7]">
              Sau khi ghim, app mở toàn màn hình như ứng dụng thật và tự cập nhật mỗi khi có bản mới — không cần build hay cài lại APK.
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

      {/* Unified Settings Modal: Chung, Khu vực, Chân ESP32 */}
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
            <div className={`mb-4 grid gap-1.5 rounded-[12px] border border-[#1e2836] bg-[#090d12] p-1 ${
              connectedHardwareNodes.length > 0 ? 'grid-cols-3' : 'grid-cols-2'
            }`}>
              {[
                { id: 'general' as const, label: 'Chung' },
                { id: 'rooms' as const, label: 'Khu vực' },
                ...(connectedHardwareNodes.length > 0
                  ? [{ id: 'hardware' as const, label: 'Chân ESP32' }]
                  : []),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSettingsTab(t.id);
                    setShowRoomForm(false);
                    setConfirmDeleteRoomDocId(null);
                    if (t.id === 'hardware' && activeHwNode) {
                      setHwDraft((prev) => (prev && prev.nodeId === activeHwNode.nodeId ? prev : { ...activeHwNode }));
                      setHwPinsError('');
                      setHwPinsSavedNotice(false);
                    }
                  }}
                  className={`min-h-[36px] rounded-[9px] px-1 text-[12px] font-semibold transition-colors ${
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
                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#1d6e52]/70 bg-[#0e2d24]/55 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-[#1d6e52] bg-[#0e2d24] text-[#34d399]">
                      <Cloud className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-white">Đã kết nối Firebase</p>
                      <p className="truncate text-[11px] text-[#a7f3d0]">{user.email}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[8px] border border-[#1d6e52] bg-[#0e2d24] px-2 py-0.5 text-[11px] font-semibold text-[#34d399]">
                    Trực tuyến
                  </span>
                </div>

                {connectedHardwareNodes.length > 0 && activeHwNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setHwDraft({ ...activeHwNode });
                      setHwPinsError('');
                      setHwPinsSavedNotice(false);
                      setSettingsTab('hardware');
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-left transition-colors ${
                      activeHwOnline
                        ? 'border-[#34d399]/50 bg-[#0c221b] hover:border-[#34d399] hover:bg-[#102d24]'
                        : 'border-[#f87171]/45 bg-[#241316] hover:border-[#f87171]/70 hover:bg-[#2d171b]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${
                          activeHwOnline
                            ? 'border-[#34d399]/45 bg-[#34d399]/15 text-[#34d399]'
                            : 'border-[#f87171]/45 bg-[#f87171]/15 text-[#f87171]'
                        }`}
                      >
                        <Cpu className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] font-semibold text-white">
                          Thiết lập danh sách chân {activeHwNode.board}
                        </span>
                        <span
                          className={`block truncate text-[11.5px] ${
                            activeHwOnline ? 'text-[#a7f3d0]' : 'text-[#fecaca]'
                          }`}
                        >
                          {activeHwOnline ? 'Đã kết nối' : 'Ngoại tuyến'} · {formatHeartbeatAgo(activeHwNode.updatedAtMs, nowMs)}
                          {activeHwNode.ip ? ` · IP ${activeHwNode.ip}` : ''}
                        </span>
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-[8px] border px-2 py-0.5 text-[11px] font-semibold ${
                        activeHwOnline
                          ? 'border-[#34d399]/45 bg-[#34d399]/15 text-[#34d399]'
                          : 'border-[#f87171]/45 bg-[#f87171]/15 text-[#fca5a5]'
                      }`}
                    >
                      {activeHwOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowAiModal(false);
                    setShowPairModal(true);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#38bdf8]/40 bg-[#0b131d] px-3.5 py-3 text-left transition-colors hover:border-[#38bdf8]/70 hover:bg-[#101c2b]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#38bdf8]">
                      <Bluetooth className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[13.5px] font-semibold text-white">Ghép đôi ESP32 tự động</span>
                      <span className="block text-[11.5px] text-[#8b9bb0]">Quét Bluetooth 1 chạm hoặc WiFi MTMN-SMART-SETUP</span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-[8px] border border-[#38bdf8]/40 bg-[#38bdf8]/12 px-2 py-0.5 text-[11px] font-semibold text-[#7dd3fc]">
                    {connectedHardwareNodes.length > 0 ? 'Đã nối' : 'Tuya Mode'}
                  </span>
                </button>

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
                      <span className="block text-[11.5px] text-[#8b9bb0]">Tạo công tắc, đèn, quạt mới trên Firebase</span>
                    </span>
                  </span>
                </button>

                {roomConfigs.length === 0 && devices.length === 0 && (
                  <button
                    type="button"
                    disabled={seedingSample}
                    onClick={seedSampleHome}
                    className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#1e2836] bg-[#0b1017] px-3.5 py-3 text-left transition-colors hover:border-[#f59e0b]/50 hover:bg-[#121a24] disabled:opacity-60"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#f59e0b]/35 bg-[#f59e0b]/12 text-[#f59e0b]">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-[13.5px] font-semibold text-white">Khởi tạo dữ liệu mẫu</span>
                        <span className="block text-[11.5px] text-[#8b9bb0]">Tạo nhanh 5 phòng và 2 công tắc mẫu</span>
                      </span>
                    </span>
                  </button>
                )}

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
                      <span className="block text-[13.5px] font-semibold text-white">Làm mới đồng bộ</span>
                      <span className="block text-[11.5px] text-[#8b9bb0] tabular-nums">
                        Cập nhật lần cuối: {lastUpdated}
                      </span>
                    </span>
                  </span>
                </button>

                {!isPwaInstalled && (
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
                        <span className="block text-[13.5px] font-semibold text-white">Cài ứng dụng (PWA)</span>
                        <span className="block text-[11.5px] text-[#8b9bb0]">Ghim lên màn hình chính, tự cập nhật không cần APK</span>
                      </span>
                    </span>
                  </button>
                )}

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
                        {editingRoomDocId ? `Sửa khu vực: ${editingRoomOldName}` : 'Thêm khu vực mới'}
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
                        disabled={savingRoom}
                        className="min-h-[38px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                      >
                        {savingRoom ? 'Đang lưu...' : editingRoomDocId ? 'Lưu khu vực' : 'Thêm khu vực'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <p className="text-[12px] text-[#8b9bb0]">
                        Danh sách khu vực đồng bộ theo thời gian thực qua Firebase.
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
                        const isConfirming = confirmDeleteRoomDocId === room.docId;
                        return (
                          <div
                            key={room.docId}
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
                                    Nhãn: {room.short} · {devCount} thiết bị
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
                                    setConfirmDeleteRoomDocId(isConfirming ? null : room.docId)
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
                                  {devCount > 0
                                    ? `Xóa "${room.id}"? ${devCount} thiết bị sẽ chuyển sang khu vực khác.`
                                    : `Xác nhận xóa khu vực "${room.id}"?`}
                                </span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoomDocId(null)}
                                    className="rounded-[7px] border border-[#2c3a4e] bg-[#151d28] px-2.5 py-1 text-[11px] font-semibold text-[#eef2f6]"
                                  >
                                    Hủy
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingRoom}
                                    onClick={() => deleteRoomConfig(room)}
                                    className="rounded-[7px] bg-[#ef4444] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60"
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

            {settingsTab === 'hardware' && hwDraft && (
              <form onSubmit={saveHardwarePins} className="space-y-3.5">
                {hardwareNodes.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {hardwareNodes.map((n) => (
                      <button
                        key={n.nodeId}
                        type="button"
                        onClick={() => {
                          setSelectedHwNodeId(n.nodeId);
                          setHwDraft({ ...n });
                          setHwPinsError('');
                          setHwPinsSavedNotice(false);
                        }}
                        className={`rounded-[8px] border px-2.5 py-1 text-[11.5px] font-semibold ${
                          hwDraft.nodeId === n.nodeId
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                            : 'border-[#1e2836] bg-[#090d12] text-[#9fb0c3]'
                        }`}
                      >
                        {n.board} ({n.nodeId})
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={`rounded-[12px] border px-3.5 py-2.5 ${
                    activeHwOnline
                      ? 'border-[#1d6e52]/70 bg-[#0b1815]'
                      : 'border-[#f87171]/45 bg-[#241316]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-white">{hwDraft.board}</p>
                      <p className={`truncate text-[11px] ${activeHwOnline ? 'text-[#a7f3d0]' : 'text-[#fecaca]'}`}>
                        WiFi: {hwDraft.ssid || 'Chưa rõ'} · IP:{' '}
                        <span className="font-mono">{hwDraft.ip || 'Đang cập nhật'}</span>
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#9fb0c3]">
                        Kiểm tra mỗi 5s · Tín hiệu gần nhất:{' '}
                        {formatHeartbeatAgo(activeHwNode?.updatedAtMs ?? hwDraft.updatedAtMs, nowMs)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-[8px] border px-2 py-0.5 text-[11px] font-semibold ${
                        activeHwOnline
                          ? 'border-[#1d6e52] bg-[#0e2d24] text-[#34d399]'
                          : 'border-[#f87171]/50 bg-[#3a161b] text-[#fca5a5]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          activeHwOnline ? 'animate-pulse bg-[#34d399]' : 'bg-[#f87171]'
                        }`}
                      />
                      {activeHwOnline ? 'Đã kết nối' : 'Ngoại tuyến'}
                    </span>
                  </div>
                </div>

                {/* Live pin allocation overview */}
                <div className="rounded-[12px] border border-[#1e2836] bg-[#090d12] p-3">
                  <p className="mb-2 text-[11.5px] font-semibold text-[#cbd5e1]">
                    Danh sách 11 chân GPIO có thể thiết lập trên ESP32-C3:
                  </p>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                    {SAFE_C3_GPIOS.map((pin) => {
                      const roles: string[] = [];
                      if (hwDraft.r1Pin === pin) roles.push('Kênh 1');
                      if (hwDraft.r2Pin === pin) roles.push('Kênh 2');
                      if (hwDraft.r3Pin === pin) roles.push('Kênh 3');
                      if (hwDraft.r4Pin === pin) roles.push('Kênh 4');
                      if (hwDraft.t1Pin === pin) roles.push('Nút 1');
                      if (hwDraft.t2Pin === pin) roles.push('Nút 2');
                      if (hwDraft.t3Pin === pin) roles.push('Nút 3');
                      if (hwDraft.irRx === pin) roles.push('IR Thu');
                      if (hwDraft.irTx === pin) roles.push('IR Phát');
                      if (hwDraft.rfRx === pin) roles.push('RF Thu');
                      if (hwDraft.rfTx === pin) roles.push('RF Phát');
                      const isConflict = roles.length > 1;
                      const isFree = roles.length === 0;
                      return (
                        <div
                          key={pin}
                          className={`rounded-[8px] border px-2 py-1.5 text-[10.5px] ${
                            isConflict
                              ? 'border-[#f87171] bg-[#2a1216] text-[#fecaca]'
                              : isFree
                              ? 'border-[#1d6e52]/60 bg-[#0b1815] text-[#6ee7b7]'
                              : 'border-[#232f3e] bg-[#111824] text-[#e2e8f0]'
                          }`}
                        >
                          <span className="block font-mono font-bold">GPIO {pin}</span>
                          <span className="block truncate text-[10px] opacity-85">
                            {isFree ? 'Còn trống' : roles.join(' + ')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[10.5px] text-[#8b9bb0]">
                    Chân cố định trên bo: GPIO 8 (LED xanh — báo trạng thái Relay/WiFi), GPIO 9 (Nút BOOT), GPIO 11–17 (Flash), GPIO 18–19 (USB).
                  </p>
                </div>

                {/* Section 1: 4 Relay channels */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#f59e0b]">1. 4 Kênh Ngõ ra (Relay / Đèn / Quạt)</p>
                  {[
                    { idx: 1, pinKey: 'r1Pin' as const, idKey: 'r1Id' as const, lowKey: 'r1Low' as const },
                    { idx: 2, pinKey: 'r2Pin' as const, idKey: 'r2Id' as const, lowKey: 'r2Low' as const },
                    { idx: 3, pinKey: 'r3Pin' as const, idKey: 'r3Id' as const, lowKey: 'r3Low' as const },
                    { idx: 4, pinKey: 'r4Pin' as const, idKey: 'r4Id' as const, lowKey: 'r4Low' as const },
                  ].map((ch) => (
                    <div key={ch.idx} className="rounded-[11px] border border-[#1e2836] bg-[#0b1017] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-xs font-bold text-white">Kênh {ch.idx}</span>
                        <span className="font-mono text-[11px] text-[#8b9bb0]">
                          {hwDraft[ch.pinKey] === -1 ? 'Đã tắt' : `GPIO ${hwDraft[ch.pinKey]}`}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">Chân GPIO</label>
                          <select
                            value={hwDraft[ch.pinKey]}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setHwDraft((prev) => (prev ? { ...prev, [ch.pinKey]: val } : prev));
                              setHwPinsError('');
                              setHwPinsSavedNotice(false);
                            }}
                            className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                          >
                            <option value={-1}>{getSafeC3PinLabel(-1)}</option>
                            {SAFE_C3_GPIOS.map((g) => (
                              <option key={g} value={g}>{getSafeC3PinLabel(g)}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">Kiểu kích</label>
                          <select
                            value={hwDraft[ch.lowKey] ? '1' : '0'}
                            onChange={(e) => {
                              const isLow = e.target.value === '1';
                              setHwDraft((prev) => (prev ? { ...prev, [ch.lowKey]: isLow } : prev));
                              setHwPinsSavedNotice(false);
                            }}
                            className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                          >
                            <option value="1">Active LOW (Relay opto)</option>
                            <option value="0">Active HIGH (MOSFET/LED)</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block truncate text-[10.5px] text-[#8b9bb0]">
                            ID thiết bị (cố định)
                            {(() => {
                              const matched = devices.find((d) => d.id === hwDraft[ch.idKey]);
                              return matched ? (
                                <span className="ml-1 font-semibold text-[#fcd34d]">· {matched.name}</span>
                              ) : null;
                            })()}
                          </label>
                          <div className="flex min-h-[36px] w-full items-center rounded-[8px] border border-[#1e2836] bg-[#090d12]/70 px-2.5 font-mono text-xs font-semibold text-[#cbd5e1]">
                            {hwDraft[ch.idKey]}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Section 2: 3 Touch buttons */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#f59e0b]">2. 3 Nút cảm ứng TTP223 / Cảm biến Radar</p>
                  {[
                    { idx: 1, pinKey: 't1Pin' as const, relKey: 't1Rel' as const, hiKey: 't1Hi' as const },
                    { idx: 2, pinKey: 't2Pin' as const, relKey: 't2Rel' as const, hiKey: 't2Hi' as const },
                    { idx: 3, pinKey: 't3Pin' as const, relKey: 't3Rel' as const, hiKey: 't3Hi' as const },
                  ].map((tb) => (
                    <div key={tb.idx} className="rounded-[11px] border border-[#1e2836] bg-[#0b1017] p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">Nút #{tb.idx} · Chân GPIO</label>
                          <select
                            value={hwDraft[tb.pinKey]}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setHwDraft((prev) => (prev ? { ...prev, [tb.pinKey]: val } : prev));
                              setHwPinsError('');
                              setHwPinsSavedNotice(false);
                            }}
                            className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                          >
                            <option value={-1}>{getSafeC3PinLabel(-1)}</option>
                            {SAFE_C3_GPIOS.map((g) => (
                              <option key={g} value={g}>{getSafeC3PinLabel(g)}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">Điều khiển kênh</label>
                          <select
                            value={hwDraft[tb.relKey]}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setHwDraft((prev) => (prev ? { ...prev, [tb.relKey]: val } : prev));
                              setHwPinsSavedNotice(false);
                            }}
                            className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                          >
                            <option value={0}>Kênh 1 ({hwDraft.r1Id})</option>
                            <option value={1}>Kênh 2 ({hwDraft.r2Id})</option>
                            <option value={2}>Kênh 3 ({hwDraft.r3Id})</option>
                            <option value={3}>Kênh 4 ({hwDraft.r4Id})</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">Mức kích ngõ vào</label>
                          <select
                            value={hwDraft[tb.hiKey] ? '1' : '0'}
                            onChange={(e) => {
                              const isHi = e.target.value === '1';
                              setHwDraft((prev) => (prev ? { ...prev, [tb.hiKey]: isHi } : prev));
                              setHwPinsSavedNotice(false);
                            }}
                            className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                          >
                            <option value="1">Active HIGH (TTP223 / RCWL-0516)</option>
                            <option value="0">Active LOW (Nút nhấn GND)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Section 3: IR & RF 433MHz */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#f59e0b]">3. Hồng ngoại IR &amp; RF 433MHz (H34A-433)</p>
                  <div className="grid grid-cols-2 gap-2 rounded-[11px] border border-[#1e2836] bg-[#0b1017] p-2.5">
                    {[
                      { key: 'irRx' as const, label: 'Thu IR (VS1838B)' },
                      { key: 'irTx' as const, label: 'Phát IR (LED IR)' },
                      { key: 'rfRx' as const, label: 'Thu RF 433MHz' },
                      { key: 'rfTx' as const, label: 'Phát RF (H34A-433)' },
                    ].map((rf) => (
                      <div key={rf.key}>
                        <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">{rf.label}</label>
                        <select
                          value={hwDraft[rf.key]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setHwDraft((prev) => (prev ? { ...prev, [rf.key]: val } : prev));
                            setHwPinsError('');
                            setHwPinsSavedNotice(false);
                          }}
                          className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                        >
                          <option value={-1}>{getSafeC3PinLabel(-1)}</option>
                          {SAFE_C3_GPIOS.map((g) => (
                            <option key={g} value={g}>{getSafeC3PinLabel(g)}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Section 4: Onboard Status LED (GPIO 8) */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#f59e0b]">4. Đèn LED báo trạng thái trên mạch (GPIO 8)</p>
                  <div className="rounded-[11px] border border-[#1e2836] bg-[#0b1017] p-2.5">
                    <label className="mb-1 block text-[10.5px] text-[#8b9bb0]">
                      Chế độ hiển thị đèn LED xanh (Active LOW)
                    </label>
                    <select
                      value={hwDraft.ledMode}
                      onChange={(e) => {
                        const val = e.target.value as LedMode;
                        setHwDraft((prev) => (prev ? { ...prev, ledMode: val } : prev));
                        setHwPinsSavedNotice(false);
                      }}
                      className="min-h-[36px] w-full rounded-[8px] border border-[#1e2836] bg-[#090d12] px-2 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
                    >
                      <option value="wifi">Báo mạng — Tìm WiFi nháy nhanh · Có mạng nháy chậm (Mặc định)</option>
                      <option value="pulse">Nháy 1 lần khi bấm công tắc (báo có tín hiệu đến relay)</option>
                      <option value="relay_any">Báo Relay (Sáng khi có ít nhất 1 relay BẬT)</option>
                      <option value="relay_1">Theo Kênh 1 ({hwDraft.r1Id})</option>
                      <option value="relay_2">Theo Kênh 2 ({hwDraft.r2Id})</option>
                      <option value="relay_3">Theo Kênh 3 ({hwDraft.r3Id})</option>
                      <option value="relay_4">Theo Kênh 4 ({hwDraft.r4Id})</option>
                      <option value="off">Luôn tắt đèn LED</option>
                    </select>
                    <p className="mt-1.5 text-[10.5px] text-[#8b9bb0]">
                      {hwDraft.ledMode === 'wifi'
                        ? 'Tìm WiFi: nháy nhanh (0.15s) · Chờ Firebase: nháy vừa (0.45s) · Đã kết nối: nháy chậm (1.2s) · Bấm nút: nháy 1 cái.'
                        : hwDraft.ledMode === 'pulse'
                        ? 'LED xanh tắt bình thường và sẽ nháy sáng 1 lần mỗi khi công tắc gửi tín hiệu đóng/ngắt đến relay.'
                        : hwDraft.ledMode === 'relay_any'
                        ? 'LED xanh sáng khi có relay BẬT, và nháy 1 cái mỗi khi có lệnh đóng/ngắt relay.'
                        : hwDraft.ledMode === 'off'
                        ? 'Đèn LED xanh trên bo luôn tắt để không gây chói ban đêm.'
                        : 'LED xanh sáng/tắt theo kênh đã chọn và nháy 1 cái khi nhận lệnh đóng/ngắt relay.'}
                    </p>
                  </div>
                </div>

                {hwPinsError && (
                  <p className="rounded-[9px] border border-[#f87171]/40 bg-[#2a1216] px-3 py-2 text-xs text-[#fecaca]">
                    {hwPinsError}
                  </p>
                )}

                {hwPinsSavedNotice && (
                  <p className="rounded-[9px] border border-[#1d6e52] bg-[#0e2d24]/70 px-3 py-2 text-xs text-[#34d399]">
                    Đã gửi cấu hình xuống ESP32-C3! Nếu chỉ đổi chế độ LED sẽ áp dụng ngay không cần khởi động lại; nếu đổi chân GPIO mạch tự khởi động lại sau 5–20 giây.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setHwDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              r1Pin: 4,
                              r2Pin: 5,
                              r3Pin: 6,
                              r4Pin: -1,
                              r1Id: 'k1',
                              r2Id: 'k2',
                              r3Id: 'k3',
                              r4Id: 'k4',
                              r1Low: true,
                              r2Low: true,
                              r3Low: true,
                              r4Low: true,
                              t1Pin: 20,
                              t2Pin: 21,
                              t3Pin: 7,
                              t1Rel: 0,
                              t2Rel: 1,
                              t3Rel: 2,
                              t1Hi: true,
                              t2Hi: true,
                              t3Hi: true,
                              irRx: 0,
                              irTx: 1,
                              rfRx: 3,
                              rfTx: 10,
                              ledMode: 'wifi',
                            }
                          : prev
                      );
                      setHwPinsError('');
                      setHwPinsSavedNotice(false);
                    }}
                    className="min-h-[38px] rounded-[10px] border border-[#2c3a4e] bg-[#151d28] px-3 text-xs font-semibold text-[#cbd5e1] hover:text-white"
                  >
                    Đặt lại mặc định
                  </button>
                  <button
                    type="submit"
                    disabled={savingHwPins}
                    className="min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24] disabled:opacity-60"
                  >
                    {savingHwPins ? 'Đang gửi xuống ESP32...' : 'Lưu chân xuống ESP32-C3'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      <Esp32PairingModal
        open={showPairModal}
        onClose={() => setShowPairModal(false)}
        onProvisionComplete={handleProvisionComplete}
        uid={user.uid}
        refreshToken={user.refreshToken}
        hasHardwareOnline={connectedHardwareNodes.length > 0}
      />
      <OfflineIndicator />
    </div>
  );
}
