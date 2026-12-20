export interface TrackPoint {
  x: number;
  y: number;
  curve?: 'linear' | 'smooth' | 'kicker' | 'landing';
}

export interface TrackSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  surface: 'dirt' | 'ramp' | 'asphalt' | 'metal';
  isGap?: boolean;
}

export interface LevelTheme {
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  groundColor: string;
  sideGroundColor: string;
  rampColor: string;
  rampStripeColor: string;
  sceneryType: 'desert' | 'harbor' | 'stadium' | 'alpine' | 'volcano';
  exposure: number;
}

export interface LevelDef {
  id: string;
  index: number;
  name: string;
  difficulty: 'Iniciante' | 'Intermediário' | 'Avançado' | 'Pro' | 'Extremo';
  description: string;
  targetScore: number[]; // [1 star, 2 stars, 3 stars]
  length: number;
  checkpoints: number[];
  theme: LevelTheme;
  segments: TrackSegment[];
}

interface RawSpan {
  dx: number;
  dy: number;
  kind?: 'flat' | 'smooth' | 'kicker' | 'landing' | 'gap' | 'metal';
  steps?: number;
  surface?: 'dirt' | 'ramp' | 'asphalt' | 'metal';
}

function buildSegmentsFromSpans(spans: RawSpan[]): { segments: TrackSegment[]; length: number } {
  const segments: TrackSegment[] = [];
  let x = -22;
  let y = 0;

  // Safe launch apron behind spawn
  segments.push({ x0: -22, y0: 0, x1: 0, y1: 0, surface: 'asphalt' });
  x = 0;

  for (const span of spans) {
    if (span.kind === 'gap') {
      segments.push({
        x0: x,
        y0: y,
        x1: x + span.dx,
        y1: y + span.dy,
        surface: 'dirt',
        isGap: true,
      });
      x += span.dx;
      y += span.dy;
      continue;
    }

    const steps = span.steps ?? (span.kind === 'flat' ? 1 : 10);
    const surface =
      span.surface ??
      (span.kind === 'kicker'
        ? 'ramp'
        : span.kind === 'metal'
        ? 'metal'
        : span.kind === 'landing'
        ? 'ramp'
        : 'asphalt');

    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;

      const evalY = (t: number) => {
        if (span.kind === 'kicker') {
          // Concave upward launch curve for crisp big-air trajectory
          return y + span.dy * Math.pow(t, 1.85);
        }
        if (span.kind === 'landing') {
          // Slightly rounded entry tapering gently downward
          const s = t < 0.25 ? Math.pow(t / 0.25, 1.15) * 0.22 : 0.22 + (t - 0.25) * 1.04;
          return y + span.dy * Math.min(1, s);
        }
        if (span.kind === 'smooth') {
          // Smoothstep S-curve
          const s = t * t * (3 - 2 * t);
          return y + span.dy * s;
        }
        return y + span.dy * t;
      };

      const x0 = x + span.dx * t0;
      const y0 = evalY(t0);
      const x1 = x + span.dx * t1;
      const y1 = evalY(t1);
      segments.push({ x0, y0, x1, y1, surface });
    }

    x += span.dx;
    y += span.dy;
  }

  // Finish braking apron
  segments.push({ x0: x, y0: y, x1: x + 65, y1: y, surface: 'asphalt' });

  return { segments, length: x };
}

export interface SurfaceSample {
  valid: boolean;
  y: number;
  slope: number; // dy/dx
  normalX: number;
  normalY: number;
  angle: number; // radians
  surface: TrackSegment['surface'];
}

const INVALID_SAMPLE: SurfaceSample = {
  valid: false,
  y: -999,
  slope: 0,
  normalX: 0,
  normalY: 1,
  angle: 0,
  surface: 'dirt',
};

export function sampleTrackSurface(level: LevelDef, x: number): SurfaceSample {
  const segs = level.segments;
  if (x < segs[0].x0 || x > segs[segs.length - 1].x1) return INVALID_SAMPLE;

  // Binary search segment containing x
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid];
    if (x < s.x0) hi = mid - 1;
    else if (x > s.x1) lo = mid + 1;
    else {
      if (s.isGap) return INVALID_SAMPLE;
      const dx = s.x1 - s.x0;
      const dy = s.y1 - s.y0;
      const t = dx > 1e-6 ? (x - s.x0) / dx : 0;
      const y = s.y0 + dy * t;
      const slope = dx > 1e-6 ? dy / dx : 0;
      const len = Math.hypot(dx, dy) || 1;
      return {
        valid: true,
        y,
        slope,
        normalX: -dy / len,
        normalY: dx / len,
        angle: Math.atan2(dy, dx),
        surface: s.surface,
      };
    }
  }
  return INVALID_SAMPLE;
}

export const LEVELS: LevelDef[] = (() => {
  const desertSpans = buildSegmentsFromSpans([
    { dx: 24, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 9, dy: 3.4, kind: 'kicker', steps: 10 },
    { dx: 9, dy: -0.4, kind: 'gap' },
    { dx: 14, dy: -3.2, kind: 'landing', steps: 10, surface: 'dirt' },
    { dx: 28, dy: 0, kind: 'flat', surface: 'dirt' }, // Long wheelie straight
    { dx: 10, dy: 2.8, kind: 'smooth', steps: 10, surface: 'dirt' },
    { dx: 10, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 12, dy: -3.4, kind: 'smooth', steps: 10, surface: 'dirt' },
    { dx: 16, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 11, dy: 4.8, kind: 'kicker', steps: 12 },
    { dx: 13, dy: -0.8, kind: 'gap' },
    { dx: 16, dy: -4.2, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 22, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 10, dy: 4.0, kind: 'kicker', steps: 10 },
    { dx: 8, dy: 0, kind: 'flat', surface: 'metal' }, // Tabletop
    { dx: 12, dy: -4.0, kind: 'landing', steps: 10, surface: 'dirt' },
    { dx: 20, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 12, dy: 6.2, kind: 'kicker', steps: 14 }, // Big finale jump
    { dx: 14, dy: -1.4, kind: 'gap' },
    { dx: 18, dy: -4.8, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 22, dy: 0, kind: 'flat', surface: 'asphalt' },
  ]);

  const harborSpans = buildSegmentsFromSpans([
    { dx: 20, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 9, dy: 3.6, kind: 'kicker', steps: 10, surface: 'metal' },
    { dx: 11, dy: 0.4, kind: 'gap' },
    { dx: 15, dy: -0.2, kind: 'flat', surface: 'metal' }, // Container deck 1
    { dx: 10, dy: 3.2, kind: 'kicker', steps: 10, surface: 'metal' },
    { dx: 12, dy: -0.5, kind: 'gap' },
    { dx: 16, dy: -4.6, kind: 'landing', steps: 12, surface: 'asphalt' },
    { dx: 22, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 11, dy: 5.0, kind: 'kicker', steps: 12, surface: 'metal' },
    { dx: 15, dy: -1.0, kind: 'gap' },
    { dx: 16, dy: -4.2, kind: 'landing', steps: 12, surface: 'asphalt' },
    { dx: 14, dy: 2.0, kind: 'smooth', steps: 8, surface: 'asphalt' },
    { dx: 16, dy: 0, kind: 'flat', surface: 'metal' },
    { dx: 10, dy: 4.5, kind: 'kicker', steps: 10, surface: 'metal' },
    { dx: 13, dy: 0.5, kind: 'gap' },
    { dx: 18, dy: 0, kind: 'flat', surface: 'metal' },
    { dx: 10, dy: 4.0, kind: 'kicker', steps: 10, surface: 'metal' },
    { dx: 15, dy: -2.0, kind: 'gap' },
    { dx: 18, dy: -5.0, kind: 'landing', steps: 12, surface: 'asphalt' },
    { dx: 24, dy: 0, kind: 'flat', surface: 'asphalt' },
  ]);

  const stadiumSpans = buildSegmentsFromSpans([
    { dx: 22, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 12, dy: 6.0, kind: 'kicker', steps: 14 }, // Mega launch 1
    { dx: 16, dy: -1.2, kind: 'gap' },
    { dx: 18, dy: -5.2, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 18, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 8, dy: 2.6, kind: 'kicker', steps: 8 },
    { dx: 7, dy: 0, kind: 'gap' },
    { dx: 11, dy: -2.6, kind: 'landing', steps: 8, surface: 'dirt' },
    { dx: 14, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 11, dy: 5.5, kind: 'kicker', steps: 12 }, // Double flip window
    { dx: 16, dy: -0.8, kind: 'gap' },
    { dx: 18, dy: -4.8, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 24, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 13, dy: 7.4, kind: 'kicker', steps: 16 }, // Stadium tower jump
    { dx: 20, dy: -1.8, kind: 'gap' },
    { dx: 22, dy: -5.8, kind: 'landing', steps: 14, surface: 'dirt' },
    { dx: 18, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 10, dy: 4.0, kind: 'kicker', steps: 10 },
    { dx: 12, dy: -0.8, kind: 'gap' },
    { dx: 16, dy: -3.2, kind: 'landing', steps: 10, surface: 'asphalt' },
    { dx: 22, dy: 0, kind: 'flat', surface: 'asphalt' },
  ]);

  const alpineSpans = buildSegmentsFromSpans([
    { dx: 18, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 16, dy: -4.2, kind: 'smooth', steps: 12, surface: 'dirt' }, // Fast downhill speed run
    { dx: 12, dy: 5.4, kind: 'kicker', steps: 14 },
    { dx: 18, dy: -2.0, kind: 'gap' },
    { dx: 18, dy: -5.0, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 18, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 16, dy: -3.8, kind: 'smooth', steps: 10, surface: 'dirt' },
    { dx: 10, dy: 4.8, kind: 'kicker', steps: 12 },
    { dx: 14, dy: -0.4, kind: 'gap' },
    { dx: 14, dy: -2.8, kind: 'landing', steps: 10, surface: 'dirt' },
    { dx: 16, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 18, dy: -5.0, kind: 'smooth', steps: 12, surface: 'dirt' },
    { dx: 14, dy: 7.8, kind: 'kicker', steps: 16 }, // Massive ridge leap
    { dx: 23, dy: -2.4, kind: 'gap' },
    { dx: 22, dy: -6.0, kind: 'landing', steps: 14, surface: 'dirt' },
    { dx: 20, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 10, dy: 4.4, kind: 'kicker', steps: 10 },
    { dx: 13, dy: -1.0, kind: 'gap' },
    { dx: 16, dy: -3.6, kind: 'landing', steps: 10, surface: 'asphalt' },
    { dx: 24, dy: 0, kind: 'flat', surface: 'asphalt' },
  ]);

  const volcanoSpans = buildSegmentsFromSpans([
    { dx: 20, dy: 0, kind: 'flat', surface: 'metal' },
    { dx: 12, dy: 6.4, kind: 'kicker', steps: 14, surface: 'metal' },
    { dx: 18, dy: -1.0, kind: 'gap' },
    { dx: 18, dy: -5.4, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 12, dy: 0, kind: 'flat', surface: 'dirt' },
    { dx: 10, dy: 4.8, kind: 'kicker', steps: 12, surface: 'metal' },
    { dx: 14, dy: 0.2, kind: 'gap' },
    { dx: 12, dy: 0, kind: 'flat', surface: 'metal' }, // Stepping stone 1
    { dx: 10, dy: 4.2, kind: 'kicker', steps: 10, surface: 'metal' },
    { dx: 14, dy: -0.6, kind: 'gap' },
    { dx: 16, dy: -4.8, kind: 'landing', steps: 12, surface: 'dirt' },
    { dx: 22, dy: -3.5, kind: 'smooth', steps: 12, surface: 'metal' },
    { dx: 15, dy: 8.6, kind: 'kicker', steps: 18, surface: 'metal' }, // Apex mega jump!
    { dx: 26, dy: -2.2, kind: 'gap' },
    { dx: 24, dy: -6.4, kind: 'landing', steps: 16, surface: 'asphalt' },
    { dx: 20, dy: 0, kind: 'flat', surface: 'asphalt' },
    { dx: 11, dy: 5.0, kind: 'kicker', steps: 12, surface: 'metal' },
    { dx: 15, dy: -1.0, kind: 'gap' },
    { dx: 18, dy: -4.0, kind: 'landing', steps: 12, surface: 'asphalt' },
    { dx: 26, dy: 0, kind: 'flat', surface: 'asphalt' },
  ]);

  return [
    {
      id: 'deserto',
      index: 1,
      name: 'Deserto Dourado',
      difficulty: 'Iniciante',
      description: 'Cânion ao pôr do sol com rampas suaves para dominar empinadas e backflips.',
      targetScore: [1500, 3200, 5200],
      length: desertSpans.length,
      checkpoints: [84, 152, 206],
      segments: desertSpans.segments,
      theme: {
        skyTop: '#2E4C78',
        skyHorizon: '#E8A86C',
        fogColor: '#C88D5F',
        fogDensity: 0.0085,
        sunColor: '#FFE0B2',
        sunIntensity: 2.3,
        sunPos: [-40, 32, 30],
        hemiSky: '#8AB4E8',
        hemiGround: '#8B5A34',
        hemiIntensity: 1.0,
        groundColor: '#A96B3F',
        sideGroundColor: '#8B522D',
        rampColor: '#374151',
        rampStripeColor: '#F59E0B',
        sceneryType: 'desert',
        exposure: 1.08,
      },
    },
    {
      id: 'cais',
      index: 2,
      name: 'Cais Industrial',
      difficulty: 'Intermediário',
      description: 'Saltos elevados entre contêineres metálicos e transferências rápidas no porto.',
      targetScore: [2200, 4200, 6800],
      length: harborSpans.length,
      checkpoints: [85, 165, 228],
      segments: harborSpans.segments,
      theme: {
        skyTop: '#1E2D45',
        skyHorizon: '#D47B5E',
        fogColor: '#6C5E63',
        fogDensity: 0.009,
        sunColor: '#FFD1A9',
        sunIntensity: 2.0,
        sunPos: [30, 26, 35],
        hemiSky: '#6C8BB5',
        hemiGround: '#374151',
        hemiIntensity: 0.95,
        groundColor: '#333A46',
        sideGroundColor: '#252B34',
        rampColor: '#4B5563',
        rampStripeColor: '#F59E0B',
        sceneryType: 'harbor',
        exposure: 1.05,
      },
    },
    {
      id: 'arena',
      index: 3,
      name: 'Arena Noturna',
      difficulty: 'Avançado',
      description: 'Estádio iluminado com mega rampas projetadas para giros duplos no ar.',
      targetScore: [3000, 5600, 8800],
      length: stadiumSpans.length,
      checkpoints: [96, 178, 250],
      segments: stadiumSpans.segments,
      theme: {
        skyTop: '#0F172A',
        skyHorizon: '#293548',
        fogColor: '#1E293B',
        fogDensity: 0.0085,
        sunColor: '#E2ECFF',
        sunIntensity: 2.2,
        sunPos: [15, 42, 28],
        hemiSky: '#4B6A9B',
        hemiGround: '#1E2430',
        hemiIntensity: 0.9,
        groundColor: '#4A3A2D',
        sideGroundColor: '#2A2320',
        rampColor: '#27303F',
        rampStripeColor: '#F59E0B',
        sceneryType: 'stadium',
        exposure: 1.15,
      },
    },
    {
      id: 'alpina',
      index: 4,
      name: 'Alvorada Alpina',
      difficulty: 'Pro',
      description: 'Descidas velozes na montanha com vãos longos e aterrissagens técnicas.',
      targetScore: [3600, 6800, 10500],
      length: alpineSpans.length,
      checkpoints: [84, 160, 240],
      segments: alpineSpans.segments,
      theme: {
        skyTop: '#244163',
        skyHorizon: '#B8CBD9',
        fogColor: '#90A7B8',
        fogDensity: 0.009,
        sunColor: '#FFF3DC',
        sunIntensity: 2.2,
        sunPos: [-25, 36, 32],
        hemiSky: '#A4C2DB',
        hemiGround: '#4A5568',
        hemiIntensity: 1.1,
        groundColor: '#54616C',
        sideGroundColor: '#3E4954',
        rampColor: '#334155',
        rampStripeColor: '#F97316',
        sceneryType: 'alpine',
        exposure: 1.06,
      },
    },
    {
      id: 'vulcao',
      index: 5,
      name: 'Circuito Vulcão',
      difficulty: 'Extremo',
      description: 'A pista definitiva com salto ápice gigante e sequências aéreas sem margem para erro.',
      targetScore: [4500, 8200, 12500],
      length: volcanoSpans.length,
      checkpoints: [84, 168, 256],
      segments: volcanoSpans.segments,
      theme: {
        skyTop: '#1C141A',
        skyHorizon: '#9A3412',
        fogColor: '#4A2018',
        fogDensity: 0.009,
        sunColor: '#FF9E64',
        sunIntensity: 2.3,
        sunPos: [-32, 24, 28],
        hemiSky: '#8F4733',
        hemiGround: '#1F1616',
        hemiIntensity: 0.9,
        groundColor: '#292222',
        sideGroundColor: '#1E1818',
        rampColor: '#3B3434',
        rampStripeColor: '#FB923C',
        sceneryType: 'volcano',
        exposure: 1.12,
      },
    },
  ];
})();
