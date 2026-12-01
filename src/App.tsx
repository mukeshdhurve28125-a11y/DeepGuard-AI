/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Lock, Menu, ScanSearch, UserCheck } from 'lucide-react';
import { useFirebase } from './context/FirebaseContext';
import { checkBackendHealth } from './services/api';
import {
  subscribeUserAnalyses,
  subscribeUserReports,
} from './services/detectionService';
import type {
  AnalysisResult,
  BackendHealthStatus,
  PageRoute,
  ReportRecord,
  ToastMessage,
} from './types/detection';
import { AuthModal } from './components/AuthModal';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/Toast';
import { About } from './pages/About';
import { ContentSafety } from './pages/ContentSafety';
import { Dashboard } from './pages/Dashboard';
import { Detection } from './pages/Detection';
import { History } from './pages/History';
import { Home } from './pages/Home';
import { Report } from './pages/Report';
import { Results } from './pages/Results';
import { URLAnalysis } from './pages/URLAnalysis';

const ROUTE_TITLES: Record<PageRoute, string> = {
  home: 'Home',
  dashboard: 'Dashboard',
  detection: 'Multimodal Detection',
  'video-detection': 'Video Detection',
  'image-detection': 'Image Detection',
  'audio-detection': 'Audio Detection',
  results: 'Results',
  'url-analysis': 'URL Analysis',
  history: 'Analysis History',
  reports: 'PDF Reports',
  'content-safety': 'Content Safety',
  about: 'About & Model Registry',
};

const VALID_ROUTES = new Set<PageRoute>(Object.keys(ROUTE_TITLES) as PageRoute[]);

function readRouteFromHash(): PageRoute {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#\/?/, '') as PageRoute;
  return VALID_ROUTES.has(raw) ? raw : 'home';
}

export default function App() {
  const { authUser, authReady, workspaceSettings } = useFirebase();

  const [route, setRoute] = useState<PageRoute>(() => readRouteFromHash());
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [realRecords, setRealRecords] = useState<AnalysisResult[]>([]);
  const [reportLogs, setReportLogs] = useState<ReportRecord[]>([]);
  const [selectedResult, setSelectedResult] = useState<AnalysisResult | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: PageRoute) => {
    setRoute(next);
    if (typeof window !== 'undefined') {
      const targetHash = next === 'home' ? '' : `#${next}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash || window.location.pathname);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(readRouteFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    void checkBackendHealth().then(setBackendHealth);
  }, []);

  // Attach Firestore real-time listeners strictly when Firebase Auth is ready and signed in
  useEffect(() => {
    if (!authReady || !authUser) {
      setRealRecords([]);
      setReportLogs([]);
      setSelectedResult(null);
      return;
    }

    const unsubAnalyses = subscribeUserAnalyses(authUser.uid, (items) => {
      setRealRecords(items);
      setSelectedResult((prev) => prev ?? items[0] ?? null);
    });

    const unsubReports = subscribeUserReports(authUser.uid, (reports) => {
      setReportLogs(reports);
    });

    return () => {
      unsubAnalyses();
      unsubReports();
    };
  }, [authReady, authUser]);

  const effectiveHealth: BackendHealthStatus | null = backendHealth
    ? (() => {
        const configuredCount = [
          workspaceSettings.visualEndpointUrl || (backendHealth.models?.visual === 'CONFIGURED' ? 'env' : ''),
          workspaceSettings.audioEndpointUrl || (backendHealth.models?.audio === 'CONFIGURED' ? 'env' : ''),
          workspaceSettings.avSyncEndpointUrl || (backendHealth.models?.av_sync === 'CONFIGURED' ? 'env' : ''),
        ].filter(Boolean).length;
        return {
          ...backendHealth,
          modelStatus:
            configuredCount === 3
              ? 'VALIDATED_MODEL_ACTIVE'
              : configuredCount > 0
                ? 'PARTIAL_MODEL_COVERAGE'
                : 'MODEL_NOT_CONFIGURED',
        };
      })()
    : null;

  const handleAnalysisComplete = useCallback((result: AnalysisResult) => {
    setSelectedResult(result);
    setRealRecords((prev) => [result, ...prev.filter((r) => r.id !== result.id)]);
  }, []);

  return (
    <>
      {route === 'home' ? (
        <Home onNavigate={navigate} />
      ) : (
        <div className="min-h-screen bg-[#080D18] text-[#F8FAFC] flex">
          <Sidebar
            currentRoute={route}
            mobileOpen={mobileSidebarOpen}
            hasLatestResult={selectedResult !== null}
            backendHealth={effectiveHealth}
            onNavigate={navigate}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-800/80 bg-[#080D18]/90 px-4 sm:px-8 py-3.5 backdrop-blur-md no-print">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="Open navigation menu"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-800 bg-[#101827] text-[#F8FAFC] lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="flex items-center gap-2 text-xs sm:text-sm text-[#94A3B8] truncate">
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className="hover:text-[#F8FAFC] whitespace-nowrap"
                  >
                    DeepGuard AI
                  </button>
                  <span aria-hidden="true">/</span>
                  <span className="font-medium text-[#F8FAFC] truncate">
                    {ROUTE_TITLES[route]}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-700 bg-[#101827] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#141F30] whitespace-nowrap shrink-0"
                >
                  {authUser ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-[#10B981]" />
                      <span className="max-w-[140px] truncate">{authUser.displayName}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 text-[#94A3B8]" />
                      <span>Sign In</span>
                    </>
                  )}
                </button>

                {route !== 'detection' && (
                  <button
                    type="button"
                    onClick={() => navigate('detection')}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0"
                  >
                    <ScanSearch className="h-3.5 w-3.5" />
                    Analyze Media
                  </button>
                )}
              </div>
            </header>

            <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-7xl w-full mx-auto">
              {route === 'dashboard' && (
                <Dashboard
                  realRecords={realRecords}
                  backendHealth={effectiveHealth}
                  onNavigate={navigate}
                  onSelectResult={setSelectedResult}
                />
              )}

              {(route === 'detection' ||
                route === 'video-detection' ||
                route === 'image-detection' ||
                route === 'audio-detection') && (
                <Detection
                  mode={
                    route === 'video-detection'
                      ? 'video'
                      : route === 'image-detection'
                        ? 'image'
                        : route === 'audio-detection'
                          ? 'audio'
                          : 'multimodal'
                  }
                  backendHealth={effectiveHealth}
                  onAnalysisComplete={handleAnalysisComplete}
                  onNavigate={navigate}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onToast={addToast}
                />
              )}

              {route === 'results' && (
                <Results result={selectedResult} onNavigate={navigate} onToast={addToast} />
              )}

              {route === 'url-analysis' && (
                <URLAnalysis
                  onAnalysisComplete={handleAnalysisComplete}
                  onNavigate={navigate}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onToast={addToast}
                />
              )}

              {route === 'history' && (
                <History
                  realRecords={realRecords}
                  onSelectResult={setSelectedResult}
                  onNavigate={navigate}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onToast={addToast}
                />
              )}

              {route === 'reports' && (
                <Report
                  selectedResult={selectedResult}
                  realRecords={realRecords}
                  reportLogs={reportLogs}
                  onSelectResult={setSelectedResult}
                  onNavigate={navigate}
                  onToast={addToast}
                />
              )}

              {route === 'content-safety' && (
                <ContentSafety latestResult={selectedResult} onToast={addToast} />
              )}

              {route === 'about' && (
                <About
                  backendHealth={effectiveHealth}
                  onNavigate={navigate}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onToast={addToast}
                />
              )}
            </main>
          </div>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onToast={addToast}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
