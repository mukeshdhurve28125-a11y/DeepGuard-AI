import {
  AudioWaveform,
  Cpu,
  FileImage,
  FileSearch,
  FileText,
  FileVideo,
  History,
  Home,
  Info,
  LayoutDashboard,
  Link2,
  ScanSearch,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { BackendHealthStatus, PageRoute } from '../types/detection';

interface SidebarProps {
  currentRoute: PageRoute;
  mobileOpen: boolean;
  hasLatestResult: boolean;
  backendHealth: BackendHealthStatus | null;
  onNavigate: (route: PageRoute) => void;
  onCloseMobile: () => void;
}

export function Sidebar({
  currentRoute,
  mobileOpen,
  hasLatestResult,
  backendHealth,
  onNavigate,
  onCloseMobile,
}: SidebarProps) {
  const primaryNav: Array<{ label: string; route: PageRoute; icon: typeof LayoutDashboard }> = [
    { label: 'Home', route: 'home', icon: Home },
    { label: 'Dashboard', route: 'dashboard', icon: LayoutDashboard },
    { label: 'Multimodal Detection', route: 'detection', icon: ScanSearch },
    { label: 'Video Detection', route: 'video-detection', icon: FileVideo },
    { label: 'Image Detection', route: 'image-detection', icon: FileImage },
    { label: 'Audio Detection', route: 'audio-detection', icon: AudioWaveform },
    { label: 'Results', route: 'results', icon: FileSearch },
    { label: 'URL Analysis', route: 'url-analysis', icon: Link2 },
    { label: 'Analysis History', route: 'history', icon: History },
    { label: 'PDF Reports', route: 'reports', icon: FileText },
  ];

  const secondaryNav: Array<{ label: string; route: PageRoute; icon: typeof Info }> = [
    { label: 'Content Safety', route: 'content-safety', icon: ShieldAlert },
    { label: 'About & Model Registry', route: 'about', icon: Info },
  ];

  const handleSelect = (route: PageRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#101827] border-r border-slate-800/80 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-5">
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="text-left font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            DeepGuard AI
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#141F30] hover:text-[#F8FAFC] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;
            const showNotice = item.route === 'results' && !hasLatestResult;

            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                className={`flex w-full min-h-[38px] items-center justify-between gap-2.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#141F30] text-[#10B981] border border-[#10B981]/25'
                    : 'border border-transparent text-[#94A3B8] hover:bg-[#141F30]/60 hover:text-[#F8FAFC]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {showNotice && (
                  <span className="text-[11px] font-normal text-slate-500">Empty</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="my-4 border-t border-slate-800/80" />

        <nav aria-label="Module and documentation navigation" className="space-y-1">
          {secondaryNav.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;

            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                className={`flex w-full min-h-[38px] items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#141F30] text-[#10B981] border border-[#10B981]/25'
                    : 'border border-transparent text-[#94A3B8] hover:bg-[#141F30]/60 hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => handleSelect('about')}
          className="w-full rounded-lg border border-slate-800 bg-[#141F30]/80 p-3 text-left transition-colors hover:border-slate-700 hover:bg-[#141F30]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-medium text-[#F8FAFC]">
              <Cpu className="h-3.5 w-3.5 text-[#10B981]" />
              Model Registry
            </span>
            <span
              className={`text-[11px] font-medium ${
                backendHealth?.modelStatus === 'VALIDATED_MODEL_ACTIVE'
                  ? 'text-[#10B981]'
                  : 'text-[#F59E0B]'
              }`}
            >
              {backendHealth?.modelStatus === 'VALIDATED_MODEL_ACTIVE'
                ? 'Active'
                : 'Unconfigured'}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-[11px] text-[#94A3B8]">
            {backendHealth?.modelStatus || 'MODEL_NOT_CONFIGURED'}
          </p>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full overflow-y-auto">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
