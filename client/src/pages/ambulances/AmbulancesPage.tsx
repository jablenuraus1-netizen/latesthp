import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Edit2,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';

export function AmbulancesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [maintTarget, setMaintTarget] = useState<any | null>(null);
  const [dispatchTarget, setDispatchTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({ plateNumber: '', vehicleType: 'ALS', driverName: '', driverPhone: '', paramedicName: '', status: 'AVAILABLE', photoUrl: '' });
  const [tripForm, setTripForm] = useState({ patientName: '', pickup: '', destination: 'Evercare ER Bay-1', eta: '12 mins', paramedic: '' });
  const [maintForm, setMaintForm] = useState({ date: new Date().toISOString().slice(0, 10), type: 'Routine Service', notes: '', cost: '' });

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['ambulances'],
    queryFn: () => apiFetch('/ambulances'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((a: any) => {
      if (typeFilter && a.vehicleType !== typeFilter) return false;
      if (statusFilter && a.status !== statusFilter) return false;
      if (!q) return true;
      return `${a.plateNumber} ${a.driverName ?? ''} ${a.driverPhone ?? ''} ${a.paramedicName ?? ''} ${a.activeTrip?.patientName ?? ''} ${a.activeTrip?.destination ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, search, typeFilter, statusFilter]);

  const kpis = useMemo(() => ({
    total: items.length,
    available: items.filter((a) => a.status === 'AVAILABLE').length,
    dispatched: items.filter((a) => a.status === 'DISPATCHED').length,
    maintenance: items.filter((a) => a.status === 'MAINTENANCE').length,
  }), [items]);

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = { ...form, photoUrl: form.photoUrl.trim() || null };
      return editing
        ? apiFetch(`/ambulances/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/ambulances', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setOpen(false);
      setEditing(null);
      toast.success(editing ? 'Vehicle updated' : 'Ambulance added');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save vehicle'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status, activeTrip }: { id: string; status: string; activeTrip?: any }) =>
      apiFetch(`/ambulances/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, activeTrip }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setDispatchTarget(null);
      toast.success('Dispatch status updated');
    },
    onError: (e: any) => toast.error(e?.message || 'Status update failed'),
  });

  const maintMut = useMutation({
    mutationFn: () =>
      apiFetch(`/ambulances/${maintTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          lastService: maintForm.date,
          maintenanceEntry: {
            date: maintForm.date,
            type: maintForm.type,
            notes: maintForm.notes,
            cost: maintForm.cost ? Number(maintForm.cost) : undefined,
          },
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setMaintForm({ date: new Date().toISOString().slice(0, 10), type: 'Routine Service', notes: '', cost: '' });
      toast.success('Maintenance entry logged');
      setMaintTarget(null);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/ambulances/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ambulances'] });
      setDeleteTarget(null);
      toast.success('Vehicle removed');
    },
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ plateNumber: '', vehicleType: 'ALS', driverName: '', driverPhone: '', paramedicName: '', status: 'AVAILABLE', photoUrl: '' });
    setOpen(true);
  };
  const openEdit = (a: any) => {
    setEditing(a);
    setForm({
      plateNumber: a.plateNumber,
      vehicleType: a.vehicleType,
      driverName: a.driverName ?? '',
      driverPhone: a.driverPhone ?? '',
      paramedicName: a.paramedicName ?? '',
      status: a.status,
      photoUrl: a.photoUrl ?? '',
    });
    setOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Ambulances &amp; Fleet</h1>
          <p className="text-sm text-slate-500">Manage emergency vehicles, active dispatches, crew contacts, and service logs.</p>
        </div>
        <Button type="button" onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Add Ambulance
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Total Fleet</p><p className="text-2xl font-bold mt-1">{kpis.total}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Available</p><p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.available}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Dispatched</p><p className="text-2xl font-bold text-amber-700 mt-1">{kpis.dispatched}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">In Maintenance</p><p className="text-2xl font-bold text-rose-700 mt-1">{kpis.maintenance}</p></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search plate, driver, phone, patient, destination..." className="pl-9" />
          </div>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All Vehicle Types</option>
            {sortByNameAsc(
              [
                { value: 'ALS', label: 'ALS' },
                { value: 'BLS', label: 'BLS' },
                { value: 'ICU', label: 'ICU Mobile' },
                { value: 'NEONATAL', label: 'Neonatal' },
              ],
              (o) => o.label,
            ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {sortByNameAsc(['AVAILABLE', 'DISPATCHED', 'MAINTENANCE'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading fleet...</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5 whitespace-nowrap">Plate #</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Crew &amp; Phone</th>
                  <th className="px-3 py-2.5">Active Dispatch / Trip</th>
                  <th className="px-3 py-2.5">Last Service</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a: any) => (
                  <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                    <td className="px-3 py-3 font-mono font-semibold whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {a.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview({ title: `${a.plateNumber} (${a.vehicleType})`, url: a.photoUrl })}
                            className="shrink-0 rounded-lg overflow-hidden hover:ring-2 hover:ring-teal-500 transition"
                            title="Preview vehicle photo"
                          >
                            <Avatar src={a.photoUrl} name={a.plateNumber} size="sm" shape="rounded" />
                          </button>
                        ) : (
                          <Avatar src={null} name={a.plateNumber} size="sm" shape="rounded" />
                        )}
                        <span>{a.plateNumber}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3"><Badge tone="blue">{a.vehicleType}</Badge></td>
                    <td className="px-3 py-3 text-xs space-y-0.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-white">{a.driverName || 'Unassigned'}</p>
                      {a.driverPhone && (
                        <p className="text-slate-500 inline-flex items-center gap-1"><Phone className="h-3 w-3" />{a.driverPhone}</p>
                      )}
                      {a.paramedicName && <p className="text-slate-400">Paramedic: {a.paramedicName}</p>}
                    </td>
                    <td className="px-3 py-3 text-xs min-w-[200px]">
                      {a.status === 'DISPATCHED' && a.activeTrip ? (
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-2 space-y-0.5">
                          <p className="font-semibold text-amber-900 dark:text-amber-200">
                            Patient: {a.activeTrip.patientName || 'Emergency Pickup'}
                          </p>
                          <p className="text-amber-800 dark:text-amber-300 inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {a.activeTrip.pickup ? `${a.activeTrip.pickup} → ` : ''}{a.activeTrip.destination || 'Hospital ER'}
                          </p>
                          <p className="text-[11px] text-amber-700">
                            Dispatched: {a.activeTrip.dispatchTime ? fmtDateTime(a.activeTrip.dispatchTime) : 'Active'} · ETA: <strong>{a.activeTrip.eta || 'TBD'}</strong>
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">No active trip</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <p>{fmtDateOnly(a.lastService)}</p>
                      <p className="text-[11px] text-slate-400">{fmtPlural((a.maintenanceLog ?? []).length, 'log')}</p>
                    </td>
                    <td className="px-3 py-3 space-y-1.5">
                      <Badge tone={a.status === 'AVAILABLE' ? 'emerald' : a.status === 'DISPATCHED' ? 'amber' : 'rose'}>
                        {fmtEnum(a.status)}
                      </Badge>
                      <div>
                        <select
                          value={a.status}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (next === 'DISPATCHED') {
                              setDispatchTarget(a);
                              setTripForm({ patientName: '', pickup: '', destination: 'Evercare ER Bay-1', eta: '12 mins', paramedic: a.paramedicName ?? '' });
                            } else {
                              statusMut.mutate({ id: a.id, status: next });
                            }
                          }}
                          className="text-xs border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-900"
                        >
                          <option value="AVAILABLE">Available</option>
                          <option value="DISPATCHED">Dispatched</option>
                          <option value="MAINTENANCE">Maintenance</option>
                        </select>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button type="button" variant="secondary" className="px-2 py-1 text-xs" onClick={() => setMaintTarget(a)}>
                          <Wrench className="h-3 w-3" />
                          Logs
                        </Button>
                        <Button type="button" variant="secondary" className="px-2 py-1 text-xs" onClick={() => openEdit(a)}>
                          <Edit2 className="h-3 w-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-2 py-1 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                          onClick={() => setDeleteTarget(a)}
                        >
                          <Trash2 className="h-3 w-3" />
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

      {open && (
        <QuickModal title={editing ? `Edit Ambulance — ${editing.plateNumber}` : 'Add Ambulance'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Plate Number</label><Input required value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value })} placeholder="DHA-AMB-105" /></div>
              <div>
                <label className="block text-xs font-medium mb-1">Vehicle Type</label>
                <Select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                  {sortByNameAsc(
                    [
                      { value: 'ALS', label: 'ALS (Advanced Life Support)' },
                      { value: 'BLS', label: 'BLS (Basic Life Support)' },
                      { value: 'ICU', label: 'ICU Mobile' },
                      { value: 'NEONATAL', label: 'Neonatal' },
                    ],
                    (o) => o.label,
                  ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Driver Name</label><Input value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} /></div>
              <div><label className="block text-xs font-medium mb-1">Driver Phone</label><Input value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} placeholder="+8801711-000000" /></div>
            </div>
            <div><label className="block text-xs font-medium mb-1">Assigned Paramedic</label><Input value={form.paramedicName} onChange={(e) => setForm({ ...form, paramedicName: e.target.value })} /></div>
            <PhotoUploader
              category="ambulances"
              label="Ambulance Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.photoUrl}
              onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Vehicle</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dispatchTarget && (
        <QuickModal title={`Dispatch ${dispatchTarget.plateNumber}`} onClose={() => setDispatchTarget(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              statusMut.mutate({
                id: dispatchTarget.id,
                status: 'DISPATCHED',
                activeTrip: { ...tripForm, dispatchTime: new Date().toISOString() },
              });
            }}
          >
            <div><label className="block text-xs font-medium mb-1">Patient Name</label><Input required value={tripForm.patientName} onChange={(e) => setTripForm({ ...tripForm, patientName: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">Pickup Location</label><Input required value={tripForm.pickup} onChange={(e) => setTripForm({ ...tripForm, pickup: e.target.value })} placeholder="Road / Sector" /></div>
              <div><label className="block text-xs font-medium mb-1">Destination</label><Input required value={tripForm.destination} onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium mb-1">ETA</label><Input value={tripForm.eta} onChange={(e) => setTripForm({ ...tripForm, eta: e.target.value })} placeholder="12 mins" /></div>
              <div><label className="block text-xs font-medium mb-1">Paramedic Onboard</label><Input value={tripForm.paramedic} onChange={(e) => setTripForm({ ...tripForm, paramedic: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDispatchTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={statusMut.isPending}>Confirm Dispatch</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {maintTarget && (
        <QuickModal title={`Maintenance Log — ${maintTarget.plateNumber}`} onClose={() => setMaintTarget(null)} size="lg">
          <div className="space-y-4">
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {(maintTarget.maintenanceLog ?? []).length === 0 ? (
                <p className="text-xs text-slate-400">No service entries logged yet.</p>
              ) : (
                maintTarget.maintenanceLog.map((entry: any, idx: number) => (
                  <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs flex justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{entry.type}</p>
                      <p className="text-slate-500">{entry.notes}</p>
                      <p className="text-slate-400 mt-0.5">{fmtDateOnly(entry.date)}</p>
                    </div>
                    {entry.cost !== undefined && (
                      <span className="font-semibold text-emerald-700 whitespace-nowrap">{fmtCurrency(Number(entry.cost))}</span>
                    )}
                  </div>
                ))
              )}
            </div>
            <form className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3" onSubmit={(e) => { e.preventDefault(); maintMut.mutate(); }}>
              <p className="text-xs font-semibold uppercase text-slate-500">Add Service Entry</p>
              <div className="grid grid-cols-3 gap-2">
                <Input type="date" value={maintForm.date} onChange={(e) => setMaintForm({ ...maintForm, date: e.target.value })} />
                <Select required value={maintForm.type} onChange={(e) => setMaintForm({ ...maintForm, type: e.target.value })}>
                  {sortByNameAsc(['Breakdown Repair', 'Diagnostic Check', 'Equipment Calibration', 'Oxygen Refill', 'Routine Service', 'Tire & Brake Service']).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
                <Input type="number" min={0} placeholder="Cost (৳)" value={maintForm.cost} onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })} />
              </div>
              <Input required placeholder="Work performed / notes" value={maintForm.notes} onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setMaintTarget(null)}>Close</Button>
                <Button type="submit" disabled={maintMut.isPending}>Log Maintenance</Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}

      {deleteTarget && (
        <QuickModal title="Remove Ambulance" onClose={() => setDeleteTarget(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">Permanently remove vehicle <strong>{deleteTarget.plateNumber}</strong> from the fleet?</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button type="button" variant="danger" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate(deleteTarget.id)}>Delete</Button>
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
