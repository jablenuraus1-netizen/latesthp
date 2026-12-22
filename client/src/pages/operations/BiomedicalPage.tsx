import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'neutral'> = {
  OPERATIONAL: 'emerald',
  MAINTENANCE: 'amber',
  DOWN: 'rose',
  RETIRED: 'neutral',
};

const RISK_TONE: Record<string, 'rose' | 'amber' | 'blue'> = {
  HIGH: 'rose',
  MEDIUM: 'amber',
  LOW: 'blue',
};

const DUE_TONE: Record<string, 'rose' | 'amber' | 'emerald' | 'neutral'> = {
  OVERDUE: 'rose',
  DUE_SOON: 'amber',
  COMPLIANT: 'emerald',
  UNSCHEDULED: 'neutral',
};

const WARRANTY_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'neutral'> = {
  ACTIVE: 'emerald',
  EXPIRING_SOON: 'amber',
  EXPIRED: 'rose',
  NONE: 'neutral',
};

const WO_TONE: Record<string, 'rose' | 'amber' | 'emerald'> = {
  OPEN: 'rose',
  IN_PROGRESS: 'amber',
  COMPLETED: 'emerald',
};

const PAGE_SIZE = 8;

function DeterministicQrSvg({ seed, size = 132 }: { seed: string; size?: number }) {
  const cells = 21;
  const matrix = useMemo(() => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const grid: boolean[][] = Array.from({ length: cells }, () => Array(cells).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, cells - 7);
    drawFinder(cells - 7, 0);
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= cells - 8) || (r >= cells - 8 && c < 8);
        if (inFinder) continue;
        h ^= (r * 31 + c * 17 + 7);
        h = Math.imul(h, 16777619);
        grid[r][c] = (h >>> 0) % 2 === 0;
      }
    }
    return grid;
  }, [seed]);

  const cellSize = size / cells;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="bg-white p-1.5 rounded border border-slate-300">
      <rect x={0} y={0} width={size} height={size} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={c * cellSize}
              y={r * cellSize}
              width={cellSize + 0.2}
              height={cellSize + 0.2}
              fill="#0f172a"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

const DEFAULT_DEPARTMENTS = [
  'Critical Care',
  'Emergency Medicine',
  'Radiology',
  'Cardiology',
  'General Surgery',
  'Internal Medicine',
  'Orthopedics',
  'Pediatrics',
  'Neurology',
  'Obstetrics & Gynecology',
  'Renal Dialysis',
  'Endoscopy Suite',
];

export function BiomedicalPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [dueFilter, setDueFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'assetCode' | 'name' | 'nextCalibration' | 'downtimeHours' | 'riskClass'>('assetCode');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<any | null>(null);
  const [qrAsset, setQrAsset] = useState<any | null>(null);
  const [woAsset, setWoAsset] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({
    assetCode: '',
    name: '',
    manufacturer: '',
    model: '',
    serialNumber: '',
    department: 'Critical Care',
    location: '',
    riskClass: 'HIGH',
    status: 'OPERATIONAL',
    nextCalibration: '',
    pmDueDate: '',
    warrantyUntil: '',
    warrantyProvider: '',
    photoUrl: '',
  });

  const [woForm, setWoForm] = useState({
    type: 'REPAIR',
    priority: 'HIGH',
    issue: '',
    technicianId: '',
    downtimeHours: '2',
    cost: '250',
    status: 'OPEN',
  });

  const { data: assets = [], isLoading } = useQuery<any[]>({
    queryKey: ['ops', 'biomedical'],
    queryFn: () => apiFetch('/ops/biomedical'),
  });

  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/departments');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const deptOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; sublabel?: string }>();
    for (const d of departments) {
      map.set(d.name, { value: d.name, label: d.name, sublabel: d.location || 'Main Campus' });
    }
    for (const name of DEFAULT_DEPARTMENTS) {
      if (!map.has(name)) map.set(name, { value: name, label: name, sublabel: 'Clinical Unit' });
    }
    return sortByNameAsc(Array.from(map.values()), (a) => a.label);
  }, [departments]);

  const techOptions = useMemo(
    () =>
      sortByNameAsc(
        employees.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || 'Biomedical / Clinical Staff',
        })),
        (x) => x.label,
      ),
    [employees],
  );

  const activeDepts = useMemo(
    () => sortByNameAsc(Array.from(new Set(assets.map((a) => a.department).filter(Boolean))) as string[]),
    [assets],
  );

  const toggleSort = (key: typeof sortBy) => {
    if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const riskRank: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    const list = assets.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (riskFilter !== 'ALL' && a.riskClass !== riskFilter) return false;
      if (deptFilter !== 'ALL' && a.department !== deptFilter) return false;
      if (dueFilter !== 'ALL' && a.calibrationStatus !== dueFilter && a.pmStatus !== dueFilter) return false;
      if (!q) return true;
      return [a.assetCode, a.name, a.manufacturer, a.model, a.serialNumber, a.department, a.location, a.warrantyProvider]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'nextCalibration') {
        cmp = new Date(a.nextCalibration || '2099-01-01').getTime() - new Date(b.nextCalibration || '2099-01-01').getTime();
      } else if (sortBy === 'downtimeHours') {
        cmp = Number(a.downtimeHours || 0) - Number(b.downtimeHours || 0);
      } else if (sortBy === 'riskClass') {
        cmp = (riskRank[a.riskClass] ?? 9) - (riskRank[b.riskClass] ?? 9);
      } else {
        cmp = String(a[sortBy] || '').localeCompare(String(b[sortBy] || ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [assets, search, statusFilter, riskFilter, dueFilter, deptFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openCreate = () => {
    setEditingAsset(null);
    const nextNum = String(assets.length + 1).padStart(3, '0');
    setForm({
      assetCode: `BIO-${nextNum}`,
      name: '',
      manufacturer: '',
      model: '',
      serialNumber: '',
      department: deptOptions[0]?.value ?? 'Critical Care',
      location: '',
      riskClass: 'HIGH',
      status: 'OPERATIONAL',
      nextCalibration: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
      pmDueDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
      warrantyUntil: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      warrantyProvider: 'OEM Service Agreement',
      photoUrl: '',
    });
    setAssetModalOpen(true);
  };

  const openEdit = (a: any) => {
    setEditingAsset(a);
    setForm({
      assetCode: a.assetCode || '',
      name: a.name || '',
      manufacturer: a.manufacturer || '',
      model: a.model || '',
      serialNumber: a.serialNumber || '',
      department: a.department || 'Critical Care',
      location: a.location || '',
      riskClass: a.riskClass || 'HIGH',
      status: a.status || 'OPERATIONAL',
      nextCalibration: a.nextCalibration ? String(a.nextCalibration).slice(0, 10) : '',
      pmDueDate: a.pmDueDate ? String(a.pmDueDate).slice(0, 10) : '',
      warrantyUntil: a.warrantyUntil ? String(a.warrantyUntil).slice(0, 10) : '',
      warrantyProvider: a.warrantyProvider || '',
      photoUrl: a.photoUrl || '',
    });
    setAssetModalOpen(true);
  };

  const saveAssetMut = useMutation({
    mutationFn: () => {
      const payload = { ...form, photoUrl: form.photoUrl.trim() || null };
      return editingAsset
        ? apiFetch(`/ops/biomedical/${editingAsset.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/ops/biomedical', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'biomedical'] });
      setAssetModalOpen(false);
      toast.success(editingAsset ? 'Biomedical asset updated.' : 'Biomedical asset registered.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save biomedical asset'),
  });

  const createWoMut = useMutation({
    mutationFn: () =>
      apiFetch(`/ops/biomedical/${woAsset.id}/work-orders`, {
        method: 'POST',
        body: JSON.stringify(woForm),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['ops', 'biomedical'] });
      setWoForm({ ...woForm, issue: '' });
      toast.success('Work order logged.');
      setWoAsset(null);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to log work order'),
  });

  const resolveWoMut = useMutation({
    mutationFn: ({ assetId, woId }: { assetId: string; woId: string }) =>
      apiFetch(`/ops/biomedical/${assetId}/work-orders/${woId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED', resolutionNote: 'Verified operational by biomedical engineering.' }),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['ops', 'biomedical'] });
      toast.success('Work order completed & asset restored to Operational.');
      setWoAsset(null);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to complete work order'),
  });

  const downloadQrLabelSvg = (asset: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="200" viewBox="0 0 420 200">
      <rect width="420" height="200" rx="12" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
      <rect x="16" y="16" width="110" height="110" fill="#f8fafc" stroke="#cbd5e1"/>
      <text x="71" y="75" font-family="monospace" font-size="14" font-weight="bold" text-anchor="middle" fill="#0f172a">${asset.assetCode}</text>
      <text x="142" y="34" font-family="sans-serif" font-size="11" font-weight="bold" fill="#059669">EVERCARE HMS · BIOMEDICAL ASSET TAG</text>
      <text x="142" y="58" font-family="sans-serif" font-size="15" font-weight="bold" fill="#0f172a">${asset.name.slice(0, 32)}</text>
      <text x="142" y="80" font-family="monospace" font-size="12" fill="#475569">SN: ${asset.serialNumber}</text>
      <text x="142" y="100" font-family="sans-serif" font-size="12" fill="#475569">Dept: ${asset.department} · Risk: ${asset.riskClass}</text>
      <text x="142" y="120" font-family="sans-serif" font-size="12" fill="#475569">Cal Due: ${fmtDateOnly(asset.nextCalibration)} | PM Due: ${fmtDateOnly(asset.pmDueDate)}</text>
      <text x="16" y="158" font-family="sans-serif" font-size="11" fill="#64748b">Loc: ${asset.location}</text>
      <text x="16" y="178" font-family="sans-serif" font-size="11" fill="#64748b">OEM: ${asset.manufacturer} (${asset.model})</text>
    </svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `asset-label-${asset.assetCode}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded QR label for ${asset.assetCode}`);
  };

  const operationalCount = assets.filter((a) => a.status === 'OPERATIONAL').length;
  const dueAlertsCount = assets.filter(
    (a) => ['OVERDUE', 'DUE_SOON'].includes(a.calibrationStatus) || ['OVERDUE', 'DUE_SOON'].includes(a.pmStatus),
  ).length;
  const overdueCount = assets.filter((a) => a.calibrationStatus === 'OVERDUE' || a.pmStatus === 'OVERDUE').length;
  const totalDowntime = Math.round(assets.reduce((s, a) => s + Number(a.downtimeHours || 0), 0) * 10) / 10;
  const openWoCount = assets.reduce((s, a) => s + Number(a.openWorkOrders || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Biomedical Assets</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Clinical equipment inventory, calibration &amp; PM compliance schedules, warranty tracking, repair work orders, downtime KPIs, and QR asset labels.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> New Biomedical Asset
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Clinical Fleet</p>
            <Activity className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold mt-1">{assets.length}</p>
          <p className="text-[11px] text-slate-500">{assets.filter((a) => a.riskClass === 'HIGH').length} High-Risk life support</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-emerald-600">Operational Readiness</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {assets.length ? Math.round((operationalCount / assets.length) * 100) : 0}%
          </p>
          <p className="text-[11px] text-slate-500">{operationalCount} of {assets.length} operational</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-amber-600">Calibration &amp; PM Alerts</p>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-1">{dueAlertsCount}</p>
          <p className="text-[11px] text-rose-600 font-medium">{overdueCount} overdue now</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-rose-600">Cumulative Downtime</p>
            <Clock className="h-4 w-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-600 mt-1">{totalDowntime}h</p>
          <p className="text-[11px] text-slate-500">{openWoCount} open repair work order{openWoCount === 1 ? '' : 's'}</p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-3 flex flex-wrap gap-2.5 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search tag, equipment, OEM, serial #..."
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-40">
          <option value="ALL">All Statuses</option>
          <option value="DOWN">Down / Out of Service</option>
          <option value="MAINTENANCE">Maintenance</option>
          <option value="OPERATIONAL">Operational</option>
          <option value="RETIRED">Retired</option>
        </Select>
        <Select value={riskFilter} onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }} className="w-36">
          <option value="ALL">All Risk</option>
          <option value="HIGH">High Risk</option>
          <option value="LOW">Low Risk</option>
          <option value="MEDIUM">Medium Risk</option>
        </Select>
        <Select value={dueFilter} onChange={(e) => { setDueFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="ALL">All Cal/PM States</option>
          <option value="COMPLIANT">Compliant</option>
          <option value="DUE_SOON">Due Soon (&le;30d)</option>
          <option value="OVERDUE">Overdue</option>
        </Select>
        <Select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="ALL">All Departments</option>
          {activeDepts.map((d) => <option key={d} value={d}>{d}</option>)}
        </Select>
      </Card>

      {/* Asset Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading biomedical asset register...</p>
        ) : (
          <>
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('name')}>
                    <span className="inline-flex items-center gap-1">Equipment <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-2 py-2">Dept / Loc</th>
                  <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('riskClass')}>
                    <span className="inline-flex items-center gap-1">Status <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('nextCalibration')}>
                    <span className="inline-flex items-center gap-1">Cal / PM <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-2 py-2">Warranty</th>
                  <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('downtimeHours')}>
                    <span className="inline-flex items-center gap-1">Downtime <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((a) => {
                  const woCount = (a.workOrders ?? []).length;
                  return (
                  <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2 py-2 max-w-[175px]">
                      <div className="flex items-start gap-2">
                        {a.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview({ title: a.name, url: a.photoUrl })}
                            className="shrink-0 rounded-lg overflow-hidden hover:ring-2 hover:ring-teal-500 transition"
                            title="Preview equipment photo"
                          >
                            <Avatar src={a.photoUrl} name={a.name} size="sm" shape="rounded" />
                          </button>
                        ) : (
                          <Avatar src={null} name={a.name} size="sm" shape="rounded" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">{a.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">{a.manufacturer} · {a.model}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2 max-w-[110px]">
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{a.department}</div>
                      <div className="text-[11px] text-slate-500 truncate">{a.location}</div>
                    </td>
                    <td className="px-2 py-2 space-y-1">
                      <div><Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{fmtEnum(a.status)}</Badge></div>
                      <div><Badge tone={RISK_TONE[a.riskClass] ?? 'blue'}>{fmtEnum(a.riskClass)}</Badge></div>
                    </td>
                    <td className="px-2 py-2 space-y-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-slate-500">Cal:</span>
                        <span className="font-medium tabular-nums">{fmtDateOnly(a.nextCalibration)}</span>
                        <Badge tone={DUE_TONE[a.calibrationStatus] ?? 'neutral'}>{fmtEnum(a.calibrationStatus)}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-slate-500">PM:</span>
                        <span className="font-medium tabular-nums">{fmtDateOnly(a.pmDueDate)}</span>
                        <Badge tone={DUE_TONE[a.pmStatus] ?? 'neutral'}>{fmtEnum(a.pmStatus)}</Badge>
                      </div>
                    </td>
                    <td className="px-2 py-2 space-y-1">
                      <Badge tone={WARRANTY_TONE[a.warrantyStatus] ?? 'neutral'}>{fmtEnum(a.warrantyStatus)}</Badge>
                      <div className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">{a.warrantyUntil ? fmtDateOnly(a.warrantyUntil) : 'None'}</div>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <div className={`font-semibold tabular-nums ${a.downtimeHours > 8 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                        {a.downtimeHours}h
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {woCount} {woCount === 1 ? 'WO' : 'WOs'} · {a.openWorkOrders} open
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1">
                        <Button variant="secondary" className="px-1.5 py-1 text-[11px] whitespace-nowrap shrink-0" title="Repair / PM Work Orders" onClick={() => { setWoAsset(a); setWoForm({ ...woForm, technicianId: techOptions[0]?.value ?? '' }); }}>
                          <Wrench className="h-3 w-3" /> {woCount === 1 ? 'WO' : 'WOs'}
                        </Button>
                        <Button variant="secondary" className="px-1.5 py-1 text-[11px] whitespace-nowrap shrink-0" title="Print QR / Asset Label" onClick={() => setQrAsset(a)}>
                          <QrCode className="h-3 w-3" /> QR
                        </Button>
                        <Button variant="secondary" className="px-1.5 py-1 text-[11px] whitespace-nowrap shrink-0" title="Edit Asset" onClick={() => openEdit(a)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {paged.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      No biomedical assets match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <span>
                Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} assets
              </span>
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <span className="px-2 font-medium">Page {page} of {totalPages}</span>
                <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Create / Edit Asset Modal (Singular Title + Searchable Dept Picker) */}
      {assetModalOpen && (
        <QuickModal
          title={editingAsset ? 'Edit Biomedical Asset' : 'New Biomedical Asset'}
          onClose={() => setAssetModalOpen(false)}
          size="lg"
        >
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveAssetMut.mutate(); }}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Asset Tag *</label>
                <Input required value={form.assetCode} onChange={(e) => setForm({ ...form, assetCode: e.target.value })} placeholder="BIO-009" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Equipment Name *</label>
                <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="GE Logiq E10 Ultrasound System" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Manufacturer</label>
                <Input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} placeholder="GE HealthCare" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Model</label>
                <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Logiq E10s" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Serial #</label>
                <Input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} placeholder="SN-GE-88210" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department *</label>
                <SearchableSelect
                  required
                  value={form.department}
                  onChange={(val) => setForm({ ...form, department: val })}
                  options={deptOptions}
                  placeholder="Select clinical department..."
                  searchPlaceholder="Search department or code..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Room / Bay Location</label>
                <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="ICU Wing · Bay 3" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Risk Class</label>
                <Select value={form.riskClass} onChange={(e) => setForm({ ...form, riskClass: e.target.value })}>
                  <option value="HIGH">High Risk</option>
                  <option value="LOW">Low Risk</option>
                  <option value="MEDIUM">Medium Risk</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="DOWN">Down</option>
                  <option value="MAINTENANCE">Maintenance</option>
                  <option value="OPERATIONAL">Operational</option>
                  <option value="RETIRED">Retired</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Calibration Due</label>
                <Input type="date" value={form.nextCalibration} onChange={(e) => setForm({ ...form, nextCalibration: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">PM Due Date</label>
                <Input type="date" value={form.pmDueDate} onChange={(e) => setForm({ ...form, pmDueDate: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Warranty Valid Until</label>
                <Input type="date" value={form.warrantyUntil} onChange={(e) => setForm({ ...form, warrantyUntil: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Warranty / Service Vendor</label>
                <Input value={form.warrantyProvider} onChange={(e) => setForm({ ...form, warrantyProvider: e.target.value })} placeholder="OEM Gold Service Agreement" />
              </div>
            </div>

            <PhotoUploader
              category="assets"
              label="Equipment Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.photoUrl}
              onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="secondary" onClick={() => setAssetModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveAssetMut.isPending}>
                {saveAssetMut.isPending ? 'Saving...' : editingAsset ? 'Save Asset Changes' : 'Create Biomedical Asset'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Repair & PM Work Orders Modal */}
      {woAsset && (
        <QuickModal
          title={`Repair & PM Work Order History · ${woAsset.assetCode}`}
          onClose={() => setWoAsset(null)}
          size="lg"
        >
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{woAsset.name}</div>
                <div className="text-slate-500">{woAsset.department} · {woAsset.location} · SN: {woAsset.serialNumber}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={STATUS_TONE[woAsset.status] ?? 'neutral'}>{fmtEnum(woAsset.status)}</Badge>
                <Badge tone="rose">{woAsset.downtimeHours}h Total Downtime</Badge>
              </div>
            </div>

            {/* Existing Work Orders */}
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(woAsset.workOrders ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">No repair or PM work orders logged yet for this asset.</p>
              ) : (
                (woAsset.workOrders ?? []).map((w: any) => (
                  <div key={w.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{w.woNumber}</span>
                        <Badge tone="blue">{fmtEnum(w.type)}</Badge>
                        <Badge tone={WO_TONE[w.status] ?? 'amber'}>{fmtEnum(w.status)}</Badge>
                        <span className="text-slate-500">{fmtDateOnly(w.openedAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-600 dark:text-slate-300">{w.downtimeHours}h · {fmtCurrency(w.cost || 0)}</span>
                        {w.status !== 'COMPLETED' && (
                          <Button
                            className="px-2 py-0.5 text-[11px]"
                            disabled={resolveWoMut.isPending}
                            onClick={() => resolveWoMut.mutate({ assetId: woAsset.id, woId: w.id })}
                          >
                            Mark Completed
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 font-medium">{w.issue}</div>
                    <div className="text-slate-500">
                      Technician: {w.technicianName}
                      {w.resolutionNote ? ` · Resolution: ${w.resolutionNote}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Log New Work Order */}
            <form
              className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5"
              onSubmit={(e) => { e.preventDefault(); createWoMut.mutate(); }}
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Log New Work Order</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Select value={woForm.type} onChange={(e) => setWoForm({ ...woForm, type: e.target.value })}>
                  <option value="CALIBRATION">Calibration</option>
                  <option value="PM">Preventive Maintenance (PM)</option>
                  <option value="REPAIR">Repair</option>
                </Select>
                <Select value={woForm.priority} onChange={(e) => setWoForm({ ...woForm, priority: e.target.value })}>
                  <option value="CRITICAL">Critical Priority</option>
                  <option value="HIGH">High Priority</option>
                  <option value="NORMAL">Normal Priority</option>
                </Select>
                <Select value={woForm.status} onChange={(e) => setWoForm({ ...woForm, status: e.target.value })}>
                  <option value="COMPLETED">Completed</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="OPEN">Open (Downtime Active)</option>
                </Select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <SearchableSelect
                    value={woForm.technicianId}
                    onChange={(val) => setWoForm({ ...woForm, technicianId: val })}
                    options={techOptions}
                    placeholder="Assign biomedical technician..."
                    searchPlaceholder="Search technician name..."
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Input type="number" step="0.5" min="0" value={woForm.downtimeHours} onChange={(e) => setWoForm({ ...woForm, downtimeHours: e.target.value })} placeholder="Hrs" title="Downtime Hours" />
                  <Input type="number" step="1" min="0" value={woForm.cost} onChange={(e) => setWoForm({ ...woForm, cost: e.target.value })} placeholder="Cost ৳" title="Service Cost (৳)" />
                </div>
              </div>
              <Input
                required
                value={woForm.issue}
                onChange={(e) => setWoForm({ ...woForm, issue: e.target.value })}
                placeholder="Describe fault symptom, PM checklist, or calibration action..."
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setWoAsset(null)}>Close</Button>
                <Button type="submit" disabled={createWoMut.isPending}>Submit Work Order</Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}

      {/* Print QR / Asset Label Modal */}
      {qrAsset && (
        <QuickModal title={`Print Asset QR Label · ${qrAsset.assetCode}`} onClose={() => setQrAsset(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-slate-800 dark:border-slate-300 bg-white text-slate-900 p-4 flex gap-4 items-center shadow-inner">
              <div className="shrink-0 flex flex-col items-center">
                <DeterministicQrSvg seed={`${qrAsset.assetCode}|${qrAsset.serialNumber}`} size={120} />
                <span className="mt-1 font-mono text-xs font-bold tracking-wider">{qrAsset.assetCode}</span>
              </div>
              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Evercare HMS · Biomedical Asset Tag
                </div>
                <div className="text-base font-bold leading-snug">{qrAsset.name}</div>
                <div className="font-mono text-slate-600">
                  OEM: {qrAsset.manufacturer} · {qrAsset.model}
                </div>
                <div className="font-mono text-slate-600">Serial #: {qrAsset.serialNumber}</div>
                <div className="text-slate-700">
                  <strong>Location:</strong> {qrAsset.department} · {qrAsset.location}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Badge tone={RISK_TONE[qrAsset.riskClass] ?? 'blue'}>{fmtEnum(qrAsset.riskClass)} Risk</Badge>
                  <Badge tone={DUE_TONE[qrAsset.calibrationStatus] ?? 'neutral'}>Cal: {fmtDateOnly(qrAsset.nextCalibration)}</Badge>
                  <Badge tone={DUE_TONE[qrAsset.pmStatus] ?? 'neutral'}>PM: {fmtDateOnly(qrAsset.pmDueDate)}</Badge>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setQrAsset(null)}>Close</Button>
              <Button variant="secondary" onClick={() => downloadQrLabelSvg(qrAsset)}>
                <Download className="h-4 w-4" /> Download SVG Label
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print Label
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {photoPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white truncate">{photoPreview.title}</h3>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img src={photoPreview.url} alt={photoPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
