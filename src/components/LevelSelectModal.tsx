import { Play, Star, X } from 'lucide-react';
import { LevelDef } from '../game/levels';
import { LevelProgress } from '../game/types';

interface LevelSelectModalProps {
  open: boolean;
  onClose: () => void;
  levels: LevelDef[];
  progressMap: Record<string, LevelProgress>;
  selectedLevelId: string;
  onSelectLevel: (level: LevelDef) => void;
}

export function LevelSelectModal({
  open,
  onClose,
  levels,
  progressMap,
  selectedLevelId,
  onSelectLevel,
}: LevelSelectModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative w-full max-w-2xl rounded-xl border border-white/10 bg-[#121721] p-6 shadow-2xl max-h-[88vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-bold text-white">Selecionar Pista</h2>
        <p className="text-xs text-slate-400 mt-0.5 mb-5">
          5 circuitos progressivos com saltos altos, rampas metálicas e desafios de equilíbrio
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {levels.map((lvl) => {
            const p = progressMap[lvl.id];
            const stars = p?.stars ?? 0;
            const active = lvl.id === selectedLevelId;
            return (
              <button
                key={lvl.id}
                onClick={() => {
                  onSelectLevel(lvl);
                  onClose();
                }}
                className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-white/10 bg-[#0B0E14]/80 hover:border-amber-500/50'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-medium text-slate-400">
                        Pista 0{lvl.index} · {lvl.difficulty}
                      </span>
                      <h3 className="font-display text-lg font-bold text-white leading-tight mt-0.5">
                        {lvl.name}
                      </h3>
                    </div>
                    <div className="flex items-center gap-0.5 pt-1">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= stars ? 'fill-amber-400 text-amber-400' : 'text-white/15'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">{lvl.description}</p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                  <div className="text-[11px] text-slate-400">
                    Recorde{' '}
                    <span className="font-mono-num font-semibold text-white">
                      {(p?.bestScore ?? 0).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <span className="flex items-center gap-1 text-xs font-semibold text-amber-400 group-hover:translate-x-0.5 transition-transform">
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Jogar
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
