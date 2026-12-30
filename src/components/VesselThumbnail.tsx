import React, { useId, useMemo } from 'react';
import { MAX_RADIUS_CM, VESSEL_HEIGHT_CM, VesselProfile } from '../math/vesselPhysics';
import { DEFAULT_VESSEL_COLOR, shadeHex } from '../math/vesselColors';

interface VesselThumbnailProps {
  vessel: VesselProfile;
  active?: boolean;
  size?: number;
  fillFraction?: number;
}

/**
 * Clean crisp miniature SVG silhouette of a vessel built directly from its radiusAt(h),
 * centerOffsetAt(h), innerCoreRadiusAt(h), and shellColor properties.
 */
export const VesselThumbnail: React.FC<VesselThumbnailProps> = ({
  vessel,
  active = false,
  size = 44,
  fillFraction = 0.42,
}) => {
  const uid = useId().replace(/:/g, '');

  const { pathD, coreD, topCx, topRx } = useMemo(() => {
    const steps = 48;
    const baseCx = 32;
    const topY = 8;
    const bottomY = 56;
    const hSpan = bottomY - topY;
    const scale = 22 / MAX_RADIUS_CM;

    const offsetAt = (h: number) =>
      vessel.centerOffsetAt ? vessel.centerOffsetAt(h) * scale : 0;

    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    const cLeft: Array<[number, number]> = [];
    const cRight: Array<[number, number]> = [];

    for (let i = 0; i <= steps; i++) {
      const h = (i / steps) * VESSEL_HEIGHT_CM;
      const y = bottomY - (h / VESSEL_HEIGHT_CM) * hSpan;
      const cx = baseCx + offsetAt(h);
      const dx = Math.max(0.5, vessel.radiusAt(h)) * scale;
      left.push([cx - dx, y]);
      right.push([cx + dx, y]);

      if (vessel.innerCoreRadiusAt) {
        const cDx = Math.max(0, vessel.innerCoreRadiusAt(h)) * scale;
        cLeft.push([cx - cDx, y]);
        cRight.push([cx + cDx, y]);
      }
    }

    const parts = [`M ${left[0][0].toFixed(1)} ${left[0][1].toFixed(1)}`];
    for (let i = 1; i <= steps; i++) parts.push(`L ${left[i][0].toFixed(1)} ${left[i][1].toFixed(1)}`);
    for (let i = steps; i >= 0; i--) parts.push(`L ${right[i][0].toFixed(1)} ${right[i][1].toFixed(1)}`);
    parts.push('Z');

    let cD = '';
    if (cLeft.length > 0) {
      const cp = [`M ${cLeft[0][0].toFixed(1)} ${cLeft[0][1].toFixed(1)}`];
      for (let i = 1; i <= steps; i++) cp.push(`L ${cLeft[i][0].toFixed(1)} ${cLeft[i][1].toFixed(1)}`);
      for (let i = steps; i >= 0; i--) cp.push(`L ${cRight[i][0].toFixed(1)} ${cRight[i][1].toFixed(1)}`);
      cp.push('Z');
      cD = cp.join(' ');
    }

    return {
      pathD: parts.join(' '),
      coreD: cD,
      topCx: baseCx + offsetAt(VESSEL_HEIGHT_CM),
      topRx: Math.max(0.5, vessel.radiusAt(VESSEL_HEIGHT_CM)) * scale,
    };
  }, [vessel, fillFraction]);

  const baseColor = vessel.shellColor || DEFAULT_VESSEL_COLOR;
  const hiColor = shadeHex(baseColor, 0.42);
  const darkColor = shadeHex(baseColor, -0.25);
  const strokeColor = active ? '#0284c7' : shadeHex(baseColor, -0.42);
  const gradId = `thumb-shell-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={darkColor} />
          <stop offset="28%" stopColor={hiColor} />
          <stop offset="62%" stopColor={baseColor} />
          <stop offset="100%" stopColor={darkColor} />
        </linearGradient>
      </defs>
      <path d={pathD} fill={`url(#${gradId})`} fillOpacity={active ? 0.96 : 0.88} />
      {coreD && (
        <path
          d={coreD}
          fill="#e2e8f0"
          stroke="#475569"
          strokeWidth="1.2"
        />
      )}
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={active ? '2.2' : '1.7'}
        strokeLinejoin="round"
      />
      <ellipse
        cx={topCx}
        cy="8"
        rx={topRx}
        ry="2.2"
        fill={darkColor}
        fillOpacity="0.55"
        stroke={strokeColor}
        strokeWidth="1.5"
      />
    </svg>
  );
};
