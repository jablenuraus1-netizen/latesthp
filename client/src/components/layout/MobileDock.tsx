import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Siren,
  Star,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import { isNavItemActive, NAV_GROUPS, NAV_ITEMS, NavGroupId } from '../../lib/constants';
import { getNavIcon } from '../../lib/navIcons';
import { usePermission } from '../../hooks/usePermission';
import { useFavoritesStore } from '../../store/favorites.store';
import { useUiStore } from '../../store/ui.store';

export function MobileDock() {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasRole } = usePermission();
  const { pinned, togglePin } = useFavoritesStore();
  const { darkMode, toggleDarkMode } = useUiStore();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedGroup, setExpandedGroup] = useState<NavGroupId | null>('overview');

  useEffect(() => {
    setSheetOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  const dockItems = [
    { label: 'Overview', to: '/', icon: LayoutDashboard },
    { label: 'Patients', to: '/patients', icon: UserRound },
    { label: 'Appointments', to: '/appointments', icon: CalendarCheck },
    { label: 'Emergency', to: '/emergency', icon: Siren },
  ];

  const accessibleGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return NAV_GROUPS.map((g) => {
      const items = NAV_ITEMS.filter((i) => {
        if (i.groupId !== g.id) return false;
        if (i.roles && !hasRole(...i.roles)) return false;
        if (!q) return true;
        return (
          i.label.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          g.label.toLowerCase().includes(q) ||
          (i.subGroup ?? '').toLowerCase().includes(q)
        );
      });
      return { ...g, items };
    }).filter((g) => g.items.length > 0);
  }, [hasRole, search]);

  return (
    <>
      {/* Fixed Bottom Navigation Dock (mobile < 768px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#232A3F] text-[#EEF0F6] border-t border-[#EEF0F6]/12 px-2 py-1.5 flex items-center justify-around"
      >
        {dockItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className={`min-h-[44px] min-w-[44px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-[#7FD1C3] text-[#232A3F] font-semibold'
                  : 'text-[#EEF0F6]/75 hover:text-[#EEF0F6]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-expanded={sheetOpen}
          className={`min-h-[44px] min-w-[44px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            sheetOpen
              ? 'bg-[#7FD1C3] text-[#232A3F] font-semibold'
              : 'text-[#EEF0F6]/75 hover:text-[#EEF0F6]'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile Menu Bottom Sheet */}
      {sheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-[#141824]/65 backdrop-blur-[2px]"
          onClick={() => setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hospital modules menu"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85vh] rounded-t-[24px] bg-[#232A3F] text-[#EEF0F6] border-t border-[#EEF0F6]/15 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#EEF0F6]/12 shrink-0">
              <div>
                <p className="text-base font-bold">Evercare HMS Menu</p>
                <p className="text-xs text-[#EEF0F6]/60">All clinical &amp; operational modules</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label="Toggle theme"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-[#141824] flex items-center justify-center text-[#EEF0F6]"
                >
                  {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close menu"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-[#141824] flex items-center justify-center text-[#EEF0F6]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="px-4 py-3 border-b border-[#EEF0F6]/10 shrink-0">
              <div className="relative">
                <Search className="h-5 w-5 text-[#EEF0F6]/50 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search pages..."
                  className="w-full min-h-[44px] rounded-full bg-[#141824] border border-[#EEF0F6]/15 pl-11 pr-4 text-sm text-[#EEF0F6] placeholder:text-[#EEF0F6]/45 outline-none focus:border-[#7FD1C3]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto hms-scroll p-4 space-y-2">
              {accessibleGroups.map((group) => {
                const isOpen = Boolean(search.trim()) || expandedGroup === group.id;
                const GroupIcon = getNavIcon(group.icon);
                return (
                  <div key={group.id} className="rounded-2xl bg-[#1A2030] border border-[#EEF0F6]/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedGroup((curr) => (curr === group.id ? null : group.id))}
                      className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-left text-sm font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <GroupIcon className="h-5 w-5 text-[#7FD1C3]" />
                        <span>{group.label}</span>
                      </span>
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    {isOpen && (
                      <div className="px-2 pb-2 space-y-1">
                        {group.items.map((item) => {
                          const Icon = getNavIcon(item.icon);
                          const active = isNavItemActive(item.to, location.pathname, location.search);
                          const isPin = pinned.includes(item.to);
                          return (
                            <div key={item.to} className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  navigate(item.to);
                                  setSheetOpen(false);
                                }}
                                className={`flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 rounded-2xl px-3.5 py-2 text-left ${
                                  active
                                    ? 'bg-[#7FD1C3] text-[#232A3F]'
                                    : 'text-[#EEF0F6]/90 hover:bg-[#EEF0F6]/10'
                                }`}
                              >
                                <Icon className="h-5 w-5 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className={`text-sm truncate ${active ? 'font-bold' : 'font-semibold'}`}>
                                    {item.label}
                                  </p>
                                  <p
                                    className={`text-[11px] truncate ${
                                      active ? 'text-[#232A3F]/80' : 'text-[#EEF0F6]/55'
                                    }`}
                                  >
                                    {item.description}
                                  </p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => togglePin(item.to)}
                                aria-label={isPin ? `Unpin ${item.label}` : `Pin ${item.label}`}
                                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center ${
                                  isPin ? 'text-[#FBEBB5]' : 'text-[#EEF0F6]/35'
                                }`}
                              >
                                <Star className={`h-4 w-4 ${isPin ? 'fill-current' : ''}`} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
