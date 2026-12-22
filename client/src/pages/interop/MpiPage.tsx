import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  GitMerge,
  History,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtDateTime, fmtEnum } from '../../lib/utils';

const STATUS_TONE: Record<string, 'amber' | 'emerald' | 'neutral'> = {
  PENDING: 'amber',
  MERGED: 'emerald',
  DISMISSED: 'neutral',
};

const MATCH_TONE: Record<string, 'emerald' | 'amber' | 'neutral'> = {
  MATCH: 'emerald',
  PARTIAL: 'amber',
  DIFF: 'neutral',
};

export function MpiPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'candidates' | 'audit'>('candidates');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<any | null>(null);
  const [survivorId, setSurvivorId] = useState<string>('');
  const [decisionNote, setDecisionNote] = useState('');

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'mpi'],
    queryFn: () => apiFetch('/enterprise/mpi'),
  });

  const candidates: any[] = data?.candidates ?? [];
  const auditTrail: any[] = data?.auditTrail ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'mpi'] });

  const mergeMut = useMutation({
    mutationFn: ({ id, chosenSurvivorId, note }: { id: string; chosenSurvivorId: string; note: string }) =>
      apiFetch(`/enterprise/mpi/${id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ survivorId: chosenSurvivorId, note }),
      }),
    onSuccess: (res: any) => {
      invalidate();
      setSelected(null);
      toast.success(`Merged ${res?.duplicateCode ?? 'duplicate'} into master ${res?.survivorCode ?? 'record'}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Merge failed'),
  });

  const dismissMut = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      apiFetch(`/enterprise/mpi/${id}/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => {
      invalidate();
      setSelected(null);
      toast.success('Candidate pair dismissed as distinct patients.');
    },
    onError: (e: any) => toast.error(e?.message || 'Dismiss failed'),
  });

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return [
        c.caseCode,
        c.patientA?.fullName,
        c.patientA?.patientCode,
        c.patientA?.phone,
        c.patientB?.fullName,
        c.patientB?.patientCode,
        c.patientB?.phone,
      ].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [candidates, search, statusFilter]);

  const openCompare = (c: any) => {
    setSelected(c);
    setSurvivorId(c.patientA.id);
    setDecisionNote('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Master Patient Index (MPI)</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Duplicate identity candidate matching, side-by-side demographic comparison, safe non-destructive merge workflow, and merge audit trail.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.pending ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.pending ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Of {summary.totalCandidates ?? 0} candidate {summary.totalCandidates === 1 ? 'pair' : 'pairs'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">High Confidence (≥80%)</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.highConfidence ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.highConfidence ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Priority steward review</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Safely Merged</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.merged ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Linked with no silent deletes</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Dismissed Pairs</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.dismissed ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Confirmed distinct patients</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('candidates')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'candidates' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Duplicate Candidates ({candidates.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'audit' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Merge Audit Trail ({auditTrail.length})
          </button>
        </div>

        {tab === 'candidates' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, MRN, phone..."
                className="pl-8 py-1.5 text-xs"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="DISMISSED">Dismissed</option>
              <option value="MERGED">Merged</option>
              <option value="PENDING">Pending</option>
            </Select>
          </div>
        )}
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load MPI candidates.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading Master Patient Index matches...</Card>
      ) : tab === 'candidates' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Case</th>
                  <th className="px-3 py-3 text-left font-medium">Record A</th>
                  <th className="px-3 py-3 text-left font-medium">Record B</th>
                  <th className="px-3 py-3 text-left font-medium">Confidence Score</th>
                  <th className="px-3 py-3 text-left font-medium">Matched Fields</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No duplicate patient candidates match your filters.</td>
                  </tr>
                ) : filteredCandidates.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {c.caseCode}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.patientA.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">DOB {c.patientA.dateOfBirth}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.patientB.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">DOB {c.patientB.dateOfBirth}</p>
                    </td>
                    <td className="px-3 py-3 min-w-[130px]">
                      <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                        <span className={`font-semibold ${c.confidencePct >= 80 ? 'text-rose-600' : c.confidencePct >= 65 ? 'text-amber-600' : 'text-slate-600'}`}>
                          {c.confidencePct}%
                        </span>
                        <span className="text-slate-400">{c.confidencePct >= 80 ? 'High' : c.confidencePct >= 65 ? 'Medium' : 'Low'}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={c.confidencePct >= 80 ? 'bg-rose-500 h-full' : c.confidencePct >= 65 ? 'bg-amber-500 h-full' : 'bg-slate-400 h-full'}
                          style={{ width: `${Math.min(100, c.confidencePct)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {(c.matchedFields ?? []).length > 0 ? c.matchedFields.join(', ') : 'Partial demographic'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[c.status] ?? 'amber'}>{fmtEnum(c.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button
                        variant={c.status === 'PENDING' ? 'primary' : 'secondary'}
                        onClick={() => openCompare(c)}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        {c.status === 'PENDING' ? 'Compare' : 'View'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Case &amp; Action</th>
                  <th className="px-3 py-3 text-left font-medium">Master / Record A</th>
                  <th className="px-3 py-3 text-left font-medium">Archived / Record B</th>
                  <th className="px-3 py-3 text-left font-medium">Reviewer &amp; Time</th>
                  <th className="px-4 py-3 text-left font-medium">Decision Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditTrail.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No merge or dismissal decisions recorded yet.
                    </td>
                  </tr>
                ) : auditTrail.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <History className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{entry.caseCode}</span>
                        <Badge tone={entry.action === 'MERGED' ? 'emerald' : 'neutral'}>{fmtEnum(entry.action)}</Badge>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{entry.survivorName}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{entry.duplicateName}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs">
                      <p className="text-slate-800 dark:text-slate-200">{entry.performedBy}</p>
                      <p className="text-slate-500 tabular-nums">{fmtDateTime(entry.performedAt)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{entry.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Side-by-Side Comparison & Safe Merge Modal */}
      {selected && (
        <QuickModal title={`Identity Comparison — ${selected.caseCode} (${selected.confidencePct}% match)`} onClose={() => setSelected(null)} size="lg">
          <div className="space-y-4 text-sm">
            {selected.status === 'PENDING' && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                Select which patient record should remain the <strong>Master Record</strong>. Merging is non-destructive: the secondary record is archived and linked to the surviving master record, never silently deleted.
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium w-32">Field</th>
                    <th className="px-3 py-2 text-left font-medium">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-900 dark:text-slate-100">
                        {selected.status === 'PENDING' && (
                          <input
                            type="radio"
                            name="survivor"
                            checked={survivorId === selected.patientA.id}
                            onChange={() => setSurvivorId(selected.patientA.id)}
                          />
                        )}
                        <span>{selected.patientA.fullName} (Master A)</span>
                      </label>
                    </th>
                    <th className="px-3 py-2 text-left font-medium">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-900 dark:text-slate-100">
                        {selected.status === 'PENDING' && (
                          <input
                            type="radio"
                            name="survivor"
                            checked={survivorId === selected.patientB.id}
                            onChange={() => setSurvivorId(selected.patientB.id)}
                          />
                        )}
                        <span>{selected.patientB.fullName} (Candidate B)</span>
                      </label>
                    </th>
                    <th className="px-3 py-2 text-left font-medium w-24">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selected.fieldComparisons ?? []).map((row: any) => (
                    <tr key={row.field}>
                      <td className="px-3 py-2 font-medium text-slate-500">{row.field}</td>
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100 tabular-nums">{row.valueA}</td>
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100 tabular-nums">{row.valueB}</td>
                      <td className="px-3 py-2">
                        <Badge tone={MATCH_TONE[row.match] ?? 'neutral'}>{fmtEnum(row.match)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selected.status === 'PENDING' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Steward Verification Note</label>
                  <Input
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Record verification evidence (e.g., ID check, phone confirmation)..."
                  />
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
                  <Button
                    variant="secondary"
                    disabled={dismissMut.isPending}
                    onClick={() => dismissMut.mutate({ id: selected.id, note: decisionNote })}
                    className="whitespace-nowrap shrink-0"
                  >
                    <XCircle className="h-4 w-4" /> Dismiss as Distinct
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
                    <Button
                      disabled={mergeMut.isPending}
                      onClick={() => mergeMut.mutate({ id: selected.id, chosenSurvivorId: survivorId, note: decisionNote })}
                      className="whitespace-nowrap shrink-0"
                    >
                      <GitMerge className="h-4 w-4" /> {mergeMut.isPending ? 'Merging...' : 'Confirm Safe Merge'}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  <span>{selected.decisionNote ?? `Reviewed by ${selected.reviewedBy ?? 'MPI Steward'}`}</span>
                </div>
                <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
              </div>
            )}
          </div>
        </QuickModal>
      )}
    </div>
  );
}
