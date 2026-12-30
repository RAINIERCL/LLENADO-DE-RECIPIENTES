import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onFallbackAction?: () => void;
  fallbackLabel?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onFallbackAction,
  fallbackLabel = 'Manual de uso',
}) => {
  const { isInstallable, isInstalled, isIOS, isEmbedded, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // When already running as an installed standalone PWA, hide install button (show optional fallback CTA)
  if (isInstalled) {
    if (!onFallbackAction) return null;
    return (
      <button
        type="button"
        onClick={onFallbackAction}
        className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
      >
        {fallbackLabel}
      </button>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        Instalar app
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 id="pwa-guide-title" className="text-lg font-bold text-slate-900">
                Instalar Llenado de Recipientes
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar instrucciones"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>
                  Abre esta página en <strong>Safari</strong> (en tu iPhone o iPad).
                </li>
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior del navegador.
                </li>
                <li>
                  Desplázate y elige <strong>Agregar a inicio</strong> para usarla sin conexión.
                </li>
              </ol>
            ) : isEmbedded ? (
              <div className="mt-3 space-y-2.5 text-sm text-slate-600 leading-relaxed">
                <p>
                  Estás viendo la aplicación dentro de una vista incrustada (como Google Sites). Para
                  instalarla como aplicación independiente y usarla sin internet:
                </p>
                <ol className="space-y-1.5 list-decimal pl-5">
                  <li>Abre el enlace directo de la aplicación en una pestaña propia de Chrome o Edge.</li>
                  <li>
                    Presiona el botón <strong>Instalar app</strong> o el ícono de instalación en la
                    barra de direcciones.
                  </li>
                </ol>
              </div>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>
                  En <strong>Chrome o Edge</strong>, busca el ícono de instalación en el extremo
                  derecho de la barra de direcciones.
                </li>
                <li>
                  En <strong>Android</strong>, abre el menú del navegador (tres puntos) y toca{' '}
                  <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                </li>
                <li>
                  Una vez instalada, tus recipientes creados y tu progreso en retos se conservan
                  localmente incluso sin conexión.
                </li>
              </ol>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Modo sin conexión · Tus recipientes y avances siguen guardados localmente</span>
    </div>
  );
};
