import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HeartPulse,
  LogOut,
  Search,
  Star,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { isNavItemActive, NAV_GROUPS, NAV_ITEMS, NavGroupId, NavItem } from '../../lib/constants';
import { getNavIcon } from '../../lib/navIcons';
import { useAuthStore } from '../../store/auth.store';
import { useFavoritesStore } from '../../store/favorites.store';
import { usePermission } from '../../hooks/usePermission';
import { Avatar } from '../ui/Avatar';

const COLLAPSE_STORAGE_KEY = 'evercare_sidebar_collapsed_v2';

function readInitialCollapsed(): { collapsed: boolean; manual: boolean } {
  try {
    const saved = localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (saved === '1') return { collapsed: true, manual: true };
    if (saved === '0') return { collapsed: false, manual: true };
  } catch {
    // ignore
  }
  const isTablet = typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1280;
  return { collapsed: isTablet, manual: false };
}

export function SidebarRail() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { hasRole } = usePermission();
  const { pinned, togglePin } = useFavoritesStore();
  const navigate = useNavigate();
  const location = useLocation();

  const initial = useMemo(() => readInitialCollapsed(), []);
  const [collapsed, setCollapsed] = useState<boolean>(initial.collapsed);
  const [manualOverride, setManualOverride] = useState<boolean>(initial.manual);
  const [expandedGroupId, setExpandedGroupId] = useState<NavGroupId | null>('overview');
  const [groupFilter, setGroupFilter] = useState('');
  const [collapsedFlyoutGroup, setCollapsedFlyoutGroup] = useState<NavGroupId | null>(null);
  const [hoveredCollapsedGroup, setHoveredCollapsedGroup] = useState<{
    id: NavGroupId;
    label: string;
    top: number;
    left: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);
  const collapsedBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Responsive breakpoint sync: 1280px+ full rail, 768-1279px compact rail stays (unless user manually toggled)
  useEffect(() => {
    if (manualOverride) return;
    const onResize = () => {
      const isTablet = window.innerWidth >= 768 && window.innerWidth < 1280;
      setCollapsed(isTablet);
      setCollapsedFlyoutGroup(null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [manualOverride]);

  const visibleItemsByGroup = useMemo(() => {
    const map = new Map<NavGroupId, NavItem[]>();
    for (const group of NAV_GROUPS) {
      map.set(group.id, []);
    }
    for (const item of NAV_ITEMS) {
      if (item.roles && !hasRole(...item.roles)) continue;
      map.get(item.groupId)?.push(item);
    }
    for (const [gId, list] of map.entries()) {
      const sorted = [...list].sort((a, b) => {
        const aPin = pinned.includes(a.to) ? 1 : 0;
        const bPin = pinned.includes(b.to) ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        const aImp = a.important ? 1 : 0;
        const bImp = b.important ? 1 : 0;
        return bImp - aImp;
      });
      map.set(gId, sorted);
    }
    return map;
  }, [hasRole, pinned]);

  const visibleGroups = useMemo(
    () => NAV_GROUPS.filter((g) => (visibleItemsByGroup.get(g.id)?.length ?? 0) > 0),
    [visibleItemsByGroup],
  );

  const activeItem = useMemo(
    () =>
      NAV_ITEMS.find(
        (item) =>
          isNavItemActive(item.to, location.pathname, location.search) &&
          (!item.roles || hasRole(...item.roles)),
      ),
    [location.pathname, location.search, hasRole],
  );

  const activeGroupId: NavGroupId = activeItem?.groupId ?? visibleGroups[0]?.id ?? 'overview';

  // Auto-expand the group containing the active route & scroll active item into view
  useEffect(() => {
    setExpandedGroupId(activeGroupId);
    setGroupFilter('');
    setCollapsedFlyoutGroup(null);
    const t = window.setTimeout(() => {
      activeItemRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [activeGroupId, location.pathname, location.search]);

  // Close collapsed flyout on outside click / Esc
  useEffect(() => {
    if (!collapsedFlyoutGroup) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setCollapsedFlyoutGroup(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCollapsedFlyoutGroup(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [collapsedFlyoutGroup]);

  const toggleCollapsed = () => {
    setManualOverride(true);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      setCollapsedFlyoutGroup(null);
      setHoveredCollapsedGroup(null);
      return next;
    });
  };

  const handleGroupClick = (groupId: NavGroupId) => {
    if (collapsed) {
      setCollapsedFlyoutGroup((curr) => (curr === groupId ? null : groupId));
      setGroupFilter('');
      return;
    }
    setGroupFilter('');
    setExpandedGroupId((curr) => (curr === groupId ? null : groupId));
  };

  const selectRoute = (to: string) => {
    navigate(to);
    setCollapsedFlyoutGroup(null);
  };

  const handleLogout = () => {
    logout();
    toast.success('Workspace session reset to Super Admin');
    navigate('/');
  };

  const showCollapsedTooltip = (groupId: NavGroupId, label: string) => {
    if (!collapsed || collapsedFlyoutGroup) return;
    const rect = collapsedBtnRefs.current[groupId]?.getBoundingClientRect();
    if (!rect) return;
    setHoveredCollapsedGroup({
      id: groupId,
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const filterItems = (items: NavItem[], q: string) => {
    const query = q.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(query) ||
        i.description.toLowerCase().includes(query) ||
        (i.subGroup ?? '').toLowerCase().includes(query) ||
        i.to.toLowerCase().includes(query),
    );
  };

  const groupItemsWithSubgroups = (items: NavItem[]) => {
    const hasSub = items.some((i) => Boolean(i.subGroup));
    if (!hasSub) return null;
    const map = new Map<string, NavItem[]>();
    for (const item of items) {
      const key = item.subGroup || 'Modules';
      const arr = map.get(key) ?? [];
      arr.push(item);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  };

  const collapsedFlyoutMeta = collapsedFlyoutGroup
    ? visibleGroups.find((g) => g.id === collapsedFlyoutGroup) ?? null
    : null;
  const collapsedFlyoutItems = collapsedFlyoutGroup
    ? filterItems(visibleItemsByGroup.get(collapsedFlyoutGroup) ?? [], groupFilter)
    : [];

  return (
    <div ref={containerRef} className="hidden md:flex py-3 pl-3 shrink-0 z-40 relative">
      {/* Floating Rounded Sidebar Card (76px compact on Tablet 768-1279px, 264px full rail on Desktop 1280px+) */}
      <aside
        aria-label="Primary navigation"
        className={`${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        } h-full rounded-[24px] bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] border border-[#232A3F]/8 dark:border-[#EEF0F6]/10 shadow-[0_10px_35px_rgba(35,42,63,0.07)] dark:shadow-2xl flex flex-col overflow-hidden transition-[width] duration-200 ease-out`}
      >
        {/* Top Brand Header */}
        <div className={`pt-4 pb-3 shrink-0 ${collapsed ? 'px-3' : 'px-4'}`}>
          <div className={`flex items-center ${collapsed ? 'flex-col gap-2.5' : 'justify-between gap-2'}`}>
            <button
              type="button"
              onClick={() => navigate('/')}
              title="Evercare HMS — Core Overview"
              className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] rounded-xl"
            >
              <span className="h-10 w-10 rounded-2xl bg-[#232A3F] dark:bg-[#7FD1C3] text-[#7FD1C3] dark:text-[#232A3F] flex items-center justify-center shadow-sm shrink-0">
                <HeartPulse className="h-5 w-5" />
              </span>
              {!collapsed && (
                <span className="text-[19px] font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6] truncate">
                  Evercare
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#232A3F]/60 dark:text-[#EEF0F6]/65 hover:text-[#232A3F] dark:hover:text-[#EEF0F6] hover:bg-[#F6F3EC] dark:hover:bg-[#141824] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          {!collapsed && (
            <div className="mt-2.5 flex items-center gap-2 pl-0.5 text-xs font-medium text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span className="truncate">Hospital Command · Live Ops</span>
            </div>
          )}
        </div>

        {/* Scrollable Accordion Group List */}
        <nav
          aria-label="Hospital modules"
          className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden hms-scroll pb-3 ${
            collapsed ? 'px-2.5 space-y-1.5 flex flex-col items-center' : 'px-3 space-y-1'
          }`}
        >
          {visibleGroups.map((group) => {
            const GroupIcon = getNavIcon(group.icon);
            const rawItems = visibleItemsByGroup.get(group.id) ?? [];
            const isActiveGroup = activeGroupId === group.id;
            const isExpanded = !collapsed && expandedGroupId === group.id;
            const isPillHighlighted =
              isExpanded || (collapsed && (collapsedFlyoutGroup === group.id || isActiveGroup));
            const filteredItems = isExpanded ? filterItems(rawItems, groupFilter) : [];
            const subGrouped = isExpanded ? groupItemsWithSubgroups(filteredItems) : null;

            if (collapsed) {
              return (
                <button
                  key={group.id}
                  ref={(el) => {
                    collapsedBtnRefs.current[group.id] = el;
                  }}
                  type="button"
                  onClick={() => handleGroupClick(group.id)}
                  onMouseEnter={() => showCollapsedTooltip(group.id, group.label)}
                  onMouseLeave={() => setHoveredCollapsedGroup((c) => (c?.id === group.id ? null : c))}
                  onFocus={() => showCollapsedTooltip(group.id, group.label)}
                  onBlur={() => setHoveredCollapsedGroup((c) => (c?.id === group.id ? null : c))}
                  aria-label={group.label}
                  aria-expanded={collapsedFlyoutGroup === group.id}
                  className={`relative h-11 w-11 rounded-full flex items-center justify-center shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] ${
                    isPillHighlighted
                      ? 'bg-[#232A3F] text-[#FFFFFF] dark:bg-[#7FD1C3] dark:text-[#232A3F] shadow-sm'
                      : 'text-[#232A3F]/75 dark:text-[#EEF0F6]/75 hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
                  }`}
                >
                  <GroupIcon className="h-5 w-5" />
                  {group.id === 'overview' && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[#FFFFFF] dark:ring-[#1D2334]" />
                  )}
                </button>
              );
            }

            return (
              <div key={group.id} className="w-full">
                {/* Group Accordion Header Pill */}
                <button
                  type="button"
                  onClick={() => handleGroupClick(group.id)}
                  aria-expanded={isExpanded}
                  title={group.description}
                  className={`w-full flex items-center justify-between gap-2 rounded-full px-3.5 py-2.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] ${
                    isPillHighlighted
                      ? 'bg-[#232A3F] text-[#FFFFFF] dark:bg-[#7FD1C3] dark:text-[#232A3F] shadow-sm'
                      : isActiveGroup
                        ? 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6]'
                        : 'text-[#232A3F]/80 dark:text-[#EEF0F6]/80 hover:bg-[#F6F3EC]/85 dark:hover:bg-[#141824]/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <GroupIcon className="h-5 w-5 shrink-0" />
                    <span className="text-[13px] font-semibold truncate">{group.label}</span>
                  </span>

                  <span className="flex items-center gap-1.5 shrink-0">
                    {group.id === 'overview' ? (
                      <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    ) : (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums flex items-center justify-center ${
                          isPillHighlighted
                            ? 'bg-white/15 text-white dark:bg-[#232A3F]/15 dark:text-[#232A3F]'
                            : 'bg-[#232A3F]/8 dark:bg-[#EEF0F6]/10 text-[#232A3F]/75 dark:text-[#EEF0F6]/75'
                        }`}
                      >
                        {rawItems.length}
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 opacity-80" />
                    ) : (
                      <ChevronDown className="h-4 w-4 opacity-60" />
                    )}
                  </span>
                </button>

                {/* Nested Vertical-Line Tree */}
                {isExpanded && (
                  <div className="mt-1.5 mb-2 pl-2">
                    {rawItems.length > 8 && (
                      <div className="mb-2 pl-2 pr-1">
                        <div className="relative">
                          <Search className="h-3.5 w-3.5 text-[#232A3F]/45 dark:text-[#EEF0F6]/45 absolute left-2.5 top-2" />
                          <input
                            type="text"
                            value={groupFilter}
                            onChange={(e) => setGroupFilter(e.target.value)}
                            placeholder={`Filter ${group.label.split(' ')[0]}...`}
                            className="w-full rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/10 dark:border-[#EEF0F6]/12 pl-8 pr-3 py-1 text-xs text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/45 dark:placeholder:text-[#EEF0F6]/45 outline-none focus:border-[#7FD1C3]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="relative ml-4 pl-5 space-y-0.5">
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-px bg-[#232A3F]/15 dark:bg-[#EEF0F6]/15"
                      />

                      {filteredItems.length === 0 ? (
                        <p className="py-2 text-xs text-[#232A3F]/50 dark:text-[#EEF0F6]/50">
                          No matching modules.
                        </p>
                      ) : subGrouped ? (
                        subGrouped.map(([subTitle, subItems]) => (
                          <div key={subTitle} className="pt-2 first:pt-0.5 space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#232A3F]/45 dark:text-[#EEF0F6]/45 pb-0.5">
                              {subTitle}
                            </p>
                            {subItems.map((item) => {
                              const isCurrent = isNavItemActive(item.to, location.pathname, location.search);
                              const isPin = pinned.includes(item.to);
                              return (
                                <div key={item.to} className="group relative flex items-center justify-between gap-1">
                                  {isCurrent && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute -left-[24.5px] top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-[#232A3F] dark:bg-[#7FD1C3] ring-4 ring-[#FFFFFF] dark:ring-[#1D2334]"
                                    />
                                  )}
                                  <button
                                    ref={isCurrent ? activeItemRef : undefined}
                                    type="button"
                                    onClick={() => selectRoute(item.to)}
                                    title={item.description}
                                    className={`flex-1 min-w-0 py-1.5 text-left text-[13px] truncate transition-colors focus:outline-none focus-visible:text-[#232A3F] ${
                                      isCurrent
                                        ? 'font-bold text-[#232A3F] dark:text-[#EEF0F6]'
                                        : 'font-medium text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      togglePin(item.to);
                                    }}
                                    title={isPin ? 'Unpin favorite' : 'Pin favorite'}
                                    aria-label={isPin ? `Unpin ${item.label}` : `Pin ${item.label}`}
                                    className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 transition-opacity ${
                                      isPin
                                        ? 'opacity-100 text-amber-500'
                                        : 'opacity-0 group-hover:opacity-100 text-[#232A3F]/35 dark:text-[#EEF0F6]/35 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                                    }`}
                                  >
                                    <Star className={`h-3 w-3 ${isPin ? 'fill-current' : ''}`} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ))
                      ) : (
                        filteredItems.map((item) => {
                          const isCurrent = isNavItemActive(item.to, location.pathname, location.search);
                          const isPin = pinned.includes(item.to);
                          return (
                            <div key={item.to} className="group relative flex items-center justify-between gap-1">
                              {isCurrent && (
                                <span
                                  aria-hidden="true"
                                  className="absolute -left-[24.5px] top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-[#232A3F] dark:bg-[#7FD1C3] ring-4 ring-[#FFFFFF] dark:ring-[#1D2334]"
                                />
                              )}
                              <button
                                ref={isCurrent ? activeItemRef : undefined}
                                type="button"
                                onClick={() => selectRoute(item.to)}
                                title={item.description}
                                className={`flex-1 min-w-0 py-1.5 text-left text-[13px] truncate transition-colors focus:outline-none focus-visible:text-[#232A3F] ${
                                  isCurrent
                                    ? 'font-bold text-[#232A3F] dark:text-[#EEF0F6]'
                                    : 'font-medium text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                                }`}
                              >
                                {item.label}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  togglePin(item.to);
                                }}
                                title={isPin ? 'Unpin favorite' : 'Pin favorite'}
                                aria-label={isPin ? `Unpin ${item.label}` : `Pin ${item.label}`}
                                className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 transition-opacity ${
                                  isPin
                                    ? 'opacity-100 text-amber-500'
                                    : 'opacity-0 group-hover:opacity-100 text-[#232A3F]/35 dark:text-[#EEF0F6]/35 hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                                }`}
                              >
                                <Star className={`h-3 w-3 ${isPin ? 'fill-current' : ''}`} />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom User Profile & Session Controls */}
        {collapsed ? (
          <div className="p-2.5 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex flex-col items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              title={`${user?.firstName ?? 'Super'} ${user?.lastName ?? 'User'} · Profile & Security`}
              aria-label="Profile & Security"
              className="rounded-full hover:ring-2 hover:ring-[#7FD1C3] transition"
            >
              <Avatar
                src={user?.avatarUrl}
                name={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Super User'}
                size="sm"
              />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Reset session"
              aria-label="Logout"
              className="h-9 w-9 rounded-full flex items-center justify-center text-[#232A3F]/65 dark:text-[#EEF0F6]/65 hover:bg-[#7FD1C3] hover:text-[#232A3F] transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="p-3 shrink-0 border-t border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity"
              >
                <Avatar
                  src={user?.avatarUrl}
                  name={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Super User'}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {user?.firstName ?? 'Super'} {user?.lastName ?? 'User'}
                  </p>
                  <p className="text-[10.5px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55 truncate">
                    Profile &amp; Security
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Reset session"
                aria-label="Logout"
                className="h-8 w-8 rounded-full flex items-center justify-center text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:bg-[#7FD1C3] hover:text-[#232A3F] transition-colors shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Tooltip when sidebar is collapsed */}
      {collapsed && !collapsedFlyoutGroup && hoveredCollapsedGroup && (
        <div
          role="tooltip"
          style={{ top: `${hoveredCollapsedGroup.top}px`, left: `${hoveredCollapsedGroup.left}px` }}
          className="pointer-events-none fixed -translate-y-1/2 z-50 whitespace-nowrap rounded-full bg-[#232A3F] text-[#EEF0F6] border border-[#EEF0F6]/15 px-3 py-1.5 text-xs font-semibold shadow-xl"
        >
          {hoveredCollapsedGroup.label}
        </div>
      )}

      {/* Flyout when sidebar is collapsed and user clicks an icon */}
      {collapsed && collapsedFlyoutGroup && collapsedFlyoutMeta && (
        <div
          role="menu"
          aria-label={collapsedFlyoutMeta.label}
          className="fixed top-3 bottom-3 left-[100px] z-50 w-[260px] rounded-[24px] bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] border border-[#232A3F]/10 dark:border-[#EEF0F6]/12 shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="px-4 py-3.5 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-sm font-bold leading-snug">{collapsedFlyoutMeta.label}</p>
              <p className="text-[11px] text-[#232A3F]/60 dark:text-[#EEF0F6]/60 line-clamp-2 mt-0.5">
                {collapsedFlyoutMeta.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCollapsedFlyoutGroup(null)}
              aria-label="Close menu"
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:bg-[#F6F3EC] dark:hover:bg-[#141824] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {(visibleItemsByGroup.get(collapsedFlyoutGroup)?.length ?? 0) > 6 && (
            <div className="px-3 pt-3 pb-1 shrink-0">
              <div className="relative">
                <Search className="h-4 w-4 text-[#232A3F]/45 dark:text-[#EEF0F6]/45 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  placeholder="Filter modules..."
                  className="w-full rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/10 dark:border-[#EEF0F6]/12 pl-9 pr-3 py-1.5 text-xs outline-none focus:border-[#7FD1C3]"
                />
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto hms-scroll p-2.5 space-y-1">
            {collapsedFlyoutItems.map((item) => {
              const Icon = getNavIcon(item.icon);
              const isCurrent = isNavItemActive(item.to, location.pathname, location.search);
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => selectRoute(item.to)}
                  className={`w-full flex items-center gap-2.5 rounded-2xl px-3 py-2 text-left transition-colors ${
                    isCurrent
                      ? 'bg-[#232A3F] text-white dark:bg-[#7FD1C3] dark:text-[#232A3F]'
                      : 'hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate">{item.label}</p>
                    <p className={`text-[10.5px] truncate ${isCurrent ? 'opacity-75' : 'opacity-60'}`}>
                      {item.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
