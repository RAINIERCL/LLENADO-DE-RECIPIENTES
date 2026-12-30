import React, { useMemo, useRef } from 'react';
import {
  ComputedVesselTable,
  GraphPoint,
  VESSEL_HEIGHT_CM,
  VesselProfile,
  generateCurvePoints,
  getStateAtTime,
  getTotalFillTime,
} from '../math/vesselPhysics';

interface HeightTimeGraphProps {
  vesselA: VesselProfile;
  tableA: ComputedVesselTable;
  currentTime: number;
  flowRate: number;
  onSeekTime?: (t: number) => void;
  vesselB?: VesselProfile | null;
  tableB?: ComputedVesselTable | null;
  showFullGhost?: boolean;
  showSlopeTriangle?: boolean;
  hiddenCurve?: boolean;
}

function niceTimeStep(maxTime: number): number {
  if (maxTime <= 6) return 1;
  if (maxTime <= 12) return 2;
  if (maxTime <= 25) return 5;
  if (maxTime <= 50) return 10;
  return 20;
}

export const HeightTimeGraph: React.FC<HeightTimeGraphProps> = ({
  vesselA,
  tableA,
  currentTime,
  flowRate,
  onSeekTime,
  vesselB,
  tableB,
  showFullGhost = false,
  showSlopeTriangle = true,
  hiddenCurve = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const viewW = 460;
  const viewH = 380;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 36;
  const padBottom = 48;

  const plotW = viewW - padLeft - padRight;
  const plotH = viewH - padTop - padBottom;

  const totalTimeA = getTotalFillTime(tableA, flowRate);
  const totalTimeB = tableB ? getTotalFillTime(tableB, flowRate) : 0;
  const rawMaxT = Math.max(totalTimeA, totalTimeB, 4);
  const stepT = niceTimeStep(rawMaxT);
  const axisMaxT = Math.ceil(rawMaxT / stepT) * stepT;

  const toX = (t: number) => padLeft + (t / axisMaxT) * plotW;
  const toY = (h: number) => padTop + plotH - (h / VESSEL_HEIGHT_CM) * plotH;

  const timeTicks = useMemo(() => {
    const arr: number[] = [];
    for (let t = 0; t <= axisMaxT + 1e-6; t += stepT) {
      arr.push(Number(t.toFixed(1)));
    }
    return arr;
  }, [axisMaxT, stepT]);

  const heightTicks = [0, 5, 10, 15, 20];

  const ghostPathA = useMemo(() => {
    if (!showFullGhost || hiddenCurve) return '';
    const pts = generateCurvePoints(vesselA, tableA, flowRate, totalTimeA, 140);
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(2)} ${toY(p.h).toFixed(2)}`)
      .join(' ');
  }, [vesselA, tableA, flowRate, totalTimeA, showFullGhost, hiddenCurve, axisMaxT]);

  const ghostPathB = useMemo(() => {
    if (!showFullGhost || !vesselB || !tableB || hiddenCurve) return '';
    const pts = generateCurvePoints(vesselB, tableB, flowRate, totalTimeB, 140);
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(2)} ${toY(p.h).toFixed(2)}`)
      .join(' ');
  }, [vesselB, tableB, flowRate, totalTimeB, showFullGhost, hiddenCurve, axisMaxT]);

  const livePointsA = useMemo(() => {
    if (hiddenCurve) return [];
    return generateCurvePoints(vesselA, tableA, flowRate, Math.min(currentTime, totalTimeA), 140);
  }, [vesselA, tableA, flowRate, currentTime, totalTimeA, hiddenCurve]);

  const livePathA = useMemo(
    () =>
      livePointsA
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(2)} ${toY(p.h).toFixed(2)}`)
        .join(' '),
    [livePointsA, axisMaxT]
  );

  const livePathB = useMemo(() => {
    if (!vesselB || !tableB || hiddenCurve) return '';
    const pts = generateCurvePoints(vesselB, tableB, flowRate, Math.min(currentTime, totalTimeB), 140);
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(2)} ${toY(p.h).toFixed(2)}`)
      .join(' ');
  }, [vesselB, tableB, flowRate, currentTime, totalTimeB, hiddenCurve, axisMaxT]);

  const stateA = getStateAtTime(vesselA, tableA, Math.min(currentTime, totalTimeA), flowRate);
  const stateB =
    vesselB && tableB
      ? getStateAtTime(vesselB, tableB, Math.min(currentTime, totalTimeB), flowRate)
      : null;

  const activeXA = toX(stateA.t);
  const activeYA = toY(stateA.h);

  // Tangent slope segment around stateA
  const tangentData = useMemo(() => {
    if (!showSlopeTriangle || hiddenCurve || currentTime <= 0.12) return null;
    const dt = axisMaxT * 0.085;
    const dh = stateA.dhdt * dt;
    // Center tangent segment on active point, clamped cleanly to plot bounds
    const t0 = Math.max(0, stateA.t - dt * 0.5);
    const t1 = Math.min(axisMaxT, stateA.t + dt * 0.5);
    const h0 = stateA.h - stateA.dhdt * (stateA.t - t0);
    const h1 = stateA.h + stateA.dhdt * (t1 - stateA.t);

    if (h0 < -1 || h1 > VESSEL_HEIGHT_CM + 2) {
      // Draw triangle backward from current point so it stays inside the graph
      const backDt = Math.min(stateA.t, dt);
      const backDh = stateA.dhdt * backDt;
      if (stateA.h - backDh < 0) return null;
      return {
        x0: toX(stateA.t - backDt),
        y0: toY(stateA.h - backDh),
        x1: toX(stateA.t),
        y1: toY(stateA.h),
        label: `${stateA.dhdt.toFixed(2)} cm/s`,
      };
    }

    return {
      x0: toX(t0),
      y0: toY(h0),
      x1: toX(t1),
      y1: toY(h1),
      label: `${stateA.dhdt.toFixed(2)} cm/s`,
    };
  }, [showSlopeTriangle, hiddenCurve, currentTime, stateA, axisMaxT]);

  const handlePointer = (clientX: number) => {
    if (!onSeekTime || !svgRef.current || hiddenCurve) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = viewW / rect.width;
    const svgX = (clientX - rect.left) * scaleX;
    const frac = Math.max(0, Math.min(1, (svgX - padLeft) / plotW));
    const targetT = Math.min(rawMaxT, frac * axisMaxT);
    onSeekTime(targetT);
  };

  return (
    <div className="w-full flex flex-col">
      {/* Legend row (clean unboxed text, never color-only) */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 px-1 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <span className="inline-block w-4 h-0.5 bg-sky-600 rounded-full" aria-hidden="true" />
            {vesselB ? `A: ${vesselA.shortName}` : `Altura vs. Tiempo (${vesselA.shortName})`}
          </span>
          {vesselB && (
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
              <span
                className="inline-block w-4 h-0.5 border-t-2 border-dashed border-amber-600"
                aria-hidden="true"
              />
              B: {vesselB.shortName}
            </span>
          )}
        </div>
        {onSeekTime && !hiddenCurve && (
          <span className="text-slate-400 hidden sm:inline">
            Haz clic o arrastra en la gráfica para explorar
          </span>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        className={`w-full h-auto max-h-[380px] select-none touch-none ${
          onSeekTime && !hiddenCurve ? 'cursor-crosshair' : ''
        }`}
        role="img"
        aria-label="Gráfica de altura en centímetros respecto al tiempo en segundos"
        onPointerDown={(e) => {
          if (!onSeekTime || hiddenCurve) return;
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          handlePointer(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        {/* Plot backdrop */}
        <rect
          x={padLeft}
          y={padTop}
          width={plotW}
          height={plotH}
          fill="#ffffff"
          stroke="#e2e8f0"
          strokeWidth="1"
          rx="4"
        />

        {/* Horizontal gridlines (height) */}
        {heightTicks.map((h) => {
          const y = toY(h);
          return (
            <g key={`hy-${h}`}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke={h === 0 ? '#64748b' : '#f1f5f9'}
                strokeWidth={h === 0 ? '1.5' : '1'}
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 font-mono"
                style={{ fontSize: '11px' }}
              >
                {h}
              </text>
            </g>
          );
        })}

        {/* Vertical gridlines (time) */}
        {timeTicks.map((t) => {
          const x = toX(t);
          return (
            <g key={`tx-${t}`}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={padTop + plotH}
                stroke={t === 0 ? '#64748b' : '#f1f5f9'}
                strokeWidth={t === 0 ? '1.5' : '1'}
              />
              <text
                x={x}
                y={padTop + plotH + 18}
                textAnchor="middle"
                className="fill-slate-500 font-mono"
                style={{ fontSize: '11px' }}
              >
                {t}
              </text>
            </g>
          );
        })}

        {/* Axis labels */}
        <text
          x={padLeft + plotW / 2}
          y={viewH - 8}
          textAnchor="middle"
          className="fill-slate-700 font-medium"
          style={{ fontSize: '12px' }}
        >
          Tiempo t (s)
        </text>
        <text
          x={15}
          y={padTop + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90, 15, ${padTop + plotH / 2})`}
          className="fill-slate-700 font-medium"
          style={{ fontSize: '12px' }}
        >
          Altura h (cm)
        </text>

        {/* Hidden prediction overlay */}
        {hiddenCurve ? (
          <g>
            <rect
              x={padLeft + 1}
              y={padTop + 1}
              width={plotW - 2}
              height={plotH - 2}
              fill="#f8fafc"
              fillOpacity="0.92"
              rx="3"
            />
            <text
              x={padLeft + plotW / 2}
              y={padTop + plotH / 2 - 8}
              textAnchor="middle"
              className="fill-slate-700 font-semibold"
              style={{ fontSize: '14px' }}
            >
              Gráfica oculta para predicción
            </text>
            <text
              x={padLeft + plotW / 2}
              y={padTop + plotH / 2 + 14}
              textAnchor="middle"
              className="fill-slate-500"
              style={{ fontSize: '12px' }}
            >
              Dibuja tu predicción y luego abre el grifo para revelarla
            </text>
          </g>
        ) : (
          <>
            {/* Milestone horizontal guides for Vessel A */}
            {vesselA.milestones?.map((m) => {
              const y = toY(m.height);
              return (
                <g key={`ms-${m.height}`}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke="#cbd5e1"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padLeft + plotW - 6}
                    y={y - 5}
                    textAnchor="end"
                    className="fill-slate-400"
                    style={{ fontSize: '10px' }}
                  >
                    {m.label}
                  </text>
                </g>
              );
            })}

            {/* Optional ghost full guide curve B (amber) */}
            {ghostPathB && vesselB && (
              <g aria-hidden="true">
                <path
                  d={ghostPathB}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  opacity="0.48"
                />
                <circle
                  cx={toX(totalTimeB)}
                  cy={toY(VESSEL_HEIGHT_CM)}
                  r="3.2"
                  fill="#f59e0b"
                  opacity="0.7"
                />
                <text
                  x={toX(totalTimeB)}
                  y={toY(VESSEL_HEIGHT_CM) - 7}
                  textAnchor="middle"
                  className="fill-amber-700 font-mono font-semibold"
                  style={{ fontSize: '9.5px' }}
                >
                  B
                </text>
              </g>
            )}

            {/* Optional ghost full guide curve A (sky) */}
            {ghostPathA && (
              <g aria-hidden="true">
                <path
                  d={ghostPathA}
                  fill="none"
                  stroke={vesselB ? '#0284c7' : '#94a3b8'}
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  opacity={vesselB ? 0.42 : 0.65}
                />
                {vesselB && (
                  <>
                    <circle
                      cx={toX(totalTimeA)}
                      cy={toY(VESSEL_HEIGHT_CM)}
                      r="3.2"
                      fill="#0284c7"
                      opacity="0.7"
                    />
                    <text
                      x={toX(totalTimeA)}
                      y={toY(VESSEL_HEIGHT_CM) - 7}
                      textAnchor="middle"
                      className="fill-sky-700 font-mono font-semibold"
                      style={{ fontSize: '9.5px' }}
                    >
                      A
                    </text>
                  </>
                )}
              </g>
            )}

            {/* Comparison Curve B */}
            {livePathB && (
              <path
                d={livePathB}
                fill="none"
                stroke="#d97706"
                strokeWidth="2.6"
                strokeDasharray="7 4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Primary Curve A */}
            {livePathA && (
              <path
                d={livePathA}
                fill="none"
                stroke="#0284c7"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Slope tangent triangle for Curve A */}
            {tangentData && (
              <g aria-hidden="true">
                {/* Right triangle legs showing Delta t and Delta h */}
                <path
                  d={`M ${tangentData.x0.toFixed(1)} ${tangentData.y0.toFixed(1)} L ${tangentData.x1.toFixed(1)} ${tangentData.y0.toFixed(1)} L ${tangentData.x1.toFixed(1)} ${tangentData.y1.toFixed(1)}`}
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="1.2"
                  strokeDasharray="2.5 2.5"
                  opacity="0.85"
                />
                {/* Tangent slope line */}
                <line
                  x1={tangentData.x0}
                  y1={tangentData.y0}
                  x2={tangentData.x1}
                  y2={tangentData.y1}
                  stroke="#0f766e"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Projection guide lines from active point A */}
            {currentTime > 0 && (
              <g aria-hidden="true">
                <line
                  x1={padLeft}
                  y1={activeYA}
                  x2={activeXA}
                  y2={activeYA}
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                  opacity="0.7"
                />
                <line
                  x1={activeXA}
                  y1={activeYA}
                  x2={activeXA}
                  y2={padTop + plotH}
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                  opacity="0.7"
                />
              </g>
            )}

            {/* Active marker B */}
            {stateB && (
              <circle
                cx={toX(stateB.t)}
                cy={toY(stateB.h)}
                r="5"
                fill="#ffffff"
                stroke="#d97706"
                strokeWidth="2.5"
              />
            )}

            {/* Active marker A */}
            <circle
              cx={activeXA}
              cy={activeYA}
              r="5.5"
              fill="#0284c7"
              stroke="#ffffff"
              strokeWidth="2.2"
            />

            {/* Coordinate callout near active point A */}
            {currentTime > 0.05 && (
              <g
                transform={`translate(${
                  activeXA > padLeft + plotW - 108 ? activeXA - 104 : activeXA + 10
                }, ${activeYA < padTop + 36 ? activeYA + 10 : activeYA - 28})`}
              >
                <rect
                  x="0"
                  y="0"
                  width="94"
                  height="22"
                  rx="4"
                  fill="#0f172a"
                  fillOpacity="0.88"
                />
                <text
                  x="47"
                  y="14.5"
                  textAnchor="middle"
                  className="fill-white font-mono"
                  style={{ fontSize: '10px' }}
                >
                  ({stateA.t.toFixed(1)}s, {stateA.h.toFixed(1)}cm)
                </text>
              </g>
            )}
          </>
        )}
      </svg>
    </div>
  );
};

interface MiniGraphSvgProps {
  points: GraphPoint[];
  maxT: number;
  highlight?: 'default' | 'correct' | 'wrong' | 'selected';
}

/**
 * Compact mathematically exact h(t) miniature graph for Challenges and Concepts views.
 */
export const MiniGraphSvg: React.FC<MiniGraphSvgProps> = ({
  points,
  maxT,
  highlight = 'default',
}) => {
  const w = 156;
  const h = 116;
  const pL = 22;
  const pR = 12;
  const pT = 12;
  const pB = 22;
  const pw = w - pL - pR;
  const ph = h - pT - pB;

  const strokeColor =
    highlight === 'correct'
      ? '#059669'
      : highlight === 'wrong'
      ? '#dc2626'
      : highlight === 'selected'
      ? '#0284c7'
      : '#0284c7';

  const d = useMemo(() => {
    return points
      .map((pt, idx) => {
        const x = pL + (pt.t / Math.max(0.1, maxT)) * pw;
        const y = pT + ph - (pt.h / VESSEL_HEIGHT_CM) * ph;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [points, maxT]);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto max-w-[168px]" aria-hidden="true">
      {/* Subtle grid */}
      <line x1={pL} y1={pT + ph * 0.5} x2={pL + pw} y2={pT + ph * 0.5} stroke="#f1f5f9" strokeWidth="1" />
      <line x1={pL + pw * 0.5} y1={pT} x2={pL + pw * 0.5} y2={pT + ph} stroke="#f1f5f9" strokeWidth="1" />
      {/* Axes */}
      <line x1={pL} y1={pT} x2={pL} y2={pT + ph} stroke="#64748b" strokeWidth="1.4" />
      <line x1={pL} y1={pT + ph} x2={pL + pw} y2={pT + ph} stroke="#64748b" strokeWidth="1.4" />
      {/* Axis letter labels */}
      <text x={pL - 9} y={pT + 8} textAnchor="middle" className="fill-slate-500 font-mono" style={{ fontSize: '9.5px' }}>
        h
      </text>
      <text x={pL + pw - 2} y={pT + ph + 13} textAnchor="end" className="fill-slate-500 font-mono" style={{ fontSize: '9.5px' }}>
        t
      </text>
      {/* Curve */}
      <path d={d} fill="none" stroke={strokeColor} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
