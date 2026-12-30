import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkCheck,
  Camera,
  Droplets,
  Eye,
  EyeOff,
  Pause,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  buildCustomVessel,
  computeVesselTable,
  getRateTrend,
  getStateAtTime,
  getTotalFillTime,
  resampleRadii,
} from '../math/vesselPhysics';
import {
  RadiiTuple,
  SavedCustomVessel,
  savedCustomToProfile,
} from '../storage/localStore';
import { DEFAULT_VESSEL_COLOR, VESSEL_COLOR_PALETTE } from '../math/vesselColors';
import { VesselVisual } from './VesselVisual';
import { VesselThumbnail } from './VesselThumbnail';
import { HeightTimeGraph } from './HeightTimeGraph';
import { PhotoVesselCreator } from './PhotoVesselCreator';

interface BuilderViewProps {
  savedVessels: SavedCustomVessel[];
  onSaveVessel: (vessel: SavedCustomVessel) => void;
  onDeleteVessel: (id: string) => void;
  onOpenInLab: (id: string) => void;
}

const PRESETS: { name: string; radii: RadiiTuple; smooth: boolean }[] = [
  { name: 'Cilindro', radii: [4.0, 4.0, 4.0, 4.0, 4.0], smooth: false },
  { name: 'Embudo abierto', radii: [1.8, 2.2, 3.6, 5.0, 6.0], smooth: false },
  { name: 'Jarrón', radii: [3.2, 5.6, 5.0, 2.3, 3.6], smooth: true },
  { name: 'Doble escalón', radii: [5.4, 5.4, 3.0, 3.0, 1.8], smooth: false },
];

const LEVEL_LABELS = [
  { idx: 4, label: 'Boca (20 cm)' },
  { idx: 3, label: 'Nivel 15 cm' },
  { idx: 2, label: 'Centro (10 cm)' },
  { idx: 1, label: 'Nivel 5 cm' },
  { idx: 0, label: 'Base (0 cm)' },
];

const BUILDER_FLOW_RATE = 100;

export const BuilderView: React.FC<BuilderViewProps> = ({
  savedVessels,
  onSaveVessel,
  onDeleteVessel,
  onOpenInLab,
}) => {
  const [builderMode, setBuilderMode] = useState<'sliders' | 'photo'>('sliders');

  const [radii, setRadii] = useState<RadiiTuple>([4.6, 5.2, 2.6, 4.4, 2.2]);
  const [smooth, setSmooth] = useState<boolean>(true);
  const [shellColor, setShellColor] = useState<string>(DEFAULT_VESSEL_COLOR);
  const [vesselName, setVesselName] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [hideGraphForPrediction, setHideGraphForPrediction] = useState<boolean>(false);

  const [isFlowing, setIsFlowing] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const customVessel = useMemo(() => {
    const base = buildCustomVessel(radii, smooth, undefined, shellColor);
    const trimmed = vesselName.trim();
    return trimmed
      ? { ...base, name: trimmed, shortName: trimmed }
      : base;
  }, [radii, smooth, shellColor, vesselName]);

  const table = useMemo(() => computeVesselTable(customVessel, false), [customVessel]);
  const totalTime = getTotalFillTime(table, BUILDER_FLOW_RATE);

  const lastFrameRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isFlowing) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (ts: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = ts;
      const dt = Math.min(0.08, (ts - lastFrameRef.current) / 1000);
      lastFrameRef.current = ts;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalTime) {
          setIsFlowing(false);
          return totalTime;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isFlowing, totalTime]);

  useEffect(() => {
    if (!saveFeedback) return;
    const timer = window.setTimeout(() => setSaveFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [saveFeedback]);

  const state = getStateAtTime(customVessel, table, currentTime, BUILDER_FLOW_RATE);
  const trend = getRateTrend(customVessel, state.h);
  const isFull = currentTime >= totalTime - 0.01;

  const updateRadius = (index: number, value: number) => {
    setRadii((prev) => {
      const next = [...prev] as RadiiTuple;
      next[index] = value;
      return next;
    });
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setRadii(preset.radii);
    setSmooth(preset.smooth);
    setEditingId(null);
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = vesselName.trim() || `Mi recipiente ${savedVessels.length + 1}`;
    const record: SavedCustomVessel = {
      id: editingId ?? `custom-saved-${Date.now()}`,
      name: cleanName,
      radii: [...radii],
      color: shellColor,
      smooth,
      source: 'manual',
      createdAt: Date.now(),
    };
    onSaveVessel(record);
    setVesselName(cleanName);
    setEditingId(record.id);
    setSaveFeedback(
      editingId
        ? `Actualizado «${cleanName}» en este dispositivo`
        : `Guardado «${cleanName}» — ya disponible en el Laboratorio`
    );
  };

  const handleLoadSaved = (item: SavedCustomVessel) => {
    const fivePoint = resampleRadii(item.radii, 5, item.heights) as RadiiTuple;
    setRadii(fivePoint);
    setSmooth(item.smooth);
    setShellColor(item.color || DEFAULT_VESSEL_COLOR);
    setVesselName(item.name);
    setEditingId(item.id);
    setBuilderMode('sliders');
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleToggleTap = () => {
    if (hideGraphForPrediction) {
      setHideGraphForPrediction(false);
    }
    if (isFull) {
      setCurrentTime(0);
      setIsFlowing(true);
    } else {
      setIsFlowing((v) => !v);
    }
  };

  return (
    <div className="space-y-6">
      {/* Builder Mode Switcher: Manual Sliders vs. Photo Capture (Zero-AI) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setBuilderMode('sliders')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              builderMode === 'sliders'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            Diseño con deslizadores
          </button>
          <button
            type="button"
            onClick={() => {
              setIsFlowing(false);
              setBuilderMode('photo');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              builderMode === 'photo'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            Crear desde foto
          </button>
        </div>

        <span className="text-xs text-slate-500">
          {builderMode === 'photo'
            ? 'Toma una foto o sube una imagen · Detección local por contraste (sin IA)'
            : 'Ajusta el radio en 5 alturas o guarda tu diseño para usarlo en el Laboratorio'}
        </span>
      </div>

      {builderMode === 'photo' ? (
        <PhotoVesselCreator
          savedCount={savedVessels.length}
          onSaveVessel={onSaveVessel}
          onOpenInLab={onOpenInLab}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT STAGE: Custom Vessel + Live Graph */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {vesselName.trim() || 'Constructor de recipientes'}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{smooth ? 'Curvas suaves' : 'Paredes rectas'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Capacidad {Math.round(table.totalVolume)} mL
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Llenado total {totalTime.toFixed(1)} s
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHideGraphForPrediction((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  hideGraphForPrediction
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {hideGraphForPrediction ? (
                  <>
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Mostrar gráfica
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    Modo predicción (ocultar gráfica)
                  </>
                )}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5">
                <VesselVisual
                  vessel={customVessel}
                  currentHeight={state.h}
                  isFlowing={isFlowing && !isFull}
                  flowRate={BUILDER_FLOW_RATE}
                  onToggleTap={handleToggleTap}
                  showControlLevels
                  showMilestones={false}
                />
              </div>

              <div className="md:col-span-7">
                <HeightTimeGraph
                  vesselA={customVessel}
                  tableA={table}
                  currentTime={currentTime}
                  flowRate={BUILDER_FLOW_RATE}
                  onSeekTime={(t) => {
                    setIsFlowing(false);
                    setCurrentTime(Math.max(0, Math.min(totalTime, t)));
                  }}
                  hiddenCurve={hideGraphForPrediction}
                  showSlopeTriangle
                />
              </div>
            </div>

            {/* Live telemetry strip */}
            <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500">Tiempo (t)</div>
                <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {state.t.toFixed(1)} s
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Altura (h)</div>
                <div className="font-mono text-base font-semibold text-sky-700 tabular-nums">
                  {state.h.toFixed(1)} cm
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Radio actual r(h)</div>
                <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {customVessel.radiusAt(state.h).toFixed(1)} cm
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Rapidez (Δh/Δt)</div>
                <div className="font-mono text-base font-semibold text-teal-700 tabular-nums">
                  {state.dhdt.toFixed(2)} cm/s{' '}
                  <span className="font-sans text-xs font-normal text-slate-600">· {trend}</span>
                </div>
              </div>
            </div>

            <p className="mt-4 pt-3 border-t border-slate-100 text-sm text-slate-700">
              {hideGraphForPrediction
                ? 'Ideal para el pizarrón: ajusta el perfil del recipiente, pide al grupo que bosqueje la gráfica en su cuaderno y presiona «Abrir grifo» para comprobarla.'
                : customVessel.liveNote(state.h)}
            </p>
          </section>

          {/* RIGHT DECK: Tap + Save Form + 5-Level Radius Sliders + Presets */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Tap Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTap}
                className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                  isFlowing
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-sky-600 text-white hover:bg-sky-700'
                }`}
              >
                {isFlowing ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    Cerrar grifo
                  </>
                ) : hideGraphForPrediction ? (
                  <>
                    <Droplets className="w-4 h-4" aria-hidden="true" />
                    Abrir grifo y revelar
                  </>
                ) : (
                  <>
                    <Droplets className="w-4 h-4" aria-hidden="true" />
                    Abrir grifo
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsFlowing(false);
                  setCurrentTime(0);
                }}
                aria-label="Reiniciar recipiente"
                className="p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Vessel Material Color Picker */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Color del recipiente</span>
                <span className="text-[11px] text-slate-500">Se vuelve translúcido al abrir el grifo</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {VESSEL_COLOR_PALETTE.map((swatch) => {
                  const active = shellColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => setShellColor(swatch.hex)}
                      title={swatch.label}
                      aria-label={`Color ${swatch.label}`}
                      className={`w-6 h-6 rounded-full border transition-transform ${
                        active
                          ? 'ring-2 ring-offset-1 ring-slate-900 scale-110 border-white'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
                <label
                  title="Elegir otro color"
                  className="w-6 h-6 rounded-full border border-dashed border-slate-400 flex items-center justify-center text-[10px] font-bold text-slate-600 cursor-pointer hover:border-slate-700 overflow-hidden relative"
                >
                  <span>+</span>
                  <input
                    type="color"
                    value={shellColor}
                    onChange={(e) => setShellColor(e.target.value)}
                    aria-label="Elegir color personalizado"
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Save Custom Vessel Locally */}
            <form onSubmit={handleSaveCurrent} className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="custom-vessel-name" className="text-xs font-semibold text-slate-800">
                  Guardar este recipiente
                </label>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setVesselName('');
                    }}
                    className="text-[11px] text-sky-700 hover:underline"
                  >
                    Crear como nuevo
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="custom-vessel-name"
                  type="text"
                  maxLength={28}
                  value={vesselName}
                  onChange={(e) => setVesselName(e.target.value)}
                  placeholder="Ej. Florero de 3.° B"
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {editingId ? 'Actualizar' : 'Guardar'}
                </button>
              </div>
              {saveFeedback && (
                <p className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1.5">
                  <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{saveFeedback}</span>
                </p>
              )}
            </form>

            {/* Wall Style Toggle */}
            <div className="pt-4 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-600 mb-2">Forma de las paredes</div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setSmooth(false);
                    setIsFlowing(false);
                    setCurrentTime(0);
                  }}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    !smooth ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Paredes rectas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSmooth(true);
                    setIsFlowing(false);
                    setCurrentTime(0);
                  }}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    smooth ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Curvas suaves
                </button>
              </div>
            </div>

            {/* 5 Radius Sliders */}
            <div className="pt-4 border-t border-slate-100 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Ancho en cada altura</h2>
                <span className="text-xs text-slate-400">Radio (cm)</span>
              </div>

              {LEVEL_LABELS.map(({ idx, label }) => (
                <div key={idx}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label htmlFor={`radius-slider-${idx}`} className="font-medium text-slate-700">
                      {label}
                    </label>
                    <span className="font-mono tabular-nums text-sky-700 font-medium">
                      r = {radii[idx].toFixed(1)} cm
                    </span>
                  </div>
                  <input
                    id={`radius-slider-${idx}`}
                    type="range"
                    min={1.4}
                    max={6.0}
                    step={0.2}
                    value={radii[idx]}
                    onChange={(e) => updateRadius(idx, parseFloat(e.target.value))}
                    className="w-full h-2 rounded-lg cursor-pointer"
                  />
                </div>
              ))}
            </div>

            {/* Quick Starting Shapes */}
            <div className="pt-4 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-600 mb-2">Plantillas rápidas</div>
              <div className="grid grid-cols-2 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="py-1.5 px-3 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors text-left"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* SAVED CUSTOM VESSELS GALLERY (Persisted Locally) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Mis recipientes guardados</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Se guardan automáticamente en este dispositivo (manuales y desde foto) y aparecen en el Laboratorio y en el modo Comparar.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {savedVessels.length} {savedVessels.length === 1 ? 'recipiente' : 'recipientes'}
          </span>
        </div>

        {savedVessels.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Todavía no has guardado ningún recipiente. Crea uno con los deslizadores o desde una
            foto y pulsa <strong>Guardar</strong> para conservarlo aquí.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {savedVessels.map((item) => {
              const profile = savedCustomToProfile(item);
              const isEditingThis = editingId === item.id && builderMode === 'sliders';
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                    isEditingThis
                      ? 'border-sky-500 bg-sky-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <VesselThumbnail vessel={profile} active={isEditingThis} size={50} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.source === 'photo' ? 'Desde foto' : 'Manual'}
                        <span className="mx-1" aria-hidden="true">·</span>
                        {item.smooth ? 'Suave' : 'Recto'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleLoadSaved(item)}
                      className="flex-1 py-1.5 px-2 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      Ajustar
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInLab(item.id)}
                      className="flex-1 py-1.5 px-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      Laboratorio
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteVessel(item.id);
                        if (editingId === item.id) setEditingId(null);
                      }}
                      title={`Eliminar ${item.name}`}
                      aria-label={`Eliminar ${item.name}`}
                      className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
