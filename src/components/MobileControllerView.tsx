import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import {
  Camera,
  Flame,
  Hash,
  Play,
  RotateCcw,
  Smartphone,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

interface MobileControllerViewProps {
  roomCode: string;
}

const PEER_PREFIX = 'apexstunt-';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

type DPadDir = { dx: number; dy: number };

export function MobileControllerView({ roomCode: initialRoomCode }: MobileControllerViewProps) {
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'closed'>('connecting');
  const [errorMsg, setErrorMsg] = useState('');
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [telemetry, setTelemetry] = useState({ speedKmh: 0, wheelieActive: false, airborne: false });

  // Visual pressed states for crisp tactile feedback
  const [dpadDir, setDpadDir] = useState<DPadDir>({ dx: 0, dy: 0 });
  const [pressedBtns, setPressedBtns] = useState({ a: false, b: false, x: false, y: false, nitro: false });

  // Manual room code modal
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [draftCode, setDraftCode] = useState(initialRoomCode);

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const inputRef = useRef({
    dx: 0,
    dy: 0,
    a: false,
    b: false,
    x: false,
    y: false,
    nitro: false,
  });
  const gyroLeanRef = useRef(0);
  const gyroEnabledRef = useRef(false);
  gyroEnabledRef.current = gyroEnabled;
  const dpadPointerIdRef = useRef<number | null>(null);
  const dpadRef = useRef<HTMLDivElement | null>(null);

  const connectToRoom = useCallback((targetRoom: string) => {
    const clean = targetRoom.replace(/\D/g, '').slice(0, 4);
    if (clean.length < 4) return;

    connRef.current?.close();
    connRef.current = null;
    peerRef.current?.destroy();
    peerRef.current = null;

    setStatus('connecting');
    setErrorMsg('');

    const peer = new Peer({
      config: { iceServers: ICE_SERVERS },
    });
    peerRef.current = peer;

    peer.on('open', () => {
      const conn = peer.connect(`${PEER_PREFIX}${clean}`, { reliable: true });
      connRef.current = conn;

      conn.on('open', () => {
        setStatus('connected');
        setErrorMsg('');
        navigator.vibrate?.(35);
      });

      conn.on('data', (raw) => {
        try {
          const msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
          if (msg.type === 'telemetry') {
            setTelemetry({
              speedKmh: Number(msg.speedKmh) || 0,
              wheelieActive: Boolean(msg.wheelieActive),
              airborne: Boolean(msg.airborne),
            });
          } else if (msg.type === 'haptic') {
            if (msg.pattern === 'crash') navigator.vibrate?.([45, 30, 80]);
            else if (msg.pattern === 'flip') navigator.vibrate?.(25);
            else if (msg.pattern === 'landing') navigator.vibrate?.(16);
            else if (msg.pattern === 'finish') navigator.vibrate?.([30, 40, 30, 40, 60]);
          }
        } catch {
          // Ignore malformed packet
        }
      });

      conn.on('close', () => {
        setStatus('closed');
      });

      conn.on('error', (err) => {
        setStatus('error');
        setErrorMsg(err.message || 'Falha na conexão com a tela');
      });
    });

    peer.on('error', (err) => {
      setStatus('error');
      if (err.type === 'peer-unavailable') {
        setErrorMsg(`Sala ${clean} não encontrada`);
      } else {
        setErrorMsg(err.message || 'Erro de rede');
      }
    });
  }, []);

  useEffect(() => {
    connectToRoom(roomCode);

    // Send input packets at 40Hz for responsive low-latency stunt control
    const sender = window.setInterval(() => {
      const conn = connRef.current;
      if (!conn || !conn.open) return;

      const cur = inputRef.current;
      // Map D-Pad (dx/dy) to stunt lean (-1 = empinar/backflip, +1 = inclinar/frontflip)
      const dpadLean = cur.dx !== 0 ? cur.dx : (cur.dy < 0 ? -1 : cur.dy > 0 ? 1 : 0);
      const lean = dpadLean !== 0 ? dpadLean : (gyroEnabledRef.current ? gyroLeanRef.current : 0);
      const throttle = cur.a || cur.b ? 1 : 0;
      const brake = cur.x || cur.y ? 1 : 0;

      conn.send({
        type: 'input',
        throttle,
        brake,
        lean,
        nitro: cur.nitro,
        dx: cur.dx,
        dy: cur.dy,
        a: cur.a,
        b: cur.b,
        x: cur.x,
        y: cur.y,
      });
    }, 25);

    return () => {
      window.clearInterval(sender);
      connRef.current?.close();
      peerRef.current?.destroy();
    };
  }, [roomCode, connectToRoom]);

  // Optional gyroscope lean (beta tilt in landscape)
  useEffect(() => {
    if (!gyroEnabled) {
      gyroLeanRef.current = 0;
      return;
    }
    const onOrient = (e: DeviceOrientationEvent) => {
      const beta = e.beta ?? 0;
      const mapped = Math.max(-1, Math.min(1, beta / 26));
      gyroLeanRef.current = Math.abs(mapped) < 0.08 ? 0 : mapped;
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [gyroEnabled]);

  const toggleGyro = async () => {
    const next = !gyroEnabled;
    if (next) {
      const req = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
        .requestPermission;
      if (typeof req === 'function') {
        try {
          const res = await req();
          if (res !== 'granted') return;
        } catch {
          return;
        }
      }
    }
    navigator.vibrate?.(12);
    setGyroEnabled(next);
  };

  const sendMeta = (action: 'start' | 'select' | 'camera' | 'restart') => {
    navigator.vibrate?.(15);
    if (connRef.current?.open) {
      connRef.current.send({ type: 'meta', action });
    }
  };

  const setFaceBtn = (key: 'a' | 'b' | 'x' | 'y' | 'nitro', active: boolean) => {
    inputRef.current[key] = active;
    setPressedBtns((prev) => (prev[key] === active ? prev : { ...prev, [key]: active }));
    if (active) navigator.vibrate?.(8);
  };

  // Cross D-Pad continuous pointer drag (smooth SNES feel)
  const updateDpadFromPoint = (clientX: number, clientY: number) => {
    const el = dpadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = (clientX - cx) / (rect.width / 2);
    const ny = (clientY - cy) / (rect.height / 2);
    const dist = Math.hypot(nx, ny);
    let dx = 0;
    let dy = 0;
    if (dist > 0.2) {
      if (Math.abs(nx) >= Math.abs(ny)) {
        dx = nx > 0 ? 1 : -1;
      } else {
        dy = ny > 0 ? 1 : -1;
      }
    }
    if (inputRef.current.dx !== dx || inputRef.current.dy !== dy) {
      inputRef.current.dx = dx;
      inputRef.current.dy = dy;
      setDpadDir({ dx, dy });
      if (dx !== 0 || dy !== 0) navigator.vibrate?.(7);
    }
  };

  const onDpadDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dpadPointerIdRef.current = e.pointerId;
    updateDpadFromPoint(e.clientX, e.clientY);
  };

  const onDpadMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== e.pointerId) return;
    updateDpadFromPoint(e.clientX, e.clientY);
  };

  const onDpadUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== e.pointerId) return;
    dpadPointerIdRef.current = null;
    inputRef.current.dx = 0;
    inputRef.current.dy = 0;
    setDpadDir({ dx: 0, dy: 0 });
  };

  const submitManualCode = () => {
    const clean = draftCode.replace(/\D/g, '').slice(0, 4);
    if (clean.length === 4) {
      setCodeModalOpen(false);
      if (clean === roomCode) connectToRoom(clean);
      else setRoomCode(clean);
    }
  };

  const isUpLit = dpadDir.dy < 0;
  const isDownLit = dpadDir.dy > 0;
  const isLeftLit = dpadDir.dx < 0;
  const isRightLit = dpadDir.dx > 0;

  return (
    <div className="fixed inset-0 flex flex-col justify-between bg-[#141821] text-white touch-control select-none overflow-hidden">
      {/* Top Status & Utility Bar */}
      <div className="flex items-center justify-between px-3 sm:px-5 py-2 border-b border-white/10 bg-[#0D1017]">
        <button
          onClick={() => {
            setDraftCode(roomCode);
            setCodeModalOpen(true);
          }}
          className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 active:bg-white/15"
        >
          {status === 'connected' ? (
            <Wifi className="h-4 w-4 text-emerald-400" />
          ) : (
            <WifiOff className={`h-4 w-4 ${status === 'error' ? 'text-rose-400' : 'text-amber-400'}`} />
          )}
          <div className="text-left leading-tight">
            <span className="block font-mono-num text-xs font-bold tracking-wider text-white">
              SALA {roomCode}
            </span>
            <span className="block text-[10px] text-slate-400">
              {status === 'connected'
                ? 'Conectado'
                : status === 'connecting'
                ? 'Conectando...'
                : errorMsg || 'Desconectado'}
            </span>
          </div>
        </button>

        {/* Live Telemetry */}
        <div className="flex items-center gap-2 font-mono-num text-xs sm:text-sm">
          <span className="font-bold text-amber-400">{telemetry.speedKmh} km/h</span>
          {telemetry.wheelieActive && <span className="text-[11px] font-semibold text-emerald-400">Empinada</span>}
          {telemetry.airborne && <span className="text-[11px] font-semibold text-sky-400">No ar</span>}
        </div>

        {/* Utility Buttons */}
        <div className="flex items-center gap-1.5">
          {status !== 'connected' && status !== 'connecting' && (
            <button
              onClick={() => connectToRoom(roomCode)}
              className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 active:bg-amber-500/30"
            >
              Reconectar
            </button>
          )}
          <button
            onClick={toggleGyro}
            className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border ${
              gyroEnabled
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-white/10 bg-white/5 text-slate-300'
            }`}
            aria-label="Giroscópio"
          >
            <Smartphone className="h-4 w-4" />
            <span className="hidden sm:inline">Giro</span>
          </button>
          <button
            onClick={() => sendMeta('camera')}
            aria-label="Trocar câmera"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-200 active:bg-white/15"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            onClick={() => sendMeta('restart')}
            aria-label="Reiniciar"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-200 active:bg-white/15"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tactile SNES-Inspired Stunt Gamepad Body */}
      <div className="flex flex-1 items-center justify-center px-3 py-3 sm:px-6 sm:py-4">
        <div className="relative flex w-full max-w-4xl flex-1 items-center justify-between gap-2 sm:gap-5 rounded-[2.75rem] border-2 border-white/10 bg-[#1B212E] px-4 py-4 sm:px-8 sm:py-6 shadow-[inset_0_2px_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.65)] max-h-[340px]">
          {/* LEFT: Cross D-Pad (Empinar / Backflip & Inclinar / Frontflip) */}
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className="flex items-center justify-between w-full px-1 mb-1.5 text-[9px] sm:text-[10px] font-semibold text-slate-400">
              <span className={isLeftLit || isUpLit ? 'text-amber-400' : ''}>Empinar</span>
              <span className={isRightLit || isDownLit ? 'text-amber-400' : ''}>Inclinar</span>
            </div>
            <div
              ref={dpadRef}
              onPointerDown={onDpadDown}
              onPointerMove={onDpadMove}
              onPointerUp={onDpadUp}
              onPointerCancel={onDpadUp}
              className="relative flex h-36 w-36 sm:h-44 sm:w-44 items-center justify-center rounded-full bg-[#11151E] shadow-[inset_0_4px_12px_rgba(0,0,0,0.8)] border border-white/5 touch-none"
            >
              {/* Horizontal bar */}
              <div className="absolute h-12 w-32 sm:h-14 sm:w-36 rounded-lg bg-[#272E3D] border border-white/10 shadow-md" />
              {/* Vertical bar */}
              <div className="absolute h-32 w-12 sm:h-36 sm:w-14 rounded-lg bg-[#272E3D] border border-white/10 shadow-md" />

              {/* Center dimple */}
              <div className="absolute h-6 w-6 rounded-full bg-[#1A202B] shadow-inner border border-white/5" />

              {/* Directional Arrow Indicators */}
              <span
                className={`absolute top-3 text-xs font-bold transition-colors ${
                  isUpLit ? 'text-amber-400' : 'text-slate-400/70'
                }`}
              >
                ▲
              </span>
              <span
                className={`absolute bottom-3 text-xs font-bold transition-colors ${
                  isDownLit ? 'text-amber-400' : 'text-slate-400/70'
                }`}
              >
                ▼
              </span>
              <span
                className={`absolute left-3.5 text-xs font-bold transition-colors ${
                  isLeftLit ? 'text-amber-400' : 'text-slate-400/70'
                }`}
              >
                ◀
              </span>
              <span
                className={`absolute right-3.5 text-xs font-bold transition-colors ${
                  isRightLit ? 'text-amber-400' : 'text-slate-400/70'
                }`}
              >
                ▶
              </span>
            </div>
          </div>

          {/* CENTER: Branding + SELECT / START Pills + NITRO Shortcut */}
          <div className="flex flex-col items-center justify-center gap-4 px-1">
            <div className="text-center hidden sm:block">
              <span className="font-display text-sm font-bold tracking-tight text-white/90">
                Apex Stunt 3D
              </span>
              <span className="block text-[10px] text-slate-400">Controle Sem Fio</span>
            </div>

            {/* Nitro center-right easy thumb button on narrow phones */}
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setFaceBtn('nitro', true);
              }}
              onPointerUp={() => setFaceBtn('nitro', false)}
              onPointerCancel={() => setFaceBtn('nitro', false)}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 sm:px-5 sm:py-3 font-display text-xs sm:text-sm font-bold transition-transform ${
                pressedBtns.nitro
                  ? 'scale-95 border-sky-300 bg-sky-400 text-[#0B0E14] shadow-[0_0_20px_rgba(56,189,248,0.6)]'
                  : 'border-sky-400/45 bg-sky-500/20 text-sky-300'
              }`}
            >
              <Flame className="h-4 w-4 sm:h-5 sm:w-5" />
              NITRO
            </button>

            <div className="flex items-center gap-3 sm:gap-5 pt-1">
              <button
                onClick={() => sendMeta('select')}
                className="flex flex-col items-center gap-1 active:scale-95"
              >
                <span className="flex h-4 w-11 sm:h-4 sm:w-12 -rotate-12 items-center justify-center rounded-full bg-[#384152] border border-white/15 shadow-md" />
                <span className="flex items-center gap-0.5 text-[9px] font-bold tracking-wider text-slate-300">
                  <Volume2 className="h-2.5 w-2.5" /> SOM
                </span>
              </button>

              <button
                onClick={() => sendMeta('start')}
                className="flex flex-col items-center gap-1 active:scale-95"
              >
                <span className="flex h-4 w-11 sm:h-4 sm:w-12 -rotate-12 items-center justify-center rounded-full bg-[#384152] border border-white/15 shadow-md" />
                <span className="flex items-center gap-0.5 text-[9px] font-bold tracking-wider text-slate-300">
                  <Play className="h-2.5 w-2.5 fill-current" /> START
                </span>
              </button>
            </div>
          </div>

          {/* RIGHT: SNES Diamond Face Buttons (A/B Acelerar, X/Y Frear) */}
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className="flex items-center justify-between w-full px-1 mb-1.5 text-[9px] sm:text-[10px] font-semibold text-slate-400">
              <span className={pressedBtns.x || pressedBtns.y ? 'text-rose-400' : ''}>Frear</span>
              <span className={pressedBtns.a || pressedBtns.b ? 'text-amber-400' : ''}>Acelerar</span>
            </div>
            <div className="relative h-36 w-36 sm:h-44 sm:w-44 rounded-full bg-[#11151E] shadow-[inset_0_4px_12px_rgba(0,0,0,0.8)] border border-white/5">
              {/* X (Top) — Frear */}
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFaceBtn('x', true);
                }}
                onPointerUp={() => setFaceBtn('x', false)}
                onPointerCancel={() => setFaceBtn('x', false)}
                aria-label="Frear (X)"
                className={`absolute left-1/2 top-2.5 -translate-x-1/2 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-bold transition-transform ${
                  pressedBtns.x
                    ? 'scale-92 border-rose-200 bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.6)]'
                    : 'border-rose-400/50 bg-[#2C1A22] text-rose-300 shadow-lg'
                }`}
              >
                X
              </button>

              {/* Y (Left) — Frear */}
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFaceBtn('y', true);
                }}
                onPointerUp={() => setFaceBtn('y', false)}
                onPointerCancel={() => setFaceBtn('y', false)}
                aria-label="Frear (Y)"
                className={`absolute left-2.5 top-1/2 -translate-y-1/2 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-bold transition-transform ${
                  pressedBtns.y
                    ? 'scale-92 border-rose-200 bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.6)]'
                    : 'border-rose-400/50 bg-[#2C1A22] text-rose-300 shadow-lg'
                }`}
              >
                Y
              </button>

              {/* A (Right) — Acelerar */}
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFaceBtn('a', true);
                }}
                onPointerUp={() => setFaceBtn('a', false)}
                onPointerCancel={() => setFaceBtn('a', false)}
                aria-label="Acelerar (A)"
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-bold transition-transform ${
                  pressedBtns.a
                    ? 'scale-92 border-amber-100 bg-amber-300 text-[#0B0E14] shadow-[0_0_18px_rgba(245,158,11,0.7)]'
                    : 'border-amber-400/70 bg-amber-500 text-[#0B0E14] shadow-lg'
                }`}
              >
                A
              </button>

              {/* B (Bottom) — Acelerar */}
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFaceBtn('b', true);
                }}
                onPointerUp={() => setFaceBtn('b', false)}
                onPointerCancel={() => setFaceBtn('b', false)}
                aria-label="Acelerar (B)"
                className={`absolute left-1/2 bottom-2.5 -translate-x-1/2 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-bold transition-transform ${
                  pressedBtns.b
                    ? 'scale-92 border-amber-100 bg-amber-300 text-[#0B0E14] shadow-[0_0_18px_rgba(245,158,11,0.7)]'
                    : 'border-amber-400/70 bg-amber-500 text-[#0B0E14] shadow-lg'
                }`}
              >
                B
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Bottom Hint */}
      <p className="pb-2 text-center text-[10px] text-slate-400/80">
        Gire o celular na horizontal para jogar com mais conforto · Toque em Sala {roomCode} para trocar o código
      </p>

      {/* Manual 4-Digit Room Code Modal */}
      {codeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="relative w-full max-w-xs rounded-xl border border-white/10 bg-[#121721] p-5 shadow-2xl">
            <button
              onClick={() => setCodeModalOpen(false)}
              aria-label="Fechar"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 mb-3">
              <Hash className="h-5 w-5 text-amber-400" />
              <h2 className="font-display text-lg font-bold text-white">Conectar à Sala</h2>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Digite o código de 4 números exibido na TV ou PC.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="1234"
              className="w-full rounded-lg border border-white/15 bg-[#0B0E14] px-4 py-3 text-center font-mono-num text-2xl font-bold tracking-[0.35em] text-amber-400 outline-none focus:border-amber-500"
            />
            <button
              onClick={submitManualCode}
              disabled={draftCode.replace(/\D/g, '').length < 4}
              className="mt-3 w-full rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-[#0B0E14] disabled:opacity-40 hover:bg-amber-400"
            >
              Conectar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
