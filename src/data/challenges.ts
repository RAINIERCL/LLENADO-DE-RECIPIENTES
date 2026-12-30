export type ChallengeDirection = 'vessel-to-graph' | 'graph-to-vessel';

export interface ChallengeItem {
  id: string;
  level: 1 | 2 | 3;
  levelTitle: string;
  direction: ChallengeDirection;
  prompt: string;
  targetVesselId: string;
  optionVesselIds: string[];
  hint: string;
  explanation: string;
}

export const LEVEL_META: Record<
  1 | 2 | 3,
  { title: string; subtitle: string; badgeText: string }
> = {
  1: {
    title: 'Nivel 1 · Rectas y pendientes',
    subtitle: 'Identifica recipientes de sección uniforme y compara la inclinación de sus rectas.',
    badgeText: 'Variación lineal',
  },
  2: {
    title: 'Nivel 2 · Curvas y rapidez de cambio',
    subtitle: 'Distingue cuándo la altura acelera, frena o cambia de curvatura.',
    badgeText: 'Variación no lineal',
  },
  3: {
    title: 'Nivel 3 · Recipientes compuestos',
    subtitle: 'Analiza cambios de tramo, cuellos angostos, cinturas y puntos de inflexión.',
    badgeText: 'Gráficas por tramos',
  },
};

export const CHALLENGES: ChallengeItem[] = [
  // NIVEL 1: Rectas y pendientes (4 retos)
  {
    id: 'n1-1',
    level: 1,
    levelTitle: 'Rectas y pendientes',
    direction: 'vessel-to-graph',
    prompt: '¿Qué gráfica representa el llenado a flujo constante de este cilindro estándar?',
    targetVesselId: 'cylinder',
    optionVesselIds: ['cylinder', 'inverted-cone', 'erlenmeyer', 'stepped'],
    hint: 'Observa si el ancho del recipiente cambia o permanece igual de abajo hacia arriba.',
    explanation:
      'Al tener el mismo radio en toda su altura, el nivel sube siempre los mismos centímetros por segundo: la gráfica es una línea recta.',
  },
  {
    id: 'n1-2',
    level: 1,
    levelTitle: 'Rectas y pendientes',
    direction: 'graph-to-vessel',
    prompt: 'Esta gráfica muestra una recta muy empinada que llega a 20 cm en pocos segundos. ¿A qué recipiente corresponde?',
    targetVesselId: 'narrow-cylinder',
    optionVesselIds: ['wide-cylinder', 'cylinder', 'narrow-cylinder', 'erlenmeyer'],
    hint: 'Una recta indica ancho constante, y una gran inclinación significa que se llena muy rápido.',
    explanation:
      'La probeta angosta tiene sección uniforme (recta) y radio pequeño, por lo que alcanza la altura máxima mucho más rápido que un cilindro ancho.',
  },
  {
    id: 'n1-3',
    level: 1,
    levelTitle: 'Rectas y pendientes',
    direction: 'vessel-to-graph',
    prompt: 'Se llena un vaso ancho con el mismo caudal. ¿Cuál gráfica corresponde (nota la escala del eje horizontal)?',
    targetVesselId: 'wide-cylinder',
    optionVesselIds: ['narrow-cylinder', 'wide-cylinder', 'inverted-cone', 'bottle'],
    hint: 'Busca una línea recta con menor inclinación y mayor tiempo total de llenado.',
    explanation:
      'El vaso ancho mantiene una razón de cambio constante (recta), pero al requerir más agua por cada centímetro de altura, su pendiente es suave.',
  },
  {
    id: 'n1-4',
    level: 1,
    levelTitle: 'Rectas y pendientes',
    direction: 'graph-to-vessel',
    prompt: 'Observa los dos tramos rectos con un quiebre justo a la mitad de la altura (10 cm). ¿Qué recipiente la produce?',
    targetVesselId: 'stepped',
    optionVesselIds: ['cylinder', 'stepped', 'inverted-cone', 'sphere'],
    hint: 'Dos tramos rectos implican dos secciones cilíndricas de distinto grosor.',
    explanation:
      'El tanque escalonado es ancho abajo (recta suave hasta 10 cm) y angosto arriba (recta más empinada de 10 a 20 cm).',
  },

  // NIVEL 2: Curvas y rapidez de cambio (4 retos)
  {
    id: 'n2-1',
    level: 2,
    levelTitle: 'Curvas y rapidez de cambio',
    direction: 'vessel-to-graph',
    prompt: 'El cono invertido comienza angosto y se ensancha hacia la boca. ¿Cuál es su gráfica de llenado?',
    targetVesselId: 'inverted-cone',
    optionVesselIds: ['erlenmeyer', 'cylinder', 'inverted-cone', 'sphere'],
    hint: 'Al inicio sube muy rápido (pendiente grande) y después cada vez más lento.',
    explanation:
      'Como cada capa superior es más ancha, el agua necesita más tiempo para subir el mismo tramo: la curva es cóncava hacia abajo.',
  },
  {
    id: 'n2-2',
    level: 2,
    levelTitle: 'Curvas y rapidez de cambio',
    direction: 'vessel-to-graph',
    prompt: '¿Qué gráfica describe el llenado de este matraz cónico (ancho abajo y angosto arriba)?',
    targetVesselId: 'erlenmeyer',
    optionVesselIds: ['inverted-cone', 'erlenmeyer', 'goblet', 'cylinder'],
    hint: 'Comienza subiendo lento y termina acelerando conforme se acerca a la boca.',
    explanation:
      'Al estrecharse progresivamente, el mismo caudal produce aumentos cada vez mayores de altura por segundo: curva cóncava hacia arriba.',
  },
  {
    id: 'n2-3',
    level: 2,
    levelTitle: 'Curvas y rapidez de cambio',
    direction: 'graph-to-vessel',
    prompt: 'La gráfica frena hasta la mitad (10 cm) y luego vuelve a empinarse hacia arriba. ¿Qué recipiente la genera?',
    targetVesselId: 'sphere',
    optionVesselIds: ['hourglass', 'erlenmeyer', 'sphere', 'inverted-cone'],
    hint: 'Donde la curva es más plana (en 10 cm), el recipiente debe ser más ancho.',
    explanation:
      'El matraz balón tiene su diámetro máximo justo en el ecuador (10 cm), donde la rapidez de subida es mínima, formando una curva en «S».',
  },
  {
    id: 'n2-4',
    level: 2,
    levelTitle: 'Curvas y rapidez de cambio',
    direction: 'graph-to-vessel',
    prompt: '¿Cuál de estos recipientes produce una curva que inicia muy inclinada y luego se va acostando suavemente?',
    targetVesselId: 'inverted-cone',
    optionVesselIds: ['erlenmeyer', 'bottle', 'cylinder', 'inverted-cone'],
    hint: 'Si empieza muy inclinada, el fondo del recipiente debe ser el punto más estrecho.',
    explanation:
      'En el cono invertido el radio aumenta de forma continua desde la base, disminuyendo progresivamente la rapidez con que sube el nivel.',
  },

  // NIVEL 3: Recipientes compuestos (4 retos)
  {
    id: 'n3-1',
    level: 3,
    levelTitle: 'Recipientes compuestos',
    direction: 'vessel-to-graph',
    prompt: 'Esta botella tiene un cuerpo cilíndrico ancho y un cuello delgado. ¿Qué gráfica la representa?',
    targetVesselId: 'bottle',
    optionVesselIds: ['bottle', 'goblet', 'erlenmeyer', 'stepped'],
    hint: 'Busca un primer tramo recto suave que, después de la mitad, se vuelve muy empinado.',
    explanation:
      'El cuerpo recto produce una línea suave hasta ~12 cm; al pasar al cuello delgado, el nivel se dispara rápidamente en otro tramo recto.',
  },
  {
    id: 'n3-2',
    level: 3,
    levelTitle: 'Recipientes compuestos',
    direction: 'graph-to-vessel',
    prompt: 'Esta curva alcanza su máxima inclinación justo a la mitad (10 cm) y después se suaviza. ¿Qué recipiente es?',
    targetVesselId: 'hourglass',
    optionVesselIds: ['sphere', 'hourglass', 'bottle', 'goblet'],
    hint: 'Máxima inclinación a mitad de altura significa que el recipiente es más angosto en el centro.',
    explanation:
      'El reloj de arena se estrecha hasta la cintura en 10 cm (acelerando el llenado) y luego se ensancha de nuevo (desacelerando hacia la boca).',
  },
  {
    id: 'n3-3',
    level: 3,
    levelTitle: 'Recipientes compuestos',
    direction: 'vessel-to-graph',
    prompt: 'Al abrir el grifo sobre esta copa con tallo delgado, ¿cómo será su gráfica altura vs. tiempo?',
    targetVesselId: 'goblet',
    optionVesselIds: ['bottle', 'inverted-cone', 'goblet', 'hourglass'],
    hint: 'El tallo se llena casi verticalmente al principio; después el cáliz se ensancha en curva.',
    explanation:
      'De 0 a 7 cm el tallo cilíndrico angosto traza una recta casi vertical; al entrar a la copa ancha, la gráfica dobla en una curva cóncava hacia abajo.',
  },
  {
    id: 'n3-4',
    level: 3,
    levelTitle: 'Recipientes compuestos',
    direction: 'graph-to-vessel',
    prompt: 'Compara con cuidado el tramo inicial recto y el tramo final empinado: ¿qué recipiente corresponde a esta gráfica?',
    targetVesselId: 'bottle',
    optionVesselIds: ['stepped', 'bottle', 'goblet', 'erlenmeyer'],
    hint: 'Fíjate a qué altura ocurre el cambio: por encima de 11 cm y con un hombro suave hacia un cuello muy estrecho.',
    explanation:
      'La botella mantiene una pendiente baja hasta casi 12 cm, luego realiza una breve transición curva en el hombro y sube casi vertical en el cuello.',
  },
];
