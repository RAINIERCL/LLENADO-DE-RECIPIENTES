/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { LabView } from './components/LabView';
import { ChallengesView } from './components/ChallengesView';
import { BuilderView } from './components/BuilderView';
import { ManualView } from './components/ManualView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  SavedCustomVessel,
  loadSavedCustomVessels,
  persistSavedCustomVessels,
} from './storage/localStore';

type AppTab = 'lab' | 'challenges' | 'builder' | 'manual';

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'lab', label: 'Laboratorio' },
  { id: 'challenges', label: 'Retos' },
  { id: 'builder', label: 'Constructor' },
  { id: 'manual', label: 'Manual' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('lab');
  const [savedVessels, setSavedVessels] = useState<SavedCustomVessel[]>(() =>
    loadSavedCustomVessels()
  );
  const [pendingLabVesselId, setPendingLabVesselId] = useState<string | null>(null);

  useEffect(() => {
    persistSavedCustomVessels(savedVessels);
  }, [savedVessels]);

  const handleSaveVessel = useCallback((record: SavedCustomVessel) => {
    setSavedVessels((prev) => {
      const exists = prev.some((v) => v.id === record.id);
      if (exists) {
        return prev.map((v) => (v.id === record.id ? record : v));
      }
      return [record, ...prev];
    });
  }, []);

  const handleDeleteVessel = useCallback((id: string) => {
    setSavedVessels((prev) => prev.filter((v) => v.id !== id));
  }, []);

  const handleOpenSavedInLab = useCallback((id: string) => {
    setPendingLabVesselId(id);
    setActiveTab('lab');
  }, []);

  const handleConsumePendingVessel = useCallback(() => {
    setPendingLabVesselId(null);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar: Strict 3-zone contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lab')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-sky-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
          >
            Llenado de Recipientes
          </button>

          {/* Zone 2: 4 clean single-line text navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    isActive
                      ? 'text-sky-700 border-sky-600 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (PWA Install Button, or Manual fallback when already installed) */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton
              onFallbackAction={() => setActiveTab(activeTab === 'manual' ? 'lab' : 'manual')}
              fallbackLabel={activeTab === 'manual' ? 'Ir al laboratorio' : 'Manual de uso'}
            />
          </div>
        </div>

        {/* Mobile / Narrow Google Sites embed nav strip */}
        <nav
          aria-label="Navegación móvil"
          className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-5 overflow-x-auto text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  isActive
                    ? 'text-sky-700 border-sky-600 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'lab' && (
          <LabView
            savedVessels={savedVessels}
            initialVesselId={pendingLabVesselId}
            onConsumeInitialVessel={handleConsumePendingVessel}
          />
        )}
        {activeTab === 'challenges' && <ChallengesView />}
        {activeTab === 'builder' && (
          <BuilderView
            savedVessels={savedVessels}
            onSaveVessel={handleSaveVessel}
            onDeleteVessel={handleDeleteVessel}
            onOpenInLab={handleOpenSavedInLab}
          />
        )}
        {activeTab === 'manual' && <ManualView onGoToLab={() => setActiveTab('lab')} />}
      </main>

      {/* Quiet minimal educational footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Matemáticas · Secundaria · Variación lineal y no lineal</span>
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className="text-slate-600 hover:text-sky-700 underline underline-offset-2"
          >
            Guía de uso y descargas (PDF / HTML)
          </button>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
