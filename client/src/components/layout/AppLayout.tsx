import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  ChevronDown,
  ChevronRight,
  Compass,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { NAV_ITEMS } from '../../lib/constants';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { usePermission } from '../../hooks/usePermission';
import { useLanguage, LanguageToggle } from '../../i18n/LanguageContext';
import { fmtEnum } from '../../lib/utils';
import { Button, Input } from '../ui/Primitives';
import { Avatar } from '../ui/Avatar';

function getItemAbbr(label: string): string {
  const words = label
    .replace(/[()&/.,-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '•';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { darkMode, toggleDarkMode, sidebarCollapsed, toggleSidebarCollapsed } = useUiStore();
  const { hasRole } = usePermission();
  const { t, tn } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);
  const sidebarNavRef = useRef<HTMLElement | null>(null);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [navFilter, setNavFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const uniqueModuleCount = useMemo(() => new Set(NAV_ITEMS.map((i) => i.to)).size, []);

  const portalOptions = [
    ...(hasRole('ADMIN') ? [{ label: t('Admin Dashboard'), to: '/' }] : [{ label: t('Operations Dashboard'), to: '/dashboard' }]),
    ...(hasRole('ADMIN', 'DOCTOR') ? [{ label: t('Doctor Portal'), to: '/portal/doctor' }] : []),
    ...(hasRole('ADMIN', 'NURSE') ? [{ label: t('Nurse Portal'), to: '/portal/nurse' }] : []),
    ...(hasRole('ADMIN', 'RECEPTIONIST') ? [{ label: t('Receptionist Portal'), to: '/portal/receptionist' }] : []),
    { label: t('Patient Portal'), to: '/portal' },
  ];

  const currentPortalValue =
    portalOptions.find((p) => p.to === location.pathname)?.to ??
    (location.pathname === '/dashboard' && hasRole('ADMIN')
      ? '/'
      : location.pathname === '/' && hasRole('DOCTOR') && !hasRole('ADMIN')
        ? '/portal/doctor'
        : location.pathname === '/' && hasRole('NURSE') && !hasRole('ADMIN')
          ? '/portal/nurse'
          : location.pathname === '/' && hasRole('RECEPTIONIST') && !hasRole('ADMIN')
            ? '/portal/receptionist'
            : '');

  // Scroll main pane and window back to top whenever route changes
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0 });
    window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname, location.search]);

  // Auto-expand the group containing the active route and scroll the active link into view
  useEffect(() => {
    const active = NAV_ITEMS.find((i) => i.to === location.pathname);
    if (active) {
      setCollapsed((prev) => ({ ...prev, [active.group]: false }));
    }
    const raf = window.requestAnimationFrame(() => {
      const el = sidebarNavRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
      el?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [location.pathname, sidebarCollapsed]);

  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));
  const q = navFilter.trim().toLowerCase();

  const toggleGroup = (g: string) => setCollapsed((prev) => ({ ...prev, [g]: !prev[g] }));

  const renderLinks = (isRail = false) => {
    if (isRail) {
      const visibleItems = NAV_ITEMS.filter((i) => !i.roles || hasRole(...i.roles));
      return (
        <nav ref={sidebarNavRef} className="flex-1 overflow-y-auto p-2 space-y-1 flex flex-col items-center">
          {visibleItems.map((item) => {
            const label = t(item.label);
            const abbr = getItemAbbr(item.label);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end
                title={`${label} · ${t(item.group)}`}
                aria-label={label}
                className={({ isActive }) =>
                  `flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tracking-tight transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`
                }
              >
                {abbr}
              </NavLink>
            );
          })}
        </nav>
      );
    }

    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={navFilter}
              onChange={(e) => setNavFilter(e.target.value)}
              placeholder={t('Filter modules...')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
        <nav ref={sidebarNavRef} className="flex-1 overflow-y-auto p-3 space-y-2">
          {groups.map((group) => {
            const groupLabel = t(group);
            const visible = NAV_ITEMS.filter((i) => {
              if (i.roles && !hasRole(...i.roles)) return false;
              if (!q) return i.group === group;
              const itemLabel = t(i.label);
              return (
                i.group === group &&
                (i.label.toLowerCase().includes(q) ||
                  itemLabel.toLowerCase().includes(q) ||
                  group.toLowerCase().includes(q) ||
                  groupLabel.toLowerCase().includes(q))
              );
            });
            if (visible.length === 0) return null;
            const isClosed = !q && Boolean(collapsed[group]);
            return (
              <div key={group} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <span className="truncate">{groupLabel}</span>
                  {isClosed ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                </button>
                {!isClosed && (
                  <div className="space-y-0.5 pl-1">
                    {visible.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          `block rounded-lg px-3 py-1.5 text-sm font-medium transition-colors truncate ${
                            isActive
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`
                        }
                      >
                        {t(item.label)}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Fixed Independent-Scroll Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col shrink-0 h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-[width] duration-200 ${
          sidebarCollapsed ? 'md:w-16' : 'md:w-64'
        }`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-200 dark:border-slate-800 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-4'
          }`}
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            <button
              type="button"
              onClick={() => (sidebarCollapsed ? toggleSidebarCollapsed() : navigate('/'))}
              title={sidebarCollapsed ? t('Expand sidebar') : t('Evercare HMS')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
            >
              <Activity className="h-5 w-5" />
            </button>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight truncate">{t('Evercare HMS')}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  {tn(uniqueModuleCount)} {t('Modules Live')}
                </p>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={t('Collapse sidebar')}
              aria-label={t('Collapse sidebar')}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
        {sidebarCollapsed && (
          <div className="flex justify-center border-b border-slate-200 dark:border-slate-800 py-2 shrink-0">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={t('Expand sidebar')}
              aria-label={t('Expand sidebar')}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 flex flex-col">{renderLinks(sidebarCollapsed)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col h-full bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <div className="min-w-0">
                <span className="font-bold truncate block leading-tight">{t('Evercare HMS')}</span>
                <span className="text-[11px] text-slate-500 truncate block">
                  {tn(uniqueModuleCount)} {t('Modules Live')}
                </span>
              </div>
              <Button variant="ghost" onClick={() => setMobileOpen(false)} aria-label={t('Close')}><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 min-h-0">{renderLinks(false)}</div>
          </aside>
        </div>
      )}

      {/* Main Scroll Pane */}
      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <header className="shrink-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 md:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-md min-w-0">
            <Button variant="ghost" className="md:hidden p-2 shrink-0" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </Button>
            <div className="relative hidden sm:block w-full">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input placeholder={t('Quick search patients, staff, records...')} className="pl-9" />
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageToggle />
            <div className="hidden lg:flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1">
              <Compass className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <label htmlFor="portal-switcher" className="sr-only">{t('Switch Portal View')}</label>
              <select
                id="portal-switcher"
                value={currentPortalValue}
                onChange={(e) => {
                  if (e.target.value) navigate(e.target.value);
                }}
                className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer pr-1 whitespace-nowrap"
                title={t('Switch Portal View')}
              >
                <option value="" disabled>{t('Switch Portal...')}</option>
                {portalOptions.map((opt) => (
                  <option key={opt.to} value={opt.to} className="bg-white dark:bg-slate-900">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <Button variant="ghost" onClick={toggleDarkMode} aria-label={t('Toggle theme')}>
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" onClick={() => navigate('/notifications')} aria-label={t('Notifications')}><Bell className="h-4 w-4" /></Button>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="hidden sm:flex items-center gap-2.5 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-right"
              title={t('Open Profile & Security')}
            >
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{user?.firstName} {user?.lastName}</p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{fmtEnum(user?.roles[0])}</p>
              </div>
              <Avatar
                src={user?.avatarUrl}
                name={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'User'}
                size="sm"
              />
            </button>
            <Button variant="secondary" onClick={() => { logout(); navigate('/login'); }} title={t('Sign out')}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
