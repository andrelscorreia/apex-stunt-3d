export type BikeModelId = 'cross450' | 'street750' | 'hyper1000';
export type PaintFinish = 'metallic' | 'matte' | 'chrome';

export interface BikeConfig {
  model: BikeModelId;
  primaryColor: string;
  accentColor: string;
  rimColor: string;
  riderSuitColor: string;
  riderPantsColor: string;
  helmetColor: string;
  finish: PaintFinish;
  upgrades: {
    engine: number;     // 0..3
    suspension: number; // 0..3
    gyro: number;       // 0..3
    nitro: number;      // 0..3
  };
}

export interface LevelProgress {
  completed: boolean;
  bestScore: number;
  bestTime: number | null;
  stars: number; // 0..3
}

export interface SaveData {
  credits: number;
  bike: BikeConfig;
  unlockedModels: BikeModelId[];
  levels: Record<string, LevelProgress>;
  soundMuted: boolean;
}

export interface BikeModelSpec {
  id: BikeModelId;
  name: string;
  tagline: string;
  price: number;
  wheelbase: number;
  wheelRadius: number;
  enginePower: number;
  wheelieTorque: number;
  airTorque: number;
  mass: number;
  suspensionStiff: number;
  stats: {
    velocidade: number;
    giro: number;
    estabilidade: number;
    salto: number;
  };
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number;    // 0..1
  lean: number;     // -1 (backflip / empinar) to +1 (frontflip / frente)
  nitro: boolean;
}

export type GameModeState = 'playing' | 'crashed' | 'finished' | 'paused' | 'preview';

export interface HudSnapshot {
  speedKmh: number;
  rpmRatio: number;
  airborne: boolean;
  airTime: number;
  wheelieActive: boolean;
  wheelieAngleDeg: number;
  stoppieActive: boolean;
  nitroRatio: number;
  nitroActive: boolean;
  score: number;
  comboPoints: number;
  comboLabel: string;
  comboCount: number;
  progress: number; // 0..1
  elapsedTime: number;
  checkpointIndex: number;
  totalCheckpoints: number;
  state: GameModeState;
  lastCallout: {
    id: number;
    text: string;
    points: number;
    tone: 'amber' | 'green' | 'red' | 'cyan';
  } | null;
  crashReason: string;
  finishStats?: {
    time: number;
    score: number;
    stars: number;
    creditsEarned: number;
    bestScore: number;
    isNewRecord: boolean;
  };
  flipsTotal: number;
  maxHeightM: number;
}

export type AppView = 'hub' | 'game' | 'garage' | 'controller';
