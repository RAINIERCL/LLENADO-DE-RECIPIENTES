import { VESSEL_HEIGHT_CM, VesselProfile } from './vesselPhysics';

export const FLOW_RATES = [
  { id: 'slow', label: 'Lento', value: 50, unitLabel: '50 mL/s' },
  { id: 'normal', label: 'Normal', value: 100, unitLabel: '100 mL/s' },
  { id: 'fast', label: 'Rápido', value: 200, unitLabel: '200 mL/s' },
] as const;

export type FlowRateId = (typeof FLOW_RATES)[number]['id'];

export const VESSELS: VesselProfile[] = [
  // =========================================================================
  // 10 RECIPIENTES LINEALES (Sección horizontal constante -> Gráfica recta)
  // =========================================================================
  {
    id: 'pipette',
    name: 'Pipeta fina',
    shortName: 'Pipeta fina',
    category: 'Lineal',
    shellColor: '#06b6d4',
    radiusAt: () => 1.65,
    graphSummary: 'Línea recta casi vertical: se llena en apenas un instante.',
    explanation:
      'Su diámetro es diminuto y uniforme. Al tener un área transversal mínima, cada mililitro de agua empuja el nivel varios centímetros hacia arriba, dibujando una recta sumamente empinada.',
    liveNote: () =>
      'Tubo muy estrecho (r = 1.65 cm): pendiente constante y altísima; alcanza los 20 cm en menos de dos segundos.',
  },
  {
    id: 'test-tube',
    name: 'Tubo de ensayo',
    shortName: 'Tubo ensayo',
    category: 'Lineal',
    shellColor: '#10b981',
    radiusAt: () => 2.3,
    graphSummary: 'Recta muy inclinada con rapidez constante de ascenso.',
    explanation:
      'Un clásico de laboratorio: paredes completamente verticales y radio pequeño. Sirve para ver cómo reducir el radio a menos de la mitad hace crecer la pendiente más de cuatro veces.',
    liveNote: () =>
      'Sección circular constante (r = 2.3 cm): el agua sube siempre a la misma rapidez elevada.',
  },
  {
    id: 'cylinder-narrow',
    name: 'Probeta angosta',
    shortName: 'Probeta',
    category: 'Lineal',
    shellColor: '#0d9488',
    radiusAt: () => 3.0,
    graphSummary: 'Línea recta con pendiente pronunciada (variación lineal rápida).',
    explanation:
      'Al igual que cualquier cilindro genera una línea recta, pero como su base es angosta el agua gana mucha altura por segundo y la recta queda notablemente inclinada.',
    liveNote: () =>
      'Sección constante (r = 3.0 cm): pendiente fija, más de tres veces más empinada que la del cilindro ancho.',
  },
  {
    id: 'tall-glass',
    name: 'Vaso alto',
    shortName: 'Vaso alto',
    category: 'Lineal',
    shellColor: '#3b82f6',
    radiusAt: () => 3.6,
    graphSummary: 'Recta de pendiente media-alta, ideal como referencia.',
    explanation:
      'Un vaso recto cotidiano demuestra que las funciones lineales aparecen en objetos simples: a igual intervalo de tiempo siempre corresponde el mismo aumento de altura.',
    liveNote: () =>
      'Paredes rectas y paralelas (r = 3.6 cm): variación proporcional directa entre altura y tiempo.',
  },
  {
    id: 'soda-can',
    name: 'Lata cilíndrica',
    shortName: 'Lata',
    category: 'Lineal',
    shellColor: '#ef4444',
    radiusAt: () => 4.3,
    graphSummary: 'Recta de pendiente moderada y ritmo uniforme.',
    explanation:
      'Con un radio intermedio, ofrece un excelente punto de comparación entre la probeta angosta y el tinaco ancho sobre los mismos ejes.',
    liveNote: () =>
      'Radio uniforme (r = 4.3 cm): cada segundo agrega la misma capa horizontal de agua.',
  },
  {
    id: 'cylinder-wide',
    name: 'Cilindro ancho',
    shortName: 'Cilindro ancho',
    category: 'Lineal',
    shellColor: '#6366f1',
    radiusAt: () => 5.4,
    graphSummary: 'Línea recta con pendiente suave (variación lineal).',
    explanation:
      'Como su ancho es idéntico de abajo hacia arriba, cada segundo el agua sube exactamente los mismos centímetros. Al ser ancho, su recta es mucho más tendida.',
    liveNote: () =>
      'Sección constante ancha (r = 5.4 cm): por cada segundo entra el mismo volumen y la altura sube despacio pero sin variar su ritmo.',
  },
  {
    id: 'water-tank',
    name: 'Tinaco cilíndrico',
    shortName: 'Tinaco',
    category: 'Lineal',
    shellColor: '#64748b',
    radiusAt: () => 6.1,
    graphSummary: 'Recta muy tendida: almacena gran volumen y sube lentamente.',
    explanation:
      'Es el recipiente recto de mayor capacidad. Muestra que aunque el llenado sea muy lento, la gráfica sigue siendo estrictamente una línea recta porque el área transversal no cambia.',
    liveNote: () =>
      'Gran base constante (r = 6.1 cm): el área es enorme y la pendiente resulta la más suave de los lineales.',
  },
  {
    id: 'oblique-cylinder',
    name: 'Tubo inclinado (Cavalieri)',
    shortName: 'Tubo inclinado',
    category: 'Lineal',
    shellColor: '#f59e0b',
    radiusAt: () => 2.9,
    centerOffsetAt: (h) => -1.25 + (h / VESSEL_HEIGHT_CM) * 2.5,
    graphSummary: 'Sorpresa matemática: ¡también produce una línea recta exacta!',
    explanation:
      'Aunque el tubo está inclinado, cada rebanada horizontal de agua tiene exactamente la misma área (Principio de Cavalieri). Por eso la altura crece de forma totalmente lineal.',
    liveNote: () =>
      '¡Atención! Aunque las paredes estén inclinadas, el ancho horizontal nunca cambia (r = 2.9 cm): la gráfica es una recta perfecta.',
  },
  {
    id: 'serpentine-tube',
    name: 'Tubo serpentín recto',
    shortName: 'Serpentín',
    category: 'Lineal',
    shellColor: '#8b5cf6',
    radiusAt: () => 2.55,
    centerOffsetAt: (h) => 1.1 * Math.sin((h / VESSEL_HEIGHT_CM) * Math.PI * 2),
    graphSummary: 'Efecto ilusorio: el tubo zigzaguea, pero la gráfica es una línea recta.',
    explanation:
      'Uno de los mejores retos del aula: muchos piensan que la gráfica saldrá ondulada como el tubo, pero como su ancho horizontal permanece constante en cada nivel, la altura sube a ritmo uniforme.',
    liveNote: () =>
      'El tubo se desplaza de lado a lado, pero su sección horizontal mide siempre lo mismo: ¡pendiente 100% constante!',
  },
  {
    id: 'bundt-mold',
    name: 'Molde de rosca (núcleo)',
    shortName: 'Molde rosca',
    category: 'Lineal',
    shellColor: '#d97757',
    radiusAt: () => 5.4,
    innerCoreRadiusAt: () => 2.7,
    graphSummary: 'Recta más empinada que el cilindro ancho gracias al cilindro sólido central.',
    explanation:
      'Tiene el mismo diámetro exterior que el cilindro ancho (5.4 cm), pero el tubo sólido central impide que el agua ocupe el centro. Al reducirse el área libre de forma constante, sigue siendo recta pero sube más rápido.',
    liveNote: () =>
      'El núcleo central desplaza volumen de forma uniforme: la gráfica es lineal y más inclinada que la del cilindro hueco del mismo tamaño.',
  },

  // =========================================================================
  // 10 RECIPIENTES DE CURVA SIMPLE (Variación continua no lineal)
  // =========================================================================
  {
    id: 'inverted-cone',
    name: 'Vaso acampanado',
    shortName: 'Vaso abierto',
    category: 'Curva simple',
    shellColor: '#f43f5e',
    radiusAt: (h) => 2.1 + (h / VESSEL_HEIGHT_CM) * 3.9,
    graphSummary: 'Curva cóncava hacia abajo: empieza rápida y se frena gradualmente.',
    explanation:
      'Como el recipiente se ensancha al subir, se necesita cada vez más agua para avanzar un centímetro de altura. Por eso la gráfica nace empinada y luego se acuesta poco a poco.',
    liveNote: (h) =>
      h < 7
        ? 'Zona angosta inferior: el nivel sube rápidamente y la curva nace con mucha inclinación.'
        : 'El vaso se ensancha progresivamente: cada centímetro exige más agua y la rapidez disminuye.',
  },
  {
    id: 'erlenmeyer',
    name: 'Matraz cónico',
    shortName: 'Matraz cónico',
    category: 'Curva simple',
    shellColor: '#14b8a6',
    radiusAt: (h) => 6.0 - (h / VESSEL_HEIGHT_CM) * 4.0,
    graphSummary: 'Curva cóncava hacia arriba: empieza lenta y acelera hacia la boca.',
    explanation:
      'Al comenzar en una base ancha el agua sube despacio; conforme las paredes se cierran, el mismo caudal empuja el nivel hacia arriba cada vez más rápido.',
    liveNote: (h) =>
      h < 10
        ? 'Base ancha: el agua se reparte en mucha superficie y sube con lentitud.'
        : 'Las paredes se estrechan hacia la boca: la razón de cambio aumenta y la curva se empina.',
  },
  {
    id: 'sphere',
    name: 'Matraz esférico',
    shortName: 'Matraz esfera',
    category: 'Curva simple',
    shellColor: '#a855f7',
    radiusAt: (h) => {
      const u = (h - 10) / 10;
      const bulb = Math.sqrt(Math.max(0, 1 - 0.84 * u * u));
      return 1.6 + 4.3 * bulb;
    },
    graphSummary: 'Curva en forma de S: se frena hacia el centro y vuelve a acelerar arriba.',
    explanation:
      'Hasta la mitad del matraz la sección se ensancha (la subida se frena). Al pasar el ecuador a los 10 cm el vidrio vuelve a cerrarse y el nivel acelera otra vez.',
    liveNote: (h) => {
      if (h < 9) return 'Mitad inferior: el matraz se ensancha, por lo que la subida se desacelera.';
      if (h <= 11) return 'Ecuador del matraz (h ≈ 10 cm): punto más ancho y rapidez mínima (punto de inflexión).';
      return 'Mitad superior: el matraz se estrecha y el nivel vuelve a subir cada vez más rápido.';
    },
    milestones: [{ height: 10, label: 'Centro más ancho (10 cm)' }],
  },
  {
    id: 'hemisphere-bowl',
    name: 'Tazón semiesférico',
    shortName: 'Tazón',
    category: 'Curva simple',
    shellColor: '#f97316',
    radiusAt: (h) => {
      const u = 1 - h / VESSEL_HEIGHT_CM; // 1 at bottom, 0 at top
      return 1.5 + 4.6 * Math.sqrt(Math.max(0, 1 - u * u));
    },
    graphSummary: 'Cóncava hacia abajo extrema: disparo inicial veloz que pronto se vuelve casi recto y lento.',
    explanation:
      'A diferencia del vaso acampanado de paredes rectas, el tazón se abre muchísimo desde los primeros centímetros y casi deja de ensancharse cerca del borde.',
    liveNote: (h) =>
      h < 5
        ? 'Fondo curvo muy cerrado: el nivel despega velozmente y se frena de inmediato.'
        : 'Cerca del borde superior las paredes son casi verticales: el ritmo se estabiliza en una subida lenta.',
  },
  {
    id: 'inverted-dome',
    name: 'Cúpula invertida',
    shortName: 'Cúpula',
    category: 'Curva simple',
    shellColor: '#2563eb',
    radiusAt: (h) => {
      const u = h / VESSEL_HEIGHT_CM; // 0 at bottom, 1 at top
      return 1.5 + 4.6 * Math.sqrt(Math.max(0, 1 - u * u));
    },
    graphSummary: 'Cóncava hacia arriba dramática: parece casi recta al inicio y se dispara al final.',
    explanation:
      'Es la forma inversa del tazón: su base es amplia con paredes casi rectas y al acercarse a los 20 cm se cierra abruptamente en arco, disparando la pendiente.',
    liveNote: (h) =>
      h < 13
        ? 'Zona baja amplia: la curvatura es suave y el agua asciende despacio.'
        : 'Cierre de la cúpula: el radio cae rápidamente y la gráfica se empina con fuerza.',
  },
  {
    id: 'trumpet-horn',
    name: 'Campana de trompeta',
    shortName: 'Trompeta',
    category: 'Curva simple',
    shellColor: '#eab308',
    radiusAt: (h) => 1.55 * Math.exp(0.068 * h),
    graphSummary: 'Sube rapidísimo durante medio recipiente y frena de golpe al abrirse la campana.',
    explanation:
      'Su radio crece de manera exponencial: durante la primera mitad permanece bastante estrecho, pero al acercarse a la boca se abre ampliamente y desploma la rapidez de llenado.',
    liveNote: (h) =>
      h < 10
        ? 'Tubo estrecho que apenas se abre: el nivel sube con gran rapidez.'
        : 'La campana se abre exponencialmente: la curva se aplana de forma muy marcada.',
  },
  {
    id: 'volcano-cone',
    name: 'Chimenea volcánica',
    shortName: 'Volcán',
    category: 'Curva simple',
    shellColor: '#b45309',
    radiusAt: (h) => 6.1 * Math.exp(-0.068 * h),
    graphSummary: 'Arranca muy lenta en la falda ancha y acelera intensamente en el cráter.',
    explanation:
      'Exactamente lo opuesto a la trompeta: la base es muy ancha y se afina de forma exponencial, produciendo una aceleración cada vez más intensa en la mitad superior.',
    liveNote: (h) =>
      h < 8
        ? 'Base volcánica amplia: requiere mucho volumen y la gráfica avanza casi acostada.'
        : 'Chimenea cada vez más fina: la altura se dispara en los últimos segundos.',
  },
  {
    id: 'wooden-barrel',
    name: 'Barril de madera',
    shortName: 'Barril',
    category: 'Curva simple',
    shellColor: '#a16207',
    radiusAt: (h) => {
      const u = (h - 10) / 10;
      return 3.5 + 2.2 * (1 - u * u);
    },
    graphSummary: 'Curva en S suave y elegante, menos pronunciada que el matraz esférico.',
    explanation:
      'Al tener base y boca medianas (3.5 cm) y una panza central moderada (5.7 cm), su gráfica presenta una inflexión sutil: ideal para distinguir curvas suaves de rectas.',
    liveNote: (h) =>
      h < 9
        ? 'El barril se abomba suavemente hacia el centro: leve desaceleración.'
        : h <= 11
        ? 'Panza central (10 cm): ancho máximo y punto de menor pendiente.'
        : 'Las duelas se cierran hacia la tapa: la pendiente se recupera suavemente.',
    milestones: [{ height: 10, label: 'Panza central (10 cm)' }],
  },
  {
    id: 'pear-flask',
    name: 'Matraz de pera',
    shortName: 'Pera',
    category: 'Curva simple',
    shellColor: '#84cc16',
    radiusAt: (h) => {
      const u = h / VESSEL_HEIGHT_CM;
      // Wide lower belly around h = 6 cm, long tapering neck toward top
      const belly = Math.sin(Math.PI * Math.pow(u, 0.62));
      return 1.7 + 4.3 * belly;
    },
    graphSummary: 'Curva en S asimétrica: desacelera pronto abajo y acelera en un largo tramo superior.',
    explanation:
      'Su parte más ancha no está en el centro sino cerca de los 6 cm. Eso desplaza el punto de inflexión hacia la parte inferior de la gráfica.',
    liveNote: (h) =>
      h < 6
        ? 'Base en expansión rápida hasta los 6 cm: la subida se frena pronto.'
        : 'Por encima de la panza el recipiente se estiliza: larga aceleración continua hasta la boca.',
    milestones: [{ height: 6.5, label: 'Zona más ancha (~6.5 cm)' }],
  },
  {
    id: 'wavy-amphora',
    name: 'Ánfora ondulada',
    shortName: 'Ánfora',
    category: 'Curva simple',
    shellColor: '#c2410c',
    radiusAt: (h) => 3.7 + 1.8 * Math.sin((h / VESSEL_HEIGHT_CM) * Math.PI * 2),
    graphSummary: 'Curva serpenteante: frena en la panza baja, acelera en el cuello y vuelve a frenar.',
    explanation:
      'Su perfil oscila suavemente como una onda senoidal: se ensancha a los 5 cm (rapidez mínima) y se estrecha a los 15 cm (rapidez máxima), creando dos cambios suaves de concavidad.',
    liveNote: (h) => {
      if (h < 6.5) return 'Panza inferior (máximo en 5 cm): la gráfica se desacelera al ensancharse el ánfora.';
      if (h < 15.5) return 'Zona que se estrecha hacia los 15 cm: la curva se empina alcanzando su mayor rapidez.';
      return 'Boca acampanada superior: el radio vuelve a abrirse y la subida se frena al final.';
    },
    milestones: [
      { height: 5, label: 'Panza (5 cm)' },
      { height: 15, label: 'Cuello (15 cm)' },
    ],
  },

  // =========================================================================
  // 10 RECIPIENTES POR TRAMOS (Cambios definidos de forma o sección)
  // =========================================================================
  {
    id: 'bottle',
    name: 'Botella con cuello',
    shortName: 'Botella',
    category: 'Por tramos',
    shellColor: '#059669',
    radiusAt: (h) => {
      if (h <= 11.5) return 5.2;
      if (h < 14.5) {
        const u = (h - 11.5) / 3.0;
        const ease = 0.5 * (1 - Math.cos(Math.PI * u));
        return 5.2 - ease * (5.2 - 1.9);
      }
      return 1.9;
    },
    graphSummary: 'Recta suave en el cuerpo, curva de transición en el hombro y recta empinada en el cuello.',
    explanation:
      'Combina dos cilindros de distinto diámetro unidos por un hombro curvo. El salto de pendiente al entrar al cuello es uno de los patrones más reconocibles.',
    liveNote: (h) => {
      if (h <= 11.5) return 'Cuerpo cilíndrico ancho (0–11.5 cm): la altura sube en línea recta y con pendiente suave.';
      if (h < 14.5) return 'Hombro de la botella (11.5–14.5 cm): el diámetro se reduce y la curva se empina rápidamente.';
      return 'Cuello estrecho (14.5–20 cm): vuelve a ser línea recta, pero con una pendiente mucho mayor.';
    },
    milestones: [
      { height: 11.5, label: 'Inicio del hombro' },
      { height: 14.5, label: 'Inicio del cuello' },
    ],
  },
  {
    id: 'stepped',
    name: 'Tanque escalonado',
    shortName: 'Escalonado',
    category: 'Por tramos',
    shellColor: '#0284c7',
    radiusAt: (h) => (h < 10 ? 2.6 : 5.6),
    graphSummary: 'Dos segmentos rectos unidos por un quiebre brusco hacia abajo a los 10 cm.',
    explanation:
      'En los primeros 10 cm es angosto y el agua sube en recta empinada. Al superar los 10 cm el ancho salta de golpe y la gráfica cambia a una recta mucho más acostada.',
    liveNote: (h) =>
      h < 10
        ? 'Tramo inferior angosto (0–10 cm): recta empinada de llenado rápido.'
        : 'Tramo superior ancho (10–20 cm): la pendiente cae bruscamente formando un vértice en la gráfica.',
    milestones: [{ height: 10, label: 'Salto de ancho (10 cm)' }],
  },
  {
    id: 'stepped-inverted',
    name: 'Escalonado invertido',
    shortName: 'Escalón inv.',
    category: 'Por tramos',
    shellColor: '#e11d48',
    radiusAt: (h) => (h < 10 ? 5.6 : 2.5),
    graphSummary: 'Recta suave en la base seguida de un vértice brusco hacia una recta empinada.',
    explanation:
      'Es el complemento exacto del tanque escalonado: primero tarda mucho en llenar la cámara ancha y al cruzar los 10 cm se quiebra hacia arriba subiendo velozmente.',
    liveNote: (h) =>
      h < 10
        ? 'Cámara inferior ancha (0–10 cm): avanza en línea recta y despacio.'
        : 'Cámara superior estrecha (10–20 cm): quiebre brusco hacia una recta muy inclinada.',
    milestones: [{ height: 10, label: 'Reducción brusca (10 cm)' }],
  },
  {
    id: 'hourglass',
    name: 'Reloj de arena',
    shortName: 'Reloj arena',
    category: 'Por tramos',
    shellColor: '#d97706',
    radiusAt: (h) => {
      const dist = Math.abs(h - 10) / 10;
      return 1.85 + 3.95 * dist;
    },
    graphSummary: 'Acelera hasta la cintura central y vuelve a frenarse en el cono superior.',
    explanation:
      'Es lo opuesto a la esfera: comienza ancho (subida lenta), alcanza su máxima rapidez en la cintura estrecha de los 10 cm y después se frena al volver a abrirse.',
    liveNote: (h) => {
      if (h < 9) return 'Cono inferior que se estrecha: la rapidez de subida aumenta constantemente.';
      if (h <= 11) return 'Cintura estrecha (h ≈ 10 cm): rapidez máxima de llenado y pendiente más empinada.';
      return 'Cono superior que se ensancha: el nivel se frena y la curva se aplana.';
    },
    milestones: [{ height: 10, label: 'Cintura (10 cm)' }],
  },
  {
    id: 'goblet',
    name: 'Copa con tallo',
    shortName: 'Copa',
    category: 'Por tramos',
    shellColor: '#9333ea',
    radiusAt: (h) => {
      if (h <= 7) return 1.65;
      const u = (h - 7) / (VESSEL_HEIGHT_CM - 7);
      return 1.65 + 4.35 * Math.pow(u, 0.72);
    },
    graphSummary: 'Recta casi vertical en el tallo seguida de una curva que se desacelera en el cáliz.',
    explanation:
      'El tallo fino se llena en muy pocos segundos trazando una recta casi vertical. A partir de los 7 cm la copa se abre y la curva se frena progresivamente.',
    liveNote: (h) =>
      h <= 7
        ? 'Tallo estrecho (0–7 cm): requiere muy poca agua y sube casi en vertical.'
        : 'Cáliz abierto (7–20 cm): al ensancharse la copa, la gráfica se curva hacia abajo perdiendo pendiente.',
    milestones: [{ height: 7, label: 'Base del cáliz (7 cm)' }],
  },
  {
    id: 'three-tier-tower',
    name: 'Torre de 3 niveles',
    shortName: 'Torre 3 niv.',
    category: 'Por tramos',
    shellColor: '#4f46e5',
    radiusAt: (h) => {
      if (h < 7) return 5.8;
      if (h < 14) return 3.8;
      return 2.1;
    },
    graphSummary: 'Tres segmentos rectos cada vez más empinados unidos por dos vértices.',
    explanation:
      'Como un pastel de tres pisos cilíndricos: cada piso tiene un radio menor, así que la gráfica dibuja una poligonal ascendente con tres pendientes crecientes.',
    liveNote: (h) => {
      if (h < 7) return 'Primer nivel ancho (0–7 cm): recta inicial muy suave.';
      if (h < 14) return 'Segundo nivel mediano (7–14 cm): recta más inclinada tras el primer quiebre.';
      return 'Tercer nivel angosto (14–20 cm): tramo recto más rápido y empinado.';
    },
    milestones: [
      { height: 7, label: 'Nivel 2 (7 cm)' },
      { height: 14, label: 'Nivel 3 (14 cm)' },
    ],
  },
  {
    id: 'funnel-cylinder',
    name: 'Embudo con cuello',
    shortName: 'Embudo',
    category: 'Por tramos',
    shellColor: '#ea580c',
    radiusAt: (h) => {
      if (h <= 7) return 1.75;
      if (h <= 15) {
        const u = (h - 7) / 8;
        return 1.75 + u * (5.7 - 1.75);
      }
      return 5.7;
    },
    graphSummary: 'Recta empinada en la boquilla, curva desacelerada en el cono y recta suave en el borde.',
    explanation:
      'Reúne los tres comportamientos básicos en un solo objeto: una recta rápida, una curva cóncava hacia abajo y finalmente una recta lenta en el aro cilíndrico superior.',
    liveNote: (h) => {
      if (h <= 7) return 'Boquilla fina (0–7 cm): sube en línea recta muy empinada.';
      if (h <= 15) return 'Zona cónica que se abre (7–15 cm): curva que pierde inclinación poco a poco.';
      return 'Cilindro superior ancho (15–20 cm): vuelve a ser una línea recta, ahora muy suave.';
    },
    milestones: [
      { height: 7, label: 'Inicio del cono (7 cm)' },
      { height: 15, label: 'Borde recto (15 cm)' },
    ],
  },
  {
    id: 'dumbbell-vessel',
    name: 'Mancuerna de laboratorio',
    shortName: 'Mancuerna',
    category: 'Por tramos',
    shellColor: '#475569',
    radiusAt: (h) => {
      if (h < 6.5) return 5.3;
      if (h < 13.5) return 1.95;
      return 5.3;
    },
    graphSummary: 'Recta lenta, salto súbito a recta rapidísima en el mango y regreso a recta lenta.',
    explanation:
      'Dos cilindros anchos iguales conectados por un tubo delgado en medio. La gráfica muestra dos tramos rectos paralelos conectados por un escalón central casi vertical.',
    liveNote: (h) => {
      if (h < 6.5) return 'Base ancha (0–6.5 cm): avance lento en línea recta.';
      if (h < 13.5) return 'Mango central angosto (6.5–13.5 cm): el nivel salta hacia arriba en recta casi vertical.';
      return 'Cámara superior ancha (13.5–20 cm): recupera exactamente la misma pendiente suave de la base.';
    },
    milestones: [
      { height: 6.5, label: 'Entrada al mango' },
      { height: 13.5, label: 'Salida del mango' },
    ],
  },
  {
    id: 'trophy-chalice',
    name: 'Trofeo con pedestal',
    shortName: 'Trofeo',
    category: 'Por tramos',
    shellColor: '#ca8a04',
    radiusAt: (h) => {
      if (h <= 5.5) {
        const u = h / 5.5;
        return 5.4 - u * (5.4 - 1.85);
      }
      if (h <= 11.5) return 1.85;
      const u = (h - 11.5) / 8.5;
      return 1.85 + u * (5.7 - 1.85);
    },
    graphSummary: 'Curva que acelera en el pedestal, recta vertical en el tallo y curva que frena en la copa.',
    explanation:
      'Un recipiente simétrico en tres actos: primero se cierra (cóncava hacia arriba), luego mantiene radio estrecho (recta empinada) y finalmente se abre (cóncava hacia abajo).',
    liveNote: (h) => {
      if (h <= 5.5) return 'Pedestal cónico (0–5.5 cm): se estrecha y la subida acelera.';
      if (h <= 11.5) return 'Tallo recto (5.5–11.5 cm): rapidez máxima constante en línea recta.';
      return 'Copa superior (11.5–20 cm): se ensancha y la curva se frena progresivamente.';
    },
    milestones: [
      { height: 5.5, label: 'Inicio del tallo' },
      { height: 11.5, label: 'Inicio de la copa' },
    ],
  },
  {
    id: 'carafe-waisted',
    name: 'Garrafón con cintura',
    shortName: 'Garrafón',
    category: 'Por tramos',
    shellColor: '#0f766e',
    radiusAt: (h) => {
      if (h < 6.5) return 5.2;
      if (h < 11) return 2.8;
      if (h < 16.5) return 5.2;
      return 2.0;
    },
    graphSummary: 'Cuatro tramos rectos que alternan pendiente suave, rápida, suave y muy empinada.',
    explanation:
      'Representa un garrafón ergonómico con agarre central y boca estrecha. Es excelente para practicar la lectura de gráficas con múltiples cambios de pendiente.',
    liveNote: (h) => {
      if (h < 6.5) return 'Base ancha (0–6.5 cm): recta suave.';
      if (h < 11) return 'Cintura de agarre (6.5–11 cm): el área se reduce y la recta se empina.';
      if (h < 16.5) return 'Hombro ancho (11–16.5 cm): vuelve a la pendiente suave inicial.';
      return 'Boca angosta (16.5–20 cm): el tramo más estrecho y la recta más inclinada.';
    },
    milestones: [
      { height: 6.5, label: 'Cintura (6.5 cm)' },
      { height: 11, label: 'Cuerpo alto (11 cm)' },
      { height: 16.5, label: 'Boca (16.5 cm)' },
    ],
  },
];

export function getVesselById(id: string): VesselProfile {
  return VESSELS.find((v) => v.id === id) ?? VESSELS[0];
}
