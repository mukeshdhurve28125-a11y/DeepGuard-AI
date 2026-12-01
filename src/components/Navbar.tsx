import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { PageRoute } from '../types/detection';

interface NavbarProps {
  currentRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
}

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; route: PageRoute }> = [
    { label: 'Home', route: 'home' },
    { label: 'Dashboard', route: 'dashboard' },
    { label: 'Detect Media', route: 'detection' },
    { label: 'History', route: 'history' },
    { label: 'About', route: 'about' },
  ];

  const handleNav = (route: PageRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#080D18]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="text-left font-display text-xl font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] rounded-md"
        >
          DeepGuard AI
        </button>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
                  active
                    ? 'border-[#10B981] text-[#F8FAFC]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('detection')}
            className="hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            Analyze Media
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-800 bg-[#101827] text-[#F8FAFC] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-800 bg-[#101827] px-6 py-4 md:hidden">
          <nav className="flex flex-col gap-2">
            {navItems.map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`min-h-[44px] rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                  currentRoute === item.route
                    ? 'bg-[#141F30] text-[#10B981]'
                    : 'text-[#94A3B8] hover:bg-[#141F30] hover:text-[#F8FAFC]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav('detection')}
              className="mt-2 min-h-[44px] rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-[#080D18]"
            >
              Analyze Media
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
