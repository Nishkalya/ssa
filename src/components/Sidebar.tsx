import React, { memo, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Database,
  Building2,
  Boxes,
  ClipboardList,
  ArrowDownToLine,
  ReceiptText,
  CreditCard,
  Wallet,
  Send,
  Server,
  Scale,
  BarChart3,
  CalendarCheck,
  Banknote,
  ShieldCheck,
  Users,
  ShieldAlert,
  Search,
  LogOut,
  X,
  ArrowLeftRight,
  SlidersHorizontal,
} from 'lucide-react';
import { ERP_MODULES, filterScreens, getPermittedModules } from '../utils/userManagement';
import { getModuleShortcutHint } from '../utils/keyboardShortcuts';
import { ERPUser } from '../types/erp';

interface SidebarProps {
  activeScreenId: string;
  onSelectScreen: (moduleId: string) => void;
  onPrefetchScreen?: (moduleId: string) => void;
  currentUser: ERPUser;
  onSignOut?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  LayoutDashboard,
  Database,
  Building2,
  Boxes,
  ClipboardList,
  ArrowDownToLine,
  ReceiptText,
  CreditCard,
  Wallet,
  Send,
  Server,
  Scale,
  BarChart3,
  CalendarCheck,
  Banknote,
  ShieldCheck,
  Users,
  ShieldAlert,
  ArrowLeftRight,
  SlidersHorizontal,
};

export const Sidebar: React.FC<SidebarProps> = memo(({
  activeScreenId,
  onSelectScreen,
  onPrefetchScreen,
  currentUser,
  onSignOut,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const permittedModules = useMemo(
    () => getPermittedModules(currentUser, ERP_MODULES),
    [currentUser]
  );
  const filteredModules = useMemo(
    () => filterScreens(permittedModules, searchQuery),
    [permittedModules, searchQuery]
  );

  const sidebarContent = (
    <aside className="w-[240px] max-w-[82vw] bg-white border-r border-slate-200/90 flex flex-col h-dvh select-none shrink-0 safe-area-bottom">
      {/* Top Brand Header */}
      <div className="p-4 pb-3 flex items-start gap-3 border-b border-transparent">
        {/* Black rounded square SA badge */}
        <div className="w-9 h-9 bg-black rounded-lg flex items-center justify-center text-white font-bold text-xs tracking-tight shrink-0 shadow-xs">
          SA
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-[13px] font-bold text-slate-900 tracking-tight leading-none uppercase">
            SHOBHIT SALES
          </h1>
          <h2 className="text-[13px] font-bold text-slate-900 tracking-tight leading-tight uppercase">
            AGENCIES
          </h2>
          <p className="text-[11px] text-slate-400 font-normal leading-tight mt-0.5">
            Business workspace
          </p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Search screens input */}
      <div className="px-4 py-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search screens..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-700 focus:border-emerald-700 transition-shadow"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* WORKSPACE Category header */}
      <div className="px-4 pt-3 pb-1">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          WORKSPACE
        </span>
      </div>

      {/* Navigation Modules list */}
      <nav className="flex-1 overflow-y-auto px-2 space-y-0.5 custom-scrollbar pb-3">
        {filteredModules.map((module) => {
          const IconComponent = ICON_MAP[module.iconName] || ShieldCheck;
          const isActive = module.id === activeScreenId;
          const shortcutHint = getModuleShortcutHint(module.id);

          return (
            <button
              key={module.id}
              type="button"
              onMouseEnter={() => onPrefetchScreen?.(module.id)}
              onTouchStart={() => onPrefetchScreen?.(module.id)}
              onClick={() => {
                onSelectScreen(module.id);
                if (onCloseMobile) onCloseMobile();
              }}
              aria-keyshortcuts={shortcutHint || undefined}
              title={shortcutHint ? `${module.name} (${shortcutHint})` : module.name}
              className={`w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-lg text-[13px] font-medium transition-colors text-left cursor-pointer ${
                isActive
                  ? 'bg-[#115e38] text-white shadow-xs font-semibold'
                  : 'text-slate-700 hover:bg-slate-100/80 active:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              <IconComponent
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-white' : 'text-slate-700'
                }`}
              />
              <span className="truncate flex-1">{module.name}</span>
              {shortcutHint && (
                <kbd
                  className={`erp-kbd shrink-0 hidden sm:inline-flex ${
                    isActive ? 'erp-kbd-dark' : 'opacity-70'
                  }`}
                >
                  {shortcutHint}
                </kbd>
              )}
            </button>
          );
        })}

        {filteredModules.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            No screens found matching &quot;{searchQuery}&quot;
          </div>
        )}
      </nav>

      {/* User profile & Sign out footer */}
      <div className="p-3 border-t border-slate-200/90 bg-white">
        <div className="px-1 mb-2">
          <div className="text-xs font-semibold text-slate-900 leading-tight">
            {currentUser.name}
          </div>
          <div className="text-[11px] text-slate-400 font-normal leading-tight mt-0.5">
            {currentUser.userId} · {currentUser.role}
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 py-2 lg:py-1.5 px-3 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 active:bg-slate-100 hover:text-slate-900 hover:border-slate-300 transition-colors shadow-2xs cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-slate-500" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop view (1024px+) */}
      <div className="hidden lg:block">{sidebarContent}</div>

      {/* Mobile & Tablet drawer backdrop (< 1024px) */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Mobile & Tablet drawer (< 1024px) */}
      <div
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden transition-transform duration-150 ease-out will-change-transform ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
});
Sidebar.displayName = 'Sidebar';
