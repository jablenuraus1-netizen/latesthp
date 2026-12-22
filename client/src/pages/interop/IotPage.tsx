import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BatteryCharging,
  Download,
  Gauge,
  Plus,
  RefreshCw,
  Search,
  Thermometer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtDateTime, sortByNameAsc } from '../../lib/utils';

const CATEGORIES = [
  'Cold-Chain Temp Sensors',
  'ICU Monitors',
  'Infusion Pumps',
  'Oxygen Tank Pressure',
] as const;

const IOT_METRICS = ['Blood Pressure', 'Heart Rate', 'Infusion Rate', 'Oxygen Pressure', 'SpO2', 'Temperature'] as const;

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  Online: 'emerald',
  Warning: 'amber',
  Offline: 'rose',
};

function catIcon(category: string) {
  if (category === 'Cold-Chain Temp Sensors') return Thermometer;
  if (category === 'Oxygen Tank Pressure') return Gauge;
  return Activity;
}

export function IotPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'grid' | 'feeds' | 'rules'>('grid');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);

  const [form, setForm] = useState({
    deviceCode: 'MON-ICU-01',
    metric: 'SpO2',
    value: '97 %',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'iot'],
    queryFn: () => apiFetch('/enterprise/iot'),
  });

  const devices: any[] = data?.devices ?? [];
  const feeds: any[] = data?.feeds ?? [];
  const rules: any[] = data?.rules ?? [];
  const summary = data?.summary ?? {};

  const deviceOptions = useMemo(
    () =>
      sortByNameAsc(
        devices.map((d: any) => ({
          value: d.deviceCode,
          label: d.deviceName,
          sublabel: [d.category, d.location].filter(Boolean).join(' · '),
        })),
        (x) => x.label,
      ),
    [devices],
  );

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'iot'] });

  const logMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/iot', {
      method: 'POST',
      body: JSON.stringify(form),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({ deviceCode: 'MON-ICU-01', metric: 'SpO2', value: '97 %' });
      toast.success('Telemetry reading logged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to log reading'),
  });

  const ruleMut = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiFetch(`/enterprise/iot/rules/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success('Alert rule updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Unable to update rule'),
  });

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (catFilter !== 'ALL' && d.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return [d.deviceName, d.deviceCode, d.category, d.location, d.patientName, d.metric, d.value]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [devices, search, catFilter, statusFilter]);

  const filteredFeeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feeds.filter((f) => {
      if (catFilter !== 'ALL' && f.category !== catFilter) return false;
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (!q) return true;
      return [f.deviceName, f.deviceCode, f.category, f.location, f.patientName, f.metric, f.value]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [feeds, search, catFilter, statusFilter]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (catFilter !== 'ALL' && r.category !== catFilter) return false;
      if (!q) return true;
      return [r.category, r.metric, r.condition, r.notifyChannel].join(' ').toLowerCase().includes(q);
    });
  }, [rules, search, catFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'iot-device-feeds.csv',
      ['Device', 'Code', 'Category', 'Location', 'Patient', 'Metric', 'Latest Reading', 'Status', 'Battery %', 'Signal %', 'Recorded At'],
      filteredDevices.map((d) => [
        d.deviceName,
        d.deviceCode,
        d.category,
        d.location,
        d.patientName,
        d.metric,
        d.value,
        d.status,
        d.batteryPct,
        d.signalPct,
        fmtDateTime(d.recordedAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">IoT &amp; Biomedical Device Feeds</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Connected telemetry across ICU monitors, infusion pumps, cold-chain temperature probes, and oxygen tank pressure sensors.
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
            <Plus className="h-4 w-4" /> Log Reading
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Connected Devices</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.totalDevices ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{summary.totalReadings ?? 0} readings buffered</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Online</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.online ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Within threshold</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Warning</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.warning ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.warning ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Threshold excursion</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Offline</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.offline ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.offline ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">No recent signal</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Active Alert Rules</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.activeRules ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Escalation policies</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('grid')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'grid' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Device Grid ({devices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('feeds')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'feeds' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Telemetry Log ({feeds.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'rules' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Alert Rules ({rules.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search device, zone, patient..."
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-48 py-1.5 text-xs">
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          {tab !== 'rules' && (
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="Offline">Offline</option>
              <option value="Online">Online</option>
              <option value="Warning">Warning</option>
            </Select>
          )}
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load IoT device feeds.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading connected telemetry streams...</Card>
      ) : tab === 'grid' ? (
        filteredDevices.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">No devices match your filters.</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {filteredDevices.map((d) => {
              const Icon = catIcon(d.category);
              const lowBattery = d.batteryPct < 30;
              const offline = d.status === 'Offline';
              return (
                <Card key={d.deviceCode} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{d.deviceName}</h3>
                        <p className="text-[11px] text-slate-500 truncate">{d.location}</p>
                      </div>
                    </div>
                    <Badge tone={STATUS_TONE[d.status] ?? 'emerald'}>{d.status}</Badge>
                  </div>

                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">{d.metric}</p>
                    <p className={`text-xl font-bold tabular-nums mt-0.5 ${
                      d.status === 'Offline' ? 'text-rose-600' : d.status === 'Warning' ? 'text-amber-600' : 'text-slate-900 dark:text-slate-100'
                    }`}>
                      {d.value}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{d.thresholdNote}</p>
                  </div>

                  <div className="text-xs space-y-0.5">
                    <p className="font-medium text-slate-800 dark:text-slate-200">{d.location}</p>
                    <p className="text-slate-500 truncate">{d.category}</p>
                    <p className="text-slate-500 truncate">{d.patientName}</p>
                  </div>

                  {/* Battery & Signal Indicators */}
                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <BatteryCharging className="h-3.5 w-3.5" /> Battery
                        </span>
                        <span className={`font-semibold tabular-nums ${lowBattery ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                          {d.batteryPct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${lowBattery ? 'bg-rose-500' : d.batteryPct < 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${d.batteryPct}%` }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          {offline ? <WifiOff className="h-3.5 w-3.5 text-rose-500" /> : <Wifi className="h-3.5 w-3.5" />} Signal
                        </span>
                        <span className={`font-semibold tabular-nums ${offline ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                          {d.signalPct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${offline ? 'bg-rose-500' : 'bg-indigo-500'}`}
                          style={{ width: `${d.signalPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Updated {fmtDateTime(d.recordedAt)}
                  </p>
                </Card>
              );
            })}
          </div>
        )
      ) : tab === 'feeds' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Device</th>
                  <th className="px-3 py-2.5 text-left font-medium">Category / Location</th>
                  <th className="px-3 py-2.5 text-left font-medium">Patient</th>
                  <th className="px-3 py-2.5 text-left font-medium">Metric</th>
                  <th className="px-3 py-2.5 text-left font-medium">Reading</th>
                  <th className="px-3 py-2.5 text-left font-medium">Status</th>
                  <th className="px-3 py-2.5 text-left font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredFeeds.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No telemetry readings match your filters.</td>
                  </tr>
                ) : filteredFeeds.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{f.deviceName}</p>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <p className="text-slate-800 dark:text-slate-200">{f.category}</p>
                      <p className="text-slate-500">{f.location}</p>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                      {f.patientName}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{f.metric}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold tabular-nums text-slate-900 dark:text-slate-100">{f.value}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[f.status] ?? 'emerald'}>{f.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-500 tabular-nums">{fmtDateTime(f.recordedAt)}</td>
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
                  <th className="px-4 py-2.5 text-left font-medium">Device Category</th>
                  <th className="px-3 py-2.5 text-left font-medium">Metric</th>
                  <th className="px-3 py-2.5 text-left font-medium">Threshold Condition</th>
                  <th className="px-3 py-2.5 text-left font-medium">Severity</th>
                  <th className="px-3 py-2.5 text-left font-medium">Escalation Channel</th>
                  <th className="px-3 py-2.5 text-left font-medium">State</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRules.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No threshold rules match your filters.</td>
                  </tr>
                ) : filteredRules.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.category}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{r.metric}</td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-xs text-slate-800 dark:text-slate-200">{r.condition}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={r.severity === 'Critical' ? 'rose' : 'amber'}>{r.severity}</Badge>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">{r.notifyChannel}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={r.active ? 'emerald' : 'neutral'}>{r.active ? 'Active' : 'Paused'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        disabled={ruleMut.isPending}
                        onClick={() => ruleMut.mutate({ id: r.id, active: !r.active })}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        {r.active ? 'Pause' : 'Enable'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Log Reading Modal */}
      {newOpen && (
        <QuickModal title="Log Device Telemetry Reading" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); logMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Device *</label>
              <SearchableSelect
                required
                value={form.deviceCode}
                onChange={(val) => setForm((f) => ({ ...f, deviceCode: val }))}
                options={deviceOptions}
                placeholder="Select medical device..."
                searchPlaceholder="Search device name or location..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Metric</label>
                <Select required value={form.metric} onChange={(e) => setForm((f) => ({ ...f, metric: e.target.value }))}>
                  {IOT_METRICS.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Reading &amp; Unit</label>
                <Input
                  required
                  value={form.value}
                  onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                  placeholder="e.g., 97 %, 4.2 °C, 51.0 bar"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={logMut.isPending}>{logMut.isPending ? 'Saving...' : 'Log Reading'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
