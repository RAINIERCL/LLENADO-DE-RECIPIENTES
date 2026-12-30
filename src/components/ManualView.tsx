import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  FileText,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  computeVesselTable,
  generateCurvePoints,
  getTotalFillTime,
} from '../math/vesselPhysics';
import { getVesselById } from '../math/vessels';
import { downloadManualHTML, downloadManualPDF } from '../utils/manualExport';
import { VesselThumbnail } from './VesselThumbnail';
import { MiniGraphSvg } from './HeightTimeGraph';

interface ConceptCardData {
  vesselId: string;
  title: string;
  rule: string;
  detail: string;
}

const CORE_CONCEPTS: ConceptCardData[] = [
  {
    vesselId: 'cylinder-wide',
    title: '01. Sección constante → Línea recta',
    rule: 'Razón de cambio constante (variación lineal)',
    detail:
      'Cuando el ancho horizontal no cambia, cada segundo el nivel sube la misma altura y la gráfica es una recta. Ocurre en cilindros y también en tubos inclinados o serpentines de ancho constante (Principio de Cavalieri).',
  },
  {
    vesselId: 'inverted-cone',
    title: '02. Se ensancha al subir → Curva que se frena',
    rule: 'Cóncava hacia abajo (razón de cambio decreciente)',
    detail:
      'Conforme el recipiente se hace más ancho, el mismo caudal de agua necesita más tiempo para subir un centímetro. La gráfica nace empinada y se acuesta progresivamente.',
  },
  {
    vesselId: 'erlenmeyer',
    title: '03. Se estrecha al subir → Curva que acelera',
    rule: 'Cóncava hacia arriba (razón de cambio creciente)',
    detail:
      'Al comenzar en una base ancha el agua sube despacio; al reducirse el área transversal hacia la boca, el nivel acelera y la gráfica se empina cada vez más.',
  },
  {
    vesselId: 'bottle',
    title: '04. Recipiente compuesto → Gráfica por tramos',
    rule: 'Cada cambio de forma produce un cambio de pendiente',
    detail:
      'En botellas, torres, copas o tanques escalonados, cada sección dibuja su propio comportamiento: tramos rectos donde el ancho es fijo y curvas donde las paredes se abren o cierran.',
  },
];

const USAGE_STEPS = [
  {
    number: '01',
    title: 'Explora y compara en el Laboratorio',
    body: 'Elige cualquiera de los 30 recipientes (o los que guardes en el Constructor). Haz clic sobre la llave del grifo, avanza segundo a segundo con +1s o arrastra directamente sobre la gráfica para analizar la pendiente (Δh/Δt). Activa «Comparar dos» para elegir libremente un Recipiente A (azul) y un Recipiente B (ámbar).',
  },
  {
    number: '02',
    title: 'Practica con los 28 Retos por niveles',
    body: 'Trabaja del Nivel 1 (fundamentos) al Nivel 4 (duelos simultáneos A vs. B). Cada respuesta abre el grifo en vivo para demostrar por qué la curva se comporta así. Tu avance se conserva localmente y puedes abrir el Resumen para entregar evidencia en clase.',
  },
  {
    number: '03',
    title: 'Diseña y guarda en el Constructor',
    body: 'Ajusta el radio en 5 alturas distintas, alterna paredes rectas o curvas suaves y pulsa Guardar para almacenar tu recipiente en el dispositivo. Usa «Modo predicción» para ocultar la gráfica en el pizarrón antes de abrir el grifo.',
  },
  {
    number: '04',
    title: 'Instala sin conexión o incrusta en Google Sites',
    body: 'Usa el botón «Instalar app» en la barra superior para instalarla en computadora o teléfono (funciona sin internet con almacenamiento local). Para Google Sites solo elige Insertar → Incorporar → Por URL y pega la dirección de la app.',
  },
];

export const ManualView: React.FC<{ onGoToLab: () => void }> = ({ onGoToLab }) => {
  const [downloadNote, setDownloadNote] = useState<string | null>(null);

  const renderedCards = useMemo(() => {
    return CORE_CONCEPTS.map((item) => {
      const vessel = getVesselById(item.vesselId);
      const table = computeVesselTable(vessel);
      const maxT = getTotalFillTime(table, 100);
      const pts = generateCurvePoints(vessel, table, 100, maxT, 72);
      return { ...item, vessel, pts, maxT };
    });
  }, []);

  const handleDownloadPDF = () => {
    downloadManualPDF();
    setDownloadNote(
      'Manual ejecutivo ilustrado descargado en PDF (Manual-Ejecutivo-Llenado-de-Recipientes.pdf).'
    );
  };

  const handleDownloadHTML = () => {
    downloadManualHTML();
    setDownloadNote(
      'Manual ejecutivo ilustrado descargado en HTML (Manual-Ejecutivo-Llenado-de-Recipientes.html).'
    );
  };

  return (
    <div className="space-y-8">
      {/* Header + Download Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="text-xs text-slate-500">
            Manual ejecutivo ilustrado · Secundaria (NEM) · PDF y HTML con diagramas y catálogo visual
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Manual de uso y fundamentos matemáticos
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            Descarga el instructivo ejecutivo completo en PDF o HTML: incluye diagrama anotado del
            simulador, las 4 reglas visuales, comparador A vs. B, secuencia didáctica de 50 minutos
            y el catálogo ilustrado de los 30 recipientes con sus gráficas exactas.
          </p>
          {downloadNote && (
            <p className="mt-3 text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{downloadNote}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="px-4 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            Manual ejecutivo PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadHTML}
            className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Code2 className="w-4 h-4" aria-hidden="true" />
            Manual ejecutivo HTML
          </button>
        </div>
      </section>

      {/* Practical Step-by-Step Usage Guide */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">Guía rápida de funcionamiento</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {USAGE_STEPS.map((step) => (
            <div
              key={step.number}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
            >
              <div className="font-mono text-xs font-semibold text-sky-700">
                Paso {step.number}
              </div>
              <h3 className="mt-1 text-base font-bold text-slate-900">{step.title}</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4 Core Mathematical Concepts */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900">
            Cómo leer una gráfica de llenado (las 4 reglas clave)
          </h2>
          <span className="font-mono text-xs text-slate-600">Δh / Δt = Q / A(h)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {renderedCards.map((card) => (
            <article
              key={card.vesselId}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <h3 className="text-lg font-bold text-slate-900">{card.title}</h3>
                <p className="mt-0.5 text-xs font-medium text-sky-700">{card.rule}</p>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">{card.detail}</p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-around gap-4">
                <div className="flex flex-col items-center gap-1">
                  <VesselThumbnail vessel={card.vessel} active size={76} fillFraction={0.55} />
                  <span className="text-xs text-slate-500">{card.vessel.name}</span>
                </div>
                <div className="text-slate-300 font-mono text-lg" aria-hidden="true">
                  →
                </div>
                <div className="flex flex-col items-center gap-1">
                  <MiniGraphSvg points={card.pts} maxT={card.maxT} />
                  <span className="text-xs text-slate-500">Altura h vs. Tiempo t</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Offline PWA & Classroom Quick Callout */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Smartphone className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
            <span>Almacenamiento local, instalación PWA y uso en aula</span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Todos los recipientes personalizados que guardes en el Constructor y tu progreso en los
            28 retos permanecen guardados de forma local en tu dispositivo, sin cuentas ni registros.
            Puedes instalarla para trabajar sin conexión en el salón de clases.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToLab}
          className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start md:self-center"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          Ir al laboratorio
        </button>
      </section>
    </div>
  );
};
