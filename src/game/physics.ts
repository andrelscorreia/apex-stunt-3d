import { BikeConfig, ControlInput, GameModeState } from './types';
import { BIKE_MODELS } from './storage';
import { LevelDef, sampleTrackSurface } from './levels';

export interface PhysicsEvent {
  kind: 'trick' | 'landing' | 'crash' | 'checkpoint' | 'finish' | 'flip';
  label: string;
  points: number;
  tone: 'amber' | 'green' | 'red' | 'cyan';
  intensity?: number;
}

export interface PhysicsState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // radians, + = nose UP (wheelie/backflip)
  angVel: number;
  rearGrounded: boolean;
  frontGrounded: boolean;
  rearCompression: number; // 0..1
  frontCompression: number; // 0..1
  rearWheelAngle: number;
  frontWheelAngle: number;
  rearWorldX: number;
  rearWorldY: number;
  frontWorldX: number;
  frontWorldY: number;
  rpmRatio: number;
  nitro: number; // 0..100
  nitroMax: number;
  nitroActive: boolean;
  airTime: number;
  airRotAccum: number;
  airFlipsCount: number;
  airStartY: number;
  airPeakY: number;
  wheelieTime: number;
  wheelieActive: boolean;
  stoppieTime: number;
  stoppieActive: boolean;
  score: number;
  comboPoints: number;
  comboLabel: string;
  comboCount: number;
  elapsedTime: number;
  checkpointIndex: number;
  spawnX: number;
  spawnY: number;
  mode: GameModeState;
  crashReason: string;
  crashTimer: number;
  flipsTotal: number;
  maxHeightM: number;
  perfectLandings: number;
  particles: ParticleEvent[];
}

export interface ParticleEvent {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'dust' | 'spark' | 'smoke' | 'confetti';
}

const GRAVITY = -19.6;

export function createInitialPhysicsState(level: LevelDef, bike: BikeConfig, previewMode = false): PhysicsState {
  const spec = BIKE_MODELS[bike.model];
  const nitroMax = 100 + bike.upgrades.nitro * 25;
  const startSample = sampleTrackSurface(level, 0);
  const startY = (startSample.valid ? startSample.y : 0) + spec.wheelRadius + 0.36;
  return {
    x: 0,
    y: startY,
    vx: 0,
    vy: 0,
    angle: 0,
    angVel: 0,
    rearGrounded: true,
    frontGrounded: true,
    rearCompression: 0.2,
    frontCompression: 0.2,
    rearWheelAngle: 0,
    frontWheelAngle: 0,
    rearWorldX: -spec.wheelbase * 0.5,
    rearWorldY: startY - 0.34,
    frontWorldX: spec.wheelbase * 0.5,
    frontWorldY: startY - 0.34,
    rpmRatio: 0.12,
    nitro: nitroMax * 0.8,
    nitroMax,
    nitroActive: false,
    airTime: 0,
    airRotAccum: 0,
    airFlipsCount: 0,
    airStartY: startY,
    airPeakY: startY,
    wheelieTime: 0,
    wheelieActive: false,
    stoppieTime: 0,
    stoppieActive: false,
    score: 0,
    comboPoints: 0,
    comboLabel: '',
    comboCount: 0,
    elapsedTime: 0,
    checkpointIndex: 0,
    spawnX: 0,
    spawnY: startY,
    mode: previewMode ? 'preview' : 'playing',
    crashReason: '',
    crashTimer: 0,
    flipsTotal: 0,
    maxHeightM: 0,
    perfectLandings: 0,
    particles: [],
  };
}

export function respawnAtCheckpoint(state: PhysicsState, level: LevelDef, bike: BikeConfig) {
  const spec = BIKE_MODELS[bike.model];
  const sample = sampleTrackSurface(level, state.spawnX);
  const y = (sample.valid ? sample.y : 0) + spec.wheelRadius + 0.38;
  state.x = state.spawnX;
  state.y = y;
  state.vx = 0;
  state.vy = 0;
  state.angle = sample.valid ? sample.angle : 0;
  state.angVel = 0;
  state.rearGrounded = true;
  state.frontGrounded = true;
  state.rearCompression = 0.2;
  state.frontCompression = 0.2;
  state.airTime = 0;
  state.airRotAccum = 0;
  state.airFlipsCount = 0;
  state.wheelieTime = 0;
  state.wheelieActive = false;
  state.stoppieTime = 0;
  state.stoppieActive = false;
  state.comboPoints = 0;
  state.comboLabel = '';
  state.comboCount = 0;
  state.crashReason = '';
  state.crashTimer = 0;
  state.nitro = Math.max(state.nitro, state.nitroMax * 0.55);
  state.mode = 'playing';
}

function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Autonomous stunt demo rider for Google Sites Preview mode.
 * Accelerates smoothly, pulls stylish wheelies on straights, and performs clean backflips on ramps.
 */
export function computePreviewAiInput(state: PhysicsState, level: LevelDef): ControlInput {
  if (state.x > level.length - 12) {
    return { throttle: 0, brake: 1, lean: 0, nitro: false };
  }
  const ahead = sampleTrackSurface(level, state.x + 2.5);
  const inAir = !state.rearGrounded && !state.frontGrounded;

  if (inAir) {
    // Do 1 stylish backflip when high enough, then align to land cleanly!
    const distToGround = state.y - (sampleTrackSurface(level, state.x + state.vx * 0.35).y || state.y - 4);
    if (state.airFlipsCount === 0 && state.vy > 1.5 && distToGround > 2.2) {
      return { throttle: 0.7, brake: 0, lean: -1, nitro: false };
    }
    const normAng = normalizeAngle(state.angle);
    if (Math.abs(normAng) > 0.16) {
      return { throttle: 0.4, brake: 0, lean: normAng > 0 ? 0.85 : -0.85, nitro: false };
    }
    return { throttle: 0.4, brake: 0, lean: 0, nitro: false };
  }

  // Grounded: pull wheelie on flat straightaways
  const flatStraight = ahead.valid && Math.abs(ahead.slope) < 0.08 && state.vx > 8 && state.vx < 22;
  if (flatStraight && state.angle < 0.55) {
    return { throttle: 0.92, brake: 0, lean: -0.68, nitro: false };
  }
  if (state.angle > 0.72) {
    return { throttle: 0.5, brake: 0, lean: 0.7, nitro: false };
  }
  const approachingKicker = ahead.valid && ahead.surface === 'ramp' && ahead.slope > 0.12;
  return {
    throttle: approachingKicker ? 1.0 : 0.88,
    brake: 0,
    lean: approachingKicker ? 0.25 : 0,
    nitro: approachingKicker && state.nitro > 35,
  };
}

export function stepPhysics(
  state: PhysicsState,
  input: ControlInput,
  level: LevelDef,
  bike: BikeConfig,
  dt: number,
  events: PhysicsEvent[]
): void {
  const isPreview = state.mode === 'preview';
  if (state.mode === 'paused' || state.mode === 'finished') {
    state.particles.length = 0;
    return;
  }

  if (state.mode === 'crashed') {
    state.crashTimer += dt;
    // Let the crashed bike settle softly under gravity
    state.vy += GRAVITY * dt;
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.vx *= Math.pow(0.25, dt);
    state.angVel *= Math.pow(0.2, dt);
    state.angle += state.angVel * dt;
    const s = sampleTrackSurface(level, state.x);
    if (s.valid && state.y < s.y + 0.45) {
      state.y = s.y + 0.45;
      state.vy = Math.abs(state.vy) * 0.22;
    }
    return;
  }

  if (!isPreview) {
    state.elapsedTime += dt;
  }

  const spec = BIKE_MODELS[bike.model];
  const engineMult = 1 + bike.upgrades.engine * 0.11;
  const suspMult = 1 + bike.upgrades.suspension * 0.13;
  const gyroMult = 1 + bike.upgrades.gyro * 0.14;

  const halfWB = spec.wheelbase * 0.5;
  const wheelR = spec.wheelRadius;
  const restDrop = 0.36;

  // Nitro consumption & regeneration
  const wantNitro = input.nitro && state.nitro > 4 && (input.throttle > 0.05 || !state.rearGrounded);
  state.nitroActive = wantNitro;
  if (wantNitro) {
    state.nitro = Math.max(0, state.nitro - 28 * dt);
  } else {
    state.nitro = Math.min(state.nitroMax, state.nitro + (state.wheelieActive ? 14 : 4.5) * dt);
  }

  const cosA = Math.cos(state.angle);
  const sinA = Math.sin(state.angle);

  // Chassis local axle rest points -> world coordinates
  const rxLocal = -halfWB;
  const ryLocal = -restDrop;
  const fxLocal = halfWB;
  const fyLocal = -restDrop;

  const rWorldX = state.x + rxLocal * cosA - ryLocal * sinA;
  const rWorldY = state.y + rxLocal * sinA + ryLocal * cosA;
  const fWorldX = state.x + fxLocal * cosA - fyLocal * sinA;
  const fWorldY = state.y + fxLocal * sinA + fyLocal * cosA;

  state.rearWorldX = rWorldX;
  state.rearWorldY = rWorldY;
  state.frontWorldX = fWorldX;
  state.frontWorldY = fWorldY;

  const rSample = sampleTrackSurface(level, rWorldX);
  const fSample = sampleTrackSurface(level, fWorldX);

  const wasAirborne = !state.rearGrounded && !state.frontGrounded;

  // Wheel velocities from rigid body motion
  const rOffX = rWorldX - state.x;
  const rOffY = rWorldY - state.y;
  const fOffX = fWorldX - state.x;
  const fOffY = fWorldY - state.y;

  const rVx = state.vx - state.angVel * rOffY;
  const rVy = state.vy + state.angVel * rOffX;
  const fVx = state.vx - state.angVel * fOffY;
  const fVy = state.vy + state.angVel * fOffX;

  let fxTotal = 0;
  let fyTotal = GRAVITY * spec.mass;
  let torqueTotal = 0;

  const kSpring = 152 * spec.suspensionStiff * suspMult;
  const cDamp = 16.5 * Math.sqrt(spec.suspensionStiff * suspMult);

  let rearHit = false;
  let frontHit = false;
  let avgSlopeAngle = 0;
  let slopeCount = 0;
  let maxImpactSpeed = 0;

  // --- Rear Wheel Suspension & Drive ---
  if (rSample.valid) {
    const wheelBottom = rWorldY - wheelR;
    const pen = rSample.y - wheelBottom;
    if (pen > 0 && pen < 1.35) {
      rearHit = true;
      avgSlopeAngle += rSample.angle;
      slopeCount++;
      const vNorm = rVx * rSample.normalX + rVy * rSample.normalY;
      if (vNorm < -maxImpactSpeed) maxImpactSpeed = -vNorm;

      const forceN = Math.max(0, kSpring * pen - cDamp * vNorm);
      const fnX = rSample.normalX * forceN;
      const fnY = rSample.normalY * forceN;
      fxTotal += fnX;
      fyTotal += fnY;
      torqueTotal += rOffX * fnY - rOffY * fnX;

      state.rearCompression = Math.min(1, pen / 0.34);

      // Drive force along terrain tangent
      const tanX = rSample.normalY;
      const tanY = -rSample.normalX;
      const vTan = rVx * tanX + rVy * tanY;
      const maxSpeed = (29.5 * spec.enginePower * engineMult) + (wantNitro ? 10 : 0);

      let driveF = 0;
      if (input.throttle > 0) {
        const speedFactor = Math.max(0.2, 1 - Math.max(0, vTan) / maxSpeed);
        driveF += input.throttle * 21.5 * spec.enginePower * engineMult * speedFactor;
        if (wantNitro) driveF += 16.5;
      }
      if (input.brake > 0) {
        if (vTan > 1.2) {
          driveF -= input.brake * 20;
        } else {
          // Gentle reverse
          driveF -= input.brake * 8;
        }
      }
      // Subtle rolling resistance
      driveF -= vTan * 0.22;

      fxTotal += tanX * driveF;
      fyTotal += tanY * driveF;
      // Engine reaction torque pitches nose UP smoothly when accelerating (Wheelie!)
      torqueTotal += Math.max(0, input.throttle) * 6.8 * spec.wheelieTorque + (wantNitro ? 4.2 : 0);

      // Spin rear wheel naturally
      state.rearWheelAngle -= (vTan / wheelR) * dt;

      // Tire dust particles on dirt/throttle
      if ((input.throttle > 0.5 || Math.abs(vTan) > 10) && Math.random() < 0.32) {
        state.particles.push({
          x: rWorldX - tanX * 0.25,
          y: rSample.y + 0.08,
          vx: -tanX * 2.5 + (Math.random() - 0.5) * 1.4,
          vy: 0.9 + Math.random() * 1.5,
          kind: rSample.surface === 'asphalt' ? 'smoke' : 'dust',
        });
      }

      // Prevent deep clipping on extreme vertical landings
      if (pen > 0.42) {
        state.y += (pen - 0.42) * 0.8;
        if (state.vy < -2) state.vy *= 0.45;
      }
    } else {
      state.rearCompression = Math.max(0, state.rearCompression - dt * 6);
    }
  } else {
    state.rearCompression = Math.max(0, state.rearCompression - dt * 6);
  }

  // --- Front Wheel Suspension & Brake ---
  if (fSample.valid) {
    const wheelBottom = fWorldY - wheelR;
    const pen = fSample.y - wheelBottom;
    if (pen > 0 && pen < 1.35) {
      frontHit = true;
      avgSlopeAngle += fSample.angle;
      slopeCount++;
      const vNorm = fVx * fSample.normalX + fVy * fSample.normalY;
      if (vNorm < -maxImpactSpeed) maxImpactSpeed = -vNorm;

      const forceN = Math.max(0, kSpring * pen - cDamp * vNorm);
      const fnX = fSample.normalX * forceN;
      const fnY = fSample.normalY * forceN;
      fxTotal += fnX;
      fyTotal += fnY;
      torqueTotal += fOffX * fnY - fOffY * fnX;

      state.frontCompression = Math.min(1, pen / 0.34);

      const tanX = fSample.normalY;
      const tanY = -fSample.normalX;
      const vTan = fVx * tanX + fVy * tanY;

      if (input.brake > 0 && vTan > 0.5) {
        const bf = -input.brake * 24;
        fxTotal += tanX * bf;
        fyTotal += tanY * bf;
        // Forward weight transfer torque (Stoppie!)
        torqueTotal -= input.brake * 9.5;
      }
      fxTotal -= tanX * vTan * 0.14;
      state.frontWheelAngle -= (vTan / wheelR) * dt;

      if (pen > 0.42) {
        state.y += (pen - 0.42) * 0.8;
        if (state.vy < -2) state.vy *= 0.45;
      }
    } else {
      state.frontCompression = Math.max(0, state.frontCompression - dt * 6);
    }
  } else {
    state.frontCompression = Math.max(0, state.frontCompression - dt * 6);
  }

  state.rearGrounded = rearHit;
  state.frontGrounded = frontHit;
  const anyGrounded = rearHit || frontHit;
  const bothAirborne = !anyGrounded;

  // --- Lean / Wheelie / Airborne Flip Torque ---
  const leanCmd = -input.lean; // +1 = pull nose UP (backflip/wheelie), -1 = push nose DOWN (frontflip/stoppie)
  if (bothAirborne) {
    // Crisp gyroscopic flip control in mid-air
    const airTorque = 15.8 * spec.airTorque * gyroMult;
    torqueTotal += leanCmd * airTorque;
    // Slight angular drag so bike settles cleanly when player releases stick
    torqueTotal -= state.angVel * 1.45;
    // Subtle air speed boost from nitro
    if (wantNitro) {
      fxTotal += cosA * 10.5;
      fyTotal += sinA * 8.5;
    }
  } else {
    // Grounded wheelie/stoppie balancing torque
    const groundLeanTorque = (rearHit && !frontHit) ? 13.8 : 11.4;
    torqueTotal += leanCmd * groundLeanTorque * spec.wheelieTorque;

    // Gentle sweet-spot self-balance damper while doing a manual wheelie
    if (rearHit && !frontHit && state.angle > 0.35 && state.angle < 1.25 && Math.abs(leanCmd) < 0.2) {
      torqueTotal -= state.angVel * 2.8;
    } else {
      torqueTotal -= state.angVel * 2.2;
    }
  }

  // Integrate linear & angular motion
  const invMass = 1 / spec.mass;
  const inertia = 0.72 * spec.mass;

  state.vx += fxTotal * invMass * dt;
  state.vy += fyTotal * invMass * dt;
  // Light air drag
  state.vx *= 1 - 0.015 * dt;
  state.vy *= 1 - 0.01 * dt;

  state.angVel += (torqueTotal / inertia) * dt;
  const maxAngVel = bothAirborne ? 9.8 * gyroMult : 6.4;
  state.angVel = Math.max(-maxAngVel, Math.min(maxAngVel, state.angVel));

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.angle += state.angVel * dt;

  // Prevent riding backwards off the left edge
  if (state.x < -16) {
    state.x = -16;
    if (state.vx < 0) state.vx = 0;
  }

  // Freewheel rotation in air
  if (!rearHit) {
    const revSpeed = 8 + input.throttle * 28 + (wantNitro ? 14 : 0);
    state.rearWheelAngle -= revSpeed * dt;
  }
  if (!frontHit) {
    state.frontWheelAngle *= 1; // coast
    state.frontWheelAngle -= Math.max(0, state.vx * 0.6 / wheelR) * dt;
  }

  // Dynamic RPM ratio for Web Audio synthesizer & HUD
  const wheelRpm = Math.min(1, Math.abs(state.vx) / 30);
  const targetRpm = bothAirborne
    ? Math.max(wheelRpm * 0.7, input.throttle * 0.96 + 0.16)
    : Math.max(0.12, wheelRpm * 0.85 + input.throttle * 0.25);
  state.rpmRatio += (targetRpm - state.rpmRatio) * Math.min(1, dt * 8);

  // --- Track Height & Trick Detection ---
  if (bothAirborne) {
    if (!wasAirborne) {
      state.airStartY = state.y;
      state.airPeakY = state.y;
      state.airRotAccum = 0;
      state.airFlipsCount = 0;
    }
    state.airTime += dt;
    state.airRotAccum += state.angVel * dt;
    if (state.y > state.airPeakY) state.airPeakY = state.y;

    const absRot = Math.abs(state.airRotAccum);
    const completedFlips = Math.floor((absRot + 0.95) / (Math.PI * 2));
    if (completedFlips > state.airFlipsCount && completedFlips > 0) {
      const isBack = state.airRotAccum > 0;
      state.airFlipsCount = completedFlips;
      state.flipsTotal++;
      const flipPts = 550 * completedFlips;
      state.comboPoints += flipPts;
      state.comboCount++;
      state.comboLabel = completedFlips > 1
        ? `${completedFlips}× ${isBack ? 'Backflip' : 'Frontflip'}!`
        : isBack
        ? 'Backflip!'
        : 'Frontflip!';
      state.nitro = Math.min(state.nitroMax, state.nitro + 24);
      if (!isPreview) {
        events.push({
          kind: 'flip',
          label: state.comboLabel,
          points: flipPts,
          tone: 'amber',
        });
      }
    }

    // Track peak jump height relative to takeoff
    const heightGain = Math.max(0, state.airPeakY - state.airStartY);
    if (heightGain > state.maxHeightM) state.maxHeightM = heightGain;
  } else if (wasAirborne && state.airTime > 0.35) {
    // --- Touchdown Evaluation! ---
    const groundAngle = slopeCount > 0 ? avgSlopeAngle / slopeCount : 0;
    const angleDiff = Math.abs(normalizeAngle(state.angle - groundAngle));

    if (angleDiff > 1.28 && !isPreview) {
      triggerCrash(state, 'Aterrissagem invertida!', events);
      return;
    }

    const heightGain = state.airPeakY - state.airStartY;
    const airBonus = Math.round(state.airTime * 110 + Math.max(0, heightGain) * 45);
    const perfect = angleDiff < 0.38 && (state.airFlipsCount > 0 || state.airTime > 0.85);

    if (perfect) {
      state.perfectLandings++;
      const bonus = 300 + airBonus;
      state.comboPoints += bonus;
      state.score += state.comboPoints;
      state.nitro = Math.min(state.nitroMax, state.nitro + 18);
      // Smooth forward speed surge on clean sloped landing!
      state.vx += 3.2;
      if (!isPreview) {
        events.push({
          kind: 'landing',
          label: state.airFlipsCount > 0 ? `${state.comboLabel} Perfeito!` : 'Aterrissagem Perfeita',
          points: state.comboPoints,
          tone: 'green',
          intensity: Math.min(1, maxImpactSpeed / 16),
        });
      }
      state.comboPoints = 0;
      state.comboLabel = '';
      state.comboCount = 0;
    } else if (state.airTime > 0.6 || state.comboPoints > 0) {
      state.comboPoints += airBonus;
      state.score += state.comboPoints;
      if (!isPreview) {
        events.push({
          kind: 'landing',
          label: state.comboLabel || 'Salto Completo',
          points: state.comboPoints,
          tone: angleDiff < 0.72 ? 'cyan' : 'amber',
          intensity: Math.min(1, maxImpactSpeed / 16),
        });
      }
      state.comboPoints = 0;
      state.comboLabel = '';
      state.comboCount = 0;
    }

    // Landing dust / sparks burst
    const burstCount = Math.min(14, 5 + Math.round(maxImpactSpeed * 0.6));
    for (let i = 0; i < burstCount; i++) {
      state.particles.push({
        x: state.x + (Math.random() - 0.5) * 1.4,
        y: (rSample.valid ? rSample.y : state.y - 0.5) + 0.1,
        vx: (Math.random() - 0.5) * 6,
        vy: 1.5 + Math.random() * 4,
        kind: angleDiff > 0.68 ? 'spark' : 'dust',
      });
    }

    state.airTime = 0;
    state.airRotAccum = 0;
    state.airFlipsCount = 0;
  } else {
    state.airTime = 0;
  }

  // --- Wheelie & Stoppie Detection ---
  const deg = normalizeAngle(state.angle) * (180 / Math.PI);
  const slopeDeg = (slopeCount > 0 ? avgSlopeAngle / slopeCount : 0) * (180 / Math.PI);
  const relDeg = deg - slopeDeg;

  const isWheelie = rearHit && !frontHit && state.vx > 3.5 && relDeg > 16 && relDeg < 88;
  const isStoppie = frontHit && !rearHit && state.vx > 3.0 && relDeg < -16 && relDeg > -78;

  if (isWheelie) {
    state.wheelieActive = true;
    state.wheelieTime += dt;
    const pts = Math.round(dt * (160 + relDeg * 1.4));
    state.score += pts;
    state.comboPoints += pts;
    if (state.wheelieTime > 1.2 && Math.floor(state.wheelieTime) > Math.floor(state.wheelieTime - dt) && !isPreview) {
      events.push({
        kind: 'trick',
        label: `Empinada ${state.wheelieTime.toFixed(0)}s`,
        points: Math.round(120 * Math.floor(state.wheelieTime)),
        tone: 'amber',
      });
    }
  } else {
    if (state.wheelieActive && !bothAirborne && state.comboPoints > 0 && state.wheelieTime > 0.7) {
      state.comboPoints = 0;
    }
    state.wheelieActive = false;
    state.wheelieTime = 0;
  }

  if (isStoppie) {
    state.stoppieActive = true;
    state.stoppieTime += dt;
    state.score += Math.round(dt * 190);
    if (state.stoppieTime > 0.9 && Math.floor(state.stoppieTime * 1.2) > Math.floor((state.stoppieTime - dt) * 1.2) && !isPreview) {
      events.push({
        kind: 'trick',
        label: 'RL / Stoppie!',
        points: 180,
        tone: 'cyan',
      });
    }
  } else {
    state.stoppieActive = false;
    state.stoppieTime = 0;
  }

  // --- Rider Helmet Ground Collision / Crash Check ---
  if (!isPreview) {
    const headX = state.x - Math.sin(state.angle) * 1.04;
    const headY = state.y + Math.cos(state.angle) * 1.04;
    const hSample = sampleTrackSurface(level, headX);
    if (hSample.valid && headY < hSample.y + 0.22) {
      triggerCrash(state, Math.abs(relDeg) > 85 ? 'Capotou!' : 'Bateu o capacete!', events);
      return;
    }
    if (state.y < -14) {
      triggerCrash(state, 'Caiu no vão!', events);
      return;
    }
  } else {
    // Keep preview mode gracefully looping forever
    if (state.y < -8 || state.x > level.length - 6 || Math.abs(normalizeAngle(state.angle)) > 1.7 && anyGrounded) {
      state.x = 0;
      const startSample = sampleTrackSurface(level, 0);
      state.y = (startSample.valid ? startSample.y : 0) + wheelR + 0.36;
      state.vx = 6;
      state.vy = 0;
      state.angle = 0;
      state.angVel = 0;
      state.airTime = 0;
      state.airFlipsCount = 0;
    }
  }

  // --- Checkpoints & Finish Line ---
  if (!isPreview) {
    const nextCp = level.checkpoints[state.checkpointIndex];
    if (nextCp !== undefined && state.x >= nextCp) {
      state.checkpointIndex++;
      state.spawnX = nextCp;
      const cpSample = sampleTrackSurface(level, nextCp);
      state.spawnY = (cpSample.valid ? cpSample.y : state.y) + wheelR + 0.36;
      state.score += 200;
      events.push({
        kind: 'checkpoint',
        label: `Checkpoint ${state.checkpointIndex}/${level.checkpoints.length}`,
        points: 200,
        tone: 'green',
      });
    }

    if (state.x >= level.length) {
      state.mode = 'finished';
      events.push({
        kind: 'finish',
        label: 'Pista Concluída!',
        points: state.score,
        tone: 'green',
      });
    }
  }
}

function triggerCrash(state: PhysicsState, reason: string, events: PhysicsEvent[]) {
  state.mode = 'crashed';
  state.crashReason = reason;
  state.crashTimer = 0;
  state.vy = Math.max(state.vy, 3.5);
  state.angVel = (state.angVel >= 0 ? 1 : -1) * 4.5;
  state.comboPoints = 0;
  state.comboLabel = '';
  state.comboCount = 0;
  for (let i = 0; i < 16; i++) {
    state.particles.push({
      x: state.x,
      y: state.y,
      vx: (Math.random() - 0.5) * 10,
      vy: 2 + Math.random() * 6,
      kind: 'spark',
    });
  }
  events.push({
    kind: 'crash',
    label: reason,
    points: 0,
    tone: 'red',
  });
}
