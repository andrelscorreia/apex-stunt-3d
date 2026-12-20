import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import {
  Camera,
  ChevronRight,
  Download,
  Flame,
  Globe,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
  Wrench,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Map as MapIcon,
  Home,
} from 'lucide-react';
import { BikeConfig, BikeModelId, ControlInput, HudSnapshot, SaveData } from './game/types';
import { loadSaveData, saveSaveData } from './game/storage';
import { LEVELS, LevelDef } from './game/levels';
import { CameraPreset, GameEngineHandle, StuntCanvas } from './components/StuntCanvas';
import { GarageDock } from './components/GarageDock';
import { PeerHostStatus, QrControllerModal } from './components/QrControllerModal';
import { downloadProjectZip, GoogleSitesModal } from './components/GoogleSitesModal';
import { LevelSelectModal } from './components/LevelSelectModal';
import { MobileControllerView } from './components/MobileControllerView';

type Screen = 'title' | 'play' | 'garage';

const PEER_PREFIX = 'apexstunt-';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpmRatio: 0,
  airborne: false,
  airTime: 0,
  wheelieActive: false,
  wheelieAngleDeg: 0,
  stoppieActive: false,
  nitroRatio: 0.8,
  nitroActive: false,
  score: 0,
  comboPoints: 0,
  comboLabel: '',
  comboCount: 0,
  progress: 0,
  elapsedTime: 0,
  checkpointIndex: 0,
  totalCheckpoints: 3,
  state: 'preview',
  lastCallout: null,
  crashReason: '',
  flipsTotal: 0,
  maxHeightM: 0,
};

export default function App() {
  // Parse URL params for direct QR Phone Controller or Google Sites Preview embed
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlMode = urlParams.get('mode');
  const urlRoom = (urlParams.get('sala') || urlParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  if (urlMode === 'controller' && urlRoom.length >= 3) {
    return <MobileControllerView roomCode={urlRoom} />;
  }

  return <StuntGameApp initialEmbedPreview={urlMode === 'preview'} />;
}

function StuntGameApp({ initialEmbedPreview }: { initialEmbedPreview: boolean }) {
  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [screen, setScreen] = useState<Screen>('title');
  const [isEmbedPreview, setIsEmbedPreview] = useState(initialEmbedPreview);
  const [levelId, setLevelId] = useState<string>(LEVELS[0].id);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('dynamic');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [finishData, setFinishData] = useState<HudSnapshot['finishStats'] | null>(null);

  // Modals
  const [qrOpen, setQrOpen] = useState(false);
  const [sitesOpen, setSitesOpen] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(false);

  // QR PeerJS WebRTC host pairing state (100% static — works on GitHub Pages without a Node server)
  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode());
  const [peerStatus, setPeerStatus] = useState<PeerHostStatus>('initializing');
  const [peerError, setPeerError] = useState<string>('');
  const [controllersCount, setControllersCount] = useState(0);
  const peerRef = useRef<Peer | null>(null);
  const connectionsRef = useRef<Set<DataConnection>>(new Set());

  // Fullscreen state (native API with CSS fallback inside restricted iframes)
  const [isFullscreen, setIsFullscreen] = useState(false);

  const engineRef = useRef<GameEngineHandle | null>(null);
  const externalInputRef = useRef<ControlInput>({ throttle: 0, brake: 0, lean: 0, nitro: false });
  const metaActionRef = useRef<(action: string) => void>(() => {});

  // Detect touch-capable device so mobile players inside Google Sites get on-screen controls automatically
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  // Track native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        setIsFullscreen(false);
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
        setIsFullscreen(true);
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      // Fallback visual toggle when browser/iframe denies fullscreen
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  const currentLevel: LevelDef = useMemo(
    () => LEVELS.find((l) => l.id === levelId) ?? LEVELS[0],
    [levelId]
  );

  // Persist save changes to localStorage
  useEffect(() => {
    saveSaveData(save);
  }, [save]);

  // PeerJS WebRTC host room for direct phone QR controller pairing
  useEffect(() => {
    let disposed = false;
    setPeerStatus('initializing');
    setPeerError('');
    connectionsRef.current.clear();
    setControllersCount(0);

    const peer = new Peer(`${PEER_PREFIX}${roomCode}`, {
      config: { iceServers: ICE_SERVERS },
    });
    peerRef.current = peer;

    peer.on('open', () => {
      if (!disposed) {
        setPeerStatus('ready');
        setPeerError('');
      }
    });

    peer.on('connection', (conn) => {
      if (disposed) {
        conn.close();
        return;
      }

      conn.on('open', () => {
        if (disposed) return;
        connectionsRef.current.add(conn);
        setControllersCount(connectionsRef.current.size);
        setPeerStatus('connected');
      });

      conn.on('data', (raw) => {
        try {
          const msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
          if (msg.type === 'input') {
            const a = Boolean(msg.a);
            const b = Boolean(msg.b);
            const x = Boolean(msg.x);
            const y = Boolean(msg.y);
            const dx = Number(msg.dx) || 0;
            const dy = Number(msg.dy) || 0;
            const fallbackLean = dx !== 0 ? dx : (dy < 0 ? -1 : dy > 0 ? 1 : 0);

            externalInputRef.current = {
              throttle: msg.throttle !== undefined ? Number(msg.throttle) || 0 : (a || b ? 1 : 0),
              brake: msg.brake !== undefined ? Number(msg.brake) || 0 : (x || y ? 1 : 0),
              lean: msg.lean !== undefined ? Number(msg.lean) || 0 : fallbackLean,
              nitro: Boolean(msg.nitro),
            };
          } else if (msg.type === 'meta' || msg.type === 'action') {
            metaActionRef.current(String(msg.action || ''));
          }
        } catch {
          // Ignore malformed packet
        }
      });

      const handleDisconnect = () => {
        connectionsRef.current.delete(conn);
        const count = connectionsRef.current.size;
        setControllersCount(count);
        if (!disposed) setPeerStatus(count > 0 ? 'connected' : 'ready');
        if (count === 0) {
          externalInputRef.current = { throttle: 0, brake: 0, lean: 0, nitro: false };
        }
      };

      conn.on('close', handleDisconnect);
      conn.on('error', handleDisconnect);
    });

    peer.on('error', (err) => {
      if (disposed) return;
      if (err.type === 'unavailable-id') {
        // Collision on 4-digit numeric room ID: regenerate seamlessly
        setRoomCode(generateRoomCode());
      } else {
        setPeerStatus('error');
        setPeerError(err.message || 'Erro de conexão PeerJS');
      }
    });

    return () => {
      disposed = true;
      connectionsRef.current.forEach((c) => c.close());
      connectionsRef.current.clear();
      peer.destroy();
      peerRef.current = null;
    };
  }, [roomCode]);

  // Send compact telemetry back to all connected phone controllers
  useEffect(() => {
    if (connectionsRef.current.size === 0) return;
    const payload = {
      type: 'telemetry',
      speedKmh: hud.speedKmh,
      wheelieActive: hud.wheelieActive,
      airborne: hud.airborne,
    };
    connectionsRef.current.forEach((conn) => {
      if (conn.open) conn.send(payload);
    });
  }, [hud.speedKmh, hud.wheelieActive, hud.airborne]);

  // ESC toggles pause during gameplay; F toggles fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        toggleFullscreen();
        return;
      }

      if (e.code === 'Escape' && screen === 'play' && !finishData) {
        if (qrOpen || sitesOpen || levelsOpen) {
          setQrOpen(false);
          setSitesOpen(false);
          setLevelsOpen(false);
        } else {
          setPaused((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, finishData, qrOpen, sitesOpen, levelsOpen, toggleFullscreen]);

  const handleHaptic = useCallback((pattern: 'landing' | 'flip' | 'crash' | 'finish') => {
    connectionsRef.current.forEach((conn) => {
      if (conn.open) conn.send({ type: 'haptic', pattern });
    });
  }, []);

  const handleFinishLevel = useCallback(
    (stats: { time: number; score: number; flips: number; maxHeight: number }) => {
      const lvl = currentLevel;
      const [s1, s2, s3] = lvl.targetScore;
      const stars = stats.score >= s3 ? 3 : stats.score >= s2 ? 2 : stats.score >= s1 ? 1 : 1;
      const creditsEarned = Math.round(250 + stars * 160 + Math.min(800, stats.score * 0.08));

      setSave((prev) => {
        const old = prev.levels[lvl.id];
        const isNewRecord = !old || stats.score > old.bestScore;
        setFinishData({
          time: stats.time,
          score: stats.score,
          stars,
          creditsEarned,
          bestScore: Math.max(old?.bestScore ?? 0, stats.score),
          isNewRecord,
        });
        return {
          ...prev,
          credits: prev.credits + creditsEarned,
          levels: {
            ...prev.levels,
            [lvl.id]: {
              completed: true,
              bestScore: Math.max(old?.bestScore ?? 0, stats.score),
              bestTime: old?.bestTime != null ? Math.min(old.bestTime, stats.time) : stats.time,
              stars: Math.max(old?.stars ?? 0, stars),
            },
          },
        };
      });
    },
    [currentLevel]
  );

  const startPlay = (lvl?: LevelDef) => {
    if (lvl) setLevelId(lvl.id);
    setFinishData(null);
    setPaused(false);
    setIsEmbedPreview(false);
    setScreen('play');
    setTimeout(() => engineRef.current?.triggerStartPlay(), 40);
  };

  const handleNextLevel = () => {
    const idx = LEVELS.findIndex((l) => l.id === levelId);
    const next = LEVELS[(idx + 1) % LEVELS.length];
    startPlay(next);
  };

  // Keep fresh PeerJS meta action handler (START / SELECT / CAMERA / RESTART)
  metaActionRef.current = (action: string) => {
    if (action === 'select') {
      setSave((prev) => ({ ...prev, soundMuted: !prev.soundMuted }));
    } else if (action === 'camera') {
      const next = engineRef.current?.cycleCamera();
      if (next) setCameraPreset(next);
    } else if (action === 'restart') {
      engineRef.current?.respawnCheckpoint();
    } else if (action === 'pause') {
      setPaused((p) => !p);
    } else if (action === 'start') {
      if (qrOpen) setQrOpen(false);
      if (screen !== 'play') {
        startPlay(currentLevel);
      } else if (finishData) {
        handleNextLevel();
      } else if (hud.state === 'crashed') {
        engineRef.current?.respawnCheckpoint();
      } else {
        setPaused((p) => !p);
      }
    }
  };

  const handleChangeBike = (next: BikeConfig) => {
    setSave((prev) => ({ ...prev, bike: next }));
  };

  const handleUnlockModel = (model: BikeModelId, price: number) => {
    setSave((prev) => {
      if (prev.unlockedModels.includes(model) || prev.credits < price) return prev;
      return {
        ...prev,
        credits: prev.credits - price,
        unlockedModels: [...prev.unlockedModels, model],
        bike: { ...prev.bike, model },
      };
    });
  };

  const handleUpgrade = (stat: keyof BikeConfig['upgrades'], cost: number) => {
    setSave((prev) => {
      const cur = prev.bike.upgrades[stat];
      if (cur >= 3 || prev.credits < cost) return prev;
      return {
        ...prev,
        credits: prev.credits - cost,
        bike: {
          ...prev.bike,
          upgrades: { ...prev.bike.upgrades, [stat]: cur + 1 },
        },
      };
    });
  };

  const setTouchInput = (patch: Partial<ControlInput>) => {
    externalInputRef.current = { ...externalInputRef.current, ...patch };
  };

  const canvasMode = screen === 'garage' ? 'garage' : screen === 'play' ? 'play' : 'preview';
  const totalStars = Object.values(save.levels).reduce((acc, l) => acc + l.stars, 0);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0E14] text-white select-none">
      {/* Persistent Full-Viewport 3D Stunt Canvas */}
      <div className="absolute inset-0">
        <StuntCanvas
          mode={canvasMode}
          level={currentLevel}
          bike={save.bike}
          soundMuted={save.soundMuted}
          cameraPreset={cameraPreset}
          externalInputRef={externalInputRef}
          keyboardPaused={paused || qrOpen || sitesOpen || levelsOpen}
          onHudUpdate={setHud}
          onFinishLevel={handleFinishLevel}
          onHaptic={handleHaptic}
          engineRef={engineRef}
        />
      </div>

      {/* === TITLE / GOOGLE SITES LIVE PREVIEW OVERLAY === */}
      {screen === 'title' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-5 sm:p-8">
          {/* Contrast scrim at bottom for crisp legibility */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#0B0E14]/92 via-[#0B0E14]/45 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#0B0E14]/70 to-transparent" />

          {/* Minimal Top Bar */}
          <header className="pointer-events-auto relative flex items-center justify-between gap-4">
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              Apex Stunt 3D
            </span>

            {!isEmbedPreview && (
              <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-medium text-slate-200">
                <button
                  onClick={() => setLevelsOpen(true)}
                  className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Pistas
                </button>
                <button
                  onClick={() => setScreen('garage')}
                  className="hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Garagem
                </button>
                <button
                  onClick={() => setQrOpen(true)}
                  className="flex items-center gap-1.5 hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <QrCode className="h-4 w-4" />
                  <span className="hidden sm:inline">Controle QR</span>
                </button>
                <button
                  onClick={() => setSitesOpen(true)}
                  className="flex items-center gap-1.5 hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <Globe className="h-4 w-4" />
                  <span className="hidden sm:inline">Google Sites</span>
                </button>
                <button
                  onClick={() => void downloadProjectZip()}
                  title="Baixar projeto (.zip)"
                  className="flex items-center gap-1.5 hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden md:inline">Baixar .zip</span>
                </button>
                <button
                  onClick={toggleFullscreen}
                  title={isFullscreen ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'}
                  className="flex items-center gap-1.5 hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  <span className="hidden md:inline">{isFullscreen ? 'Sair' : 'Tela cheia'}</span>
                </button>
              </div>
            )}
          </header>

          {/* Bottom Hero CTA Row (leaves center 3D stunt demo completely unobstructed!) */}
          <div className="pointer-events-auto relative flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div>
              {!isEmbedPreview ? (
                <div className="flex items-center gap-2 text-xs text-slate-300 mb-1.5">
                  <span>{currentLevel.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{currentLevel.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{totalStars}/15 estrelas</span>
                </div>
              ) : (
                <p className="text-xs text-slate-300 mb-1">Preview interativo em 3D</p>
              )}
              <h1 className="font-display text-3xl sm:text-5xl font-bold text-white leading-[1.05] text-balance">
                Rampas, empinadas e giros no ar
              </h1>
              {!isEmbedPreview && (
                <p className="mt-2 text-xs sm:text-sm text-slate-300 max-w-md">
                  W/↑ acelera · S/↓ freia · A/← empina e faz backflip · D/→ inclina e faz frontflip · Espaço nitro
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                onClick={() => startPlay(currentLevel)}
                className="flex items-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 font-display text-base font-bold text-[#0B0E14] shadow-lg transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" />
                Jogar Agora
              </button>

              {!isEmbedPreview && (
                <button
                  onClick={() => setScreen('garage')}
                  className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#121721]/90 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B2230] whitespace-nowrap"
                >
                  <Wrench className="h-4 w-4 text-amber-400" />
                  Garagem
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 3D GARAGE SHOWROOM === */}
      {screen === 'garage' && (
        <GarageDock
          bike={save.bike}
          credits={save.credits}
          unlockedModels={save.unlockedModels}
          onChangeBike={handleChangeBike}
          onUnlockModel={handleUnlockModel}
          onUpgrade={handleUpgrade}
          onBack={() => setScreen('title')}
          onPlayNow={() => startPlay(currentLevel)}
        />
      )}

      {/* === IN-GAME HUD === */}
      {screen === 'play' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
          {/* Top HUD Strip */}
          <div className="flex items-start justify-between gap-3">
            {/* Left: Track Progress & Time */}
            <div className="rounded-lg border border-white/10 bg-[#0B0E14]/82 px-3.5 py-2 min-w-[180px] sm:min-w-[240px]">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-display font-semibold text-white truncate">{currentLevel.name}</span>
                <span className="font-mono-num text-amber-400 font-semibold">{formatTime(hud.elapsedTime)}</span>
              </div>
              <div className="mt-1.5 relative h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full bg-amber-500 transition-[width] duration-75"
                  style={{ width: `${Math.round(hud.progress * 100)}%` }}
                />
              </div>
            </div>

            {/* Right: Score & Quick Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <div className="rounded-lg border border-white/10 bg-[#0B0E14]/82 px-3 py-1.5 text-right mr-1">
                <span className="block text-[10px] leading-none text-slate-400">Pontos</span>
                <span className="font-mono-num text-base font-bold text-white leading-tight">
                  {hud.score.toLocaleString('pt-BR')}
                </span>
              </div>

              <button
                onClick={() => setCameraPreset(engineRef.current?.cycleCamera() || 'dynamic')}
                title="Trocar câmera (C)"
                className="rounded-lg border border-white/10 bg-[#0B0E14]/82 p-2 text-slate-200 hover:bg-[#1B2230] hover:text-white transition-colors"
              >
                <Camera className="h-4 w-4" />
              </button>
              <button
                onClick={() => setSave((prev) => ({ ...prev, soundMuted: !prev.soundMuted }))}
                title={save.soundMuted ? 'Ativar som' : 'Silenciar'}
                className="rounded-lg border border-white/10 bg-[#0B0E14]/82 p-2 text-slate-200 hover:bg-[#1B2230] hover:text-white transition-colors"
              >
                {save.soundMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'}
                className="rounded-lg border border-white/10 bg-[#0B0E14]/82 p-2 text-slate-200 hover:bg-[#1B2230] hover:text-white transition-colors"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                onClick={() => setQrOpen(true)}
                title="Controle via QR Code"
                className={`rounded-lg border p-2 transition-colors ${
                  controllersCount > 0
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/10 bg-[#0B0E14]/82 text-slate-200 hover:bg-[#1B2230]'
                }`}
              >
                <QrCode className="h-4 w-4" />
              </button>
              <button
                onClick={() => engineRef.current?.restartLevel()}
                title="Reiniciar pista (R)"
                className="rounded-lg border border-white/10 bg-[#0B0E14]/82 p-2 text-slate-200 hover:bg-[#1B2230] hover:text-white transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={() => setPaused((p) => !p)}
                title="Pausar (Esc)"
                className="rounded-lg border border-white/10 bg-[#0B0E14]/82 p-2 text-slate-200 hover:bg-[#1B2230] hover:text-white transition-colors"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Center-Top Transient Trick Callout */}
          <div className="flex flex-col items-center justify-center min-h-[56px]">
            {hud.lastCallout && hud.state === 'playing' && (
              <div
                key={hud.lastCallout.id}
                className={`rounded-lg px-4 py-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight shadow-lg ${
                  hud.lastCallout.tone === 'green'
                    ? 'bg-emerald-500/90 text-[#0B0E14]'
                    : hud.lastCallout.tone === 'cyan'
                    ? 'bg-sky-500/90 text-[#0B0E14]'
                    : hud.lastCallout.tone === 'red'
                    ? 'bg-rose-500/90 text-white'
                    : 'bg-amber-500/95 text-[#0B0E14]'
                }`}
              >
                {hud.lastCallout.text}
                {hud.lastCallout.points > 0 && (
                  <span className="ml-2 font-mono-num text-base font-bold">
                    +{hud.lastCallout.points}
                  </span>
                )}
              </div>
            )}

            {hud.wheelieActive && !hud.lastCallout && hud.state === 'playing' && (
              <div className="rounded-md bg-[#0B0E14]/82 border border-amber-500/50 px-3 py-1 font-display text-sm font-bold text-amber-400">
                Empinada <span className="font-mono-num ml-1">{hud.wheelieAngleDeg}°</span>
              </div>
            )}
            {hud.stoppieActive && !hud.lastCallout && hud.state === 'playing' && (
              <div className="rounded-md bg-[#0B0E14]/82 border border-sky-400/50 px-3 py-1 font-display text-sm font-bold text-sky-300">
                Stoppie <span className="font-mono-num ml-1">{hud.wheelieAngleDeg}°</span>
              </div>
            )}
          </div>

          {/* Bottom Strip: Speedometer + Optional On-Screen Touch Controls */}
          <div className="flex items-end justify-between gap-4">
            {/* Left: Touch Pitch Controls OR Desktop Speedometer */}
            {isTouchDevice ? (
              <div className="pointer-events-auto flex items-center gap-2 touch-control">
                <button
                  onPointerDown={() => setTouchInput({ lean: -1 })}
                  onPointerUp={() => setTouchInput({ lean: 0 })}
                  onPointerCancel={() => setTouchInput({ lean: 0 })}
                  onPointerLeave={() => setTouchInput({ lean: 0 })}
                  className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-white/15 bg-[#0B0E14]/80 text-white active:bg-amber-500 active:text-[#0B0E14]"
                >
                  <ArrowLeft className="h-5 w-5" />
                  <span className="text-[10px] font-semibold">Empinar</span>
                </button>
                <button
                  onPointerDown={() => setTouchInput({ lean: 1 })}
                  onPointerUp={() => setTouchInput({ lean: 0 })}
                  onPointerCancel={() => setTouchInput({ lean: 0 })}
                  onPointerLeave={() => setTouchInput({ lean: 0 })}
                  className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-white/15 bg-[#0B0E14]/80 text-white active:bg-amber-500 active:text-[#0B0E14]"
                >
                  <ArrowRight className="h-5 w-5" />
                  <span className="text-[10px] font-semibold">Inclinar</span>
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-white/10 bg-[#0B0E14]/82 px-3.5 py-2 flex items-center gap-4">
                <div>
                  <span className="font-mono-num text-2xl font-bold leading-none text-white">
                    {hud.speedKmh}
                  </span>
                  <span className="ml-1 text-[11px] text-slate-400">km/h</span>
                </div>
                <div className="h-7 w-px bg-white/10" />
                <div className="w-24">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                    <span className="flex items-center gap-1">
                      <Flame className="h-3 w-3 text-sky-400" /> Nitro
                    </span>
                    <span className="font-mono-num">{Math.round(hud.nitroRatio * 100)}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                    <div
                      className={`h-full rounded-full transition-[width] duration-75 ${
                        hud.nitroActive ? 'bg-sky-300' : 'bg-sky-500'
                      }`}
                      style={{ width: `${Math.round(hud.nitroRatio * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Right: Touch Gas/Brake/Nitro OR Compact Key Hint */}
            {isTouchDevice ? (
              <div className="pointer-events-auto flex items-center gap-2 touch-control">
                <button
                  onPointerDown={() => setTouchInput({ nitro: true })}
                  onPointerUp={() => setTouchInput({ nitro: false })}
                  onPointerCancel={() => setTouchInput({ nitro: false })}
                  onPointerLeave={() => setTouchInput({ nitro: false })}
                  className="flex h-16 w-14 flex-col items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/20 text-sky-300 active:bg-sky-400 active:text-[#0B0E14]"
                >
                  <Flame className="h-5 w-5" />
                  <span className="text-[10px] font-semibold">Nitro</span>
                </button>
                <button
                  onPointerDown={() => setTouchInput({ brake: 1 })}
                  onPointerUp={() => setTouchInput({ brake: 0 })}
                  onPointerCancel={() => setTouchInput({ brake: 0 })}
                  onPointerLeave={() => setTouchInput({ brake: 0 })}
                  className="flex h-16 w-14 flex-col items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/20 text-rose-300 active:bg-rose-500 active:text-white"
                >
                  <ArrowDown className="h-5 w-5" />
                  <span className="text-[10px] font-semibold">Freio</span>
                </button>
                <button
                  onPointerDown={() => setTouchInput({ throttle: 1 })}
                  onPointerUp={() => setTouchInput({ throttle: 0 })}
                  onPointerCancel={() => setTouchInput({ throttle: 0 })}
                  onPointerLeave={() => setTouchInput({ throttle: 0 })}
                  className="flex h-16 w-20 flex-col items-center justify-center rounded-xl border border-amber-400/50 bg-amber-500 text-[#0B0E14] active:bg-amber-300"
                >
                  <ArrowUp className="h-6 w-6" />
                  <span className="text-[10px] font-bold">Gás</span>
                </button>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-3 rounded-lg border border-white/10 bg-[#0B0E14]/76 px-3 py-1.5 text-[11px] text-slate-300">
                <span><strong className="text-white">W/↑</strong> Acelerar</span>
                <span><strong className="text-white">S/↓</strong> Frear</span>
                <span><strong className="text-white">A/←</strong> Backflip</span>
                <span><strong className="text-white">D/→</strong> Frontflip</span>
                <span><strong className="text-white">Espaço</strong> Nitro</span>
                <span><strong className="text-white">R</strong> Reiniciar</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* === CRASH OVERLAY === */}
      {screen === 'play' && hud.state === 'crashed' && !finishData && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xs rounded-xl border border-rose-500/40 bg-[#121721] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-rose-400">{hud.crashReason || 'Queda!'}</h2>
            <p className="mt-1 text-xs text-slate-400">Volte rapidamente ao último checkpoint</p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={() => engineRef.current?.respawnCheckpoint()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-[#0B0E14] hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                Tentar novamente (R)
              </button>
              <button
                onClick={() => engineRef.current?.restartLevel()}
                className="w-full rounded-lg border border-white/10 bg-white/5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Reiniciar pista do início
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === PAUSE MENU === */}
      {screen === 'play' && paused && !finishData && !qrOpen && !sitesOpen && !levelsOpen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-xs rounded-xl border border-white/10 bg-[#121721] p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white text-center">Pausado</h2>
            <p className="text-xs text-slate-400 text-center mt-0.5 mb-5">{currentLevel.name}</p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => setPaused(false)}
                className="flex items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-[#0B0E14] hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                Continuar
              </button>
              <button
                onClick={() => {
                  setPaused(false);
                  engineRef.current?.restartLevel();
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
                Reiniciar pista
              </button>
              <button
                onClick={() => {
                  setPaused(false);
                  setLevelsOpen(true);
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
              >
                <MapIcon className="h-4 w-4" />
                Trocar pista
              </button>
              <button
                onClick={() => {
                  setPaused(false);
                  setScreen('garage');
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
              >
                <Wrench className="h-4 w-4 text-amber-400" />
                Ir para garagem
              </button>
              <button
                onClick={() => {
                  setPaused(false);
                  setScreen('title');
                }}
                className="flex items-center justify-center gap-2 rounded-lg py-2 text-xs text-slate-400 hover:text-white"
              >
                <Home className="h-3.5 w-3.5" />
                Menu inicial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === LEVEL COMPLETE OVERLAY === */}
      {screen === 'play' && finishData && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-amber-500/40 bg-[#121721] p-6 text-center shadow-2xl">
            <span className="text-xs font-medium text-amber-400">
              {finishData.isNewRecord ? 'Novo recorde!' : currentLevel.name}
            </span>
            <h2 className="font-display text-3xl font-bold text-white mt-0.5">Pista Concluída</h2>

            <div className="my-4 flex items-center justify-center gap-2">
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-8 w-8 ${
                    n <= finishData.stars ? 'fill-amber-400 text-amber-400' : 'text-white/15'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#0B0E14] p-3 mb-5">
              <div>
                <span className="block text-[10px] text-slate-400">Pontos</span>
                <span className="font-mono-num text-sm font-bold text-white">
                  {finishData.score.toLocaleString('pt-BR')}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Tempo</span>
                <span className="font-mono-num text-sm font-bold text-white">
                  {formatTime(finishData.time)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Créditos</span>
                <span className="font-mono-num text-sm font-bold text-emerald-400">
                  +{finishData.creditsEarned}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={handleNextLevel}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-[#0B0E14] hover:bg-amber-400"
              >
                Próxima pista
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => startPlay(currentLevel)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-xs font-medium text-white hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Repetir
                </button>
                <button
                  onClick={() => {
                    setFinishData(null);
                    setScreen('garage');
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-xs font-medium text-white hover:bg-white/10"
                >
                  <Wrench className="h-3.5 w-3.5 text-amber-400" />
                  Garagem
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === MODALS === */}
      <LevelSelectModal
        open={levelsOpen}
        onClose={() => setLevelsOpen(false)}
        levels={LEVELS}
        progressMap={save.levels}
        selectedLevelId={levelId}
        onSelectLevel={(lvl) => startPlay(lvl)}
      />

      <QrControllerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        roomCode={roomCode}
        onRegenerateRoom={() => setRoomCode(generateRoomCode())}
        peerStatus={peerStatus}
        peerError={peerError}
        controllersCount={controllersCount}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
      />

      <GoogleSitesModal
        open={sitesOpen}
        onClose={() => setSitesOpen(false)}
        onOpenPreviewMode={() => {
          setIsEmbedPreview(true);
          setScreen('title');
        }}
      />
    </div>
  );
}
