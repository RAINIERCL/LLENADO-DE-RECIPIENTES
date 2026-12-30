import React, { useMemo, useRef } from 'react';
import {
  CurvePoint,
  VESSEL_HEIGHT_CM,
  VesselDefinition,
  VesselPhysicsTable,
  sampleFillingCurve,
} from '../math/vesselEngine';

export interface FillingGraphProps {
  primaryCurve: CurvePoint[];
  primaryPoint: CurvePoint;
  primaryLabel: string;
  secondaryCurve?: CurvePoint[];
  secondaryPoint?: CurvePoint;
  secondaryLabel?: string;
  maxTimeSec: number;
  currentTimeSec: number;
  showFullGhost?: boolean;
  hideCurve?: boolean;
  showTangent?: boolean;
  projectorMode?: boolean;
  onScrubTime?: (timeSec: number) => void;
}

function buildPolylinePath(
  points: CurvePoint[],
  toX: (t: number) => number,
  toY: (h: number) => number,
  limitTime?: number
): string {
  if (points.length === 0) return '';
  const filtered =
    limitTime !== undefined ? points.filter((p) => p.t <= limitTime + 1e-4) : points;
  if (filtered.length === 0) return '';
  return filtered
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(2)} ${toY(p.h).toFixed(2)}`)
    .join(' ');
}

function niceTimeTicks(maxTime: number): number[] {
  const safeMax = Math.max(2, maxTime);
  const roughStep = safeMax / 5;
  const steps = [0.5, 1, 2, 2.5, 4, 5, 10, 15, 20];
  const step = steps.find((s) => s >= roughStep) ?? Math.ceil(roughStep);
  const ticks: number[] = [];
  for (let v = 0; v <= safeMax + 0.001; v += step) {
    ticks.push(Number(v.toFixed(1)));
  }
  return ticks;
}

export const FillingGraph: React.FC<FillingGraphProps> = ({
  primaryCurve,
  primaryPoint,
  primaryLabel,
  secondaryCurve,
  secondaryPoint,
  secondaryLabel,
  maxTimeSec,
  currentTimeSec,
  showFullGhost = false,
  hideCurve = false,
  showTangent = false,
  projectorMode = false,
  onScrubTime,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);

  const viewW = 540;
  const viewH = 340;
  const padL = 56;
  const padR = 24;
  const padT = 22;
  const padB = 48;
  const plotW = viewW - padL - padR;
  const plotH = viewH - padT - padB;

  const safeMaxTime = Math.max(2, maxTimeSec);

  const toX = (t: number) => padL + (Math.max(0, Math.min(t, safeMaxTime)) / safeMaxTime) * plotW;
  const toY = (h: number) => padT + plotH - (Math.max(0, Math.min(h, VESSEL_HEIGHT_CM)) / VESSEL_HEIGHT_CM) * plotH;

  const xTicks = useMemo(() => niceTimeTicks(safeMaxTime), [safeMaxTime]);
  const yTicks = [0, 5, 10, 15, 20];

  const primaryGhostPath = useMemo(
    () => buildPolylinePath(primaryCurve, toX, toY),
    [primaryCurve, safeMaxTime]
  );

  const primaryActivePath = useMemo(() => {
    const base = buildPolylinePath(primaryCurve, toX, toY, currentTimeSec);
    if (!base) return `M ${toX(0).toFixed(2)} ${toY(0).toFixed(2)}`;
    return `${base} L ${toX(primaryPoint.t).toFixed(2)} ${toY(primaryPoint.h).toFixed(2)}`;
  }, [primaryCurve, currentTimeSec, primaryPoint, safeMaxTime]);

  const secondaryGhostPath = useMemo(
    () => (secondaryCurve ? buildPolylinePath(secondaryCurve, toX, toY) : ''),
    [secondaryCurve, safeMaxTime]
  );

  const secondaryActivePath = useMemo(() => {
    if (!secondaryCurve || !secondaryPoint) return '';
    const base = buildPolylinePath(secondaryCurve, toX, toY, currentTimeSec);
    if (!base) return '';
    return `${base} L ${toX(secondaryPoint.t).toFixed(2)} ${toY(secondaryPoint.h).toFixed(2)}`;
  }, [secondaryCurve, secondaryPoint, currentTimeSec, safeMaxTime]);

  // Tangent line segment centered at primaryPoint
  const tangentSegment = useMemo(() => {
    if (!showTangent || hideCurve) return null;
    const slope = primaryPoint.dhdt; // cm/s
    const dtSpan = safeMaxTime * 0.14;
    const t1 = Math.max(0, primaryPoint.t - dtSpan);
    const t2 = Math.min(safeMaxTime, primaryPoint.t + dtSpan);
    const h1 = primaryPoint.h + slope * (t1 - primaryPoint.t);
    const h2 = primaryPoint.h + slope * (t2 - primaryPoint.t);
    // Clamp softly to plot area
    return {
      x1: toX(t1),
      y1: Math.max(padT, Math.min(padT + plotH, toY(h1))),
      x2: toX(t2),
      y2: Math.max(padT, Math.min(padT + plotH, toY(h2))),
    };
  }, [showTangent, hideCurve, primaryPoint, safeMaxTime]);

  const updateTimeFromPointer = (clientX: number) => {
    if (!onScrubTime || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * viewW;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    onScrubTime(frac * safeMaxTime);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!onScrubTime || hideCurve) return;
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateTimeFromPointer(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDraggingRef.current || !onScrubTime || hideCurve) return;
    updateTimeFromPointer(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
  };

  const px = toX(primaryPoint.t);
  const py = toY(primaryPoint.h);

  return (
    <div className="relative w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        className={`w-full h-auto select-none ${
          onScrubTime && !hideCurve ? 'cursor-ew-resize touch-none' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="img"
        aria-label={`Gráfica altura contra tiempo de ${primaryLabel}`}
      >
        {/* Plot area subtle backdrop */}
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="1"
          rx="6"
        />

        {/* Horizontal gridlines */}
        {yTicks.map((h) => {
          const y = toY(h);
          return (
            <g key={`y-${h}`}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke={h === 0 ? '#94A3B8' : '#F1F5F9'}
                strokeWidth={h === 0 ? 1.5 : 1}
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 font-mono tabular-nums"
                fontSize={projectorMode ? 13 : 11}
              >
                {h}
              </text>
            </g>
          );
        })}

        {/* Vertical gridlines */}
        {xTicks.map((t) => {
          const x = toX(t);
          return (
            <g key={`x-${t}`}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke={t === 0 ? '#94A3B8' : '#F1F5F9'}
                strokeWidth={t === 0 ? 1.5 : 1}
              />
              <text
                x={x}
                y={padT + plotH + 18}
                textAnchor="middle"
                className="fill-slate-500 font-mono tabular-nums"
                fontSize={projectorMode ? 13 : 11}
              >
                {t}
              </text>
            </g>
          );
        })}

        {/* Axis labels */}
        <text
          x={padL + plotW / 2}
          y={viewH - 8}
          textAnchor="middle"
          className="fill-slate-700 font-medium"
          fontSize={projectorMode ? 14 : 12}
        >
          Tiempo t (segundos)
        </text>
        <text
          x={16}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${padT + plotH / 2})`}
          className="fill-slate-700 font-medium"
          fontSize={projectorMode ? 14 : 12}
        >
          Altura h (cm)
        </text>

        {hideCurve ? (
          <g>
            <rect
              x={padL + 24}
              y={padT + plotH / 2 - 34}
              width={plotW - 48}
              height={68}
              rx="10"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeDasharray="5 5"
            />
            <text
              x={padL + plotW / 2}
              y={padT + plotH / 2 - 4}
              textAnchor="middle"
              className="fill-slate-700 font-semibold"
              fontSize="14"
            >
              Gráfica oculta para predicción
            </text>
            <text
              x={padL + plotW / 2}
              y={padT + plotH / 2 + 16}
              textAnchor="middle"
              className="fill-slate-500"
              fontSize="12"
            >
              Dibuja tu predicción en el cuaderno y abre el grifo para revelar.
            </text>
          </g>
        ) : (
          <>
            {/* Ghost full curves when enabled */}
            {showFullGhost && secondaryGhostPath && (
              <path
                d={secondaryGhostPath}
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2"
                strokeDasharray="5 5"
                opacity="0.32"
              />
            )}
            {showFullGhost && primaryGhostPath && (
              <path
                d={primaryGhostPath}
                fill="none"
                stroke="#0284C7"
                strokeWidth="2"
                strokeDasharray="5 5"
                opacity="0.32"
              />
            )}

            {/* Vertical scrubber time line */}
            {currentTimeSec > 0.01 && (
              <line
                x1={toX(currentTimeSec)}
                y1={padT}
                x2={toX(currentTimeSec)}
                y2={padT + plotH}
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Horizontal projection from active primary point to h-axis */}
            {primaryPoint.h > 0.05 && (
              <line
                x1={padL}
                y1={py}
                x2={px}
                y2={py}
                stroke="#0284C7"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                opacity="0.65"
              />
            )}

            {/* Secondary active curve (Compare mode) */}
            {secondaryActivePath && (
              <path
                d={secondaryActivePath}
                fill="none"
                stroke="#D97706"
                strokeWidth={projectorMode ? 4 : 3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Primary active curve */}
            <path
              d={primaryActivePath}
              fill="none"
              stroke="#0284C7"
              strokeWidth={projectorMode ? 4.4 : 3.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Tangent slope line at current point */}
            {tangentSegment && primaryPoint.t > 0.05 && (
              <g>
                <line
                  x1={tangentSegment.x1}
                  y1={tangentSegment.y1}
                  x2={tangentSegment.x2}
                  y2={tangentSegment.y2}
                  stroke="#059669"
                  strokeWidth={projectorMode ? 3 : 2.2}
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Secondary active point */}
            {secondaryPoint && (
              <circle
                cx={toX(secondaryPoint.t)}
                cy={toY(secondaryPoint.h)}
                r={projectorMode ? 6.5 : 5}
                fill="#FFFFFF"
                stroke="#D97706"
                strokeWidth="3"
              />
            )}

            {/* Primary active point */}
            <circle
              cx={px}
              cy={py}
              r={projectorMode ? 7.5 : 5.8}
              fill="#FFFFFF"
              stroke="#0284C7"
              strokeWidth="3.2"
            />
          </>
        )}
      </svg>

      {/* Subtle legend strip for compare mode */}
      {secondaryLabel && !hideCurve && (
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 px-1">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block w-4 h-0.5 bg-sky-600 rounded-full" />
            <span>{primaryLabel}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="inline-block w-4 h-0.5 bg-amber-600 rounded-full" />
            <span>{secondaryLabel}</span>
          </span>
        </div>
      )}
    </div>
  );
};

export interface MiniGraphSvgProps {
  vessel: VesselDefinition;
  table: VesselPhysicsTable;
  flowRateMlPerSec?: number;
  sharedMaxTimeSec?: number;
  highlight?: 'default' | 'selected' | 'correct' | 'wrong';
  className?: string;
}

export const MiniGraphSvg: React.FC<MiniGraphSvgProps> = ({
  vessel,
  table,
  flowRateMlPerSec = 80,
  sharedMaxTimeSec,
  highlight = 'default',
  className = 'w-full h-36',
}) => {
  const curve = useMemo(
    () => sampleFillingCurve(vessel, table, flowRateMlPerSec, 70),
    [vessel, table, flowRateMlPerSec]
  );

  const fillTime = table.totalVolumeMl / flowRateMlPerSec;
  const maxT = sharedMaxTimeSec ? Math.max(sharedMaxTimeSec, fillTime) : fillTime * 1.08;

  const viewW = 220;
  const viewH = 148;
  const padL = 30;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = viewW - padL - padR;
  const plotH = viewH - padT - padB;

  const toX = (t: number) => padL + (t / maxT) * plotW;
  const toY = (h: number) => padT + plotH - (h / VESSEL_HEIGHT_CM) * plotH;

  const path = useMemo(() => buildPolylinePath(curve, toX, toY), [curve, maxT]);

  const strokeColor =
    highlight === 'correct'
      ? '#059669'
      : highlight === 'wrong'
      ? '#DC2626'
      : highlight === 'selected'
      ? '#0284C7'
      : '#0F172A';

  return (
    <svg viewBox={`0 0 ${viewW} ${viewH}`} className={className} aria-hidden="true">
      {/* Subtle grid */}
      {[5, 10, 15, 20].map((h) => (
        <line
          key={h}
          x1={padL}
          y1={toY(h)}
          x2={padL + plotW}
          y2={toY(h)}
          stroke="#F1F5F9"
          strokeWidth="1"
        />
      ))}
      {/* Axes */}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#94A3B8" strokeWidth="1.4" />
      <line
        x1={padL}
        y1={padT + plotH}
        x2={padL + plotW}
        y2={padT + plotH}
        stroke="#94A3B8"
        strokeWidth="1.4"
      />
      {/* Labels */}
      <text x={padL - 6} y={padT + 6} textAnchor="end" className="fill-slate-400 font-mono" fontSize="9">
        20
      </text>
      <text x={padL - 6} y={padT + plotH / 2 + 3} textAnchor="end" className="fill-slate-400 font-mono" fontSize="9">
        10
      </text>
      <text x={padL - 6} y={padT + plotH + 3} textAnchor="end" className="fill-slate-400 font-mono" fontSize="9">
        0
      </text>
      <text x={padL + plotW / 2} y={viewH - 6} textAnchor="middle" className="fill-slate-400" fontSize="9.5">
        Tiempo (t)
      </text>
      <text x={padL + 6} y={padT + 9} className="fill-slate-400 font-mono" fontSize="9">
        h (cm)
      </text>

      {/* Curve */}
      <path
        d={path}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* End point dot */}
      <circle
        cx={toX(fillTime)}
        cy={toY(VESSEL_HEIGHT_CM)}
        r="3.2"
        fill={strokeColor}
      />
    </svg>
  );
};
