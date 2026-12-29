import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-[10px] border border-[#f59e0b]/40 bg-[#1a1408]/95 px-3.5 py-2 text-xs font-semibold text-[#fcd34d] shadow-lg backdrop-blur-sm whitespace-nowrap"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
      <span>Đang ngoại tuyến — đang dùng dữ liệu đã lưu</span>
    </div>
  );
}
