import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Plus,
  RefreshCw,
  Search,
  Send,
  Video,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtDateOnly, fmtDateTime, sortByNameAsc } from '../../lib/utils';

const FORMAT_TONE: Record<string, 'blue' | 'indigo' | 'teal'> = {
  Article: 'blue',
  Video: 'indigo',
  Checklist: 'teal',
};

const APPROVAL_TONE: Record<string, 'emerald' | 'amber' | 'neutral'> = {
  Approved: 'emerald',
  'In Review': 'amber',
  Draft: 'neutral',
};

const ASSIGN_TONE: Record<string, 'blue' | 'amber' | 'emerald'> = {
  Sent: 'blue',
  Viewed: 'amber',
  Completed: 'emerald',
};

function formatIcon(format: string) {
  if (format === 'Video') return Video;
  if (format === 'Checklist') return ClipboardCheck;
  return BookOpen;
}

export function PatientEducationPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'library' | 'assignments'>('library');
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [langFilter, setLangFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<any | null>(null);
  const [assignForm, setAssignForm] = useState({ patientId: '', language: 'English' });

  const [form, setForm] = useState({
    title: '',
    topic: 'Post-Op Care',
    audience: 'Outpatient Clinic',
    format: 'Article',
    languages: 'English, Bengali',
    summary: '',
    clinicianStatus: 'In Review',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'patient-education'],
    queryFn: () => apiFetch('/enterprise/patient-education'),
  });

  const items: any[] = data?.items ?? [];
  const assignments: any[] = data?.assignments ?? [];
  const patients: any[] = useMemo(() => sortByNameAsc(data?.patients ?? [], (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()), [data?.patients]);
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'patient-education'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/patient-education', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        languages: form.languages.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({ title: '', topic: 'Post-Op Care', audience: 'Outpatient Clinic', format: 'Article', languages: 'English, Bengali', summary: '', clinicianStatus: 'In Review' });
      toast.success('Education resource added to library.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to add resource'),
  });

  const approveMut = useMutation({
    mutationFn: ({ id, clinicianStatus }: { id: string; clinicianStatus: string }) =>
      apiFetch(`/enterprise/patient-education/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ clinicianStatus }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Approval status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update status'),
  });

  const assignMut = useMutation({
    mutationFn: () => apiFetch(`/enterprise/patient-education/${encodeURIComponent(assignTarget.id)}/assign`, {
      method: 'POST',
      body: JSON.stringify(assignForm),
    }),
    onSuccess: () => {
      invalidate();
      setAssignTarget(null);
      toast.success('Resource assigned to patient.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to assign resource'),
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (formatFilter !== 'ALL' && r.format !== formatFilter) return false;
      if (langFilter !== 'ALL' && !(r.languages ?? []).includes(langFilter)) return false;
      if (statusFilter !== 'ALL' && r.clinicianStatus !== statusFilter) return false;
      if (!q) return true;
      return [r.code, r.title, r.topic, r.audience, r.reviewedBy, r.summary]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [items, search, formatFilter, langFilter, statusFilter]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (formatFilter !== 'ALL' && a.format !== formatFilter) return false;
      if (langFilter !== 'ALL' && a.language !== langFilter) return false;
      if (!q) return true;
      return [a.resourceTitle, a.patientName, a.patientCode, a.assignedBy]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [assignments, search, formatFilter, langFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'patient-education-library.csv',
      ['Code', 'Title', 'Topic', 'Audience', 'Format', 'Languages', 'Approval Status', 'Reviewer', 'Assigned Count', 'Completion %'],
      filteredItems.map((r) => [r.code, r.title, r.topic, r.audience, r.format, (r.languages ?? []).join('; '), r.clinicianStatus, r.reviewedBy, r.assignedCount, r.completionRate]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Patient Education Library</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Clinician-reviewed guides for post-op recovery, diabetes diet, asthma inhalers, and prenatal care with multilingual patient assignment tracking.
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
            <Plus className="h-4 w-4" /> Add Resource
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Resources</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.totalResources ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.languagesCount ?? 0} languages</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Clinician Approved</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.approvedCount ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Ready for handout</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">In Review / Draft</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.inReviewCount ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.inReviewCount ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Awaiting sign-off</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Patient Assignments</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{(summary.totalAssigned ?? 0).toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-0.5">Total handouts sent</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Avg Completion</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.avgCompletionPct ?? 0}%</p>
          <p className="text-xs text-slate-500 mt-0.5">Read / watched rate</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'library' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Content Library ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('assignments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'assignments' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Patient Assignments ({assignments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'library' ? 'Search guide, topic, clinic...' : 'Search patient, guide...'}
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Formats</option>
            <option value="Article">Article</option>
            <option value="Checklist">Checklist</option>
            <option value="Video">Video</option>
          </Select>
          <Select value={langFilter} onChange={(e) => setLangFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Languages</option>
            <option value="Bengali">Bengali</option>
            <option value="English">English</option>
            <option value="Hindi">Hindi</option>
          </Select>
          {tab === 'library' && (
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="Approved">Approved</option>
              <option value="Draft">Draft</option>
              <option value="In Review">In Review</option>
            </Select>
          )}
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load patient education library.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading education library...</Card>
      ) : tab === 'library' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {filteredItems.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500 col-span-full">No education guides match your filters.</Card>
          ) : filteredItems.map((r) => {
            const Icon = formatIcon(r.format);
            return (
              <Card key={r.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <Badge tone={FORMAT_TONE[r.format] ?? 'blue'}>{r.format}</Badge>
                    <Badge tone={APPROVAL_TONE[r.clinicianStatus] ?? 'neutral'}>{r.clinicianStatus}</Badge>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] text-slate-500">{r.topic}</p>
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-0.5 line-clamp-2">{r.title}</h3>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{r.summary}</p>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(r.languages ?? []).map((lang: string) => (
                    <span key={lang} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {lang}
                    </span>
                  ))}
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-50 dark:bg-slate-800/50 text-slate-500">
                    {r.durationLabel}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1.5 mt-auto">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 truncate">{r.reviewedBy}</span>
                    <span className="text-slate-400 tabular-nums shrink-0">{fmtDateOnly(r.reviewedAt)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">{r.assignedCount} assigned</span>
                    <span className="font-semibold text-emerald-600">{r.assignedCount > 0 ? `${r.completionRate}% completed` : 'New'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setAssignTarget(r);
                        setAssignForm({ patientId: patients[0]?.id ?? '', language: r.languages?.[0] ?? 'English' });
                      }}
                      className="text-xs px-2.5 py-1 flex-1 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3 w-3" /> Assign
                    </Button>
                    {r.clinicianStatus !== 'Approved' && (
                      <Button
                        disabled={approveMut.isPending}
                        onClick={() => approveMut.mutate({ id: r.id, clinicianStatus: 'Approved' })}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Approve
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Patient</th>
                  <th className="px-3 py-2.5 text-left font-medium">Guide</th>
                  <th className="px-3 py-2.5 text-left font-medium">Format</th>
                  <th className="px-3 py-2.5 text-left font-medium">Language</th>
                  <th className="px-3 py-2.5 text-left font-medium">Assigned By</th>
                  <th className="px-3 py-2.5 text-left font-medium">Sent</th>
                  <th className="px-3 py-2.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No patient assignments match your filters.</td>
                  </tr>
                ) : filteredAssignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{a.patientName}</p>
                    </td>
                    <td className="px-3 py-2.5 max-w-[260px] truncate text-slate-800 dark:text-slate-200">{a.resourceTitle}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone={FORMAT_TONE[a.format] ?? 'blue'}>{a.format}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700 dark:text-slate-300">{a.language}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">{a.assignedBy}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-slate-500">{fmtDateTime(a.assignedAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone={ASSIGN_TONE[a.status] ?? 'blue'}>{a.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Assign Resource Modal */}
      {assignTarget && (
        <QuickModal title="Assign Education Guide" onClose={() => setAssignTarget(null)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); assignMut.mutate(); }}>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">{assignTarget.title}</p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Select Patient</label>
              <SearchableSelect
                required
                value={assignForm.patientId}
                onChange={(val) => setAssignForm((f) => ({ ...f, patientId: val }))}
                placeholder="Choose a patient..."
                searchPlaceholder="Search patient by name or phone..."
                options={patients.map((p) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`.trim(),
                  sublabel: p.phone ?? undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Preferred Language</label>
              <Select value={assignForm.language} onChange={(e) => setAssignForm((f) => ({ ...f, language: e.target.value }))}>
                {sortByNameAsc([...(assignTarget.languages ?? ['English'])]).map((lang: string) => (
                  <option key={lang} value={lang}>{lang}</option>
                ))}
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAssignTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={assignMut.isPending}>{assignMut.isPending ? 'Sending...' : 'Send to Patient'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Add Resource Modal */}
      {newOpen && (
        <QuickModal title="Add Education Resource" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Guide Title</label>
              <Input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g., Knee Replacement Rehab Exercises" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Topic</label>
                <Select value={form.topic} onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}>
                  <option value="Asthma Inhaler Guide">Asthma Inhaler Guide</option>
                  <option value="Chronic Care">Chronic Care</option>
                  <option value="Diabetes Diet">Diabetes Diet</option>
                  <option value="Post-Op Care">Post-Op Care</option>
                  <option value="Prenatal Care">Prenatal Care</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Format</label>
                <Select value={form.format} onChange={(e) => setForm((f) => ({ ...f, format: e.target.value }))}>
                  <option value="Article">Article</option>
                  <option value="Checklist">Checklist</option>
                  <option value="Video">Video</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Languages (comma-separated)</label>
                <Input value={form.languages} onChange={(e) => setForm((f) => ({ ...f, languages: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Approval Status</label>
                <Select value={form.clinicianStatus} onChange={(e) => setForm((f) => ({ ...f, clinicianStatus: e.target.value }))}>
                  <option value="Approved">Approved</option>
                  <option value="Draft">Draft</option>
                  <option value="In Review">In Review</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Summary</label>
              <Input value={form.summary} onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))} placeholder="Key takeaways covered in this guide..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Add Resource'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
