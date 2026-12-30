export const VESSEL_HEIGHT_CM = 20;
export const MAX_RADIUS_CM = 5.6;
export const MIN_RADIUS_CM = 1.1;

export type VesselCategory = 'basico' | 'curvo' | 'compuesto' | 'personalizado';

export interface VesselDefinition {
  id: string;
  name: string;
  shortName: string;
  category: VesselCategory;
  categoryLabel: string;
  heightCm: number;
  /** Returns cross-sectional radius in cm for height y in [0, heightCm] */
  radiusAt: (yCm: number) => number;
  /** Concise mathematical classification of the resulting graph */
  graphSummary: string;
  /** Classroom explanation of why the graph has that shape */
  pedagogicalNote: string;
  /** Optional milestone heights (cm) where geometry transitions sharply */
  transitionHeights?: number[];
}

export interface FlowRateOption {
  id: 'slow' | 'normal' | 'fast';
  label: string;
  shortLabel: string;
  rateMlPerSec: number;
}

export const FLOW_RATES: FlowRateOption[] = [
  { id: 'slow', label: 'Lento', shortLabel: '40 mL/s', rateMlPerSec: 40 },
  { id: 'normal', label: 'Normal', shortLabel: '80 mL/s', rateMlPerSec: 80 },
  { id: 'fast', label: 'Rápido', shortLabel: '140 mL/s', rateMlPerSec: 140 },
];

export interface VesselPhysicsTable {
  heightCm: number;
  steps: number;
  heights: number[];
  radii: number[];
  cumulativeVolumes: number[]; // mL (cm^3)
  totalVolumeMl: number;
}

export interface CurvePoint {
  t: number; // seconds
  h: number; // cm
  v: number; // mL
  dhdt: number; // cm/s
  radius: number; // cm
}

export interface LocalBehavior {
  trend: 'constante' | 'acelerando' | 'desacelerando';
  speedLabel: 'rápida' | 'moderada' | 'lenta';
  headline: string;
  detail: string;
}

/**
 * Integrates V(h) = integral_0^h pi * r(y)^2 dy using high-resolution trapezoidal rule.
 */
export function buildPhysicsTable(vessel: VesselDefinition, steps = 400): VesselPhysicsTable {
  const heightCm = vessel.heightCm;
  const dy = heightCm / steps;
  const heights = new Array<number>(steps + 1);
  const radii = new Array<number>(steps + 1);
  const cumulativeVolumes = new Array<number>(steps + 1);

  heights[0] = 0;
  radii[0] = Math.max(0.5, vessel.radiusAt(0));
  cumulativeVolumes[0] = 0;

  let prevArea = Math.PI * radii[0] * radii[0];

  for (let i = 1; i <= steps; i++) {
    const y = i * dy;
    const r = Math.max(0.5, vessel.radiusAt(y));
    const area = Math.PI * r * r;
    heights[i] = y;
    radii[i] = r;
    cumulativeVolumes[i] = cumulativeVolumes[i - 1] + 0.5 * (prevArea + area) * dy;
    prevArea = area;
  }

  return {
    heightCm,
    steps,
    heights,
    radii,
    cumulativeVolumes,
    totalVolumeMl: cumulativeVolumes[steps],
  };
}

/**
 * Given volume V (mL), returns exact height h (cm) via binary search + linear interpolation.
 */
export function heightAtVolume(table: VesselPhysicsTable, volumeMl: number): number {
  if (volumeMl <= 0) return 0;
  if (volumeMl >= table.totalVolumeMl) return table.heightCm;

  let lo = 0;
  let hi = table.steps;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (table.cumulativeVolumes[mid] <= volumeMl) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const v0 = table.cumulativeVolumes[lo];
  const v1 = table.cumulativeVolumes[hi];
  const frac = v1 > v0 ? (volumeMl - v0) / (v1 - v0) : 0;
  return table.heights[lo] + frac * (table.heights[hi] - table.heights[lo]);
}

/**
 * Given height h (cm), returns exact cumulative volume V (mL).
 */
export function volumeAtHeight(table: VesselPhysicsTable, heightCm: number): number {
  if (heightCm <= 0) return 0;
  if (heightCm >= table.heightCm) return table.totalVolumeMl;

  const exactIdx = (heightCm / table.heightCm) * table.steps;
  const lo = Math.floor(exactIdx);
  const hi = Math.min(table.steps, lo + 1);
  const frac = exactIdx - lo;
  return table.cumulativeVolumes[lo] + frac * (table.cumulativeVolumes[hi] - table.cumulativeVolumes[lo]);
}

/**
 * Evaluates full filling state at time t (seconds) for a constant flow rate Q (mL/s).
 */
export function stateAtTime(
  vessel: VesselDefinition,
  table: VesselPhysicsTable,
  timeSec: number,
  flowRateMlPerSec: number
): CurvePoint {
  const fillTime = table.totalVolumeMl / flowRateMlPerSec;
  const clampedT = Math.max(0, Math.min(timeSec, fillTime));
  const v = clampedT * flowRateMlPerSec;
  const h = heightAtVolume(table, v);
  const radius = Math.max(0.5, vessel.radiusAt(h));
  const area = Math.PI * radius * radius;
  const dhdt = flowRateMlPerSec / area;

  return {
    t: clampedT,
    h,
    v,
    dhdt,
    radius,
  };
}

/**
 * Generates an evenly sampled curve in time for accurate SVG plotting.
 */
export function sampleFillingCurve(
  vessel: VesselDefinition,
  table: VesselPhysicsTable,
  flowRateMlPerSec: number,
  samples = 140
): CurvePoint[] {
  const fillTime = table.totalVolumeMl / flowRateMlPerSec;
  const points: CurvePoint[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * fillTime;
    points.push(stateAtTime(vessel, table, t, flowRateMlPerSec));
  }
  return points;
}

/**
 * Generates a neat student-friendly value table (e.g., 7-9 rows from t=0 to fillTime).
 */
export function buildDataTable(
  vessel: VesselDefinition,
  table: VesselPhysicsTable,
  flowRateMlPerSec: number,
  rows = 8
): CurvePoint[] {
  const fillTime = table.totalVolumeMl / flowRateMlPerSec;
  const result: CurvePoint[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = (i / rows) * fillTime;
    result.push(stateAtTime(vessel, table, t, flowRateMlPerSec));
  }
  return result;
}

/**
 * Computes pedagogical description of the local filling dynamics at height h.
 */
export function describeLocalBehavior(
  vessel: VesselDefinition,
  hCm: number,
  flowRateMlPerSec: number
): LocalBehavior {
  const delta = 0.35;
  const yLow = Math.max(0, hCm - delta);
  const yHigh = Math.min(vessel.heightCm, hCm + delta);
  const rLow = vessel.radiusAt(yLow);
  const rMid = vessel.radiusAt(hCm);
  const rHigh = vessel.radiusAt(yHigh);

  const dr = (rHigh - rLow) / Math.max(0.1, yHigh - yLow);
  const area = Math.PI * rMid * rMid;
  const dhdt = flowRateMlPerSec / area;

  let speedLabel: LocalBehavior['speedLabel'] = 'moderada';
  if (dhdt > 4.2) speedLabel = 'rápida';
  else if (dhdt < 1.6) speedLabel = 'lenta';

  if (Math.abs(dr) < 0.04) {
    return {
      trend: 'constante',
      speedLabel,
      headline: 'Sección constante: tramo recto',
      detail: `El ancho no cambia (r = ${rMid.toFixed(1)} cm), por lo que el nivel sube con rapidez ${speedLabel} y constante (${dhdt.toFixed(2)} cm/s).`,
    };
  }

  if (dr > 0) {
    return {
      trend: 'desacelerando',
      speedLabel,
      headline: 'Se ensancha: la subida frena (cóncava hacia abajo)',
      detail: `Conforme sube el agua, el recipiente se hace más ancho y necesita más volumen para subir 1 cm. La pendiente va disminuyendo.`,
    };
  }

  return {
    trend: 'acelerando',
    speedLabel,
    headline: 'Se estrecha: la subida acelera (cóncava hacia arriba)',
    detail: `El recipiente se vuelve más angosto; con el mismo caudal del grifo, cada segundo el nivel sube más rápido y la curva se empina.`,
  };
}

/**
 * Creates a custom VesselDefinition from 6 radial control points along y = 0, 4, 8, 12, 16, 20 cm.
 */
export function createCustomVessel(
  controlRadii: number[],
  smooth: boolean,
  name = 'Recipiente personalizado'
): VesselDefinition {
  const count = controlRadii.length;
  const stepY = VESSEL_HEIGHT_CM / (count - 1);

  const radiusAt = (yCm: number): number => {
    const clampedY = Math.max(0, Math.min(VESSEL_HEIGHT_CM, yCm));
    const pos = clampedY / stepY;
    const idx = Math.min(count - 2, Math.floor(pos));
    const t = pos - idx;

    if (!smooth) {
      // Stepped / piecewise linear sections (clean straight walls between control rings)
      return controlRadii[idx] + (controlRadii[idx + 1] - controlRadii[idx]) * t;
    }

    // Smooth Catmull-Rom spline clamped within valid physical bounds
    const p0 = controlRadii[Math.max(0, idx - 1)];
    const p1 = controlRadii[idx];
    const p2 = controlRadii[Math.min(count - 1, idx + 1)];
    const p3 = controlRadii[Math.min(count - 1, idx + 2)];

    const t2 = t * t;
    const t3 = t2 * t;
    const val =
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3);

    return Math.max(MIN_RADIUS_CM, Math.min(MAX_RADIUS_CM, val));
  };

  return {
    id: 'custom-vessel',
    name,
    shortName: 'Diseño propio',
    category: 'personalizado',
    categoryLabel: 'Personalizado',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt,
    graphSummary: smooth
      ? 'Curva adaptada a tu perfil suave'
      : 'Gráfica por tramos según tus paredes rectas',
    pedagogicalNote:
      'Observa cómo cada zona angosta empina la pendiente y cada zona ancha la suaviza.',
  };
}
