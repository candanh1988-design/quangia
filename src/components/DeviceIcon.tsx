import roomAllImg from '../assets/images/room_all_1798345421713.jpg';
import roomLivingImg from '../assets/images/room_living_1798345422141.jpg';
import roomKitchenImg from '../assets/images/room_kitchen_1798345422169.jpg';
import roomBathroomImg from '../assets/images/room_bathroom_1798345422769.jpg';
import roomBedroomImg from '../assets/images/room_bedroom_1798345423435.jpg';
import roomGardenImg from '../assets/images/room_garden_1798345423439.jpg';

export type DeviceKind =
  | 'light'
  | 'lamp_garden'
  | 'fan'
  | 'washer'
  | 'tv'
  | 'ac'
  | 'heater'
  | 'sprinkler'
  | 'rice_cooker'
  | 'switch';

export interface KindMeta {
  id: DeviceKind;
  label: string;
  accent: string;
  softBg: string;
  border: string;
}

export const DEVICE_KINDS: KindMeta[] = [
  { id: 'light', label: 'Đèn chiếu sáng', accent: '#f59e0b', softBg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.42)' },
  { id: 'lamp_garden', label: 'Đèn sân vườn', accent: '#fbbf24', softBg: 'rgba(251,191,36,0.14)', border: 'rgba(251,191,36,0.42)' },
  { id: 'fan', label: 'Quạt', accent: '#38bdf8', softBg: 'rgba(56,189,248,0.14)', border: 'rgba(56,189,248,0.42)' },
  { id: 'washer', label: 'Máy giặt', accent: '#60a5fa', softBg: 'rgba(96,165,250,0.14)', border: 'rgba(96,165,250,0.42)' },
  { id: 'tv', label: 'Tivi', accent: '#a78bfa', softBg: 'rgba(167,139,250,0.14)', border: 'rgba(167,139,250,0.42)' },
  { id: 'ac', label: 'Điều hòa', accent: '#22d3ee', softBg: 'rgba(34,211,238,0.14)', border: 'rgba(34,211,238,0.42)' },
  { id: 'heater', label: 'Bình nóng lạnh', accent: '#fb7185', softBg: 'rgba(251,113,133,0.14)', border: 'rgba(251,113,133,0.42)' },
  { id: 'sprinkler', label: 'Vòi tưới cây', accent: '#34d399', softBg: 'rgba(52,211,153,0.14)', border: 'rgba(52,211,153,0.42)' },
  { id: 'rice_cooker', label: 'Nồi cơm điện', accent: '#fb923c', softBg: 'rgba(251,146,60,0.14)', border: 'rgba(251,146,60,0.42)' },
  { id: 'switch', label: 'Ổ cắm / Công tắc', accent: '#34d399', softBg: 'rgba(52,211,153,0.14)', border: 'rgba(52,211,153,0.42)' },
];

export const ALL_ROOMS_IMAGE = roomAllImg;

export const ROOM_PRESETS = [
  { id: 'Phòng khách', short: 'Khách', subtitle: 'Không gian sinh hoạt chung', glow: 'rgba(245,158,11,0.16)', accent: '#f59e0b', image: roomLivingImg },
  { id: 'Nhà bếp', short: 'Bếp', subtitle: 'Đèn bếp & thiết bị nấu nướng', glow: 'rgba(251,146,60,0.16)', accent: '#fb923c', image: roomKitchenImg },
  { id: 'Phòng tắm', short: 'Tắm', subtitle: 'Máy giặt & bình nóng lạnh', glow: 'rgba(56,189,248,0.16)', accent: '#38bdf8', image: roomBathroomImg },
  { id: 'Phòng ngủ', short: 'Ngủ', subtitle: 'Chiếu sáng dịu & điều hòa', glow: 'rgba(167,139,250,0.16)', accent: '#a78bfa', image: roomBedroomImg },
  { id: 'Sân vườn', short: 'Vườn', subtitle: 'Đèn trụ & tưới cây ngoài trời', glow: 'rgba(52,211,153,0.16)', accent: '#34d399', image: roomGardenImg },
] as const;

export function getKindMeta(kind: string): KindMeta {
  return DEVICE_KINDS.find((k) => k.id === kind) ?? DEVICE_KINDS[DEVICE_KINDS.length - 1];
}

export function DeviceProductIcon({
  kind,
  isOn,
  size = 44,
}: {
  kind: string;
  isOn: boolean;
  size?: number;
}) {
  switch (kind) {
    case 'light':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          {isOn && (
            <>
              <circle cx="24" cy="19" r="17" fill="#fbbf24" fillOpacity="0.22" />
              <line x1="24" y1="2" x2="24" y2="5" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="10" y1="8" x2="12.5" y2="10.5" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="38" y1="8" x2="35.5" y2="10.5" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="5" y1="20" x2="8.5" y2="20" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="43" y1="20" x2="39.5" y2="20" stroke="#fcd34d" strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
          <path
            d="M24 8C17.4 8 12.5 13 12.5 19.2c0 4.2 2.2 7.3 4.2 9.4.9.9 1.4 2.1 1.6 3.4h11.4c.2-1.3.7-2.5 1.6-3.4 2-2.1 4.2-5.2 4.2-9.4C35.5 13 30.6 8 24 8Z"
            fill={isOn ? '#fde68a' : '#334155'}
            stroke={isOn ? '#f59e0b' : '#64748b'}
            strokeWidth="1.6"
          />
          <path
            d="M17.5 17.5c0-3.4 2.6-5.8 5.5-6"
            stroke={isOn ? '#ffffff' : '#94a3b8'}
            strokeOpacity={isOn ? '0.85' : '0.4'}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M21 29.5v-5.5l3 2.2 3-2.2v5.5"
            stroke={isOn ? '#b45309' : '#64748b'}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="18" y="32" width="12" height="3.2" rx="1.2" fill="#94a3b8" />
          <rect x="18.6" y="35.6" width="10.8" height="3.2" rx="1.2" fill="#64748b" />
          <path d="M20.5 39.2h7c0 1.8-1.5 3-3.5 3s-3.5-1.2-3.5-3Z" fill="#475569" />
        </svg>
      );

    case 'lamp_garden':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          {isOn && <circle cx="24" cy="14" r="14" fill="#fbbf24" fillOpacity="0.22" />}
          <ellipse cx="24" cy="42" rx="13" ry="2.4" fill={isOn ? '#166534' : '#1e293b'} />
          <path d="M16 10h16l2 2.8H14L16 10Z" fill="#334155" stroke="#64748b" strokeWidth="1.1" />
          <rect
            x="17"
            y="12.8"
            width="14"
            height="10.5"
            rx="1.5"
            fill={isOn ? '#fef08a' : '#1e293b'}
            stroke={isOn ? '#f59e0b' : '#64748b'}
            strokeWidth="1.5"
          />
          <line x1="21.5" y1="13" x2="21.5" y2="23" stroke={isOn ? '#d97706' : '#475569'} strokeWidth="1.2" />
          <line x1="26.5" y1="13" x2="26.5" y2="23" stroke={isOn ? '#d97706' : '#475569'} strokeWidth="1.2" />
          <rect x="19" y="23.3" width="10" height="2.6" rx="1" fill="#475569" />
          <rect x="21.3" y="25.9" width="5.4" height="14.5" fill="#334155" stroke="#64748b" strokeWidth="1.1" />
          <rect x="17.5" y="39.5" width="13" height="2.5" rx="1" fill="#475569" />
        </svg>
      );

    case 'fan':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect x="22" y="31" width="4" height="9" rx="1.5" fill="#64748b" />
          <ellipse cx="24" cy="41" rx="9" ry="2.8" fill="#475569" stroke="#64748b" strokeWidth="1.2" />
          <circle
            cx="24"
            cy="20"
            r="13.5"
            fill={isOn ? '#0c4a6e' : '#1e293b'}
            fillOpacity={isOn ? '0.55' : '0.85'}
            stroke={isOn ? '#38bdf8' : '#64748b'}
            strokeWidth="1.8"
          />
          <g className={isOn ? 'animate-fan-spin' : undefined}>
            <path d="M24 20c-1.8-4.5-1.2-9.2 1.8-9.8 2.8-.6 4.4 3.4 2.4 7.6L24 20Z" fill={isOn ? '#7dd3fc' : '#64748b'} />
            <path d="M24 20c-4.7 1.2-9.1-.1-9.1-3 0-2.8 4.1-4.1 7.6-1.9L24 20Z" fill={isOn ? '#38bdf8' : '#475569'} />
            <path d="M24 20c3.1 3.7 4.4 8.2 2.1 9.6-2.4 1.5-5.6-1.6-5.2-6L24 20Z" fill={isOn ? '#0ea5e9' : '#526378'} />
          </g>
          <circle cx="24" cy="20" r="3" fill={isOn ? '#e0f2fe' : '#94a3b8'} stroke={isOn ? '#0284c7' : '#334155'} strokeWidth="1.2" />
        </svg>
      );

    case 'washer':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect
            x="9"
            y="6"
            width="30"
            height="36"
            rx="4"
            fill={isOn ? '#e2e8f0' : '#334155'}
            stroke={isOn ? '#60a5fa' : '#64748b'}
            strokeWidth="1.6"
          />
          <rect x="9" y="13.5" width="30" height="1.2" fill={isOn ? '#94a3b8' : '#475569'} />
          <rect x="13" y="8.8" width="8" height="3" rx="0.8" fill={isOn ? '#cbd5e1' : '#475569'} />
          <circle cx="25.5" cy="10.2" r="2.1" fill="#64748b" />
          <rect x="30" y="8.9" width="5.5" height="2.6" rx="0.8" fill={isOn ? '#0ea5e9' : '#1e293b'} />
          <circle cx="24" cy="28" r="9.6" fill={isOn ? '#1e3a8a' : '#1e293b'} stroke={isOn ? '#94a3b8' : '#64748b'} strokeWidth="2.4" />
          <g className={isOn ? 'animate-drum-spin' : undefined}>
            <path d="M16.8 29.2c2.2-2.2 4.6-2.2 7.2 0 2.6 2.2 5 2.2 7.2 0a7.2 7.2 0 0 1-14.4 0Z" fill={isOn ? '#38bdf8' : '#334155'} fillOpacity={isOn ? '0.88' : '0.45'} />
            <circle cx="21" cy="25" r="1.4" fill={isOn ? '#e0f2fe' : '#475569'} fillOpacity={isOn ? '0.8' : '0.4'} />
            <circle cx="27.5" cy="26.2" r="1" fill={isOn ? '#bae6fd' : '#475569'} fillOpacity={isOn ? '0.8' : '0.3'} />
          </g>
          <path d="M18.5 22.8a7 7 0 0 1 6.5-2" stroke="#ffffff" strokeOpacity={isOn ? '0.65' : '0.25'} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'tv':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="qgTvScreenOn" x1="8" y1="10" x2="40" y2="31" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="45%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <rect x="6" y="10" width="36" height="23" rx="3" fill="#0f172a" stroke={isOn ? '#a78bfa' : '#475569'} strokeWidth="2" />
          <rect
            x="8.5"
            y="12.5"
            width="31"
            height="18"
            rx="1.5"
            fill={isOn ? 'url(#qgTvScreenOn)' : '#1e293b'}
          />
          {isOn ? (
            <>
              <path d="M8.5 26.5 18 19l6.5 5 6.5-6.5 8.5 9V30.5h-31V26.5Z" fill="#0f172a" fillOpacity="0.28" />
              <circle cx="15" cy="17.5" r="2.2" fill="#fde047" fillOpacity="0.9" />
            </>
          ) : (
            <path d="M11 15l8-1.5-5 15" stroke="#475569" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
          )}
          <circle cx="24" cy="31.8" r="0.9" fill={isOn ? '#34d399' : '#ef4444'} />
          <path d="M21 33h6l1 4h-8l1-4Z" fill="#475569" />
          <rect x="14" y="37" width="20" height="2.4" rx="1.2" fill="#64748b" />
        </svg>
      );

    case 'ac':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect
            x="6"
            y="11"
            width="36"
            height="16.5"
            rx="4"
            fill={isOn ? '#e2e8f0' : '#334155'}
            stroke={isOn ? '#22d3ee' : '#64748b'}
            strokeWidth="1.6"
          />
          <rect x="10" y="21.5" width="28" height="3.2" rx="1.2" fill="#1e293b" />
          <line x1="12" y1="23.2" x2="36" y2="23.2" stroke={isOn ? '#67e8f9' : '#475569'} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="30" y="14.5" width="8" height="3.6" rx="1" fill="#0f172a" />
          {isOn && (
            <>
              <circle cx="35.8" cy="16.3" r="1" fill="#22d3ee" />
              <rect x="31.5" y="15.8" width="2.8" height="1" rx="0.5" fill="#67e8f9" />
            </>
          )}
          {isOn && (
            <g className="animate-breeze" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round">
              <path d="M14 31c0 2-1.5 3.5-2.5 5" />
              <path d="M21 31c0 2.5-.8 4.2-1.5 6" />
              <path d="M28 31c0 2.5.8 4.2 1.5 6" />
              <path d="M35 31c0 2 1.5 3.5 2.5 5" />
            </g>
          )}
        </svg>
      );

    case 'heater':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect
            x="9"
            y="10"
            width="30"
            height="21"
            rx="10.5"
            fill={isOn ? '#f1f5f9' : '#334155'}
            stroke={isOn ? '#fb7185' : '#64748b'}
            strokeWidth="1.7"
          />
          <rect x="13" y="14" width="14" height="13" rx="6.5" fill="#0f172a" fillOpacity="0.14" />
          <circle cx="24" cy="20.5" r="4.6" fill={isOn ? '#ffe4e6' : '#1e293b'} stroke={isOn ? '#f43f5e' : '#64748b'} strokeWidth="1.4" />
          <path
            d="M24 17.5c1.5 1.7 2.2 2.9 2.2 3.8a2.2 2.2 0 1 1-4.4 0c0-.9.7-2.1 2.2-3.8Z"
            fill={isOn ? '#f43f5e' : '#64748b'}
          />
          <rect x="16" y="31" width="3.5" height="9" rx="1.2" fill="#38bdf8" fillOpacity={isOn ? '0.9' : '0.45'} />
          <rect x="28.5" y="31" width="3.5" height="9" rx="1.2" fill="#fb7185" fillOpacity={isOn ? '0.95' : '0.45'} />
          <rect x="14.5" y="38.5" width="6.5" height="2" rx="1" fill="#64748b" />
          <rect x="27" y="38.5" width="6.5" height="2" rx="1" fill="#64748b" />
        </svg>
      );

    case 'sprinkler':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <ellipse cx="24" cy="39" rx="15" ry="3.6" fill={isOn ? '#15803d' : '#1e293b'} stroke={isOn ? '#22c55e' : '#475569'} strokeWidth="1.2" />
          <rect x="21.5" y="25" width="5" height="14" rx="1.5" fill="#475569" stroke="#64748b" strokeWidth="1.1" />
          <path d="M18 22h12l-1.8 4h-8.4L18 22Z" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
          <circle cx="24" cy="21" r="2.2" fill={isOn ? '#38bdf8' : '#64748b'} />
          {isOn && (
            <g className="animate-spray" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round">
              <path d="M21 19C16 14 11 13 7 15" />
              <path d="M22.5 18C19.5 12 16 9 12.5 8" />
              <path d="M25.5 18C28.5 12 32 9 35.5 8" />
              <path d="M27 19C32 14 37 13 41 15" />
              <circle cx="9.5" cy="19" r="1.2" fill="#7dd3fc" stroke="none" />
              <circle cx="38.5" cy="19" r="1.2" fill="#7dd3fc" stroke="none" />
            </g>
          )}
        </svg>
      );

    case 'rice_cooker':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <path d="M17 12h14c0-2.5-3-4-7-4s-7 1.5-7 4Z" fill="#475569" />
          <path
            d="M11 17c0-4.2 5.8-6.5 13-6.5s13 2.3 13 6.5v16c0 4.5-3.2 7-8 7H19c-4.8 0-8-2.5-8-7V17Z"
            fill={isOn ? '#e2e8f0' : '#334155'}
            stroke={isOn ? '#fb923c' : '#64748b'}
            strokeWidth="1.6"
          />
          <line x1="11" y1="20.5" x2="37" y2="20.5" stroke={isOn ? '#94a3b8' : '#475569'} strokeWidth="1.5" />
          <rect x="17" y="25.5" width="14" height="8" rx="3" fill="#0f172a" />
          <circle cx="21" cy="29.5" r="1.7" fill={isOn ? '#fb923c' : '#475569'} />
          <circle cx="27" cy="29.5" r="1.7" fill={isOn ? '#34d399' : '#475569'} />
          {isOn && (
            <g className="animate-breeze" stroke="#fdba74" strokeWidth="1.8" strokeLinecap="round">
              <path d="M20 7.5c0-1.8 1.2-2.8 1.2-4" />
              <path d="M26 7.5c0-1.8 1.2-2.8 1.2-4" />
            </g>
          )}
        </svg>
      );

    default:
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect
            x="10"
            y="6"
            width="28"
            height="36"
            rx="6"
            fill={isOn ? '#e2e8f0' : '#334155'}
            stroke={isOn ? '#34d399' : '#64748b'}
            strokeWidth="1.7"
          />
          <rect x="15" y="13" width="18" height="22" rx="4" fill="#1e293b" />
          <rect x="19" y="19" width="3" height="7" rx="1.2" fill={isOn ? '#cbd5e1' : '#64748b'} />
          <rect x="26" y="19" width="3" height="7" rx="1.2" fill={isOn ? '#cbd5e1' : '#64748b'} />
          <circle cx="24" cy="30" r="2" fill={isOn ? '#34d399' : '#475569'} />
          <circle cx="24" cy="9.8" r="1.5" fill={isOn ? '#10b981' : '#64748b'} />
        </svg>
      );
  }
}
