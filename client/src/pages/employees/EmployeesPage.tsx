import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, Eye, FileDown, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { STAFF_DESIGNATIONS } from '../../lib/options';

const EMPTY = { firstName: '', lastName: '', email: '', phone: '', gender: 'MALE', designation: 'Registered Nurse', departmentId: '', baseSalary: '25000', employmentType: 'FULL_TIME', licenseNumber: '', avatarUrl: '' };

export function EmployeesPage() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'employeeCode' | 'name' | 'salary' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: res, isLoading } = useQuery<any>({
    queryKey: ['employees', search, deptFilter, statusFilter, sortBy, sortDir, page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '10', sortBy, sortDir });
      if (search) p.set('search', search);
      if (deptFilter) p.set('departmentId', deptFilter);
      if (statusFilter) p.set('status', statusFilter);
      return apiFetch(`/employees?${p.toString()}`);
    },
  });
  const { data: departments = [] } = useQuery<any[]>({ queryKey: ['departments'], queryFn: () => apiFetch('/departments') });
  const { data: profile } = useQuery<any>({
    queryKey: ['employee-profile', profileId],
    queryFn: () => apiFetch(`/employees/${profileId}`),
    enabled: Boolean(profileId),
  });

  const items: any[] = res?.items ?? [];
  const total: number = res?.total ?? 0;
  const totalPages: number = Math.max(1, res?.totalPages ?? 1);

  const requestedProfile = searchParams.get('profile');
  useEffect(() => {
    if (!requestedProfile) return;
    if (requestedProfile === '1') {
      if (items.length > 0 && !profileId) {
        setProfileId(items[0].id);
      }
    } else if (profileId !== requestedProfile) {
      setProfileId(requestedProfile);
    }
  }, [requestedProfile, items, profileId]);

  const closeProfileModal = () => {
    setProfileId(null);
    if (searchParams.has('profile')) {
      const next = new URLSearchParams(searchParams);
      next.delete('profile');
      setSearchParams(next, { replace: true });
    }
  };

  const toggleSort = (col: 'employeeCode' | 'name' | 'salary' | 'status') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('asc'); }
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/employees/${editing.id}` : '/employees', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...form,
          baseSalary: Number(form.baseSalary),
          departmentId: form.departmentId || null,
          avatarUrl: form.avatarUrl.trim() || null,
        }),
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['employees'] }); toast.success(editing ? 'Employee updated' : 'Employee created'); setModalOpen(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/employees/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['employees'] }); toast.success('Employee deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusTone = (s: string) => (s === 'ACTIVE' ? 'emerald' : s === 'ON_LEAVE' ? 'amber' : 'rose');
  const activeOnPage = useMemo(() => items.filter((e) => e.status === 'ACTIVE').length, [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Employees</h1>
            {isLoading ? (
              <Skeleton className="h-5 w-28 rounded-full" />
            ) : (
              <Badge tone="emerald"><Users className="h-3 w-3 mr-1 inline" /> {total} Total Staff</Badge>
            )}
          </div>
          <p className="text-sm text-slate-500">Staff directory, clickable employee profiles, credentials, leave, and payroll history.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/employees/export/csv', 'employees-export.csv')}>
            <FileDown className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => { setEditing(null); setForm({ ...EMPTY, departmentId: departments[0]?.id ?? '' }); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, code, role, email..." className="pl-8" />
          </div>
          <Select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }} className="w-48">
            <option value="">All Departments</option>
            {sortByNameAsc(departments, (d: any) => d.name ?? '').map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-36">
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_LEAVE">On Leave</option>
            <option value="TERMINATED">Terminated</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading employees...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('name')}>Employee <ArrowUpDown className="h-3 w-3 inline" /></th>
                  <th className="px-3 py-2.5">Role / Dept</th>
                  <th className="px-3 py-2.5">Contact</th>
                  <th className="px-3 py-2.5 text-right cursor-pointer" onClick={() => toggleSort('salary')}>Base Salary <ArrowUpDown className="h-3 w-3 inline" /></th>
                  <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('status')}>Status <ArrowUpDown className="h-3 w-3 inline" /></th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={e.avatarUrl} name={`${e.firstName} ${e.lastName}`} size="sm" />
                        <div className="min-w-0">
                          <button type="button" onClick={() => setProfileId(e.id)} className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline text-left">
                            {e.firstName} {e.lastName}
                          </button>
                          <div className="text-xs text-slate-500">{fmtEnum(e.gender)} • {fmtEnum(e.employmentType)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{e.designation}</div>
                      <div className="text-slate-500">{e.department?.name ?? 'Unassigned'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{e.email}</div>
                      <div className="text-slate-500">{e.phone}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap">{fmtCurrency(Number(e.baseSalary))}</td>
                    <td className="px-3 py-2.5"><Badge tone={statusTone(e.status)}>{fmtEnum(e.status)}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => setProfileId(e.id)}><Eye className="h-3.5 w-3.5" /> Profile</Button>
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(e); setForm({ firstName: e.firstName, lastName: e.lastName, email: e.email, phone: e.phone, gender: e.gender, designation: e.designation, departmentId: e.departmentId ?? '', baseSalary: String(e.baseSalary), employmentType: e.employmentType, licenseNumber: e.licenseNumber ?? '', avatarUrl: e.avatarUrl ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="secondary" className="py-1 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50" onClick={() => setDelTarget(e)}>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-400">No employees match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span>Showing {items.length} ({activeOnPage} active on page) of {total} {total === 1 ? 'employee' : 'employees'}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button>
            <span>Page {page} of {totalPages}</span>
            <Button variant="secondary" className="py-1 px-2.5 text-xs" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Employee — ${editing.employeeCode}` : 'Add Employee'} size="lg" onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <PhotoUploader
              category="staff"
              label="Staff Photo (optional)"
              shape="circle"
              compact
              enableCamera
              fallbackName={`${form.firstName} ${form.lastName}`.trim() || 'Staff'}
              value={form.avatarUrl}
              onChange={(url) => setForm((f) => ({ ...f, avatarUrl: url ?? '' }))}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">First Name *</label><Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Last Name *</label><Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Email *</label><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Phone *</label><Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Gender</label><Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Department</label><Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}><option value="">Unassigned</option>{sortByNameAsc(departments, (d: any) => d.name ?? '').map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Designation *</label>
                <Select required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  <option value="">Select designation...</option>
                  {sortByNameAsc(
                    Array.from(new Set([...STAFF_DESIGNATIONS, ...(form.designation ? [form.designation] : [])])),
                  ).map((des) => (
                    <option key={des} value={des}>{des}</option>
                  ))}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Base Salary (৳)</label><Input type="number" min={0} step="0.01" value={form.baseSalary} onChange={(e) => setForm({ ...form, baseSalary: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Employment Type</label><Select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}><option value="CONTRACT">Contract</option><option value="FULL_TIME">Full Time</option><option value="PART_TIME">Part Time</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">License #</label><Input value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>Save Employee</Button></div>
          </form>
        </QuickModal>
      )}

      {profileId && (
        <QuickModal title={profile ? `Employee Profile — ${profile.firstName} ${profile.lastName}` : 'Loading Profile...'} size="xl" onClose={closeProfileModal}>
          {!profile ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading profile details...</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-3.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                <Avatar src={profile.avatarUrl} name={`${profile.firstName} ${profile.lastName}`} size="lg" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{profile.firstName} {profile.lastName}</h3>
                  <p className="text-xs text-slate-500">{profile.designation} · {profile.department?.name ?? 'General'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3"><p className="text-slate-500">Code / Role</p><p className="font-semibold">{profile.employeeCode} • {profile.designation}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3"><p className="text-slate-500">Department</p><p className="font-semibold">{profile.department?.name ?? '—'}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3"><p className="text-slate-500">Hire Date</p><p className="font-semibold">{fmtDateOnly(profile.hireDate)}</p></div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3"><p className="text-slate-500">Status</p><Badge tone={statusTone(profile.status)}>{fmtEnum(profile.status)}</Badge></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1">
                  <p className="font-semibold uppercase text-slate-500">Contact &amp; Emergency</p>
                  <p>Email: <strong>{profile.email}</strong></p>
                  <p>Phone: <strong>{profile.phone}</strong></p>
                  <p>Emergency: <strong>{profile.emergencyContact ?? 'On file at HR desk'}</strong></p>
                  <p>License: <strong className="font-mono">{profile.licenseNumber ?? 'N/A'}</strong></p>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1">
                  <p className="font-semibold uppercase text-slate-500">Credentials &amp; Training</p>
                  <p>Credentials: <strong>{(profile.credentials ?? []).length}</strong> ({(profile.credentials ?? []).filter((c: any) => c.verified).length} verified)</p>
                  {(profile.credentials ?? []).slice(0, 3).map((c: any) => <p key={c.id} className="text-slate-600 dark:text-slate-400">• {c.name} ({c.issuer})</p>)}
                  <p className="pt-1">Training Records: <strong>{(profile.trainingRecords ?? []).length}</strong></p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  <p className="font-semibold uppercase text-slate-500 mb-1.5">Recent Leave Requests</p>
                  {(profile.leaveRequests ?? []).length === 0 ? <p className="text-slate-400">No leave requests.</p> : (profile.leaveRequests ?? []).slice(0, 4).map((l: any) => (
                    <div key={l.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <span>{fmtEnum(l.leaveType)} ({fmtDateOnly(l.startDate)})</span>
                      <Badge tone={l.status === 'APPROVED' ? 'emerald' : l.status === 'REJECTED' ? 'rose' : 'amber'}>{fmtEnum(l.status)}</Badge>
                    </div>
                  ))}
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  <p className="font-semibold uppercase text-slate-500 mb-1.5">Recent Payroll</p>
                  {(profile.payrolls ?? []).length === 0 ? <p className="text-slate-400">No payroll records.</p> : (profile.payrolls ?? []).slice(0, 4).map((p: any) => (
                    <div key={p.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <span>{p.month}/{p.year}</span>
                      <span className="font-semibold">{fmtCurrency(Number(p.netSalary))} ({fmtEnum(p.status)})</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Employee" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete employee <strong>{delTarget.firstName} {delTarget.lastName}</strong> ({delTarget.employeeCode})?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}
    </div>
  );
}
