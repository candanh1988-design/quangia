import { useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Cloud,
  Cog,
  Copy,
  Download,
  FileCode2,
  FileKey,
  Globe,
  Network,
  Package,
} from 'lucide-react';
import { DEPLOY_FILES, type DeployFile } from '../data/deployBundle';

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function getFileIcon(id: DeployFile['id']) {
  switch (id) {
    case 'server':
      return FileCode2;
    case 'tuya':
      return Cloud;
    case 'camera':
      return Camera;
    case 'camera_env':
      return FileKey;
    case 'requirements':
      return Package;
    case 'web':
      return Globe;
    case 'systemd':
      return Cog;
    case 'nginx':
      return Network;
    case 'readme':
      return BookOpen;
  }
}

export function CodeExplorer() {
  const [selectedId, setSelectedId] = useState<DeployFile['id']>('web');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFile = DEPLOY_FILES.find((f) => f.id === selectedId) ?? DEPLOY_FILES[0];
  const lineCount = activeFile.content.split('\n').length;
  const byteSize = new TextEncoder().encode(activeFile.content).length;
  const kbText = (byteSize / 1024).toFixed(1);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-[#1e2836] pb-4">
        <h1 className="text-lg font-semibold text-[#eef2f6]">Mã nguồn triển khai hoàn chỉnh</h1>
        <p className="mt-0.5 text-sm text-[#8b9bb0]">
          Toàn bộ file nguyên bản không rút gọn — đã có thêm{' '}
          <span className="font-mono text-[#eef2f6]">camera_agent.py</span> cho camera WiFi Yoosee (RTSP).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* File selector */}
        <nav
          aria-label="Chọn file mã nguồn"
          className="flex gap-2 overflow-x-auto pb-1 lg:col-span-3 lg:flex-col lg:overflow-visible"
        >
          {DEPLOY_FILES.map((file) => {
            const active = file.id === activeFile.id;
            const Icon = getFileIcon(file.id);
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedId(file.id)}
                className={`flex shrink-0 items-center gap-3 rounded-[13px] border px-3.5 py-3 text-left transition-colors lg:w-full ${
                  active
                    ? 'border-[#f59e0b]/45 bg-gradient-to-r from-[#f59e0b]/10 to-[#111720] text-[#eef2f6]'
                    : 'border-[#1e2836] bg-[#111720] text-[#8b9bb0] hover:border-[#2c3a4e] hover:bg-[#151d28] hover:text-[#eef2f6]'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-[#f59e0b]/15 text-[#f59e0b]' : 'bg-[#17202c] text-[#5d6c80]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold">{file.label}</div>
                  <div className="mt-0.5 hidden text-[11px] text-[#8b9bb0] lg:block">
                    {file.language}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active file content */}
        <div className="min-w-0 lg:col-span-9">
          <div className="overflow-hidden rounded-[16px] border border-[#1e2836] bg-[#111720]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1e2836] px-4 py-3.5">
              <div className="min-w-0">
                <div className="truncate font-mono text-sm font-semibold text-[#eef2f6]">
                  {activeFile.targetPath}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#8b9bb0] tabular-nums">
                  <span>{activeFile.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lineCount} dòng</span>
                  <span aria-hidden="true">·</span>
                  <span>{kbText} KB</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[#1e2836] bg-[#090d12] px-3 text-xs font-semibold text-[#eef2f6] whitespace-nowrap hover:border-[#2c3a4e] hover:bg-[#17202c]"
                >
                  {copiedId === activeFile.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#34d399]" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(activeFile.downloadName, activeFile.content)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[#f59e0b] px-3 text-xs font-bold text-[#090d12] whitespace-nowrap hover:bg-[#fbbf24]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải xuống
                </button>
              </div>
            </div>

            <p className="border-b border-[#1e2836] bg-[#0e141c] px-4 py-2.5 text-xs text-[#8b9bb0]">
              {activeFile.description}
            </p>

            <div className="max-h-[620px] overflow-auto bg-[#090d12] p-4">
              <pre className="font-mono text-[12.5px] leading-relaxed text-[#dbe4ee]">
                <code>{activeFile.content}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
