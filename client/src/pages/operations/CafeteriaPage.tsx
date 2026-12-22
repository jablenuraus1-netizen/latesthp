import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  Thermometer,
  Utensils,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtCurrency, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const DIET_TYPES = ['Diabetic', 'Low-Sodium', 'Regular', 'Soft'] as const;
const MEAL_SLOTS = ['All Day', 'Breakfast', 'Dinner', 'Lunch'] as const;
const TEMP_ZONES = ['Blast Chiller', 'Cold Storage', 'Hot Holding', 'Serving Line'] as const;
const BATCH_STATUSES = ['COOKING', 'DISPATCHED', 'QUALITY_CHECK', 'QUEUED'] as const;
const MENU_CATEGORIES = ['Beverage', 'Patient Meal', 'Snack', 'Staff Entree'] as const;

const DIET_TONE: Record<string, 'neutral' | 'indigo' | 'blue' | 'teal'> = {
  Regular: 'neutral',
  Diabetic: 'indigo',
  'Low-Sodium': 'blue',
  Soft: 'teal',
};

const BATCH_TONE: Record<string, 'neutral' | 'amber' | 'blue' | 'emerald'> = {
  QUEUED: 'neutral',
  COOKING: 'amber',
  QUALITY_CHECK: 'blue',
  DISPATCHED: 'emerald',
};

export function CafeteriaPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'menu' | 'batches' | 'temps' | 'npo'>('menu');
  const [search, setSearch] = useState('');
  const [dietFilter, setDietFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);
  const [tempOpen, setTempOpen] = useState(false);

  const [menuForm, setMenuForm] = useState({
    name: '',
    category: 'Patient Meal',
    price: '6.50',
    dietType: 'Regular',
    calories: '420',
    sodiumMg: '380',
    carbsG: '45',
    allergens: 'None declared',
    mealSlot: 'Lunch',
  });

  const [tempForm, setTempForm] = useState({
    station: '',
    zone: 'Cold Storage',
    tempC: '2.8',
    checkedBy: '',
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['ops', 'cafeteria'],
    queryFn: () => apiFetch('/ops/cafeteria'),
  });

  const menu: any[] = data?.menu ?? [];
  const batches: any[] = data?.batches ?? [];
  const tempLogs: any[] = data?.tempLogs ?? [];
  const npoChecks: any[] = data?.npoChecks ?? [];
  const summary = data?.summary ?? {};

  const categories = useMemo(
    () => sortByNameAsc(Array.from(new Set([...MENU_CATEGORIES, ...menu.map((m) => m.category).filter(Boolean)])) as string[]),
    [menu],
  );

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'cafeteria'] });

  const createMenuMut = useMutation({
    mutationFn: () => apiFetch('/ops/cafeteria', {
      method: 'POST',
      body: JSON.stringify({
        ...menuForm,
        price: Number(menuForm.price),
        calories: Number(menuForm.calories),
        sodiumMg: Number(menuForm.sodiumMg),
        carbsG: Number(menuForm.carbsG),
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setMenuForm({
        name: '',
        category: 'Patient Meal',
        price: '6.50',
        dietType: 'Regular',
        calories: '420',
        sodiumMg: '380',
        carbsG: '45',
        allergens: 'None declared',
        mealSlot: 'Lunch',
      });
      toast.success('Menu item added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to add menu item'),
  });

  const toggleAvailMut = useMutation({
    mutationFn: ({ id, available }: { id: string; available: boolean }) =>
      apiFetch(`/ops/cafeteria/${id}`, { method: 'PATCH', body: JSON.stringify({ available }) }),
    onSuccess: () => { invalidate(); toast.success('Menu availability updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update item'),
  });

  const batchMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/cafeteria/batches/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Prep batch status updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update batch'),
  });

  const tempMut = useMutation({
    mutationFn: () => apiFetch('/ops/cafeteria/temps', {
      method: 'POST',
      body: JSON.stringify({
        station: tempForm.station,
        zone: tempForm.zone,
        tempC: Number(tempForm.tempC),
        checkedBy: tempForm.checkedBy,
      }),
    }),
    onSuccess: () => {
      invalidate();
      setTempOpen(false);
      setTempForm({ station: '', zone: 'Cold Storage', tempC: '2.8', checkedBy: '' });
      toast.success('Temperature reading logged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to log temperature'),
  });

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menu.filter((m) => {
      if (dietFilter !== 'ALL' && m.dietType !== dietFilter) return false;
      if (catFilter !== 'ALL' && m.category !== catFilter) return false;
      if (!q) return true;
      return [m.name, m.category, m.dietType, m.mealSlot, m.allergens]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [menu, search, dietFilter, catFilter]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (dietFilter !== 'ALL' && b.dietType !== dietFilter) return false;
      if (!q) return true;
      return [b.batchCode, b.dietType, b.mealSlot, b.wardTarget, b.status]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [batches, search, dietFilter]);

  const filteredTemps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tempLogs.filter((t) => {
      if (!q) return true;
      return [t.station, t.zone, t.checkedBy, t.status]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [tempLogs, search]);

  const filteredNpo = useMemo(() => {
    const q = search.trim().toLowerCase();
    return npoChecks.filter((n) => {
      if (!q) return true;
      return [n.patientName, n.patientCode, n.dietType, n.notes]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [npoChecks, search]);

  const handleExport = () => {
    if (tab === 'temps') {
      downloadCsvFile(
        'cafeteria-temp-logs.csv',
        ['Station', 'Zone', 'Temp (C)', 'Safe Range', 'Status', 'Checked By', 'Checked At'],
        filteredTemps.map((t) => [t.station, t.zone, t.tempC, t.safeRange, t.status, t.checkedBy, fmtDateTime(t.checkedAt)]),
      );
      return;
    }
    if (tab === 'batches') {
      downloadCsvFile(
        'cafeteria-prep-batches.csv',
        ['Batch', 'Diet Type', 'Meal Slot', 'Ward Target', 'Trays', 'Temp (C)', 'Status'],
        filteredBatches.map((b) => [b.batchCode, b.dietType, b.mealSlot, b.wardTarget, b.trays, b.tempC, fmtEnum(b.status)]),
      );
      return;
    }
    downloadCsvFile(
      'cafeteria-menu.csv',
      ['Item', 'Category', 'Diet Type', 'Meal Slot', 'Price', 'Sold Today', 'Revenue', 'Calories', 'Sodium (mg)', 'Available'],
      filteredMenu.map((m) => [m.name, m.category, m.dietType, m.mealSlot, m.price, m.soldToday, m.revenueToday, m.calories, m.sodiumMg, m.available ? 'Yes' : 'No']),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Cafeteria &amp; Dietary</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Patient diet-synced meal plans, NPO tray holds, staff/visitor POS summary, kitchen prep batches, and food safety logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={() => setTempOpen(true)} className="whitespace-nowrap shrink-0">
            <Thermometer className="h-4 w-4" /> Log Temp
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Add Menu Item
          </Button>
        </div>
      </div>

      {/* NPO Safety Banner */}
      {npoChecks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/40 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm text-rose-800 dark:text-rose-200">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              <span className="font-semibold">{npoChecks.length} active NPO {npoChecks.length === 1 ? 'patient' : 'patients'}</span> — verify zero oral food or fluid trays are dispatched to flagged beds.
            </span>
          </div>
          <Button
            variant="secondary"
            onClick={() => setTab('npo')}
            className="whitespace-nowrap shrink-0 text-xs py-1 px-3 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200"
          >
            Review NPO Check
          </Button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">POS Revenue Today</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
            {fmtCurrency(summary.totalPosRevenue ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Avg ticket {fmtCurrency(summary.avgTicket ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Staff / Visitor Orders</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {summary.staffOrdersCount ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.availableItems ?? 0} of {summary.menuItems ?? 0} items active</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Patient Trays</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">
            {summary.patientTrays ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{batches.length} kitchen prep batches</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">NPO Safety Holds</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.npoFlagged ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.npoFlagged ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Synced from Diet Orders</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Temp Alerts</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.tempAlerts ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.tempAlerts ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Of {tempLogs.length} safety checks</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('menu')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'menu' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Menu &amp; Diets ({menu.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('batches')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'batches' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Prep Batches ({batches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('temps')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'temps' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Food Safety Temps ({tempLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('npo')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'npo' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            NPO Check ({npoChecks.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'temps' ? 'Search station...' : tab === 'npo' ? 'Search patient...' : 'Search item, ward...'}
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          {(tab === 'menu' || tab === 'batches') && (
            <Select value={dietFilter} onChange={(e) => setDietFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Diets</option>
              {DIET_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          )}
          {tab === 'menu' && (
            <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading cafeteria &amp; dietary data...</Card>
      ) : tab === 'menu' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Menu Item</th>
                  <th className="px-3 py-3 text-left font-medium">Diet Type</th>
                  <th className="px-3 py-3 text-left font-medium">Nutrition</th>
                  <th className="px-3 py-3 text-right font-medium">Price</th>
                  <th className="px-3 py-3 text-right font-medium">POS Today</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMenu.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No menu items match the selected filters.</td>
                  </tr>
                ) : filteredMenu.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <Utensils className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
                          <p className="text-xs text-slate-500">{item.category} · {item.mealSlot}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={DIET_TONE[item.dietType] ?? 'neutral'}>{item.dietType}</Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <div>{item.calories} kcal</div>
                      <div className="text-slate-400">Na {item.sodiumMg}mg · {item.carbsG}g carbs</div>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {fmtCurrency(item.price)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-xs">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{item.soldToday} sold</div>
                      <div className="text-emerald-600">{fmtCurrency(item.revenueToday)}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={item.available ? 'emerald' : 'rose'}>
                        {item.available ? 'Available' : 'Sold Out'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        disabled={toggleAvailMut.isPending}
                        onClick={() => toggleAvailMut.mutate({ id: item.id, available: !item.available })}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        {item.available ? 'Set Unavailable' : 'Set Available'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'batches' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Batch</th>
                  <th className="px-3 py-3 text-left font-medium">Diet &amp; Meal</th>
                  <th className="px-3 py-3 text-left font-medium">Ward Target</th>
                  <th className="px-3 py-3 text-right font-medium">Trays</th>
                  <th className="px-3 py-3 text-right font-medium">Core Temp</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Update Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No kitchen prep batches match the current filters.</td>
                  </tr>
                ) : filteredBatches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Flame className="h-4 w-4 text-amber-500 shrink-0" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{b.dietType} · {b.mealSlot}</p>
                          <p className="text-xs text-slate-500">{fmtDateTime(b.updatedAt)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={DIET_TONE[b.dietType] ?? 'neutral'}>{b.dietType}</Badge>
                        <span className="text-xs text-slate-500">{b.mealSlot}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-200">{b.wardTarget}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">{b.trays}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs">
                      <span className={`font-semibold ${Number(b.tempC) >= 60 ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {Number(b.tempC).toFixed(1)}°C
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={BATCH_TONE[b.status] ?? 'neutral'}>{fmtEnum(b.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Select
                        value={b.status}
                        onChange={(e) => batchMut.mutate({ id: b.id, status: e.target.value })}
                        className="w-36 py-1 text-xs ml-auto"
                        aria-label={`Stage for ${b.batchCode}`}
                      >
                        {BATCH_STATUSES.map((s) => (
                          <option key={s} value={s}>{fmtEnum(s)}</option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'temps' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Station</th>
                  <th className="px-3 py-3 text-left font-medium">Zone</th>
                  <th className="px-3 py-3 text-right font-medium">Reading</th>
                  <th className="px-3 py-3 text-left font-medium">Safe Range</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-3 py-3 text-left font-medium">Checked By</th>
                  <th className="px-4 py-3 text-right font-medium">Logged At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTemps.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No temperature logs recorded.</td>
                  </tr>
                ) : filteredTemps.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{t.station}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{t.zone}</td>
                    <td className={`px-3 py-3 text-right whitespace-nowrap tabular-nums font-bold ${t.status === 'ALERT' ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {Number(t.tempC).toFixed(1)}°C
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-500">{t.safeRange}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={t.status === 'ALERT' ? 'rose' : 'emerald'}>
                        {t.status === 'ALERT' ? 'Out of Range' : 'Safe'}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{t.checkedBy}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-xs text-slate-500">{fmtDateTime(t.checkedAt)}</td>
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
                  <th className="px-4 py-3 text-left font-medium">Patient</th>
                  <th className="px-3 py-3 text-left font-medium">Diet Order</th>
                  <th className="px-3 py-3 text-left font-medium">Clinical Hold Instructions</th>
                  <th className="px-3 py-3 text-left font-medium">Safety Action</th>
                  <th className="px-4 py-3 text-right font-medium">Ordered At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredNpo.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No active NPO holds flagged in patient diet orders.
                    </td>
                  </tr>
                ) : filteredNpo.map((n) => (
                  <tr key={n.id} className="hover:bg-rose-50/40 dark:hover:bg-rose-950/20">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{n.patientName}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone="rose">{n.dietType}</Badge>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700 dark:text-slate-300">{n.notes}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Hold All Oral Trays
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-xs text-slate-500">{fmtDateTime(n.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add Menu Item Modal */}
      {newOpen && (
        <QuickModal title="Add Cafeteria / Dietary Menu Item" onClose={() => setNewOpen(false)} size="md">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              createMenuMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Item Name</label>
              <Input
                required
                value={menuForm.name}
                onChange={(e) => setMenuForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g., Steamed Herb Fish & Brown Rice"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <Select value={menuForm.category} onChange={(e) => setMenuForm((f) => ({ ...f, category: e.target.value }))}>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Price (৳)</label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={menuForm.price}
                  onChange={(e) => setMenuForm((f) => ({ ...f, price: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Dietary Type</label>
                <Select value={menuForm.dietType} onChange={(e) => setMenuForm((f) => ({ ...f, dietType: e.target.value }))}>
                  {DIET_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Meal Slot</label>
                <Select value={menuForm.mealSlot} onChange={(e) => setMenuForm((f) => ({ ...f, mealSlot: e.target.value }))}>
                  {MEAL_SLOTS.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Calories</label>
                <Input type="number" min="0" value={menuForm.calories} onChange={(e) => setMenuForm((f) => ({ ...f, calories: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Sodium (mg)</label>
                <Input type="number" min="0" value={menuForm.sodiumMg} onChange={(e) => setMenuForm((f) => ({ ...f, sodiumMg: e.target.value }))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Carbs (g)</label>
                <Input type="number" min="0" value={menuForm.carbsG} onChange={(e) => setMenuForm((f) => ({ ...f, carbsG: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Allergens</label>
              <Input
                value={menuForm.allergens}
                onChange={(e) => setMenuForm((f) => ({ ...f, allergens: e.target.value }))}
                placeholder="e.g., Gluten, Dairy, or None declared"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMenuMut.isPending}>
                {createMenuMut.isPending ? 'Saving...' : 'Add Item'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Log Food Safety Temp Modal */}
      {tempOpen && (
        <QuickModal title="Log Food Safety Temperature" onClose={() => setTempOpen(false)} size="md">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              tempMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Station / Unit</label>
              <Input
                required
                value={tempForm.station}
                onChange={(e) => setTempForm((f) => ({ ...f, station: e.target.value }))}
                placeholder="e.g., Walk-in Cold Room #1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Zone</label>
                <Select value={tempForm.zone} onChange={(e) => setTempForm((f) => ({ ...f, zone: e.target.value }))}>
                  {TEMP_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Reading (°C)</label>
                <Input
                  type="number"
                  step="0.1"
                  required
                  value={tempForm.tempC}
                  onChange={(e) => setTempForm((f) => ({ ...f, tempC: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Checked By</label>
              <Input
                value={tempForm.checkedBy}
                onChange={(e) => setTempForm((f) => ({ ...f, checkedBy: e.target.value }))}
                placeholder="Chef / Food Safety Lead"
              />
            </div>
            <p className="text-xs text-slate-500">
              Thresholds: Cold Storage 0–4°C · Blast Chiller ≤3°C · Hot Holding ≥63°C · Serving Line ≥60°C.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setTempOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={tempMut.isPending}>
                {tempMut.isPending ? 'Logging...' : 'Save Reading'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
