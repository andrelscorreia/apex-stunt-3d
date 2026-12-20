import { useState } from 'react';
import { Check, Code2, Copy, Download, Globe, Monitor, Smartphone, X } from 'lucide-react';

export async function downloadProjectZip(): Promise<boolean> {
  const candidates = ['/api/download-zip', '/apex-stunt-3d.zip'];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) continue;
      const blob = await res.blob();
      if (blob.size < 1000) continue;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'apex-stunt-3d.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
      return true;
    } catch {
      // Try next candidate
    }
  }
  return false;
}

interface GoogleSitesModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPreviewMode: () => void;
}

export function GoogleSitesModal({ open, onClose, onOpenPreviewMode }: GoogleSitesModalProps) {
  const [sizePreset, setSizePreset] = useState<'wide' | 'compact' | 'mobile'>('wide');
  const [copiedField, setCopiedField] = useState<'url' | 'iframe' | null>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  if (!open) return null;

  const handleDownload = async () => {
    setDownloadState('loading');
    const ok = await downloadProjectZip();
    setDownloadState(ok ? 'done' : 'error');
    window.setTimeout(() => setDownloadState('idle'), 2600);
  };

  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://seu-usuario.github.io/apex-stunt-3d/';
  const previewUrl = `${baseUrl}?mode=preview`;

  const iframeHeight = sizePreset === 'wide' ? 560 : sizePreset === 'compact' ? 400 : 480;
  const iframeCode = `<iframe src="${previewUrl}" width="100%" height="${iframeHeight}" style="border:0;border-radius:12px;overflow:hidden;" allow="autoplay; fullscreen; gyroscope; accelerometer" allowfullscreen loading="lazy"></iframe>`;

  const copyText = async (text: string, field: 'url' | 'iframe') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative w-full max-w-2xl rounded-xl border border-white/10 bg-[#121721] p-6 shadow-2xl">
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">Integrar no Google Sites</h2>
            <p className="text-xs text-slate-400">Exiba o preview animado em 3D diretamente na sua página</p>
          </div>
        </div>

        {/* Interactive Size Preview Mockup */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-xs font-medium text-slate-300">Formato do preview no site</span>
          <div className="flex items-center gap-1 rounded-lg bg-[#0B0E14] p-1 border border-white/10">
            <button
              onClick={() => setSizePreset('wide')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                sizePreset === 'wide' ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> 16:9
            </button>
            <button
              onClick={() => setSizePreset('compact')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                sizePreset === 'compact' ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" /> Card
            </button>
            <button
              onClick={() => setSizePreset('mobile')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                sizePreset === 'mobile' ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Celular
            </button>
          </div>
        </div>

        <div className="mb-5 flex justify-center rounded-xl border border-white/10 bg-[#0B0E14] p-4">
          <div
            className={`relative overflow-hidden rounded-lg border border-white/10 bg-[#121721] transition-all ${
              sizePreset === 'wide'
                ? 'w-full aspect-video max-h-52'
                : sizePreset === 'compact'
                ? 'w-3/4 h-40'
                : 'w-48 h-52'
            }`}
          >
            <img
              src="/src/assets/images/stunt_hero_banner_1797734951788.jpg"
              alt="Pré-visualização do Apex Stunt 3D no Google Sites"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
            <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
              <div>
                <p className="font-display text-base font-bold text-white leading-tight">Apex Stunt 3D</p>
                <p className="text-[11px] text-slate-300">Demo 3D ao vivo</p>
              </div>
              <button
                onClick={() => {
                  onClose();
                  onOpenPreviewMode();
                }}
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0B0E14] hover:bg-amber-400 whitespace-nowrap"
              >
                Testar agora
              </button>
            </div>
          </div>
        </div>

        {/* Copy URL */}
        <div className="mb-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            1. URL direta para colar em Inserir → Incorporar no Google Sites
          </label>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={previewUrl}
              className="flex-1 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-200 outline-none"
            />
            <button
              onClick={() => copyText(previewUrl, 'url')}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0B0E14] hover:bg-amber-400 whitespace-nowrap"
            >
              {copiedField === 'url' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedField === 'url' ? 'Copiado' : 'Copiar URL'}
            </button>
          </div>
        </div>

        {/* Copy iframe code */}
        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            2. Ou código HTML iframe (Incorporar código)
          </label>
          <div className="flex items-start gap-2">
            <textarea
              readOnly
              rows={2}
              value={iframeCode}
              className="flex-1 resize-none rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-[11px] text-slate-300 outline-none"
            />
            <button
              onClick={() => copyText(iframeCode, 'iframe')}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
            >
              {copiedField === 'iframe' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedField === 'iframe' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
          <p className="text-xs leading-relaxed text-slate-400">
            Com <span className="font-mono text-slate-200">?mode=preview</span>, o visitante vê a moto em ação ao vivo. Basta clicar em <strong className="text-slate-200">Jogar</strong> para controlar.
          </p>
          <button
            onClick={handleDownload}
            disabled={downloadState === 'loading'}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 disabled:opacity-60 whitespace-nowrap"
          >
            {downloadState === 'done' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Download className="h-3.5 w-3.5" />}
            {downloadState === 'loading'
              ? 'Baixando...'
              : downloadState === 'done'
              ? 'Baixado!'
              : downloadState === 'error'
              ? 'Falha ao baixar'
              : 'Baixar projeto (.zip)'}
          </button>
        </div>
      </div>
    </div>
  );
}
