import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Calendar as CalendarIcon,
  ClipboardCheck,
  Edit2,
  List,
  Plus,
  Search,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateOnly, fmtDateTime, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

function toLocalDateTimeInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SurgeryPage() {
  const qc = useQueryClient();
  const [view, setView] = useState<'list' | 'timeline'>('list');
  const [search, setSearch] = useState('');
  const [theaterFilter, setTheaterFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [checklistTarget, setChecklistTarget] = useState<any | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    theaterId: '',
    procedureName: '',
    scheduledAt: '',
    durationMin: 90,
    surgeonId: '',
    anesthetistId: '',
    preOpNotes: '',
    postOpNotes: '',
  });
  const [notesForm, setNotesForm] = useState({ preOpNotes: '', postOpNotes: '', complications: '' });

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['surgeries'],
    queryFn: () => apiFetch('/surgery'),
  });
  const { data: theaters = [] } = useQuery<any[]>({
    queryKey: ['theaters'],
    queryFn: () => apiFetch('/surgery/theaters'),
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () =>
      sortByNameAsc(
        employees.filter(
          (e: any) =>
            !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
            (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|anesthes|physician|consultant/i.test(String(e.designation ?? '')) ||
              String(e.licenseNumber ?? '').startsWith('BMDC-')),
        ),
        fmtDoctorName,
      ),
    [employees],
  );
  const sortedTheaters = useMemo(() => sortByNameAsc(theaters, (t: any) => t.name ?? ''), [theaters]);
  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()),
    [patients],
  );
  const sortedDoctorsOrEmployees = useMemo(
    () => sortByNameAsc(doctors.length > 0 ? doctors : employees, fmtDoctorName),
    [doctors, employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s: any) => {
      if (theaterFilter && s.theaterId !== theaterFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return `${s.procedureName} ${s.patient?.firstName ?? ''} ${s.patient?.lastName ?? ''} ${s.theater?.name ?? ''} ${s.surgeon?.firstName ?? ''} ${s.surgeon?.lastName ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, search, theaterFilter, statusFilter]);

  const timelineGroups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of [...filtered].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())) {
      const key = String(s.scheduledAt).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const kpis = useMemo(() => ({
    total: items.length,
    scheduled: items.filter((s) => s.status === 'SCHEDULED').length,
    inProgress: items.filter((s) => s.status === 'IN_PROGRESS').length,
    completed: items.filter((s) => s.status === 'COMPLETED').length,
  }), [items]);

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMin: Number(form.durationMin),
      };
      return editing
        ? apiFetch(`/surgery/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/surgery', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      setOpen(false);
      setEditing(null);
      toast.success(editing ? 'Surgery updated' : 'Surgery scheduled');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save surgery'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/surgery/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      toast.success(`OT status set to ${fmtEnum(vars.status)}`);
    },
  });

  const notesMut = useMutation({
    mutationFn: () =>
      apiFetch(`/surgery/${checklistTarget.id}`, { method: 'PATCH', body: JSON.stringify(notesForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['surgeries'] });
      setChecklistTarget(null);
      toast.success('Checklist notes saved');
    },
  });

  const openSchedule = () => {
    setEditing(null);
    setForm({ patientId: '', theaterId: '', procedureName: '', scheduledAt: '', durationMin: 90, surgeonId: '', anesthetistId: '', preOpNotes: '', postOpNotes: '' });
    setOpen(true);
  };

  const openEdit = (s: any) => {
    setEditing(s);
    setForm({
      patientId: s.patientId,
      theaterId: s.theaterId,
      procedureName: s.procedureName,
      scheduledAt: toLocalDateTimeInput(s.scheduledAt),
      durationMin: s.durationMin,
      surgeonId: s.surgeonId ?? '',
      anesthetistId: s.anesthetistId ?? '',
      preOpNotes: s.preOpNotes ?? '',
      postOpNotes: s.postOpNotes ?? '',
    });
    setOpen(true);
  };

  const tone = (s: string): 'emerald' | 'amber' | 'rose' | 'blue' =>
    s === 'COMPLETED' ? 'emerald' : s === 'CANCELLED' ? 'rose' : s === 'IN_PROGRESS' ? 'amber' : 'blue';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Surgery &amp; Operating Theater</h1>
          <p className="text-sm text-slate-500">Specialty-matched OT scheduling, surgical teams, pre-op/post-op checklists, and timeline view.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === 'list' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setView('timeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === 'timeline' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Timeline
            </button>
          </div>
          <Button type="button" onClick={openSchedule}>
            <Plus className="h-4 w-4" />
            Schedule Surgery
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Total Cases</p><p className="text-2xl font-bold mt-1">{kpis.total}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Scheduled</p><p className="text-2xl font-bold text-blue-700 mt-1">{kpis.scheduled}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">In Theater</p><p className="text-2xl font-bold text-amber-700 mt-1">{kpis.inProgress}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Completed</p><p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.completed}</p></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search procedure, patient, theater, surgeon..." className="pl-9" />
          </div>
          <Select value={theaterFilter} onChange={(e) => setTheaterFilter(e.target.value)}>
            <option value="">All Operating Theaters</option>
            {sortedTheaters.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {sortByNameAsc(['CANCELLED', 'COMPLETED', 'IN_PROGRESS', 'SCHEDULED'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500 py-6 text-center">Loading surgeries...</p>
        ) : view === 'list' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5">Procedure &amp; Theater</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Surgical Team</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Scheduled / Duration</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s: any) => (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{s.procedureName}</p>
                      <p className="text-xs text-slate-500">{s.theater?.name ?? s.theaterId} · {s.theater?.specialty ?? ''}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <p className="font-medium">{s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : 'Patient'}</p>
                      {s.patient?.phone && <p className="text-xs text-slate-400">{s.patient.phone}</p>}
                    </td>
                    <td className="px-3 py-3 text-xs space-y-0.5 whitespace-nowrap">
                      <p><span className="text-slate-400">Surgeon:</span> <span className="font-medium">{fmtDoctorName(s.surgeon)}</span></p>
                      <p><span className="text-slate-400">Anesth:</span> {fmtDoctorName(s.anesthetist)}</p>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <p className="font-medium">{fmtDateTime(s.scheduledAt)}</p>
                      <p className="text-slate-500">{s.durationMin} min</p>
                    </td>
                    <td className="px-3 py-3 space-y-1.5">
                      <Badge tone={tone(s.status)}>{fmtEnum(s.status)}</Badge>
                      <div>
                        <select
                          value={s.status}
                          onChange={(e) => statusMut.mutate({ id: s.id, status: e.target.value })}
                          className="text-xs border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-900"
                        >
                          {sortByNameAsc(['CANCELLED', 'COMPLETED', 'IN_PROGRESS', 'SCHEDULED'], fmtEnum).map((st) => (
                            <option key={st} value={st}>{fmtEnum(st)}</option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-2 py-1 text-xs"
                          onClick={() => {
                            setChecklistTarget(s);
                            setNotesForm({ preOpNotes: s.preOpNotes ?? '', postOpNotes: s.postOpNotes ?? '', complications: s.complications ?? '' });
                          }}
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Checklist
                        </Button>
                        {s.status !== 'COMPLETED' && s.status !== 'CANCELLED' && (
                          <>
                            <Button type="button" variant="secondary" className="px-2 py-1 text-xs" onClick={() => openEdit(s)}>
                              <Edit2 className="h-3 w-3" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2 py-1 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                              onClick={() => statusMut.mutate({ id: s.id, status: 'CANCELLED' })}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {timelineGroups.map(([dateKey, rows]) => (
              <div key={dateKey} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/40 dark:bg-slate-900/40">
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-sm font-semibold">{fmtDateOnly(`${dateKey}T12:00:00`)}</span>
                  <Badge tone="neutral">{rows.length} cases</Badge>
                </div>
                <div className="p-2.5 space-y-2">
                  {rows.map((s: any) => (
                    <div key={s.id} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-500">
                          {new Date(s.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({s.durationMin}m)
                        </span>
                        <Badge tone={tone(s.status)}>{fmtEnum(s.status)}</Badge>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-white">{s.procedureName}</p>
                      <p className="text-slate-500">{s.theater?.name} · {s.patient ? `${s.patient.firstName} ${s.patient.lastName}` : ''}</p>
                      <p className="text-slate-400">Surgeon: {fmtDoctorName(s.surgeon)}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {open && (
        <QuickModal title={editing ? 'Edit / Reschedule Surgery' : 'Schedule Surgery'} onClose={() => setOpen(false)} size="lg">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Patient</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={form.patientId}
                  onChange={(v) => setForm({ ...form, patientId: v })}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient..."
                  options={sortedPatients.map((p: any) => ({
                    value: p.id,
                    label: `${p.firstName} ${p.lastName}`,
                    sublabel: p.phone || p.gender || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Operating Theater</label>
                <Select required value={form.theaterId} onChange={(e) => setForm({ ...form, theaterId: e.target.value })}>
                  <option value="">Select theater...</option>
                  {sortedTheaters.map((t: any) => <option key={t.id} value={t.id}>{t.name} ({t.specialty})</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Procedure Name</label>
              <Input required value={form.procedureName} onChange={(e) => setForm({ ...form, procedureName: e.target.value })} placeholder="e.g. Laparoscopic Cholecystectomy" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Lead Surgeon</label>
                <SearchableSelect
                  value={form.surgeonId}
                  onChange={(v) => setForm({ ...form, surgeonId: v })}
                  placeholder="Select surgeon..."
                  searchPlaceholder="Search surgeon..."
                  allowClear
                  options={sortedDoctorsOrEmployees.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: d.specialization || d.department?.name || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Anesthesiologist</label>
                <SearchableSelect
                  value={form.anesthetistId}
                  onChange={(v) => setForm({ ...form, anesthetistId: v })}
                  placeholder="Select anesthetist..."
                  searchPlaceholder="Search doctor..."
                  allowClear
                  options={sortedDoctorsOrEmployees.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: d.specialization || d.department?.name || undefined,
                  }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date &amp; Time</label>
                <Input required type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Duration (min)</label>
                <Input required type="number" min={15} step={15} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pre-Op Checklist Notes</label>
              <Input value={form.preOpNotes} onChange={(e) => setForm({ ...form, preOpNotes: e.target.value })} placeholder="NPO status, consent signed, blood crossmatch..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Schedule'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {checklistTarget && (
        <QuickModal title={`Pre-Op / Post-Op Checklist — ${checklistTarget.procedureName}`} onClose={() => setChecklistTarget(null)} size="lg">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); notesMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium mb-1">Pre-Op Checklist &amp; Clearance</label>
              <textarea
                rows={3}
                value={notesForm.preOpNotes}
                onChange={(e) => setNotesForm({ ...notesForm, preOpNotes: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Post-Op Summary &amp; Recovery Notes</label>
              <textarea
                rows={3}
                value={notesForm.postOpNotes}
                onChange={(e) => setNotesForm({ ...notesForm, postOpNotes: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Complications (if any)</label>
              <Input value={notesForm.complications} onChange={(e) => setNotesForm({ ...notesForm, complications: e.target.value })} placeholder="None" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setChecklistTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={notesMut.isPending}>Save Checklist</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
