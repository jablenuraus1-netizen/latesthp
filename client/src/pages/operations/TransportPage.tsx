import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Fuel,
  Navigation,
  Plus,
  Search,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const VEH_TONE: Record<string, 'emerald' | 'blue' | 'amber'> = {
  AVAILABLE: 'emerald',
  IN_USE: 'blue',
  MAINTENANCE: 'amber',
};

export function TransportPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'fleet' | 'trips' | 'fuel'>('fleet');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [vehOpen, setVehOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const [vehForm, setVehForm] = useState({ plateNumber: '', type: 'Supply Van', driverName: '', assignedRoute: '', capacity: '' });
  const [tripForm, setTripForm] = useState({ plateNumber: '', purpose: '', origin: 'Main Campus', destination: '', driverName: '', distanceKm: '15' });
  const [logForm, setLogForm] = useState({ plateNumber: '', entryType: 'FUEL', cost: '', liters: '', odometerKm: '', note: '' });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['ops', 'transport'],
    queryFn: () => apiFetch('/ops/transport'),
  });

  const vehicles: any[] = data?.vehicles ?? [];
  const sortedVehicles = useMemo(() => sortByNameAsc(vehicles, (v) => v.plateNumber || ''), [vehicles]);
  const trips: any[] = data?.trips ?? [];
  const fuelLogs: any[] = data?.fuelLogs ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'transport'] });

  const createVehMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport', { method: 'POST', body: JSON.stringify(vehForm) }),
    onSuccess: () => { invalidate(); setVehOpen(false); toast.success('Vehicle added to fleet.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to add vehicle'),
  });

  const updateVehMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/transport/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Vehicle status updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const createTripMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport/trips', { method: 'POST', body: JSON.stringify(tripForm) }),
    onSuccess: () => { invalidate(); setTripOpen(false); toast.success('Trip logged.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to log trip'),
  });

  const updateTripMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/transport/trips/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Trip updated.'); },
  });

  const createLogMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport/logs', { method: 'POST', body: JSON.stringify(logForm) }),
    onSuccess: () => { invalidate(); setLogOpen(false); toast.success('Fuel / maintenance log saved.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to save log'),
  });

  const q = search.trim().toLowerCase();
  const filteredVehicles = useMemo(() => vehicles.filter((v) => {
    if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
    if (!q) return true;
    return [v.plateNumber, v.type, v.driverName, v.assignedRoute, v.unitCode].filter(Boolean).join(' ').toLowerCase().includes(q);
  }), [vehicles, statusFilter, q]);

  const openTrip = () => {
    setTripForm({ plateNumber: vehicles[0]?.plateNumber ?? '', purpose: '', origin: 'Main Campus', destination: '', driverName: vehicles[0]?.driverName ?? '', distanceKm: '15' });
    setTripOpen(true);
  };

  const openLog = () => {
    setLogForm({ plateNumber: vehicles[0]?.plateNumber ?? '', entryType: 'FUEL', cost: '', liters: '', odometerKm: '', note: '' });
    setLogOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Transport &amp; Fleet</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Non-ambulance hospital fleet: supply vans, staff shuttles, mobile clinics, trip logs, and service alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={openLog} className="whitespace-nowrap shrink-0">
            <Fuel className="h-4 w-4" /> Log Fuel / Service
          </Button>
          <Button variant="secondary" onClick={openTrip} className="whitespace-nowrap shrink-0">
            <Navigation className="h-4 w-4" /> Dispatch Trip
          </Button>
          <Button onClick={() => setVehOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Add Vehicle
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Fleet</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.total ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Non-ambulance units</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Available</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.available ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.inUse ?? 0} currently in use</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Trips</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">{summary.activeTrips ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{trips.length} total logged</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Service Alerts</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.serviceAlerts ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.serviceAlerts ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.maintenance ?? 0} in workshop</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Fuel &amp; Maint. Spend</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {fmtCurrency((summary.totalFuelCost ?? 0) + (summary.totalMaintCost ?? 0))}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Fuel {fmtCurrency(summary.totalFuelCost ?? 0)}</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {([['fleet', `Fleet (${vehicles.length})`], ['trips', `Trip Logs (${trips.length})`], ['fuel', `Fuel & Maint. (${fuelLogs.length})`]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
                tab === k ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'fleet' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search plate, driver..." className="pl-8 py-1.5 text-xs" />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="AVAILABLE">Available</option>
              <option value="IN_USE">In Use</option>
              <option value="MAINTENANCE">Maintenance</option>
            </Select>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading fleet records...</Card>
      ) : tab === 'fleet' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle</th>
                  <th className="text-left px-3.5 py-3 font-medium">Driver &amp; Route</th>
                  <th className="text-left px-3.5 py-3 font-medium">Fuel</th>
                  <th className="text-left px-3.5 py-3 font-medium">Next Service</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 font-mono text-xs">{v.plateNumber}</p>
                      <p className="text-xs text-slate-500">{v.type} · {v.capacity}</p>
                    </td>
                    <td className="px-3.5 py-3 text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{v.driverName}</p>
                      <p className="text-slate-500">{v.assignedRoute}</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={`h-full rounded-full ${v.fuelLevelPct < 40 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${v.fuelLevelPct}%` }} />
                        </div>
                        <span>{v.fuelLevelPct}%</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{v.odometerKm.toLocaleString()} km</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-medium ${v.serviceAlert ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                        {v.serviceAlert && <AlertTriangle className="h-3.5 w-3.5" />}
                        {fmtDateOnly(v.nextServiceDate)}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">Due @ {v.nextServiceDueKm.toLocaleString()} km</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={VEH_TONE[v.status] ?? 'neutral'}>{fmtEnum(v.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right">
                      <Select value={v.status} onChange={(e) => updateVehMut.mutate({ id: v.id, status: e.target.value })} className="w-32 py-1 text-xs inline-block">
                        <option value="AVAILABLE">Available</option>
                        <option value="IN_USE">In Use</option>
                        <option value="MAINTENANCE">Maintenance</option>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'trips' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle &amp; Driver</th>
                  <th className="text-left px-3.5 py-3 font-medium">Purpose &amp; Route</th>
                  <th className="text-left px-3.5 py-3 font-medium">Departure</th>
                  <th className="text-right px-3.5 py-3 font-medium">Distance</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trips.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs">
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{t.plateNumber}</p>
                      <p className="text-slate-500">{t.driverName} · {t.vehicleType}</p>
                    </td>
                    <td className="px-3.5 py-3 text-xs">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{t.purpose}</p>
                      <p className="text-slate-500">{t.origin} → {t.destination}</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums text-slate-600 dark:text-slate-400">{fmtDateTime(t.departureAt)}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right text-xs tabular-nums">{t.distanceKm} km</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={t.status === 'COMPLETED' ? 'emerald' : t.status === 'IN_TRANSIT' ? 'blue' : 'amber'}>{fmtEnum(t.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right">
                      {t.status !== 'COMPLETED' && (
                        <Button variant="secondary" onClick={() => updateTripMut.mutate({ id: t.id, status: 'COMPLETED' })} className="text-xs py-1 px-2.5">
                          Complete
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle</th>
                  <th className="text-left px-3.5 py-3 font-medium">Type</th>
                  <th className="text-left px-3.5 py-3 font-medium">Note</th>
                  <th className="text-right px-3.5 py-3 font-medium">Odometer</th>
                  <th className="text-right px-3.5 py-3 font-medium">Cost</th>
                  <th className="text-left px-3.5 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fuelLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 font-mono text-xs font-semibold whitespace-nowrap">{l.plateNumber}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={l.entryType === 'FUEL' ? 'blue' : 'amber'}>{fmtEnum(l.entryType)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 text-xs text-slate-700 dark:text-slate-300">{l.note}{l.liters ? ` (${l.liters} L)` : ''}</td>
                    <td className="px-3.5 py-3 text-right text-xs tabular-nums whitespace-nowrap">{l.odometerKm.toLocaleString()} km</td>
                    <td className="px-3.5 py-3 text-right text-xs font-semibold tabular-nums whitespace-nowrap">{fmtCurrency(l.cost)}</td>
                    <td className="px-3.5 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">{fmtDateOnly(l.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {vehOpen && (
        <QuickModal title="Register Fleet Vehicle" onClose={() => setVehOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Plate Number</label>
                <Input value={vehForm.plateNumber} onChange={(e) => setVehForm({ ...vehForm, plateNumber: e.target.value })} placeholder="DHA-FLT-207" className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle Type</label>
                <Select value={vehForm.type} onChange={(e) => setVehForm({ ...vehForm, type: e.target.value })} className="mt-1">
                  <option>Linen &amp; Utility Van</option>
                  <option>Mobile Clinic</option>
                  <option>Staff Shuttle</option>
                  <option>Supply Van</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Driver</label>
                <Input value={vehForm.driverName} onChange={(e) => setVehForm({ ...vehForm, driverName: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Capacity</label>
                <Input value={vehForm.capacity} onChange={(e) => setVehForm({ ...vehForm, capacity: e.target.value })} placeholder="e.g. 18 Passengers" className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Primary Route</label>
              <Input value={vehForm.assignedRoute} onChange={(e) => setVehForm({ ...vehForm, assignedRoute: e.target.value })} className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setVehOpen(false)}>Cancel</Button>
              <Button onClick={() => createVehMut.mutate()} disabled={!vehForm.plateNumber.trim()}><Truck className="h-4 w-4" /> Save Vehicle</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {tripOpen && (
        <QuickModal title="Dispatch Fleet Trip" onClose={() => setTripOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle</label>
                <Select value={tripForm.plateNumber} onChange={(e) => setTripForm({ ...tripForm, plateNumber: e.target.value })} className="mt-1">
                  {sortedVehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber} · {v.type}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Driver</label>
                <Input value={tripForm.driverName} onChange={(e) => setTripForm({ ...tripForm, driverName: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Purpose</label>
              <Input value={tripForm.purpose} onChange={(e) => setTripForm({ ...tripForm, purpose: e.target.value })} placeholder="e.g. Diagnostic Annex Sample Transfer" className="mt-1" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Origin</label>
                <Input value={tripForm.origin} onChange={(e) => setTripForm({ ...tripForm, origin: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Destination</label>
                <Input value={tripForm.destination} onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Distance (km)</label>
                <Input type="number" value={tripForm.distanceKm} onChange={(e) => setTripForm({ ...tripForm, distanceKm: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setTripOpen(false)}>Cancel</Button>
              <Button onClick={() => createTripMut.mutate()} disabled={!tripForm.purpose.trim() || !tripForm.destination.trim()}>Dispatch</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {logOpen && (
        <QuickModal title="Log Fuel or Maintenance Entry" onClose={() => setLogOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle</label>
                <Select value={logForm.plateNumber} onChange={(e) => setLogForm({ ...logForm, plateNumber: e.target.value })} className="mt-1">
                  {sortedVehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Entry Type</label>
                <Select value={logForm.entryType} onChange={(e) => setLogForm({ ...logForm, entryType: e.target.value })} className="mt-1">
                  <option value="FUEL">Fuel Refill</option>
                  <option value="MAINTENANCE">Maintenance / Repair</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Cost (৳)</label>
                <Input type="number" step="0.01" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Liters (if fuel)</label>
                <Input type="number" value={logForm.liters} onChange={(e) => setLogForm({ ...logForm, liters: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Odometer (km)</label>
                <Input type="number" value={logForm.odometerKm} onChange={(e) => setLogForm({ ...logForm, odometerKm: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Description</label>
              <Input value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setLogOpen(false)}>Cancel</Button>
              <Button onClick={() => createLogMut.mutate()} disabled={!logForm.cost}>Save Entry</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
