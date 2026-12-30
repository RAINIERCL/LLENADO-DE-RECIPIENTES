/**
 * Curated real-world vessel material palette + pure hex shading helpers
 * for 3D cylindrical glass/ceramic rendering without external dependencies.
 */

export interface VesselColorOption {
  id: string;
  label: string;
  hex: string;
}

export const VESSEL_COLOR_PALETTE: VesselColorOption[] = [
  { id: 'terracota', label: 'Terracota', hex: '#d97757' },
  { id: 'esmeralda', label: 'Esmeralda', hex: '#10b981' },
  { id: 'cobalto', label: 'Cobalto', hex: '#3b82f6' },
  { id: 'ambar', label: 'Ámbar', hex: '#eab308' },
  { id: 'coral', label: 'Coral', hex: '#f43f5e' },
  { id: 'turquesa', label: 'Turquesa', hex: '#0d9488' },
  { id: 'amatista', label: 'Amatista', hex: '#8b5cf6' },
  { id: 'naranja', label: 'Naranja', hex: '#f97316' },
  { id: 'lima', label: 'Lima', hex: '#84cc16' },
  { id: 'acero', label: 'Acero', hex: '#64748b' },
];

export const DEFAULT_VESSEL_COLOR = '#0d9488';

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return [13, 148, 136]; // fallback teal
  }
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Mixes a hex color with white (amount > 0) or black (amount < 0) to generate
 * realistic 3D cylindrical shading stops (highlight, midtone, shadow, deep rim).
 */
export function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) {
    return rgbToHex(
      r + (255 - r) * amount,
      g + (255 - g) * amount,
      b + (255 - b) * amount
    );
  }
  const factor = 1 + amount;
  return rgbToHex(r * factor, g * factor, b * factor);
}
