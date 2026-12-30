/**
 * Classical Zero-AI Silhouette & Contour Extractor (Pure HTML5 Canvas).
 *
 * Designed to work on BOTH plain backgrounds and real-world cluttered webcam/room photos:
 *  1. Evaluates outer-margin color uniformity to distinguish clean vs. cluttered backgrounds.
 *  2. Computes smoothed RGB horizontal boundary steps across symmetric candidate radii
 *     around the vertical axis (geometric mean of left & right steps strongly suppresses
 *     one-sided room clutter, hands, mug handles, and directional shadows).
 *  3. Combines symmetric RGB boundary steps with inside-out color-exit contrast and
 *     (when background is uniform) outer-background segmentation.
 *  4. Solves for the globally optimal N-level vessel silhouette via Huber-penalized
 *     Dynamic Programming (Viterbi), preserving sharp necks/shoulders while rejecting noise.
 */

export interface PhotoFrameBounds {
  /** Normalized vertical coordinate [0..1] for the vessel top rim (20 cm) */
  topPct: number;
  /** Normalized vertical coordinate [0..1] for the vessel bottom base (0 cm) */
  bottomPct: number;
  /** Normalized horizontal coordinate [0..1] for the vessel symmetry axis */
  centerXPct: number;
}

export interface ContourPoint {
  /** Normalized height [0..1] from base (0) to rim (1) */
  hFrac: number;
  /** Normalized half-width [0.04..0.46] relative to image width */
  hwPct: number;
}

export interface ContourExtractionResult {
  /** Normalized half-widths [0.04..0.46] relative to image width, ordered bottom (h=0) -> top (h=20) */
  halfWidthsPct: number[];
  /** Physical radii in cm [1.1..6.0] scaled from the vessel's real aspect ratio */
  radiiCm: number[];
  /** Simplified corner points (Ramer-Douglas-Peucker) ready for freeform editing */
  simplifiedPoints: ContourPoint[];
  /** Updated frame bounds (if auto-framing was requested) */
  bounds: PhotoFrameBounds;
  /** Deterministic signal-to-noise confidence of the detected contour */
  confidence: 'high' | 'medium' | 'low';
  /** Dominant exterior hex color sampled from the object's interior pixels (zero-AI) */
  dominantColor: string;
}

/**
 * Ramer-Douglas-Peucker simplification on a vertical contour profile (hFrac, hwPct).
 * Reduces dense samples into crisp corner vertices (typically 4 to 7 points) so the
 * user has clean handles right at shoulders, waists, and rims instead of redundant points.
 */
export function simplifyContourPoints(
  halfWidthsPct: number[],
  tolerance = 0.012,
  maxPoints = 9
): ContourPoint[] {
  const n = halfWidthsPct.length;
  if (n <= 2) {
    return [
      { hFrac: 0, hwPct: halfWidthsPct[0] ?? 0.2 },
      { hFrac: 1, hwPct: halfWidthsPct[n - 1] ?? 0.2 },
    ];
  }

  const raw: ContourPoint[] = halfWidthsPct.map((hwPct, idx) => ({
    hFrac: idx / (n - 1),
    hwPct,
  }));

  const perpDist = (p: ContourPoint, a: ContourPoint, b: ContourPoint): number => {
    const dh = b.hFrac - a.hFrac;
    const dw = b.hwPct - a.hwPct;
    const len = Math.hypot(dh, dw);
    if (len < 1e-6) return Math.hypot(p.hFrac - a.hFrac, p.hwPct - a.hwPct);
    // Weight width deviations slightly higher so subtle radius changes are preserved
    return Math.abs(dw * (p.hFrac - a.hFrac) - dh * (p.hwPct - a.hwPct)) / len;
  };

  const rdp = (pts: ContourPoint[], eps: number): ContourPoint[] => {
    if (pts.length <= 2) return pts;
    const first = pts[0];
    const last = pts[pts.length - 1];
    let maxD = -1;
    let maxIdx = 0;

    for (let i = 1; i < pts.length - 1; i++) {
      const d = perpDist(pts[i], first, last);
      if (d > maxD) {
        maxD = d;
        maxIdx = i;
      }
    }

    if (maxD > eps) {
      const left = rdp(pts.slice(0, maxIdx + 1), eps);
      const right = rdp(pts.slice(maxIdx), eps);
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  let eps = tolerance;
  let result = rdp(raw, eps);
  while (result.length > maxPoints && eps < 0.08) {
    eps *= 1.25;
    result = rdp(raw, eps);
  }

  // Ensure at least 4 useful handles on a fresh detection (or 3 if nearly straight)
  if (result.length === 2) {
    const midIdx = Math.floor(n / 2);
    result = [raw[0], raw[midIdx], raw[n - 1]];
  }

  return result;
}

interface WorkingImage {
  w: number;
  h: number;
  naturalW: number;
  naturalH: number;
  data: Uint8ClampedArray;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function rgbDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  // Perceptually weighted Euclidean RGB distance
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) * 1.732;
}

function createWorkingImage(img: HTMLImageElement): WorkingImage | null {
  const naturalW = img.naturalWidth || img.width || 400;
  const naturalH = img.naturalHeight || img.height || 500;

  // Downsample to ~280px wide for fast (<12ms) noise-resistant analysis
  const targetW = Math.min(280, naturalW);
  const scale = targetW / naturalW;
  const w = Math.max(80, Math.round(naturalW * scale));
  const h = Math.max(80, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return { w, h, naturalW, naturalH, data };
}

/**
 * Average RGB color in a rectangular patch [x0..x1] x [y0..y1] (inclusive, clamped).
 */
function patchAvgRGB(
  img: WorkingImage,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): [number, number, number] {
  const { w, h, data } = img;
  const sx = clamp(Math.round(x0), 0, w - 1);
  const ex = clamp(Math.round(x1), 0, w - 1);
  const sy = clamp(Math.round(y0), 0, h - 1);
  const ey = clamp(Math.round(y1), 0, h - 1);

  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;

  for (let y = sy; y <= ey; y++) {
    const rowOff = y * w;
    for (let x = sx; x <= ex; x++) {
      const i = (rowOff + x) * 4;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      count++;
    }
  }

  if (count === 0) return [128, 128, 128];
  return [sr / count, sg / count, sb / count];
}

/**
 * Measures background uniformity [0..1] in outer left/right margins between topY and bottomY.
 * 1.0 = very clean uniform background (plain wall/paper); 0.0 = cluttered room/desk.
 */
function analyzeOuterMargins(
  img: WorkingImage,
  topY: number,
  bottomY: number
): {
  uniformity: number;
  leftBg: [number, number, number];
  rightBg: [number, number, number];
} {
  const { w, data } = img;
  const marginW = Math.max(6, Math.round(w * 0.07));
  const stepY = Math.max(2, Math.round((bottomY - topY) / 28));

  const lr: number[] = [];
  const lg: number[] = [];
  const lb: number[] = [];
  const rr: number[] = [];
  const rg: number[] = [];
  const rb: number[] = [];

  for (let y = topY; y <= bottomY; y += stepY) {
    const rowOff = y * w;
    for (let x = 2; x < marginW; x += 2) {
      const i = (rowOff + x) * 4;
      lr.push(data[i]);
      lg.push(data[i + 1]);
      lb.push(data[i + 2]);
    }
    for (let x = w - marginW; x < w - 2; x += 2) {
      const i = (rowOff + x) * 4;
      rr.push(data[i]);
      rg.push(data[i + 1]);
      rb.push(data[i + 2]);
    }
  }

  const leftBg: [number, number, number] = [median(lr), median(lg), median(lb)];
  const rightBg: [number, number, number] = [median(rr), median(rg), median(rb)];

  // Mean absolute color deviation from margin median
  let devSum = 0;
  let devCount = 0;
  for (let k = 0; k < lr.length; k++) {
    devSum += rgbDist(lr[k], lg[k], lb[k], leftBg[0], leftBg[1], leftBg[2]);
    devCount++;
  }
  for (let k = 0; k < rr.length; k++) {
    devSum += rgbDist(rr[k], rg[k], rb[k], rightBg[0], rightBg[1], rightBg[2]);
    devCount++;
  }
  const meanDev = devCount > 0 ? devSum / devCount : 40;

  // Low deviation (<12) => clean uniform background (1.0); high (>38) => cluttered (0.0)
  const uniformity = clamp((38 - meanDev) / 26, 0, 1);
  return { uniformity, leftBg, rightBg };
}

/**
 * Estimates the best horizontal symmetry axis near the center [0.28..0.72] by finding
 * the column that maximizes symmetric vertical wall gradient strength.
 */
function findBestSymmetryAxis(
  img: WorkingImage,
  topY: number,
  bottomY: number
): number {
  const { w } = img;
  const sampleYs: number[] = [];
  for (let k = 1; k <= 7; k++) {
    sampleYs.push(Math.round(topY + (k / 8) * (bottomY - topY)));
  }

  const patchW = 3;
  const bandH = Math.max(2, Math.round((bottomY - topY) / 40));

  // Precompute smoothed horizontal RGB step magnitude at each (sampleY, x)
  const stepTable: Float32Array[] = sampleYs.map((y) => {
    const row = new Float32Array(w);
    for (let x = patchW + 1; x < w - patchW - 1; x++) {
      const leftC = patchAvgRGB(img, x - patchW, x - 1, y - bandH, y + bandH);
      const rightC = patchAvgRGB(img, x + 1, x + patchW, y - bandH, y + bandH);
      row[x] = rgbDist(leftC[0], leftC[1], leftC[2], rightC[0], rightC[1], rightC[2]);
    }
    return row;
  });

  const minCx = Math.round(w * 0.28);
  const maxCx = Math.round(w * 0.72);
  const minD = Math.max(10, Math.round(w * 0.06));
  const maxDGlobal = Math.round(w * 0.36);

  let bestCx = Math.round(w * 0.5);
  let bestScore = -1;

  for (let cx = minCx; cx <= maxCx; cx += 3) {
    const maxD = Math.min(maxDGlobal, cx - patchW - 2, w - cx - patchW - 2);
    if (maxD <= minD) continue;

    let cxTotal = 0;
    for (let r = 0; r < stepTable.length; r++) {
      const row = stepTable[r];
      let rowBest = 0;
      for (let d = minD; d <= maxD; d += 2) {
        const sL = row[cx - d];
        const sR = row[cx + d];
        const sym = Math.sqrt(sL * sR);
        if (sym > rowBest) rowBest = sym;
      }
      cxTotal += rowBest;
    }

    // Gentle center prior so symmetric background walls don't pull the axis off-center
    const offsetNorm = (cx / w - 0.5) / 0.22;
    const centerPrior = 1 - 0.14 * offsetNorm * offsetNorm;
    const weighted = cxTotal * centerPrior;

    if (weighted > bestScore) {
      bestScore = weighted;
      bestCx = cx;
    }
  }

  return clamp(bestCx / w, 0.25, 0.75);
}

/**
 * When the background is reasonably uniform, tightly estimates topPct & bottomPct
 * of the foreground object around centerX.
 */
function refineVerticalBoundsCleanBg(
  img: WorkingImage,
  centerXPct: number,
  leftBg: [number, number, number],
  rightBg: [number, number, number],
  threshold: number
): { topPct: number; bottomPct: number } | null {
  const { w, h } = img;
  const cx = Math.round(centerXPct * w);
  const bgAvg: [number, number, number] = [
    (leftBg[0] + rightBg[0]) * 0.5,
    (leftBg[1] + rightBg[1]) * 0.5,
    (leftBg[2] + rightBg[2]) * 0.5,
  ];
  const probeHalfW = Math.max(4, Math.round(w * 0.03));

  let firstFgY = -1;
  let lastFgY = -1;
  let consecutive = 0;

  for (let y = Math.round(h * 0.04); y < Math.round(h * 0.96); y++) {
    const c = patchAvgRGB(img, cx - probeHalfW, cx + probeHalfW, y, y);
    const dist = rgbDist(c[0], c[1], c[2], bgAvg[0], bgAvg[1], bgAvg[2]);
    if (dist > threshold) {
      consecutive++;
      if (firstFgY === -1 && consecutive >= 3) {
        firstFgY = y - 2;
      }
      if (consecutive >= 3) {
        lastFgY = y;
      }
    } else {
      consecutive = 0;
    }
  }

  if (firstFgY !== -1 && lastFgY - firstFgY >= h * 0.22) {
    return {
      topPct: clamp(firstFgY / h, 0.05, 0.65),
      bottomPct: clamp(lastFgY / h, 0.35, 0.95),
    };
  }
  return null;
}

/**
 * Converts normalized half-widths on the photo into physical radii in cm
 * respecting the vessel's actual width-to-height aspect ratio (with H = 20 cm).
 */
export function halfWidthsToRadiiCm(
  halfWidthsPct: number[],
  imageWidth: number,
  imageHeight: number,
  bounds: PhotoFrameBounds
): number[] {
  const vesselHeightPx = Math.max(20, (bounds.bottomPct - bounds.topPct) * imageHeight);
  // Real physical scale: vesselHeightPx corresponds to 20 cm
  const cmPerPx = 20 / vesselHeightPx;

  const rawRadii = halfWidthsPct.map((hwPct) => hwPct * imageWidth * cmPerPx);
  const maxRaw = Math.max(...rawRadii, 0.1);

  // Keep proportions 100% faithful within the physical canvas range [1.1..6.0 cm]
  const scaleFactor = maxRaw > 5.8 ? 5.8 / maxRaw : maxRaw < 2.2 ? 3.2 / maxRaw : 1;

  return rawRadii.map((r) => Number(Math.max(1.1, Math.min(6.0, r * scaleFactor)).toFixed(2)));
}

/**
 * Extracts a symmetric N-level contour from an HTMLImageElement without any AI.
 *
 * @param img         Loaded image element
 * @param bounds      Current top/bottom/axis frame bounds
 * @param numLevels   Number of vertical height samples (default 9)
 * @param sensitivity 15 (strict / smooth) to 72 (forgiving / catches faint glass edges). Default 42.
 * @param autoFrame   If true (e.g., on fresh photo load), auto-aligns symmetry axis and clean-bg vertical bounds
 */
/**
 * Zero-AI dominant object color sampler: reads interior pixels around the symmetry axis
 * between 18% and 82% height, prioritizing chromatic pixels over bright specular glare
 * or dark shadows so a yellow/red/green bottle keeps its real vivid color.
 */
function extractDominantColor(
  img: WorkingImage,
  bounds: PhotoFrameBounds
): string {
  const { w, h, data } = img;
  const cx = clamp(Math.round(bounds.centerXPct * w), 8, w - 8);
  const topY = clamp(Math.round(bounds.topPct * h), 2, h - 10);
  const bottomY = clamp(Math.round(bounds.bottomPct * h), topY + 10, h - 2);

  const yStart = Math.round(topY + (bottomY - topY) * 0.18);
  const yEnd = Math.round(topY + (bottomY - topY) * 0.82);
  const halfBand = Math.max(4, Math.round(w * 0.06));
  const xStart = clamp(cx - halfBand, 1, w - 2);
  const xEnd = clamp(cx + halfBand, 1, w - 2);

  const chromR: number[] = [];
  const chromG: number[] = [];
  const chromB: number[] = [];
  const allR: number[] = [];
  const allG: number[] = [];
  const allB: number[] = [];

  for (let y = yStart; y <= yEnd; y += 2) {
    const rowOff = y * w;
    for (let x = xStart; x <= xEnd; x += 2) {
      const i = (rowOff + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      allR.push(r);
      allG.push(g);
      allB.push(b);

      if (sat >= 26 && luma > 28 && luma < 238) {
        chromR.push(r);
        chromG.push(g);
        chromB.push(b);
      }
    }
  }

  const useChrom = chromR.length >= Math.max(12, allR.length * 0.18);
  const mr = Math.round(median(useChrom ? chromR : allR));
  const mg = Math.round(median(useChrom ? chromG : allG));
  const mb = Math.round(median(useChrom ? chromB : allB));

  if (!allR.length) return '#0d9488';

  // Keep extremely dark or pure-white neutral objects legible on the white lab canvas
  const luma = 0.299 * mr + 0.587 * mg + 0.114 * mb;
  let fr = mr;
  let fg = mg;
  let fb = mb;
  if (luma > 232 && Math.max(mr, mg, mb) - Math.min(mr, mg, mb) < 18) {
    fr = 148;
    fg = 163;
    fb = 184;
  } else if (luma < 32 && Math.max(mr, mg, mb) - Math.min(mr, mg, mb) < 18) {
    fr = 71;
    fg = 85;
    fb = 105;
  }

  const toHex = (n: number) => clamp(n, 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(fr)}${toHex(fg)}${toHex(fb)}`;
}

export function extractPhotoContour(
  img: HTMLImageElement,
  bounds: PhotoFrameBounds,
  numLevels = 17,
  sensitivity = 42,
  autoFrame = false
): ContourExtractionResult {
  const work = createWorkingImage(img);
  if (!work) {
    const fallback = Array(numLevels).fill(0.2);
    return {
      halfWidthsPct: fallback,
      radiiCm: halfWidthsToRadiiCm(fallback, img.naturalWidth || 400, img.naturalHeight || 500, bounds),
      simplifiedPoints: simplifyContourPoints(fallback),
      bounds,
      confidence: 'low',
      dominantColor: '#0d9488',
    };
  }

  const { w, h, naturalW, naturalH } = work;
  let activeBounds: PhotoFrameBounds = { ...bounds };

  const initialTopY = clamp(Math.round(activeBounds.topPct * h), 4, h - 20);
  const initialBottomY = clamp(Math.round(activeBounds.bottomPct * h), initialTopY + 16, h - 4);

  const marginStats = analyzeOuterMargins(work, initialTopY, initialBottomY);

  if (autoFrame) {
    // 1. Auto-align symmetry axis to the strongest symmetric object near the center
    const detectedCxPct = findBestSymmetryAxis(work, initialTopY, initialBottomY);
    activeBounds.centerXPct = detectedCxPct;

    // 2. If background is uniform, tightly snap top and bottom to the object
    if (marginStats.uniformity > 0.55) {
      const bgThreshold = Math.max(16, 62 - sensitivity * 0.65);
      const refined = refineVerticalBoundsCleanBg(
        work,
        detectedCxPct,
        marginStats.leftBg,
        marginStats.rightBg,
        bgThreshold
      );
      if (refined) {
        activeBounds.topPct = refined.topPct;
        activeBounds.bottomPct = refined.bottomPct;
      }
    }
  }

  const topY = clamp(Math.round(activeBounds.topPct * h), 4, h - 20);
  const bottomY = clamp(Math.round(activeBounds.bottomPct * h), topY + 16, h - 4);
  const centerX = clamp(Math.round(activeBounds.centerXPct * w), 16, w - 16);

  // Re-evaluate margins inside final vertical bounds
  const { uniformity, leftBg, rightBg } = analyzeOuterMargins(work, topY, bottomY);

  const patchW = Math.max(3, Math.round(w * 0.016));
  const bandH = Math.max(2, Math.round((bottomY - topY) / (numLevels * 3.5)));

  // Candidate half-widths in pixels
  const minD = Math.max(8, Math.round(w * 0.045));
  const maxD = Math.min(
    centerX - patchW - 2,
    w - centerX - patchW - 2,
    Math.round(w * 0.44)
  );

  if (maxD <= minD + 2) {
    const fallback = Array(numLevels).fill(0.18);
    return {
      halfWidthsPct: fallback,
      radiiCm: halfWidthsToRadiiCm(fallback, naturalW, naturalH, activeBounds),
      simplifiedPoints: simplifyContourPoints(fallback),
      bounds: activeBounds,
      confidence: 'low',
      dominantColor: extractDominantColor(work, activeBounds),
    };
  }

  const numCandidates = maxD - minD + 1;
  const scoreGrid: Float32Array[] = [];

  // Tuning derived from sensitivity (15..72)
  const sensNorm = clamp((sensitivity - 15) / 57, 0, 1); // 0 = strict, 1 = sensitive
  const bgColorThreshold = 46 - sensNorm * 28; // 46 down to 18

  let sumTopScores = 0;

  for (let level = 0; level < numLevels; level++) {
    // level 0 = bottom (base, h=0), level numLevels-1 = top (rim, h=20)
    const fracFromBottom = level / (numLevels - 1);
    const yCenter = Math.round(bottomY - fracFromBottom * (bottomY - topY));
    const y0 = clamp(yCenter - bandH, 1, h - 2);
    const y1 = clamp(yCenter + bandH, 1, h - 2);

    // Core color along the symmetry axis at this height (represents the object interior)
    const axisColor = patchAvgRGB(work, centerX - 4, centerX + 4, y0, y1);

    // Local row outer background (for clean-bg bonus, adapts to vertical wall gradients)
    const rowBgL = patchAvgRGB(work, 2, Math.max(6, Math.round(w * 0.06)), y0, y1);
    const rowBgR = patchAvgRGB(work, Math.min(w - 7, Math.round(w * 0.94)), w - 3, y0, y1);
    const effBgL: [number, number, number] = [
      rowBgL[0] * 0.6 + leftBg[0] * 0.4,
      rowBgL[1] * 0.6 + leftBg[1] * 0.4,
      rowBgL[2] * 0.6 + leftBg[2] * 0.4,
    ];
    const effBgR: [number, number, number] = [
      rowBgR[0] * 0.6 + rightBg[0] * 0.4,
      rowBgR[1] * 0.6 + rightBg[1] * 0.4,
      rowBgR[2] * 0.6 + rightBg[2] * 0.4,
    ];

    const rowScores = new Float32Array(numCandidates);
    let rowMax = 0;

    for (let idx = 0; idx < numCandidates; idx++) {
      const d = minD + idx;
      const lx = centerX - d;
      const rx = centerX + d;

      // 1. Smoothed RGB step across left wall and right wall
      const lOut = patchAvgRGB(work, lx - patchW, lx - 1, y0, y1);
      const lIn = patchAvgRGB(work, lx + 1, lx + patchW, y0, y1);
      const rIn = patchAvgRGB(work, rx - patchW, rx - 1, y0, y1);
      const rOut = patchAvgRGB(work, rx + 1, rx + patchW, y0, y1);

      const stepL = rgbDist(lOut[0], lOut[1], lOut[2], lIn[0], lIn[1], lIn[2]);
      const stepR = rgbDist(rIn[0], rIn[1], rIn[2], rOut[0], rOut[1], rOut[2]);

      // Geometric mean demands an edge on BOTH sides at distance d (rejects one-sided room clutter!)
      const symStep = Math.sqrt(stepL * stepR) + 0.15 * Math.min(stepL, stepR);

      // 2. Inside-out color exit contrast: outside should differ from axisColor more than inside
      const lOutVsAxis = rgbDist(lOut[0], lOut[1], lOut[2], axisColor[0], axisColor[1], axisColor[2]);
      const lInVsAxis = rgbDist(lIn[0], lIn[1], lIn[2], axisColor[0], axisColor[1], axisColor[2]);
      const rOutVsAxis = rgbDist(rOut[0], rOut[1], rOut[2], axisColor[0], axisColor[1], axisColor[2]);
      const rInVsAxis = rgbDist(rIn[0], rIn[1], rIn[2], axisColor[0], axisColor[1], axisColor[2]);

      const exitL = Math.max(0, lOutVsAxis - lInVsAxis * 0.65);
      const exitR = Math.max(0, rOutVsAxis - rInVsAxis * 0.65);
      const symExit = Math.sqrt(exitL * exitR);

      // 3. Clean-background boundary bonus (active only when outer margins are genuinely uniform)
      let bgBonus = 0;
      if (uniformity > 0.15) {
        const lInBg = rgbDist(lIn[0], lIn[1], lIn[2], effBgL[0], effBgL[1], effBgL[2]);
        const lOutBg = rgbDist(lOut[0], lOut[1], lOut[2], effBgL[0], effBgL[1], effBgL[2]);
        const rInBg = rgbDist(rIn[0], rIn[1], rIn[2], effBgR[0], effBgR[1], effBgR[2]);
        const rOutBg = rgbDist(rOut[0], rOut[1], rOut[2], effBgR[0], effBgR[1], effBgR[2]);

        const bgTransL =
          lInBg > bgColorThreshold ? Math.max(0, lInBg - lOutBg * 1.15) : 0;
        const bgTransR =
          rInBg > bgColorThreshold ? Math.max(0, rInBg - rOutBg * 1.15) : 0;

        // Even if one side has a mug handle, allow strong clean-bg match via weighted blend
        bgBonus =
          uniformity *
          (Math.sqrt(bgTransL * bgTransR) * 1.2 + Math.min(bgTransL, bgTransR) * 0.4);
      }

      // Mild suppression of ultra-narrow specular highlights right next to the center axis
      const widthFrac = d / w;
      const tinyPenalty = widthFrac < 0.07 ? (0.07 - widthFrac) * 220 : 0;
      // Mild preference against extreme outer edges (frame borders)
      const borderPenalty = widthFrac > 0.39 ? (widthFrac - 0.39) * 180 : 0;

      const totalScore = Math.max(
        0,
        symStep * (1.2 + sensNorm * 0.35) +
          symExit * 0.55 +
          bgBonus * 1.1 -
          tinyPenalty -
          borderPenalty
      );

      rowScores[idx] = totalScore;
      if (totalScore > rowMax) rowMax = totalScore;
    }

    sumTopScores += rowMax;
    scoreGrid.push(rowScores);
  }

  // 4. Huber-penalized Viterbi Dynamic Programming across all N vertical levels
  // Higher sensitivity => softer smoothness weight so sudden necks/flares are followed closely
  const smoothWeight = (1.65 - sensNorm * 0.95) * (240 / w);
  const maxLinearJumpPx = Math.max(10, Math.round(w * 0.08));

  const dp: Float32Array[] = Array.from({ length: numLevels }, () => new Float32Array(numCandidates));
  const backPtr: Int32Array[] = Array.from({ length: numLevels }, () => new Int32Array(numCandidates));

  for (let i = 0; i < numCandidates; i++) {
    dp[0][i] = scoreGrid[0][i];
  }

  for (let l = 1; l < numLevels; l++) {
    const prevDp = dp[l - 1];
    const currDp = dp[l];
    const currScores = scoreGrid[l];
    const ptr = backPtr[l];

    for (let i = 0; i < numCandidates; i++) {
      let bestPrevVal = -Infinity;
      let bestPrevIdx = i;

      for (let j = 0; j < numCandidates; j++) {
        const jump = Math.abs(i - j);
        // Huber-like cap: penalizes small jitter linearly, caps large legitimate shoulder steps
        const effJump =
          jump <= maxLinearJumpPx
            ? jump
            : maxLinearJumpPx + (jump - maxLinearJumpPx) * 0.28;
        const candidateVal = prevDp[j] - effJump * smoothWeight;
        if (candidateVal > bestPrevVal) {
          bestPrevVal = candidateVal;
          bestPrevIdx = j;
        }
      }

      currDp[i] = currScores[i] + bestPrevVal;
      ptr[i] = bestPrevIdx;
    }
  }

  // Backtrack optimal path from top (level numLevels - 1) to bottom (level 0)
  let bestTopIdx = 0;
  let bestTopVal = -Infinity;
  const topRow = dp[numLevels - 1];
  for (let i = 0; i < numCandidates; i++) {
    if (topRow[i] > bestTopVal) {
      bestTopVal = topRow[i];
      bestTopIdx = i;
    }
  }

  const chosenD = new Array<number>(numLevels);
  let curIdx = bestTopIdx;
  for (let l = numLevels - 1; l >= 0; l--) {
    chosenD[l] = minD + curIdx;
    curIdx = backPtr[l][curIdx];
  }

  // Light 3-point median pass on interior points only (preserves crisp base & rim)
  const halfWidthsPct = chosenD.map((d, l) => {
    if (l === 0 || l === numLevels - 1) {
      return clamp(d / w, 0.05, 0.45);
    }
    const m = median([chosenD[l - 1], d, chosenD[l + 1]]);
    return clamp(m / w, 0.05, 0.45);
  });

  const avgPeakScore = sumTopScores / numLevels;
  const confidence: 'high' | 'medium' | 'low' =
    avgPeakScore >= 42 ? 'high' : avgPeakScore >= 22 ? 'medium' : 'low';

  return {
    halfWidthsPct,
    radiiCm: halfWidthsToRadiiCm(halfWidthsPct, naturalW, naturalH, activeBounds),
    simplifiedPoints: simplifyContourPoints(halfWidthsPct, 0.012, 8),
    bounds: activeBounds,
    confidence,
    dominantColor: extractDominantColor(work, activeBounds),
  };
}
