import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CalendarPlus,
  Moon,
  Search,
  Siren,
  Stethoscope,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { NAV_ITEMS } from '../../lib/constants';
import { getNavIcon } from '../../lib/navIcons';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { usePermission } from '../../hooks/usePermission';
import { Avatar } from '../ui/Avatar';

interface SearchEntry {
  kind: 'PAGE' | 'PATIENT' | 'DOCTOR';
  id: string;
  label: string;
  sublabel: string;
  to: string;
  iconName?: string;
}

export function TopBar() {
  const user = useAuthStore((s) => s.user);
  const { darkMode, toggleDarkMode } = useUiStore();
  const { hasRole } = usePermission();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => new Date());
  const [cmdOpen, setCmdOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Update date pill every minute
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape' && cmdOpen) {
        e.preventDefault();
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cmdOpen]);

  useEffect(() => {
    if (cmdOpen) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [cmdOpen]);

  const { data: healthOk } = useQuery({
    queryKey: ['health-pill'],
    queryFn: async () => {
      try {
        const res = await fetch('/api/health');
        return res.ok;
      } catch {
        return false;
      }
    },
    refetchInterval: 60_000,
    initialData: true,
  });

  const { data: notifData } = useQuery<any>({
    queryKey: ['system-notifications'],
    queryFn: () => apiFetch('/system/notifications'),
    staleTime: 30_000,
  });

  const unreadCount: number = useMemo(() => {
    if (typeof notifData?.summary?.unreadCount === 'number') return notifData.summary.unreadCount;
    const list: any[] = notifData?.notifications ?? [];
    return list.filter((n) => !n.isRead && !n.readAt).length;
  }, [notifData]);

  // Live patient & doctor search when palette is open
  const { data: patientsRes } = useQuery<any>({
    queryKey: ['cmd-patients', query],
    queryFn: () => apiFetch(`/patients?limit=8&search=${encodeURIComponent(query.trim())}`),
    enabled: cmdOpen,
    staleTime: 15_000,
  });

  const { data: employeesRes } = useQuery<any>({
    queryKey: ['cmd-doctors'],
    queryFn: () => apiFetch('/employees?limit=80'),
    enabled: cmdOpen,
    staleTime: 60_000,
  });

  const results = useMemo<SearchEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: SearchEntry[] = NAV_ITEMS.filter((item) => {
      if (item.roles && !hasRole(...item.roles)) return false;
      if (!q) return Boolean(item.important);
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.to.toLowerCase().includes(q)
      );
    })
      .slice(0, q ? 8 : 6)
      .map((item) => ({
        kind: 'PAGE',
        id: `page-${item.to}`,
        label: item.label,
        sublabel: `${item.group} · ${item.description}`,
        to: item.to,
        iconName: item.icon,
      }));

    const patientList: any[] = Array.isArray(patientsRes) ? patientsRes : patientsRes?.items ?? [];
    const patients: SearchEntry[] = patientList
      .filter((p) => {
        if (!q) return true;
        return `${p.firstName} ${p.lastName} ${p.patientCode ?? ''} ${p.phone ?? ''}`.toLowerCase().includes(q);
      })
      .slice(0, 5)
      .map((p) => ({
        kind: 'PATIENT',
        id: `pat-${p.id}`,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: `Patient · ${p.patientCode ?? 'Record'}${p.phone ? ` · ${p.phone}` : ''}`,
        to: `/patients?search=${encodeURIComponent(`${p.firstName} ${p.lastName}`)}`,
      }));

    const empList: any[] = Array.isArray(employeesRes) ? employeesRes : employeesRes?.items ?? [];
    const doctors: SearchEntry[] = empList
      .filter((e) => {
        const isDoc = /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|orthop|gynecol|radiolog|intern/i.test(
          `${e.designation ?? ''} ${e.department?.name ?? ''}`,
        );
        if (!isDoc) return false;
        if (!q) return true;
        return `${e.firstName} ${e.lastName} ${e.designation ?? ''} ${e.department?.name ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 5)
      .map((d) => ({
        kind: 'DOCTOR',
        id: `doc-${d.id}`,
        label: /^dr\.?\s/i.test(`${d.firstName} ${d.lastName}`)
          ? `${d.firstName} ${d.lastName}`
          : `Dr. ${d.firstName} ${d.lastName}`,
        sublabel: `${d.designation ?? 'Clinician'}${d.department?.name ? ` · ${d.department.name}` : ''}`,
        to: `/appointments?doctorId=${encodeURIComponent(d.id)}`,
      }));

    return [...pages, ...patients, ...doctors];
  }, [query, hasRole, patientsRes, employeesRes]);

  useEffect(() => {
    setActiveIdx(0);
  }, [results.length, query]);

  const handleSelectResult = (entry: SearchEntry) => {
    setCmdOpen(false);
    navigate(entry.to);
  };

  const handleCmdKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIdx];
      if (target) handleSelectResult(target);
    }
  };

  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <>
      <header className="shrink-0 z-30 flex items-center justify-between gap-3 px-4 md:px-6 pt-3 pb-2">
        {/* Left: Live Date Pill + Ctrl+K Search */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className="hidden sm:inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 px-3.5 py-2 text-xs font-medium text-[#232A3F] dark:text-[#EEF0F6] whitespace-nowrap shrink-0"
            title={healthOk ? 'Hospital systems live' : 'Reconnecting'}
          >
            <span
              className={`h-2 w-2 rounded-full ${healthOk ? 'bg-emerald-500' : 'bg-amber-500'}`}
              aria-hidden="true"
            />
            <span className="tabular-nums">{formattedDate}</span>
          </div>

          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="flex items-center justify-between gap-3 w-full max-w-sm rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/12 dark:border-[#EEF0F6]/12 px-4 py-2 text-left text-sm text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:border-[#7FD1C3] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] min-h-[42px]"
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <Search className="h-5 w-5 shrink-0 text-[#232A3F]/55 dark:text-[#EEF0F6]/55" />
              <span className="truncate">Search patients, doctors, pages...</span>
            </span>
            <kbd className="hidden md:inline-flex items-center rounded-full bg-[#F6F3EC] dark:bg-[#141824] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#232A3F]/75 dark:text-[#EEF0F6]/75 shrink-0">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Right Actions: Theme, Emergency, Notifications, New Appointment, Avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Light theme' : 'Dark theme'}
            className="h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3] hover:text-[#232A3F] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
          >
            {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('/emergency')}
            className="inline-flex items-center gap-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Siren className="h-5 w-5 shrink-0" />
            <span className="hidden sm:inline">Emergency</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/notifications')}
            aria-label={`Notifications (${unreadCount} unread)`}
            title="Notifications"
            className="relative h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3] hover:text-[#232A3F] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/appointments?new=1')}
            className="inline-flex items-center gap-2 rounded-full bg-[#7FD1C3] hover:bg-[#6BC4B5] text-[#232A3F] px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#232A3F]"
          >
            <CalendarPlus className="h-5 w-5 shrink-0" />
            <span className="hidden md:inline">New Appointment</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/profile')}
            aria-label="Open profile"
            title={`${user?.firstName ?? 'Super'} ${user?.lastName ?? 'User'}`}
            className="rounded-full p-0.5 hover:ring-2 hover:ring-[#7FD1C3] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] shrink-0"
          >
            <Avatar
              src={user?.avatarUrl}
              name={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Super User'}
              size="md"
            />
          </button>
        </div>
      </header>

      {/* Ctrl+K Command Palette Modal */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#141824]/60 backdrop-blur-[2px] p-4 pt-16 sm:pt-24"
          onClick={() => setCmdOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Global search"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-[20px] bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
              <Search className="h-5 w-5 text-[#232A3F]/50 dark:text-[#EEF0F6]/50 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleCmdKeyDown}
                placeholder="Search patients, doctors, or any Evercare page..."
                className="flex-1 bg-transparent text-sm text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/45 dark:placeholder:text-[#EEF0F6]/45 outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                aria-label="Close search"
                className="h-8 w-8 rounded-full flex items-center justify-center text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:bg-[#F6F3EC] dark:hover:bg-[#141824]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto hms-scroll p-2 space-y-1">
              {results.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                  No matching patients, doctors, or pages found.
                </p>
              ) : (
                results.map((entry, idx) => {
                  const Icon =
                    entry.kind === 'PATIENT'
                      ? UserRound
                      : entry.kind === 'DOCTOR'
                        ? Stethoscope
                        : getNavIcon(entry.iconName ?? 'LayoutDashboard');
                  const isActive = idx === activeIdx;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => handleSelectResult(entry)}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-[#7FD1C3] text-[#232A3F]'
                          : 'text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#F6F3EC] dark:hover:bg-[#141824]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-[#232A3F] text-[#7FD1C3]'
                              : 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6]'
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{entry.label}</p>
                          <p
                            className={`text-xs truncate ${
                              isActive ? 'text-[#232A3F]/75' : 'text-[#232A3F]/60 dark:text-[#EEF0F6]/60'
                            }`}
                          >
                            {entry.sublabel}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                          isActive
                            ? 'bg-[#232A3F] text-[#7FD1C3]'
                            : 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F]/65 dark:text-[#EEF0F6]/65'
                        }`}
                      >
                        {entry.kind}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/60 dark:bg-[#141824]/60 flex items-center justify-between text-[11px] text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
              <span>↑↓ Navigate · Enter Open · Esc Close</span>
              <span>Patients · Doctors · Pages</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
