export interface ChallengeAttempt {
  challengeId: string;
  level: 1 | 2 | 3;
  correct: boolean;
  attempts: number;
  answeredAt: string;
}

export interface StudentProgress {
  studentName: string;
  studentGroup: string;
  exploredVesselIds: string[];
  usedCompareMode: boolean;
  customVesselsTested: number;
  attemptsByChallenge: Record<string, ChallengeAttempt>;
  sessionStartedAt: string;
}

const STORAGE_KEY = 'hidrografica_progress_v1';

export function createInitialProgress(): StudentProgress {
  return {
    studentName: '',
    studentGroup: '',
    exploredVesselIds: ['cylinder'],
    usedCompareMode: false,
    customVesselsTested: 0,
    attemptsByChallenge: {},
    sessionStartedAt: new Date().toISOString(),
  };
}

export function loadProgress(): StudentProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<StudentProgress>;
    return {
      ...createInitialProgress(),
      ...parsed,
      exploredVesselIds: Array.isArray(parsed.exploredVesselIds)
        ? parsed.exploredVesselIds
        : ['cylinder'],
      attemptsByChallenge:
        parsed.attemptsByChallenge && typeof parsed.attemptsByChallenge === 'object'
          ? parsed.attemptsByChallenge
          : {},
    };
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(progress: StudentProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or sandbox restrictions inside restricted iframes
  }
}

export function computeVerificationCode(progress: StudentProgress): string {
  const solvedCount = Object.values(progress.attemptsByChallenge).filter((a) => a.correct).length;
  const totalCount = Object.keys(progress.attemptsByChallenge).length;
  const seed = `${progress.studentName}|${progress.studentGroup}|${solvedCount}|${totalCount}|${progress.exploredVesselIds.length}|${progress.customVesselsTested}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `HG-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}
