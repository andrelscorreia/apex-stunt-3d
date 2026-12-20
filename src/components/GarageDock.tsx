import { useState } from 'react';
import { ArrowLeft, Check, Lock, Play } from 'lucide-react';
import { BikeConfig, BikeModelId, PaintFinish } from '../game/types';
import {
  BIKE_MODELS,
  PAINT_PALETTE,
  RIDER_PALETTE,
  RIM_PALETTE,
  UPGRADE_COSTS,
} from '../game/storage';

interface GarageDockProps {
  bike: BikeConfig;
  credits: number;
  unlockedModels: BikeModelId[];
  onChangeBike: (next: BikeConfig) => void;
  onUnlockModel: (model: BikeModelId, price: number) => void;
  onUpgrade: (stat: keyof BikeConfig['upgrades'], cost: number) => void;
  onBack: () => void;
  onPlayNow: () => void;
}

type GarageTab = 'moto' | 'pintura' | 'piloto' | 'upgrades';

const STAT_LABELS: { key: keyof BikeConfig['upgrades']; label: string; desc: string }[] = [
  { key: 'engine', label: 'Motor', desc: 'Aceleração e velocidade máxima' },
  { key: 'suspension', label: 'Suspensão', desc: 'Estabilidade e absorção nos pousos' },
  { key: 'gyro', label: 'Giroscópio', desc: 'Velocidade de backflip e frontflip' },
  { key: 'nitro', label: 'Nitro', desc: 'Capacidade extra do turbo' },
];

export function GarageDock({
  bike,
  credits,
  unlockedModels,
  onChangeBike,
  onUnlockModel,
  onUpgrade,
  onBack,
  onPlayNow,
}: GarageDockProps) {
  const [tab, setTab] = useState<GarageTab>('moto');
  const spec = BIKE_MODELS[bike.model];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121721]/92 px-3.5 py-2 text-sm font-medium text-white hover:bg-[#1B2230] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-white leading-none">Garagem 3D</h1>
            <p className="text-xs text-slate-400 mt-0.5">Arraste para girar a moto</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-white/10 bg-[#121721]/92 px-3.5 py-2 text-right">
            <span className="block text-[10px] text-slate-400">Créditos</span>
            <span className="font-mono-num text-sm font-bold text-amber-400">{credits.toLocaleString('pt-BR')}</span>
          </div>
          <button
            onClick={onPlayNow}
            className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            Correr
          </button>
        </div>
      </div>

      {/* Unified Collapsible Bottom Customization Dock (Zero Mid-Screen Occlusion!) */}
      <div className="pointer-events-auto mx-auto w-full max-w-4xl rounded-xl border border-white/10 bg-[#121721]/95 p-4 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#0B0E14] p-1">
            {([
              ['moto', 'Modelos'],
              ['pintura', 'Pintura & Aros'],
              ['piloto', 'Piloto'],
              ['upgrades', 'Performance'],
            ] as [GarageTab, string][]).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === id ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Live Compact Model Spec Readout */}
          <div className="hidden sm:flex items-center gap-4 text-[11px] text-slate-400">
            <span>{spec.name}</span>
            <span aria-hidden="true">·</span>
            <span>Vel <strong className="font-mono-num text-white">{spec.stats.velocidade + bike.upgrades.engine * 4}</strong></span>
            <span>Giro <strong className="font-mono-num text-white">{spec.stats.giro + bike.upgrades.gyro * 4}</strong></span>
            <span>Estab <strong className="font-mono-num text-white">{spec.stats.estabilidade + bike.upgrades.suspension * 4}</strong></span>
          </div>
        </div>

        {tab === 'moto' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(Object.keys(BIKE_MODELS) as BikeModelId[]).map((id) => {
              const m = BIKE_MODELS[id];
              const unlocked = unlockedModels.includes(id);
              const selected = bike.model === id;
              const canBuy = credits >= m.price;
              return (
                <button
                  key={id}
                  onClick={() => {
                    if (unlocked) onChangeBike({ ...bike, model: id });
                    else if (canBuy) onUnlockModel(id, m.price);
                  }}
                  className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-amber-500 bg-amber-500/10'
                      : unlocked
                      ? 'border-white/10 bg-[#0B0E14]/70 hover:border-white/25'
                      : canBuy
                      ? 'border-white/10 bg-[#0B0E14]/70 hover:border-amber-500/50'
                      : 'border-white/5 bg-[#0B0E14]/40 opacity-65'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-display text-base font-bold text-white">{m.name}</span>
                    {selected ? (
                      <Check className="h-4 w-4 text-amber-400" />
                    ) : !unlocked ? (
                      <span className="flex items-center gap-1 font-mono-num text-xs text-amber-400">
                        <Lock className="h-3 w-3" /> {m.price.toLocaleString('pt-BR')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-400 line-clamp-1">{m.tagline}</p>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'pintura' && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="block text-xs text-slate-400 mb-2">Cor da carenagem</span>
              <div className="flex flex-wrap items-center gap-2">
                {PAINT_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    title={c.name}
                    onClick={() => onChangeBike({ ...bike, primaryColor: c.hex })}
                    className={`h-8 w-8 rounded-full border-2 transition-transform ${
                      bike.primaryColor === c.hex ? 'border-white scale-110' : 'border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-slate-400 mb-2">Acabamento</span>
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0E14] p-1">
                {([
                  ['metallic', 'Metálica'],
                  ['matte', 'Fosca'],
                  ['chrome', 'Cromada'],
                ] as [PaintFinish, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onChangeBike({ ...bike, finish: id })}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      bike.finish === id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-slate-400 mb-2">Cor dos aros</span>
              <div className="flex flex-wrap items-center gap-2">
                {RIM_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    title={c.name}
                    onClick={() => onChangeBike({ ...bike, rimColor: c.hex })}
                    className={`h-8 w-8 rounded-full border-2 transition-transform ${
                      bike.rimColor === c.hex ? 'border-white scale-110' : 'border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'piloto' && (
          <div>
            <span className="block text-xs text-slate-400 mb-2">Uniforme e capacete</span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {RIDER_PALETTE.map((p) => {
                const active =
                  bike.riderSuitColor === p.suit &&
                  bike.riderPantsColor === p.pants &&
                  bike.helmetColor === p.helmet;
                return (
                  <button
                    key={p.name}
                    onClick={() =>
                      onChangeBike({
                        ...bike,
                        riderSuitColor: p.suit,
                        riderPantsColor: p.pants,
                        helmetColor: p.helmet,
                      })
                    }
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-white/10 bg-[#0B0E14]/70 hover:border-white/25'
                    }`}
                  >
                    <span className="flex -space-x-1.5 shrink-0">
                      <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: p.suit }} />
                      <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: p.pants }} />
                      <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: p.helmet }} />
                    </span>
                    <span className="text-xs font-medium text-white truncate">{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'upgrades' && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {STAT_LABELS.map(({ key, label, desc }) => {
              const lvl = bike.upgrades[key];
              const isMax = lvl >= 3;
              const nextCost = isMax ? 0 : UPGRADE_COSTS[lvl + 1];
              const canBuy = !isMax && credits >= nextCost;
              return (
                <div key={key} className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#0B0E14]/75 p-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-white">{label}</span>
                      <span className="font-mono-num text-xs text-slate-400">Nv {lvl}/3</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{desc}</p>
                    <div className="mt-2.5 flex gap-1">
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 flex-1 rounded-full ${idx < lvl ? 'bg-amber-500' : 'bg-white/10'}`}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    disabled={isMax || !canBuy}
                    onClick={() => onUpgrade(key, nextCost)}
                    className={`mt-3 w-full rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      isMax
                        ? 'bg-white/5 text-slate-500 cursor-default'
                        : canBuy
                        ? 'bg-amber-500 text-[#0B0E14] hover:bg-amber-400'
                        : 'bg-white/5 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'Nível máximo' : `Melhorar · ${nextCost}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
