import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Download,
  Package,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtCurrency, fmtDateOnly, fmtNumber, sortByNameAsc } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

const BOOKING_TONE: Record<string, 'emerald' | 'amber' | 'blue' | 'neutral'> = {
  Open: 'emerald',
  'Limited Slots': 'amber',
  Waitlist: 'blue',
  Paused: 'neutral',
};

const ENROLL_TONE: Record<string, 'blue' | 'amber' | 'emerald' | 'neutral'> = {
  Confirmed: 'blue',
  'Checked In': 'amber',
  Completed: 'emerald',
  Cancelled: 'neutral',
};

const DEPT_TONE: Record<string, 'indigo' | 'blue' | 'rose' | 'teal'> = {
  Lab: 'indigo',
  Radiology: 'blue',
  Cardiology: 'rose',
  Consult: 'teal',
};

export function HealthPackagesPage() {
  const { t, tn } = useLanguage();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'catalog' | 'enrollments'>('catalog');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);
  const [enrollTarget, setEnrollTarget] = useState<any | null>(null);
  const [enrollForm, setEnrollForm] = useState({ patientId: '', scheduledDate: '2026-12-26' });

  const [form, setForm] = useState({
    name: '',
    category: 'Executive Health',
    price: '175',
    description: 'CBC, Lipid Profile, HbA1c, Chest X-Ray, Physician Consult',
    validityLabel: 'Valid 90 days',
    bookingStatus: 'Open',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'health-packages'],
    queryFn: () => apiFetch('/enterprise/health-packages'),
  });

  const packages: any[] = data?.packages ?? [];
  const enrollments: any[] = data?.enrollments ?? [];
  const patients: any[] = useMemo(() => sortByNameAsc(data?.patients ?? [], (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()), [data?.patients]);
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'health-packages'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/health-packages', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        price: Number(form.price || 150),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({ name: '', category: 'Executive Health', price: '175', description: 'CBC, Lipid Profile, HbA1c, Chest X-Ray, Physician Consult', validityLabel: 'Valid 90 days', bookingStatus: 'Open' });
      toast.success('Health package added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to create package'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, bookingStatus }: { id: string; bookingStatus: string }) =>
      apiFetch(`/enterprise/health-packages/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ bookingStatus }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Booking status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update package'),
  });

  const enrollMut = useMutation({
    mutationFn: () => apiFetch(`/enterprise/health-packages/${encodeURIComponent(enrollTarget.id)}/enroll`, {
      method: 'POST',
      body: JSON.stringify(enrollForm),
    }),
    onSuccess: () => {
      invalidate();
      setEnrollTarget(null);
      toast.success('Patient enrolled in screening bundle.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to enroll patient'),
  });

  const categories = useMemo(() => sortByNameAsc(Array.from(new Set(packages.map((p) => p.category)))), [packages]);

  const filteredPackages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packages.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && p.bookingStatus !== statusFilter) return false;
      if (!q) return true;
      const testNames = (p.includedTests ?? []).map((t: any) => t.name).join(' ');
      return [p.pkgCode, p.name, p.category, p.description, testNames]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [packages, search, catFilter, statusFilter]);

  const filteredEnrollments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrollments.filter((e) => {
      if (!q) return true;
      return [e.packageName, e.patientName, e.patientCode, e.status]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [enrollments, search]);

  const handleExport = () => {
    downloadCsvFile(
      'health-packages.csv',
      ['Code', 'Package', 'Category', 'Price', 'Original Price', 'Included Tests', 'Active Enrollments', 'Validity', 'Booking Status'],
      filteredPackages.map((p) => [
        p.pkgCode,
        p.name,
        p.category,
        p.price,
        p.originalPrice,
        (p.includedTests ?? []).map((t: any) => t.name).join('; '),
        p.activeEnrollments,
        p.validityLabel,
        p.bookingStatus,
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Health &amp; Wellness Packages</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Preventive screening bundles with included lab &amp; radiology tests, transparent pricing, active enrollments, and booking availability.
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
            <Plus className="h-4 w-4" /> New Package
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Bundles</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.totalPackages ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.openForBooking ?? 0} open for booking</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Enrollments</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.activeEnrollments ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Scheduled screenings</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Completed YTD</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{fmtNumber(summary.completedScreenings ?? 0)}</p>
          <p className="text-xs text-slate-500 mt-0.5">Finished packages</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Projected Revenue</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {fmtCurrency(summary.projectedRevenue ?? 0, 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">From active bookings</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Recent Bookings</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{enrollments.length}</p>
          <p className="text-xs text-slate-500 mt-0.5">Latest queue</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'catalog' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Packages Catalog ({packages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('enrollments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'enrollments' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Recent Enrollments ({enrollments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'catalog' ? 'Search bundle, test...' : 'Search patient, bundle...'}
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          {tab === 'catalog' && (
            <>
              <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-40 py-1.5 text-xs">
                <option value="ALL">All Categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
                <option value="ALL">All Availability</option>
                <option value="Limited Slots">Limited Slots</option>
                <option value="Open">Open</option>
                <option value="Paused">Paused</option>
                <option value="Waitlist">Waitlist</option>
              </Select>
            </>
          )}
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load health packages.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading screening bundles...</Card>
      ) : tab === 'catalog' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPackages.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500 col-span-full">No packages match your filters.</Card>
          ) : filteredPackages.map((p) => (
            <Card key={p.id} className="p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Package className="h-4 w-4 text-indigo-600 shrink-0" />
                    <span className="text-[11px] text-slate-500">{p.category}</span>
                  </div>
                  <h3 className="font-semibold text-base text-slate-900 dark:text-slate-100 mt-0.5">{p.name}</h3>
                </div>
                <Badge tone={BOOKING_TONE[p.bookingStatus] ?? 'neutral'}>{p.bookingStatus}</Badge>
              </div>

              {/* Price & Savings */}
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{fmtCurrency(Number(p.price), 0)}</span>
                {p.originalPrice > p.price && (
                  <>
                    <span className="text-xs line-through tabular-nums text-slate-400">{fmtCurrency(Number(p.originalPrice), 0)}</span>
                    <Badge tone="emerald">Save {tn(p.savingsPct)}%</Badge>
                  </>
                )}
              </div>

              {/* Included Tests */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Included Tests ({(p.includedTests ?? []).length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {(p.includedTests ?? []).map((t: any) => (
                    <Badge key={t.name} tone={DEPT_TONE[t.dept] ?? 'blue'}>{t.name}</Badge>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">{p.prepNote}</p>

              {/* Validity & Enrollments */}
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs mt-auto">
                <div>
                  <p className="text-slate-500 inline-flex items-center gap-1"><Calendar className="h-3 w-3" /> Validity</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{p.validityLabel}</p>
                  <p className="text-[11px] text-slate-400 tabular-nums">Thru {fmtDateOnly(p.validUntil)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Enrollments</p>
                  <p className="font-bold tabular-nums text-indigo-600 mt-0.5">{p.activeEnrollments} active</p>
                  <p className="text-[11px] text-slate-400 tabular-nums">{p.completedCount} completed</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Select
                  value={p.bookingStatus}
                  disabled={patchMut.isPending}
                  onChange={(e) => patchMut.mutate({ id: p.id, bookingStatus: e.target.value })}
                  className="py-1 text-xs flex-1"
                >
                  <option value="Limited Slots">Limited Slots</option>
                  <option value="Open">Open</option>
                  <option value="Paused">Paused</option>
                  <option value="Waitlist">Waitlist</option>
                </Select>
                <Button
                  disabled={p.bookingStatus === 'Paused'}
                  onClick={() => {
                    setEnrollTarget(p);
                    setEnrollForm({ patientId: patients[0]?.id ?? '', scheduledDate: '2026-12-26' });
                  }}
                  className="text-xs px-3 py-1.5 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Enroll
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Patient</th>
                  <th className="px-3 py-2.5 text-left font-medium">Package Bundle</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-2.5 text-left font-medium">Scheduled Date</th>
                  <th className="px-3 py-2.5 text-left font-medium">Booking Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEnrollments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No enrollments found.</td>
                  </tr>
                ) : filteredEnrollments.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{e.patientName}</p>
                    </td>
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">{e.packageName}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums font-semibold">{fmtCurrency(Number(e.pricePaid), 0)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">{fmtDateOnly(e.scheduledDate)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone={ENROLL_TONE[e.status] ?? 'blue'}>{e.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Enroll Patient Modal */}
      {enrollTarget && (
        <QuickModal title={`Enroll Patient — ${enrollTarget.name}`} onClose={() => setEnrollTarget(null)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); enrollMut.mutate(); }}>
            <p className="text-xs text-slate-500">{t('Bundle price')}: <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{fmtCurrency(Number(enrollTarget.price), 0)}</span> · {enrollTarget.validityLabel}</p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Select Patient</label>
              <SearchableSelect
                required
                value={enrollForm.patientId}
                onChange={(val) => setEnrollForm((f) => ({ ...f, patientId: val }))}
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
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Preferred Screening Date</label>
              <Input type="date" required value={enrollForm.scheduledDate} onChange={(e) => setEnrollForm((f) => ({ ...f, scheduledDate: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEnrollTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={enrollMut.isPending}>{enrollMut.isPending ? 'Booking...' : 'Confirm Enrollment'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* New Package Modal */}
      {newOpen && (
        <QuickModal title="Create Health Package" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Package Name</label>
              <Input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g., Thyroid & Hormone Check" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  <option value="Cardiac Check">Cardiac Check</option>
                  <option value="Diabetes Screening">Diabetes Screening</option>
                  <option value="Executive Health">Executive Health</option>
                  <option value="Senior Care">Senior Care</option>
                  <option value="Women's Wellness">Women&apos;s Wellness</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Price (৳)</label>
                <Input type="number" min="1" required value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Included Tests (comma-separated)</label>
              <Input required value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Validity Period</label>
                <Select value={form.validityLabel} onChange={(e) => setForm((f) => ({ ...f, validityLabel: e.target.value }))}>
                  <option value="Valid 30 days">Valid 30 days</option>
                  <option value="Valid 60 days">Valid 60 days</option>
                  <option value="Valid 90 days">Valid 90 days</option>
                  <option value="Valid 180 days">Valid 180 days</option>
                  <option value="Valid 365 days">Valid 365 days</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Booking Status</label>
                <Select value={form.bookingStatus} onChange={(e) => setForm((f) => ({ ...f, bookingStatus: e.target.value }))}>
                  <option value="Limited Slots">Limited Slots</option>
                  <option value="Open">Open</option>
                  <option value="Paused">Paused</option>
                  <option value="Waitlist">Waitlist</option>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Create Package'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
