import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Network,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtDateTime, fmtEnum } from '../../lib/utils';

const STATUS_LABEL: Record<string, string> = {
  DELIVERED: 'Delivered',
  RETRYING: 'Retrying',
  FAILED: 'Failed',
  QUEUED: 'Queued',
};

const DIR_LABEL: Record<string, string> = {
  INBOUND: 'Inbound',
  OUTBOUND: 'Outbound',
  BIDIRECTIONAL: 'Bidirectional',
};

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'blue'> = {
  DELIVERED: 'emerald',
  RETRYING: 'amber',
  FAILED: 'rose',
  QUEUED: 'blue',
};

const PROTO_TONE: Record<string, 'indigo' | 'teal' | 'blue'> = {
  HL7_V2: 'indigo',
  'HL7 v2': 'indigo',
  FHIR_R4: 'teal',
  'FHIR R4': 'teal',
  REST: 'blue',
};

export function InteropPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'messages' | 'endpoints'>('messages');
  const [search, setSearch] = useState('');
  const [protoFilter, setProtoFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [inspectMsg, setInspectMsg] = useState<any | null>(null);
  const [newEpOpen, setNewEpOpen] = useState(false);

  const [epForm, setEpForm] = useState({
    name: '',
    protocol: 'FHIR_R4',
    url: '',
    direction: 'BIDIRECTIONAL',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'interop'],
    queryFn: () => apiFetch('/enterprise/interop'),
  });

  const endpoints: any[] = data?.endpoints ?? [];
  const messages: any[] = data?.messages ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'interop'] });

  const createEpMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/interop/endpoints', {
      method: 'POST',
      body: JSON.stringify(epForm),
    }),
    onSuccess: () => {
      invalidate();
      setNewEpOpen(false);
      setEpForm({ name: '', protocol: 'FHIR_R4', url: '', direction: 'BIDIRECTIONAL' });
      toast.success('Integration endpoint registered.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to add endpoint'),
  });

  const toggleEpMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/enterprise/interop/endpoints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => { invalidate(); toast.success('Endpoint state updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const retryMut = useMutation({
    mutationFn: ({ protocol, id }: { protocol: string; id: string }) =>
      apiFetch(`/enterprise/interop/messages/${encodeURIComponent(protocol)}/${id}/retry`, {
        method: 'POST',
      }),
    onSuccess: () => {
      invalidate();
      setInspectMsg(null);
      toast.success('Message re-sent and delivered.');
    },
    onError: (e: any) => toast.error(e?.message || 'Retry failed'),
  });

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (protoFilter !== 'ALL' && m.protocol !== protoFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return [m.msgCode, m.messageType, m.endpointName, m.patientRef, m.errorMessage]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [messages, search, protoFilter, statusFilter]);

  const filteredEndpoints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return endpoints.filter((e) => {
      if (protoFilter !== 'ALL' && (protoFilter === 'HL7 v2' ? e.protocol !== 'HL7_V2' : e.protocol !== 'FHIR_R4')) return false;
      if (!q) return true;
      return [e.name, e.protocol, e.url, e.direction].join(' ').toLowerCase().includes(q);
    });
  }, [endpoints, search, protoFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'interop-messages.csv',
      ['Message Ref', 'Protocol', 'Type', 'Endpoint', 'Direction', 'Patient Ref', 'Status', 'Attempts', 'Latency (ms)', 'Timestamp'],
      filteredMessages.map((m) => [m.msgCode, m.protocol, m.messageType, m.endpointName, DIR_LABEL[m.direction] ?? fmtEnum(m.direction), m.patientRef, STATUS_LABEL[m.status] ?? fmtEnum(m.status), m.attempts, m.latencyMs, fmtDateTime(m.createdAt)]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Interop Engine (HL7 / FHIR)</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Endpoint connectivity, HL7 v2 (ADT, ORU, ORM) &amp; FHIR R4 message queues, delivery throughput, and payload inspection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewEpOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Add Endpoint
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Endpoints</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {summary.activeEndpoints ?? 0}/{summary.totalEndpoints ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">HL7 MLLP &amp; FHIR R4</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Throughput Today</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{(summary.throughputToday ?? 0).toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-0.5">Exchanged messages</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Delivered Queue</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.delivered ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.queued ?? 0} queued</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Retrying / Failed</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${((summary.failed ?? 0) + (summary.retrying ?? 0)) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {(summary.failed ?? 0) + (summary.retrying ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.retrying ?? 0} retrying · {summary.failed ?? 0} failed</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Error Rate</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.errorRatePct ?? 0) > 10 ? 'text-rose-600' : (summary.errorRatePct ?? 0) > 2 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.errorRatePct ?? 0}%
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Across monitored window</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('messages')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'messages' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Message Monitor ({messages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('endpoints')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'endpoints' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Endpoints ({endpoints.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'messages' ? 'Search type, PAT, ref...' : 'Search endpoint, URL...'}
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={protoFilter} onChange={(e) => setProtoFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Protocols</option>
            <option value="FHIR R4">FHIR R4</option>
            <option value="HL7 v2">HL7 v2</option>
          </Select>
          {tab === 'messages' && (
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="DELIVERED">Delivered</option>
              <option value="FAILED">Failed</option>
              <option value="QUEUED">Queued</option>
              <option value="RETRYING">Retrying</option>
            </Select>
          )}
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load interoperability monitor.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading HL7 / FHIR queues...</Card>
      ) : tab === 'messages' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Timestamp</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Protocol / Type</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Endpoint</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Patient</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Latency</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Status</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMessages.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No messages match your filters.</td>
                  </tr>
                ) : filteredMessages.map((m) => (
                  <tr key={`${m.protocol}-${m.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <p className="text-xs font-medium tabular-nums text-slate-700 dark:text-slate-200">{fmtDateTime(m.createdAt)}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={PROTO_TONE[m.protocol] ?? 'blue'}>{m.protocol}</Badge>
                        <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">{m.messageType}</span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 max-w-[200px]">
                      <p className="text-slate-800 dark:text-slate-200 truncate">{m.endpointName}</p>
                      <p className="text-xs text-slate-500">{DIR_LABEL[m.direction] ?? fmtEnum(m.direction)} · Attempt {m.attempts}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap font-mono text-xs text-slate-700 dark:text-slate-300">{m.patientRef}</td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums text-xs text-slate-600 dark:text-slate-300">
                      {m.latencyMs > 0 ? `${m.latencyMs} ms` : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[m.status] ?? 'blue'}>{STATUS_LABEL[m.status] ?? fmtEnum(m.status)}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => setInspectMsg(m)}
                          className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                        >
                          Payload
                        </Button>
                        {(m.status === 'FAILED' || m.status === 'RETRYING' || m.status === 'QUEUED') && (
                          <Button
                            disabled={retryMut.isPending}
                            onClick={() => retryMut.mutate({ protocol: m.protocol, id: m.id })}
                            className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="h-3 w-3" /> Retry
                          </Button>
                        )}
                      </div>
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
                  <th className="px-2.5 py-2.5 text-left font-medium">Endpoint</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Protocol</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Direction</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Today</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Latency</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Error Rate</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">State</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEndpoints.map((ep) => (
                  <tr key={ep.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 max-w-[220px]">
                      <div className="flex items-start gap-2">
                        <Network className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{ep.name}</p>
                          <p className="text-xs font-mono text-slate-500 truncate">{ep.url}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={PROTO_TONE[ep.protocol] ?? 'blue'}>{ep.protocol === 'HL7_V2' ? 'HL7 v2' : ep.protocol === 'FHIR_R4' ? 'FHIR R4' : 'REST'}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">{DIR_LABEL[ep.direction] ?? fmtEnum(ep.direction)}</td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums font-medium">{ep.messagesToday}</td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums text-xs">{ep.isActive ? `${ep.latencyMs} ms` : '—'}</td>
                    <td className={`px-2.5 py-2.5 text-right whitespace-nowrap tabular-nums text-xs font-medium ${ep.errorRatePct > 1.5 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {ep.errorRatePct}%
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={ep.isActive ? 'emerald' : 'neutral'}>{ep.isActive ? 'Active' : 'Paused'}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        disabled={toggleEpMut.isPending}
                        onClick={() => toggleEpMut.mutate({ id: ep.id, isActive: !ep.isActive })}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        {ep.isActive ? 'Pause' : 'Enable'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Payload Inspection Modal */}
      {inspectMsg && (
        <QuickModal title={`Payload Inspector — ${inspectMsg.msgCode} (${inspectMsg.messageType})`} onClose={() => setInspectMsg(null)} size="lg">
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Protocol</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{inspectMsg.protocol}</p>
              </div>
              <div>
                <p className="text-slate-500">Endpoint</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{inspectMsg.endpointName}</p>
              </div>
              <div>
                <p className="text-slate-500">Status</p>
                <div className="mt-0.5"><Badge tone={STATUS_TONE[inspectMsg.status] ?? 'blue'}>{STATUS_LABEL[inspectMsg.status] ?? fmtEnum(inspectMsg.status)}</Badge></div>
              </div>
              <div>
                <p className="text-slate-500">Attempts / Latency</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspectMsg.attempts} · {inspectMsg.latencyMs > 0 ? `${inspectMsg.latencyMs} ms` : '—'}
                </p>
              </div>
            </div>
            {inspectMsg.errorMessage && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                {inspectMsg.errorMessage}
              </div>
            )}
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1.5">Raw Wire Payload</p>
              <pre className="rounded-lg bg-slate-950 text-slate-100 text-xs font-mono p-4 overflow-x-auto max-h-72 leading-relaxed whitespace-pre-wrap">
                {String(inspectMsg.payload ?? '').replace(/\r/g, '\n')}
              </pre>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setInspectMsg(null)}>Close</Button>
              {(inspectMsg.status === 'FAILED' || inspectMsg.status === 'RETRYING' || inspectMsg.status === 'QUEUED') && (
                <Button onClick={() => retryMut.mutate({ protocol: inspectMsg.protocol, id: inspectMsg.id })}>
                  <RefreshCw className="h-4 w-4" /> Retry Delivery
                </Button>
              )}
            </div>
          </div>
        </QuickModal>
      )}

      {/* Add Endpoint Modal */}
      {newEpOpen && (
        <QuickModal title="Register Integration Endpoint" onClose={() => setNewEpOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createEpMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Endpoint Name</label>
              <Input required value={epForm.name} onChange={(e) => setEpForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g., Regional HIE Gateway" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Protocol</label>
                <Select value={epForm.protocol} onChange={(e) => setEpForm((f) => ({ ...f, protocol: e.target.value }))}>
                  <option value="FHIR_R4">FHIR R4</option>
                  <option value="HL7_V2">HL7 v2 (MLLP)</option>
                  <option value="REST">REST JSON</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Direction</label>
                <Select value={epForm.direction} onChange={(e) => setEpForm((f) => ({ ...f, direction: e.target.value }))}>
                  <option value="BIDIRECTIONAL">Bidirectional</option>
                  <option value="INBOUND">Inbound</option>
                  <option value="OUTBOUND">Outbound</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Endpoint URL</label>
              <Input required value={epForm.url} onChange={(e) => setEpForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://fhir.example.org/r4" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewEpOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createEpMut.isPending}>{createEpMut.isPending ? 'Saving...' : 'Register'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
