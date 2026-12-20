import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BikeConfig, ControlInput, HudSnapshot } from '../game/types';
import { LevelDef } from '../game/levels';
import { buildBikeRig, BikeRig } from '../game/bikeBuilder';
import { buildLevelTrack, BuiltTrack } from '../game/trackBuilder';
import {
  computePreviewAiInput,
  createInitialPhysicsState,
  PhysicsEvent,
  PhysicsState,
  respawnAtCheckpoint,
  stepPhysics,
} from '../game/physics';
import { StuntAudioEngine } from '../game/audio';

export type CameraPreset = 'dynamic' | 'side' | 'chase';

export interface GameEngineHandle {
  restartLevel: () => void;
  respawnCheckpoint: () => void;
  setPaused: (paused: boolean) => void;
  cycleCamera: () => CameraPreset;
  setCameraPreset: (preset: CameraPreset) => void;
  triggerStartPlay: () => void;
}

interface StuntCanvasProps {
  mode: 'play' | 'preview' | 'garage';
  level: LevelDef;
  bike: BikeConfig;
  soundMuted: boolean;
  cameraPreset: CameraPreset;
  externalInputRef: React.MutableRefObject<ControlInput>;
  keyboardPaused?: boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFinishLevel: (stats: { time: number; score: number; flips: number; maxHeight: number }) => void;
  onHaptic?: (pattern: 'landing' | 'flip' | 'crash' | 'finish') => void;
  engineRef: React.MutableRefObject<GameEngineHandle | null>;
}

const MAX_PARTICLES = 120;

// Module-scope reusable math helpers (zero GC inside tick)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function createSkyTexture(topHex: string, horizonHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.55, horizonHex);
  grad.addColorStop(0.75, horizonHex);
  grad.addColorStop(1.0, '#0F141B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

interface ActiveParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  kind: 'dust' | 'spark' | 'smoke' | 'confetti';
}

export function StuntCanvas({
  mode,
  level,
  bike,
  soundMuted,
  cameraPreset,
  externalInputRef,
  keyboardPaused,
  onHudUpdate,
  onFinishLevel,
  onHaptic,
  engineRef,
}: StuntCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Store latest props inside refs so React state changes never tear down WebGL
  const modeRef = useRef(mode);
  const levelRef = useRef(level);
  const bikeRef = useRef(bike);
  const camPresetRef = useRef(cameraPreset);
  const pausedRef = useRef(Boolean(keyboardPaused));
  const mutedRef = useRef(soundMuted);
  const onHudRef = useRef(onHudUpdate);
  const onFinishRef = useRef(onFinishLevel);
  const onHapticRef = useRef(onHaptic);

  modeRef.current = mode;
  levelRef.current = level;
  bikeRef.current = bike;
  camPresetRef.current = cameraPreset;
  pausedRef.current = Boolean(keyboardPaused);
  mutedRef.current = soundMuted;
  onHudRef.current = onHudUpdate;
  onFinishRef.current = onFinishLevel;
  onHapticRef.current = onHaptic;

  // Flags that trigger hot scene rebuilds without recreating renderer
  const dirtyLevelRef = useRef<string>('');
  const dirtyBikeRef = useRef<string>('');
  const dirtyModeRef = useRef<string>('');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (SwiftShader / llvmpipe / WARP)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = levelRef.current.theme.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Scene & Studio Environment reflections (RoomEnvironment)
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 500),
      0.1,
      480
    );
    camera.position.set(-4, 3.2, 13);

    // OrbitControls strictly for Garage showroom mode
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.enablePan = false;
    orbit.minDistance = 2.8;
    orbit.maxDistance = 7.2;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.minPolarAngle = 0.25;
    orbit.target.set(0, 0.72, 0);
    orbit.enabled = false;

    // 3-Point Warm/Cool Lighting Rig
    const hemi = new THREE.HemisphereLight(0x8ab4e8, 0x3b2c20, 1.0);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe0b2, 2.2);
    sun.position.set(-18, 26, 22);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 90;
      const d = 22;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
    }
    scene.add(sun);
    scene.add(sun.target);

    const rim = new THREE.DirectionalLight(0xc7dcff, 0.75);
    rim.position.set(14, 10, -18);
    scene.add(rim);

    // Sky Dome
    const skyGeo = new THREE.SphereGeometry(260, 20, 14);
    let skyTex = createSkyTexture(levelRef.current.theme.skyTop, levelRef.current.theme.skyHorizon);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Garage Showroom Stage Group
    const garageGroup = new THREE.Group();
    garageGroup.visible = false;
    const garageFloorGeo = new THREE.CylinderGeometry(3.4, 3.6, 0.22, 48);
    const garageFloorMat = new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.28,
      metalness: 0.45,
    });
    const turntableMesh = new THREE.Mesh(garageFloorGeo, garageFloorMat);
    turntableMesh.position.y = -0.11;
    turntableMesh.receiveShadow = true;
    garageGroup.add(turntableMesh);

    const ringGeo = new THREE.TorusGeometry(3.38, 0.032, 10, 64);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.005;
    garageGroup.add(ringMesh);

    const studioFloorGeo = new THREE.PlaneGeometry(80, 80);
    studioFloorGeo.rotateX(-Math.PI / 2);
    const studioFloorMat = new THREE.MeshStandardMaterial({ color: 0x0f131a, roughness: 0.42, metalness: 0.2 });
    const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    studioFloor.position.y = -0.22;
    studioFloor.receiveShadow = true;
    garageGroup.add(studioFloor);

    const shadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.4), contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    garageGroup.add(contactShadow);
    scene.add(garageGroup);

    // Instanced Particle System (dust, sparks, smoke)
    const particleGeo = new THREE.SphereGeometry(0.14, 6, 6);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
    particleMesh.frustumCulled = false;
    particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(particleMesh);
    const particles: ActiveParticle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 0, kind: 'dust',
    }));
    let particleCursor = 0;

    const spawnParticle = (x: number, y: number, vx: number, vy: number, kind: ActiveParticle['kind']) => {
      const p = particles[particleCursor];
      particleCursor = (particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = (Math.random() - 0.5) * 0.45;
      p.vx = vx;
      p.vy = vy;
      p.vz = (Math.random() - 0.5) * 1.4;
      p.life = 0;
      p.maxLife = kind === 'spark' ? 0.34 + Math.random() * 0.25 : 0.48 + Math.random() * 0.32;
      p.scale = kind === 'spark' ? 0.38 : 0.65 + Math.random() * 0.6;
      p.kind = kind;
    };

    // Audio synthesizer
    const audio = new StuntAudioEngine();
    audio.setMuted(mutedRef.current);

    // Dynamic Track & Bike references
    let currentTrack: BuiltTrack | null = null;
    let bikeRig: BikeRig | null = null;
    let physics: PhysicsState = createInitialPhysicsState(
      levelRef.current,
      bikeRef.current,
      modeRef.current === 'preview'
    );
    let camShake = 0;
    let frontSus = 0.2;
    let frontSusVel = 0;
    let rearSus = 0.2;
    let rearSusVel = 0;
    let lastCallout: HudSnapshot['lastCallout'] = null;
    let calloutSeq = 1;
    let calloutTimer = 0;
    let finishReported = false;
    let hudAccum = 0;

    const applyTheme = (lvl: LevelDef, isGarage: boolean) => {
      if (isGarage) {
        scene.background = new THREE.Color(0x0c1017);
        scene.fog = new THREE.FogExp2(0x0c1017, 0.045);
        skyDome.visible = false;
        hemi.color.set(0xdde8f8);
        hemi.groundColor.set(0x1f2430);
        hemi.intensity = 1.15;
        sun.color.set(0xfff1dc);
        sun.intensity = 2.4;
        sun.position.set(5, 8, 7);
        sun.target.position.set(0, 0.7, 0);
        renderer.toneMappingExposure = 1.18;
      } else {
        const th = lvl.theme;
        scene.background = new THREE.Color(th.fogColor);
        scene.fog = new THREE.FogExp2(th.fogColor, th.fogDensity);
        skyTex.dispose();
        skyTex = createSkyTexture(th.skyTop, th.skyHorizon);
        skyMat.map = skyTex;
        skyMat.needsUpdate = true;
        skyDome.visible = true;
        hemi.color.set(th.hemiSky);
        hemi.groundColor.set(th.hemiGround);
        hemi.intensity = th.hemiIntensity;
        sun.color.set(th.sunColor);
        sun.intensity = th.sunIntensity;
        renderer.toneMappingExposure = th.exposure;
      }
    };

    const rebuildTrack = (lvl: LevelDef) => {
      if (currentTrack) {
        scene.remove(currentTrack.group);
        currentTrack.dispose();
      }
      currentTrack = buildLevelTrack(lvl, maxAniso);
      scene.add(currentTrack.group);
      dirtyLevelRef.current = lvl.id;
    };

    const rebuildBike = (cfg: BikeConfig) => {
      if (bikeRig) {
        scene.remove(bikeRig.root);
        bikeRig.dispose();
      }
      bikeRig = buildBikeRig(cfg);
      scene.add(bikeRig.root);
      dirtyBikeRef.current = JSON.stringify(cfg);
    };

    const resetRun = (asPreview: boolean) => {
      physics = createInitialPhysicsState(levelRef.current, bikeRef.current, asPreview);
      finishReported = false;
      lastCallout = null;
      calloutTimer = 0;
      camShake = 0;
      // Reset checkpoint flag colors
      if (currentTrack) {
        currentTrack.checkpointFlags.forEach((flag) => {
          const mat = flag.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0xf59e0b);
          mat.emissive.setHex(0xf59e0b);
        });
      }
    };

    rebuildTrack(levelRef.current);
    rebuildBike(bikeRef.current);
    applyTheme(levelRef.current, modeRef.current === 'garage');
    dirtyModeRef.current = modeRef.current;

    // Expose imperative controls to React parent
    engineRef.current = {
      restartLevel: () => {
        audio.unlock();
        resetRun(false);
      },
      respawnCheckpoint: () => {
        audio.unlock();
        respawnAtCheckpoint(physics, levelRef.current, bikeRef.current);
        lastCallout = null;
        calloutTimer = 0;
      },
      setPaused: (p: boolean) => {
        pausedRef.current = p;
        if (physics.mode === 'playing' || physics.mode === 'paused') {
          physics.mode = p ? 'paused' : 'playing';
        }
      },
      cycleCamera: () => {
        const order: CameraPreset[] = ['dynamic', 'side', 'chase'];
        const next = order[(order.indexOf(camPresetRef.current) + 1) % order.length];
        camPresetRef.current = next;
        return next;
      },
      setCameraPreset: (p: CameraPreset) => {
        camPresetRef.current = p;
      },
      triggerStartPlay: () => {
        audio.unlock();
        resetRun(false);
      },
    };

    // Keyboard input listener
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      audio.unlock();
      keys.add(e.code);

      if (e.code === 'KeyR' && modeRef.current === 'play') {
        if (physics.mode === 'crashed') {
          respawnAtCheckpoint(physics, levelRef.current, bikeRef.current);
        } else {
          resetRun(false);
        }
      }
      if (e.code === 'KeyC' && modeRef.current === 'play') {
        engineRef.current?.cycleCamera();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onPointerDown = () => audio.unlock();

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDown);

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Warm up shaders on hardware GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Main loop with software-WebGL pacing via afterDraw
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    const events: PhysicsEvent[] = [];

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let garageAngle = 0.55;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      audio.setMuted(mutedRef.current);

      const curMode = modeRef.current;
      const curLevel = levelRef.current;
      const curBike = bikeRef.current;

      // Handle hot updates (bike customization / level switch / mode switch)
      const bikeKey = JSON.stringify(curBike);
      if (bikeKey !== dirtyBikeRef.current) {
        rebuildBike(curBike);
      }
      if (curLevel.id !== dirtyLevelRef.current) {
        rebuildTrack(curLevel);
        if (curMode !== 'garage') {
          applyTheme(curLevel, false);
          resetRun(curMode === 'preview');
        }
      }
      if (curMode !== dirtyModeRef.current) {
        dirtyModeRef.current = curMode;
        const isGarage = curMode === 'garage';
        garageGroup.visible = isGarage;
        if (currentTrack) currentTrack.group.visible = !isGarage;
        particleMesh.visible = !isGarage;
        orbit.enabled = isGarage;
        applyTheme(curLevel, isGarage);
        if (isGarage) {
          camera.position.set(3.4, 1.55, 3.6);
          camera.fov = 42;
          camera.updateProjectionMatrix();
          orbit.target.set(0, 0.72, 0);
          orbit.update();
          audio.updateEngine(0, 0, false, false);
        } else {
          camera.fov = 52;
          camera.updateProjectionMatrix();
          resetRun(curMode === 'preview');
          if (bikeRig) {
            camera.position.set(physics.x - 4, physics.y + 3.2, 13);
            camera.lookAt(physics.x + 3, physics.y + 0.8, 0);
          }
        }
      }

      if (curMode === 'garage' && bikeRig) {
        // Sleek interactive 3D showroom turntable
        garageAngle += rawDt * 0.22;
        bikeRig.root.position.set(0, 0.75, 0);
        bikeRig.root.rotation.set(0, garageAngle * 0.25, 0);
        // Subtle breathing suspension preview in garage so players see the helical coil working!
        const demoComp = 0.14 + Math.sin(now * 0.0022) * 0.08;
        const halfWB = bikeRig.spec.wheelbase * 0.5;
        bikeRig.frontForkLower.position.set(halfWB - demoComp * 0.105, -0.18 + demoComp * 0.24, 0);
        bikeRig.rearSwingarm.rotation.z = -demoComp * 0.26;
        // Aim & compress rear coil spring between top frame mount and swingarm mount
        const cS = Math.cos(bikeRig.rearSwingarm.rotation.z);
        const sS = Math.sin(bikeRig.rearSwingarm.rotation.z);
        const swX = bikeRig.rearSwingarm.position.x + bikeRig.rearShockMountSwing.x * cS - bikeRig.rearShockMountSwing.y * sS;
        const swY = bikeRig.rearSwingarm.position.y + bikeRig.rearShockMountSwing.x * sS + bikeRig.rearShockMountSwing.y * cS;
        const dxS = swX - bikeRig.rearShockMountTop.x;
        const dyS = swY - bikeRig.rearShockMountTop.y;
        const curLen = Math.max(0.14, Math.hypot(dxS, dyS));
        bikeRig.rearShockPivot.rotation.z = Math.atan2(dxS, -dyS);
        bikeRig.rearShockSpring.scale.y = Math.max(0.46, Math.min(1.18, curLen / bikeRig.rearShockRestLen));
        bikeRig.riderTorso.rotation.z = -0.06 + Math.sin(now * 0.0018) * 0.02;
        bikeRig.flameRear.visible = false;
        bikeRig.flameGlow.visible = false;
        bikeRig.headlightBeam.visible = false;
        orbit.update();
      } else if (bikeRig) {
        // Combine keyboard + phone QR / touch external input
        const kbThrottle = keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0;
        const kbBrake = keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0;
        const kbLeft = keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0;
        const kbRight = keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0;
        const kbNitro = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');
        const ext = externalInputRef.current;

        const input: ControlInput =
          curMode === 'preview'
            ? computePreviewAiInput(physics, curLevel)
            : {
                throttle: Math.max(kbThrottle, ext.throttle),
                brake: Math.max(kbBrake, ext.brake),
                lean: Math.abs(ext.lean) > 0.04 ? ext.lean : kbRight - kbLeft,
                nitro: kbNitro || ext.nitro,
              };

        // Sync pause state
        if (pausedRef.current && physics.mode === 'playing') {
          physics.mode = 'paused';
        } else if (!pausedRef.current && physics.mode === 'paused') {
          physics.mode = 'playing';
        }

        // Sub-stepped physics at 1/120s for ultra-stable suspension & jumps
        const fixedStep = 1 / 120;
        const steps = Math.max(1, Math.min(8, Math.ceil(rawDt / fixedStep)));
        const subDt = rawDt / steps;
        events.length = 0;
        for (let s = 0; s < steps; s++) {
          stepPhysics(physics, input, curLevel, curBike, subDt, events);
        }

        // Process physics events (SFX, camera shake, callouts, finish)
        for (const ev of events) {
          if (ev.kind === 'flip') {
            audio.playTrickChime(1.18);
            onHapticRef.current?.('flip');
            lastCallout = { id: calloutSeq++, text: ev.label, points: ev.points, tone: ev.tone };
            calloutTimer = 1.6;
          } else if (ev.kind === 'landing') {
            const intensity = ev.intensity ?? 0.5;
            audio.playLanding(intensity, ev.tone === 'green');
            onHapticRef.current?.('landing');
            camShake = Math.max(camShake, 0.14 + intensity * 0.25);
            lastCallout = { id: calloutSeq++, text: ev.label, points: ev.points, tone: ev.tone };
            calloutTimer = 1.7;
          } else if (ev.kind === 'trick' || ev.kind === 'checkpoint') {
            audio.playTrickChime(ev.kind === 'checkpoint' ? 1.3 : 1.0);
            if (ev.kind === 'checkpoint' && currentTrack) {
              const flag = currentTrack.checkpointFlags[physics.checkpointIndex - 1];
              if (flag) {
                const mat = flag.material as THREE.MeshStandardMaterial;
                mat.color.setHex(0x10b981);
                mat.emissive.setHex(0x10b981);
              }
            }
            lastCallout = { id: calloutSeq++, text: ev.label, points: ev.points, tone: ev.tone };
            calloutTimer = 1.5;
          } else if (ev.kind === 'crash') {
            audio.playCrash();
            onHapticRef.current?.('crash');
            camShake = 0.55;
            lastCallout = { id: calloutSeq++, text: ev.label, points: 0, tone: 'red' };
            calloutTimer = 2.0;
          } else if (ev.kind === 'finish' && !finishReported) {
            finishReported = true;
            audio.playFinish();
            onHapticRef.current?.('finish');
            onFinishRef.current({
              time: physics.elapsedTime,
              score: physics.score,
              flips: physics.flipsTotal,
              maxHeight: physics.maxHeightM,
            });
          }
        }

        // Flush physics particle events into instanced pool
        for (const pe of physics.particles) {
          spawnParticle(pe.x, pe.y, pe.vx, pe.vy, pe.kind);
        }
        physics.particles.length = 0;

        // Update 3D bike rig transform & articulated suspension/rider
        bikeRig.root.position.set(physics.x, physics.y, 0);
        bikeRig.root.rotation.set(0, 0, physics.angle);
        bikeRig.frontWheel.rotation.z = physics.frontWheelAngle;
        bikeRig.rearWheel.rotation.z = physics.rearWheelAngle;

        // Damped second-order spring-oscillator for juicy real shock absorber rebound!
        const springStiff = 155;
        const springDamp = 15;
        frontSusVel += ((physics.frontCompression - frontSus) * springStiff - frontSusVel * springDamp) * rawDt;
        frontSus = THREE.MathUtils.clamp(frontSus + frontSusVel * rawDt, -0.12, 1.15);
        rearSusVel += ((physics.rearCompression - rearSus) * springStiff - rearSusVel * springDamp) * rawDt;
        rearSus = THREE.MathUtils.clamp(rearSus + rearSusVel * rawDt, -0.12, 1.15);

        // Slide front telescopic chrome stanchions cleanly along the 23° fork rake angle
        const halfWB = bikeRig.spec.wheelbase * 0.5;
        bikeRig.frontForkLower.position.set(
          halfWB - frontSus * 0.115,
          -0.18 + frontSus * 0.27,
          0
        );

        // Articulate rear swingarm & visibly compress/aim the 3D helical coil spring!
        const swingAngle = -rearSus * 0.34;
        bikeRig.rearSwingarm.rotation.z = swingAngle;
        const cS = Math.cos(swingAngle);
        const sS = Math.sin(swingAngle);
        const swX = bikeRig.rearSwingarm.position.x + bikeRig.rearShockMountSwing.x * cS - bikeRig.rearShockMountSwing.y * sS;
        const swY = bikeRig.rearSwingarm.position.y + bikeRig.rearShockMountSwing.x * sS + bikeRig.rearShockMountSwing.y * cS;
        const dxS = swX - bikeRig.rearShockMountTop.x;
        const dyS = swY - bikeRig.rearShockMountTop.y;
        const curLen = Math.max(0.14, Math.hypot(dxS, dyS));
        bikeRig.rearShockPivot.rotation.z = Math.atan2(dxS, -dyS);
        bikeRig.rearShockSpring.scale.y = THREE.MathUtils.clamp(curLen / bikeRig.rearShockRestLen, 0.42, 1.22);

        // Subtle chassis squat & rider body soak on heavy landings
        const soak = Math.max(0, (frontSus + rearSus) * 0.5 - 0.2);
        bikeRig.riderTorso.position.y = 0.48 - soak * 0.06;

        // Rider torso leans dynamically with player input & speed
        const targetTorsoLean = -0.05 - input.lean * 0.36 + (physics.nitroActive ? -0.12 : 0) - soak * 0.08;
        bikeRig.riderTorso.rotation.z = THREE.MathUtils.damp(
          bikeRig.riderTorso.rotation.z,
          targetTorsoLean,
          10,
          rawDt
        );
        bikeRig.riderHead.rotation.z = THREE.MathUtils.damp(
          bikeRig.riderHead.rotation.z,
          -targetTorsoLean * 0.35,
          9,
          rawDt
        );

        // Nitro exhaust flame pulse
        bikeRig.flameRear.visible = physics.nitroActive;
        bikeRig.flameGlow.visible = physics.nitroActive;
        bikeRig.headlightBeam.visible = curLevel.theme.sceneryType === 'stadium' || curLevel.theme.sceneryType === 'volcano';
        if (physics.nitroActive) {
          const pulse = 0.85 + Math.random() * 0.45;
          bikeRig.flameRear.scale.set(pulse, 0.9 + Math.random() * 0.25, 0.9 + Math.random() * 0.25);
          bikeRig.flameGlow.scale.set(pulse, 1, 1);
        }

        // Dynamic engine audio
        audio.updateEngine(
          physics.rpmRatio,
          input.throttle,
          physics.nitroActive,
          curMode === 'play' && (physics.mode === 'playing' || physics.mode === 'crashed')
        );

        // Update particles
        for (let i = 0; i < MAX_PARTICLES; i++) {
          const p = particles[i];
          if (!p.active) {
            _dummy.scale.set(0, 0, 0);
            _dummy.updateMatrix();
            particleMesh.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          p.life += rawDt;
          if (p.life >= p.maxLife) {
            p.active = false;
            _dummy.scale.set(0, 0, 0);
            _dummy.updateMatrix();
            particleMesh.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          p.vy -= (p.kind === 'spark' ? 14 : 2.2) * rawDt;
          p.x += p.vx * rawDt;
          p.y += p.vy * rawDt;
          p.z += p.vz * rawDt;
          const t = 1 - p.life / p.maxLife;
          const sc = p.scale * t;
          _dummy.position.set(p.x, p.y, p.z);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          particleMesh.setMatrixAt(i, _dummy.matrix);

          if (p.kind === 'spark') _color.setHex(0xfbbf24);
          else if (p.kind === 'smoke') _color.setHex(0x94a3b8);
          else _color.setHex(0xc89a6a);
          particleMesh.setColorAt(i, _color);
        }
        particleMesh.instanceMatrix.needsUpdate = true;
        if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

        // Sun shadow frustum follows bike smoothly
        sun.position.set(
          physics.x + curLevel.theme.sunPos[0] * 0.45,
          physics.y + curLevel.theme.sunPos[1] * 0.8,
          curLevel.theme.sunPos[2] * 0.7
        );
        sun.target.position.set(physics.x + 2, physics.y, 0);
        skyDome.position.set(physics.x, physics.y, 0);

        // Smooth camera presets with dynamic speed look-ahead & FOV widening
        const speed = Math.hypot(physics.vx, physics.vy);
        const airZoom = Math.min(4.8, Math.max(0, (physics.y - 2) * 0.28));
        const preset = camPresetRef.current;

        if (preset === 'side') {
          _v3A.set(physics.x + Math.min(5.5, physics.vx * 0.22), physics.y + 1.6, 13.8 + airZoom);
          _v3B.set(physics.x + Math.min(5.5, physics.vx * 0.22), physics.y + 0.6, 0);
        } else if (preset === 'chase') {
          _v3A.set(physics.x - 7.8, physics.y + 3.2, 6.4 + airZoom * 0.4);
          _v3B.set(physics.x + 5.2, physics.y + 0.9, 0);
        } else {
          // Dynamic 3/4 action angle (best depth & stunt visibility!)
          _v3A.set(
            physics.x - 3.6 + Math.min(4.6, physics.vx * 0.16),
            physics.y + 2.4 + airZoom * 0.25,
            12.4 + airZoom + Math.min(2.8, speed * 0.08)
          );
          _v3B.set(physics.x + Math.min(4.5, physics.vx * 0.22), physics.y + 0.75, 0);
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _v3A.x, 6.2, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _v3A.y, 5.2, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _v3A.z, 4.5, rawDt);

        if (camShake > 0.005) {
          camera.position.x += (Math.random() - 0.5) * camShake;
          camera.position.y += (Math.random() - 0.5) * camShake;
          camShake *= Math.pow(0.04, rawDt);
        } else {
          camShake = 0;
        }
        camera.lookAt(_v3B);

        const targetFov = 50 + Math.min(12, speed * 0.26) + (physics.nitroActive ? 4.5 : 0);
        if (Math.abs(camera.fov - targetFov) > 0.08) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, rawDt);
          camera.updateProjectionMatrix();
        }

        // Update callout timer
        if (calloutTimer > 0) {
          calloutTimer -= rawDt;
          if (calloutTimer <= 0) lastCallout = null;
        }

        // Throttled HUD updates to React (~20 Hz for crisp responsive UI with minimal overhead)
        hudAccum += rawDt;
        if (hudAccum >= 0.05) {
          hudAccum = 0;
          const normDeg = (((physics.angle * 180) / Math.PI) % 360 + 540) % 360 - 180;
          onHudRef.current({
            speedKmh: Math.round(Math.abs(physics.vx) * 3.6),
            rpmRatio: physics.rpmRatio,
            airborne: !physics.rearGrounded && !physics.frontGrounded,
            airTime: physics.airTime,
            wheelieActive: physics.wheelieActive,
            wheelieAngleDeg: Math.round(Math.abs(normDeg)),
            stoppieActive: physics.stoppieActive,
            nitroRatio: physics.nitro / physics.nitroMax,
            nitroActive: physics.nitroActive,
            score: physics.score,
            comboPoints: physics.comboPoints,
            comboLabel: physics.comboLabel,
            comboCount: physics.comboCount,
            progress: Math.max(0, Math.min(1, physics.x / curLevel.length)),
            elapsedTime: physics.elapsedTime,
            checkpointIndex: physics.checkpointIndex,
            totalCheckpoints: curLevel.checkpoints.length,
            state: physics.mode,
            lastCallout,
            crashReason: physics.crashReason,
            flipsTotal: physics.flipsTotal,
            maxHeightM: physics.maxHeightM,
          });
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      orbit.dispose();
      audio.dispose();
      currentTrack?.dispose();
      bikeRig?.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      skyTex.dispose();
      envTex.dispose();
      shadowTex.dispose();
      garageFloorGeo.dispose();
      garageFloorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      studioFloorGeo.dispose();
      studioFloorMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0E14]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E14]/95 text-center p-6 z-40">
          <div>
            <p className="font-display text-xl font-semibold text-white">Contexto 3D interrompido</p>
            <p className="text-sm text-slate-400 mt-1">Aguarde a restauração automática ou recarregue a página.</p>
          </div>
        </div>
      )}
    </div>
  );
}
