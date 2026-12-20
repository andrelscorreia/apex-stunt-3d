import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

export type PeerHostStatus = 'initializing' | 'ready' | 'connected' | 'error';

interface QrControllerModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  onRegenerateRoom: () => void;
  peerStatus: PeerHostStatus;
  peerError?: string;
  controllersCount: number;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function QrControllerModal({
  open,
  onClose,
  roomCode,
  onRegenerateRoom,
  peerStatus,
  peerError,
  controllersCount,
  isFullscreen,
  onToggleFullscreen,
}: QrControllerModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const controllerUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?mode=controller&sala=${roomCode}`
      : '';

  useEffect(() => {
    if (!open || !controllerUrl) return;
    let active = true;
    QRCode.toDataURL(controllerUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0B0E14', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, controllerUrl]);

  if (!open) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(controllerUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative w-full max-w-md rounded-xl border border-white/10 bg-[#121721] p-6 shadow-2xl">
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">Controle pelo Celular</h2>
            <p className="text-xs text-slate-400">Conexão direta sem servidor — funciona na TV, PC e GitHub Pages</p>
          </div>
        </div>

        <div className="flex flex-col items-center rounded-xl border border-white/10 bg-[#0B0E14] p-5">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code da sala ${roomCode}`}
              className="h-48 w-48 rounded-lg bg-white p-1"
            />
          ) : (
            <div className="flex h-48 w-48 items-center justify-center rounded-lg bg-white/5 text-xs text-slate-400">
              Gerando QR code...
            </div>
          )}

          <div className="mt-4 flex items-center gap-4 text-sm">
            <div className="text-center">
              <span className="block text-[11px] text-slate-400">Sala</span>
              <span className="font-mono-num text-2xl font-bold tracking-[0.2em] text-amber-400">
                {roomCode}
              </span>
            </div>
            <div className="h-9 w-px bg-white/10" />
            <div className="flex flex-col items-start gap-0.5 text-xs">
              {controllersCount > 0 ? (
                <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                  <Wifi className="h-4 w-4" />
                  {controllersCount} conectado{controllersCount > 1 ? 's' : ''}
                </span>
              ) : peerStatus === 'ready' ? (
                <span className="flex items-center gap-1.5 text-slate-200">
                  <Wifi className="h-4 w-4 text-amber-400" />
                  Aguardando celular
                </span>
              ) : peerStatus === 'initializing' ? (
                <span className="flex items-center gap-1.5 text-slate-400">
                  <Wifi className="h-4 w-4 text-slate-400" />
                  Abrindo sala...
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-rose-400">
                  <WifiOff className="h-4 w-4" />
                  Sem sinal Peer
                </span>
              )}
              {peerStatus === 'error' && peerError && (
                <span className="text-[10px] text-rose-300/80 max-w-[160px] truncate">{peerError}</span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={copyLink}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-amber-400"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Link copiado' : 'Copiar link'}
          </button>
          <button
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Sair' : 'Tela cheia'}</span>
          </button>
          <button
            onClick={onRegenerateRoom}
            title="Gerar nova sala"
            className="flex items-center justify-center rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-slate-200 transition-colors hover:bg-white/10"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          Aponte a câmera do celular para o QR code. Ele vira um controle horizontal completo com direcional em cruz, botões A/B/X/Y, nitro, start, som e giroscópio opcional.
        </p>
      </div>
    </div>
  );
}
