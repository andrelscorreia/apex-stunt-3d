import { BikeConfig, BikeModelId, BikeModelSpec, SaveData } from './types';

export const BIKE_MODELS: Record<BikeModelId, BikeModelSpec> = {
  cross450: {
    id: 'cross450',
    name: 'Cross 450',
    tagline: 'Ágil para giros duplos e aterrissagens técnicas',
    price: 0,
    wheelbase: 1.56,
    wheelRadius: 0.39,
    enginePower: 1.0,
    wheelieTorque: 1.06,
    airTorque: 1.15,
    mass: 1.0,
    suspensionStiff: 1.0,
    stats: { velocidade: 74, giro: 92, estabilidade: 78, salto: 82 },
  },
  street750: {
    id: 'street750',
    name: 'Street 750',
    tagline: 'Equilíbrio superior para longas empinadas',
    price: 1800,
    wheelbase: 1.66,
    wheelRadius: 0.38,
    enginePower: 1.16,
    wheelieTorque: 1.02,
    airTorque: 1.02,
    mass: 1.14,
    suspensionStiff: 1.12,
    stats: { velocidade: 88, giro: 80, estabilidade: 94, salto: 84 },
  },
  hyper1000: {
    id: 'hyper1000',
    name: 'Hyper 1000',
    tagline: 'Máxima força nas mega rampas e nitro estendido',
    price: 4200,
    wheelbase: 1.72,
    wheelRadius: 0.4,
    enginePower: 1.32,
    wheelieTorque: 1.15,
    airTorque: 1.12,
    mass: 1.18,
    suspensionStiff: 1.22,
    stats: { velocidade: 98, giro: 86, estabilidade: 86, salto: 98 },
  },
};

export const PAINT_PALETTE = [
  { name: 'Âmbar Corsa', hex: '#F59E0B' },
  { name: 'Vermelho Pista', hex: '#E11D48' },
  { name: 'Branco Titânio', hex: '#E5E7EB' },
  { name: 'Grafite Frio', hex: '#334155' },
  { name: 'Cobalto', hex: '#2563EB' },
  { name: 'Verde Endura', hex: '#10B981' },
];

export const RIM_PALETTE = [
  { name: 'Ouro Anodizado', hex: '#D97706' },
  { name: 'Prata Escovada', hex: '#CBD5E1' },
  { name: 'Obsidiana', hex: '#18181B' },
  { name: 'Cobre', hex: '#EA580C' },
  { name: 'Vermelho Alloy', hex: '#DC2626' },
  { name: 'Azul Elétrico', hex: '#38BDF8' },
];

export const RIDER_PALETTE = [
  { name: 'Clássico Stunt', suit: '#DC2626', pants: '#2563EB', helmet: '#22C55E' },
  { name: 'Âmbar Racing', suit: '#18181B', pants: '#1E293B', helmet: '#F59E0B' },
  { name: 'Rubro Factory', suit: '#B91C1C', pants: '#1D4ED8', helmet: '#F4F4F5' },
  { name: 'Cobalto Pro', suit: '#0284C7', pants: '#1E293B', helmet: '#38BDF8' },
  { name: 'Verde Trail', suit: '#15803D', pants: '#334155', helmet: '#F8FAFC' },
];

export const UPGRADE_COSTS = [0, 450, 950, 1750];

export const DEFAULT_BIKE: BikeConfig = {
  model: 'cross450',
  primaryColor: '#16A34A',
  accentColor: '#18181B',
  rimColor: '#D97706',
  riderSuitColor: '#DC2626',
  riderPantsColor: '#2563EB',
  helmetColor: '#22C55E',
  finish: 'metallic',
  upgrades: {
    engine: 0,
    suspension: 0,
    gyro: 0,
    nitro: 0,
  },
};

export const DEFAULT_SAVE: SaveData = {
  credits: 600,
  bike: DEFAULT_BIKE,
  unlockedModels: ['cross450'],
  levels: {},
  soundMuted: false,
};

const STORAGE_KEY = 'vertice_apex_stunt_save_v2';

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      credits: typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) ? parsed.credits : DEFAULT_SAVE.credits,
      bike: {
        ...DEFAULT_BIKE,
        ...(parsed.bike || {}),
        upgrades: {
          ...DEFAULT_BIKE.upgrades,
          ...(parsed.bike?.upgrades || {}),
        },
      },
      unlockedModels: Array.isArray(parsed.unlockedModels) && parsed.unlockedModels.length > 0
        ? (parsed.unlockedModels as BikeModelId[])
        : ['cross450'],
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      soundMuted: Boolean(parsed.soundMuted),
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function saveSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors in restricted sandboxes / iframes
  }
}
