import { useState } from 'react';
import { Code2, Download, LayoutGrid, Terminal } from 'lucide-react';
import { LiveSimulator } from './components/LiveSimulator';
import { CodeExplorer, downloadTextFile } from './components/CodeExplorer';
import { DeployGuide } from './components/DeployGuide';
import { DEPLOY_FILES } from './data/deployBundle';

type TabKey = 'preview' | 'code' | 'deploy';

function SmartHomeMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="19"
      height="19"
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

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('preview');

  const handleDownloadServer = () => {
    const serverFile = DEPLOY_FILES.find((f) => f.id === 'server');
    if (serverFile) {
      downloadTextFile(serverFile.downloadName, serverFile.content);
    }
  };

  return (
    <div
      className="min-h-screen text-[#eef2f6]"
      style={{
        background:
          'radial-gradient(760px 360px at 50% -140px, rgba(245, 158, 11, 0.06), transparent 72%), #090d12',
      }}
    >
      {/* 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-[#1e2836] bg-[#090d12]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Brand mark + title */}
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-base font-bold tracking-tight text-[#eef2f6]"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#f59e0b]/30 bg-gradient-to-br from-[#f59e0b]/20 to-[#f59e0b]/5 text-[#f59e0b]">
              <SmartHomeMark />
            </span>
            <span>Quản Gia Nhà</span>
          </button>

          {/* Zone 2: Concise navigation tabs with modern icons */}
          <nav aria-label="Điều hướng chính" className="flex items-center gap-4 sm:gap-7">
            {(
              [
                { key: 'preview', label: 'Xem thử', Icon: LayoutGrid },
                { key: 'code', label: 'Mã nguồn', Icon: Code2 },
                { key: 'deploy', label: 'Triển khai', Icon: Terminal },
              ] as const
            ).map(({ key, label, Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-1 text-sm font-medium transition-colors ${
                    active
                      ? 'border-[#f59e0b] text-[#eef2f6]'
                      : 'border-transparent text-[#8b9bb0] hover:text-[#eef2f6]'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#f59e0b]' : 'text-[#5d6c80]'}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={handleDownloadServer}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#f59e0b] px-3.5 py-2 text-xs font-bold text-[#090d12] transition-colors hover:bg-[#fbbf24] sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            Tải server.py
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-9">
        {activeTab === 'preview' && <LiveSimulator />}
        {activeTab === 'code' && <CodeExplorer />}
        {activeTab === 'deploy' && <DeployGuide />}
      </main>
    </div>
  );
}
