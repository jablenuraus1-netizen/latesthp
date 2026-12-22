#!/usr/bin/env bash
set -euo pipefail

# Hospital Management System (hospital-hms) — Full CRUD Forms Upgrade
# Adds real Create (+ Add), Edit, Delete, and Search to ALL Modules 31–86
# (Specialty Clinical, Clinical Support, Operations & Support, Finance Expansion,
# Quality & Governance, Interop, CRM, Workforce Expansion, Enterprise & DR).
# Uses a single audited Express CRUD dispatcher + reusable typed Form Modal.

PROJECT_DIR="${1:-.}"
if [ ! -f "${PROJECT_DIR}/package.json" ]; then
  echo "Error: Run inside hospital-hms/ or pass path: bash upgrade_crud_forms.bash <path>"
  exit 1
fi
cd "${PROJECT_DIR}"
echo "==> Upgrading Modules 31–86 with full CRUD Forms in $(pwd)"

# ─────────────────────────────────────────────────────────────────────────────
# 1. BACKEND: UNIVERSAL AUDITED CRUD ROUTER (/api/crud/:resource)
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > server/src/routes/crud.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

// Safe allowlist mapping URL resource key -> Prisma delegate name
const MODEL_MAP: Record<string, string> = {
  icuRecords: 'iCURecord',
  ventilatorLogs: 'ventilatorLog',
  nursingCarePlans: 'nursingCarePlan',
  marRecords: 'mARRecord',
  bloodDonors: 'bloodDonor',
  bloodUnits: 'bloodUnit',
  crossmatches: 'crossmatch',
  dialysisSessions: 'dialysisSession',
  chemoProtocols: 'chemoProtocol',
  pregnancyRecords: 'pregnancyRecord',
  antenatalVisits: 'antenatalVisit',
  toothCharts: 'toothChart',
  eyeRecords: 'eyeRecord',
  physioSessions: 'physioSession',
  dietOrders: 'dietOrder',
  endoscopyProcedures: 'endoscopyProcedure',
  cardiologyStudies: 'cardiologyStudy',
  qcSamples: 'qCSample',
  cssdCycles: 'cSSDCycle',
  instrumentSets: 'instrumentSet',
  infectionSurveillance: 'infectionSurveillance',
  biomedicalAssets: 'biomedicalAsset',
  drgCodes: 'dRGCode',
  mortuary: 'mortuary',
  housekeepingTasks: 'housekeepingTask',
  linenInventory: 'linenInventory',
  visitorLogs: 'visitorLog',
  facilityWorkOrders: 'facilityWorkOrder',
  vehicles: 'vehicle',
  cafeteriaMenu: 'cafeteriaMenu',
  parkingSlots: 'parkingSlot',
  budgets: 'budget',
  fixedAssets: 'fixedAsset',
  taxFilings: 'taxFiling',
  payerContracts: 'payerContract',
  qualityIndicators: 'qualityIndicator',
  qualityAudits: 'qualityAudit',
  capas: 'cAPA',
  incidents: 'incident',
  consents: 'consent',
  grievances: 'grievance',
  feedback: 'feedback',
  clinicalAudits: 'clinicalAudit',
  integrationEndpoints: 'integrationEndpoint',
  hl7Messages: 'hL7Message',
  fhirResources: 'fHIRResource',
  mpiMatches: 'mPI_Match',
  documents: 'document',
  deviceFeeds: 'deviceFeed',
  leads: 'lead',
  campaigns: 'campaign',
  referrals: 'referral',
  healthPackages: 'healthPackage',
  recruitments: 'recruitment',
  trainingRecords: 'trainingRecord',
  credentials: 'credential',
  privileges: 'privilege',
  branches: 'branch',
  drDrills: 'disasterRecoveryDrill',
};

const INT_FIELDS = new Set([
  'sofaScore', 'news2Score', 'tidalVolume', 'cycle', 'totalCycles',
  'gravida', 'para', 'gestationWeeks', 'fetalHeartRate', 'toothNumber',
  'parLevel', 'inStock', 'soiled', 'fiscalYear', 'rating', 'npsScore',
  'sampleSize', 'reach', 'vacancies', 'applicants', 'rtoMinutes', 'rpoMinutes',
]);

const FLOAT_FIELDS = new Set([
  'fio2', 'peep', 'ktvValue', 'weightKg', 'iopRight', 'iopLeft',
  'result', 'expected', 'weight', 'price', 'allocated', 'spent',
  'purchaseCost', 'depreciation', 'amount', 'target', 'actual',
  'score', 'compliance', 'confidence',
]);

const BOOL_FIELDS = new Set([
  'indicatorOk', 'isolated', 'available', 'isActive', 'legalHold',
  'verified', 'passed', 'isMain',
]);

const DATE_FIELDS = new Set([
  'dateOfDeath', 'releasedAt', 'nextCalibration', 'expiryDate',
  'lmpDate', 'eddDate', 'lastDonated', 'purchaseDate', 'validFrom',
  'validUntil', 'dueDate', 'closingDate',
]);

function coercePayload(raw: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (['id', 'createdAt', 'updatedAt'].includes(k)) continue;
    if (v === '' || v === undefined) continue;
    if (BOOL_FIELDS.has(k)) out[k] = v === true || v === 'true';
    else if (INT_FIELDS.has(k)) out[k] = Number.parseInt(String(v), 10);
    else if (FLOAT_FIELDS.has(k)) out[k] = Number.parseFloat(String(v));
    else if (DATE_FIELDS.has(k)) out[k] = new Date(String(v));
    else out[k] = v;
  }
  return out;
}

const router = Router();
router.use(authenticate);

function getDelegate(resource: string) {
  const name = MODEL_MAP[resource];
  if (!name) return null;
  return { name, delegate: (prisma as unknown as Record<string, any>)[name] };
}

router.get('/:resource', async (req, res) => {
  const entry = getDelegate(req.params.resource);
  if (!entry) return fail(res, `Unknown resource: ${req.params.resource}`, 404);
  try {
    const rows = await entry.delegate.findMany({ take: 100 });
    return ok(res, rows);
  } catch (err) {
    return fail(res, err instanceof Error ? err.message : 'Failed to list records', 400);
  }
});

router.post('/:resource', async (req: AuthRequest, res) => {
  const entry = getDelegate(req.params.resource);
  if (!entry) return fail(res, `Unknown resource: ${req.params.resource}`, 404);
  try {
    const data = coercePayload(req.body ?? {});
    const created = await entry.delegate.create({ data });
    await writeAudit(req, 'CREATE', entry.name, created.id, null, created);
    return ok(res, created, 201);
  } catch (err) {
    return fail(res, err instanceof Error ? err.message : 'Failed to create record', 400);
  }
});

router.patch('/:resource/:id', async (req: AuthRequest, res) => {
  const entry = getDelegate(req.params.resource);
  if (!entry) return fail(res, `Unknown resource: ${req.params.resource}`, 404);
  try {
    const data = coercePayload(req.body ?? {});
    const before = await entry.delegate.findUnique({ where: { id: req.params.id } });
    if (!before) return fail(res, 'Record not found', 404);
    const updated = await entry.delegate.update({ where: { id: req.params.id }, data });
    await writeAudit(req, 'UPDATE', entry.name, updated.id, before, updated);
    return ok(res, updated);
  } catch (err) {
    return fail(res, err instanceof Error ? err.message : 'Failed to update record', 400);
  }
});

router.delete('/:resource/:id', async (req: AuthRequest, res) => {
  const entry = getDelegate(req.params.resource);
  if (!entry) return fail(res, `Unknown resource: ${req.params.resource}`, 404);
  try {
    const before = await entry.delegate.findUnique({ where: { id: req.params.id } });
    if (!before) return fail(res, 'Record not found', 404);
    await entry.delegate.delete({ where: { id: req.params.id } });
    await writeAudit(req, 'DELETE', entry.name, req.params.id, before, null);
    return ok(res, { deleted: true });
  } catch (err) {
    return fail(res, err instanceof Error ? err.message : 'Failed to delete record', 400);
  }
});

export default router;
EOF

# Register /api/crud in server/src/app.ts if not already present
if ! grep -q "crud.routes" server/src/app.ts; then
  node -e '
    const fs = require("fs");
    let src = fs.readFileSync("server/src/app.ts", "utf8");
    src = src.replace(
      "import enterpriseRoutes from \x27./routes/enterprise.routes\x27;",
      "import enterpriseRoutes from \x27./routes/enterprise.routes\x27;\nimport crudRoutes from \x27./routes/crud.routes\x27;"
    );
    src = src.replace(
      "app.use(\x27/api/enterprise\x27, enterpriseRoutes);",
      "app.use(\x27/api/enterprise\x27, enterpriseRoutes);\napp.use(\x27/api/crud\x27, crudRoutes);"
    );
    fs.writeFileSync("server/src/app.ts", src);
  '
fi

# ─────────────────────────────────────────────────────────────────────────────
# 2. FRONTEND: REUSABLE SCHEMA-DRIVEN CRUD COMPONENT WITH FULL FORM MODAL
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/components/ui/CrudModule.tsx
import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from './Primitives';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea';
  options?: string[];
  required?: boolean;
  defaultValue?: string | number | boolean;
}

export interface CrudResourceConfig {
  key: string;
  label: string;
  fields: FieldDef[];
  pdfAction?: { path: (id: string) => string; filename: (id: string) => string; label: string };
}

function CrudSection({ config }: { config: CrudResourceConfig }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['crud', config.key],
    queryFn: () => apiFetch<Record<string, unknown>[]>(`/crud/${config.key}`),
  });

  const openCreate = () => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      if (f.type === 'checkbox') initial[f.name] = Boolean(f.defaultValue ?? false);
      else initial[f.name] = f.defaultValue !== undefined ? String(f.defaultValue) : '';
    });
    setEditing(null);
    setForm(initial);
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, unknown>) => {
    const initial: Record<string, string | boolean> = {};
    config.fields.forEach((f) => {
      const val = row[f.name];
      if (f.type === 'checkbox') initial[f.name] = Boolean(val);
      else if (f.type === 'date' && typeof val === 'string') initial[f.name] = val.slice(0, 10);
      else initial[f.name] = val !== null && val !== undefined ? String(val) : '';
    });
    setEditing(row);
    setForm(initial);
    setModalOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const path = editing ? `/crud/${config.key}/${String(editing.id)}` : `/crud/${config.key}`;
      const method = editing ? 'PATCH' : 'POST';
      return apiFetch(path, { method, body: JSON.stringify(form) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      toast.success(editing ? `${config.label} updated` : `${config.label} created`);
      setModalOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/crud/${config.key}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['crud', config.key] });
      toast.success('Record deleted');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [rows, search]);

  const cols = config.fields.slice(0, 6);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">{config.label}</h2>
          <Badge tone="emerald">{filtered.length}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <Input
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 py-1.5 w-44 text-xs"
            />
          </div>
          <Button onClick={openCreate} className="py-1.5 px-3 text-xs">
            <Plus className="h-3.5 w-3.5" /> Add New
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-slate-500 py-4">Loading...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
          No records found. Click <strong>+ Add New</strong> to create one.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                {cols.map((c) => <th key={c.name} className="py-2 pr-3">{c.label}</th>)}
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const id = String(row.id ?? '');
                return (
                  <tr key={id} className="border-b border-slate-100 dark:border-slate-800/60">
                    {cols.map((c) => {
                      const val = row[c.name];
                      const text = typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val ?? '—').slice(0, 42);
                      return <td key={c.name} className="py-2 pr-3">{text}</td>;
                    })}
                    <td className="py-1.5 text-right whitespace-nowrap space-x-1">
                      {config.pdfAction && (
                        <Button
                          variant="secondary"
                          className="py-0.5 px-2 text-[11px]"
                          onClick={() => downloadAuthedFile(config.pdfAction!.path(id), config.pdfAction!.filename(id))}
                        >
                          {config.pdfAction.label}
                        </Button>
                      )}
                      <Button variant="ghost" className="py-1 px-1.5" onClick={() => openEdit(row)} title="Edit">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        className="py-1 px-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        onClick={() => { if (window.confirm('Delete this record?')) deleteMut.mutate(id); }}
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold">{editing ? `Edit ${config.label}` : `New ${config.label}`}</h3>
              <Button variant="ghost" className="p-1" onClick={() => setModalOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
            <form
              onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}
              className="space-y-3"
            >
              {config.fields.map((f) => (
                <div key={f.name}>
                  {f.type === 'checkbox' ? (
                    <label className="flex items-center gap-2 text-sm font-medium pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(form[f.name])}
                        onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })}
                        className="accent-emerald-600"
                      />
                      {f.label}
                    </label>
                  ) : (
                    <>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {f.label} {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      {f.type === 'select' ? (
                        <Select
                          required={f.required}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                        >
                          <option value="">Select {f.label}...</option>
                          {(f.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                        </Select>
                      ) : f.type === 'textarea' ? (
                        <textarea
                          required={f.required}
                          rows={3}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      ) : (
                        <Input
                          type={f.type ?? 'text'}
                          step={f.type === 'number' ? 'any' : undefined}
                          required={f.required}
                          value={String(form[f.name] ?? '')}
                          onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={saveMut.isPending}>
                  {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Record'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </Card>
  );
}

export function CrudModulePage({
  title,
  subtitle,
  resources,
}: {
  title: string;
  subtitle: string;
  resources: CrudResourceConfig[];
}) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
      {resources.map((r) => <CrudSection key={r.key} config={r} />)}
    </div>
  );
}
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 3. ROUTE SCHEMA DEFINITIONS FOR ALL MODULES 31–86
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/lib/crudSchemas.ts
import { CrudResourceConfig } from '../components/ui/CrudModule';

export const CRUD_MODULES: Record<string, { title: string; subtitle: string; resources: CrudResourceConfig[] }> = {
  icu: {
    title: 'ICU / Critical Care',
    subtitle: 'SOFA / NEWS2 scoring & ventilator telemetry.',
    resources: [
      { key: 'icuRecords', label: 'ICU Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'sofaScore', label: 'SOFA Score', type: 'number', defaultValue: 0 },
        { name: 'news2Score', label: 'NEWS2 Score', type: 'number', defaultValue: 0 },
        { name: 'notes', label: 'Clinical Notes', type: 'textarea' },
      ]},
      { key: 'ventilatorLogs', label: 'Ventilator Logs', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'mode', label: 'Mode', type: 'select', options: ['AC/VC', 'PSV', 'SIMV', 'CPAP'], required: true },
        { name: 'fio2', label: 'FiO2 (0.21–1.0)', type: 'number', required: true, defaultValue: 0.4 },
        { name: 'peep', label: 'PEEP', type: 'number', required: true, defaultValue: 6 },
        { name: 'tidalVolume', label: 'Tidal Volume (mL)', type: 'number', required: true, defaultValue: 480 },
      ]},
    ],
  },
  nursing: {
    title: 'Nursing Station',
    subtitle: 'Ward care plans & Medication Administration Record (MAR).',
    resources: [
      { key: 'nursingCarePlans', label: 'Care Plans', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'plan', label: 'Care Plan', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'COMPLETED', 'HOLD'], defaultValue: 'ACTIVE' },
      ]},
      { key: 'marRecords', label: 'MAR Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'medication', label: 'Medication', required: true },
        { name: 'dose', label: 'Dose', required: true },
        { name: 'administeredBy', label: 'Administered By' },
      ]},
    ],
  },
  'blood-bank': {
    title: 'Blood Bank & Transfusion',
    subtitle: 'Donor registry, component inventory, and crossmatch logs.',
    resources: [
      { key: 'bloodDonors', label: 'Blood Donors', fields: [
        { name: 'fullName', label: 'Full Name', required: true },
        { name: 'bloodGroup', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'], required: true },
        { name: 'phone', label: 'Phone', required: true },
      ]},
      { key: 'bloodUnits', label: 'Blood Units', fields: [
        { name: 'bagCode', label: 'Bag Code', required: true },
        { name: 'bloodGroup', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'], required: true },
        { name: 'component', label: 'Component', type: 'select', options: ['PRBC', 'FFP', 'PLATELET', 'WHOLE'], required: true },
        { name: 'expiryDate', label: 'Expiry Date', type: 'date', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['AVAILABLE', 'RESERVED', 'TRANSFUSED', 'EXPIRED'], defaultValue: 'AVAILABLE' },
      ]},
    ],
  },
  dialysis: {
    title: 'Dialysis / Renal Care',
    subtitle: 'Machine assignment, zone segregation & Kt/V adequacy.',
    resources: [{ key: 'dialysisSessions', label: 'Dialysis Sessions', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'machineCode', label: 'Machine Code', required: true },
      { name: 'zone', label: 'Zone', type: 'select', options: ['NEGATIVE', 'POSITIVE'], defaultValue: 'NEGATIVE' },
      { name: 'ktvValue', label: 'Kt/V Value', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ]}],
  },
  oncology: {
    title: 'Oncology / Chemotherapy',
    subtitle: 'Protocol regimens, cycle tracking & toxicity grading.',
    resources: [{ key: 'chemoProtocols', label: 'Chemo Protocols', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'regimen', label: 'Regimen', required: true },
      { name: 'cycle', label: 'Current Cycle', type: 'number', defaultValue: 1 },
      { name: 'totalCycles', label: 'Total Cycles', type: 'number', defaultValue: 6 },
      { name: 'toxicity', label: 'Toxicity Grade' },
      { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'COMPLETED', 'HOLD'], defaultValue: 'ACTIVE' },
    ]}],
  },
  maternity: {
    title: 'Maternity / Antenatal',
    subtitle: 'Pregnancy records, antenatal visits & EDD tracking.',
    resources: [
      { key: 'pregnancyRecords', label: 'Pregnancy Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'lmpDate', label: 'LMP Date', type: 'date', required: true },
        { name: 'eddDate', label: 'EDD Date', type: 'date', required: true },
        { name: 'gravida', label: 'Gravida', type: 'number', defaultValue: 1 },
        { name: 'para', label: 'Para', type: 'number', defaultValue: 0 },
      ]},
      { key: 'antenatalVisits', label: 'Antenatal Visits', fields: [
        { name: 'pregnancyRecordId', label: 'Pregnancy Record ID', required: true },
        { name: 'gestationWeeks', label: 'Gestation Weeks', type: 'number', required: true },
        { name: 'weightKg', label: 'Weight (kg)', type: 'number' },
        { name: 'bloodPressure', label: 'Blood Pressure' },
        { name: 'fetalHeartRate', label: 'Fetal HR (bpm)', type: 'number' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ]},
    ],
  },
  dental: {
    title: 'Dental',
    subtitle: 'Universal tooth numbering chart (1–32) & procedures.',
    resources: [{ key: 'toothCharts', label: 'Tooth Chart Entries', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'toothNumber', label: 'Tooth # (1–32)', type: 'number', required: true },
      { name: 'condition', label: 'Condition', required: true },
      { name: 'procedure', label: 'Planned Procedure' },
    ]}],
  },
  ophthalmology: {
    title: 'Ophthalmology',
    subtitle: 'Visual acuity, intraocular pressure & refraction.',
    resources: [{ key: 'eyeRecords', label: 'Eye Records', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'vaRight', label: 'VA Right (e.g. 6/6)' },
      { name: 'vaLeft', label: 'VA Left (e.g. 6/9)' },
      { name: 'iopRight', label: 'IOP Right', type: 'number' },
      { name: 'iopLeft', label: 'IOP Left', type: 'number' },
      { name: 'prescription', label: 'Refraction Rx' },
    ]}],
  },
  physio: {
    title: 'Physiotherapy & Rehab',
    subtitle: 'Treatment plans, sessions & outcomes.',
    resources: [{ key: 'physioSessions', label: 'Physio Sessions', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'therapist', label: 'Therapist' },
      { name: 'plan', label: 'Treatment Plan', required: true },
      { name: 'outcome', label: 'Outcome' },
    ]}],
  },
  dietary: {
    title: 'Dietary & Nutrition',
    subtitle: 'Therapeutic diet orders & SGA/MNA/MUST screening.',
    resources: [{ key: 'dietOrders', label: 'Diet Orders', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'dietType', label: 'Diet Type', required: true },
      { name: 'screening', label: 'Screening Tool', type: 'select', options: ['MUST', 'SGA', 'MNA'] },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ]}],
  },
  endoscopy: {
    title: 'Endoscopy',
    subtitle: 'Scope tracking, procedures & clinical findings.',
    resources: [{ key: 'endoscopyProcedures', label: 'Endoscopy Procedures', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'scopeCode', label: 'Scope Code', required: true },
      { name: 'procedure', label: 'Procedure', required: true },
      { name: 'findings', label: 'Findings', type: 'textarea' },
    ]}],
  },
  cardiology: {
    title: 'Cardiology Diagnostics',
    subtitle: 'ECG, Echo, Stress Test, Holter & Cath Lab studies.',
    resources: [{ key: 'cardiologyStudies', label: 'Cardiology Studies', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'studyType', label: 'Study Type', type: 'select', options: ['ECG', 'ECHO', 'STRESS', 'HOLTER', 'CATH'], required: true },
      { name: 'findings', label: 'Findings', type: 'textarea' },
    ]}],
  },
  'lis-qc': {
    title: 'LIS Analyzer QC',
    subtitle: 'Daily laboratory quality control samples.',
    resources: [{ key: 'qcSamples', label: 'QC Samples', fields: [
      { name: 'analyzer', label: 'Analyzer', required: true },
      { name: 'controlLot', label: 'Control Lot', required: true },
      { name: 'result', label: 'Result', type: 'number', required: true },
      { name: 'expected', label: 'Expected', type: 'number', required: true },
      { name: 'passed', label: 'Passed QC', type: 'checkbox', defaultValue: true },
    ]}],
  },
  cssd: {
    title: 'CSSD Sterilization',
    subtitle: 'Autoclave cycle logs, biological indicators & instrument sets.',
    resources: [
      { key: 'cssdCycles', label: 'Sterilization Cycles', fields: [
        { name: 'cycleNumber', label: 'Cycle Number', required: true },
        { name: 'sterilizer', label: 'Sterilizer', required: true },
        { name: 'indicatorOk', label: 'Indicator Passed', type: 'checkbox', defaultValue: true },
      ], pdfAction: { path: (id) => `/ops/cssd/${id}/pdf`, filename: (id) => `cssd-${id}.pdf`, label: 'Cycle PDF' } },
      { key: 'instrumentSets', label: 'Instrument Sets', fields: [
        { name: 'code', label: 'Set Code', required: true },
        { name: 'name', label: 'Set Name', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['STERILE', 'IN_USE', 'DIRTY'], defaultValue: 'STERILE' },
      ]},
    ],
  },
  ipc: {
    title: 'Infection Control (IPC)',
    subtitle: 'HAI surveillance, isolation flags & notifiable organisms.',
    resources: [{ key: 'infectionSurveillance', label: 'IPC Cases', fields: [
      { name: 'wardName', label: 'Ward Name', required: true },
      { name: 'organism', label: 'Organism', required: true },
      { name: 'isolated', label: 'Patient Isolated', type: 'checkbox', defaultValue: false },
    ]}],
  },
  biomedical: {
    title: 'Biomedical Equipment',
    subtitle: 'Clinical asset register & calibration schedules.',
    resources: [{ key: 'biomedicalAssets', label: 'Biomedical Assets', fields: [
      { name: 'assetCode', label: 'Asset Code', required: true },
      { name: 'name', label: 'Equipment Name', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'nextCalibration', label: 'Next Calibration', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: ['OPERATIONAL', 'MAINTENANCE', 'RETIRED'], defaultValue: 'OPERATIONAL' },
    ]}],
  },
  coding: {
    title: 'Medical Coding & DRG',
    subtitle: 'ICD-10/11 & DRG weights for reimbursement.',
    resources: [{ key: 'drgCodes', label: 'DRG Codes', fields: [
      { name: 'code', label: 'DRG Code', required: true },
      { name: 'description', label: 'Description', required: true },
      { name: 'weight', label: 'Weight', type: 'number', defaultValue: 1 },
    ]}],
  },
  mortuary: {
    title: 'Mortuary Management',
    subtitle: 'Compartment tracking, release workflow & death certificates.',
    resources: [{ key: 'mortuary', label: 'Mortuary Records', fields: [
      { name: 'compartment', label: 'Compartment', required: true },
      { name: 'deceasedName', label: 'Deceased Name', required: true },
      { name: 'dateOfDeath', label: 'Date of Death', type: 'date', required: true },
      { name: 'causeOfDeath', label: 'Cause of Death' },
      { name: 'status', label: 'Status', type: 'select', options: ['OCCUPIED', 'RELEASED'], defaultValue: 'OCCUPIED' },
    ], pdfAction: { path: (id) => `/ops/mortuary/${id}/death-cert`, filename: (id) => `death-cert-${id}.pdf`, label: 'Death Cert' } }],
  },
  housekeeping: {
    title: 'Housekeeping & Sanitation',
    subtitle: 'Zone cleaning schedules & IPC turnaround logs.',
    resources: [{ key: 'housekeepingTasks', label: 'Housekeeping Tasks', fields: [
      { name: 'zone', label: 'Zone', required: true },
      { name: 'taskType', label: 'Task Type', required: true },
      { name: 'assignedTo', label: 'Assigned To' },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'IN_PROGRESS', 'COMPLETED'], defaultValue: 'PENDING' },
    ]}],
  },
  linen: {
    title: 'Laundry & Linen',
    subtitle: 'Par-level management & soiled linen tracking.',
    resources: [{ key: 'linenInventory', label: 'Linen Inventory', fields: [
      { name: 'itemName', label: 'Item Name', required: true },
      { name: 'parLevel', label: 'Par Level', type: 'number', required: true },
      { name: 'inStock', label: 'In Stock', type: 'number', required: true },
      { name: 'soiled', label: 'Soiled', type: 'number', defaultValue: 0 },
    ]}],
  },
  visitors: {
    title: 'Security & Visitors',
    subtitle: 'Visitor check-in/out logs & badge tracking.',
    resources: [{ key: 'visitorLogs', label: 'Visitor Logs', fields: [
      { name: 'visitorName', label: 'Visitor Name', required: true },
      { name: 'badgeNumber', label: 'Badge Number', required: true },
      { name: 'visiting', label: 'Visiting Patient / Ward', required: true },
    ]}],
  },
  facility: {
    title: 'Facility & Infrastructure',
    subtitle: 'HVAC, electrical, plumbing & fire safety work orders.',
    resources: [{ key: 'facilityWorkOrders', label: 'Work Orders', fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ['HVAC', 'PLUMBING', 'ELECTRICAL', 'FIRE'], required: true },
      { name: 'priority', label: 'Priority', type: 'select', options: ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'], defaultValue: 'NORMAL' },
      { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'CLOSED'], defaultValue: 'OPEN' },
    ]}],
  },
  transport: {
    title: 'Transport & Fleet',
    subtitle: 'Non-ambulance vehicles & driver assignments.',
    resources: [{ key: 'vehicles', label: 'Vehicles', fields: [
      { name: 'plateNumber', label: 'Plate Number', required: true },
      { name: 'type', label: 'Vehicle Type', required: true },
      { name: 'driverName', label: 'Driver Name' },
      { name: 'status', label: 'Status', type: 'select', options: ['AVAILABLE', 'IN_USE', 'MAINTENANCE'], defaultValue: 'AVAILABLE' },
    ]}],
  },
  cafeteria: {
    title: 'Cafeteria / Food Services',
    subtitle: 'Patient therapeutic meals & staff POS menu.',
    resources: [{ key: 'cafeteriaMenu', label: 'Menu Items', fields: [
      { name: 'name', label: 'Item Name', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'price', label: 'Price ($)', type: 'number', required: true },
      { name: 'available', label: 'Available', type: 'checkbox', defaultValue: true },
    ]}],
  },
  parking: {
    title: 'Parking Management',
    subtitle: 'Slot allocation across staff & visitor zones.',
    resources: [{ key: 'parkingSlots', label: 'Parking Slots', fields: [
      { name: 'slotCode', label: 'Slot Code', required: true },
      { name: 'zone', label: 'Zone', type: 'select', options: ['Staff', 'Visitor', 'Emergency', 'VIP'], required: true },
      { name: 'occupiedBy', label: 'Occupied By' },
      { name: 'status', label: 'Status', type: 'select', options: ['FREE', 'OCCUPIED', 'RESERVED'], defaultValue: 'FREE' },
    ]}],
  },
  'fixed-assets': {
    title: 'Fixed Assets Management',
    subtitle: 'Asset register, acquisition cost & depreciation.',
    resources: [{ key: 'fixedAssets', label: 'Fixed Assets', fields: [
      { name: 'assetTag', label: 'Asset Tag', required: true },
      { name: 'name', label: 'Asset Name', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'purchaseCost', label: 'Purchase Cost', type: 'number', required: true },
      { name: 'purchaseDate', label: 'Purchase Date', type: 'date', required: true },
      { name: 'depreciation', label: 'Depreciation', type: 'number', defaultValue: 0 },
    ]}],
  },
  'tax-compliance': {
    title: 'e-Invoicing & Tax Compliance',
    subtitle: 'VAT/GST statutory filings & periods.',
    resources: [{ key: 'taxFilings', label: 'Tax Filings', fields: [
      { name: 'period', label: 'Period (e.g. 2026-Q4)', required: true },
      { name: 'taxType', label: 'Tax Type', type: 'select', options: ['VAT', 'GST'], required: true },
      { name: 'amount', label: 'Amount ($)', type: 'number', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'FILED', 'PAID'], defaultValue: 'PENDING' },
    ]}],
  },
  quality: {
    title: 'Quality & Accreditation',
    subtitle: 'NABH/JCI indicators, audits, CAPAs & incidents.',
    resources: [
      { key: 'qualityIndicators', label: 'Quality Indicators', fields: [
        { name: 'name', label: 'Indicator Name', required: true },
        { name: 'target', label: 'Target', type: 'number', required: true },
        { name: 'actual', label: 'Actual', type: 'number', required: true },
        { name: 'unit', label: 'Unit', required: true },
        { name: 'period', label: 'Period', required: true },
      ]},
      { key: 'qualityAudits', label: 'Quality Audits', fields: [
        { name: 'standard', label: 'Standard', type: 'select', options: ['NABH', 'JCI', 'ISO'], required: true },
        { name: 'area', label: 'Area', required: true },
        { name: 'score', label: 'Score (%)', type: 'number', required: true },
        { name: 'findings', label: 'Findings', type: 'textarea' },
      ], pdfAction: { path: (id) => `/enterprise/quality/${id}/pdf`, filename: (id) => `quality-audit-${id}.pdf`, label: 'Audit PDF' } },
      { key: 'capas', label: 'CAPA Tracker', fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'rootCause', label: 'Root Cause', required: true },
        { name: 'actionPlan', label: 'Action Plan', type: 'textarea', required: true },
        { name: 'owner', label: 'Owner' },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'CLOSED'], defaultValue: 'OPEN' },
      ]},
      { key: 'incidents', label: 'Incident Reports', fields: [
        { name: 'type', label: 'Type', required: true },
        { name: 'severity', label: 'Severity', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'SENTINEL'], required: true },
        { name: 'description', label: 'Description', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'INVESTIGATING', 'CLOSED'], defaultValue: 'OPEN' },
      ]},
    ],
  },
  consents: {
    title: 'Consent Management',
    subtitle: 'Procedure, privacy & research consent tracking.',
    resources: [{ key: 'consents', label: 'Consents', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'consentType', label: 'Type', type: 'select', options: ['PROCEDURE', 'DATA_PRIVACY', 'RESEARCH', 'TRANSFUSION'], required: true },
      { name: 'title', label: 'Title', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['GRANTED', 'WITHDRAWN', 'EXPIRED'], defaultValue: 'GRANTED' },
    ]}],
  },
  grievances: {
    title: 'Grievances & Feedback',
    subtitle: 'Patient complaints, SLA status & NPS ratings.',
    resources: [
      { key: 'grievances', label: 'Grievances', fields: [
        { name: 'source', label: 'Source', type: 'select', options: ['WEB', 'QR', 'SMS', 'DESK'], required: true },
        { name: 'category', label: 'Category', required: true },
        { name: 'summary', label: 'Summary', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], defaultValue: 'OPEN' },
      ]},
      { key: 'feedback', label: 'Patient Feedback', fields: [
        { name: 'rating', label: 'Rating (1–5)', type: 'number', required: true },
        { name: 'npsScore', label: 'NPS (0–10)', type: 'number' },
        { name: 'comment', label: 'Comment', type: 'textarea' },
      ]},
    ],
  },
  'clinical-audit': {
    title: 'Clinical Audit & Research',
    subtitle: 'Clinical compliance reviews & outcomes.',
    resources: [{ key: 'clinicalAudits', label: 'Clinical Audits', fields: [
      { name: 'title', label: 'Audit Title', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'sampleSize', label: 'Sample Size', type: 'number', required: true },
      { name: 'compliance', label: 'Compliance (%)', type: 'number', required: true },
    ]}],
  },
  interop: {
    title: 'Integration Engine (HL7 / FHIR)',
    subtitle: 'Endpoints, HL7 v2 messages & FHIR R4 resources.',
    resources: [
      { key: 'integrationEndpoints', label: 'Integration Endpoints', fields: [
        { name: 'name', label: 'Endpoint Name', required: true },
        { name: 'protocol', label: 'Protocol', type: 'select', options: ['HL7_V2', 'FHIR_R4', 'REST'], required: true },
        { name: 'url', label: 'URL / Host', required: true },
        { name: 'isActive', label: 'Active', type: 'checkbox', defaultValue: true },
      ]},
    ],
  },
  crm: {
    title: 'CRM & Campaigns',
    subtitle: 'Leads, referral sources & outreach campaigns.',
    resources: [
      { key: 'leads', label: 'Leads', fields: [
        { name: 'name', label: 'Lead Name', required: true },
        { name: 'phone', label: 'Phone', required: true },
        { name: 'source', label: 'Source', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED'], defaultValue: 'NEW' },
      ]},
      { key: 'campaigns', label: 'Campaigns', fields: [
        { name: 'name', label: 'Campaign Name', required: true },
        { name: 'channel', label: 'Channel', required: true },
        { name: 'reach', label: 'Reach', type: 'number', defaultValue: 0 },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'PAUSED', 'COMPLETED'], defaultValue: 'ACTIVE' },
      ]},
    ],
  },
  referrals: {
    title: 'Referral Management',
    subtitle: 'Inbound & outbound provider referral tracking.',
    resources: [{ key: 'referrals', label: 'Referrals', fields: [
      { name: 'patientId', label: 'Patient ID (optional)' },
      { name: 'direction', label: 'Direction', type: 'select', options: ['INBOUND', 'OUTBOUND'], required: true },
      { name: 'provider', label: 'Referring Provider', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'ACCEPTED', 'COMPLETED'], defaultValue: 'PENDING' },
    ]}],
  },
  'health-packages': {
    title: 'Health Checkup Packages',
    subtitle: 'Bundled wellness & preventive screening plans.',
    resources: [{ key: 'healthPackages', label: 'Health Packages', fields: [
      { name: 'name', label: 'Package Name', required: true },
      { name: 'description', label: 'Included Tests', type: 'textarea' },
      { name: 'price', label: 'Price ($)', type: 'number', required: true },
      { name: 'isActive', label: 'Active', type: 'checkbox', defaultValue: true },
    ]}],
  },
  recruitment: {
    title: 'Recruitment / ATS',
    subtitle: 'Open requisitions, vacancies & applicants.',
    resources: [{ key: 'recruitments', label: 'Job Requisitions', fields: [
      { name: 'jobTitle', label: 'Job Title', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'vacancies', label: 'Vacancies', type: 'number', defaultValue: 1 },
      { name: 'applicants', label: 'Applicants', type: 'number', defaultValue: 0 },
      { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'INTERVIEWING', 'CLOSED'], defaultValue: 'OPEN' },
    ]}],
  },
  training: {
    title: 'Training & Competency',
    subtitle: 'Mandatory certifications & scores.',
    resources: [{ key: 'trainingRecords', label: 'Training Records', fields: [
      { name: 'employeeId', label: 'Employee ID', required: true },
      { name: 'title', label: 'Course Title', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'score', label: 'Score (%)', type: 'number' },
      { name: 'status', label: 'Status', type: 'select', options: ['SCHEDULED', 'COMPLETED', 'EXPIRED'], defaultValue: 'SCHEDULED' },
    ]}],
  },
  credentialing: {
    title: 'Credentialing & Privileging',
    subtitle: 'License verification & clinical privileges.',
    resources: [
      { key: 'credentials', label: 'Credentials', fields: [
        { name: 'employeeId', label: 'Employee ID', required: true },
        { name: 'name', label: 'Credential Name', required: true },
        { name: 'issuer', label: 'Issuer', required: true },
        { name: 'verified', label: 'Verified', type: 'checkbox', defaultValue: true },
      ]},
      { key: 'privileges', label: 'Privileges', fields: [
        { name: 'employeeId', label: 'Employee ID', required: true },
        { name: 'privilege', label: 'Privilege', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'SUSPENDED'], defaultValue: 'ACTIVE' },
      ]},
    ],
  },
  branches: {
    title: 'Multi-Hospital / Multi-Branch',
    subtitle: 'Hospital branch management & tenant isolation.',
    resources: [{ key: 'branches', label: 'Branches', fields: [
      { name: 'code', label: 'Branch Code', required: true },
      { name: 'name', label: 'Branch Name', required: true },
      { name: 'city', label: 'City', required: true },
      { name: 'isMain', label: 'Main Campus', type: 'checkbox', defaultValue: false },
    ]}],
  },
  'disaster-recovery': {
    title: 'Disaster Recovery & Continuity',
    subtitle: 'RTO/RPO drills & failover verification logs.',
    resources: [{ key: 'drDrills', label: 'DR Drills', fields: [
      { name: 'rtoMinutes', label: 'RTO (minutes)', type: 'number', required: true },
      { name: 'rpoMinutes', label: 'RPO (minutes)', type: 'number', required: true },
      { name: 'passed', label: 'Passed Drill', type: 'checkbox', defaultValue: true },
    ]}],
  },
};
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 4. SWAP SpecialtyPage / OperationsPage / EnterprisePage TO USE CrudModule
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/pages/specialty/SpecialtyPage.tsx
import React from 'react';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';

export function SpecialtyPage({ endpoint }: { title: string; endpoint: string; subtitle: string }) {
  const cfg = CRUD_MODULES[endpoint];
  if (!cfg) return <div className="p-6 text-sm text-slate-500">Module config not found: {endpoint}</div>;
  return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
}
EOF

cat << 'EOF' > client/src/pages/operations/OperationsPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';
import { Badge, Card } from '../../components/ui/Primitives';

export function OperationsPage({ title, endpoint, subtitle }: {
  title: string; endpoint: string; subtitle: string; pdfAction?: unknown;
}) {
  const cfg = CRUD_MODULES[endpoint];
  if (cfg) {
    return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
  }
  const { data } = useQuery({ queryKey: ['ops', endpoint], queryFn: () => apiFetch<unknown>(`/ops/${endpoint}`) });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-sm text-slate-500">{subtitle}</p>
      <Card className="p-4 text-xs overflow-x-auto">
        <Badge tone="blue" >Read-Only View</Badge>
        <pre className="mt-3 whitespace-pre-wrap">{JSON.stringify(data, null, 2)}</pre>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/enterprise/EnterprisePage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';
import { Badge, Card } from '../../components/ui/Primitives';

export function EnterprisePage({ title, endpoint, subtitle }: {
  title: string; endpoint: string; subtitle: string; pdfAction?: unknown;
}) {
  const cfg = CRUD_MODULES[endpoint];
  if (cfg) {
    return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
  }
  const { data } = useQuery({ queryKey: ['enterprise', endpoint], queryFn: () => apiFetch<unknown>(`/enterprise/${endpoint}`) });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-sm text-slate-500">{subtitle}</p>
      <Card className="p-4 text-xs overflow-x-auto">
        <Badge tone="blue">Live Summary</Badge>
        <pre className="mt-3 whitespace-pre-wrap">{JSON.stringify(data, null, 2)}</pre>
      </Card>
    </div>
  );
}
EOF

echo "==> FULL CRUD FORMS INSTALLED across Modules 31–86!"
echo "==> Restart 'npm run dev' to load /api/crud/* backend routes and all interactive forms."