import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  Phone,
  Plus,
  Search,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { DOCTOR_DESIGNATIONS, DOCTOR_SPECIALTIES } from '../../lib/options';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { useLanguage } from '../../i18n/LanguageContext';

const DOCTOR_RE = /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;
const NON_CLINICAL_DEPT_RE = /administration|human resource|\bhr\b|finance|billing|accounting|\bit\b/i;

export function DoctorsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [onlyDoctors, setOnlyDoctors] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);
  const [err, setErr] = useState('');

  const { t, tn } = useLanguage();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    departmentId: '',
    designation: 'Consultant Doctor',
    specialization: 'Internal Medicine',
    licenseNumber: '',
    baseSalary: 15000,
    consultationFee: 1200,
    followUpFee: 600,
    status: 'ACTIVE',
    avatarUrl: '',
  });

  const { data: empRes, isLoading } = useQuery<any>({
    queryKey: ['doctors-list'],
    queryFn: () => apiFetch('/employees?limit=100'),
  });
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments-list'],
    queryFn: async () => {
      const r = await apiFetch<any>('/departments');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const sortedDepartments = useMemo(
    () => sortByNameAsc(departments, (d: any) => d.name ?? ''),
    [departments],
  );

  const clinicalDepartments = useMemo(
    () => sortedDepartments.filter((d: any) => !NON_CLINICAL_DEPT_RE.test(String(d.name ?? ''))),
    [sortedDepartments],
  );

  const specialtyOptions = useMemo(() => {
    const base = new Set<string>(DOCTOR_SPECIALTIES);
    if (form.specialization) base.add(form.specialization);
    return sortByNameAsc(Array.from(base));
  }, [form.specialization]);

  const designationOptions = useMemo(() => {
    const base = new Set<string>(DOCTOR_DESIGNATIONS);
    if (form.designation) base.add(form.designation);
    return sortByNameAsc(Array.from(base));
  }, [form.designation]);

  const allStaff: any[] = useMemo(
    () => (Array.isArray(empRes) ? empRes : empRes?.items ?? []),
    [empRes],
  );

  const doctors = useMemo(() => {
    const matched = allStaff.filter((e) => {
      const deptName = String(e.department?.name ?? '');
      if (NON_CLINICAL_DEPT_RE.test(deptName)) return false;
      const spec = String(e.specialization ?? '');
      const desig = String(e.designation ?? '');
      if (/specialist staff/i.test(spec) || /specialist staff/i.test(desig)) {
        return /^dr\.?\s/i.test(String(e.firstName ?? ''));
      }
      return (
        DOCTOR_RE.test(desig) ||
        DOCTOR_RE.test(spec) ||
        /^dr\.?\s/i.test(String(e.firstName ?? ''))
      );
    });
    const pool = onlyDoctors ? matched : allStaff;
    const q = search.trim().toLowerCase();
    return pool.filter((e) => {
      if (deptFilter && e.departmentId !== deptFilter) return false;
      if (!q) return true;
      return `${e.firstName} ${e.lastName} ${e.email} ${e.designation ?? ''} ${e.specialization ?? ''} ${e.employeeCode ?? ''} ${e.licenseNumber ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [allStaff, onlyDoctors, deptFilter, search]);

  const totalPages = Math.max(1, Math.ceil(doctors.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDoctors = doctors.slice((safePage - 1) * pageSize, safePage * pageSize);

  const activeCount = doctors.filter((d) => d.status === 'ACTIVE').length;
  const specCount = new Set(doctors.map((d) => d.specialization || d.designation).filter(Boolean)).size;

  const openAdd = () => {
    setEditing(null);
    setErr('');
    setForm({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      departmentId: clinicalDepartments[0]?.id ?? departments[0]?.id ?? '',
      designation: 'Consultant Doctor',
      specialization: 'Internal Medicine',
      licenseNumber: '',
      baseSalary: 15000,
      consultationFee: 1200,
      followUpFee: 600,
      status: 'ACTIVE',
      avatarUrl: '',
    });
    setModalOpen(true);
  };

  const openEdit = (d: any) => {
    setEditing(d);
    setErr('');
    setForm({
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      email: d.email ?? '',
      phone: d.phone ?? '',
      departmentId: d.departmentId ?? '',
      designation: d.designation ?? 'Consultant Doctor',
      specialization: d.specialization ?? 'Internal Medicine',
      licenseNumber: d.licenseNumber ?? '',
      baseSalary: Number(d.baseSalary ?? 0),
      consultationFee: Number(d.consultationFee ?? 0),
      followUpFee: Number(d.followUpFee ?? 0),
      status: d.status ?? 'ACTIVE',
      avatarUrl: d.avatarUrl ?? '',
    });
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        departmentId: form.departmentId || undefined,
        designation: form.designation.trim(),
        specialization: form.specialization.trim() || undefined,
        licenseNumber: form.licenseNumber.trim() || undefined,
        baseSalary: Number(form.baseSalary),
        consultationFee: Number(form.consultationFee || 0),
        followUpFee: Number(form.followUpFee || 0),
        status: form.status,
        avatarUrl: form.avatarUrl.trim() || null,
      };
      if (editing) {
        return apiFetch(`/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({ ...payload, joiningDate: new Date().toISOString() }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doctors-list'] });
      qc.invalidateQueries({ queryKey: ['employees-min'] });
      setModalOpen(false);
      toast.success(editing ? 'Doctor updated' : 'Doctor added');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save doctor'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/employees/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: 'Deactivated from Doctor Management' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doctors-list'] });
      qc.invalidateQueries({ queryKey: ['employees-min'] });
      setRemoveTarget(null);
      toast.success('Doctor deactivated');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to deactivate doctor'),
  });

  const statusTone = (s: string): 'emerald' | 'amber' | 'rose' | 'neutral' =>
    s === 'ACTIVE' ? 'emerald' : s === 'ON_LEAVE' ? 'amber' : s === 'TERMINATED' ? 'rose' : 'neutral';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Doctors Management</h1>
          <p className="text-sm text-slate-500">
            Manage clinical physicians, specialties, licenses, qualifications, shift availability, and consultation fees.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('/appointments')}>
            <Calendar className="h-4 w-4" />
            Appointments
          </Button>
          <Button type="button" onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Doctor
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-xs uppercase font-medium text-slate-500">Doctors Shown</p>
          {isLoading ? <Skeleton className="h-8 w-14 mt-1" /> : <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{doctors.length}</p>}
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase font-medium text-slate-500">Active Physicians</p>
          {isLoading ? <Skeleton className="h-8 w-14 mt-1" /> : <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{activeCount}</p>}
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase font-medium text-slate-500">Specialties</p>
          {isLoading ? <Skeleton className="h-8 w-14 mt-1" /> : <p className="text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">{specCount}</p>}
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-80 sm:w-96 max-w-full">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search doctor, specialty, license..."
              className="pl-9"
            />
          </div>
          <Select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            className="w-56"
          >
            <option value="">All Clinical Departments</option>
            {(onlyDoctors ? clinicalDepartments : sortedDepartments).map((d: any) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={onlyDoctors}
              onChange={(e) => {
                setOnlyDoctors(e.target.checked);
                setPage(1);
              }}
              className="rounded accent-emerald-600"
            />
            <span>Clinical doctors only</span>
          </label>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading doctors...</p>
          ) : pagedDoctors.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No doctors match your filter.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5">Doctor &amp; License</th>
                  <th className="px-3 py-2.5">Specialty &amp; Qualifications</th>
                  <th className="px-3 py-2.5">Department</th>
                  <th className="px-3 py-2.5">Contact</th>
                  <th className="px-3 py-2.5">Availability &amp; Fee</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedDoctors.map((d: any) => {
                  const shift = d.shifts?.[0];
                  const qualifications = (d.credentials ?? []).map((c: any) => c.name || c.title).filter(Boolean);
                  const fee = Number(d.consultationFee ?? 0);
                  const followFee = Number(d.followUpFee ?? 0);
                  return (
                    <tr
                      key={d.id}
                      className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <Avatar src={d.avatarUrl} name={fmtDoctorName(d)} size="sm" />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{fmtDoctorName(d)}</p>
                            <p className="text-xs text-slate-500 mt-0.5 font-mono">
                              {d.licenseNumber ? `Lic: ${d.licenseNumber}` : 'License pending'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {d.specialization || d.designation || '—'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{d.designation}</p>
                        {qualifications.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {qualifications.map((q: string) => (
                              <span
                                key={q}
                                className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                <Award className="h-3 w-3 text-emerald-600" />
                                {q}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap">{d.department?.name ?? '—'}</td>
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        {d.email && (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{d.email}</span>
                          </div>
                        )}
                        {d.phone && (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{d.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap space-y-1">
                        <div className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                          <Clock className="h-3 w-3 text-slate-400" />
                          <span>
                            {shift
                              ? `${fmtEnum(shift.shiftType)} (${shift.startTime}–${shift.endTime})`
                              : 'Mon–Fri (09:00–17:00)'}
                          </span>
                        </div>
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {t('Consultation Fee')}: {fmtCurrency(fee, 0)}
                        </p>
                        {followFee > 0 && (
                          <p className="text-[11px] text-slate-500">
                            {t('Follow-Up')}: {fmtCurrency(followFee, 0)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone(d.status)}>{fmtEnum(d.status)}</Badge>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                            onClick={() => navigate(`/appointments?doctorId=${d.id}`)}
                          >
                            Book
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => openEdit(d)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                            onClick={() => setRemoveTarget(d)}
                          >
                            Remove
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
          <span>
            Showing {pagedDoctors.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, doctors.length)} of {doctors.length} doctors
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1 text-xs"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Page {safePage} of {totalPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1 text-xs"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? 'Edit Doctor' : 'Add Doctor'} onClose={() => setModalOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded">{err}</p>}
            <PhotoUploader
              category="staff"
              label="Doctor Photo (optional)"
              shape="circle"
              compact
              enableCamera
              fallbackName={`${form.firstName} ${form.lastName}`.trim() || 'Doctor'}
              value={form.avatarUrl}
              onChange={(url) => setForm((f) => ({ ...f, avatarUrl: url ?? '' }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">First Name</label>
                <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Last Name</label>
                <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email</label>
                <Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
                <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Specialization</label>
                <Select
                  required
                  value={form.specialization}
                  onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                >
                  {specialtyOptions.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Designation</label>
                <Select
                  required
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                >
                  {designationOptions.map((des) => (
                    <option key={des} value={des}>
                      {des}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  License Number
                </label>
                <Input
                  value={form.licenseNumber}
                  onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                  placeholder="BMDC-10234"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department</label>
                <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">None</option>
                  {clinicalDepartments.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Consultation Fee (৳) *</label>
                <Input
                  required
                  type="number"
                  min={0}
                  step="50"
                  value={form.consultationFee}
                  onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Follow-Up Fee (৳)</label>
                <Input
                  type="number"
                  min={0}
                  step="50"
                  value={form.followUpFee}
                  onChange={(e) => setForm({ ...form, followUpFee: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Base Salary (৳)</label>
                <Input
                  type="number"
                  min={0}
                  value={form.baseSalary}
                  onChange={(e) => setForm({ ...form, baseSalary: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_LEAVE">On Leave</option>
                  <option value="TERMINATED">Terminated</option>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Add Doctor'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {removeTarget && (
        <QuickModal title="Deactivate Doctor" onClose={() => setRemoveTarget(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Deactivate <strong>{fmtDoctorName(removeTarget)}</strong> ({removeTarget.employeeCode}) from active clinical scheduling?
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate(removeTarget.id)}
              >
                {deleteMut.isPending ? 'Removing...' : 'Deactivate'}
              </Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
