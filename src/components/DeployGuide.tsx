import { useState } from 'react';
import { Check, Copy, FolderTree, KeyRound, Terminal, Webhook } from 'lucide-react';
import {
  CURL_TESTS,
  DIRECTORY_TREE,
  INSTALL_STEPS,
  PASSWORD_CHANGE_STEPS,
  type CommandBlock,
} from '../data/deployBundle';

function CopyBlock({
  title,
  note,
  command,
  id,
  copiedId,
  onCopy,
}: CommandBlock & {
  id: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[16px] border border-[#1e2836] bg-[#111720]">
      <div className="flex items-start justify-between gap-3 border-b border-[#1e2836] px-4 py-3.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#eef2f6]">{title}</h3>
          {note && <p className="mt-1 text-xs text-[#8b9bb0]">{note}</p>}
        </div>
        <button
          type="button"
          onClick={() => onCopy(id, command)}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[9px] border border-[#1e2836] bg-[#090d12] px-2.5 text-xs font-medium text-[#eef2f6] whitespace-nowrap hover:border-[#2c3a4e] hover:bg-[#17202c]"
        >
          {copiedId === id ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#34d399]" />
              Đã chép
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Chép
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto bg-[#090d12] px-4 py-3.5">
        <pre className="font-mono text-[12.5px] leading-relaxed text-[#dbe4ee]">
          <code>{command}</code>
        </pre>
      </div>
    </div>
  );
}

export function DeployGuide() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#1e2836] pb-4">
        <h1 className="text-lg font-semibold text-[#eef2f6]">Triển khai trên Ubuntu 24.04</h1>
        <p className="mt-0.5 text-sm text-[#8b9bb0]">
          Cây thư mục, lệnh cài đặt dịch vụ systemd, reload Nginx, kiểm tra curl và cách đổi mật khẩu.
        </p>
      </div>

      {/* Directory tree */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <FolderTree className="h-4 w-4 text-[#f59e0b]" />
          <h2 className="text-base font-semibold text-[#eef2f6]">Cây thư mục /opt/quangia</h2>
        </div>
        <CopyBlock
          id="tree"
          title="Cấu trúc file trên VPS"
          command={DIRECTORY_TREE}
          copiedId={copiedId}
          onCopy={handleCopy}
        />
      </section>

      {/* Install steps */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[#f59e0b]" />
          <h2 className="text-base font-semibold text-[#eef2f6]">Các bước cài đặt</h2>
        </div>
        <div className="space-y-3">
          {INSTALL_STEPS.map((block, idx) => (
            <CopyBlock
              key={block.title}
              id={`install-${idx}`}
              {...block}
              copiedId={copiedId}
              onCopy={handleCopy}
            />
          ))}
        </div>
      </section>

      {/* Curl tests */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-[#38bdf8]" />
          <h2 className="text-base font-semibold text-[#eef2f6]">Lệnh kiểm tra curl minh họa</h2>
        </div>
        <div className="space-y-3">
          {CURL_TESTS.map((block, idx) => (
            <CopyBlock
              key={block.title}
              id={`curl-${idx}`}
              {...block}
              copiedId={copiedId}
              onCopy={handleCopy}
            />
          ))}
        </div>
      </section>

      {/* Password rotation */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#34d399]" />
          <h2 className="text-base font-semibold text-[#eef2f6]">Cách đổi mật khẩu sau này</h2>
        </div>
        <div className="space-y-3">
          {PASSWORD_CHANGE_STEPS.map((block, idx) => (
            <CopyBlock
              key={block.title}
              id={`pw-${idx}`}
              {...block}
              copiedId={copiedId}
              onCopy={handleCopy}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
