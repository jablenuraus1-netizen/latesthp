import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtDateOnly, sortByNameAsc } from '../../lib/utils';
import { DOCTOR_SPECIALTIES } from '../../lib/options';

const URGENCY_TONE: Record<string, 'rose' | 'amber' | 'neutral'> = {
  Stat: 'rose',
  Urgent: 'amber',
  Routine: 'neutral',
};

const STATUS_TONE: Record<string, 'amber' | 'blue' | 'indigo' | 'emerald' | 'rose'> = {
  Pending: 'amber',
  Accepted: 'blue',
  Scheduled: 'indigo',
  Completed: 'emerald',
  Declined: 'rose',
};

const PIPELINE = ['Accepted', 'Completed', 'Declined', 'Pending', 'Scheduled'] as const;

export function ReferralsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [dirFilter, setDirFilter] = useState('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<any | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const [form, setForm] = useState({
    direction: 'Inbound',
    patientId: '',
    provider: '',
    referringPhysician: '',
    specialty: 'Cardiology',
    urgency: 'Routine',
    reason: '',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'referrals'],
    queryFn: () => apiFetch('/enterprise/referrals'),
  });

  const referrals: any[] = data?.referrals ?? [];
  const patients: any[] = useMemo(() => sortByNameAsc(data?.patients ?? [], (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()), [data?.patients]);
  const specialtyOptions = useMemo(() => sortByNameAsc([...DOCTOR_SPECIALTIES]), []);
  const chartData: any[] = data?.chartData ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'referrals'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/referrals', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        patientId: form.patientId || null,
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({ direction: 'Inbound', patientId: '', provider: '', referringPhysician: '', specialty: 'Cardiology', urgency: 'Routine', reason: '' });
      toast.success('Referral logged in tracker.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to log referral'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/enterprise/referrals/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidate();
      setSelected(null);
      toast.success('Referral pipeline updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update referral'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return referrals.filter((r) => {
      if (dirFilter !== 'ALL' && r.direction !== dirFilter) return false;
      if (urgencyFilter !== 'ALL' && r.urgency !== urgencyFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.refCode, r.patientName, r.patientCode, r.provider, r.referringPhysician, r.specialty, r.reason]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [referrals, search, dirFilter, urgencyFilter, statusFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'referrals-tracker.csv',
      ['Ref', 'Direction', 'Patient', 'Hospital / Clinic', 'Physician', 'Specialty', 'Urgency', 'Status', 'Turnaround (h)', 'Scheduled Date'],
      filtered.map((r) => [r.refCode, r.direction, r.patientName, r.provider, r.referringPhysician, r.specialty, r.urgency, r.status, r.turnaroundHours, r.scheduledDate ?? '']),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Referrals Tracker</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Inbound and outbound provider referral management with urgency prioritization, pipeline stages, and turnaround tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> New Referral
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Referrals</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.total ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.completedCount ?? 0} completed</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Inbound</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.inbound ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">External to Evercare</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Outbound</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{summary.outbound ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Evercare to partners</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Stat / Urgent Open</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.statUrgentOpen ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.statUrgentOpen ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Priority attention</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Avg Turnaround</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.avgTurnaroundHours ?? 0}h</p>
          <p className="text-xs text-slate-500 mt-0.5">Intake to disposition</p>
        </Card>
      </div>

      {/* Pipeline Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {chartData.map((p) => {
          const active = statusFilter === p.stage;
          return (
            <button
              key={p.stage}
              type="button"
              onClick={() => setStatusFilter(active ? 'ALL' : p.stage)}
              className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500">{p.stage}</p>
              <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{p.count}</p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-56">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hospital, doctor, patient..."
            className="pl-8 py-1.5 text-xs"
          />
        </div>
        <Select value={dirFilter} onChange={(e) => setDirFilter(e.target.value)} className="w-32 py-1.5 text-xs">
          <option value="ALL">All Directions</option>
          <option value="Inbound">Inbound</option>
          <option value="Outbound">Outbound</option>
        </Select>
        <Select value={urgencyFilter} onChange={(e) => setUrgencyFilter(e.target.value)} className="w-32 py-1.5 text-xs">
          <option value="ALL">All Urgency</option>
          <option value="Routine">Routine</option>
          <option value="Stat">Stat</option>
          <option value="Urgent">Urgent</option>
        </Select>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
          <option value="ALL">All Stages</option>
          {PIPELINE.map((st) => <option key={st} value={st}>{st}</option>)}
        </Select>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load referrals tracker.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading referrals...</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Direction</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Patient</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Partner / Physician</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Specialty</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Urgency</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">TAT</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Status</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">No referrals match your filters.</td>
                  </tr>
                ) : filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                        {r.direction === 'Inbound' ? <ArrowDownLeft className="h-3.5 w-3.5 text-indigo-500" /> : <ArrowUpRight className="h-3.5 w-3.5 text-blue-500" />}
                        {r.direction}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{r.patientName}</p>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[190px]">
                      <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{r.provider}</p>
                      <p className="text-[11px] text-slate-500 truncate">{r.referringPhysician}</p>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[130px]">
                      <p className="text-slate-800 dark:text-slate-200 truncate">{r.specialty}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {r.scheduledDate ? fmtDateOnly(r.scheduledDate) : 'Unscheduled'}
                      </p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={URGENCY_TONE[r.urgency] ?? 'neutral'}>{r.urgency}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300 font-medium">
                      {r.turnaroundHours}h
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[r.status] ?? 'amber'}>{r.status}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Select
                          value={r.status}
                          disabled={patchMut.isPending}
                          onChange={(e) => patchMut.mutate({ id: r.id, payload: { status: e.target.value } })}
                          className="w-24 py-1 text-xs"
                        >
                          {PIPELINE.map((st) => <option key={st} value={st}>{st}</option>)}
                        </Select>
                        <Button
                          variant="secondary"
                          onClick={() => setSelected(r)}
                          className="text-xs px-2 py-1 whitespace-nowrap shrink-0"
                        >
                          Details
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Details Modal */}
      {selected && (
        <QuickModal title={`Referral Details — ${selected.refCode}`} onClose={() => setSelected(null)} size="md">
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-slate-500">Patient</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{selected.patientName}</p>
              </div>
              <div>
                <p className="text-slate-500">Direction / Urgency</p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Badge tone="neutral">{selected.direction}</Badge>
                  <Badge tone={URGENCY_TONE[selected.urgency] ?? 'neutral'}>{selected.urgency}</Badge>
                </div>
              </div>
              <div>
                <p className="text-slate-500">Referring Facility</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.provider}</p>
              </div>
              <div>
                <p className="text-slate-500">Referring Physician</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.referringPhysician}</p>
              </div>
              <div>
                <p className="text-slate-500">Specialty / Unit</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.specialty} · {selected.targetDepartment}</p>
              </div>
              <div>
                <p className="text-slate-500">Turnaround</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{selected.turnaroundHours} hours</p>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-slate-500">Clinical Reason</p>
              <p className="text-slate-800 dark:text-slate-200 mt-0.5">{selected.reason}</p>
            </div>
            <div>
              <p className="text-slate-500">Coordinator Notes</p>
              <p className="text-slate-800 dark:text-slate-200 mt-0.5">{selected.notes}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* New Referral Modal */}
      {newOpen && (
        <QuickModal title="Log New Referral" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Direction</label>
                <Select value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value }))}>
                  <option value="Inbound">Inbound</option>
                  <option value="Outbound">Outbound</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Urgency</label>
                <Select value={form.urgency} onChange={(e) => setForm((f) => ({ ...f, urgency: e.target.value }))}>
                  <option value="Routine">Routine</option>
                  <option value="Stat">Stat</option>
                  <option value="Urgent">Urgent</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Patient</label>
              <SearchableSelect
                value={form.patientId}
                onChange={(val) => setForm((f) => ({ ...f, patientId: val }))}
                placeholder="External / Unlinked Patient"
                searchPlaceholder="Search patient by name or phone..."
                options={patients.map((p) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`.trim(),
                  sublabel: p.phone ?? undefined,
                }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Hospital / Clinic</label>
                <Input required value={form.provider} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))} placeholder="e.g., Apollo Care Clinic" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Physician</label>
                <Input value={form.referringPhysician} onChange={(e) => setForm((f) => ({ ...f, referringPhysician: e.target.value }))} placeholder="e.g., Dr. S. Karim" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Specialty</label>
              <Select required value={form.specialty} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))}>
                {specialtyOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Clinical Reason</label>
              <Input value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Summary of requested evaluation..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Save Referral'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
