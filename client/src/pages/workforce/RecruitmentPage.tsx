import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { STAFF_DESIGNATIONS } from '../../lib/options';

type Stage = 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED';
const STAGES: Stage[] = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];

const statusTone = (status: string) => {
  switch (String(status).toUpperCase()) {
    case 'OPEN': return 'emerald';
    case 'INTERVIEWING': return 'blue';
    case 'OFFER': return 'indigo';
    case 'FILLED':
    case 'CLOSED': return 'neutral';
    default: return 'amber';
  }
};

const stageTone = (stage: string) => {
  switch (String(stage).toUpperCase()) {
    case 'HIRED': return 'emerald';
    case 'OFFER': return 'indigo';
    case 'INTERVIEW': return 'blue';
    case 'SCREENING': return 'teal';
    case 'REJECTED': return 'rose';
    default: return 'amber';
  }
};

export function RecruitmentPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [jobOpen, setJobOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<any | null>(null);
  const [jobForm, setJobForm] = useState({
    jobTitle: '',
    department: '',
    openings: 1,
    status: 'OPEN',
    description: '',
    salaryRange: '৳30,000 – ৳55,000 / mo',
  });

  const [pipelineJob, setPipelineJob] = useState<any | null>(null);
  const [newCandidate, setNewCandidate] = useState({ name: '', email: '', interviewDate: '', notes: '' });

  const [hireTarget, setHireTarget] = useState<{ job: any; candidate: any } | null>(null);
  const [hireForm, setHireForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '+1-555-0199',
    gender: 'OTHER',
    designation: '',
    departmentId: '',
    baseSalary: 38000,
    employmentType: 'FULL_TIME',
  });

  const { data: jobs = [], isLoading } = useQuery<any[]>({
    queryKey: ['enterprise', 'recruitment'],
    queryFn: () => apiFetch('/enterprise/recruitment'),
  });

  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });
  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d: any) => d.name ?? ''), [departments]);
  const designationOptions = useMemo(
    () =>
      sortByNameAsc(
        Array.from(new Set([...STAFF_DESIGNATIONS, ...(hireForm.designation ? [hireForm.designation] : [])])),
      ),
    [hireForm.designation],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
      if (!q) return true;
      return [j.jobTitle, j.department, j.description, j.status].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [jobs, search, statusFilter]);

  const kpis = useMemo(() => {
    const activeJobs = jobs.filter((j) => ['OPEN', 'INTERVIEWING'].includes(String(j.status).toUpperCase()));
    const openRoles = activeJobs.length;
    const totalOpenings = activeJobs.reduce((s, j) => s + Number(j.vacancies ?? j.openings ?? 0), 0);
    const totalApplicants = jobs.reduce((s, j) => s + (j.candidates?.length ?? j.applicants ?? 0), 0);
    const invalidDepts = jobs.filter((j) => !j.departmentValid).length;
    return { total: jobs.length, openRoles, totalOpenings, totalApplicants, invalidDepts };
  }, [jobs]);

  const saveJobMut = useMutation({
    mutationFn: async () => {
      const payload = {
        jobTitle: jobForm.jobTitle.trim(),
        department: jobForm.department.trim(),
        vacancies: Number(jobForm.openings) || 1,
        status: jobForm.status,
        applicants: editingJob ? editingJob.applicants : 0,
      };
      const saved: any = editingJob
        ? await apiFetch(`/crud/recruitments/${editingJob.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : await apiFetch('/crud/recruitments', { method: 'POST', body: JSON.stringify(payload) });
      const targetId = saved?.id ?? editingJob?.id;
      if (targetId) {
        await apiFetch(`/enterprise/recruitment/${targetId}/meta`, {
          method: 'PATCH',
          body: JSON.stringify({
            description: jobForm.description,
            salaryRange: jobForm.salaryRange,
          }),
        });
      }
      return saved;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'recruitment'] });
      setJobOpen(false);
      setEditingJob(null);
      toast.success(editingJob ? 'Requisition updated.' : 'Job requisition created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save requisition'),
  });

  const updateCandidatesMut = useMutation({
    mutationFn: ({ id, candidates }: { id: string; candidates: any[] }) =>
      apiFetch(`/enterprise/recruitment/${id}/meta`, {
        method: 'PATCH',
        body: JSON.stringify({ candidates }),
      }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'recruitment'] });
      setPipelineJob((prev: any) => (prev && prev.id === vars.id ? { ...prev, candidates: vars.candidates, applicants: vars.candidates.length } : prev));
      toast.success('Candidate pipeline updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update pipeline'),
  });

  const hireMut = useMutation({
    mutationFn: async () => {
      if (!hireTarget) return;
      await apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({
          ...hireForm,
          departmentId: hireForm.departmentId || null,
          baseSalary: Number(hireForm.baseSalary) || 0,
        }),
      });
      const updatedCandidates = (hireTarget.job.candidates ?? []).map((c: any) =>
        c.id === hireTarget.candidate.id ? { ...c, stage: 'HIRED' } : c,
      );
      await apiFetch(`/enterprise/recruitment/${hireTarget.job.id}/meta`, {
        method: 'PATCH',
        body: JSON.stringify({ candidates: updatedCandidates }),
      });
      return updatedCandidates;
    },
    onSuccess: (updatedCandidates) => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'recruitment'] });
      qc.invalidateQueries({ queryKey: ['employees'] });
      qc.invalidateQueries({ queryKey: ['employees-min'] });
      if (hireTarget && updatedCandidates) {
        setPipelineJob((prev: any) => (prev && prev.id === hireTarget.job.id ? { ...prev, candidates: updatedCandidates } : prev));
      }
      setHireTarget(null);
      toast.success('Candidate hired and employee record created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to onboard candidate'),
  });

  const openCreateJob = () => {
    setEditingJob(null);
    setJobForm({
      jobTitle: '',
      department: departments[0]?.name ?? 'Emergency Medicine',
      openings: 1,
      status: 'OPEN',
      description: '',
      salaryRange: '৳30,000 – ৳55,000 / mo',
    });
    setJobOpen(true);
  };

  const openEditJob = (j: any) => {
    setEditingJob(j);
    setJobForm({
      jobTitle: j.jobTitle,
      department: j.department,
      openings: Number(j.vacancies ?? j.openings ?? 1),
      status: j.status,
      description: j.description ?? '',
      salaryRange: j.salaryRange ?? '',
    });
    setJobOpen(true);
  };

  const openHireModal = (job: any, candidate: any) => {
    const parts = String(candidate.name ?? '').trim().split(/\s+/);
    setHireTarget({ job, candidate });
    setHireForm({
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' ') || 'Staff',
      email: candidate.email || '',
      phone: '+1-555-0199',
      gender: 'OTHER',
      designation: job.jobTitle,
      departmentId: job.departmentId ?? departments.find((d: any) => d.name.toLowerCase() === String(job.department).toLowerCase())?.id ?? '',
      baseSalary: /doctor|consultant|physician|surgeon|radiolog/i.test(job.jobTitle) ? 150000 : 38000,
      employmentType: 'FULL_TIME',
    });
  };

  const addCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pipelineJob || !newCandidate.name.trim() || !newCandidate.email.trim()) return;
    const next = [
      ...(pipelineJob.candidates ?? []),
      {
        id: `${pipelineJob.id}-${Date.now()}`,
        name: newCandidate.name.trim(),
        email: newCandidate.email.trim(),
        stage: 'APPLIED',
        interviewDate: newCandidate.interviewDate || undefined,
        notes: newCandidate.notes.trim() || undefined,
      },
    ];
    updateCandidatesMut.mutate({ id: pipelineJob.id, candidates: next });
    setNewCandidate({ name: '', email: '', interviewDate: '', notes: '' });
  };

  const updateCandidateStage = (candidateId: string, stage: Stage) => {
    if (!pipelineJob) return;
    const next = (pipelineJob.candidates ?? []).map((c: any) => (c.id === candidateId ? { ...c, stage } : c));
    updateCandidatesMut.mutate({ id: pipelineJob.id, candidates: next });
  };

  const updateCandidateDate = (candidateId: string, interviewDate: string) => {
    if (!pipelineJob) return;
    const next = (pipelineJob.candidates ?? []).map((c: any) => (c.id === candidateId ? { ...c, interviewDate } : c));
    updateCandidatesMut.mutate({ id: pipelineJob.id, candidates: next });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Recruitment &amp; ATS</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage open requisitions, candidate pipelines, interview schedules, and direct onboarding into Employees.
          </p>
        </div>
        <Button onClick={openCreateJob}>
          <Plus className="h-4 w-4" /> New Requisition
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Requisitions</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.openRoles}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Open &amp; Interviewing</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-emerald-600">Total Openings</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis.totalOpenings}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Across Open &amp; Interviewing</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-blue-600">Pipeline Candidates</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{kpis.totalApplicants}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Department Mapping</p>
          <p className={`text-2xl font-bold mt-1 ${kpis.invalidDepts > 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
            {kpis.invalidDepts > 0 ? `${kpis.invalidDepts} Unmapped` : '100% Valid'}
          </p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search role, department, description..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            {sortByNameAsc(['CLOSED', 'FILLED', 'INTERVIEWING', 'OFFER', 'OPEN'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Requisitions Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="p-6 text-sm text-slate-500">Loading requisitions...</p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No job requisitions found.</p>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-2.5 py-2">Job Title</th>
                  <th className="px-2.5 py-2">Department</th>
                  <th className="px-2.5 py-2">Salary Range</th>
                  <th className="px-2.5 py-2">Openings</th>
                  <th className="px-2.5 py-2">Candidates</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((j: any) => (
                  <tr key={j.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2 max-w-[200px]">
                      <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 leading-tight">
                        <Briefcase className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>{j.jobTitle}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{j.description}</div>
                    </td>
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-slate-700 dark:text-slate-300">{j.department}</span>
                        {!j.departmentValid && (
                          <Badge tone="orange" className="gap-1">
                            <AlertTriangle className="h-3 w-3" /> Unlinked
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 leading-tight">
                      {j.salaryRange}
                    </td>
                    <td className="px-2.5 py-2 font-medium tabular-nums">{j.vacancies ?? j.openings ?? 1}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <Badge tone="blue" className="gap-1">
                        <Users className="h-3 w-3" /> {j.candidates?.length ?? j.applicants ?? 0}
                      </Badge>
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <Badge tone={statusTone(j.status)}>{fmtEnum(j.status)}</Badge>
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => setPipelineJob(j)}>
                          <Users className="h-3 w-3" /> Pipeline
                        </Button>
                        <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => openEditJob(j)}>
                          <Pencil className="h-3 w-3" /> Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Create / Edit Requisition Modal */}
      {jobOpen && (
        <QuickModal title={editingJob ? 'Edit Job Requisition' : 'New Job Requisition'} onClose={() => setJobOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveJobMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Job Title</label>
              <Input required value={jobForm.jobTitle} onChange={(e) => setJobForm({ ...jobForm, jobTitle: e.target.value })} placeholder="e.g., ICU Staff Nurse" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department</label>
                <Select required value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })}>
                  {sortedDepartments.map((d: any) => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Openings</label>
                <Input required type="number" min={1} value={jobForm.openings} onChange={(e) => setJobForm({ ...jobForm, openings: Number(e.target.value) })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <Select value={jobForm.status} onChange={(e) => setJobForm({ ...jobForm, status: e.target.value })}>
                  {sortByNameAsc(['CLOSED', 'FILLED', 'INTERVIEWING', 'OFFER', 'OPEN'], fmtEnum).map((st) => (
                    <option key={st} value={st}>{fmtEnum(st)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Salary Range</label>
                <Input value={jobForm.salaryRange} onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })} placeholder="৳4,500 – ৳6,800 / mo" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Description</label>
              <textarea
                rows={3}
                value={jobForm.description}
                onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setJobOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveJobMut.isPending}>
                {saveJobMut.isPending ? 'Saving...' : editingJob ? 'Save Changes' : 'Create Requisition'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Candidate Pipeline Modal */}
      {pipelineJob && (
        <QuickModal
          title={`Candidate Pipeline — ${pipelineJob.jobTitle}`}
          onClose={() => setPipelineJob(null)}
        >
          <div className="space-y-4">
            <div className="text-xs text-slate-500">
              {pipelineJob.department} · {pipelineJob.salaryRange} · {pipelineJob.vacancies ?? pipelineJob.openings ?? 1} {(pipelineJob.vacancies ?? pipelineJob.openings ?? 1) === 1 ? 'opening' : 'openings'}
            </div>

            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {(pipelineJob.candidates ?? []).map((c: any) => (
                <div key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-sm text-slate-900 dark:text-slate-100">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.email}</div>
                    </div>
                    <Badge tone={stageTone(c.stage)}>{fmtEnum(c.stage)}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={c.stage}
                      onChange={(e) => updateCandidateStage(c.id, e.target.value as Stage)}
                      className="text-xs py-1 w-36"
                    >
                      {sortByNameAsc(STAGES, fmtEnum).map((st) => (
                        <option key={st} value={st}>{fmtEnum(st)}</option>
                      ))}
                    </Select>
                    <Input
                      type="date"
                      value={c.interviewDate ? String(c.interviewDate).slice(0, 10) : ''}
                      onChange={(e) => updateCandidateDate(c.id, e.target.value)}
                      className="text-xs py-1 w-36"
                      title="Interview date"
                    />
                    {c.stage !== 'HIRED' && c.stage !== 'REJECTED' && (
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 ml-auto"
                        onClick={() => openHireModal(pipelineJob, c)}
                      >
                        <UserCheck className="h-3 w-3" /> Hire → Employee
                      </Button>
                    )}
                  </div>
                  {c.interviewDate && (
                    <div className="text-[11px] text-slate-500">Interview: {fmtDateOnly(c.interviewDate)}</div>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={addCandidate} className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3 space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5" /> Add Candidate
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input required placeholder="Full name" value={newCandidate.name} onChange={(e) => setNewCandidate({ ...newCandidate, name: e.target.value })} />
                <Input required type="email" placeholder="Email address" value={newCandidate.email} onChange={(e) => setNewCandidate({ ...newCandidate, email: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input type="date" value={newCandidate.interviewDate} onChange={(e) => setNewCandidate({ ...newCandidate, interviewDate: e.target.value })} />
                <Input placeholder="Short notes (optional)" value={newCandidate.notes} onChange={(e) => setNewCandidate({ ...newCandidate, notes: e.target.value })} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" className="text-xs py-1.5" disabled={updateCandidatesMut.isPending}>
                  <Plus className="h-3.5 w-3.5" /> Add to Pipeline
                </Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}

      {/* Hire -> Create Employee Handoff Modal */}
      {hireTarget && (
        <QuickModal title={`Onboard Candidate — ${hireTarget.candidate.name}`} onClose={() => setHireTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); hireMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">First Name</label>
                <Input required value={hireForm.firstName} onChange={(e) => setHireForm({ ...hireForm, firstName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Last Name</label>
                <Input required value={hireForm.lastName} onChange={(e) => setHireForm({ ...hireForm, lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <Input required type="email" value={hireForm.email} onChange={(e) => setHireForm({ ...hireForm, email: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                <Input required value={hireForm.phone} onChange={(e) => setHireForm({ ...hireForm, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Designation</label>
                <Select required value={hireForm.designation} onChange={(e) => setHireForm({ ...hireForm, designation: e.target.value })}>
                  <option value="">Select designation...</option>
                  {designationOptions.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                <Select value={hireForm.departmentId} onChange={(e) => setHireForm({ ...hireForm, departmentId: e.target.value })}>
                  <option value="">Select department...</option>
                  {sortedDepartments.map((d: any) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Gender</label>
                <Select value={hireForm.gender} onChange={(e) => setHireForm({ ...hireForm, gender: e.target.value })}>
                  {sortByNameAsc(['FEMALE', 'MALE', 'OTHER'], fmtEnum).map((g) => (
                    <option key={g} value={g}>{fmtEnum(g)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Employment</label>
                <Select value={hireForm.employmentType} onChange={(e) => setHireForm({ ...hireForm, employmentType: e.target.value })}>
                  {sortByNameAsc(['CONTRACT', 'FULL_TIME', 'PART_TIME'], fmtEnum).map((et) => (
                    <option key={et} value={et}>{fmtEnum(et)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Base Salary (৳)</label>
                <Input required type="number" min={0} value={hireForm.baseSalary} onChange={(e) => setHireForm({ ...hireForm, baseSalary: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setHireTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={hireMut.isPending}>
                {hireMut.isPending ? 'Creating...' : 'Create Employee & Mark Hired'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
