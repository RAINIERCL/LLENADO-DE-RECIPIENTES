import React, { useId, useMemo } from 'react';
import { MAX_RADIUS_CM, VESSEL_HEIGHT_CM, VesselProfile } from '../math/vesselPhysics';
import { DEFAULT_VESSEL_COLOR, shadeHex } from '../math/vesselColors';

interface VesselVisualProps {
  vessel: VesselProfile;
  currentHeight: number; // cm in [0, 20]
  isFlowing: boolean;
  flowRate: number; // mL/s (50, 100, 200)
  onToggleTap?: () => void;
  accent?: 'sky' | 'amber';
  compact?: boolean;
  label?: string;
  showControlLevels?: boolean;
  showMilestones?: boolean;
}

/**
 * Generates SVG paths for the vessel outline, glass highlight, and optional central core
 * strictly from the vessel's mathematical radiusAt(h), centerOffsetAt(h), and innerCoreRadiusAt(h).
 */
function buildVesselPaths(
  vessel: VesselProfile,
  baseCenterX: number,
  topY: number,
  bottomY: number,
  pxPerCmRadius: number
) {
  const steps = 160;
  const heightSpan = bottomY - topY;
  const leftPts: Array<[number, number]> = [];
  const rightPts: Array<[number, number]> = [];
  const coreLeftPts: Array<[number, number]> = [];
  const coreRightPts: Array<[number, number]> = [];

  const offsetPxAt = (h: number) =>
    vessel.centerOffsetAt ? vessel.centerOffsetAt(h) * pxPerCmRadius : 0;

  const hasCore = Boolean(vessel.innerCoreRadiusAt);

  for (let i = 0; i <= steps; i++) {
    const h = (i / steps) * VESSEL_HEIGHT_CM;
    const y = bottomY - (h / VESSEL_HEIGHT_CM) * heightSpan;
    const cx = baseCenterX + offsetPxAt(h);
    const r = Math.max(0.5, vessel.radiusAt(h));
    const dx = r * pxPerCmRadius;
    leftPts.push([cx - dx, y]);
    rightPts.push([cx + dx, y]);

    if (hasCore && vessel.innerCoreRadiusAt) {
      const rCore = Math.max(0, Math.min(r - 0.4, vessel.innerCoreRadiusAt(h)));
      const coreDx = rCore * pxPerCmRadius;
      coreLeftPts.push([cx - coreDx, y]);
      coreRightPts.push([cx + coreDx, y]);
    }
  }

  // Closed polygon path for outer walls
  const outlineParts: string[] = [];
  outlineParts.push(`M ${leftPts[0][0].toFixed(2)} ${leftPts[0][1].toFixed(2)}`);
  for (let i = 1; i <= steps; i++) {
    outlineParts.push(`L ${leftPts[i][0].toFixed(2)} ${leftPts[i][1].toFixed(2)}`);
  }
  for (let i = steps; i >= 0; i--) {
    outlineParts.push(`L ${rightPts[i][0].toFixed(2)} ${rightPts[i][1].toFixed(2)}`);
  }
  outlineParts.push('Z');

  // Outer glass wall stroke (open at top rim)
  const wallsParts: string[] = [];
  wallsParts.push(`M ${leftPts[steps][0].toFixed(2)} ${leftPts[steps][1].toFixed(2)}`);
  for (let i = steps - 1; i >= 0; i--) {
    wallsParts.push(`L ${leftPts[i][0].toFixed(2)} ${leftPts[i][1].toFixed(2)}`);
  }
  for (let i = 0; i <= steps; i++) {
    wallsParts.push(`L ${rightPts[i][0].toFixed(2)} ${rightPts[i][1].toFixed(2)}`);
  }

  // Optional solid central core polygon
  let corePathD = '';
  if (hasCore && coreLeftPts.length > 0) {
    const cParts: string[] = [];
    cParts.push(`M ${coreLeftPts[0][0].toFixed(2)} ${coreLeftPts[0][1].toFixed(2)}`);
    for (let i = 1; i <= steps; i++) {
      cParts.push(`L ${coreLeftPts[i][0].toFixed(2)} ${coreLeftPts[i][1].toFixed(2)}`);
    }
    for (let i = steps; i >= 0; i--) {
      cParts.push(`L ${coreRightPts[i][0].toFixed(2)} ${coreRightPts[i][1].toFixed(2)}`);
    }
    cParts.push('Z');
    corePathD = cParts.join(' ');
  }

  // Subtle specular inner reflection on left wall
  const glossParts: string[] = [];
  const insetRatio = 0.78;
  for (let i = Math.floor(steps * 0.12); i <= Math.floor(steps * 0.9); i++) {
    const h = (i / steps) * VESSEL_HEIGHT_CM;
    const y = bottomY - (h / VESSEL_HEIGHT_CM) * heightSpan;
    const cx = baseCenterX + offsetPxAt(h);
    const r = Math.max(0.5, vessel.radiusAt(h));
    const x = cx - r * pxPerCmRadius * insetRatio;
    glossParts.push(`${glossParts.length === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }

  const topCenterX = baseCenterX + offsetPxAt(VESSEL_HEIGHT_CM);
  const bottomCenterX = baseCenterX + offsetPxAt(0);
  const topRadiusPx = Math.max(0.5, vessel.radiusAt(VESSEL_HEIGHT_CM)) * pxPerCmRadius;
  const bottomRadiusPx = Math.max(0.5, vessel.radiusAt(0)) * pxPerCmRadius;
  const topCoreRadiusPx = vessel.innerCoreRadiusAt
    ? vessel.innerCoreRadiusAt(VESSEL_HEIGHT_CM) * pxPerCmRadius
    : 0;
  const bottomCoreRadiusPx = vessel.innerCoreRadiusAt
    ? vessel.innerCoreRadiusAt(0) * pxPerCmRadius
    : 0;

  return {
    clipPathD: outlineParts.join(' '),
    wallsD: wallsParts.join(' '),
    glossD: glossParts.join(' '),
    corePathD,
    topCenterX,
    bottomCenterX,
    topRadiusPx,
    bottomRadiusPx,
    topCoreRadiusPx,
    bottomCoreRadiusPx,
  };
}

export const VesselVisual: React.FC<VesselVisualProps> = ({
  vessel,
  currentHeight,
  isFlowing,
  flowRate,
  onToggleTap,
  accent = 'sky',
  compact = false,
  label,
  showControlLevels = false,
  showMilestones = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const viewW = compact ? 220 : 280;
  const viewH = compact ? 320 : 380;

  // Vertical layout coordinates
  const faucetSpoutY = compact ? 52 : 66;
  const topY = compact ? 86 : 108;
  const bottomY = compact ? 290 : 344;
  const heightSpan = bottomY - topY;
  const centerX = compact ? 116 : 148;
  const maxHalfWidthPx = compact ? 64 : 84;
  const pxPerCmRadius = maxHalfWidthPx / MAX_RADIUS_CM;

  const {
    clipPathD,
    wallsD,
    glossD,
    corePathD,
    topCenterX,
    bottomCenterX,
    topRadiusPx,
    bottomRadiusPx,
    topCoreRadiusPx,
    bottomCoreRadiusPx,
  } = useMemo(
    () => buildVesselPaths(vessel, centerX, topY, bottomY, pxPerCmRadius),
    [vessel, centerX, topY, bottomY, pxPerCmRadius]
  );

  const clampedH = Math.max(0, Math.min(VESSEL_HEIGHT_CM, currentHeight));
  const waterTopY = bottomY - (clampedH / VESSEL_HEIGHT_CM) * heightSpan;
  const waterCenterX =
    centerX + (vessel.centerOffsetAt ? vessel.centerOffsetAt(clampedH) * pxPerCmRadius : 0);
  const waterRadiusPx = Math.max(0.5, vessel.radiusAt(clampedH)) * pxPerCmRadius;

  // For annular vessels (with solid center core), aim faucet spout directly into the open ring channel
  const hasCore = Boolean(vessel.innerCoreRadiusAt);
  const spoutX = hasCore
    ? topCenterX + (topCoreRadiusPx + topRadiusPx) * 0.5
    : centerX;

  const streamWidth = flowRate >= 180 ? 8 : flowRate <= 60 ? 3.5 : 5.5;
  const isFull = clampedH >= VESSEL_HEIGHT_CM - 0.03;

  // Opaque colored shell when empty & closed; smoothly turns translucent as soon as faucet opens or water enters!
  const isTranslucent = isFlowing || clampedH > 0.05;
  const baseShellColor = vessel.shellColor || DEFAULT_VESSEL_COLOR;
  const shellHighlight = shadeHex(baseShellColor, 0.42);
  const shellMid = baseShellColor;
  const shellShadow = shadeHex(baseShellColor, -0.26);
  const shellRim = shadeHex(baseShellColor, -0.42);

  const waterColors =
    accent === 'amber'
      ? {
          top: '#fbbf24',
          mid: '#f59e0b',
          deep: '#d97706',
          surface: '#fde68a',
          stroke: '#b45309',
          stream: '#f59e0b',
        }
      : {
          top: '#38bdf8',
          mid: '#0ea5e9',
          deep: '#0284c7',
          surface: '#7dd3fc',
          stroke: '#0369a1',
          stream: '#0ea5e9',
        };

  const rulerTicks = [0, 5, 10, 15, 20];
  const rulerX = compact ? 34 : 44;

  return (
    <div className="relative flex flex-col items-center select-none w-full">
      {label && (
        <div className="mb-1 text-xs font-medium text-slate-600 flex items-center gap-1.5">
          <span
            className={`inline-block w-2.5 h-2.5 rounded-xs ${
              accent === 'amber' ? 'bg-amber-500' : 'bg-sky-600'
            }`}
            aria-hidden="true"
          />
          <span>{label}</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="w-full h-auto max-h-[380px] overflow-visible"
        role="img"
        aria-label={`Recipiente ${vessel.name}, altura del agua ${clampedH.toFixed(1)} centímetros de ${VESSEL_HEIGHT_CM}`}
      >
        <defs>
          <clipPath id={`clip-${uid}`}>
            <path d={clipPathD} />
          </clipPath>
          <linearGradient id={`water-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={waterColors.top} stopOpacity="0.9" />
            <stop offset="55%" stopColor={waterColors.mid} stopOpacity="0.94" />
            <stop offset="100%" stopColor={waterColors.deep} stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={`glass-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={shellShadow} stopOpacity="0.16" />
            <stop offset="28%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="72%" stopColor={shellHighlight} stopOpacity="0.12" />
            <stop offset="100%" stopColor={shellShadow} stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id={`shell-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={shellShadow} />
            <stop offset="24%" stopColor={shellHighlight} />
            <stop offset="58%" stopColor={shellMid} />
            <stop offset="100%" stopColor={shellShadow} />
          </linearGradient>
          <linearGradient id={`core-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="35%" stopColor="#e2e8f0" />
            <stop offset="75%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
          <linearGradient id={`metal-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="45%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>

        {/* Subtle lab bench surface */}
        <line
          x1={rulerX - 10}
          y1={bottomY + 8}
          x2={viewW - 12}
          y2={bottomY + 8}
          stroke="#cbd5e1"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Centimeter ruler along the left */}
        <g aria-hidden="true">
          <line
            x1={rulerX}
            y1={topY}
            x2={rulerX}
            y2={bottomY}
            stroke="#94a3b8"
            strokeWidth="1.2"
          />
          {rulerTicks.map((cm) => {
            const y = bottomY - (cm / VESSEL_HEIGHT_CM) * heightSpan;
            return (
              <g key={cm}>
                <line
                  x1={rulerX - 5}
                  y1={y}
                  x2={rulerX + 3}
                  y2={y}
                  stroke="#64748b"
                  strokeWidth="1.2"
                />
                <text
                  x={rulerX - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 font-mono"
                  style={{ fontSize: compact ? '9px' : '10.5px' }}
                >
                  {cm}
                </text>
              </g>
            );
          })}
          <text
            x={rulerX - 4}
            y={topY - 10}
            textAnchor="middle"
            className="fill-slate-500 font-mono font-medium"
            style={{ fontSize: compact ? '9px' : '10px' }}
          >
            cm
          </text>
        </g>

        {/* Optional control level guides (for Builder mode) */}
        {showControlLevels &&
          [0, 5, 10, 15, 20].map((cm) => {
            const y = bottomY - (cm / VESSEL_HEIGHT_CM) * heightSpan;
            const cx = centerX + (vessel.centerOffsetAt ? vessel.centerOffsetAt(cm) * pxPerCmRadius : 0);
            const rPx = Math.max(0.5, vessel.radiusAt(cm)) * pxPerCmRadius;
            return (
              <g key={`lvl-${cm}`} aria-hidden="true">
                <line
                  x1={cx - rPx}
                  y1={y}
                  x2={cx + rPx}
                  y2={y}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.7"
                />
                <circle cx={cx - rPx} cy={y} r="3" fill="#0284c7" />
                <circle cx={cx + rPx} cy={y} r="3" fill="#0284c7" />
              </g>
            );
          })}

        {/* Optional milestone height guides */}
        {showMilestones &&
          vessel.milestones?.map((m) => {
            const y = bottomY - (m.height / VESSEL_HEIGHT_CM) * heightSpan;
            return (
              <line
                key={m.height}
                x1={rulerX + 4}
                y1={y}
                x2={viewW - 10}
                y2={y}
                stroke="#cbd5e1"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            );
          })}

        {/* Interactive Laboratory Faucet */}
        <g
          onClick={onToggleTap}
          className={onToggleTap ? 'cursor-pointer group' : undefined}
          role={onToggleTap ? 'button' : undefined}
          tabIndex={onToggleTap ? 0 : undefined}
          aria-label={
            onToggleTap ? (isFlowing ? 'Cerrar grifo de agua' : 'Abrir grifo de agua') : undefined
          }
          onKeyDown={(e) => {
            if (onToggleTap && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onToggleTap();
            }
          }}
        >
          {/* Wall mount / feed pipe coming from left */}
          <rect
            x={compact ? 18 : 22}
            y={faucetSpoutY - 34}
            width={spoutX - (compact ? 18 : 22) + 8}
            height="14"
            rx="4"
            fill={`url(#metal-${uid})`}
            stroke="#475569"
            strokeWidth="1.2"
          />
          {/* Wall flange */}
          <rect
            x={compact ? 12 : 16}
            y={faucetSpoutY - 41}
            width="9"
            height="28"
            rx="2"
            fill="#64748b"
          />
          {/* Downward curved spout */}
          <path
            d={`M ${spoutX - 8} ${faucetSpoutY - 22} L ${spoutX - 8} ${faucetSpoutY - 6} L ${spoutX + 8} ${faucetSpoutY - 6} L ${spoutX + 8} ${faucetSpoutY - 22} Z`}
            fill={`url(#metal-${uid})`}
            stroke="#475569"
            strokeWidth="1.2"
          />
          {/* Aerator nozzle */}
          <rect
            x={spoutX - 9.5}
            y={faucetSpoutY - 7}
            width="19"
            height="6.5"
            rx="2"
            fill="#475569"
          />

          {/* Valve stem + rotary handle */}
          <rect
            x={spoutX - 3.5}
            y={faucetSpoutY - 44}
            width="7"
            height="11"
            fill="#64748b"
          />
          <g
            style={{
              transform: `rotate(${isFlowing ? 0 : -28}deg)`,
              transformOrigin: `${spoutX}px ${faucetSpoutY - 45}px`,
              transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <rect
              x={spoutX - 20}
              y={faucetSpoutY - 49}
              width="40"
              height="8"
              rx="4"
              fill={isFlowing ? '#0284c7' : '#334155'}
              className={onToggleTap ? 'group-hover:fill-sky-600 transition-colors' : undefined}
            />
            <circle cx={spoutX} cy={faucetSpoutY - 45} r="4.5" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
          </g>
        </g>

        {/* Glass vessel background tint */}
        <path d={clipPathD} fill={`url(#glass-${uid})`} />

        {/* Animated Water Stream */}
        {isFlowing && !isFull && (
          <g aria-hidden="true">
            <line
              x1={spoutX}
              y1={faucetSpoutY}
              x2={spoutX}
              y2={Math.max(faucetSpoutY + 4, waterTopY + 2)}
              stroke={waterColors.stream}
              strokeWidth={streamWidth}
              strokeLinecap="round"
              opacity="0.88"
            />
            <line
              x1={spoutX}
              y1={faucetSpoutY}
              x2={spoutX}
              y2={Math.max(faucetSpoutY + 4, waterTopY + 2)}
              stroke="#e0f2fe"
              strokeWidth={Math.max(1.5, streamWidth * 0.38)}
              strokeDasharray="10 18"
              strokeLinecap="round"
              className="animate-water-stream"
              opacity="0.85"
            />
          </g>
        )}

        {/* Water fill inside vessel clip */}
        <g clipPath={`url(#clip-${uid})`}>
          {clampedH > 0.01 && (
            <rect
              x={rulerX}
              y={waterTopY}
              width={viewW - rulerX}
              height={bottomY - waterTopY + 8}
              fill={`url(#water-${uid})`}
            />
          )}

          {/* Water surface meniscus ellipse */}
          {clampedH > 0.08 && (
            <ellipse
              cx={waterCenterX}
              cy={waterTopY}
              rx={Math.max(2, waterRadiusPx - 0.5)}
              ry={Math.min(5.5, Math.max(2.2, waterRadiusPx * 0.1))}
              fill={waterColors.surface}
              stroke={waterColors.stroke}
              strokeWidth="1"
              opacity="0.92"
            />
          )}

          {/* Splash ripples where stream hits water surface */}
          {isFlowing && !isFull && (
            <ellipse
              cx={spoutX}
              cy={waterTopY}
              rx={hasCore ? 11 : Math.min(waterRadiusPx * 0.72, 22)}
              ry={2.8}
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.5"
              className="animate-water-ripple"
            />
          )}
        </g>

        {/* Optional solid central core (displaces water in annular vessels like Bundt mold) */}
        {hasCore && corePathD && (
          <g>
            <path
              d={corePathD}
              fill={`url(#core-${uid})`}
              stroke="#475569"
              strokeWidth="1.6"
            />
            <ellipse
              cx={bottomCenterX}
              cy={bottomY}
              rx={bottomCoreRadiusPx}
              ry={Math.min(4, Math.max(1.8, bottomCoreRadiusPx * 0.1))}
              fill="#94a3b8"
              stroke="#475569"
              strokeWidth="1.2"
            />
            <ellipse
              cx={topCenterX}
              cy={topY}
              rx={topCoreRadiusPx}
              ry={Math.min(4.5, Math.max(2, topCoreRadiusPx * 0.12))}
              fill="#e2e8f0"
              stroke="#475569"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* Bottom base ellipse */}
        <ellipse
          cx={bottomCenterX}
          cy={bottomY}
          rx={bottomRadiusPx}
          ry={Math.min(5, Math.max(2, bottomRadiusPx * 0.08))}
          fill={isTranslucent ? 'none' : shellShadow}
          fillOpacity={isTranslucent ? 0 : 0.4}
          stroke={shellRim}
          strokeWidth="1.4"
          opacity="0.75"
        />

        {/* Colored exterior shell: solid opaque when empty & closed, smoothly turns translucent glass when faucet opens or filling */}
        <path
          d={clipPathD}
          fill={`url(#shell-${uid})`}
          style={{
            opacity: isTranslucent ? 0.14 : 0.94,
            transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
            pointerEvents: 'none',
          }}
        />

        {/* Vessel outer walls */}
        <path
          d={wallsD}
          fill="none"
          stroke={shellRim}
          strokeWidth="2.3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Specular vertical highlight */}
        <path
          d={glossD}
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity={isTranslucent ? '0.62' : '0.42'}
          style={{ transition: 'opacity 420ms ease' }}
        />

        {/* Top open rim ellipse */}
        <ellipse
          cx={topCenterX}
          cy={topY}
          rx={topRadiusPx}
          ry={Math.min(6, Math.max(2.5, topRadiusPx * 0.1))}
          fill={isTranslucent ? '#f8fafc' : shellShadow}
          fillOpacity={isTranslucent ? 0.45 : 0.55}
          stroke={shellRim}
          strokeWidth="2"
          style={{ transition: 'fill 420ms ease, fill-opacity 420ms ease' }}
        />

        {/* Live water height projection indicator */}
        <g aria-hidden="true">
          <line
            x1={rulerX}
            y1={waterTopY}
            x2={viewW - 4}
            y2={waterTopY}
            stroke={accent === 'amber' ? '#d97706' : '#0284c7'}
            strokeWidth="1.3"
            strokeDasharray="4 3"
            opacity={clampedH > 0.05 ? 0.85 : 0.35}
          />
          <circle
            cx={rulerX}
            cy={waterTopY}
            r="3.2"
            fill={accent === 'amber' ? '#d97706' : '#0284c7'}
          />
        </g>
      </svg>
    </div>
  );
};
