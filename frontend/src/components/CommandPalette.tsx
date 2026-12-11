import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  Bot,
  KeyRound,
  LayoutDashboard,
  Moon,
  Search,
  Sliders,
  Sun,
  TrendingUp,
} from 'lucide-react';
import type { ThemeMode } from '@/utils/theme';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
}

interface CommandAction {
  id: string;
  label: string;
  section: 'Navigate' | 'Preferences';
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  perform: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  theme,
  onToggleTheme,
  onOpenAuth,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const actions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'nav-overview',
        label: 'Financial Overview',
        section: 'Navigate',
        hint: 'KPIs & spend trend',
        icon: LayoutDashboard,
        perform: () => navigate('/'),
      },
      {
        id: 'nav-explorer',
        label: 'Cost Explorer',
        section: 'Navigate',
        hint: 'Ledger, CSV import & rollups',
        icon: BarChart3,
        perform: () => navigate('/explorer'),
      },
      {
        id: 'nav-unit',
        label: 'Unit Economics',
        section: 'Navigate',
        hint: 'Feature gross margins & token unit cost',
        icon: TrendingUp,
        perform: () => navigate('/unit-economics'),
      },
      {
        id: 'nav-anomalies',
        label: 'Anomalies & Forecast',
        section: 'Navigate',
        hint: '30d confidence bands & Slack alerts',
        icon: AlertCircle,
        perform: () => navigate('/anomalies'),
      },
      {
        id: 'nav-investigator',
        label: 'AI Investigator',
        section: 'Navigate',
        hint: 'Copilot & remediation approvals',
        icon: Bot,
        perform: () => navigate('/investigator'),
      },
      {
        id: 'nav-operations',
        label: 'Operations & Billing',
        section: 'Navigate',
        hint: 'Plans, annotations, cron & cache',
        icon: Sliders,
        perform: () => navigate('/operations'),
      },
      {
        id: 'pref-theme',
        label: theme === 'dark' ? 'Switch to Daylight Mode' : 'Switch to Night Mode',
        section: 'Preferences',
        hint: 'Appearance',
        icon: theme === 'dark' ? Sun : Moon,
        perform: onToggleTheme,
      },
      {
        id: 'pref-auth',
        label: 'Sign In / Switch Role',
        section: 'Preferences',
        hint: 'Workspace access',
        icon: KeyRound,
        perform: onOpenAuth,
      },
    ],
    [navigate, theme, onToggleTheme, onOpenAuth]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q)) ||
        item.section.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].perform();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, filtered, activeIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-zinc-950/40 dark:bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800">
          <Search className="h-4 w-4 text-zinc-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace view or switch theme..."
            className="w-full bg-transparent text-sm text-zinc-950 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">No matching commands.</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.perform();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition ${
                    isSelected
                      ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? 'text-teal-600 dark:text-teal-400' : 'text-zinc-400'
                      }`}
                    />
                    <span className="font-medium truncate">{item.label}</span>
                  </div>
                  {item.hint && (
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0 ml-3">
                      {item.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
