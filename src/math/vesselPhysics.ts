/**
 * Exact numerical physics & geometry engine for container filling at constant flow rate Q.
 *
 * Every vessel is defined by its radius profile r(h) in cm for h in [0, VESSEL_HEIGHT_CM].
 * Cross-sectional area: A(h) = pi * r(h)^2 (cm^2)
 * Accumulated volume:   V(h) = integral_0^h A(y) dy (cm^3 = mL)
 * Constant flow rate:   Q (mL/s) -> V(t) = Q * t -> exact h(t) by inverting V(h)
 * Instantaneous rate:   dh/dt = Q / A(h) (cm/s)
 */

export const VESSEL_HEIGHT_CM = 20;
export const MAX_RADIUS_CM = 6.5;
const SAMPLES = 600;

export type VesselCategory = 'Lineal' | 'Curva simple' | 'Por tramos';

export interface VesselProfile {
  id: string;
  name: string;
  shortName: string;
  category: VesselCategory;
  /** Returns outer radius in cm at height h in [0, VESSEL_HEIGHT_CM] */
  radiusAt: (h: number) => number;
  /** Optional horizontal centerline shift in cm at height h (for oblique / serpentine tubes) */
  centerOffsetAt?: (h: number) => number;
  /** Optional solid central core radius in cm at height h (for ring / annular molds) */
  innerCoreRadiusAt?: (h: number) => number;
  /** Real-world exterior material color (hex) shown opaque when empty and translucent when filling */
  shellColor?: string;
  /** Concise description of the resulting h(t) graph */
  graphSummary: string;
  /** Core mathematical explanation for middle-school students */
  explanation: string;
  /** Dynamic contextual note based on current water height h */
  liveNote: (h: number) => string;
  /** Optional notable height marks (cm) where slope changes noticeably */
  milestones?: { height: number; label: string }[];
}

export interface ComputedVesselTable {
  heights: number[];
  radii: number[];
  volumes: number[];
  totalVolume: number; // mL (cm^3)
}

export interface GraphPoint {
  t: number; // seconds
  h: number; // cm
  v: number; // mL
  dhdt: number; // cm/s
}

const tableCache = new Map<string, ComputedVesselTable>();

/**
 * Computes effective horizontal cross-sectional area A(h) = pi * (r_outer^2 - r_core^2).
 */
export function crossSectionAreaAt(vessel: VesselProfile, h: number): number {
  const rOuter = Math.max(0.5, vessel.radiusAt(h));
  const rCoreRaw = vessel.innerCoreRadiusAt ? vessel.innerCoreRadiusAt(h) : 0;
  const rCore = Math.max(0, Math.min(rOuter - 0.4, rCoreRaw));
  return Math.PI * (rOuter * rOuter - rCore * rCore);
}

/**
 * Integrates V(h) = integral_0^h A(y) dy using Simpson's rule over fine sub-intervals.
 */
export function computeVesselTable(vessel: VesselProfile, useCache = true): ComputedVesselTable {
  if (useCache && tableCache.has(vessel.id)) {
    return tableCache.get(vessel.id)!;
  }

  const heights: number[] = new Array(SAMPLES + 1);
  const radii: number[] = new Array(SAMPLES + 1);
  const volumes: number[] = new Array(SAMPLES + 1);

  const dh = VESSEL_HEIGHT_CM / SAMPLES;
  let cumulativeVolume = 0;

  for (let i = 0; i <= SAMPLES; i++) {
    const h = i * dh;
    const r = Math.max(0.5, vessel.radiusAt(h));
    heights[i] = h;
    radii[i] = r;

    if (i === 0) {
      volumes[0] = 0;
    } else {
      const hPrev = heights[i - 1];
      const hMid = (hPrev + h) * 0.5;
      const areaPrev = crossSectionAreaAt(vessel, hPrev);
      const areaMid = crossSectionAreaAt(vessel, hMid);
      const areaCurr = crossSectionAreaAt(vessel, h);
      cumulativeVolume += (dh / 6) * (areaPrev + 4 * areaMid + areaCurr);
      volumes[i] = cumulativeVolume;
    }
  }

  const table: ComputedVesselTable = {
    heights,
    radii,
    volumes,
    totalVolume: cumulativeVolume,
  };

  if (useCache) {
    tableCache.set(vessel.id, table);
  }
  return table;
}

/**
 * Returns total time (seconds) needed to fill the vessel at constant flow rate Q (mL/s).
 */
export function getTotalFillTime(table: ComputedVesselTable, flowRate: number): number {
  return table.totalVolume / flowRate;
}

/**
 * Inverts V(h) = targetVolume via binary search to return exact height h in [0, VESSEL_HEIGHT_CM].
 */
export function getHeightAtVolume(table: ComputedVesselTable, targetVolume: number): number {
  if (targetVolume <= 0) return 0;
  if (targetVolume >= table.totalVolume) return VESSEL_HEIGHT_CM;

  let lo = 0;
  let hi = table.volumes.length - 1;

  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (table.volumes[mid] <= targetVolume) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const v0 = table.volumes[lo];
  const v1 = table.volumes[hi];
  const span = v1 - v0;
  const frac = span > 1e-9 ? (targetVolume - v0) / span : 0;

  return table.heights[lo] + frac * (table.heights[hi] - table.heights[lo]);
}

/**
 * Returns exact state (h, v, dh/dt) at elapsed time t (seconds) for flow rate Q (mL/s).
 */
export function getStateAtTime(
  vessel: VesselProfile,
  table: ComputedVesselTable,
  t: number,
  flowRate: number
): GraphPoint {
  const totalTime = getTotalFillTime(table, flowRate);
  const clampedT = Math.max(0, Math.min(t, totalTime));
  const v = clampedT * flowRate;
  const h = getHeightAtVolume(table, v);
  const area = crossSectionAreaAt(vessel, h);
  const dhdt = flowRate / area;

  return {
    t: clampedT,
    h,
    v,
    dhdt,
  };
}

/**
 * Generates evenly-spaced (in time) points along the exact h(t) curve up to maxTime.
 */
export function generateCurvePoints(
  vessel: VesselProfile,
  table: ComputedVesselTable,
  flowRate: number,
  upToTime?: number,
  numPoints = 180
): GraphPoint[] {
  const totalTime = getTotalFillTime(table, flowRate);
  const endT = upToTime !== undefined ? Math.max(0, Math.min(upToTime, totalTime)) : totalTime;

  if (endT <= 0) {
    return [getStateAtTime(vessel, table, 0, flowRate)];
  }

  const pts: GraphPoint[] = [];
  for (let i = 0; i <= numPoints; i++) {
    const t = (i / numPoints) * endT;
    pts.push(getStateAtTime(vessel, table, t, flowRate));
  }
  return pts;
}

/**
 * Evaluates qualitative slope trend around height h:
 * 'constant' | 'increasing' (accelerating) | 'decreasing' (decelerating)
 */
export function getRateTrend(vessel: VesselProfile, h: number): 'Constante' | 'Aumentando' | 'Disminuyendo' {
  const eps = 0.25;
  const hLow = Math.max(0, h - eps);
  const hHigh = Math.min(VESSEL_HEIGHT_CM, h + eps);
  const aLow = crossSectionAreaAt(vessel, hLow);
  const aHigh = crossSectionAreaAt(vessel, hHigh);
  const relDiff = (aHigh - aLow) / Math.max(1, aLow);

  if (Math.abs(relDiff) < 0.015) return 'Constante';
  // If effective area grows with height -> dh/dt decreases
  return relDiff > 0 ? 'Disminuyendo' : 'Aumentando';
}

/**
 * Resamples an array of radii (optionally at non-uniform normalized heights [0..1])
 * to targetCount evenly-spaced points using linear interpolation.
 */
export function resampleRadii(
  radii: number[],
  targetCount: number,
  heights?: number[]
): number[] {
  if (radii.length === 0) return Array(targetCount).fill(3.8);
  if (radii.length === 1) return Array(targetCount).fill(radii[0]);

  const xs =
    heights && heights.length === radii.length
      ? heights
      : radii.map((_, i) => i / (radii.length - 1));

  const out: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const targetH = i / (targetCount - 1);
    let seg = 0;
    while (seg < xs.length - 2 && xs[seg + 1] < targetH) {
      seg++;
    }
    const h0 = xs[seg];
    const h1 = xs[seg + 1];
    const span = h1 - h0;
    const frac = span > 1e-6 ? Math.max(0, Math.min(1, (targetH - h0) / span)) : 0;
    const val = radii[seg] + frac * (radii[seg + 1] - radii[seg]);
    out.push(Number(val.toFixed(2)));
  }
  return out;
}

/**
 * Creates a custom vessel from N radius control points (at optional non-uniform
 * normalized heights controlHeights in [0..1], from h = 0 to h = 20 cm).
 * Supports linear (piecewise frustums) and Fritsch-Carlson monotone cubic Hermite smoothing
 * (zero overshoot even when two points are placed closely together for sharp shoulders).
 */
export function buildCustomVessel(
  controlRadii: number[],
  smooth: boolean,
  controlHeights?: number[],
  shellColor = '#0d9488'
): VesselProfile {
  const safeRadii = controlRadii.length >= 2 ? controlRadii : [3.8, 3.8];
  const n = safeRadii.length;

  // Build normalized height knots in [0, 1]
  const rawKnots =
    controlHeights && controlHeights.length === n
      ? controlHeights
      : safeRadii.map((_, i) => i / (n - 1));

  // Ensure strictly non-decreasing knots pinned at 0 and 1
  const knots = rawKnots.map((k, idx) => {
    if (idx === 0) return 0;
    if (idx === n - 1) return 1;
    return Math.max(0.005, Math.min(0.995, k));
  });

  // Precompute Fritsch-Carlson monotone cubic tangents (m_i) for smooth non-uniform interpolation
  const tangents = new Array<number>(n).fill(0);
  if (smooth && n >= 2) {
    const deltas = new Array<number>(n - 1).fill(0);
    const widths = new Array<number>(n - 1).fill(0);
    for (let i = 0; i < n - 1; i++) {
      const dx = Math.max(1e-4, knots[i + 1] - knots[i]);
      widths[i] = dx;
      deltas[i] = (safeRadii[i + 1] - safeRadii[i]) / dx;
    }

    tangents[0] = deltas[0];
    tangents[n - 1] = deltas[n - 2];

    for (let i = 1; i < n - 1; i++) {
      const dPrev = deltas[i - 1];
      const dNext = deltas[i];
      if (dPrev * dNext <= 0) {
        tangents[i] = 0;
      } else {
        const w1 = 2 * widths[i] + widths[i - 1];
        const w2 = widths[i] + 2 * widths[i - 1];
        tangents[i] = (w1 + w2) / (w1 / dPrev + w2 / dNext);
      }
    }

    // Clamp endpoint tangents to prevent overshoot near base/rim
    if (n >= 3) {
      if (tangents[0] * deltas[0] < 0) tangents[0] = 0;
      else if (Math.abs(tangents[0]) > 2.5 * Math.abs(deltas[0])) {
        tangents[0] = 2.5 * deltas[0];
      }
      if (tangents[n - 1] * deltas[n - 2] < 0) tangents[n - 1] = 0;
      else if (Math.abs(tangents[n - 1]) > 2.5 * Math.abs(deltas[n - 2])) {
        tangents[n - 1] = 2.5 * deltas[n - 2];
      }
    }
  }

  const radiusAt = (h: number): number => {
    const u = Math.max(0, Math.min(1, h / VESSEL_HEIGHT_CM));
    let idx = 0;
    while (idx < n - 2 && knots[idx + 1] < u) {
      idx++;
    }

    const x0 = knots[idx];
    const x1 = knots[idx + 1];
    const dx = x1 - x0;
    const t = dx > 1e-6 ? Math.max(0, Math.min(1, (u - x0) / dx)) : 0;

    if (!smooth) {
      return Math.max(1.0, Math.min(6.2, safeRadii[idx] + t * (safeRadii[idx + 1] - safeRadii[idx])));
    }

    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    const val =
      h00 * safeRadii[idx] +
      h10 * dx * tangents[idx] +
      h01 * safeRadii[idx + 1] +
      h11 * dx * tangents[idx + 1];

    return Math.max(1.0, Math.min(6.2, val));
  };

  const idSig = safeRadii
    .map((r, i) => `${knots[i].toFixed(2)}:${r.toFixed(1)}`)
    .join('-');

  return {
    id: `custom-${idSig}-${smooth ? 's' : 'l'}`,
    name: 'Recipiente personalizado',
    shortName: 'Personalizado',
    category: 'Por tramos',
    shellColor,
    radiusAt,
    graphSummary: smooth
      ? 'Curva continua con cambios suaves de inclinación según el ancho en cada altura.'
      : 'Gráfica por tramos que refleja cada ensanchamiento o estrechamiento de las paredes.',
    explanation:
      'En cualquier altura, cuanto más estrecho sea el recipiente, mayor será la pendiente de la gráfica; cuanto más ancho sea, más suave será la inclinación.',
    liveNote: (h: number) => {
      const r = radiusAt(h);
      const nextR = radiusAt(Math.min(VESSEL_HEIGHT_CM, h + 0.5));
      if (Math.abs(nextR - r) < 0.05) {
        return `En h = ${h.toFixed(1)} cm el ancho se mantiene casi constante (r ≈ ${r.toFixed(1)} cm): la gráfica avanza casi en línea recta.`;
      }
      if (nextR > r) {
        return `El recipiente se está ensanchando (r = ${r.toFixed(1)} cm): la altura sube cada vez más despacio y la curva se inclina menos.`;
      }
      return `El recipiente se está estrechando (r = ${r.toFixed(1)} cm): el mismo volumen de agua hace subir el nivel más rápido.`;
    },
  };
}
