import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  computeVesselTable,
  generateCurvePoints,
  getStateAtTime,
  getTotalFillTime,
} from '../math/vesselPhysics';
import { getVesselById } from '../math/vessels';
import {
  loadChallengeProgress,
  persistChallengeProgress,
} from '../storage/localStore';
import { VesselVisual } from './VesselVisual';
import { VesselThumbnail } from './VesselThumbnail';
import { HeightTimeGraph, MiniGraphSvg } from './HeightTimeGraph';

type ChallengeDirection = 'vessel-to-graph' | 'graph-to-vessel' | 'compare-race';
type DifficultyLevel = 1 | 2 | 3 | 4;

interface ChallengeItem {
  id: string;
  level: DifficultyLevel;
  direction: ChallengeDirection;
  prompt: string;
  targetVesselId: string;
  /** Used in vessel-to-graph & graph-to-vessel */
  optionVesselIds?: string[];
  /** Used in compare-race */
  compareVesselBId?: string;
  compareCorrectChoice?: 'A' | 'B' | 'TIE';
  compareExplanation?: string;
  /** When true, miniature graphs share the same time scale so slope differences are visible */
  sharedTimeAxis?: boolean;
  hint: string;
}

const CHALLENGES: ChallengeItem[] = [
  // =========================================================================
  // NIVEL 1 · FUNDAMENTOS (7 retos)
  // =========================================================================
  {
    id: 'l1-1',
    level: 1,
    direction: 'vessel-to-graph',
    prompt: 'Si abres el grifo con flujo constante, ¿qué gráfica describe la altura del agua en este cilindro ancho?',
    targetVesselId: 'cylinder-wide',
    optionVesselIds: ['cylinder-wide', 'inverted-cone', 'erlenmeyer', 'stepped'],
    hint: 'Observa si el ancho cambia o se mantiene igual de abajo hacia arriba.',
  },
  {
    id: 'l1-2',
    level: 1,
    direction: 'vessel-to-graph',
    prompt: 'Este vaso acampanado se ensancha conforme sube. ¿Cuál gráfica corresponde a su llenado?',
    targetVesselId: 'inverted-cone',
    optionVesselIds: ['erlenmeyer', 'inverted-cone', 'cylinder-wide', 'sphere'],
    hint: 'Al principio es angosto (sube rápido) y arriba es ancho (sube más despacio).',
  },
  {
    id: 'l1-3',
    level: 1,
    direction: 'vessel-to-graph',
    prompt: 'El matraz cónico tiene base ancha y boca estrecha. ¿Qué gráfica produce al llenarse?',
    targetVesselId: 'erlenmeyer',
    optionVesselIds: ['inverted-cone', 'cylinder-wide', 'erlenmeyer', 'hourglass'],
    hint: 'Cuando las paredes se cierran, el nivel sube cada vez más rápido.',
  },
  {
    id: 'l1-4',
    level: 1,
    direction: 'graph-to-vessel',
    prompt: 'Esta gráfica recta y muy inclinada se obtuvo con caudal constante. ¿Cuál recipiente la produjo?',
    targetVesselId: 'pipette',
    optionVesselIds: ['water-tank', 'pipette', 'inverted-cone', 'erlenmeyer'],
    sharedTimeAxis: true,
    hint: 'Una recta muy empinada corresponde a un recipiente de sección constante y muy angosta.',
  },
  {
    id: 'l1-5',
    level: 1,
    direction: 'vessel-to-graph',
    prompt: 'El tazón semiesférico se abre muy rápido en el fondo y casi queda vertical arriba. ¿Cuál es su gráfica?',
    targetVesselId: 'hemisphere-bowl',
    optionVesselIds: ['inverted-dome', 'hemisphere-bowl', 'cylinder-wide', 'volcano-cone'],
    hint: 'Arranca subiendo velozmente y se frena pronto formando una curva cóncava hacia abajo.',
  },
  {
    id: 'l1-6',
    level: 1,
    direction: 'graph-to-vessel',
    prompt: 'Observa esta curva: avanza casi acostada al inicio y se dispara bruscamente cerca de los 20 cm.',
    targetVesselId: 'inverted-dome',
    optionVesselIds: ['hemisphere-bowl', 'inverted-dome', 'trumpet-horn', 'soda-can'],
    hint: 'Para dispararse al final, el recipiente debe cerrarse con fuerza cerca de la boca.',
  },
  {
    id: 'l1-7',
    level: 1,
    direction: 'vessel-to-graph',
    prompt: 'Reto sorpresa: aunque este tubo está inclinado, su ancho horizontal no cambia. ¿Cuál es su gráfica?',
    targetVesselId: 'oblique-cylinder',
    optionVesselIds: ['inverted-cone', 'oblique-cylinder', 'erlenmeyer', 'wavy-amphora'],
    hint: 'Piensa en cada capa horizontal de agua: ¿cambia su área o mide siempre lo mismo?',
  },

  // =========================================================================
  // NIVEL 2 · TRAMOS Y QUIEBRES (7 retos)
  // =========================================================================
  {
    id: 'l2-1',
    level: 2,
    direction: 'vessel-to-graph',
    prompt: 'Analiza el cuerpo y el cuello de esta botella. ¿Cuál gráfica muestra correctamente su llenado?',
    targetVesselId: 'bottle',
    optionVesselIds: ['bottle', 'stepped', 'inverted-cone', 'goblet'],
    hint: 'Primero es un cilindro ancho (recta suave) y al final entra al cuello angosto (recta empinada).',
  },
  {
    id: 'l2-2',
    level: 2,
    direction: 'vessel-to-graph',
    prompt: 'Este tanque escalonado cambia bruscamente de ancho a la mitad. ¿Cuál es su gráfica?',
    targetVesselId: 'stepped',
    optionVesselIds: ['stepped-inverted', 'stepped', 'cylinder-wide', 'erlenmeyer'],
    hint: 'Empieza angosto (recta empinada) y luego se ensancha de golpe (recta más acostada).',
  },
  {
    id: 'l2-3',
    level: 2,
    direction: 'graph-to-vessel',
    prompt: 'Observa cómo la curva se frena hacia la mitad y luego vuelve a acelerarse. ¿Qué recipiente es?',
    targetVesselId: 'sphere',
    optionVesselIds: ['sphere', 'hourglass', 'hemisphere-bowl', 'bottle'],
    hint: 'Se frena donde el recipiente es más ancho (el centro) y acelera donde es más estrecho.',
  },
  {
    id: 'l2-4',
    level: 2,
    direction: 'vessel-to-graph',
    prompt: 'La torre tiene tres niveles cilíndricos cada vez más angostos. ¿Qué gráfica produce?',
    targetVesselId: 'three-tier-tower',
    optionVesselIds: ['three-tier-tower', 'stepped', 'dumbbell-vessel', 'inverted-cone'],
    hint: 'Debes ver tres segmentos rectos conectados por dos quiebres, cada vez más empinados.',
  },
  {
    id: 'l2-5',
    level: 2,
    direction: 'graph-to-vessel',
    prompt: 'La gráfica arranca con una recta suave y da un quiebre brusco hacia una recta muy inclinada a los 10 cm.',
    targetVesselId: 'stepped-inverted',
    optionVesselIds: ['stepped', 'stepped-inverted', 'goblet', 'funnel-cylinder'],
    hint: 'Un quiebre brusco entre dos rectas indica un escalón seco: ancho abajo y angosto arriba.',
  },
  {
    id: 'l2-6',
    level: 2,
    direction: 'vessel-to-graph',
    prompt: 'El embudo tiene boquilla delgada, cono que se abre y borde cilíndrico ancho arriba. ¿Cuál gráfica lo describe?',
    targetVesselId: 'funnel-cylinder',
    optionVesselIds: ['bottle', 'funnel-cylinder', 'three-tier-tower', 'trophy-chalice'],
    hint: 'Busca tres etapas: recta empinada abajo, curva que frena en medio y recta suave arriba.',
  },
  {
    id: 'l2-7',
    level: 2,
    direction: 'graph-to-vessel',
    prompt: 'La curva tiene un tramo inicial casi vertical y después se abre en una curva que se frena hasta los 20 cm.',
    targetVesselId: 'goblet',
    optionVesselIds: ['goblet', 'stepped', 'bottle', 'volcano-cone'],
    hint: 'Distingue si el segundo tramo es una recta constante (escalonado) o una curva que sigue ensanchándose (copa).',
  },

  // =========================================================================
  // NIVEL 3 · ILUSIONES Y FORMAS COMPUESTAS (7 retos)
  // =========================================================================
  {
    id: 'l3-1',
    level: 3,
    direction: 'vessel-to-graph',
    prompt: 'Esta mancuerna tiene dos cámaras anchas unidas por un mango estrecho en el centro. ¿Cuál es su gráfica?',
    targetVesselId: 'dumbbell-vessel',
    optionVesselIds: ['sphere', 'dumbbell-vessel', 'three-tier-tower', 'carafe-waisted'],
    hint: 'Dos rectas lentas en los extremos separadas por un salto recto casi vertical en medio.',
  },
  {
    id: 'l3-2',
    level: 3,
    direction: 'vessel-to-graph',
    prompt: 'Desafío de ilusión óptica: este tubo serpentín se curva de lado a lado, pero siempre mide lo mismo de ancho.',
    targetVesselId: 'serpentine-tube',
    optionVesselIds: ['wavy-amphora', 'serpentine-tube', 'hourglass', 'sphere'],
    hint: 'No te dejes engañar por el vaivén lateral: ¡lo único que importa es el ancho horizontal!',
  },
  {
    id: 'l3-3',
    level: 3,
    direction: 'graph-to-vessel',
    prompt: 'Identifica el recipiente cuya rapidez de llenado es máxima justo al pasar por los 10 cm de altura.',
    targetVesselId: 'hourglass',
    optionVesselIds: ['sphere', 'hourglass', 'wavy-amphora', 'bottle'],
    hint: 'Rapidez máxima en el centro significa que el recipiente es más estrecho justo a la mitad.',
  },
  {
    id: 'l3-4',
    level: 3,
    direction: 'vessel-to-graph',
    prompt: 'El trofeo combina pedestal cónico que se cierra, tallo recto y copa que se abre. ¿Qué gráfica produce?',
    targetVesselId: 'trophy-chalice',
    optionVesselIds: ['trophy-chalice', 'goblet', 'sphere', 'carafe-waisted'],
    hint: 'Acelera abajo, sigue recto empinado en el tallo y desacelera arriba.',
  },
  {
    id: 'l3-5',
    level: 3,
    direction: 'graph-to-vessel',
    prompt: 'La gráfica oscila suavemente: frena en los 5 cm, acelera hacia los 15 cm y vuelve a frenar en la boca.',
    targetVesselId: 'wavy-amphora',
    optionVesselIds: ['pear-flask', 'wavy-amphora', 'trophy-chalice', 'carafe-waisted'],
    hint: 'Busca un recipiente de curvas continuas con panza baja (5 cm) y cuello alto (15 cm).',
  },
  {
    id: 'l3-6',
    level: 3,
    direction: 'vessel-to-graph',
    prompt: 'Este molde de rosca tiene una columna sólida en el centro que no deja entrar agua. ¿Cuál es su gráfica?',
    targetVesselId: 'bundt-mold',
    optionVesselIds: ['bundt-mold', 'inverted-cone', 'sphere', 'stepped'],
    hint: 'Tanto el exterior como el núcleo central tienen radio constante de abajo hacia arriba.',
  },
  {
    id: 'l3-7',
    level: 3,
    direction: 'graph-to-vessel',
    prompt: 'Observa los cuatro segmentos rectos: lento, rápido, lento y muy rápido al final. ¿Qué recipiente los genera?',
    targetVesselId: 'carafe-waisted',
    optionVesselIds: ['dumbbell-vessel', 'three-tier-tower', 'carafe-waisted', 'bottle'],
    hint: 'Cuenta las secciones: base ancha, cintura angosta, cuerpo ancho y boca muy estrecha.',
  },

  // =========================================================================
  // NIVEL 4 · DUELO DE RECIPIENTES (7 retos de comparación en vivo)
  // =========================================================================
  {
    id: 'l4-1',
    level: 4,
    direction: 'compare-race',
    prompt: 'Ambos recipientes tienen el mismo radio exterior (5.4 cm), pero B tiene un núcleo sólido central. Con el mismo grifo, ¿cuál se llena primero?',
    targetVesselId: 'cylinder-wide',
    compareVesselBId: 'bundt-mold',
    compareCorrectChoice: 'B',
    compareExplanation:
      'El núcleo sólido central ocupa espacio y reduce el volumen de agua necesario para llegar a 20 cm. Por eso el molde de rosca (B) se llena antes y su recta es más empinada.',
    hint: 'Piensa cuál de los dos necesita menos mililitros de agua para alcanzar los 20 cm.',
  },
  {
    id: 'l4-2',
    level: 4,
    direction: 'compare-race',
    prompt: 'Si abrimos el mismo grifo en el Tanque escalonado (A) y el Escalonado invertido (B), ¿cuál alcanza primero los 10 cm de altura?',
    targetVesselId: 'stepped',
    compareVesselBId: 'stepped-inverted',
    compareCorrectChoice: 'A',
    compareExplanation:
      'En los primeros 10 cm, el tanque A es angosto (r = 2.6 cm) y sube rapidísimo, mientras que B es muy ancho (r = 5.6 cm) y tarda mucho más en llegar a la mitad.',
    hint: 'Compara el ancho de ambos únicamente en la mitad inferior (de 0 a 10 cm).',
  },
  {
    id: 'l4-3',
    level: 4,
    direction: 'compare-race',
    prompt: 'Con el mismo caudal constante, ¿cuál de estos dos recipientes tarda MENOS tiempo en llenarse por completo hasta los 20 cm?',
    targetVesselId: 'inverted-cone',
    compareVesselBId: 'erlenmeyer',
    compareCorrectChoice: 'TIE',
    compareExplanation:
      '¡Empate perfecto! Uno es exactamente el otro volteado de cabeza, así que tienen el mismo volumen total (~1,120 mL). Sus curvas tienen concavidad opuesta, pero ambos llegan a 20 cm exactamente al mismo segundo.',
    hint: '¿Cambia el volumen total de un cono truncado cuando lo pones boca abajo?',
  },
  {
    id: 'l4-4',
    level: 4,
    direction: 'compare-race',
    prompt: 'Al pasar exactamente por la mitad (h = 10 cm), ¿cuál de los dos sube con MAYOR rapidez instantánea (Δh / Δt)?',
    targetVesselId: 'sphere',
    compareVesselBId: 'hourglass',
    compareCorrectChoice: 'B',
    compareExplanation:
      'A los 10 cm, la esfera (A) está en su punto más ancho (rapidez mínima), mientras que el reloj de arena (B) está en su cintura estrecha (rapidez máxima).',
    hint: 'A menor ancho en una altura específica, mayor rapidez de ascenso en ese instante.',
  },
  {
    id: 'l4-5',
    level: 4,
    direction: 'compare-race',
    prompt: 'Compara la Campana de trompeta (A) y la Chimenea volcánica (B). ¿Cuál tiene mayor rapidez durante los primeros 4 cm?',
    targetVesselId: 'trumpet-horn',
    compareVesselBId: 'volcano-cone',
    compareCorrectChoice: 'A',
    compareExplanation:
      'La trompeta (A) nace con una base diminuta (r = 1.55 cm), así que el agua se dispara desde el segundo cero; el volcán (B) empieza con una base enorme (r = 6.1 cm) y sube muy despacio al inicio.',
    hint: 'Observa cuál de los dos es más delgado cerca del fondo (0 a 4 cm).',
  },
  {
    id: 'l4-6',
    level: 4,
    direction: 'compare-race',
    prompt: 'Dos sorpresas de Cavalieri: Tubo inclinado (A, r = 2.9 cm) vs. Tubo serpentín (B, r = 2.55 cm). ¿Cuál tiene una recta MÁS empinada?',
    targetVesselId: 'oblique-cylinder',
    compareVesselBId: 'serpentine-tube',
    compareCorrectChoice: 'B',
    compareExplanation:
      'Ambos generan líneas rectas exactas porque su sección horizontal es constante, pero el serpentín (B) tiene menor radio (2.55 cm vs 2.9 cm), así que su pendiente es mayor y se llena primero.',
    hint: 'Ambos son lineales; basta comparar cuál tiene el radio horizontal más pequeño.',
  },
  {
    id: 'l4-7',
    level: 4,
    direction: 'compare-race',
    prompt: 'Duelo final: Tazón semiesférico (A) vs. Cúpula invertida (B). Al llenarlos con el mismo grifo, ¿cuál termina antes?',
    targetVesselId: 'hemisphere-bowl',
    compareVesselBId: 'inverted-dome',
    compareCorrectChoice: 'TIE',
    compareExplanation:
      '¡Otro empate geométrico! La cúpula (B) es exactamente el tazón (A) invertido verticalmente, por lo que almacenan el mismo volumen exacto y terminan en el mismo instante, aunque con gráficas espejo.',
    hint: 'Compara la simetría vertical entre ambas formas: ¿almacenan distinto o igual volumen?',
  },
];

const LEVEL_INFO: Record<DifficultyLevel, { title: string; subtitle: string }> = {
  1: { title: 'Nivel 1 · Fundamentos', subtitle: 'Rectas, curvas simples y Cavalieri' },
  2: { title: 'Nivel 2 · Tramos', subtitle: 'Botella, escalonados, torre y embudo' },
  3: { title: 'Nivel 3 · Maestría', subtitle: 'Ilusiones ópticas y formas compuestas' },
  4: { title: 'Nivel 4 · Duelo A vs. B', subtitle: 'Compara dos recipientes al mismo tiempo' },
};

const DEMO_FLOW_RATE = 135;

export const ChallengesView: React.FC = () => {
  const initialStored = useMemo(() => loadChallengeProgress(), []);

  const [level, setLevel] = useState<DifficultyLevel>(1);
  const [questionIdx, setQuestionIdx] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);

  const [verifyTime, setVerifyTime] = useState<number>(0);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const [resultsById, setResultsById] = useState<Record<string, boolean>>(initialStored.resultsById);
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [studentName, setStudentName] = useState<string>(initialStored.studentName);
  const [studentGroup, setStudentGroup] = useState<string>(initialStored.studentGroup);

  // Persist challenge progress locally on every change
  useEffect(() => {
    persistChallengeProgress({
      resultsById,
      studentName,
      studentGroup,
    });
  }, [resultsById, studentName, studentGroup]);

  const levelQuestions = useMemo(
    () => CHALLENGES.filter((c) => c.level === level),
    [level]
  );

  const currentChallenge = levelQuestions[questionIdx] ?? levelQuestions[0];
  const isCompareRace = currentChallenge.direction === 'compare-race';

  const targetVessel = useMemo(
    () => getVesselById(currentChallenge.targetVesselId),
    [currentChallenge.targetVesselId]
  );
  const compareVesselB = useMemo(
    () => (currentChallenge.compareVesselBId ? getVesselById(currentChallenge.compareVesselBId) : null),
    [currentChallenge.compareVesselBId]
  );

  const targetTable = useMemo(() => computeVesselTable(targetVessel), [targetVessel]);
  const compareTableB = useMemo(
    () => (compareVesselB ? computeVesselTable(compareVesselB) : null),
    [compareVesselB]
  );

  const targetTotalTime = getTotalFillTime(targetTable, DEMO_FLOW_RATE);
  const compareTotalTimeB = compareTableB ? getTotalFillTime(compareTableB, DEMO_FLOW_RATE) : 0;
  const maxVerifyTime = isCompareRace
    ? Math.max(targetTotalTime, compareTotalTimeB)
    : targetTotalTime;

  const optionCurves = useMemo(() => {
    const ids = currentChallenge.optionVesselIds ?? [];
    const entries = ids.map((vid) => {
      const v = getVesselById(vid);
      const tbl = computeVesselTable(v);
      const tMax = getTotalFillTime(tbl, 100);
      const pts = generateCurvePoints(v, tbl, 100, tMax, 80);
      return { id: vid, vessel: v, tMax, pts };
    });

    const sharedMaxT = entries.length > 0 ? Math.max(...entries.map((e) => e.tMax)) : 10;
    return entries.map((e) => ({
      ...e,
      displayMaxT: currentChallenge.sharedTimeAxis ? sharedMaxT : e.tMax,
    }));
  }, [currentChallenge]);

  const lastFrameRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isVerifying) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (ts: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = ts;
      const dt = Math.min(0.08, (ts - lastFrameRef.current) / 1000);
      lastFrameRef.current = ts;

      setVerifyTime((prev) => {
        const next = prev + dt * 1.45;
        if (next >= maxVerifyTime) {
          setIsVerifying(false);
          return maxVerifyTime;
        }
        return next;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isVerifying, maxVerifyTime]);

  const resetQuestionState = () => {
    setSelectedOption(null);
    setSubmitted(false);
    setShowHint(false);
    setVerifyTime(0);
    setIsVerifying(false);
  };

  const handleSelectLevel = (lvl: DifficultyLevel) => {
    setLevel(lvl);
    setQuestionIdx(0);
    setShowSummary(false);
    resetQuestionState();
  };

  const expectedAnswerKey = isCompareRace
    ? currentChallenge.compareCorrectChoice ?? 'A'
    : currentChallenge.targetVesselId;

  const handleSubmit = () => {
    if (!selectedOption || submitted) return;
    const isCorrect = selectedOption === expectedAnswerKey;
    setSubmitted(true);
    setVerifyTime(0);
    setIsVerifying(true);
    setResultsById((prev) => ({
      ...prev,
      [currentChallenge.id]: prev[currentChallenge.id] ?? isCorrect,
    }));
  };

  const handleNext = () => {
    if (questionIdx + 1 < levelQuestions.length) {
      setQuestionIdx((i) => i + 1);
      resetQuestionState();
    } else if (level < 4) {
      setLevel((l) => (l + 1) as DifficultyLevel);
      setQuestionIdx(0);
      resetQuestionState();
    } else {
      setShowSummary(true);
    }
  };

  const handleReplayVerification = () => {
    setVerifyTime(0);
    setIsVerifying(true);
  };

  const answeredCount = Object.keys(resultsById).length;
  const correctCount = Object.values(resultsById).filter(Boolean).length;
  const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  const isCorrectCurrent = submitted && selectedOption === expectedAnswerKey;
  const verifyStateA = getStateAtTime(targetVessel, targetTable, verifyTime, DEMO_FLOW_RATE);
  const verifyStateB =
    compareVesselB && compareTableB
      ? getStateAtTime(compareVesselB, compareTableB, verifyTime, DEMO_FLOW_RATE)
      : null;

  if (showSummary) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Evidencia de resultados · Llenado de Recipientes
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Tu progreso se guarda automáticamente en este dispositivo. Completa tus datos para capturar evidencia.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSummary(false)}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Volver a los retos
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="student-name" className="block text-xs font-medium text-slate-600 mb-1">
              Nombre del estudiante
            </label>
            <input
              id="student-name"
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Ej. Sofía Hernández López"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div>
            <label htmlFor="student-group" className="block text-xs font-medium text-slate-600 mb-1">
              Grado y grupo
            </label>
            <input
              id="student-group"
              type="text"
              value={studentGroup}
              onChange={(e) => setStudentGroup(e.target.value)}
              placeholder="Ej. 3.° B · Secundaria"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-4 py-5 border-y border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Retos completados</div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {answeredCount} / {CHALLENGES.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Aciertos al primer intento</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {correctCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Precisión</div>
            <div className="mt-1 font-mono text-2xl font-bold text-sky-700 tabular-nums">
              {accuracyPct}%
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          {([1, 2, 3, 4] as DifficultyLevel[]).map((lvl) => {
            const qs = CHALLENGES.filter((c) => c.level === lvl);
            const done = qs.filter((c) => resultsById[c.id] !== undefined).length;
            const ok = qs.filter((c) => resultsById[c.id] === true).length;
            return (
              <div
                key={lvl}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-slate-100 last:border-b-0 text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900">{LEVEL_INFO[lvl].title}</span>
                  <span className="ml-2 text-xs text-slate-500">{LEVEL_INFO[lvl].subtitle}</span>
                </div>
                <div className="font-mono text-xs text-slate-700 tabular-nums">
                  {ok} aciertos · {done}/{qs.length} resueltos
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 text-xs text-slate-500">
          <span>
            {studentName ? `${studentName}` : 'Estudiante sin nombre'}
            {studentGroup ? ` · ${studentGroup}` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setResultsById({});
              setLevel(1);
              setQuestionIdx(0);
              setShowSummary(false);
              resetQuestionState();
            }}
            className="text-slate-600 hover:text-slate-900 underline underline-offset-2"
          >
            Reiniciar todos los retos
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Level Selector & Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {([1, 2, 3, 4] as DifficultyLevel[]).map((lvl) => {
            const qs = CHALLENGES.filter((c) => c.level === lvl);
            const done = qs.filter((c) => resultsById[c.id] !== undefined).length;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => handleSelectLevel(lvl)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  level === lvl
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {LEVEL_INFO[lvl].title}{' '}
                <span className="font-mono text-[11px] text-slate-400">
                  ({done}/{qs.length})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Aciertos: <strong className="text-slate-900">{correctCount}</strong>/{answeredCount}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Reto {questionIdx + 1} de {levelQuestions.length}
          </span>
          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Resumen ({answeredCount}/{CHALLENGES.length})
          </button>
        </div>
      </div>

      {/* Main Challenge Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Stimulus + Live Proof Simulator */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="text-xs text-slate-500">
            {currentChallenge.direction === 'vessel-to-graph'
              ? 'Recipiente → Gráfica'
              : currentChallenge.direction === 'graph-to-vessel'
              ? 'Gráfica → Recipiente'
              : 'Duelo de comparación · A vs. B'}
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{LEVEL_INFO[level].subtitle}</span>
          </div>

          <h2 className="mt-2 text-lg font-bold text-slate-900 leading-snug">
            {currentChallenge.prompt}
          </h2>

          <div className="mt-5 flex flex-col items-center justify-center">
            {isCompareRace && compareVesselB && compareTableB && verifyStateB ? (
              <div className="w-full space-y-4">
                <div className="grid grid-cols-2 gap-2 items-end">
                  <VesselVisual
                    vessel={targetVessel}
                    currentHeight={submitted ? verifyStateA.h : 0}
                    isFlowing={submitted && isVerifying && verifyTime < targetTotalTime - 0.01}
                    flowRate={DEMO_FLOW_RATE}
                    compact
                    accent="sky"
                    label={`A · ${targetVessel.shortName}`}
                    showMilestones={false}
                  />
                  <VesselVisual
                    vessel={compareVesselB}
                    currentHeight={submitted ? verifyStateB.h : 0}
                    isFlowing={submitted && isVerifying && verifyTime < compareTotalTimeB - 0.01}
                    flowRate={DEMO_FLOW_RATE}
                    compact
                    accent="amber"
                    label={`B · ${compareVesselB.shortName}`}
                    showMilestones={false}
                  />
                </div>
                {submitted && (
                  <>
                    <HeightTimeGraph
                      vesselA={targetVessel}
                      tableA={targetTable}
                      vesselB={compareVesselB}
                      tableB={compareTableB}
                      currentTime={verifyTime}
                      flowRate={DEMO_FLOW_RATE}
                      showSlopeTriangle={false}
                    />
                    <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                      <span className="font-mono tabular-nums">
                        A: {targetTotalTime.toFixed(1)}s · B: {compareTotalTimeB.toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        onClick={handleReplayVerification}
                        className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Repetir duelo
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : submitted ? (
              <div className="w-full space-y-3">
                <div className="grid grid-cols-2 gap-2 items-center">
                  <VesselVisual
                    vessel={targetVessel}
                    currentHeight={verifyStateA.h}
                    isFlowing={isVerifying}
                    flowRate={DEMO_FLOW_RATE}
                    compact
                    showMilestones={false}
                  />
                  <div className="w-full">
                    <HeightTimeGraph
                      vesselA={targetVessel}
                      tableA={targetTable}
                      currentTime={verifyTime}
                      flowRate={DEMO_FLOW_RATE}
                      showSlopeTriangle={false}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span>Comprobación en vivo: {targetVessel.name}</span>
                  <button
                    type="button"
                    onClick={handleReplayVerification}
                    className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Repetir llenado
                  </button>
                </div>
              </div>
            ) : currentChallenge.direction === 'vessel-to-graph' ? (
              <div className="w-full max-w-[240px]">
                <VesselVisual
                  vessel={targetVessel}
                  currentHeight={0}
                  isFlowing={false}
                  flowRate={100}
                  compact
                  showMilestones={false}
                />
              </div>
            ) : (
              <div className="w-full">
                <HeightTimeGraph
                  vesselA={targetVessel}
                  tableA={targetTable}
                  currentTime={targetTotalTime}
                  flowRate={DEMO_FLOW_RATE}
                  showSlopeTriangle={false}
                />
              </div>
            )}
          </div>

          {/* Optional Hint */}
          {!submitted && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              {showHint ? (
                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-800">Pista: </strong>
                  {currentChallenge.hint}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2"
                >
                  Necesito una pista
                </button>
              )}
            </div>
          )}
        </section>

        {/* RIGHT: Selectable Options + Feedback */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">
              {currentChallenge.direction === 'vessel-to-graph'
                ? 'Selecciona la gráfica correcta'
                : currentChallenge.direction === 'graph-to-vessel'
                ? 'Selecciona el recipiente correcto'
                : 'Elige tu predicción antes de abrir ambos grifos'}
            </h3>
            <span className="text-xs text-slate-500">
              {isCompareRace ? '3 opciones' : '4 opciones'}
            </span>
          </div>

          {isCompareRace && compareVesselB ? (
            <div className="space-y-3">
              {(
                [
                  {
                    key: 'A',
                    title: `Recipiente A · ${targetVessel.name}`,
                    subtitle: 'Línea azul continua',
                    vessel: targetVessel,
                  },
                  {
                    key: 'B',
                    title: `Recipiente B · ${compareVesselB.name}`,
                    subtitle: 'Línea ámbar discontinua',
                    vessel: compareVesselB,
                  },
                  {
                    key: 'TIE',
                    title: 'Empate exacto · Ambos al mismo tiempo / igual',
                    subtitle: 'Mismo resultado al finalizar',
                    vessel: null,
                  },
                ] as const
              ).map((choice) => {
                const isSelected = selectedOption === choice.key;
                const isTrue = choice.key === expectedAnswerKey;

                let cardClasses = 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50';
                if (submitted) {
                  if (isTrue) cardClasses = 'border-emerald-500 bg-emerald-50/50';
                  else if (isSelected) cardClasses = 'border-rose-400 bg-rose-50/50';
                  else cardClasses = 'border-slate-200 bg-white opacity-60';
                } else if (isSelected) {
                  cardClasses = 'border-sky-600 bg-sky-50/60 ring-1 ring-sky-600';
                }

                return (
                  <button
                    key={choice.key}
                    type="button"
                    disabled={submitted}
                    onClick={() => setSelectedOption(choice.key)}
                    className={`w-full p-4 rounded-xl border text-left transition-colors flex items-center justify-between gap-4 ${cardClasses}`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {choice.vessel ? (
                        <VesselThumbnail vessel={choice.vessel} active={isSelected || (submitted && isTrue)} size={48} />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center font-mono text-sm font-bold text-slate-600 shrink-0">
                          A = B
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{choice.title}</div>
                        <div className="text-xs text-slate-500">{choice.subtitle}</div>
                      </div>
                    </div>

                    {submitted && isTrue && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        Correcta
                      </span>
                    )}
                    {submitted && isSelected && !isTrue && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 shrink-0">
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        Tu elección
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {optionCurves.map((opt, index) => {
                const letter = ['A', 'B', 'C', 'D'][index];
                const isSelected = selectedOption === opt.id;
                const isTrueAnswer = opt.id === currentChallenge.targetVesselId;

                let cardClasses = 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50';
                let graphHighlight: 'default' | 'correct' | 'wrong' | 'selected' = 'default';

                if (submitted) {
                  if (isTrueAnswer) {
                    cardClasses = 'border-emerald-500 bg-emerald-50/50';
                    graphHighlight = 'correct';
                  } else if (isSelected && !isTrueAnswer) {
                    cardClasses = 'border-rose-400 bg-rose-50/50';
                    graphHighlight = 'wrong';
                  } else {
                    cardClasses = 'border-slate-200 bg-white opacity-60';
                  }
                } else if (isSelected) {
                  cardClasses = 'border-sky-600 bg-sky-50/60 ring-1 ring-sky-600';
                  graphHighlight = 'selected';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitted}
                    onClick={() => setSelectedOption(opt.id)}
                    className={`p-4 rounded-xl border text-left transition-colors flex flex-col items-center gap-2 ${cardClasses}`}
                  >
                    <div className="w-full flex items-center justify-between text-xs font-semibold text-slate-600">
                      <span>Opción {letter}</span>
                      {submitted && isTrueAnswer && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Correcta
                        </span>
                      )}
                      {submitted && isSelected && !isTrueAnswer && (
                        <span className="inline-flex items-center gap-1 text-rose-700">
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          Tu elección
                        </span>
                      )}
                    </div>

                    {currentChallenge.direction === 'vessel-to-graph' ? (
                      <MiniGraphSvg
                        points={opt.pts}
                        maxT={opt.displayMaxT}
                        highlight={graphHighlight}
                      />
                    ) : (
                      <div className="py-2 flex flex-col items-center gap-1.5">
                        <VesselThumbnail
                          vessel={opt.vessel}
                          active={isSelected || (submitted && isTrueAnswer)}
                          size={74}
                        />
                        <span className="text-xs font-medium text-slate-800">{opt.vessel.name}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Action / Feedback Bar */}
          <div className="mt-5 pt-5 border-t border-slate-100">
            {!submitted ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  {isCompareRace
                    ? 'Al comprobar se abrirán ambos grifos simultáneamente para ver quién gana.'
                    : 'Al comprobar se abrirá el grifo para verificar tu respuesta en vivo.'}
                </span>
                <button
                  type="button"
                  disabled={!selectedOption}
                  onClick={handleSubmit}
                  className="py-2.5 px-5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Droplets className="w-4 h-4" aria-hidden="true" />
                  Comprobar y llenar
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`p-4 rounded-lg border ${
                    isCorrectCurrent
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50/70 border-rose-200 text-rose-950'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-bold">
                    {isCorrectCurrent ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Respuesta correcta</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
                        <span>No coincide — observa la comprobación en vivo</span>
                      </>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                    {isCompareRace ? (
                      currentChallenge.compareExplanation
                    ) : (
                      <>
                        <strong className="text-slate-900">{targetVessel.name}: </strong>
                        {targetVessel.explanation}
                      </>
                    )}
                  </p>
                </div>

                {/* Quick question jump dots + Next button */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    {levelQuestions.map((q, idx) => {
                      const status = resultsById[q.id];
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            setQuestionIdx(idx);
                            resetQuestionState();
                          }}
                          title={`Ir al reto ${idx + 1}`}
                          className={`w-7 h-7 rounded-md font-mono text-xs font-medium border transition-colors ${
                            idx === questionIdx
                              ? 'border-sky-600 bg-sky-50 text-sky-900'
                              : status === true
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : status === false
                              ? 'border-rose-200 bg-rose-50 text-rose-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleNext}
                    className="py-2.5 px-5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    {questionIdx + 1 < levelQuestions.length ? (
                      <>
                        Siguiente reto
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    ) : level < 4 ? (
                      <>
                        Pasar al Nivel {level + 1}
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        Ver resumen de evidencia
                        <Award className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
