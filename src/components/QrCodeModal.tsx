import React, { useEffect, useState } from 'react';
import { Download, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';

interface QrCodeModalProps {
  text: string | null;
  title?: string;
  onClose: () => void;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({ text, title, onClose }) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    setErr(null);
    const payload = text.length > 1500 ? text.slice(0, 1500) : text;
    void QRCode.toDataURL(payload, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((e) => {
        if (!cancelled) setErr(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [text]);

  useEffect(() => {
    if (!text) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [text, onClose]);

  if (!text) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `LikePaste-QR-${Date.now()}.png`;
    a.click();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2.5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-menu-pop flex max-h-[calc(100vh-20px)] w-full max-w-[min(320px,calc(100vw-20px))] flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/96 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <QrCode className="h-4 w-4 text-blue-500" />
            <span>{title || '手机扫码传输'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center gap-2.5 overflow-y-auto p-3">
          {err ? (
            <div className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-500">
              生成二维码失败：{err}
            </div>
          ) : dataUrl ? (
            <div className="shrink-0 rounded-2xl border border-slate-900/8 bg-white p-2.5 shadow-inner">
              <img
                src={dataUrl}
                alt="QR Code"
                className="h-[clamp(112px,calc(100vh-195px),208px)] w-[clamp(112px,calc(100vh-195px),208px)] object-contain"
              />
            </div>
          ) : (
            <div className="flex h-[clamp(112px,calc(100vh-195px),208px)] w-[clamp(112px,calc(100vh-195px),208px)] shrink-0 items-center justify-center text-xs text-slate-400">
              正在生成...
            </div>
          )}

          <p className="line-clamp-2 w-full rounded-xl bg-slate-900/[0.04] px-2.5 py-1.5 text-center font-mono text-[10.5px] break-all text-slate-500 dark:bg-white/[0.05] dark:text-slate-400">
            {text.length > 1500 ? `${text.slice(0, 120)}...（已截取前 1500 字符）` : text}
          </p>

          <div className="flex w-full items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!dataUrl}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-500 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              保存二维码 PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
