import React, { useId, useMemo } from 'react';
import { MAX_RADIUS_CM, VesselDefinition } from '../math/vesselEngine';

interface VesselGeometry {
  outlinePath: string;
  innerClipPath: string;
  leftWallPoints: Array<{ x: number; y: number }>;
  rightWallPoints: Array<{ x: number; y: number }>;
  mouthLeftX: number;
  mouthRightX: number;
  topY: number;
  bottomY: number;
  centerX: number;
  cmToPxX: number;
  cmToPxY: number;
}

function buildVesselGeometry(
  vessel: VesselDefinition,
  centerX: number,
  topY: number,
  bottomY: number,
  maxHalfWidthPx: number,
  samples = 120
): VesselGeometry {
  const heightPx = bottomY - topY;
  const cmToPxY = heightPx / vessel.heightCm;
  const cmToPxX = maxHalfWidthPx / MAX_RADIUS_CM;

  const leftWallPoints: Array<{ x: number; y: number }> = [];
  const rightWallPoints: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= samples; i++) {
    const h = (i / samples) * vessel.heightCm;
    const r = vessel.radiusAt(h);
    const yPx = bottomY - h * cmToPxY;
    const dx = r * cmToPxX;
    leftWallPoints.push({ x: centerX - dx, y: yPx });
    rightWallPoints.push({ x: centerX + dx, y: yPx });
  }

  // Construct closed interior polygon from top-left -> bottom-left -> bottom-right -> top-right
  const leftDown = [...leftWallPoints].reverse();
  const rightUp = rightWallPoints;

  const outlineCoords = [
    ...leftDown.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`),
    ...rightUp.map((p) => `L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`),
  ].join(' ');

  const innerClipPath = `${outlineCoords} Z`;

  return {
    outlinePath: outlineCoords,
    innerClipPath,
    leftWallPoints,
    rightWallPoints,
    mouthLeftX: leftWallPoints[samples].x,
    mouthRightX: rightWallPoints[samples].x,
    topY,
    bottomY,
    centerX,
    cmToPxX,
    cmToPxY,
  };
}

export interface VesselSvgProps {
  vessel: VesselDefinition;
  waterHeightCm: number;
  isFlowing: boolean;
  flowRateMlPerSec?: number;
  accent?: 'primary' | 'secondary';
  showFaucet?: boolean;
  showRuler?: boolean;
  projectorMode?: boolean;
  onToggleFaucet?: () => void;
  compact?: boolean;
}

export const VesselSvg: React.FC<VesselSvgProps> = ({
  vessel,
  waterHeightCm,
  isFlowing,
  flowRateMlPerSec = 80,
  accent = 'primary',
  showFaucet = true,
  showRuler = true,
  projectorMode = false,
  onToggleFaucet,
  compact = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const viewW = compact ? 220 : 280;
  const viewH = showFaucet ? (compact ? 310 : 346) : 265;
  const centerX = showRuler ? (compact ? 122 : 154) : viewW / 2;
  const topY = showFaucet ? (compact ? 94 : 108) : 24;
  const bottomY = viewH - 28;
  const maxHalfWidthPx = compact ? 68 : 88;

  const geom = useMemo(
    () => buildVesselGeometry(vessel, centerX, topY, bottomY, maxHalfWidthPx, 120),
    [vessel, centerX, topY, bottomY, maxHalfWidthPx]
  );

  const clampedH = Math.max(0, Math.min(vessel.heightCm, waterHeightCm));
  const waterY = geom.bottomY - clampedH * geom.cmToPxY;
  const currentRadiusPx = vessel.radiusAt(clampedH) * geom.cmToPxX;
  const isFull = clampedH >= vessel.heightCm - 0.05;
  const streamActive = isFlowing && !isFull;

  // Stream width scales subtly with flow rate
  const streamWidth = flowRateMlPerSec <= 50 ? 4.5 : flowRateMlPerSec >= 120 ? 9.5 : 7;

  const colors =
    accent === 'primary'
      ? {
          waterTop: '#38BDF8',
          waterBottom: '#0284C7',
          surface: '#7DD3FC',
          surfaceStroke: '#0369A1',
          stream: '#0EA5E9',
          streamHighlight: '#BAE6FD',
          pointerBg: '#0284C7',
        }
      : {
          waterTop: '#FBBF24',
          waterBottom: '#D97706',
          surface: '#FDE68A',
          surfaceStroke: '#B45309',
          stream: '#F59E0B',
          streamHighlight: '#FEF3C7',
          pointerBg: '#D97706',
        };

  const spoutExitY = topY - 26;
  const rulerX = geom.centerX - maxHalfWidthPx - 14;
  const tickValues = [0, 5, 10, 15, 20];

  // Glass highlight along left inner wall (offset slightly inward)
  const highlightPath = useMemo(() => {
    const pts = geom.leftWallPoints
      .filter((_, idx) => idx >= 8 && idx <= geom.leftWallPoints.length - 8 && idx % 3 === 0)
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x + 6).toFixed(1)} ${p.y.toFixed(1)}`);
    return pts.join(' ');
  }, [geom]);

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="w-full h-full max-h-[380px] select-none overflow-visible"
      role="img"
      aria-label={`Recipiente ${vessel.name}, altura del agua ${clampedH.toFixed(1)} centímetros`}
    >
      <defs>
        <clipPath id={`clip-${uid}`}>
          <path d={geom.innerClipPath} />
        </clipPath>
        <linearGradient id={`water-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colors.waterTop} stopOpacity="0.88" />
          <stop offset="100%" stopColor={colors.waterBottom} stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id={`glass-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#E2E8F0" stopOpacity="0.42" />
          <stop offset="22%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="82%" stopColor="#F8FAFC" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#CBD5E1" stopOpacity="0.38" />
        </linearGradient>
        <linearGradient id={`metal-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="45%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      {/* Lab bench shadow under vessel */}
      <ellipse
        cx={geom.centerX}
        cy={geom.bottomY + 8}
        rx={Math.max(28, vessel.radiusAt(0) * geom.cmToPxX + 8)}
        ry={6}
        fill="#CBD5E1"
        opacity="0.55"
      />

      {/* Interactive Laboratory Faucet */}
      {showFaucet && (
        <g
          className={onToggleFaucet ? 'cursor-pointer group' : ''}
          onClick={onToggleFaucet}
          role={onToggleFaucet ? 'button' : undefined}
          tabIndex={onToggleFaucet ? 0 : undefined}
          aria-label={isFlowing ? 'Cerrar grifo' : 'Abrir grifo'}
          onKeyDown={(e) => {
            if (onToggleFaucet && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onToggleFaucet();
            }
          }}
        >
          {/* Wall mount pipe coming from right */}
          <rect
            x={geom.centerX + 12}
            y={spoutExitY - 46}
            width={viewW - (geom.centerX + 12)}
            height={14}
            rx={3}
            fill={`url(#metal-${uid})`}
            stroke="#475569"
            strokeWidth="1.2"
          />
          {/* Curved elbow down to spout */}
          <path
            d={`M ${geom.centerX + 18} ${spoutExitY - 46} Q ${geom.centerX - 8} ${spoutExitY - 46} ${geom.centerX - 8} ${spoutExitY - 14} L ${geom.centerX - 8} ${spoutExitY - 2} L ${geom.centerX + 8} ${spoutExitY - 2} L ${geom.centerX + 8} ${spoutExitY - 18} Q ${geom.centerX + 8} ${spoutExitY - 32} ${geom.centerX + 18} ${spoutExitY - 32} Z`}
            fill={`url(#metal-${uid})`}
            stroke="#475569"
            strokeWidth="1.2"
          />
          {/* Nozzle lip */}
          <rect
            x={geom.centerX - 10}
            y={spoutExitY - 4}
            width={20}
            height={6}
            rx={2}
            fill="#64748B"
            stroke="#334155"
            strokeWidth="1"
          />
          {/* Valve stem */}
          <rect
            x={geom.centerX + 26}
            y={spoutExitY - 58}
            width={10}
            height={14}
            rx={2}
            fill="#94A3B8"
            stroke="#475569"
            strokeWidth="1.2"
          />
          {/* Valve handle — rotates cleanly when open/closed */}
          <g
            style={{
              transformOrigin: `${geom.centerX + 31}px ${spoutExitY - 58}px`,
              transform: isFlowing ? 'rotate(0deg)' : 'rotate(-30deg)',
              transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <rect
              x={geom.centerX + 11}
              y={spoutExitY - 64}
              width={40}
              height={9}
              rx={4.5}
              fill={isFlowing ? colors.waterBottom : '#334155'}
              stroke="#0F172A"
              strokeWidth="1.2"
            />
            <circle
              cx={geom.centerX + 31}
              cy={spoutExitY - 59.5}
              r={4.2}
              fill="#F8FAFC"
              stroke="#334155"
              strokeWidth="1.2"
            />
          </g>
          {/* Invisible enlarged touch hitbox around faucet (min 48px) */}
          {onToggleFaucet && (
            <rect
              x={geom.centerX - 24}
              y={spoutExitY - 76}
              width={96}
              height={76}
              fill="transparent"
            />
          )}
        </g>
      )}

      {/* Falling water stream from nozzle to water surface */}
      {showFaucet && streamActive && (
        <g>
          <rect
            x={geom.centerX - streamWidth / 2}
            y={spoutExitY + 2}
            width={streamWidth}
            height={Math.max(4, waterY - (spoutExitY + 2))}
            fill={colors.stream}
            opacity="0.86"
            rx={streamWidth / 2}
          />
          <line
            x1={geom.centerX - streamWidth * 0.18}
            y1={spoutExitY + 4}
            x2={geom.centerX - streamWidth * 0.18}
            y2={Math.max(spoutExitY + 8, waterY)}
            stroke={colors.streamHighlight}
            strokeWidth={Math.max(1.5, streamWidth * 0.28)}
            strokeDasharray="10 18"
            strokeLinecap="round"
            className="animate-water-fall"
          />
        </g>
      )}

      {/* Glass vessel interior background */}
      <path d={geom.innerClipPath} fill={`url(#glass-${uid})`} />

      {/* Transition milestone guide lines inside glass (subtle dashed) */}
      {vessel.transitionHeights?.map((th) => {
        const ty = geom.bottomY - th * geom.cmToPxY;
        const tr = vessel.radiusAt(th) * geom.cmToPxX;
        return (
          <line
            key={th}
            x1={geom.centerX - tr}
            x2={geom.centerX + tr}
            y1={ty}
            y2={ty}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.65"
          />
        );
      })}

      {/* Clipped liquid body */}
      <g clipPath={`url(#clip-${uid})`}>
        {clampedH > 0.02 && (
          <>
            <rect
              x={geom.centerX - maxHalfWidthPx - 10}
              y={waterY}
              width={(maxHalfWidthPx + 10) * 2}
              height={geom.bottomY - waterY + 6}
              fill={`url(#water-${uid})`}
            />
            {/* Top elliptical meniscus */}
            <ellipse
              cx={geom.centerX}
              cy={waterY}
              rx={Math.max(2, currentRadiusPx)}
              ry={Math.min(5.5, Math.max(2.2, currentRadiusPx * 0.12))}
              fill={colors.surface}
              stroke={colors.surfaceStroke}
              strokeWidth="1"
              opacity="0.92"
            />
            {/* Impact splash ripple when stream hits surface */}
            {streamActive && (
              <ellipse
                cx={geom.centerX}
                cy={waterY}
                rx={Math.min(currentRadiusPx * 0.65, 16)}
                ry={2.8}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1.5"
                className="animate-ripple"
              />
            )}
          </>
        )}
      </g>

      {/* Glass specular highlight */}
      <path
        d={highlightPath}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.6"
      />

      {/* Crisp glass outer wall */}
      <path
        d={geom.outlinePath}
        fill="none"
        stroke="#334155"
        strokeWidth={projectorMode ? 3.2 : 2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Mouth rim ellipse */}
      <ellipse
        cx={geom.centerX}
        cy={geom.topY}
        rx={(geom.mouthRightX - geom.mouthLeftX) / 2}
        ry={Math.min(5, Math.max(2.5, (geom.mouthRightX - geom.mouthLeftX) * 0.06))}
        fill="none"
        stroke="#475569"
        strokeWidth={projectorMode ? 2.2 : 1.6}
      />

      {/* Graduated height ruler on left */}
      {showRuler && (
        <g>
          <line
            x1={rulerX}
            y1={geom.topY}
            x2={rulerX}
            y2={geom.bottomY}
            stroke="#94A3B8"
            strokeWidth="1.2"
          />
          {tickValues.map((cm) => {
            const ty = geom.bottomY - cm * geom.cmToPxY;
            return (
              <g key={cm}>
                <line
                  x1={rulerX - 5}
                  y1={ty}
                  x2={rulerX + 3}
                  y2={ty}
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <text
                  x={rulerX - 9}
                  y={ty + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 font-mono tabular-nums"
                  fontSize={projectorMode ? 12 : 10.5}
                >
                  {cm}
                </text>
              </g>
            );
          })}
          <text
            x={rulerX - 8}
            y={geom.topY - 12}
            textAnchor="end"
            className="fill-slate-400 font-mono"
            fontSize={projectorMode ? 11 : 9.5}
          >
            cm
          </text>

          {/* Active water height indicator triangle on ruler */}
          <g transform={`translate(${rulerX + 2}, ${waterY})`}>
            <polygon points="0,0 7,-4 7,4" fill={colors.pointerBg} />
          </g>
        </g>
      )}
    </svg>
  );
};

export interface VesselThumbnailProps {
  vessel: VesselDefinition;
  selected?: boolean;
  fillFraction?: number;
  className?: string;
}

export const VesselThumbnail: React.FC<VesselThumbnailProps> = ({
  vessel,
  selected = false,
  fillFraction = 0.42,
  className = 'w-12 h-14',
}) => {
  const uid = useId().replace(/:/g, '');
  const geom = useMemo(() => buildVesselGeometry(vessel, 40, 8, 72, 27, 48), [vessel]);
  const waterY = geom.bottomY - fillFraction * (geom.bottomY - geom.topY);

  return (
    <svg viewBox="0 0 80 80" className={`${className} shrink-0`} aria-hidden="true">
      <defs>
        <clipPath id={`thumb-${uid}`}>
          <path d={geom.innerClipPath} />
        </clipPath>
      </defs>
      <path d={geom.innerClipPath} fill="#F8FAFC" />
      <g clipPath={`url(#thumb-${uid})`}>
        <rect
          x="0"
          y={waterY}
          width="80"
          height={80 - waterY}
          fill={selected ? '#38BDF8' : '#BAE6FD'}
          opacity={selected ? 0.85 : 0.72}
        />
      </g>
      <path
        d={geom.outlinePath}
        fill="none"
        stroke={selected ? '#0369A1' : '#475569'}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
