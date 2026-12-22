import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ambulance,
  Car,
  Download,
  Plus,
  Search,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { downloadCsvFile, fmtCurrency, fmtDateTime, fmtEnum } from '../../lib/utils';

const ZONES = ['Ambulances', 'Emergency', 'Patients / Visitors', 'Staff'] as const;
const PASS_TYPES = ['Ambulance Bay', 'Emergency Pass', 'Hourly Visitor', 'Reserved VIP', 'Staff Permit'] as const;

const STATUS_TONE: Record<string, 'emerald' | 'rose' | 'amber'> = {
  FREE: 'emerald',
  OCCUPIED: 'rose',
  RESERVED: 'amber',
};

const ZONE_META: Record<string, { icon: React.ReactNode; barClass: string; badgeTone: 'blue' | 'teal' | 'orange' | 'rose' }> = {
  Staff: { icon: <ShieldCheck className="h-4 w-4 text-blue-600" />, barClass: 'bg-blue-600', badgeTone: 'blue' },
  'Patients / Visitors': { icon: <Car className="h-4 w-4 text-teal-600" />, barClass: 'bg-teal-600', badgeTone: 'teal' },
  Emergency: { icon: <Siren className="h-4 w-4 text-orange-600" />, barClass: 'bg-orange-500', badgeTone: 'orange' },
  Ambulances: { icon: <Ambulance className="h-4 w-4 text-rose-600" />, barClass: 'bg-rose-600', badgeTone: 'rose' },
};

export function ParkingPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<{ slot: any; mode: 'OCCUPIED' | 'RESERVED' } | null>(null);

  const [newForm, setNewForm] = useState({
    slotCode: '',
    zone: 'Patients / Visitors',
    status: 'FREE',
    passType: 'Hourly Visitor',
    occupiedBy: '',
  });

  const [actionForm, setActionForm] = useState({
    occupiedBy: '',
    passType: 'Hourly Visitor',
    feeDue: '0',
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['ops', 'parking'],
    queryFn: () => apiFetch('/ops/parking'),
  });

  const slots: any[] = data?.slots ?? [];
  const zones: any[] = data?.zones ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'parking'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/ops/parking', { method: 'POST', body: JSON.stringify(newForm) }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setNewForm({ slotCode: '', zone: 'Patients / Visitors', status: 'FREE', passType: 'Hourly Visitor', occupiedBy: '' });
      toast.success('Parking slot added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to add parking slot'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/ops/parking/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      invalidate();
      setActionTarget(null);
      toast.success('Parking slot updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update slot'),
  });

  const filteredSlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return slots.filter((s) => {
      if (zoneFilter !== 'ALL' && s.zone !== zoneFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return [s.slotCode, s.zone, s.gate, s.occupiedBy, s.passType, s.reservedFor, s.status]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [slots, search, zoneFilter, statusFilter]);

  const openActionModal = (slot: any, mode: 'OCCUPIED' | 'RESERVED') => {
    const defaultPass = slot.passType || (slot.zone === 'Staff' ? 'Staff Permit' : slot.zone === 'Ambulances' ? 'Ambulance Bay' : slot.zone === 'Emergency' ? 'Emergency Pass' : 'Hourly Visitor');
    setActionForm({
      occupiedBy: slot.occupiedBy ?? '',
      passType: defaultPass,
      feeDue: mode === 'OCCUPIED' && defaultPass === 'Hourly Visitor' ? '3.00' : '0',
    });
    setActionTarget({ slot, mode });
  };

  const handleExport = () => {
    downloadCsvFile(
      'parking-slots.csv',
      ['Slot Code', 'Zone', 'Gate', 'Status', 'Vehicle / Occupant', 'Pass Type', 'Entry Time', 'Fee Due'],
      filteredSlots.map((s) => [s.slotCode, s.zone, s.gate, fmtEnum(s.status), s.occupiedBy ?? '', s.passType, s.entryTime ? fmtDateTime(s.entryTime) : '', s.feeDue ?? 0]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Parking &amp; Gate Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live gate and zone capacity across Staff, Visitors, Emergency, and Ambulance bays with permits, fees, and reserved slot control.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Add Slot
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Slots</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.totalSlots ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Across 4 hospital zones</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Available Now</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.free ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Open for check-in</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Occupied</p>
          <p className="text-2xl font-bold tabular-nums text-rose-600 mt-1">{summary.occupied ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.activePermits ?? 0} active staff permits</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Reserved Slots</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.reserved ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">VIP / on-call / bay holds</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Collected Today</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{fmtCurrency(summary.collectedToday ?? 0)}</p>
          <p className="text-xs text-slate-500 mt-0.5">{fmtCurrency(summary.activeFees ?? 0)} open fees</p>
        </Card>
      </div>

      {/* Visual Gate / Zone Capacity Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {zones.map((z) => {
          const meta = ZONE_META[z.zone] ?? ZONE_META.Staff;
          const isSelected = zoneFilter === z.zone;
          return (
            <button
              key={z.zone}
              type="button"
              onClick={() => setZoneFilter(isSelected ? 'ALL' : z.zone)}
              className={`text-left rounded-xl border p-4 transition bg-white dark:bg-slate-900 ${
                isSelected
                  ? 'border-indigo-500 ring-1 ring-indigo-500'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {meta.icon}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{z.zone}</p>
                    <p className="text-xs text-slate-500 truncate">{z.gate}</p>
                  </div>
                </div>
                <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                  {z.occupancyPct}%
                </span>
              </div>

              <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                {z.total > 0 && (
                  <>
                    <div className={meta.barClass} style={{ width: `${(z.occupied / z.total) * 100}%` }} />
                    <div className="bg-amber-400" style={{ width: `${(z.reserved / z.total) * 100}%` }} />
                  </>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-xs tabular-nums">
                <span className="text-emerald-600 font-medium">{z.free} free</span>
                <span className="text-slate-500">{z.occupied} occ · {z.reserved} res</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search slot, plate, pass..."
              className="pl-8 py-1.5 text-xs"
            />
          </div>
          <Select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} className="w-44 py-1.5 text-xs">
            <option value="ALL">All Zones</option>
            {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
            <option value="ALL">All Statuses</option>
            <option value="FREE">Free</option>
            <option value="OCCUPIED">Occupied</option>
            <option value="RESERVED">Reserved</option>
          </Select>
        </div>
        {(zoneFilter !== 'ALL' || statusFilter !== 'ALL' || search.trim() !== '') && (
          <Button
            variant="secondary"
            onClick={() => { setZoneFilter('ALL'); setStatusFilter('ALL'); setSearch(''); }}
            className="text-xs py-1 px-2.5 whitespace-nowrap shrink-0"
          >
            Clear Filters
          </Button>
        )}
      </div>

      {/* Active Vehicle / Slot Table */}
      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading parking zones &amp; slots...</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Slot</th>
                  <th className="px-3 py-3 text-left font-medium">Zone &amp; Gate</th>
                  <th className="px-3 py-3 text-left font-medium">Occupant / Vehicle</th>
                  <th className="px-3 py-3 text-left font-medium">Pass Type</th>
                  <th className="px-3 py-3 text-left font-medium">Entry Time</th>
                  <th className="px-3 py-3 text-right font-medium">Fee Due</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSlots.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">No parking slots match your filters.</td>
                  </tr>
                ) : filteredSlots.map((slot) => {
                  const zMeta = ZONE_META[slot.zone] ?? ZONE_META.Staff;
                  return (
                    <tr key={slot.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {slot.slotCode}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <Badge tone={zMeta.badgeTone}>{slot.zone}</Badge>
                          <span className="text-[11px] text-slate-500">{slot.gate}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700 dark:text-slate-200">
                        {slot.occupiedBy ? (
                          <span>{slot.occupiedBy}</span>
                        ) : (
                          <span className="text-slate-400">Available</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                        {slot.passType}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                        {slot.entryTime ? fmtDateTime(slot.entryTime) : '—'}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-xs font-medium">
                        {Number(slot.feeDue) > 0 ? (
                          <span className="text-slate-900 dark:text-slate-100">{fmtCurrency(slot.feeDue)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge tone={STATUS_TONE[slot.status] ?? 'emerald'}>{fmtEnum(slot.status)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {slot.status === 'FREE' && (
                            <>
                              <Button
                                onClick={() => openActionModal(slot, 'OCCUPIED')}
                                className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                              >
                                Check In
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() => openActionModal(slot, 'RESERVED')}
                                className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                              >
                                Reserve
                              </Button>
                            </>
                          )}
                          {slot.status === 'RESERVED' && (
                            <>
                              <Button
                                onClick={() => openActionModal(slot, 'OCCUPIED')}
                                className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                              >
                                Check In
                              </Button>
                              <Button
                                variant="secondary"
                                disabled={updateMut.isPending}
                                onClick={() => updateMut.mutate({ id: slot.id, payload: { status: 'FREE' } })}
                                className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                              >
                                Release
                              </Button>
                            </>
                          )}
                          {slot.status === 'OCCUPIED' && (
                            <Button
                              variant="secondary"
                              disabled={updateMut.isPending}
                              onClick={() => updateMut.mutate({ id: slot.id, payload: { status: 'FREE' } })}
                              className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                            >
                              Release
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add Parking Slot Modal */}
      {newOpen && (
        <QuickModal title="Add Parking Slot" onClose={() => setNewOpen(false)} size="md">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Slot Code</label>
                <Input
                  required
                  value={newForm.slotCode}
                  onChange={(e) => setNewForm((f) => ({ ...f, slotCode: e.target.value }))}
                  placeholder="e.g., ST-06 or AMB-04"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Zone</label>
                <Select value={newForm.zone} onChange={(e) => setNewForm((f) => ({ ...f, zone: e.target.value }))}>
                  {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Initial Status</label>
                <Select value={newForm.status} onChange={(e) => setNewForm((f) => ({ ...f, status: e.target.value }))}>
                  <option value="FREE">Free</option>
                  <option value="OCCUPIED">Occupied</option>
                  <option value="RESERVED">Reserved</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pass Type</label>
                <Select value={newForm.passType} onChange={(e) => setNewForm((f) => ({ ...f, passType: e.target.value }))}>
                  {PASS_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
                </Select>
              </div>
            </div>
            {newForm.status !== 'FREE' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Vehicle Plate / Reserved For</label>
                <Input
                  value={newForm.occupiedBy}
                  onChange={(e) => setNewForm((f) => ({ ...f, occupiedBy: e.target.value }))}
                  placeholder="e.g., Dr. Rahman or DHA-GA-14-8821"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Adding...' : 'Add Slot'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Check In / Reserve Modal */}
      {actionTarget && (
        <QuickModal
          title={`${actionTarget.mode === 'OCCUPIED' ? 'Check In Vehicle' : 'Reserve Slot'} — ${actionTarget.slot.slotCode}`}
          onClose={() => setActionTarget(null)}
          size="md"
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              updateMut.mutate({
                id: actionTarget.slot.id,
                payload: {
                  status: actionTarget.mode,
                  occupiedBy: actionForm.occupiedBy,
                  passType: actionForm.passType,
                  ...(actionTarget.mode === 'OCCUPIED' ? { feeDue: Number(actionForm.feeDue || 0) } : {}),
                },
              });
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {actionTarget.mode === 'OCCUPIED' ? 'Vehicle Plate / Driver Name' : 'Reserved For (Name / Unit)'}
              </label>
              <Input
                required
                value={actionForm.occupiedBy}
                onChange={(e) => setActionForm((f) => ({ ...f, occupiedBy: e.target.value }))}
                placeholder={actionTarget.mode === 'OCCUPIED' ? 'e.g., DHA-METRO-18-2409' : 'e.g., On-Call Surgeon'}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pass Type</label>
                <Select value={actionForm.passType} onChange={(e) => setActionForm((f) => ({ ...f, passType: e.target.value }))}>
                  {PASS_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
                </Select>
              </div>
              {actionTarget.mode === 'OCCUPIED' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Initial Fee (৳)</label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={actionForm.feeDue}
                    onChange={(e) => setActionForm((f) => ({ ...f, feeDue: e.target.value }))}
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setActionTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMut.isPending}>
                {updateMut.isPending ? 'Saving...' : actionTarget.mode === 'OCCUPIED' ? 'Confirm Check In' : 'Confirm Reservation'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
