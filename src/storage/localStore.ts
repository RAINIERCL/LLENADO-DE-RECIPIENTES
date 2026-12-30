import { VesselProfile, buildCustomVessel } from '../math/vesselPhysics';

export type RadiiTuple = [number, number, number, number, number];

export interface SavedCustomVessel {
  id: string;
  name: string;
  radii: number[];
  heights?: number[];
  color?: string;
  smooth: boolean;
  source?: 'manual' | 'photo';
  createdAt: number;
}

export interface ChallengeProgressData {
  resultsById: Record<string, boolean>;
  studentName: string;
  studentGroup: string;
}

const KEYS = {
  CUSTOM_VESSELS: 'llenado_recipientes_custom_v1',
  CHALLENGE_PROGRESS: 'llenado_recipientes_challenges_v1',
  LAB_PREFS: 'llenado_recipientes_lab_prefs_v1',
} as const;

export interface LabPrefs {
  vesselIdA: string;
  vesselIdB: string;
  compareMode: boolean;
  flowRateId: 'slow' | 'normal' | 'fast';
}

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSet<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Gracefully ignore storage quota / private-mode iframe restrictions
  }
}

export function loadSavedCustomVessels(): SavedCustomVessel[] {
  const list = safeGet<SavedCustomVessel[]>(KEYS.CUSTOM_VESSELS, []);
  return Array.isArray(list) ? list : [];
}

export function persistSavedCustomVessels(vessels: SavedCustomVessel[]): void {
  safeSet(KEYS.CUSTOM_VESSELS, vessels);
}

/**
 * Converts a saved local custom vessel record into a full mathematically playable VesselProfile.
 */
export function savedCustomToProfile(item: SavedCustomVessel): VesselProfile {
  const base = buildCustomVessel(item.radii, item.smooth, item.heights, item.color);
  return {
    ...base,
    id: item.id,
    name: item.name,
    shortName: item.name.length > 14 ? `${item.name.slice(0, 13)}…` : item.name,
    category: 'Por tramos',
  };
}

export function loadChallengeProgress(): ChallengeProgressData {
  return safeGet<ChallengeProgressData>(KEYS.CHALLENGE_PROGRESS, {
    resultsById: {},
    studentName: '',
    studentGroup: '',
  });
}

export function persistChallengeProgress(data: ChallengeProgressData): void {
  safeSet(KEYS.CHALLENGE_PROGRESS, data);
}

export function loadLabPrefs(): LabPrefs {
  return safeGet<LabPrefs>(KEYS.LAB_PREFS, {
    vesselIdA: 'bottle',
    vesselIdB: 'inverted-cone',
    compareMode: false,
    flowRateId: 'normal',
  });
}

export function persistLabPrefs(prefs: LabPrefs): void {
  safeSet(KEYS.LAB_PREFS, prefs);
}
