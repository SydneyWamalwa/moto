import { useEffect, useState } from 'react';
import { Download, Link2, Loader2, Share2, X as Close, Check } from 'lucide-react';
import { canShareFiles, downloadBlob, shareImage, shareLink } from '../lib/share';

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.7-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z" /></svg>
);
const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white"><path d="M12 7.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4Zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0ZM21.1 8a5.4 5.4 0 0 0-1.5-3.8A5.4 5.4 0 0 0 15.8 2.7C14.3 2.6 9.7 2.6 8.2 2.7A5.4 5.4 0 0 0 4.4 4.2 5.4 5.4 0 0 0 2.9 8c-.1 1.5-.1 6.1 0 7.6a5.4 5.4 0 0 0 1.5 3.8 5.4 5.4 0 0 0 3.8 1.5c1.5.1 6.1.1 7.6 0a5.4 5.4 0 0 0 3.8-1.5 5.4 5.4 0 0 0 1.5-3.8c.1-1.5.1-6.1 0-7.6Zm-2 9.3a3 3 0 0 1-1.7 1.7c-1.2.5-4 .4-5.4.4s-4.2.1-5.4-.4a3 3 0 0 1-1.7-1.7c-.5-1.2-.4-4-.4-5.3s-.1-4.2.4-5.4A3 3 0 0 1 6.6 5c1.2-.5 4-.4 5.4-.4s4.2-.1 5.4.4a3 3 0 0 1 1.7 1.7c.5 1.2.4 4 .4 5.4s.1 4.1-.4 5.3Z" /></svg>
);
const XIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white"><path d="M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.3 4.7H5.5l11.2 14.5Z" /></svg>
);

export interface ShareSheetProps {
  title: string;
  text: string;
  url?: string;
  filename: string;
  render: () => Promise<Blob>;
  onClose: () => void;
}

export function ShareSheet({ title, text, url, filename, render, onClose }: ShareSheetProps) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const files = canShareFiles();

  useEffect(() => {
    let alive = true;
    render().then((b) => { if (!alive) return; setBlob(b); setPreview(URL.createObjectURL(b)); }).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const system = async () => blob && (await shareImage(blob, filename, text, url));

  const to = async (target: 'whatsapp' | 'instagram' | 'x') => {
    if (!blob) return;
    if (files && (await system())) return;
    if (target === 'instagram') {
      downloadBlob(blob, filename);
      setNote('Image saved. Open Instagram, tap + → Story, and pick it from your gallery.');
      return;
    }
    shareLink(target, text, url);
    if (target === 'whatsapp') setNote('Tip: for WhatsApp Status, download the image and post it from WhatsApp → Updates.');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="safe-bottom max-h-[95vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-900 p-5 animate-fadeUp sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="btn-icon h-9 w-9" aria-label="Close"><Close className="h-4 w-4" /></button>
        </div>

        <div className="mx-auto mb-5 aspect-[9/16] w-48 overflow-hidden rounded-2xl bg-ink-800 shadow-2xl ring-1 ring-white/10 sm:w-56">
          {preview ? <img src={preview} alt="Story preview" className="h-full w-full object-cover" />
            : <div className="grid h-full place-items-center">{error ? <p className="p-4 text-center text-xs text-ink-400">{error}</p> : <Loader2 className="h-6 w-6 animate-spin text-moto-500" />}</div>}
        </div>

        {files && (
          <button disabled={!blob} onClick={() => void system()} className="btn-primary mb-4 w-full py-3 text-base">
            <Share2 className="h-5 w-5" /> Share to your story
          </button>
        )}

        <div className="grid grid-cols-5 gap-2">
          <Target label="WhatsApp" bg="bg-[#25D366]" onClick={() => void to('whatsapp')} disabled={!blob}><WhatsAppIcon /></Target>
          <Target label="Instagram" bg="bg-gradient-to-br from-[#feda75] via-[#d62976] to-[#4f5bd5]" onClick={() => void to('instagram')} disabled={!blob}><InstagramIcon /></Target>
          <Target label="X" bg="bg-black ring-1 ring-white/20" onClick={() => void to('x')} disabled={!blob}><XIcon /></Target>
          <Target label="Save" bg="bg-white/10" onClick={() => blob && downloadBlob(blob, filename)} disabled={!blob}><Download className="h-5 w-5" /></Target>
          <Target label={copied ? 'Copied' : 'Copy'} bg="bg-white/10" onClick={() => { void navigator.clipboard.writeText(url ? `${text} ${url}` : text); setCopied(true); }}>
            {copied ? <Check className="h-5 w-5" /> : <Link2 className="h-5 w-5" />}
          </Target>
        </div>
        {note && <p className="mt-4 rounded-xl bg-white/5 p-3 text-xs text-ink-300">{note}</p>}
        {!files && <p className="mt-4 text-center text-[11px] text-ink-400">On your phone, “Share to your story” opens WhatsApp Status, Instagram Stories and X directly.</p>}
      </div>
    </div>
  );
}

function Target({ label, bg, children, onClick, disabled }: { label: string; bg: string; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="flex flex-col items-center gap-1.5 text-[11px] font-medium text-ink-300 transition hover:text-white disabled:opacity-40">
      <span className={`grid h-12 w-12 place-items-center rounded-full ${bg}`}>{children}</span>
      {label}
    </button>
  );
}
