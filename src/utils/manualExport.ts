import { jsPDF } from 'jspdf';
import {
  MAX_RADIUS_CM,
  VESSEL_HEIGHT_CM,
  VesselCategory,
  VesselProfile,
  computeVesselTable,
  generateCurvePoints,
  getTotalFillTime,
} from '../math/vesselPhysics';
import { VESSELS, getVesselById } from '../math/vessels';

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/* ==========================================================================
 * 1. SHARED CANVAS ILLUSTRATION ENGINE (High-DPI PNGs for Executive PDF)
 * ========================================================================== */

function drawVesselOnCanvas(
  ctx: CanvasRenderingContext2D,
  vessel: VesselProfile,
  cx: number,
  topY: number,
  bottomY: number,
  maxHalfW: number,
  fillFraction: number,
  accent: 'sky' | 'amber' = 'sky'
) {
  const steps = 80;
  const hSpan = bottomY - topY;
  const pxPerCm = maxHalfW / MAX_RADIUS_CM;
  const offsetAt = (h: number) =>
    vessel.centerOffsetAt ? vessel.centerOffsetAt(h) * pxPerCm : 0;

  const left: [number, number][] = [];
  const right: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const h = (i / steps) * VESSEL_HEIGHT_CM;
    const y = bottomY - (h / VESSEL_HEIGHT_CM) * hSpan;
    const xCenter = cx + offsetAt(h);
    const dx = Math.max(0.5, vessel.radiusAt(h)) * pxPerCm;
    left.push([xCenter - dx, y]);
    right.push([xCenter + dx, y]);
  }

  const traceOutline = () => {
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i <= steps; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = steps; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
  };

  // Subtle glass interior
  ctx.save();
  traceOutline();
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // Clip and draw water
  ctx.clip();
  const clampedFill = Math.max(0, Math.min(1, fillFraction));
  const waterY = bottomY - clampedFill * hSpan;
  if (clampedFill > 0.01) {
    const grad = ctx.createLinearGradient(0, waterY, 0, bottomY);
    if (accent === 'amber') {
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(1, '#d97706');
    } else {
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(1, '#0284c7');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(cx - maxHalfW - 40, waterY, (maxHalfW + 40) * 2, bottomY - waterY + 6);

    // Water surface meniscus
    const hWater = clampedFill * VESSEL_HEIGHT_CM;
    const wCx = cx + offsetAt(hWater);
    const wRx = Math.max(2, vessel.radiusAt(hWater) * pxPerCm);
    ctx.beginPath();
    ctx.ellipse(wCx, waterY, wRx, Math.max(2, wRx * 0.1), 0, 0, Math.PI * 2);
    ctx.fillStyle = accent === 'amber' ? '#fde68a' : '#7dd3fc';
    ctx.fill();
    ctx.strokeStyle = accent === 'amber' ? '#b45309' : '#0369a1';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();

  // Optional solid central core (Bundt mold)
  if (vessel.innerCoreRadiusAt) {
    const cLeft: [number, number][] = [];
    const cRight: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const h = (i / steps) * VESSEL_HEIGHT_CM;
      const y = bottomY - (h / VESSEL_HEIGHT_CM) * hSpan;
      const xCenter = cx + offsetAt(h);
      const dx = Math.max(0, vessel.innerCoreRadiusAt(h)) * pxPerCm;
      cLeft.push([xCenter - dx, y]);
      cRight.push([xCenter + dx, y]);
    }
    ctx.beginPath();
    ctx.moveTo(cLeft[0][0], cLeft[0][1]);
    for (let i = 1; i <= steps; i++) ctx.lineTo(cLeft[i][0], cLeft[i][1]);
    for (let i = steps; i >= 0; i--) ctx.lineTo(cRight[i][0], cRight[i][1]);
    ctx.closePath();
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Outer glass walls
  ctx.beginPath();
  ctx.moveTo(left[steps][0], left[steps][1]);
  for (let i = steps - 1; i >= 0; i--) ctx.lineTo(left[i][0], left[i][1]);
  for (let i = 0; i <= steps; i++) ctx.lineTo(right[i][0], right[i][1]);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Top rim ellipse
  const topCx = cx + offsetAt(VESSEL_HEIGHT_CM);
  const topRx = Math.max(2, vessel.radiusAt(VESSEL_HEIGHT_CM) * pxPerCm);
  ctx.beginPath();
  ctx.ellipse(topCx, topY, topRx, Math.max(2, topRx * 0.12), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawGraphOnCanvas(
  ctx: CanvasRenderingContext2D,
  vessel: VesselProfile,
  x: number,
  y: number,
  w: number,
  h: number,
  options?: {
    vesselB?: VesselProfile;
    colorA?: string;
    colorB?: string;
    showGrid?: boolean;
    showAxisLabels?: boolean;
    showSlopeAtFraction?: number;
    showGuideB?: boolean;
  }
) {
  const padL = options?.showAxisLabels ? 30 : 14;
  const padB = options?.showAxisLabels ? 24 : 12;
  const padT = 10;
  const padR = 12;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const ox = x + padL;
  const oy = y + padT;

  const tableA = computeVesselTable(vessel);
  const totalTA = getTotalFillTime(tableA, 100);
  const tableB = options?.vesselB ? computeVesselTable(options.vesselB) : null;
  const totalTB = tableB ? getTotalFillTime(tableB, 100) : 0;
  const maxT = Math.max(totalTA, totalTB, 1);

  // Plot box
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox, oy, pw, ph);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox, oy, pw, ph);

  // Gridlines
  if (options?.showGrid !== false) {
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const gy = oy + (ph * i) / 4;
      ctx.beginPath();
      ctx.moveTo(ox, gy);
      ctx.lineTo(ox + pw, gy);
      ctx.stroke();
      const gx = ox + (pw * i) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, oy);
      ctx.lineTo(gx, oy + ph);
      ctx.stroke();
    }
  }

  // Axes
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox, oy + ph);
  ctx.lineTo(ox + pw, oy + ph);
  ctx.stroke();

  if (options?.showAxisLabels) {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tiempo t (s)', ox + pw / 2, y + h - 5);
    ctx.save();
    ctx.translate(x + 11, oy + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Altura h (cm)', 0, 0);
    ctx.restore();
  }

  // Curve B (if compare)
  if (options?.vesselB && tableB) {
    const ptsB = generateCurvePoints(options.vesselB, tableB, 100, totalTB, 100);
    ctx.save();
    ctx.strokeStyle = options.colorB ?? '#d97706';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ptsB.forEach((pt, idx) => {
      const px = ox + (pt.t / maxT) * pw;
      const py = oy + ph - (pt.h / VESSEL_HEIGHT_CM) * ph;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();

    // Endpoint marker B
    const bx = ox + (totalTB / maxT) * pw;
    const by = oy;
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(bx, by + 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Curve A
  const ptsA = generateCurvePoints(vessel, tableA, 100, totalTA, 100);
  ctx.save();
  ctx.strokeStyle = options?.colorA ?? '#0284c7';
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ptsA.forEach((pt, idx) => {
    const px = ox + (pt.t / maxT) * pw;
    const py = oy + ph - (pt.h / VESSEL_HEIGHT_CM) * ph;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();

  // Optional slope tangent triangle
  if (options?.showSlopeAtFraction) {
    const idx = Math.floor(ptsA.length * options.showSlopeAtFraction);
    const pt = ptsA[Math.max(1, Math.min(ptsA.length - 2, idx))];
    const dt = maxT * 0.14;
    const t0 = Math.max(0, pt.t - dt * 0.5);
    const t1 = Math.min(maxT, pt.t + dt * 0.5);
    const h0 = pt.h - pt.dhdt * (pt.t - t0);
    const h1 = pt.h + pt.dhdt * (t1 - pt.t);
    const x0 = ox + (t0 / maxT) * pw;
    const y0 = oy + ph - (h0 / VESSEL_HEIGHT_CM) * ph;
    const x1 = ox + (t1 / maxT) * pw;
    const y1 = oy + ph - (h1 / VESSEL_HEIGHT_CM) * ph;

    ctx.save();
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    const px = ox + (pt.t / maxT) * pw;
    const py = oy + ph - (pt.h / VESSEL_HEIGHT_CM) * ph;
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  num: string,
  label: string
) {
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, x, y + 0.5);

  ctx.fillStyle = '#1e293b';
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 15, y + 0.5);
  ctx.restore();
}

/**
 * Figure 1 (High-DPI PNG): Annotated anatomy of the interactive simulator stage.
 */
function renderSimulatorAnatomyPNG(): string {
  const W = 1040;
  const H = 430;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Card background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // Top caption strip inside graphic
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('Figura 1 · Anatomía sincronizada del laboratorio interactivo', 24, 30);
  ctx.fillStyle = '#64748b';
  ctx.font = '400 12px sans-serif';
  ctx.fillText('Ejemplo: Botella con cuello a caudal constante Q = 100 mL/s', 24, 49);

  const bottle = getVesselById('bottle');
  const vesselCx = 215;
  const topY = 128;
  const bottomY = 342;
  const fillFrac = 0.68;
  const waterY = bottomY - fillFrac * (bottomY - topY);

  // Faucet above bottle
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(72, 74, 152, 13);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(208, 74, 14, 24);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(195, 62, 40, 8);
  // Water stream
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(vesselCx, 98);
  ctx.lineTo(vesselCx, waterY);
  ctx.stroke();

  // Ruler ticks
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(106, topY);
  ctx.lineTo(106, bottomY);
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.font = '500 11px monospace';
  ctx.textAlign = 'right';
  [0, 5, 10, 15, 20].forEach((cm) => {
    const ry = bottomY - (cm / 20) * (bottomY - topY);
    ctx.beginPath();
    ctx.moveTo(100, ry);
    ctx.lineTo(110, ry);
    ctx.stroke();
    ctx.fillText(`${cm}`, 95, ry + 4);
  });

  // Draw bottle
  drawVesselOnCanvas(ctx, bottle, vesselCx, topY, bottomY, 72, fillFrac, 'sky');

  // Horizontal projection line linking water level across to graph
  ctx.save();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(106, waterY);
  ctx.lineTo(665, waterY);
  ctx.stroke();
  ctx.restore();

  // Synchronized Cartesian Graph on right
  drawGraphOnCanvas(ctx, bottle, 415, 118, 375, 250, {
    showGrid: true,
    showAxisLabels: true,
    showSlopeAtFraction: 0.72,
  });

  // Executive numbered callouts on right column
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(810, 74, 210, 326);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(810, 74, 210, 326);

  ctx.fillStyle = '#0284c7';
  ctx.font = '700 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ELEMENTOS CLAVE', 826, 98);

  const legendItems = [
    ['1', 'Llave del grifo (clic)'],
    ['2', 'Regla graduada (0-20 cm)'],
    ['3', 'Proyección nivel → curva'],
    ['4', 'Curva exacta h(t)'],
    ['5', 'Triángulo Δh / Δt'],
  ];
  legendItems.forEach(([n, txt], i) => {
    drawBadge(ctx, 834, 132 + i * 52, n, txt);
  });

  // Small numbered pin dots on diagram
  const pins: [number, number, string][] = [
    [244, 66, '1'],
    [82, 232, '2'],
    [355, waterY - 12, '3'],
    [540, 290, '4'],
    [682, waterY - 26, '5'],
  ];
  pins.forEach(([px, py, n]) => {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n, px, py + 0.5);
  });

  return canvas.toDataURL('image/png');
}

/**
 * Figure 2 (High-DPI PNG): 2x2 Visual Matrix of the 4 Fundamental Rules.
 */
function renderFourRulesPNG(): string {
  const W = 1040;
  const H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const panels = [
    {
      id: 'cylinder-wide',
      title: '1. Ancho constante → Línea recta',
      sub: 'Pendiente constante (variación lineal)',
    },
    {
      id: 'inverted-cone',
      title: '2. Se ensancha → Curva que se frena',
      sub: 'Cóncava hacia abajo (razón decreciente)',
    },
    {
      id: 'erlenmeyer',
      title: '3. Se estrecha → Curva que acelera',
      sub: 'Cóncava hacia arriba (razón creciente)',
    },
    {
      id: 'bottle',
      title: '4. Recipiente compuesto → Por tramos',
      sub: 'Cada cambio de sección altera la pendiente',
    },
  ];

  panels.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col * 524 + 4;
    const y = row * 242 + 4;
    const pw = 510;
    const ph = 228;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, pw, ph);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, pw, ph);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.title, x + 18, y + 26);

    ctx.fillStyle = '#0284c7';
    ctx.font = '600 11.5px sans-serif';
    ctx.fillText(p.sub, x + 18, y + 44);

    const vessel = getVesselById(p.id);
    drawVesselOnCanvas(ctx, vessel, x + 104, y + 66, y + 204, 52, 0.56, 'sky');

    // Arrow
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('→', x + 196, y + 144);

    drawGraphOnCanvas(ctx, vessel, x + 224, y + 58, 266, 156, {
      showGrid: true,
      showAxisLabels: true,
    });
  });

  return canvas.toDataURL('image/png');
}

/**
 * Figure 3 (High-DPI PNG): Compare Mode A vs B + Cavalieri Surprises.
 */
function renderCompareAndCavalieriPNG(): string {
  const W = 1040;
  const H = 310;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Left Panel: Compare Mode A vs B
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(4, 4, 510, 300);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, 510, 300);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Comparador libre A vs. B (guías simultáneas)', 20, 28);
  ctx.fillStyle = '#475569';
  ctx.font = '500 11.5px sans-serif';
  ctx.fillText('A: Botella (azul)  vs.  B: Tanque escalonado (ámbar)', 20, 46);

  const vA = getVesselById('bottle');
  const vB = getVesselById('stepped');
  drawVesselOnCanvas(ctx, vA, 74, 80, 250, 42, 0.62, 'sky');
  drawVesselOnCanvas(ctx, vB, 174, 80, 250, 42, 0.62, 'amber');

  ctx.fillStyle = '#0284c7';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A · Botella', 74, 272);
  ctx.fillStyle = '#b45309';
  ctx.fillText('B · Escalonado', 174, 272);

  drawGraphOnCanvas(ctx, vA, 232, 68, 266, 212, {
    vesselB: vB,
    showGrid: true,
    showAxisLabels: true,
  });

  // Right Panel: Cavalieri Trio
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(526, 4, 510, 300);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(526, 4, 510, 300);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Principio de Cavalieri: formas distintas, ¡gráfica recta!', 542, 28);
  ctx.fillStyle = '#475569';
  ctx.font = '500 11.5px sans-serif';
  ctx.fillText('Si el área horizontal libre no cambia con la altura, la gráfica es lineal.', 542, 46);

  const cavVessels = [
    getVesselById('oblique-cylinder'),
    getVesselById('serpentine-tube'),
    getVesselById('bundt-mold'),
  ];
  cavVessels.forEach((v, idx) => {
    const cx = 594 + idx * 102;
    drawVesselOnCanvas(ctx, v, cx, 80, 224, 38, 0.58, 'sky');
    ctx.fillStyle = '#334155';
    ctx.font = '600 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(v.shortName, cx, 246);
  });

  drawGraphOnCanvas(ctx, cavVessels[0], 860, 78, 160, 168, {
    showGrid: true,
    showAxisLabels: false,
  });
  ctx.fillStyle = '#0284c7';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Todas → Línea recta', 940, 266);

  return canvas.toDataURL('image/png');
}

/**
 * Illustrated 5x2 Catalog Plate PNG for any of the 3 vessel families (10 vessels per plate).
 */
function renderCategoryCatalogPlatePNG(category: VesselCategory): string {
  const W = 1040;
  const H = 376;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const items = VESSELS.filter((v) => v.category === category);
  const cellW = 200;
  const cellH = 180;
  const gap = 8;

  items.forEach((vessel, idx) => {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const x = col * (cellW + gap) + 4;
    const y = row * (cellH + gap) + 4;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, cellW, cellH);

    // Vessel name
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 11.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${idx + 1}. ${vessel.shortName}`, x + 10, y + 20);

    const tbl = computeVesselTable(vessel);
    const tFill = getTotalFillTime(tbl, 100);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px monospace';
    ctx.fillText(`${Math.round(tbl.totalVolume)} mL · ${tFill.toFixed(1)}s`, x + 10, y + 34);

    // Left: vessel silhouette
    drawVesselOnCanvas(ctx, vessel, x + 48, y + 48, y + 160, 32, 0.54, 'sky');
    // Right: exact curve
    drawGraphOnCanvas(ctx, vessel, x + 94, y + 48, 98, 114, {
      showGrid: true,
      showAxisLabels: false,
    });
  });

  return canvas.toDataURL('image/png');
}

/* ==========================================================================
 * 2. INLINE SVG BUILDERS (For Executive Standalone HTML Manual)
 * ========================================================================== */

function buildVesselSVGMarkup(
  vessel: VesselProfile,
  fillFraction = 0.52,
  accent: 'sky' | 'amber' = 'sky',
  size = 64
): string {
  const steps = 48;
  const baseCx = 32;
  const topY = 8;
  const bottomY = 56;
  const hSpan = bottomY - topY;
  const scale = 21 / MAX_RADIUS_CM;
  const offsetAt = (h: number) =>
    vessel.centerOffsetAt ? vessel.centerOffsetAt(h) * scale : 0;

  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const cLeft: [number, number][] = [];
  const cRight: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const h = (i / steps) * VESSEL_HEIGHT_CM;
    const y = bottomY - (h / VESSEL_HEIGHT_CM) * hSpan;
    const cx = baseCx + offsetAt(h);
    const dx = Math.max(0.5, vessel.radiusAt(h)) * scale;
    left.push([cx - dx, y]);
    right.push([cx + dx, y]);
    if (vessel.innerCoreRadiusAt) {
      const cdx = Math.max(0, vessel.innerCoreRadiusAt(h)) * scale;
      cLeft.push([cx - cdx, y]);
      cRight.push([cx + cdx, y]);
    }
  }

  const d =
    `M ${left[0][0].toFixed(1)} ${left[0][1].toFixed(1)} ` +
    left.slice(1).map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
    ' ' +
    [...right].reverse().map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
    ' Z';

  let coreSvg = '';
  if (cLeft.length > 0) {
    const cd =
      `M ${cLeft[0][0].toFixed(1)} ${cLeft[0][1].toFixed(1)} ` +
      cLeft.slice(1).map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
      ' ' +
      [...cRight].reverse().map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
      ' Z';
    coreSvg = `<path d="${cd}" fill="#cbd5e1" stroke="#64748b" stroke-width="1.2" />`;
  }

  const waterY = bottomY - fillFraction * hSpan;
  const fillCol = accent === 'amber' ? '#f59e0b' : '#38bdf8';
  const topCx = baseCx + offsetAt(VESSEL_HEIGHT_CM);
  const topRx = Math.max(0.5, vessel.radiusAt(VESSEL_HEIGHT_CM)) * scale;
  const clipId = `c-${vessel.id}-${accent}-${size}`;

  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs><clipPath id="${clipId}"><path d="${d}"/></clipPath></defs>
    <path d="${d}" fill="#f8fafc"/>
    <g clip-path="url(#${clipId})">
      <rect x="2" y="${waterY.toFixed(1)}" width="60" height="${(60 - waterY).toFixed(1)}" fill="${fillCol}" fill-opacity="0.82"/>
    </g>
    ${coreSvg}
    <path d="${d}" fill="none" stroke="#334155" stroke-width="1.8" stroke-linejoin="round"/>
    <ellipse cx="${topCx.toFixed(1)}" cy="8" rx="${topRx.toFixed(1)}" ry="2.2" fill="#ffffff" fill-opacity="0.7" stroke="#334155" stroke-width="1.4"/>
  </svg>`;
}

function buildCurveSVGMarkup(vessel: VesselProfile, w = 110, h = 76): string {
  const tbl = computeVesselTable(vessel);
  const maxT = getTotalFillTime(tbl, 100);
  const pts = generateCurvePoints(vessel, tbl, 100, maxT, 60);
  const pL = 16;
  const pR = 8;
  const pT = 8;
  const pB = 14;
  const pw = w - pL - pR;
  const ph = h - pT - pB;

  const d = pts
    .map((pt, i) => {
      const x = pL + (pt.t / Math.max(0.1, maxT)) * pw;
      const y = pT + ph - (pt.h / VESSEL_HEIGHT_CM) * ph;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <line x1="${pL}" y1="${pT + ph / 2}" x2="${pL + pw}" y2="${pT + ph / 2}" stroke="#f1f5f9" stroke-width="1"/>
    <line x1="${pL + pw / 2}" y1="${pT}" x2="${pL + pw / 2}" y2="${pT + ph}" stroke="#f1f5f9" stroke-width="1"/>
    <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ph}" stroke="#64748b" stroke-width="1.3"/>
    <line x1="${pL}" y1="${pT + ph}" x2="${pL + pw}" y2="${pT + ph}" stroke="#64748b" stroke-width="1.3"/>
    <text x="${pL - 6}" y="${pT + 7}" text-anchor="middle" fill="#64748b" font-size="8" font-family="monospace">h</text>
    <text x="${pL + pw}" y="${pT + ph + 10}" text-anchor="end" fill="#64748b" font-size="8" font-family="monospace">t</text>
    <path d="${d}" fill="none" stroke="#0284c7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

/* ==========================================================================
 * 3. EXECUTIVE HTML MANUAL DOWNLOAD (With Embedded High-Res Diagrams & SVGs)
 * ========================================================================== */

export function downloadManualHTML(): void {
  const anatomyImg = renderSimulatorAnatomyPNG();
  const compareCavImg = renderCompareAndCavalieriPNG();

  const renderRuleCards = [
    {
      id: 'cylinder-wide',
      title: '1. Ancho constante → Línea recta',
      sub: 'Variación lineal (pendiente constante)',
      desc: 'El nivel sube los mismos centímetros cada segundo. A menor radio, mayor inclinación.',
    },
    {
      id: 'inverted-cone',
      title: '2. Se ensancha → Curva que se frena',
      sub: 'Cóncava hacia abajo (razón decreciente)',
      desc: 'Arranca empinada en la base estrecha y se acuesta progresivamente al abrirse las paredes.',
    },
    {
      id: 'erlenmeyer',
      title: '3. Se estrecha → Curva que acelera',
      sub: 'Cóncava hacia arriba (razón creciente)',
      desc: 'Avanza lenta al inicio y acelera hacia la boca conforme se reduce el área transversal.',
    },
    {
      id: 'bottle',
      title: '4. Recipiente compuesto → Por tramos',
      sub: 'Cambios de sección y pendiente',
      desc: 'Cada tramo recto o curvo del recipiente se refleja con exactitud a esa misma altura.',
    },
  ]
    .map((r) => {
      const v = getVesselById(r.id);
      return `<div class="rule-card">
        <div class="rule-head">
          <strong>${r.title}</strong>
          <span>${r.sub}</span>
        </div>
        <div class="rule-visual">
          ${buildVesselSVGMarkup(v, 0.56, 'sky', 70)}
          <span class="arrow">→</span>
          ${buildCurveSVGMarkup(v, 134, 86)}
        </div>
        <p>${r.desc}</p>
      </div>`;
    })
    .join('');

  const renderCategoryGrid = (cat: VesselCategory) => {
    return VESSELS.filter((v) => v.category === cat)
      .map((v, i) => {
        const tbl = computeVesselTable(v);
        const tFill = getTotalFillTime(tbl, 100);
        return `<div class="vessel-card">
          <div class="vc-top">
            <span class="vc-title">${i + 1}. ${v.name}</span>
            <span class="vc-meta">${Math.round(tbl.totalVolume)} mL · ${tFill.toFixed(1)} s</span>
          </div>
          <div class="vc-visual">
            ${buildVesselSVGMarkup(v, 0.52, 'sky', 56)}
            ${buildCurveSVGMarkup(v, 102, 68)}
          </div>
          <p class="vc-desc">${v.graphSummary}</p>
        </div>`;
      })
      .join('');
  };

  const today = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const html = `<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Manual Ejecutivo de Uso — Llenado de Recipientes</title>
  <style>
    :root {
      --navy: #0f172a;
      --accent: #0284c7;
      --accent-dark: #0369a1;
      --muted: #475569;
      --border: #e2e8f0;
      --surface: #f8fafc;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 28px 18px 48px; background: #eef2f6; color: var(--navy);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      line-height: 1.55;
    }
    .doc {
      max-width: 1020px; margin: 0 auto; background: #ffffff;
      border: 1px solid var(--border); border-radius: 16px; overflow: hidden;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06);
    }
    .cover {
      background: linear-gradient(135deg, #0f172a 0%, #0369a1 100%);
      color: #ffffff; padding: 38px 44px;
      display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap;
    }
    .cover-kicker {
      font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #bae6fd; font-weight: 600;
    }
    .cover h1 { margin: 6px 0 8px; font-size: 30px; line-height: 1.15; }
    .cover p { margin: 0; font-size: 14.5px; color: #e0f2fe; max-width: 660px; }
    .meta-strip {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px; padding: 18px 44px; background: var(--surface); border-bottom: 1px solid var(--border);
      font-size: 12.5px;
    }
    .meta-item span { display: block; color: var(--muted); font-size: 11px; }
    .meta-item strong { color: var(--navy); font-weight: 600; }
    .body { padding: 32px 44px 44px; }
    h2 {
      margin: 34px 0 12px; font-size: 20px; color: var(--navy);
      padding-bottom: 8px; border-bottom: 2px solid var(--border);
      display: flex; align-items: baseline; gap: 10px;
    }
    h2:first-of-type { margin-top: 4px; }
    h2 .sec-num { color: var(--accent); font-family: ui-monospace, monospace; font-size: 15px; }
    h3 { margin: 22px 0 8px; font-size: 15.5px; color: var(--accent-dark); }
    p { margin: 8px 0; font-size: 14px; color: #334155; }
    .figure-box {
      margin: 18px 0 24px; border: 1px solid var(--border); border-radius: 12px;
      padding: 14px; background: #ffffff;
    }
    .figure-box img { width: 100%; height: auto; display: block; border-radius: 8px; }
    .figure-cap { margin-top: 10px; font-size: 12px; color: var(--muted); }
    .formula-bar {
      background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 10px;
      padding: 14px 20px; margin: 16px 0; display: flex; flex-wrap: wrap;
      align-items: center; justify-content: space-between; gap: 12px;
    }
    .formula-eq { font-family: ui-monospace, monospace; font-size: 15px; font-weight: 700; color: #0369a1; }
    .rules-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; margin: 18px 0;
    }
    .rule-card {
      border: 1px solid var(--border); border-radius: 12px; padding: 14px; background: var(--surface);
      display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
    }
    .rule-head strong { display: block; font-size: 13.5px; color: var(--navy); }
    .rule-head span { font-size: 11.5px; color: var(--accent-dark); font-weight: 600; }
    .rule-visual {
      display: flex; align-items: center; justify-content: space-around;
      background: #ffffff; border: 1px solid var(--border); border-radius: 8px; padding: 10px 6px;
    }
    .rule-visual .arrow { font-family: monospace; font-size: 18px; color: #94a3b8; font-weight: 700; }
    .rule-card p { margin: 0; font-size: 12.5px; color: var(--muted); }
    .steps-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; margin: 16px 0; }
    .step-card { border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; background: #ffffff; }
    .step-num { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; color: var(--accent); }
    .step-card h4 { margin: 4px 0 8px; font-size: 15px; color: var(--navy); }
    .step-card ul { margin: 0; padding-left: 18px; font-size: 13px; color: #334155; }
    .step-card li { margin-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0 22px; font-size: 13px; }
    th, td { border: 1px solid var(--border); padding: 10px 12px; text-align: left; vertical-align: top; }
    th { background: var(--surface); color: var(--navy); font-weight: 700; }
    .catalog-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; margin: 12px 0 24px;
    }
    .vessel-card {
      border: 1px solid var(--border); border-radius: 10px; padding: 10px; background: #ffffff;
      page-break-inside: avoid;
    }
    .vc-top { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
    .vc-title { font-size: 12.5px; font-weight: 700; color: var(--navy); }
    .vc-meta { font-family: ui-monospace, monospace; font-size: 10.5px; color: var(--muted); }
    .vc-visual {
      display: flex; align-items: center; justify-content: space-between;
      background: var(--surface); border-radius: 6px; padding: 6px; margin-bottom: 6px;
    }
    .vc-desc { margin: 0; font-size: 11px; color: var(--muted); line-height: 1.4; }
    footer {
      padding: 18px 44px; background: var(--surface); border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      font-size: 12px; color: var(--muted);
    }
    @media print {
      body { background: #fff; padding: 0; }
      .doc { box-shadow: none; border: none; border-radius: 0; }
      .figure-box, .rule-card, .step-card, .vessel-card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <article class="doc">
    <header class="cover">
      <div>
        <div class="cover-kicker">Manual Ejecutivo de Operación y Didáctica</div>
        <h1>Llenado de Recipientes</h1>
        <p>Guía ilustrada para docentes y estudiantes de Secundaria (Nueva Escuela Mexicana): exploración física exacta, comparación libre A vs. B, diseño personalizado, retos por niveles e instalación offline.</p>
      </div>
      <svg width="76" height="76" viewBox="0 0 512 512" aria-hidden="true">
        <rect width="512" height="512" rx="112" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.35)" stroke-width="14"/>
        <path d="M164 116 L164 218 L124 364 C118 386 134 406 156 406 L356 406 C378 406 394 386 388 364 L348 218 L348 116 Z" fill="rgba(255,255,255,0.16)" stroke="#ffffff" stroke-width="18" stroke-linejoin="round"/>
        <path d="M148 278 L131 356 C127 374 140 390 158 390 L354 390 C372 390 385 374 381 356 L364 278 Z" fill="#7dd3fc"/>
        <path d="M166 358 Q248 342 340 198" fill="none" stroke="#ffffff" stroke-width="16" stroke-linecap="round"/>
        <circle cx="340" cy="198" r="14" fill="#fde047" stroke="#ffffff" stroke-width="6"/>
      </svg>
    </header>

    <section class="meta-strip">
      <div class="meta-item"><span>Nivel educativo</span><strong>2.° y 3.° de Secundaria (NEM · Fase 6)</strong></div>
      <div class="meta-item"><span>Contenido clave</span><strong>Variación lineal, no lineal y razón de cambio</strong></div>
      <div class="meta-item"><span>Alcance técnico</span><strong>30 recipientes · 28 retos · Constructor PWA</strong></div>
      <div class="meta-item"><span>Fecha de emisión</span><strong>${today}</strong></div>
    </section>

    <main class="body">
      <h2><span class="sec-num">01</span> Resumen ejecutivo y anatomía del simulador</h2>
      <p>
        <strong>Llenado de Recipientes</strong> integra numéricamente el volumen real <em>V(h) = ∫ π [r(y)² − r₀(y)²] dy</em> de cada recipiente para un caudal constante <em>Q</em>. De esta manera, el nivel del agua y el plano cartesiano <em>Altura (h) vs. Tiempo (t)</em> permanecen matemáticamente sincronizados en todo instante.
      </p>

      <div class="figure-box">
        <img src="${anatomyImg}" alt="Diagrama anotado del laboratorio interactivo de llenado de recipientes" />
        <div class="figure-cap"><strong>Figura 1.</strong> Relación directa entre el nivel físico del agua en centímetros (izquierda) y la gráfica de altura respecto al tiempo con triángulo de pendiente instantánea (derecha).</div>
      </div>

      <h2><span class="sec-num">02</span> Fundamento matemático y las 4 reglas visuales</h2>
      <div class="formula-bar">
        <span class="formula-eq">Δh / Δt = Q / A(h)</span>
        <span style="font-size:13px; color:#334155;">A <strong>menor área transversal</strong> (más estrecho), <strong>mayor rapidez</strong> y gráfica más empinada.</span>
      </div>

      <div class="rules-grid">${renderRuleCards}</div>

      <div class="figure-box">
        <img src="${compareCavImg}" alt="Comparador simultáneo A vs B y Principio de Cavalieri" />
        <div class="figure-cap"><strong>Figura 2.</strong> Izquierda: comparación simultánea A (azul) vs. B (ámbar) con guías completas visibles para ambos recipientes. Derecha: Principio de Cavalieri — el tubo inclinado, el serpentín y el molde de rosca generan rectas exactas.</div>
      </div>

      <h2><span class="sec-num">03</span> Instructivo operativo paso a paso</h2>
      <div class="steps-grid">
        <div class="step-card">
          <div class="step-num">MÓDULO A</div>
          <h4>Laboratorio y Comparador libre A vs. B</h4>
          <ul>
            <li>Haz clic sobre la <strong>llave del grifo</strong> o usa <em>Abrir grifo</em>, <em>+1s</em> y el deslizador temporal.</li>
            <li>Arrastra sobre el plano cartesiano para inspeccionar coordenadas <em>(t, h)</em> y la pendiente <em>Δh/Δt</em>.</li>
            <li>Activa <strong>Comparar dos</strong> para asignar cualquier forma a <strong>A (azul)</strong> o <strong>B (ámbar)</strong>, intercambiar con <em>A↔B</em> o elegir pares al azar.</li>
            <li>Al activar <strong>Ver guía completa</strong> en modo comparación, se muestran simultáneamente las guías de <strong>ambos recipientes (A y B)</strong>.</li>
          </ul>
        </div>
        <div class="step-card">
          <div class="step-num">MÓDULO B</div>
          <h4>28 Retos en 4 niveles con evidencia</h4>
          <ul>
            <li><strong>Nivel 1:</strong> Fundamentos (rectas, curvas simples y tubo inclinado).</li>
            <li><strong>Nivel 2:</strong> Tramos y quiebres (botella, escalonados, torre, embudo, copa).</li>
            <li><strong>Nivel 3:</strong> Maestría (serpentín, molde con núcleo, mancuerna, ánfora).</li>
            <li><strong>Nivel 4 (Duelo A vs. B):</strong> Predice carreras simultáneas antes de abrir ambos grifos.</li>
            <li>El progreso se guarda localmente y genera un <strong>Resumen de evidencia</strong> listo para captura en Classroom.</li>
          </ul>
        </div>
        <div class="step-card">
          <div class="step-num">MÓDULO C</div>
          <h4>Constructor y guardado local</h4>
          <ul>
            <li>Personaliza los 5 radios (0, 5, 10, 15 y 20 cm) con paredes rectas o curvas suaves.</li>
            <li>Activa <strong>Modo predicción (ocultar gráfica)</strong> para proyectar tu diseño en el pizarrón antes de revelar la curva.</li>
            <li>Escribe un nombre y pulsa <strong>Guardar</strong>: se almacena localmente y queda listo en la pestaña <em>Míos</em> del Laboratorio y en el Comparador.</li>
          </ul>
        </div>
        <div class="step-card">
          <div class="step-num">MÓDULO D</div>
          <h4>Instalación PWA offline y Google Sites</h4>
          <ul>
            <li><strong>Instalar como App:</strong> abre el enlace directo en Chrome/Edge y pulsa <em>Instalar app</em> (en iPhone/iPad: <em>Compartir → Agregar a inicio</em>).</li>
            <li><strong>Trabajo sin internet:</strong> el Service Worker guarda la aplicación y <code>localStorage</code> conserva tus diseños y avances.</li>
            <li><strong>Google Sites:</strong> usa <em>Insertar → Incorporar → Por URL</em>, pega el enlace y ajusta al ancho completo.</li>
          </ul>
        </div>
      </div>

      <h2><span class="sec-num">04</span> Secuencia didáctica sugerida para una sesión (50 min)</h2>
      <table>
        <thead>
          <tr><th style="width:16%;">Momento</th><th style="width:26%;">Sección de la app</th><th>Actividad guiada en el aula</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Inicio (10 min)</strong></td><td>Laboratorio · Cilindro vs. Probeta</td><td>Activar <em>Comparar dos</em> y <em>Ver guía completa</em>. Preguntar al grupo por qué ambas son rectas pero con distinta inclinación.</td></tr>
          <tr><td><strong>Desarrollo (20 min)</strong></td><td>Constructor · Modo predicción</td><td>Diseñar un recipiente compuesto ocultando la gráfica; los alumnos bosquejan en su cuaderno y luego se abre el grifo para contrastar.</td></tr>
          <tr><td><strong>Práctica (15 min)</strong></td><td>Retos · Niveles 1 a 4</td><td>Resolver en equipos los retos (destacando el tubo inclinado y los duelos A vs. B del Nivel 4).</td></tr>
          <tr><td><strong>Cierre (5 min)</strong></td><td>Resumen de evidencia</td><td>Registrar nombre y grupo, capturar evidencia de aciertos y verbalizar la regla <em>Δh/Δt = Q/A(h)</em>.</td></tr>
        </tbody>
      </table>

      <h2><span class="sec-num">05</span> Catálogo ilustrado de los 30 recipientes</h2>
      <h3>Familia 1 · Lineales (10 formas · Sección horizontal constante)</h3>
      <div class="catalog-grid">${renderCategoryGrid('Lineal')}</div>

      <h3>Familia 2 · Curva simple (10 formas · Variación continua no lineal)</h3>
      <div class="catalog-grid">${renderCategoryGrid('Curva simple')}</div>

      <h3>Familia 3 · Por tramos (10 formas · Secciones compuestas)</h3>
      <div class="catalog-grid">${renderCategoryGrid('Por tramos')}</div>
    </main>

    <footer>
      <span>Manual Ejecutivo · Llenado de Recipientes (Matemáticas · Secundaria NEM)</span>
      <span>Documento autónomo imprimible · Generado con modelo físico exacto</span>
    </footer>
  </article>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerFileDownload(blob, 'Manual-Ejecutivo-Llenado-de-Recipientes.html');
}

/* ==========================================================================
 * 4. EXECUTIVE ILLUSTRATED PDF MANUAL (jsPDF + High-DPI Embedded Figures)
 * ========================================================================== */

export function downloadManualPDF(): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth(); // 215.9 mm
  const pageH = doc.internal.pageSize.getHeight(); // 279.4 mm
  const marginX = 16;
  const contentW = pageW - marginX * 2; // 183.9 mm

  const addHeaderBand = (pageTitle: string, sectionTag: string) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(0, 18, pageW, 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('LLENADO DE RECIPIENTES · MANUAL EJECUTIVO', marginX, 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(2, 132, 199);
    doc.text(`${sectionTag} · ${pageTitle}`, pageW - marginX, 11.5, { align: 'right' });
  };

  const addSectionHeading = (num: string, title: string, y: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(2, 132, 199);
    doc.text(num, marginX, y);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.text(title, marginX + 8.5, y);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(marginX, y + 2.5, pageW - marginX, y + 2.5);
    return y + 8;
  };

  // Pre-render all high-DPI Canvas figures synchronously
  const imgAnatomy = renderSimulatorAnatomyPNG();
  const imgFourRules = renderFourRulesPNG();
  const imgCompareCav = renderCompareAndCavalieriPNG();
  const imgCatLineal = renderCategoryCatalogPlatePNG('Lineal');
  const imgCatCurva = renderCategoryCatalogPlatePNG('Curva simple');
  const imgCatTramos = renderCategoryCatalogPlatePNG('Por tramos');

  const today = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // =========================================================================
  // PAGE 1: EXECUTIVE COVER BANNER + METADATA + FIGURE 1 (ANATOMY)
  // =========================================================================
  doc.setFillColor(15, 23, 42); // Slate-900 executive banner
  doc.rect(0, 0, pageW, 44, 'F');
  doc.setFillColor(2, 132, 199); // Accent sky stripe
  doc.rect(0, 44, pageW, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 230, 253);
  doc.text('MANUAL EJECUTIVO DE OPERACIÓN Y DIDÁCTICA', marginX, 14);

  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.text('Llenado de Recipientes', marginX, 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(224, 242, 254);
  doc.text(
    'Laboratorio interactivo de gráficas altura vs. tiempo · Matemáticas de Secundaria (NEM · Fase 6)',
    marginX,
    34
  );

  // Executive metadata 4-column box
  const metaY = 52;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, metaY, contentW, 18, 2, 2, 'FD');

  const metaCols = [
    ['NIVEL EDUCATIVO', '2.° y 3.° Secundaria (NEM)'],
    ['ENFOQUE MATEMÁTICO', 'Variación lineal y no lineal'],
    ['CONTENIDO INCLUIDO', '30 recipientes · 28 retos'],
    ['FECHA DE EMISIÓN', today],
  ];
  metaCols.forEach(([k, v], i) => {
    const cx = marginX + 4 + i * (contentW / 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(k, cx, metaY + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(v, cx, metaY + 13);
  });

  let y = addSectionHeading('01', 'Propósito didáctico y modelo físico exacto', 82);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(51, 65, 85);
  const introLines = doc.splitTextToSize(
    'Llenado de Recipientes permite que los estudiantes descubran por qué la forma geométrica de un recipiente determina la pendiente y la curvatura de su gráfica Altura (h) vs. Tiempo (t) al llenarse con caudal constante (Q). A diferencia de animaciones aproximadas, el simulador integra numéricamente el volumen real V(h) a partir del área transversal A(h) = pi · [r(h)² - r0(h)²], garantizando curvas 100% fieles a la geometría.',
    contentW
  ) as string[];
  doc.text(introLines, marginX, y);
  y += introLines.length * 4.7 + 4;

  // Formula highlight card
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.roundedRect(marginX, y, contentW, 14, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(3, 105, 161);
  doc.text('Relación clave:  Rapidez de ascenso (dh / dt) = Q / A(h)', marginX + 5, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    'A menor área transversal (paredes más angostas), mayor es la rapidez de ascenso y más inclinada la gráfica.',
    marginX + 5,
    y + 11.4
  );
  y += 21;

  // Figure 1: Annotated Simulator Anatomy
  const anatH = contentW * (430 / 1040);
  doc.addImage(imgAnatomy, 'PNG', marginX, y, contentW, anatH);
  y += anatH + 4;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Figura 1. Escenario sincronizado: cada centímetro que sube el agua en la regla proyecta el punto exacto (t, h) y su pendiente.',
    marginX,
    y
  );

  y += 10;
  y = addSectionHeading('02', 'Capacidades principales de la plataforma', y);
  const highlights = [
    ['Laboratorio de 30 formas', '10 lineales, 10 curvas simples y 10 por tramos con control de caudal (50, 100 y 200 mL/s).'],
    ['Comparador libre A vs. B', 'Elige cualquier par de recipientes (incluyendo diseños propios) y visualiza ambas guías completas.'],
    ['Constructor con guardado local', 'Crea recipientes de 5 niveles, ocúltalos en Modo Predicción y guárdalos en el dispositivo.'],
    ['28 Retos + App PWA offline', '4 niveles progresivos con comprobación en vivo, evidencia para aula e instalación sin internet.'],
  ];
  highlights.forEach(([title, desc]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`• ${title}:`, marginX + 2, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(desc, contentW - 50) as string[];
    doc.text(wrapped, marginX + 49, y);
    y += Math.max(5.5, wrapped.length * 4.5 + 1.5);
  });

  // =========================================================================
  // PAGE 2: VISUAL FUNDAMENTALS (FIGURE 2 + FIGURE 3)
  // =========================================================================
  doc.addPage();
  addHeaderBand('Fundamentos visuales y comparación', 'SECCIÓN 03');
  y = addSectionHeading('03', 'Las 4 reglas fundamentales para interpretar gráficas', 28);

  const rulesH = contentW * (480 / 1040);
  doc.addImage(imgFourRules, 'PNG', marginX, y, contentW, rulesH);
  y += rulesH + 4;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Figura 2. Correspondencia visual entre los 4 arquetipos geométricos y el comportamiento exacto de su curva Altura vs. Tiempo.',
    marginX,
    y
  );

  y += 11;
  y = addSectionHeading('04', 'Comparación simultánea A vs. B y Principio de Cavalieri', y);
  const compH = contentW * (310 / 1040);
  doc.addImage(imgCompareCav, 'PNG', marginX, y, contentW, compH);
  y += compH + 4;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Figura 3. Izquierda: comparación simultánea A (azul) vs. B (ámbar) con guías completas. Derecha: formas lineales por Principio de Cavalieri.',
    marginX,
    y
  );

  y += 9;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, contentW, 24, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Nota didáctica para el aula (Principio de Cavalieri)', marginX + 5, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  const cavNote = doc.splitTextToSize(
    'Al proyectar el Tubo inclinado o el Tubo serpentín, la mayoría de los alumnos predice una curva ondulada o inclinada. Al abrir el grifo descubren que, como el ancho horizontal libre nunca cambia, la gráfica es una línea recta exacta. Este contraste elimina la confusión común entre «dibujar la forma del objeto» y «graficar una función».',
    contentW - 10
  ) as string[];
  doc.text(cavNote, marginX + 5, y + 12);

  // =========================================================================
  // PAGE 3: STEP-BY-STEP OPERATING MANUAL + 50-MIN LESSON PLAN + PWA/SITES
  // =========================================================================
  doc.addPage();
  addHeaderBand('Instructivo operativo y secuencia de clase', 'SECCIÓN 05');
  y = addSectionHeading('05', 'Instructivo operativo paso a paso', 28);

  const modules = [
    {
      tag: 'A · LABORATORIO Y COMPARADOR LIBRE',
      bullets: [
        'Control del grifo: pulsa directamente sobre la llave del grifo o usa Abrir grifo, +1s (paso a paso) y Reiniciar.',
        'Exploración interactiva: haz clic o arrastra sobre la gráfica para posicionar el agua en cualquier segundo y leer (t, h, V y rapidez dh/dt).',
        'Comparar dos recipientes: activa «Comparar dos», toca el recuadro Recipiente A (azul) o Recipiente B (ámbar) y selecciona cualquier forma del catálogo (incluidos tus recipientes guardados). Usa A/B para intercambiarlos o Azar para duelos.',
        'Ver guía completa: proyecta la curva completa antes de abrir el grifo; en modo comparación muestra las guías de ambos recipientes (A y B).',
      ],
    },
    {
      tag: 'B · RETOS INTERACTIVOS (28 DESAFÍOS EN 4 NIVELES)',
      bullets: [
        'Progresión: Nivel 1 (Fundamentos), Nivel 2 (Tramos y quiebres), Nivel 3 (Ilusiones y compuestas) y Nivel 4 (Duelo A vs. B).',
        'Comprobación en vivo: tras elegir una opción y pulsar «Comprobar y llenar», el grifo se abre automáticamente para demostrar la respuesta.',
        'Evidencia para clase: el progreso se guarda localmente. Abre «Resumen», anota nombre/grupo y captura pantalla para entregar en Classroom.',
      ],
    },
    {
      tag: 'C · CONSTRUCTOR Y GUARDADO LOCAL',
      bullets: [
        'Ajusta los 5 deslizadores de radio (de 0 a 20 cm) y alterna entre «Paredes rectas» o «Curvas suaves».',
        'Modo predicción: activa «Ocultar gráfica» para que el grupo bosqueje la curva en su cuaderno antes de abrir el grifo y revelarla.',
        'Guardar recipiente: asigna un nombre y pulsa Guardar. Se almacena localmente y queda disponible en la pestaña «Míos» del Laboratorio y del Comparador.',
      ],
    },
    {
      tag: 'D · INSTALACIÓN COMO APP (PWA) Y GOOGLE SITES',
      bullets: [
        'Instalación offline: abre el enlace directo en Chrome o Edge y pulsa «Instalar app» en la barra superior (en iPhone/iPad: Safari > Compartir > Agregar a inicio). Funciona sin internet conservando diseños y avances.',
        'Google Sites: entra a tu sitio, elige Insertar > Incorporar > Por URL, pega la dirección de la aplicación y ajusta el bloque al ancho completo.',
      ],
    },
  ];

  modules.forEach((mod) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(2, 132, 199);
    doc.text(mod.tag, marginX, y);
    y += 4.8;

    mod.bullets.forEach((b) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(`• ${b}`, contentW - 3) as string[];
      doc.text(lines, marginX + 2, y);
      y += lines.length * 4.2 + 1.4;
    });
    y += 2.8;
  });

  // 50-min Suggested NEM Lesson Plan Table
  y += 1;
  y = addSectionHeading('06', 'Secuencia didáctica sugerida (sesión de 50 minutos · NEM)', y);

  const tableRows = [
    ['Inicio (10 min)', 'Laboratorio (Comparar)', 'Comparar Cilindro ancho vs. Probeta con Ver guía completa; relacionar radio y pendiente.'],
    ['Desarrollo (20 min)', 'Constructor (Predicción)', 'Crear un recipiente compuesto con gráfica oculta; el grupo bosqueja y comprueba al abrir el grifo.'],
    ['Práctica (15 min)', 'Retos (Niveles 1 a 4)', 'Resolver desafíos en parejas incluyendo el Tubo inclinado y los duelos simultáneos del Nivel 4.'],
    ['Cierre (5 min)', 'Resumen de evidencia', 'Completar nombre y grupo, capturar evidencia de aciertos y concluir la regla dh/dt = Q/A(h).'],
  ];

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(marginX, y, contentW, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Momento', marginX + 3, y + 5);
  doc.text('Herramienta', marginX + 34, y + 5);
  doc.text('Actividad sugerida en clase', marginX + 76, y + 5);
  y += 7.5;

  tableRows.forEach(([m, tool, act]) => {
    const actLines = doc.splitTextToSize(act, contentW - 80) as string[];
    const rowH = Math.max(8, actLines.length * 4.1 + 3);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, rowH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(15, 23, 42);
    doc.text(m, marginX + 3, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(2, 132, 199);
    doc.text(tool, marginX + 34, y + 5);
    doc.setTextColor(51, 65, 85);
    doc.text(actLines, marginX + 76, y + 5);
    y += rowH;
  });

  // =========================================================================
  // PAGE 4: ILLUSTRATED CATALOG — LINEALES (10) & CURVA SIMPLE (10)
  // =========================================================================
  doc.addPage();
  addHeaderBand('Catálogo ilustrado · Familias 1 y 2', 'SECCIÓN 07');
  y = addSectionHeading('07', 'Catálogo ilustrado · Familia 1: Lineales (10 formas)', 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Todos mantienen área transversal constante (incluyendo el Tubo inclinado, el Serpentín y el Molde de rosca) = Gráfica recta.',
    marginX,
    y
  );
  y += 4;

  const plateH = contentW * (376 / 1040);
  doc.addImage(imgCatLineal, 'PNG', marginX, y, contentW, plateH);
  y += plateH + 10;

  y = addSectionHeading('08', 'Catálogo ilustrado · Familia 2: Curva simple (10 formas)', y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Variación continua no lineal: concavidad hacia abajo, hacia arriba, puntos de inflexión en S y perfiles ondulados.',
    marginX,
    y
  );
  y += 4;
  doc.addImage(imgCatCurva, 'PNG', marginX, y, contentW, plateH);

  // =========================================================================
  // PAGE 5: ILLUSTRATED CATALOG — POR TRAMOS (10) + REFERENCE TABLE
  // =========================================================================
  doc.addPage();
  addHeaderBand('Catálogo ilustrado · Familia 3 y referencia rápida', 'SECCIÓN 09');
  y = addSectionHeading('09', 'Catálogo ilustrado · Familia 3: Por tramos (10 formas)', 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Recipientes compuestos que combinan cilindros, conos y cuellos generando quiebres y cambios claros de pendiente.',
    marginX,
    y
  );
  y += 4;
  doc.addImage(imgCatTramos, 'PNG', marginX, y, contentW, plateH);
  y += plateH + 10;

  // Concise Quick-Reference Table for the 10 Piecewise Vessels
  y = addSectionHeading('10', 'Referencia rápida de interpretación · Recipientes por tramos', y);
  VESSELS.filter((v) => v.category === 'Por tramos').forEach((v, idx) => {
    const tbl = computeVesselTable(v);
    const tFill = getTotalFillTime(tbl, 100);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${idx + 1}. ${v.name}`, marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`${Math.round(tbl.totalVolume)} mL · ${tFill.toFixed(1)} s`, marginX + 44, y);

    doc.setTextColor(51, 65, 85);
    const sumLines = doc.splitTextToSize(v.graphSummary, contentW - 76) as string[];
    doc.text(sumLines, marginX + 74, y);
    y += Math.max(5.5, sumLines.length * 4 + 2);
  });

  // Consistent Executive Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageH - 14, pageW - marginX, pageH - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Llenado de Recipientes · Manual Ejecutivo de Uso (Matemáticas · Secundaria NEM)',
      marginX,
      pageH - 9
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 9, { align: 'right' });
  }

  doc.save('Manual-Ejecutivo-Llenado-de-Recipientes.pdf');
}
