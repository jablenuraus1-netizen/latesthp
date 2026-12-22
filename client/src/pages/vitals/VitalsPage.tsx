import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Plus,
  Search,
  Thermometer,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';

interface VitalSampleRecord {
  id: string;
  patientCode: string;
  patientName: string;
  wardBed: string;
  bpSystolic: number;
  bpDiastolic: number;
  heartRate: number;
  spo2: number;
  temperatureC: number;
  respRate: number;
  news2: number;
  status: 'NORMAL' | 'WARNING' | 'CRITICAL';
  recordedBy: string;
  recordedAt: string;
}

const INITIAL_VITALS: VitalSampleRecord[] = [
  {
    id: 'vit-1',
    patientCode: 'PAT-0001',
    patientName: 'Amina Islam',
    wardBed: 'ICU Wing · B-11',
    bpSystolic: 94,
    bpDiastolic: 58,
    heartRate: 118,
    spo2: 91,
    temperatureC: 38.6,
    respRate: 24,
    news2: 8,
    status: 'CRITICAL',
    recordedBy: 'Nurse Tasnim Akter',
    recordedAt: '10 mins ago',
  },
  {
    id: 'vit-2',
    patientCode: 'PAT-0003',
    patientName: 'Farhana Akter',
    wardBed: 'ICU Wing · B-15',
    bpSystolic: 116,
    bpDiastolic: 74,
    heartRate: 88,
    spo2: 96,
    temperatureC: 37.1,
    respRate: 18,
    news2: 2,
    status: 'NORMAL',
    recordedBy: 'Nurse Daniel Brooks',
    recordedAt: '22 mins ago',
  },
  {
    id: 'vit-3',
    patientCode: 'PAT-0004',
    patientName: 'Imran Ahmed',
    wardBed: 'ICU Wing · B-12',
    bpSystolic: 142,
    bpDiastolic: 90,
    heartRate: 102,
    spo2: 93,
    temperatureC: 38.1,
    respRate: 21,
    news2: 5,
    status: 'WARNING',
    recordedBy: 'Nurse Tasnim Akter',
    recordedAt: '35 mins ago',
  },
  {
    id: 'vit-4',
    patientCode: 'PAT-0005',
    patientName: 'Zoya Chowdhury',
    wardBed: 'ICU Wing · B-14',
    bpSystolic: 120,
    bpDiastolic: 78,
    heartRate: 76,
    spo2: 98,
    temperatureC: 36.8,
    respRate: 16,
    news2: 0,
    status: 'NORMAL',
    recordedBy: 'Nurse Nusrat Sarker',
    recordedAt: '48 mins ago',
  },
  {
    id: 'vit-5',
    patientCode: 'PAT-0006',
    patientName: 'Arif Sarker',
    wardBed: 'ICU Wing · B-13',
    bpSystolic: 104,
    bpDiastolic: 66,
    heartRate: 108,
    spo2: 93,
    temperatureC: 37.7,
    respRate: 22,
    news2: 6,
    status: 'WARNING',
    recordedBy: 'Nurse Daniel Brooks',
    recordedAt: '1 hour ago',
  },
  {
    id: 'vit-6',
    patientCode: 'PAT-0007',
    patientName: 'Maliha Talukder',
    wardBed: 'General Ward A · B-05',
    bpSystolic: 118,
    bpDiastolic: 76,
    heartRate: 72,
    spo2: 99,
    temperatureC: 36.7,
    respRate: 15,
    news2: 0,
    status: 'NORMAL',
    recordedBy: 'Nurse Sabrina Talukder',
    recordedAt: '1 hour ago',
  },
];

function computeNewsStatus(bpSys: number, hr: number, spo2: number, temp: number): { news2: number; status: 'NORMAL' | 'WARNING' | 'CRITICAL' } {
  let score = 0;
  if (bpSys <= 90 || bpSys >= 220) score += 3;
  else if (bpSys <= 100) score += 2;
  if (hr >= 111 || hr <= 40) score += 2;
  else if (hr >= 91) score += 1;
  if (spo2 <= 91) score += 3;
  else if (spo2 <= 93) score += 2;
  if (temp >= 38.5 || temp <= 35.0) score += 2;
  else if (temp >= 38.0) score += 1;
  const status = score >= 7 ? 'CRITICAL' : score >= 4 ? 'WARNING' : 'NORMAL';
  return { news2: score, status };
}

export function VitalsPage() {
  const [records, setRecords] = useState<VitalSampleRecord[]>(INITIAL_VITALS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NORMAL' | 'WARNING' | 'CRITICAL'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    patientName: '',
    wardBed: 'General Ward A · B-02',
    bpSystolic: '120',
    bpDiastolic: '78',
    heartRate: '76',
    spo2: '98',
    temperatureC: '36.8',
    respRate: '16',
    recordedBy: 'Nurse Tasnim Akter',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.patientCode} ${r.patientName} ${r.wardBed} ${r.recordedBy}`.toLowerCase().includes(q);
    });
  }, [records, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: records.length,
      critical: records.filter((r) => r.status === 'CRITICAL').length,
      warning: records.filter((r) => r.status === 'WARNING').length,
      normal: records.filter((r) => r.status === 'NORMAL').length,
    }),
    [records],
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patientName.trim()) {
      toast.error('Please enter a patient name.');
      return;
    }
    const bpSystolic = Number(form.bpSystolic) || 120;
    const bpDiastolic = Number(form.bpDiastolic) || 78;
    const heartRate = Number(form.heartRate) || 76;
    const spo2 = Number(form.spo2) || 98;
    const temperatureC = Number(form.temperatureC) || 36.8;
    const respRate = Number(form.respRate) || 16;
    const { news2, status } = computeNewsStatus(bpSystolic, heartRate, spo2, temperatureC);

    const next: VitalSampleRecord = {
      id: `vit-${Date.now()}`,
      patientCode: `PAT-${String(records.length + 11).padStart(4, '0')}`,
      patientName: form.patientName.trim(),
      wardBed: form.wardBed.trim() || 'OPD Triage',
      bpSystolic,
      bpDiastolic,
      heartRate,
      spo2,
      temperatureC,
      respRate,
      news2,
      status,
      recordedBy: form.recordedBy.trim() || 'Triage Nurse',
      recordedAt: 'Just now',
    };
    setRecords((prev) => [next, ...prev]);
    setModalOpen(false);
    setForm({ ...form, patientName: '' });
    toast.success(`Vitals charted for ${next.patientName} (NEWS2 ${news2})`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6]">
            Clinical Vitals Monitor
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
            Real-time bedside observations, NEWS2 early-warning triage, and nursing shift checks (sample telemetry).
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-5 w-5" /> Record Vitals
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[20px] bg-[#CFE5F8] text-[#232A3F] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide opacity-75">Total Readings</span>
            <Activity className="h-5 w-5" />
          </div>
          <p className="text-3xl font-bold tabular-nums mt-2">{counts.total}</p>
          <p className="text-xs opacity-75 mt-1">Active ward &amp; ICU charts</p>
        </div>

        <div className="rounded-[20px] bg-[#CDEFE8] text-[#232A3F] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide opacity-75">Stable (NEWS2 0–3)</span>
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <p className="text-3xl font-bold tabular-nums mt-2">{counts.normal}</p>
          <p className="text-xs opacity-75 mt-1">Nominal parameters</p>
        </div>

        <div className="rounded-[20px] bg-[#FBEBB5] text-[#232A3F] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide opacity-75">Watch (NEWS2 4–6)</span>
            <AlertTriangle className="h-5 w-5 text-amber-700" />
          </div>
          <p className="text-3xl font-bold tabular-nums mt-2">{counts.warning}</p>
          <p className="text-xs opacity-75 mt-1">Repeat check q1h</p>
        </div>

        <div className="rounded-[20px] bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-100 border border-rose-200 dark:border-rose-800 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide">Critical (NEWS2 ≥7)</span>
            <HeartPulse className="h-5 w-5 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-3xl font-bold tabular-nums mt-2">{counts.critical}</p>
          <p className="text-xs opacity-80 mt-1">Immediate clinician escalation</p>
        </div>
      </div>

      {/* Filters & List */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-5 w-5 text-[#232A3F]/45 dark:text-[#EEF0F6]/45 absolute left-3.5 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, ward, bed, nurse..."
              className="pl-11"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'CRITICAL', 'WARNING', 'NORMAL'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-[#7FD1C3] text-[#232A3F]'
                    : 'bg-[#F6F3EC] dark:bg-[#141824] text-[#232A3F]/75 dark:text-[#EEF0F6]/75 hover:bg-[#232A3F]/10'
                }`}
              >
                {st === 'ALL' ? 'All Readings' : st === 'CRITICAL' ? 'Critical' : st === 'WARNING' ? 'Warning' : 'Normal'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 text-xs font-semibold text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                <th className="py-3 px-3">Patient</th>
                <th className="py-3 px-3">Location</th>
                <th className="py-3 px-3 text-right">BP (mmHg)</th>
                <th className="py-3 px-3 text-right">HR (bpm)</th>
                <th className="py-3 px-3 text-right">SpO₂</th>
                <th className="py-3 px-3 text-right">Temp</th>
                <th className="py-3 px-3 text-right">RR</th>
                <th className="py-3 px-3 text-right">NEWS2</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8 tabular-nums">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-[#F6F3EC]/60 dark:hover:bg-[#141824]/50 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-semibold">{r.patientName}</div>
                    <div className="text-xs font-mono text-[#232A3F]/55 dark:text-[#EEF0F6]/55">{r.patientCode}</div>
                  </td>
                  <td className="py-3 px-3 text-xs">{r.wardBed}</td>
                  <td className="py-3 px-3 text-right font-mono font-medium">
                    {r.bpSystolic}/{r.bpDiastolic}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">{r.heartRate}</td>
                  <td className="py-3 px-3 text-right font-mono">
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3.5 w-3.5 opacity-60" />
                      {r.spo2}%
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5 opacity-60" />
                      {r.temperatureC.toFixed(1)}°C
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono">{r.respRate}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold">{r.news2}</td>
                  <td className="py-3 px-3">
                    {r.status === 'CRITICAL' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 px-2.5 py-1 text-xs font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" /> Critical
                      </span>
                    ) : r.status === 'WARNING' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBEBB5] text-[#232A3F] px-2.5 py-1 text-xs font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" /> Warning
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CDEFE8] text-[#232A3F] px-2.5 py-1 text-xs font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" /> Normal
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs">
                    <div>{r.recordedAt}</div>
                    <div className="text-[#232A3F]/55 dark:text-[#EEF0F6]/55">{r.recordedBy}</div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
                    No vital readings match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title="Record Patient Vitals" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Patient Name</label>
                <Input
                  required
                  value={form.patientName}
                  onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                  placeholder="e.g. Samiul Rahman"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Ward / Bed</label>
                <Input
                  value={form.wardBed}
                  onChange={(e) => setForm({ ...form, wardBed: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Systolic BP</label>
                <Input type="number" value={form.bpSystolic} onChange={(e) => setForm({ ...form, bpSystolic: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Diastolic BP</label>
                <Input type="number" value={form.bpDiastolic} onChange={(e) => setForm({ ...form, bpDiastolic: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Heart Rate</label>
                <Input type="number" value={form.heartRate} onChange={(e) => setForm({ ...form, heartRate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">SpO₂ (%)</label>
                <Input type="number" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Temp (°C)</label>
                <Input type="number" step="0.1" value={form.temperatureC} onChange={(e) => setForm({ ...form, temperatureC: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Resp Rate</label>
                <Input type="number" value={form.respRate} onChange={(e) => setForm({ ...form, respRate: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Recorded By</label>
              <Select value={form.recordedBy} onChange={(e) => setForm({ ...form, recordedBy: e.target.value })}>
                <option value="Nurse Tasnim Akter">Nurse Tasnim Akter</option>
                <option value="Nurse Daniel Brooks">Nurse Daniel Brooks</option>
                <option value="Nurse Nusrat Sarker">Nurse Nusrat Sarker</option>
                <option value="Nurse Sabrina Talukder">Nurse Sabrina Talukder</option>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit">Save Reading</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
