import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Award, CheckCircle2, Paperclip, Plus, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, sortByNameAsc } from '../../lib/utils';

export function CredentialingPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'credentials' | 'privileges'>('credentials');
  const [search, setSearch] = useState('');
  const [verifyFilter, setVerifyFilter] = useState('ALL');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    employeeId: '',
    name: '',
    issuer: '',
    licenseNumber: '',
    issueDate: '',
    expiryDate: '',
    fileName: '',
    verified: false,
  });

  const { data, isLoading } = useQuery<{ credentials: any[]; privileges: any[] }>({
    queryKey: ['enterprise', 'credentialing'],
    queryFn: () => apiFetch('/enterprise/credentialing'),
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );
  const credentials = data?.credentials ?? [];
  const privileges = data?.privileges ?? [];

  const filteredCreds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return credentials.filter((c) => {
      if (verifyFilter === 'VERIFIED' && !c.verified) return false;
      if (verifyFilter === 'PENDING' && c.verified) return false;
      if (verifyFilter === 'EXPIRING' && (c.daysToExpiry === null || c.daysToExpiry > 60)) return false;
      if (!q) return true;
      return [c.employeeName, c.departmentName, c.name, c.issuer, c.licenseNumber].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [credentials, search, verifyFilter]);

  const filteredPrivs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return privileges.filter((p) => {
      if (!q) return true;
      return [p.employeeName, p.departmentName, p.privilege, p.scope, p.status].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [privileges, search]);

  const kpis = useMemo(() => {
    const verified = credentials.filter((c) => c.verified).length;
    const pending = credentials.filter((c) => !c.verified).length;
    const expiring = credentials.filter((c) => c.daysToExpiry !== null && c.daysToExpiry <= 60).length;
    return { total: credentials.length, verified, pending, expiring, privileges: privileges.length };
  }, [credentials, privileges]);

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/enterprise/credentialing/credentials', {
        method: 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'credentialing'] });
      setOpen(false);
      toast.success('Credential added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to add credential'),
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/enterprise/credentialing/credentials/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verified: true, committeeApproved: true }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'credentialing'] });
      toast.success('Credential verified and committee approved.');
    },
    onError: (e: any) => toast.error(e?.message || 'Verification failed'),
  });

  const openCreate = () => {
    setForm({
      employeeId: employees[0]?.id ?? '',
      name: '',
      issuer: '',
      licenseNumber: '',
      issueDate: '',
      expiryDate: '',
      fileName: '',
      verified: false,
    });
    setOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Credentialing &amp; Privileging</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verify clinical licenses, track renewal alerts, and oversee committee-approved scope of practice privileges.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Credential
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Credentials</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-emerald-600">Verified</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis.verified}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-amber-600">Pending Review</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{kpis.pending}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-rose-600">Expiring ≤ 60d</p>
          <p className={`text-2xl font-bold mt-1 ${kpis.expiring > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{kpis.expiring}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-indigo-600">Active Privileges</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{kpis.privileges}</p>
        </Card>
      </div>

      {/* Tab & Filter Bar */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setTab('credentials')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              tab === 'credentials' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100'
            }`}
          >
            Credentials ({credentials.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('privileges')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              tab === 'privileges' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100'
            }`}
          >
            Clinical Privileges ({privileges.length})
          </button>
        </div>
        <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff, license, issuer..."
              className="pl-9"
            />
          </div>
          {tab === 'credentials' && (
            <Select value={verifyFilter} onChange={(e) => setVerifyFilter(e.target.value)} className="w-36">
              <option value="ALL">All</option>
              {sortByNameAsc(
                [
                  { value: 'EXPIRING', label: 'Expiring ≤ 60d' },
                  { value: 'PENDING', label: 'Pending' },
                  { value: 'VERIFIED', label: 'Verified' },
                ],
                (o) => o.label,
              ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          )}
        </div>
      </Card>

      {tab === 'credentials' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading credentials...</p>
            ) : filteredCreds.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No credentials match your filters.</p>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-2 py-2">Employee</th>
                    <th className="px-2 py-2">Department</th>
                    <th className="px-2 py-2">Credential</th>
                    <th className="px-2 py-2">Issuer &amp; License #</th>
                    <th className="px-2 py-2">Issued</th>
                    <th className="px-2 py-2">Expiry</th>
                    <th className="px-2 py-2">Verification</th>
                    <th className="px-2 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCreds.map((c: any) => {
                    const expired = c.daysToExpiry !== null && c.daysToExpiry < 0;
                    const expiringSoon = c.daysToExpiry !== null && c.daysToExpiry >= 0 && c.daysToExpiry <= 60;
                    return (
                      <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-2 py-2 font-medium text-slate-900 dark:text-slate-100 max-w-[120px] leading-tight">
                          {c.employeeName}
                        </td>
                        <td className="px-2 py-2 text-xs text-slate-600 dark:text-slate-300 leading-tight">{c.departmentName}</td>
                        <td className="px-2 py-2 max-w-[175px]">
                          <div className="flex items-start gap-1.5 font-medium leading-tight">
                            <Award className="h-3.5 w-3.5 text-indigo-600 shrink-0 mt-0.5" />
                            <span>{c.name}</span>
                          </div>
                          {c.fileName && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 mt-0.5">
                              <Paperclip className="h-3 w-3" /> {c.fileName}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-[11px] leading-tight">
                          <div className="font-medium text-slate-700 dark:text-slate-300">{c.issuer}</div>
                          <div className="font-mono text-slate-500">{c.licenseNumber}</div>
                        </td>
                        <td className="px-2 py-2 text-[11px] whitespace-nowrap">{fmtDateOnly(c.issueDate)}</td>
                        <td className="px-2 py-2 text-[11px] whitespace-nowrap">
                          <div>{fmtDateOnly(c.expiryDate)}</div>
                          {expired && (
                            <Badge tone="rose" className="mt-0.5 text-[10px] py-0 px-1.5 gap-1">
                              <AlertTriangle className="h-2.5 w-2.5" /> Expired
                            </Badge>
                          )}
                          {expiringSoon && (
                            <Badge tone="amber" className="mt-0.5 text-[10px] py-0 px-1.5 gap-1">
                              <AlertTriangle className="h-2.5 w-2.5" /> {c.daysToExpiry}d left
                            </Badge>
                          )}
                        </td>
                        <td className="px-2 py-2 text-xs">
                          {c.verified ? (
                            <div className="space-y-0.5">
                              <Badge tone="emerald" className="gap-1">
                                <ShieldCheck className="h-3 w-3" /> Verified
                              </Badge>
                              <div className="text-[11px] text-slate-500 break-all leading-tight">
                                {c.verifiedBy}
                              </div>
                            </div>
                          ) : (
                            <Badge tone="amber">Pending</Badge>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right whitespace-nowrap">
                          {!c.verified && (
                            <Button
                              variant="secondary"
                              title="Verify & Approve"
                              className="px-2 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                              disabled={verifyMut.isPending}
                              onClick={() => verifyMut.mutate(c.id)}
                            >
                              <CheckCircle2 className="h-3 w-3" /> Verify
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {filteredPrivs.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No clinical privilege records found.</p>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-3.5 py-2.5">Employee</th>
                    <th className="px-3.5 py-2.5">Department</th>
                    <th className="px-3.5 py-2.5">Scope of Practice</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Granted Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPrivs.map((p: any) => (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="px-3.5 py-2.5 font-medium">{p.employeeName}</td>
                      <td className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">{p.departmentName}</td>
                      <td className="px-3.5 py-2.5">{p.privilege ?? p.scope}</td>
                      <td className="px-3.5 py-2.5"><Badge tone="emerald">{p.status}</Badge></td>
                      <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">{fmtDateOnly(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}

      {open && (
        <QuickModal title="Add Staff Credential" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
              <SearchableSelect
                required
                value={form.employeeId}
                onChange={(v) => setForm({ ...form, employeeId: v })}
                placeholder="Select employee..."
                searchPlaceholder="Search staff member..."
                options={sortedEmployees.map((e: any) => ({
                  value: e.id,
                  label: `${e.firstName} ${e.lastName}`,
                  sublabel: e.department?.name || e.designation || 'General',
                }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Credential Name</label>
                <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Board Certified Cardiology" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Issuing Body</label>
                <Input required value={form.issuer} onChange={(e) => setForm({ ...form, issuer: e.target.value })} placeholder="e.g., State Medical Board" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">License Number</label>
              <Input value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} placeholder="e.g., MD-2026-44109" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Issue Date</label>
                <Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Expiry Date</label>
                <Input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Document Upload (optional)</label>
              <Input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setForm((prev) => ({ ...prev, fileName: f.name }));
                }}
              />
              {form.fileName && <p className="text-[11px] text-emerald-700 mt-1">Selected: {form.fileName}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Saving...' : 'Save Credential'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
