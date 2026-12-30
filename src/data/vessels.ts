import { VESSEL_HEIGHT_CM, VesselDefinition } from '../math/vesselEngine';

export const PRESET_VESSELS: VesselDefinition[] = [
  {
    id: 'cylinder',
    name: 'Cilindro estándar',
    shortName: 'Cilindro',
    category: 'basico',
    categoryLabel: 'Básico · Lineal',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: () => 3.2,
    graphSummary: 'Línea recta de pendiente constante',
    pedagogicalNote:
      'Como el ancho es siempre igual desde la base hasta la boca, cada segundo el agua sube exactamente los mismos centímetros: variación lineal.',
  },
  {
    id: 'narrow-cylinder',
    name: 'Probeta angosta',
    shortName: 'Probeta',
    category: 'basico',
    categoryLabel: 'Básico · Lineal',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: () => 2.0,
    graphSummary: 'Recta muy empinada (se llena rápido)',
    pedagogicalNote:
      'Su sección transversal es pequeña y uniforme. Comparada con un cilindro ancho, la gráfica sigue siendo recta pero con mayor pendiente.',
  },
  {
    id: 'wide-cylinder',
    name: 'Vaso ancho',
    shortName: 'Vaso ancho',
    category: 'basico',
    categoryLabel: 'Básico · Lineal',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: () => 4.6,
    graphSummary: 'Recta de pendiente suave (tarda más)',
    pedagogicalNote:
      'Al ser mucho más ancho, necesita más volumen para subir cada centímetro. Su gráfica es una recta con inclinación menor.',
  },
  {
    id: 'inverted-cone',
    name: 'Cono invertido',
    shortName: 'Cono inv.',
    category: 'curvo',
    categoryLabel: 'Curvo · No lineal',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => 1.2 + 4.0 * (y / VESSEL_HEIGHT_CM),
    graphSummary: 'Curva cóncava hacia abajo (frena al subir)',
    pedagogicalNote:
      'Empieza angosto en el fondo (sube muy rápido) y se ensancha hacia arriba, haciendo que el nivel avance cada vez más despacio.',
  },
  {
    id: 'erlenmeyer',
    name: 'Matraz cónico',
    shortName: 'Matraz',
    category: 'curvo',
    categoryLabel: 'Curvo · No lineal',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => 5.1 - 3.7 * (y / VESSEL_HEIGHT_CM),
    graphSummary: 'Curva cóncava hacia arriba (acelera al subir)',
    pedagogicalNote:
      'La base ancha hace que al inicio suba despacio; conforme el recipiente se estrecha, el nivel sube cada vez más rápido.',
  },
  {
    id: 'sphere',
    name: 'Matraz balón',
    shortName: 'Esfera',
    category: 'curvo',
    categoryLabel: 'Curvo · Punto de inflexión',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => {
      const u = (y - 10) / 10;
      const circle = Math.sqrt(Math.max(0, 1 - u * u));
      return 1.45 + 3.65 * circle;
    },
    graphSummary: 'Curva en «S»: frena al centro y acelera al final',
    pedagogicalNote:
      'Hasta la mitad (10 cm) el balón se ensancha y la subida frena; pasada la mitad se estrecha hacia la boca y la curva vuelve a empinarse.',
    transitionHeights: [10],
  },
  {
    id: 'stepped',
    name: 'Tanque escalonado',
    shortName: 'Escalonado',
    category: 'compuesto',
    categoryLabel: 'Compuesto · Por tramos',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => (y < 10 ? 4.5 : 2.3),
    graphSummary: 'Dos segmentos rectos unidos con quiebre en 10 cm',
    pedagogicalNote:
      'Tiene dos secciones cilíndricas distintas: primero traza una recta suave en la base ancha y, al llegar a 10 cm, cambia bruscamente a una recta más inclinada.',
    transitionHeights: [10],
  },
  {
    id: 'bottle',
    name: 'Botella con cuello',
    shortName: 'Botella',
    category: 'compuesto',
    categoryLabel: 'Compuesto · Por tramos',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => {
      if (y <= 11.5) return 4.4;
      if (y >= 14.5) return 1.5;
      const u = (y - 11.5) / 3;
      const smooth = u * u * (3 - 2 * u);
      return 4.4 - (4.4 - 1.5) * smooth;
    },
    graphSummary: 'Recta suave en el cuerpo y recta muy empinada en el cuello',
    pedagogicalNote:
      'En el cuerpo cilíndrico la altura crece de manera constante y lenta; al cruzar el hombro y entrar al cuello delgado, el nivel se dispara en línea recta.',
    transitionHeights: [11.5, 14.5],
  },
  {
    id: 'hourglass',
    name: 'Reloj de arena',
    shortName: 'Cintura',
    category: 'compuesto',
    categoryLabel: 'Compuesto · Inflexión',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => 3.15 + 1.75 * Math.cos((Math.PI * y) / 10),
    graphSummary: 'Acelera hacia la cintura central y luego vuelve a frenar',
    pedagogicalNote:
      'Es el comportamiento opuesto al balón: alcanza su máxima rapidez de subida justo al cruzar la cintura angosta (10 cm) y después se suaviza.',
    transitionHeights: [10],
  },
  {
    id: 'goblet',
    name: 'Copa con tallo',
    shortName: 'Copa',
    category: 'compuesto',
    categoryLabel: 'Compuesto · Por tramos',
    heightCm: VESSEL_HEIGHT_CM,
    radiusAt: (y) => {
      if (y <= 7) return 1.3;
      const u = (y - 7) / (VESSEL_HEIGHT_CM - 7);
      return 1.3 + 3.9 * Math.pow(u, 0.72);
    },
    graphSummary: 'Tramo recto muy rápido en el tallo y curva que frena en la copa',
    pedagogicalNote:
      'El tallo delgado se llena casi al instante (recta muy inclinada). Al entrar al cáliz que se abre hacia afuera, la gráfica se curva y desacelera.',
    transitionHeights: [7],
  },
];

export function getVesselById(id: string): VesselDefinition {
  return PRESET_VESSELS.find((v) => v.id === id) ?? PRESET_VESSELS[0];
}
