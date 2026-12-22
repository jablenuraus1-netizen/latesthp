import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Droplet, Plus, Thermometer } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtDateTime, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { BLOOD_GROUPS } from '../../lib/options';

export function BloodBankPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'units' | 'crossmatch' | 'donors' | 'requests' | 'coldchain'>('units');

  const [donorOpen, setDonorOpen] = useState(false);
  const [donorForm, setDonorForm] = useState({ fullName: '', bloodGroup: 'O+', phone: '', ttiStatus: 'NEGATIVE', hemoglobin: '13.8' });

  const [cmOpen, setCmOpen] = useState(false);
  const [cmForm, setCmForm] = useState({ patientId: '', unitId: '', compatible: true, method: 'IAT / Gel Card', notes: '' });

  const [reqOpen, setReqOpen] = useState(false);
  const [reqForm, setReqForm] = useState({ patientName: '', bloodGroup: 'O+', component: 'PRBC', units: '1', urgency: 'ROUTINE' });

  const [ccOpen, setCcOpen] = useState(false);
  const [ccForm, setCcForm] = useState({ unitName: 'PRBC Fridge A', tempC: '3.9' });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['specialty', 'blood-bank'],
    queryFn: () => apiFetch('/specialty/blood-bank'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const donors: any[] = data?.donors ?? [];
  const units: any[] = data?.units ?? [];
  const crossmatches: any[] = data?.crossmatches ?? [];
  const inv: Record<string, number> = data?.inventoryByGroup ?? {};
  const coldChain: any[] = data?.coldChain ?? [];
  const requests: any[] = data?.requests ?? [];

  const expiringSoon = useMemo(() => units.filter((u) => u.daysToExpiry <= 14 && u.status === 'AVAILABLE').length, [units]);

  const patientOptions = useMemo(
    () =>
      sortByNameAsc(
        patients.map((p: any) => ({
          value: p.id,
          label: `${p.firstName} ${p.lastName}`,
          sublabel: [p.bloodGroup ? `Group ${p.bloodGroup}` : null, p.gender].filter(Boolean).join(' · ') || 'Patient',
        })),
        (x) => x.label,
      ),
    [patients],
  );

  const unitOptions = useMemo(
    () =>
      sortByNameAsc(
        units.map((u: any) => ({
          value: u.id,
          label: `${u.bloodGroup} ${u.component} · ${u.bagCode}`,
          sublabel: `${u.volumeMl} mL · Exp ${fmtDateOnly(u.expiryDate)}`,
        })),
        (x) => x.label,
      ),
    [units],
  );

  const addDonorMut = useMutation({
    mutationFn: () => apiFetch('/specialty/blood-bank/donors', { method: 'POST', body: JSON.stringify(donorForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'blood-bank'] }); setDonorOpen(false); toast.success('Donor registered.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to register donor'),
  });

  const addCmMut = useMutation({
    mutationFn: () => apiFetch('/specialty/blood-bank/crossmatches', { method: 'POST', body: JSON.stringify(cmForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'blood-bank'] }); setCmOpen(false); toast.success('Crossmatch recorded.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to record crossmatch'),
  });

  const issueCmMut = useMutation({
    mutationFn: ({ id, status, reaction }: { id: string; status: string; reaction?: string }) =>
      apiFetch(`/specialty/blood-bank/crossmatches/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reaction }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'blood-bank'] }); toast.success('Transfusion record updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update crossmatch'),
  });

  const addReqMut = useMutation({
    mutationFn: () => apiFetch('/specialty/blood-bank/requests', { method: 'POST', body: JSON.stringify(reqForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'blood-bank'] }); setReqOpen(false); toast.success('Transfusion request created.'); },
  });

  const addCcMut = useMutation({
    mutationFn: () => apiFetch('/specialty/blood-bank/cold-chain', { method: 'POST', body: JSON.stringify(ccForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'blood-bank'] }); setCcOpen(false); toast.success('Temperature logged.'); },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Blood Bank &amp; Transfusion</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Blood group inventory, TTI-screened donor registry, crossmatch logs, transfusion requests, and cold-chain logs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setCcOpen(true)}><Thermometer className="h-4 w-4" /> Log Temp</Button>
          <Button variant="secondary" onClick={() => setReqOpen(true)}><Droplet className="h-4 w-4" /> Request Blood</Button>
          <Button variant="secondary" onClick={() => { setCmForm({ ...cmForm, patientId: patients[0]?.id ?? '', unitId: units[0]?.id ?? '' }); setCmOpen(true); }}>
            <Plus className="h-4 w-4" /> New Crossmatch
          </Button>
          <Button onClick={() => setDonorOpen(true)}><Plus className="h-4 w-4" /> Register Donor</Button>
        </div>
      </div>

      {/* Blood Group Inventory KPIs */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
        {BLOOD_GROUPS.map((g) => {
          const count = inv[g] ?? 0;
          return (
            <Card key={g} className="p-3 text-center">
              <div className="text-xs font-bold text-rose-600">{g}</div>
              <div className={`text-xl font-bold mt-0.5 ${count === 0 ? 'text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>{count}</div>
              <div className="text-[10px] text-slate-500">{count === 1 ? 'unit' : 'units'}</div>
            </Card>
          );
        })}
      </div>

      {expiringSoon > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span><strong>{expiringSoon}</strong> available blood {expiringSoon === 1 ? 'unit expires' : 'units expire'} within 14 days — prioritize FIFO issue.</span>
        </div>
      )}

      {/* Tab Bar */}
      <Card className="p-2 inline-flex flex-wrap gap-1">
        {([
          ['units', `Blood Units (${units.length})`],
          ['crossmatch', `Crossmatch Logs (${crossmatches.length})`],
          ['donors', `Donors (${donors.length})`],
          ['requests', `Requests (${requests.length})`],
          ['coldchain', `Cold-Chain Log (${coldChain.length})`],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${tab === key ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100'}`}>
            {label}
          </button>
        ))}
      </Card>

      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Loading blood bank...</Card>
      ) : tab === 'units' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Bag Code</th>
                <th className="px-3.5 py-2.5">Group</th>
                <th className="px-3.5 py-2.5">Component</th>
                <th className="px-3.5 py-2.5">Volume / Temp</th>
                <th className="px-3.5 py-2.5">Expiry Date</th>
                <th className="px-3.5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u: any) => (
                <tr key={u.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5 font-mono font-medium">{u.bagCode}</td>
                  <td className="px-3.5 py-2.5"><Badge tone="rose">{u.bloodGroup}</Badge></td>
                  <td className="px-3.5 py-2.5"><Badge tone="blue">{u.component}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs font-mono">{u.volumeMl} mL · {u.storageTempC}°C</td>
                  <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">
                    {fmtDateOnly(u.expiryDate)}
                    {u.daysToExpiry <= 14 && u.daysToExpiry >= 0 && <Badge tone="amber" className="ml-1.5 text-[10px] py-0 px-1.5">{u.daysToExpiry}d</Badge>}
                    {u.daysToExpiry < 0 && <Badge tone="rose" className="ml-1.5 text-[10px] py-0 px-1.5">Expired</Badge>}
                  </td>
                  <td className="px-3.5 py-2.5"><Badge tone={u.status === 'AVAILABLE' ? 'emerald' : u.status === 'RESERVED' ? 'amber' : 'neutral'}>{fmtEnum(u.status)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'crossmatch' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Blood Bag</th>
                <th className="px-3.5 py-2.5">Method</th>
                <th className="px-3.5 py-2.5">Compatibility</th>
                <th className="px-3.5 py-2.5">Reaction</th>
                <th className="px-3.5 py-2.5">Tested At</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {crossmatches.map((c: any) => (
                <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5"><div className="font-medium">{c.patientName}</div></td>
                  <td className="px-3.5 py-2.5"><span className="font-mono text-xs">{c.bagCode}</span> <Badge tone="rose" className="ml-1">{c.bloodGroup}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs">{c.method}</td>
                  <td className="px-3.5 py-2.5"><Badge tone={c.compatible ? (c.status === 'ISSUED' ? 'blue' : 'emerald') : 'rose'}>{c.status === 'ISSUED' ? 'Issued' : c.compatible ? 'Compatible' : 'Incompatible'}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs">{c.reaction ?? 'None'}</td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(c.testedAt)}</td>
                  <td className="px-3.5 py-2.5 text-right">
                    {c.compatible && c.status !== 'ISSUED' && (
                      <Button variant="secondary" className="px-2.5 py-1 text-xs border-emerald-300 text-emerald-700" onClick={() => issueCmMut.mutate({ id: c.id, status: 'ISSUED', reaction: 'None observed' })}>
                        Issue Unit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'donors' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Donor Name</th>
                <th className="px-3.5 py-2.5">Blood Group</th>
                <th className="px-3.5 py-2.5">Phone</th>
                <th className="px-3.5 py-2.5">Hb (g/dL)</th>
                <th className="px-3.5 py-2.5">TTI Screening</th>
                <th className="px-3.5 py-2.5">Last Donated</th>
              </tr>
            </thead>
            <tbody>
              {donors.map((d: any) => (
                <tr key={d.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5 font-medium">{d.fullName}</td>
                  <td className="px-3.5 py-2.5"><Badge tone="rose">{d.bloodGroup}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs font-mono">{d.phone}</td>
                  <td className="px-3.5 py-2.5 text-xs">{d.hemoglobin} g/dL</td>
                  <td className="px-3.5 py-2.5"><Badge tone={d.ttiStatus === 'NEGATIVE' ? 'emerald' : 'rose'}>{fmtEnum(d.ttiStatus)}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500">{fmtDateOnly(d.lastDonated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'requests' ? (
        <Card className="overflow-x-auto">
          {requests.length === 0 ? <p className="p-6 text-sm text-slate-500">No transfusion requests yet.</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b text-xs uppercase text-slate-500 bg-slate-50"><th className="px-3.5 py-2.5">Patient</th><th className="px-3.5 py-2.5">Group / Component</th><th className="px-3.5 py-2.5">Units</th><th className="px-3.5 py-2.5">Urgency</th><th className="px-3.5 py-2.5">Requested</th></tr></thead>
              <tbody>{requests.map((r: any) => (
                <tr key={r.id} className="border-b border-slate-100"><td className="px-3.5 py-2.5 font-medium">{r.patientName}</td><td className="px-3.5 py-2.5"><Badge tone="rose">{r.bloodGroup}</Badge> <Badge tone="blue">{r.component}</Badge></td><td className="px-3.5 py-2.5">{r.units}</td><td className="px-3.5 py-2.5"><Badge tone={r.urgency === 'STAT' ? 'rose' : 'amber'}>{fmtEnum(r.urgency)}</Badge></td><td className="px-3.5 py-2.5 text-xs">{fmtDateTime(r.requestedAt)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          {coldChain.length === 0 ? <p className="p-6 text-sm text-slate-500">No cold-chain temperature entries yet.</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b text-xs uppercase text-slate-500 bg-slate-50"><th className="px-3.5 py-2.5">Storage Unit</th><th className="px-3.5 py-2.5">Temperature</th><th className="px-3.5 py-2.5">Target Range</th><th className="px-3.5 py-2.5">Status</th><th className="px-3.5 py-2.5">Recorded</th></tr></thead>
              <tbody>{coldChain.map((c: any) => (
                <tr key={c.id} className="border-b border-slate-100"><td className="px-3.5 py-2.5 font-medium">{c.unitName}</td><td className="px-3.5 py-2.5 font-mono">{c.tempC}°C</td><td className="px-3.5 py-2.5 text-xs text-slate-500">{c.targetRange}</td><td className="px-3.5 py-2.5"><Badge tone={c.inRange ? 'emerald' : 'rose'}>{c.inRange ? 'In Range' : 'Excursion'}</Badge></td><td className="px-3.5 py-2.5 text-xs">{fmtDateTime(c.recordedAt)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      )}

      {donorOpen && (
        <QuickModal title="Register Blood Donor" onClose={() => setDonorOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addDonorMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label><Input required value={donorForm.fullName} onChange={(e) => setDonorForm({ ...donorForm, fullName: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Blood Group</label><Select value={donorForm.bloodGroup} onChange={(e) => setDonorForm({ ...donorForm, bloodGroup: e.target.value })}>{BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}</Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Phone *</label><Input required value={donorForm.phone} onChange={(e) => setDonorForm({ ...donorForm, phone: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">TTI Screening</label><Select value={donorForm.ttiStatus} onChange={(e) => setDonorForm({ ...donorForm, ttiStatus: e.target.value })}><option value="NEGATIVE">Negative (Cleared)</option><option value="PENDING">Pending</option><option value="REACTIVE">Reactive (Deferred)</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Hemoglobin (g/dL)</label><Input type="number" step="0.1" value={donorForm.hemoglobin} onChange={(e) => setDonorForm({ ...donorForm, hemoglobin: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setDonorOpen(false)}>Cancel</Button><Button type="submit">Register Donor</Button></div>
          </form>
        </QuickModal>
      )}

      {cmOpen && (
        <QuickModal title="New Crossmatch Log" onClose={() => setCmOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addCmMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={cmForm.patientId}
                onChange={(val) => setCmForm({ ...cmForm, patientId: val })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient name..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Blood Unit *</label>
              <SearchableSelect
                required
                value={cmForm.unitId}
                onChange={(val) => setCmForm({ ...cmForm, unitId: val })}
                options={unitOptions}
                placeholder="Select blood unit..."
                searchPlaceholder="Search group or bag..."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Method</label>
                <Select value={cmForm.method} onChange={(e) => setCmForm({ ...cmForm, method: e.target.value })}>
                  <option value="Crossmatch Electronic (Type & Screen)">Crossmatch Electronic (Type &amp; Screen)</option>
                  <option value="IAT / Gel Card">IAT / Gel Card</option>
                  <option value="Immediate Spin Saline">Immediate Spin Saline</option>
                  <option value="Manual Tube Coombs">Manual Tube Coombs</option>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm pt-5"><input type="checkbox" checked={cmForm.compatible} onChange={(e) => setCmForm({ ...cmForm, compatible: e.target.checked })} className="accent-emerald-600" /> Compatible</label>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setCmOpen(false)}>Cancel</Button><Button type="submit">Save Crossmatch</Button></div>
          </form>
        </QuickModal>
      )}

      {reqOpen && (
        <QuickModal title="Request Blood Unit" onClose={() => setReqOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addReqMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Patient Name *</label><Input required value={reqForm.patientName} onChange={(e) => setReqForm({ ...reqForm, patientName: e.target.value })} /></div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Group</label><Select value={reqForm.bloodGroup} onChange={(e) => setReqForm({ ...reqForm, bloodGroup: e.target.value })}>{BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}</Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Component</label><Select value={reqForm.component} onChange={(e) => setReqForm({ ...reqForm, component: e.target.value })}><option>FFP</option><option>PLATELET</option><option>PRBC</option><option>WHOLE</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Urgency</label><Select value={reqForm.urgency} onChange={(e) => setReqForm({ ...reqForm, urgency: e.target.value })}><option>ROUTINE</option><option>STAT</option><option>URGENT</option></Select></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setReqOpen(false)}>Cancel</Button><Button type="submit">Submit Request</Button></div>
          </form>
        </QuickModal>
      )}

      {ccOpen && (
        <QuickModal title="Log Cold-Chain Temperature" onClose={() => setCcOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addCcMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Storage Unit</label><Select value={ccForm.unitName} onChange={(e) => setCcForm({ ...ccForm, unitName: e.target.value })}><option>FFP Deep Freezer</option><option>Platelet Agitator</option><option>PRBC Fridge A</option><option>PRBC Fridge B</option></Select></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Temperature (°C)</label><Input required type="number" step="0.1" value={ccForm.tempC} onChange={(e) => setCcForm({ ...ccForm, tempC: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setCcOpen(false)}>Cancel</Button><Button type="submit">Save Reading</Button></div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
