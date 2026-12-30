import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Droplets,
  GitCompareArrows,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  StepForward,
  TrendingUp,
} from 'lucide-react';
import {
  VESSEL_HEIGHT_CM,
  VesselCategory,
  VesselProfile,
  computeVesselTable,
  getRateTrend,
  getStateAtTime,
  getTotalFillTime,
} from '../math/vesselPhysics';
import { FLOW_RATES, FlowRateId, VESSELS } from '../math/vessels';
import {
  SavedCustomVessel,
  loadLabPrefs,
  persistLabPrefs,
  savedCustomToProfile,
} from '../storage/localStore';
import { VesselVisual } from './VesselVisual';
import { VesselThumbnail } from './VesselThumbnail';
import { HeightTimeGraph } from './HeightTimeGraph';

interface LabViewProps {
  savedVessels: SavedCustomVessel[];
  initialVesselId?: string | null;
  onConsumeInitialVessel?: () => void;
}

type CatalogFilter = 'Todos' | VesselCategory | 'Guardados';

export const LabView: React.FC<LabViewProps> = ({
  savedVessels,
  initialVesselId,
  onConsumeInitialVessel,
}) => {
  const initialPrefs = useMemo(() => loadLabPrefs(), []);

  const [vesselIdA, setVesselIdA] = useState<string>(initialPrefs.vesselIdA);
  const [compareMode, setCompareMode] = useState<boolean>(initialPrefs.compareMode);
  const [vesselIdB, setVesselIdB] = useState<string>(initialPrefs.vesselIdB);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const [categoryFilter, setCategoryFilter] = useState<CatalogFilter>('Todos');

  const [flowRateId, setFlowRateId] = useState<FlowRateId>(initialPrefs.flowRateId);
  const [isFlowing, setIsFlowing] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const [showSlope, setShowSlope] = useState<boolean>(true);
  const [showGhost, setShowGhost] = useState<boolean>(false);

  const savedProfiles = useMemo(
    () => savedVessels.map(savedCustomToProfile),
    [savedVessels]
  );

  const allVessels: VesselProfile[] = useMemo(
    () => [...VESSELS, ...savedProfiles],
    [savedProfiles]
  );

  // Jump directly to a newly created custom vessel when sent from Builder
  useEffect(() => {
    if (initialVesselId && allVessels.some((v) => v.id === initialVesselId)) {
      setVesselIdA(initialVesselId);
      setActiveSlot('A');
      setIsFlowing(false);
      setCurrentTime(0);
      onConsumeInitialVessel?.();
    }
  }, [initialVesselId, allVessels, onConsumeInitialVessel]);

  // Persist user lab preferences locally
  useEffect(() => {
    persistLabPrefs({
      vesselIdA,
      vesselIdB,
      compareMode,
      flowRateId,
    });
  }, [vesselIdA, vesselIdB, compareMode, flowRateId]);

  const findVessel = (id: string): VesselProfile =>
    allVessels.find((v) => v.id === id) ?? VESSELS[0];

  const flowRateObj = FLOW_RATES.find((f) => f.id === flowRateId) ?? FLOW_RATES[1];
  const flowRate = flowRateObj.value;

  const vesselA = useMemo(() => findVessel(vesselIdA), [vesselIdA, allVessels]);
  const vesselB = useMemo(
    () => (compareMode ? findVessel(vesselIdB) : null),
    [compareMode, vesselIdB, allVessels]
  );

  const isCustomA = savedProfiles.some((p) => p.id === vesselA.id);
  const isCustomB = vesselB ? savedProfiles.some((p) => p.id === vesselB.id) : false;

  const tableA = useMemo(
    () => computeVesselTable(vesselA, !isCustomA),
    [vesselA, isCustomA]
  );
  const tableB = useMemo(
    () => (vesselB ? computeVesselTable(vesselB, !isCustomB) : null),
    [vesselB, isCustomB]
  );

  const totalTimeA = getTotalFillTime(tableA, flowRate);
  const totalTimeB = tableB ? getTotalFillTime(tableB, flowRate) : 0;
  const maxSimulationTime = compareMode ? Math.max(totalTimeA, totalTimeB) : totalTimeA;

  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isFlowing) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (timestamp: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = timestamp;
      }
      const dt = Math.min(0.08, (timestamp - lastFrameRef.current) / 1000);
      lastFrameRef.current = timestamp;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= maxSimulationTime) {
          setIsFlowing(false);
          return maxSimulationTime;
        }
        return next;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isFlowing, maxSimulationTime]);

  const stateA = getStateAtTime(vesselA, tableA, currentTime, flowRate);
  const stateB = vesselB && tableB ? getStateAtTime(vesselB, tableB, currentTime, flowRate) : null;
  const trendA = getRateTrend(vesselA, stateA.h);

  const isFullA = currentTime >= totalTimeA - 0.01;
  const isFullAll = currentTime >= maxSimulationTime - 0.01;

  const handleAssignFromGrid = (id: string) => {
    if (compareMode && activeSlot === 'B') {
      setVesselIdB(id);
    } else {
      setVesselIdA(id);
    }
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleSwapPair = () => {
    setVesselIdA(vesselIdB);
    setVesselIdB(vesselIdA);
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleRandomPair = () => {
    const pool = allVessels;
    if (pool.length < 2) return;
    const idxA = Math.floor(Math.random() * pool.length);
    let idxB = Math.floor(Math.random() * (pool.length - 1));
    if (idxB >= idxA) idxB += 1;
    setVesselIdA(pool[idxA].id);
    setVesselIdB(pool[idxB].id);
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleFlowChange = (id: FlowRateId) => {
    setFlowRateId(id);
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleToggleTap = () => {
    if (isFullAll) {
      setCurrentTime(0);
      setIsFlowing(true);
    } else {
      setIsFlowing((prev) => !prev);
    }
  };

  const handleReset = () => {
    setIsFlowing(false);
    setCurrentTime(0);
  };

  const handleStepForward = () => {
    setIsFlowing(false);
    setCurrentTime((prev) => Math.min(maxSimulationTime, prev + 1));
  };

  const handleSeekTime = (t: number) => {
    setIsFlowing(false);
    setCurrentTime(Math.max(0, Math.min(maxSimulationTime, t)));
  };

  const filteredVessels = useMemo(() => {
    if (categoryFilter === 'Todos') return allVessels;
    if (categoryFilter === 'Guardados') return savedProfiles;
    return VESSELS.filter((v) => v.category === categoryFilter);
  }, [categoryFilter, allVessels, savedProfiles]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT / MAIN STAGE: Interactive Faucet + Vessel + Synchronized Graph */}
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        {/* Stage Header */}
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {compareMode && vesselB
                ? `${vesselA.shortName} vs. ${vesselB.shortName}`
                : vesselA.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{isCustomA ? 'Guardado por ti' : vesselA.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {compareMode && tableB
                  ? `A: ${Math.round(tableA.totalVolume)} mL · B: ${Math.round(tableB.totalVolume)} mL`
                  : `Capacidad ${Math.round(tableA.totalVolume)} mL`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {compareMode
                  ? `Llenado A: ${totalTimeA.toFixed(1)} s · B: ${totalTimeB.toFixed(1)} s`
                  : `Llenado total ${totalTimeA.toFixed(1)} s`}
              </span>
            </div>
          </div>

          {/* Stage utility toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSlope((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                showSlope
                  ? 'bg-teal-50 border-teal-200 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              Pendiente
            </button>
            <button
              type="button"
              onClick={() => setShowGhost((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showGhost
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              Ver guía completa
            </button>
            <button
              type="button"
              onClick={() => {
                setCompareMode((prev) => {
                  const next = !prev;
                  if (next && vesselIdA === vesselIdB) {
                    const fallback = VESSELS.find((v) => v.id !== vesselIdA)?.id ?? 'inverted-cone';
                    setVesselIdB(fallback);
                  }
                  return next;
                });
                setActiveSlot('B');
                setIsFlowing(false);
                setCurrentTime(0);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                compareMode
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
              Comparar dos
            </button>
          </div>
        </div>

        {/* Synchronized Simulation Area: Vessel(s) + Cartesian Graph */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-5">
            {compareMode && vesselB && stateB ? (
              <div className="grid grid-cols-2 gap-2 items-end">
                <VesselVisual
                  vessel={vesselA}
                  currentHeight={stateA.h}
                  isFlowing={isFlowing && !isFullA}
                  flowRate={flowRate}
                  onToggleTap={handleToggleTap}
                  accent="sky"
                  compact
                  label={`A · ${vesselA.shortName}`}
                  showMilestones={false}
                />
                <VesselVisual
                  vessel={vesselB}
                  currentHeight={stateB.h}
                  isFlowing={isFlowing && currentTime < totalTimeB - 0.01}
                  flowRate={flowRate}
                  onToggleTap={handleToggleTap}
                  accent="amber"
                  compact
                  label={`B · ${vesselB.shortName}`}
                  showMilestones={false}
                />
              </div>
            ) : (
              <VesselVisual
                vessel={vesselA}
                currentHeight={stateA.h}
                isFlowing={isFlowing && !isFullA}
                flowRate={flowRate}
                onToggleTap={handleToggleTap}
                accent="sky"
              />
            )}
            <p className="mt-1 text-center text-xs text-slate-400">
              Haz clic sobre la llave del grifo o usa los botones para abrir y cerrar
            </p>
          </div>

          <div className="md:col-span-7">
            <HeightTimeGraph
              vesselA={vesselA}
              tableA={tableA}
              currentTime={currentTime}
              flowRate={flowRate}
              onSeekTime={handleSeekTime}
              vesselB={vesselB}
              tableB={tableB}
              showFullGhost={showGhost}
              showSlopeTriangle={showSlope}
            />
          </div>
        </div>

        {/* Live Numeric Readout Strip */}
        <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-500">Tiempo transcurrido</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {stateA.t.toFixed(1)} <span className="text-xs font-normal text-slate-500">s</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">
              {compareMode ? 'Altura A / Altura B' : 'Altura del agua (h)'}
            </div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-sky-700 tabular-nums">
              {stateA.h.toFixed(1)}
              {compareMode && stateB ? (
                <span className="text-amber-700"> / {stateB.h.toFixed(1)} cm</span>
              ) : (
                <span className="text-xs font-normal text-slate-500"> / {VESSEL_HEIGHT_CM} cm</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Volumen acumulado (A)</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {Math.round(stateA.v)} <span className="text-xs font-normal text-slate-500">mL</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Rapidez A (Δh / Δt)</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-lg font-semibold text-teal-700 tabular-nums">
                {stateA.dhdt.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">cm/s</span>
              </span>
              <span className="text-xs font-medium text-slate-600">· {trendA}</span>
            </div>
          </div>
        </div>

        {/* Dynamic Didactic Callout */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <p className="text-sm text-slate-700 leading-relaxed">
            <span className="font-semibold text-slate-900">¿Qué está pasando en la gráfica? </span>
            {currentTime < 0.05 ? vesselA.explanation : vesselA.liveNote(stateA.h)}
          </p>
          {compareMode && vesselB && stateB && (
            <p className="mt-2 text-xs text-amber-900 leading-relaxed">
              <span className="font-semibold">
                Comparación A ({vesselA.shortName}) vs. B ({vesselB.shortName}):{' '}
              </span>
              con el mismo caudal ({flowRate} mL/s),{' '}
              {totalTimeA < totalTimeB
                ? `${vesselA.shortName} se llena primero (${totalTimeA.toFixed(1)} s frente a ${totalTimeB.toFixed(1)} s)`
                : totalTimeB < totalTimeA
                ? `${vesselB.shortName} se llena primero (${totalTimeB.toFixed(1)} s frente a ${totalTimeA.toFixed(1)} s)`
                : `ambos tardan exactamente lo mismo (${totalTimeA.toFixed(1)} s)`}
              . Rapidez actual de B:{' '}
              <span className="font-mono tabular-nums">{stateB.dhdt.toFixed(2)} cm/s</span>.
            </p>
          )}
        </div>
      </section>

      {/* RIGHT DECK: Faucet Controls & Flexible Dual-Slot Vessel Catalog */}
      <aside className="lg:col-span-4 flex flex-col gap-5">
        {/* Faucet Control Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">Control del grifo</h2>

          <div className="mt-3.5 flex items-center gap-2">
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
              ) : isFullAll ? (
                <>
                  <Droplets className="w-4 h-4" aria-hidden="true" />
                  Llenar de nuevo
                </>
              ) : currentTime > 0 ? (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Continuar llenado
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
              onClick={handleStepForward}
              disabled={isFullAll}
              title="Avanzar 1 segundo"
              className="py-2.5 px-3 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-mono font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <StepForward className="w-4 h-4" aria-hidden="true" />
              +1s
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="Vaciar y reiniciar"
              aria-label="Vaciar y reiniciar"
              className="p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Time Scrubber Slider */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
              <label htmlFor="lab-time-slider" className="font-medium">
                Instante de tiempo
              </label>
              <span className="font-mono tabular-nums text-slate-800">
                {currentTime.toFixed(1)} s / {maxSimulationTime.toFixed(1)} s
              </span>
            </div>
            <input
              id="lab-time-slider"
              type="range"
              min={0}
              max={maxSimulationTime}
              step={0.05}
              value={currentTime}
              onChange={(e) => handleSeekTime(parseFloat(e.target.value))}
              className="w-full h-2 rounded-lg cursor-pointer"
            />
          </div>

          {/* Constant Flow Rate Selector */}
          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
              <span className="font-medium">Caudal constante (Q)</span>
              <span className="font-mono tabular-nums text-slate-800">{flowRateObj.unitLabel}</span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {FLOW_RATES.map((rate) => {
                const active = rate.id === flowRateId;
                return (
                  <button
                    key={rate.id}
                    type="button"
                    onClick={() => handleFlowChange(rate.id)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {rate.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Vessel Selector Catalog with Flexible A / B Comparison Picker */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {compareMode ? 'Elige dos recipientes' : 'Catálogo de recipientes'}
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredVessels.length} de {allVessels.length}
            </span>
          </div>

          {/* Dual-Slot Interactive Picker when Compare Mode is ON */}
          {compareMode && vesselB && (
            <div className="mt-3 space-y-2 pb-3 border-b border-slate-100">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSlot('A')}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    activeSlot === 'A'
                      ? 'border-sky-600 bg-sky-50/70 ring-1 ring-sky-600'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-sky-700">Recipiente A (azul)</div>
                  <div className="text-xs font-medium text-slate-900 truncate mt-0.5">
                    {vesselA.shortName}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSlot('B')}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    activeSlot === 'B'
                      ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-amber-800">Recipiente B (ámbar)</div>
                  <div className="text-xs font-medium text-slate-900 truncate mt-0.5">
                    {vesselB.shortName}
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Toca una forma abajo para asignar a{' '}
                  <strong className={activeSlot === 'A' ? 'text-sky-700' : 'text-amber-800'}>
                    {activeSlot}
                  </strong>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSwapPair}
                    title="Intercambiar A y B"
                    className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                    A↔B
                  </button>
                  <button
                    type="button"
                    onClick={handleRandomPair}
                    title="Elegir dos recipientes al azar"
                    className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Shuffle className="w-3 h-3" aria-hidden="true" />
                    Azar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Category filter segmented control */}
          <div className="mt-3 flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'Todos', label: 'Todos' },
                { id: 'Lineal', label: 'Lineal' },
                { id: 'Curva simple', label: 'Curvas' },
                { id: 'Por tramos', label: 'Tramos' },
                { id: 'Guardados', label: `Míos (${savedProfiles.length})` },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Scrollable Vessel Grid */}
          {filteredVessels.length === 0 ? (
            <p className="mt-4 py-6 text-center text-xs text-slate-500">
              Aún no guardas recipientes propios. Créalos en la pestaña <strong>Constructor</strong> y aparecerán aquí.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2 max-h-[360px] overflow-y-auto pr-1">
              {filteredVessels.map((v) => {
                const isSelectedA = v.id === vesselIdA;
                const isSelectedB = compareMode && v.id === vesselIdB;
                let borderClass =
                  'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50';
                if (isSelectedA && isSelectedB) {
                  borderClass = 'bg-sky-50/70 border-sky-600 text-slate-900 ring-1 ring-amber-500';
                } else if (isSelectedA) {
                  borderClass = 'bg-sky-50/70 border-sky-500 text-sky-950';
                } else if (isSelectedB) {
                  borderClass = 'bg-amber-50/70 border-amber-500 text-amber-950';
                }

                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleAssignFromGrid(v.id)}
                    title={`${v.name} (${v.category})`}
                    className={`relative flex flex-col items-center p-2 rounded-lg border text-center transition-colors ${borderClass}`}
                  >
                    {compareMode && (isSelectedA || isSelectedB) && (
                      <span
                        className={`absolute top-1 right-1.5 text-[10px] font-mono font-bold ${
                          isSelectedA ? 'text-sky-700' : 'text-amber-700'
                        }`}
                      >
                        {isSelectedA && isSelectedB ? 'A·B' : isSelectedA ? 'A' : 'B'}
                      </span>
                    )}
                    <VesselThumbnail vessel={v} active={isSelectedA || isSelectedB} size={42} />
                    <span className="mt-1 text-[11px] font-medium leading-tight line-clamp-2">
                      {v.shortName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
