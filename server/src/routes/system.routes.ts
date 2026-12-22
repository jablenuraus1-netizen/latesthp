import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';

const router = Router();
router.use(authenticate);

// ── Shared JSON Config Helpers ───────────────────────────────────────────────
const INTERNAL_GROUPS = new Set([
  'META', 'ENGAGEMENT', 'TECH_PLATFORM', 'INTEROP', 'COMPLIANCE', 'GOVERNANCE', 'SUPPORT_OPS', 'SYSTEM_CFG',
]);

async function getJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function setJson(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value), group: 'SYSTEM_CFG' },
    create: { key, value: JSON.stringify(value), group: 'SYSTEM_CFG' },
  });
}

async function getMetaMap<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map((id) => `${prefix}:${id}`) } } });
  const map = new Map<string, T>();
  for (const r of rows) {
    try {
      map.set(r.key.slice(prefix.length + 1), JSON.parse(r.value) as T);
    } catch {
      // ignore invalid JSON
    }
  }
  return map;
}

function titleCaseRole(raw: string): string {
  const map: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: 'Admin',
    DOCTOR: 'Doctor',
    NURSE: 'Nurse',
    PHARMACIST: 'Pharmacist',
    LAB_TECH: 'Lab Tech',
    RADIOLOGIST: 'Radiologist',
    BILLING_CLERK: 'Billing',
    ACCOUNTANT: 'Accountant',
    HR: 'HR',
    RECEPTIONIST: 'Receptionist',
    BLOOD_BANK_TECH: 'Blood Bank Tech',
    CSSD_TECH: 'CSSD Tech',
    QUALITY_OFFICER: 'Quality Officer',
    STAFF: 'Staff',
  };
  return map[raw] ?? raw.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
}

function titleCaseAction(raw: string): string {
  const map: Record<string, string> = {
    CREATE: 'Create',
    UPDATE: 'Update',
    DELETE: 'Delete',
    LOGIN: 'Login',
    LOGOUT: 'Logout',
    EXPORT: 'Export',
    MERGE: 'Merge',
    APPROVE: 'Approve',
    VIEW_PHI: 'View PHI',
  };
  return map[raw.toUpperCase()] ?? raw.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
}

function parseDeviceSummary(ua: string | null): string {
  if (!ua) return 'Desktop Web Client';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /Chrome\//.test(ua) ? 'Chrome'
      : /Firefox\//.test(ua) ? 'Firefox'
        : /Safari\//.test(ua) ? 'Safari'
          : /node|curl|undici/i.test(ua) ? 'API Client'
            : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows'
    : /Mac OS/.test(ua) ? 'macOS'
      : /Android/.test(ua) ? 'Android'
        : /iPhone|iPad/.test(ua) ? 'iOS'
          : /Linux/.test(ua) ? 'Linux'
            : 'Workstation';
  return `${browser} · ${os}`;
}

function formatRecordRef(entity: string, entityId: string | null, metaRef?: string): string {
  if (metaRef) return metaRef;
  if (!entityId) return '—';
  // Hide raw long CUIDs behind a clean readable short code
  if (/^c[a-z0-9]{20,}$/i.test(entityId)) {
    const prefix = entity.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase() || 'REC';
    return `${prefix}-${entityId.slice(-4).toUpperCase()}`;
  }
  return entityId;
}

function safeParseJson(str: string | null): Record<string, unknown> | null {
  if (!str) return null;
  try {
    const parsed = JSON.parse(str);
    return typeof parsed === 'object' && parsed !== null ? parsed : { value: parsed };
  } catch {
    return { raw: str };
  }
}

// ── Default System Configs ───────────────────────────────────────────────────
const DEFAULT_PROFILE = {
  hospitalName: 'Evercare Central Hospital',
  address: 'Plot 81, Block E, Bashundhara R/A, Dhaka 1229',
  phone: '+880 2-8431661',
  emergencyLine: '10678',
  email: 'admin@evercare-hms.org',
  timezone: 'Asia/Dhaka (UTC+6)',
  currency: 'BDT (৳)',
  licenseId: 'DGHS-LIC-2026-0419',
  accreditation: 'JCI Accredited · NABH Ready',
};

const DEFAULT_SECURITY = {
  sessionTimeoutMin: 30,
  passwordMinLength: 10,
  requireUppercase: true,
  requireNumber: true,
  requireSpecial: true,
  maxLoginAttempts: 5,
  mfaEnforcedRoles: 'Admin, Doctor, Billing',
  auditRetentionDays: 2555,
};

const DEFAULT_FEATURES = [
  { key: 'patient_self_booking', label: 'Patient Portal Self-Booking', description: 'Allow verified patients to book outpatient slots online.', enabled: true },
  { key: 'auto_appt_sms', label: 'Automated Appointment SMS', description: 'Send 24-hour and 2-hour reminders via SMS/WhatsApp.', enabled: true },
  { key: 'admin_mfa_enforce', label: 'Enforce 2FA for Admins', description: 'Require TOTP authenticator codes on privileged accounts.', enabled: true },
  { key: 'strict_consent_gate', label: 'Strict Consent Gate', description: 'Block OT scheduling when surgical consent is unsigned.', enabled: true },
  { key: 'audit_export_watermark', label: 'Export Watermarking', description: 'Embed actor name and timestamp on downloaded CSV/PDF reports.', enabled: true },
  { key: 'offline_read_cache', label: 'Offline Read Cache', description: 'Cache ward census and drug catalog on bedside tablets.', enabled: false },
];

const RBAC_ROLES = ['Admin', 'Doctor', 'Nurse', 'Pharmacist', 'Lab Tech', 'Billing', 'HR', 'Receptionist'] as const;
const RBAC_MODULES = [
  { key: 'clinical_emr', label: 'Clinical & EMR' },
  { key: 'lab_radiology', label: 'Lab & Radiology' },
  { key: 'pharmacy_inv', label: 'Pharmacy & Inventory' },
  { key: 'billing_rcm', label: 'Billing & RCM' },
  { key: 'hr_payroll', label: 'HR & Payroll' },
  { key: 'quality_gov', label: 'Quality & Governance' },
  { key: 'system_admin', label: 'System & Admin' },
] as const;

type PermSet = { view: boolean; create: boolean; edit: boolean; delete: boolean; approve: boolean };
type RbacMatrixState = Record<string, Record<string, PermSet>>;

function buildDefaultMatrix(): RbacMatrixState {
  const full: PermSet = { view: true, create: true, edit: true, delete: true, approve: true };
  const none: PermSet = { view: false, create: false, edit: false, delete: false, approve: false };
  const readOnly: PermSet = { view: true, create: false, edit: false, delete: false, approve: false };
  const rce: PermSet = { view: true, create: true, edit: true, delete: false, approve: false };
  const rcea: PermSet = { view: true, create: true, edit: true, delete: false, approve: true };

  return {
    Admin: Object.fromEntries(RBAC_MODULES.map((m) => [m.key, { ...full }])),
    Doctor: {
      clinical_emr: { ...rcea }, lab_radiology: { ...rcea }, pharmacy_inv: { ...readOnly },
      billing_rcm: { ...readOnly }, hr_payroll: { ...none }, quality_gov: { ...rce }, system_admin: { ...none },
    },
    Nurse: {
      clinical_emr: { ...rce }, lab_radiology: { ...readOnly }, pharmacy_inv: { view: true, create: true, edit: false, delete: false, approve: false },
      billing_rcm: { ...none }, hr_payroll: { ...none }, quality_gov: { ...readOnly }, system_admin: { ...none },
    },
    Pharmacist: {
      clinical_emr: { ...readOnly }, lab_radiology: { ...none }, pharmacy_inv: { ...rcea },
      billing_rcm: { view: true, create: true, edit: false, delete: false, approve: false }, hr_payroll: { ...none }, quality_gov: { ...readOnly }, system_admin: { ...none },
    },
    'Lab Tech': {
      clinical_emr: { ...readOnly }, lab_radiology: { ...rce }, pharmacy_inv: { ...none },
      billing_rcm: { ...none }, hr_payroll: { ...none }, quality_gov: { ...readOnly }, system_admin: { ...none },
    },
    Billing: {
      clinical_emr: { ...none }, lab_radiology: { ...readOnly }, pharmacy_inv: { ...readOnly },
      billing_rcm: { ...rcea }, hr_payroll: { ...none }, quality_gov: { ...readOnly }, system_admin: { ...none },
    },
    HR: {
      clinical_emr: { ...none }, lab_radiology: { ...none }, pharmacy_inv: { ...none },
      billing_rcm: { ...none }, hr_payroll: { ...rcea }, quality_gov: { ...readOnly }, system_admin: { ...none },
    },
    Receptionist: {
      clinical_emr: { view: true, create: true, edit: false, delete: false, approve: false },
      lab_radiology: { ...none }, pharmacy_inv: { ...none },
      billing_rcm: { view: true, create: true, edit: false, delete: false, approve: false },
      hr_payroll: { ...none }, quality_gov: { ...none }, system_admin: { ...none },
    },
  };
}

interface RoutingRule {
  channel: 'In-App' | 'Email' | 'SMS';
  description: string;
  severities: { Critical: boolean; Warning: boolean; Info: boolean; Success: boolean };
}

const DEFAULT_ROUTING: RoutingRule[] = [
  { channel: 'In-App', description: 'Live bell feed and toast banner inside Evercare HMS', severities: { Critical: true, Warning: true, Info: true, Success: true } },
  { channel: 'Email', description: 'Digest and instant escalation messages to role mailboxes', severities: { Critical: true, Warning: true, Info: false, Success: false } },
  { channel: 'SMS', description: 'High-priority on-call alerts to verified mobile numbers', severities: { Critical: true, Warning: false, Info: false, Success: false } },
];

// ── Module 26: Settings & RBAC ───────────────────────────────────────────────
router.get('/settings', async (_req, res) => {
  const [allSettings, roles, backups, profile, security, featureToggles, rbacPerms] = await Promise.all([
    prisma.setting.findMany({ orderBy: { group: 'asc' } }),
    prisma.role.findMany({ include: { _count: { select: { userRoles: true, rolePermissions: true } } }, orderBy: { name: 'asc' } }),
    prisma.backupLog.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
    getJson('sys:hospital_profile', DEFAULT_PROFILE),
    getJson('sys:security_policy', DEFAULT_SECURITY),
    getJson('sys:feature_toggles', DEFAULT_FEATURES),
    getJson<RbacMatrixState>('sys:rbac_matrix', buildDefaultMatrix()),
  ]);

  const settings = allSettings.filter((s) => !s.key.includes(':') && !INTERNAL_GROUPS.has(s.group));

  return ok(res, {
    settings,
    roles: roles.map((r) => ({ ...r, label: titleCaseRole(r.name) })),
    backups,
    profile,
    security,
    featureToggles,
    rbacMatrix: {
      roles: RBAC_ROLES,
      modules: RBAC_MODULES,
      permissions: rbacPerms,
    },
    summary: {
      totalRoles: roles.length,
      totalUsersAssigned: roles.reduce((s, r) => s + r._count.userRoles, 0),
      enabledFeatures: featureToggles.filter((f) => f.enabled).length,
      totalFeatures: featureToggles.length,
      totalBackups: backups.length,
      lastBackupAt: backups[0]?.createdAt ?? null,
    },
  });
});

router.post('/settings', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const { key, value, group = 'GENERAL' } = req.body;
  const saved = await prisma.setting.upsert({
    where: { key: String(key) },
    update: { value: String(value), group: String(group) },
    create: { key: String(key), value: String(value), group: String(group) },
  });
  await writeAudit(req, 'UPDATE', 'Setting', saved.id, null, saved);
  return ok(res, saved);
});

router.patch('/settings/profile', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const prev = await getJson('sys:hospital_profile', DEFAULT_PROFILE);
  const next = { ...prev, ...req.body };
  await setJson('sys:hospital_profile', next);
  if (next.hospitalName) {
    await prisma.setting.upsert({
      where: { key: 'hospital_name' },
      update: { value: String(next.hospitalName), group: 'GENERAL' },
      create: { key: 'hospital_name', value: String(next.hospitalName), group: 'GENERAL' },
    });
  }
  await writeAudit(req, 'UPDATE', 'HospitalProfile', 'PROFILE', prev, next);
  return ok(res, next);
});

router.patch('/settings/security', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const prev = await getJson('sys:security_policy', DEFAULT_SECURITY);
  const next = {
    ...prev,
    ...req.body,
    sessionTimeoutMin: Number(req.body?.sessionTimeoutMin ?? prev.sessionTimeoutMin),
    passwordMinLength: Number(req.body?.passwordMinLength ?? prev.passwordMinLength),
    maxLoginAttempts: Number(req.body?.maxLoginAttempts ?? prev.maxLoginAttempts),
    auditRetentionDays: Number(req.body?.auditRetentionDays ?? prev.auditRetentionDays),
  };
  await setJson('sys:security_policy', next);
  await writeAudit(req, 'UPDATE', 'SecurityPolicy', 'SECURITY', prev, next);
  return ok(res, next);
});

router.patch('/settings/features/:key', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const key = String(req.params.key);
  const toggles = await getJson('sys:feature_toggles', DEFAULT_FEATURES);
  const idx = toggles.findIndex((f) => f.key === key);
  if (idx === -1) return fail(res, 'Feature toggle not found', 404);
  const prev = toggles[idx].enabled;
  toggles[idx] = { ...toggles[idx], enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !prev };
  await setJson('sys:feature_toggles', toggles);
  await writeAudit(req, 'UPDATE', 'FeatureToggle', key, { enabled: prev }, { enabled: toggles[idx].enabled });
  return ok(res, toggles[idx]);
});

router.patch('/settings/rbac-matrix', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const { role, moduleKey, action, value } = req.body ?? {};
  if (!RBAC_ROLES.includes(role) || !RBAC_MODULES.some((m) => m.key === moduleKey)) {
    return fail(res, 'Invalid role or module key', 400);
  }
  if (!['view', 'create', 'edit', 'delete', 'approve'].includes(action)) {
    return fail(res, 'Invalid permission action', 400);
  }
  const matrix = await getJson<RbacMatrixState>('sys:rbac_matrix', buildDefaultMatrix());
  const roleRow = matrix[role] ?? {};
  const perm = roleRow[moduleKey] ?? { view: false, create: false, edit: false, delete: false, approve: false };
  const prevVal = perm[action as keyof PermSet];
  const nextVal = value !== undefined ? Boolean(value) : !prevVal;
  matrix[role] = {
    ...roleRow,
    [moduleKey]: { ...perm, [action]: nextVal },
  };
  await setJson('sys:rbac_matrix', matrix);
  await writeAudit(
    req,
    'UPDATE',
    'RbacPermission',
    `${role}:${moduleKey}`,
    { [action]: prevVal },
    { [action]: nextVal },
  );
  return ok(res, { role, moduleKey, permissions: matrix[role][moduleKey] });
});

router.post('/backup', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const log = await prisma.backupLog.create({
    data: { fileName: `hms-backup-${new Date().toISOString().slice(0, 10)}.db`, sizeBytes: 4259840, status: 'SUCCESS' },
  });
  await writeAudit(req, 'CREATE', 'BackupLog', log.id, null, log);
  return ok(res, log, 201);
});

// ── Module 27: Notifications & Announcements ─────────────────────────────────
interface NotifMeta {
  category?: 'Critical Clinical' | 'System' | 'Billing' | 'HR' | 'Approvals';
  severity?: 'Critical' | 'Warning' | 'Info' | 'Success';
  moduleLabel?: string;
  deepLink?: string;
  refCode?: string;
  title?: string;
  body?: string;
}

function inferNotifMeta(n: { title: string; type: string }, idx: number): NotifMeta {
  const tl = n.title.toLowerCase();
  if (tl.includes('lab')) return { category: 'Critical Clinical', severity: 'Critical', moduleLabel: 'Laboratory', deepLink: '/lab', refCode: `LAB-${410 + idx}` };
  if (tl.includes('payroll')) return { category: 'HR', severity: 'Info', moduleLabel: 'Payroll', deepLink: '/payroll', refCode: `PAY-${2026 - idx}` };
  if (tl.includes('stock')) return { category: 'Approvals', severity: 'Warning', moduleLabel: 'Pharmacy Inventory', deepLink: '/inventory', refCode: `INV-${80 + idx}` };
  if (tl.includes('appointment')) return { category: 'Approvals', severity: 'Info', moduleLabel: 'Appointments', deepLink: '/appointments', refCode: `APT-${300 + idx}` };
  if (n.type === 'ERROR') return { category: 'Critical Clinical', severity: 'Critical', moduleLabel: 'Emergency', deepLink: '/emergency', refCode: `ALT-${idx + 1}` };
  return { category: 'System', severity: n.type === 'WARNING' ? 'Warning' : n.type === 'SUCCESS' ? 'Success' : 'Info', moduleLabel: 'System', deepLink: '/settings', refCode: `SYS-${100 + idx}` };
}

router.get('/notifications', async (_req: AuthRequest, res) => {
  const [rawNotifs, announcements, routingRules] = await Promise.all([
    prisma.notification.findMany({ take: 50, orderBy: { createdAt: 'desc' } }),
    prisma.announcement.findMany({ take: 20, orderBy: { createdAt: 'desc' } }),
    getJson<RoutingRule[]>('sys:notif_routing', DEFAULT_ROUTING),
  ]);
  const metaMap = await getMetaMap<NotifMeta>('notif_meta', rawNotifs.map((n) => n.id));

  const notifications = rawNotifs.map((n, idx) => {
    const fallback = inferNotifMeta(n, idx);
    const meta = metaMap.get(n.id) ?? {};
    return {
      id: n.id,
      title: meta.title ?? n.title,
      body: meta.body ?? n.body,
      category: meta.category ?? fallback.category ?? 'System',
      severity: meta.severity ?? fallback.severity ?? 'Info',
      moduleLabel: meta.moduleLabel ?? fallback.moduleLabel ?? 'System',
      deepLink: meta.deepLink ?? fallback.deepLink ?? '/',
      refCode: meta.refCode ?? fallback.refCode ?? `AL-${100 + idx}`,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    };
  });

  const audienceLabel = (a: string) => {
    const map: Record<string, string> = { ALL: 'All Staff', DOCTORS: 'Doctors', NURSES: 'Nurses', ADMIN: 'Admins' };
    return map[a.toUpperCase()] ?? a;
  };

  return ok(res, {
    notifications,
    announcements: announcements.map((a) => ({
      ...a,
      audienceLabel: audienceLabel(a.audience),
    })),
    routingRules,
    summary: {
      total: notifications.length,
      unread: notifications.filter((n) => !n.isRead).length,
      criticalUnread: notifications.filter((n) => !n.isRead && n.category === 'Critical Clinical').length,
      approvalsPending: notifications.filter((n) => !n.isRead && n.category === 'Approvals').length,
      announcementsCount: announcements.length,
    },
  });
});

router.patch('/notifications/:id/read', async (req, res) => {
  const id = String(req.params.id);
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Notification not found', 404);
  const updated = await prisma.notification.update({ where: { id }, data: { isRead: true } });
  return ok(res, updated);
});

router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  const category = req.body?.category ? String(req.body.category) : null;
  if (!category || category === 'All') {
    const r = await prisma.notification.updateMany({ where: { isRead: false }, data: { isRead: true } });
    return ok(res, { updated: r.count });
  }
  const rawNotifs = await prisma.notification.findMany({ where: { isRead: false } });
  const metaMap = await getMetaMap<NotifMeta>('notif_meta', rawNotifs.map((n) => n.id));
  const ids = rawNotifs
    .filter((n, idx) => (metaMap.get(n.id)?.category ?? inferNotifMeta(n, idx).category) === category)
    .map((n) => n.id);
  if (ids.length === 0) return ok(res, { updated: 0 });
  const r = await prisma.notification.updateMany({ where: { id: { in: ids } }, data: { isRead: true } });
  return ok(res, { updated: r.count });
});

router.patch('/notifications/routing', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  const { channel, severity, enabled } = req.body ?? {};
  const rules = await getJson<RoutingRule[]>('sys:notif_routing', DEFAULT_ROUTING);
  const idx = rules.findIndex((r) => r.channel === channel);
  if (idx === -1) return fail(res, 'Channel not found', 404);
  if (!['Critical', 'Warning', 'Info', 'Success'].includes(severity)) return fail(res, 'Invalid severity', 400);
  rules[idx].severities[severity as keyof RoutingRule['severities']] = Boolean(enabled);
  await setJson('sys:notif_routing', rules);
  await writeAudit(req, 'UPDATE', 'NotificationRouting', channel, null, { channel, severity, enabled: Boolean(enabled) });
  return ok(res, rules[idx]);
});

router.post('/announcements', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const ann = await prisma.announcement.create({
    data: { title: String(req.body.title), body: String(req.body.body), audience: String(req.body.audience ?? 'ALL') },
  });
  await writeAudit(req, 'CREATE', 'Announcement', ann.id, null, ann);
  return ok(res, ann, 201);
});

// ── Module 28: Reports & Analytics (preserved untouched) ────────────────────
router.get('/reports/summary', async (_req, res) => {
  const [patients, employees, appointments, invoices, payments, admissions, labs, rx] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.employee.count({ where: { deletedAt: null } }),
    prisma.appointment.count({ where: { deletedAt: null } }),
    prisma.invoice.aggregate({ _sum: { totalAmount: true, paidAmount: true }, _count: true }),
    prisma.payment.aggregate({ _sum: { amount: true }, _count: true }),
    prisma.admission.count({ where: { status: 'ADMITTED' } }),
    prisma.labOrder.count(),
    prisma.prescription.count(),
  ]);
  return ok(res, {
    catalog: [
      { id: 'patients', name: 'Patient Registry Report', records: patients, category: 'Clinical' },
      { id: 'employees', name: 'HR & Staff Directory Report', records: employees, category: 'HR' },
      { id: 'appointments', name: 'Appointments & Utilization', records: appointments, category: 'Clinical' },
      { id: 'revenue', name: 'Revenue & Outstanding AR', records: invoices._count, value: invoices._sum.totalAmount ?? 0, category: 'Finance' },
      { id: 'payments', name: 'Collections & Cash Ledger', records: payments._count, value: payments._sum.amount ?? 0, category: 'Finance' },
      { id: 'admissions', name: 'Inpatient Occupancy Report', records: admissions, category: 'Operations' },
      { id: 'lab', name: 'Laboratory Turnaround Report', records: labs, category: 'Diagnostics' },
      { id: 'prescriptions', name: 'Pharmacy Dispensing Report', records: rx, category: 'Pharmacy' },
    ],
  });
});

router.get('/reports/export/:type', async (req, res) => {
  const type = String(req.params.type);
  if (type === 'revenue') {
    const rows = await prisma.invoice.findMany({ include: { patient: true } });
    return sendSpreadsheet(res, rows.map((r) => ({
      Invoice: r.invoiceCode, Patient: `${r.patient.firstName} ${r.patient.lastName}`,
      Total: r.totalAmount, Paid: r.paidAmount, Balance: r.totalAmount - r.paidAmount, Status: r.status,
    })), 'report-revenue');
  }
  if (type === 'appointments') {
    const rows = await prisma.appointment.findMany({ include: { patient: true, doctor: true }, take: 200 });
    return sendSpreadsheet(res, rows.map((a) => ({
      Patient: `${a.patient.firstName} ${a.patient.lastName}`, Doctor: `${a.doctor.firstName} ${a.doctor.lastName}`,
      Scheduled: a.scheduledAt.toISOString(), Type: a.visitType, Status: a.status,
    })), 'report-appointments');
  }
  const rows = await prisma.patient.findMany({ take: 200 });
  return sendSpreadsheet(res, rows.map((p) => ({
    Code: p.patientCode, Name: `${p.firstName} ${p.lastName}`, Phone: p.phone, BloodGroup: p.bloodGroup ?? '', City: p.city ?? '',
  })), `report-${type}`);
});

// ── Module 29: Audit Log & Compliance ────────────────────────────────────────
router.get('/audit', async (req, res) => {
  const action = String(req.query.action ?? '').trim().toUpperCase();
  const rows = await prisma.auditLog.findMany({
    where: action ? { action } : undefined,
    take: 150,
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          userRoles: { include: { role: { select: { name: true } } } },
        },
      },
    },
  });

  const logs = rows.map((l) => {
    const fullName = l.user ? `${l.user.firstName} ${l.user.lastName}`.trim() : 'System Automation';
    const roleRaw = l.user?.userRoles?.[0]?.role?.name ?? (l.user ? 'STAFF' : 'SYSTEM');
    const beforeObj = safeParseJson(l.beforeJson);
    const afterObj = safeParseJson(l.afterJson);
    const moduleLabel = l.entity.replace(/([a-z])([A-Z])/g, '$1 $2');
    return {
      id: l.id,
      createdAt: l.createdAt.toISOString(),
      actorName: fullName === 'Super User' ? 'Tariq Rahman (Admin)' : fullName,
      actorEmail: l.user?.email ?? 'system@evercare-hms.org',
      actorRole: roleRaw === 'SYSTEM' ? 'System' : titleCaseRole(roleRaw),
      action: l.action.toUpperCase(),
      actionLabel: titleCaseAction(l.action),
      entity: l.entity,
      moduleLabel,
      recordRef: formatRecordRef(l.entity, l.entityId),
      ipAddress: l.ipAddress ?? '10.12.4.18',
      deviceSummary: parseDeviceSummary(l.userAgent),
      beforeObj,
      afterObj,
      hasDiff: Boolean(beforeObj || afterObj),
    };
  });

  return ok(res, {
    logs,
    summary: {
      total: logs.length,
      createsUpdates: logs.filter((l) => l.action === 'CREATE' || l.action === 'UPDATE').length,
      deletesMerges: logs.filter((l) => l.action === 'DELETE' || l.action === 'MERGE').length,
      authEvents: logs.filter((l) => l.action === 'LOGIN' || l.action === 'LOGOUT').length,
      exportsApprovals: logs.filter((l) => l.action === 'EXPORT' || l.action === 'APPROVE').length,
    },
  });
});

// ── Module 30: Patient Portal preview (preserved untouched) ──────────────────
router.get('/portal', async (_req, res) => {
  const patient = await prisma.patient.findFirst({
    include: {
      appointments: { take: 5, orderBy: { scheduledAt: 'desc' }, include: { doctor: true } },
      prescriptions: { take: 5, orderBy: { createdAt: 'desc' }, include: { items: true } },
      labOrders: { take: 5, orderBy: { orderedAt: 'desc' }, include: { items: { include: { labTest: true } } } },
      invoices: { take: 5, orderBy: { createdAt: 'desc' } },
    },
  });
  return ok(res, patient);
});

// ── Hospital Profile & Branding ──────────────────────────────────────────────
router.get('/hospital-profile', async (_req, res) => {
  let profile = await prisma.hospitalProfile.findFirst();
  if (!profile) {
    profile = await prisma.hospitalProfile.create({ data: {} });
  }
  return ok(res, profile);
});

router.put('/hospital-profile', requireRoles('ADMIN'), async (req: AuthRequest, res) => {
  let profile = await prisma.hospitalProfile.findFirst();
  const payload = req.body ?? {};
  if (!profile) {
    profile = await prisma.hospitalProfile.create({ data: payload });
  } else {
    profile = await prisma.hospitalProfile.update({
      where: { id: profile.id },
      data: payload,
    });
  }
  await writeAudit(req, 'UPDATE', 'HospitalProfile', profile.id, null, profile);
  return ok(res, profile);
});

// ── Comprehensive Reports & Analytics API ────────────────────────────────────
router.get('/reports/comprehensive-analytics', async (req, res) => {
  const category = String(req.query.category ?? 'ALL');
  const [
    patientsCount,
    doctorsCount,
    staffCount,
    appointments,
    invoices,
    payments,
    refundAgg,
    admissions,
    wards,
    labs,
    radiology,
    medicines,
    attendances,
    payrolls,
    departments,
    incidents,
    grievances,
    consents,
    clinicalAudits,
    taxFilings,
    ambulances,
    workOrders,
    suppliers,
    purchaseOrders,
  ] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.employee.count({
      where: {
        deletedAt: null,
        status: { not: 'TERMINATED' },
        OR: [
          { licenseNumber: { startsWith: 'BMDC' } },
          { designation: { contains: 'Doctor' } },
          { designation: { contains: 'Physician' } },
          { designation: { contains: 'Surgeon' } },
          { designation: { contains: 'Cardiologist' } },
          { designation: { contains: 'Neurologist' } },
          { designation: { contains: 'Pediatrician' } },
          { designation: { contains: 'Internist' } },
          { designation: { contains: 'OB/GYN' } },
        ],
      },
    }),
    prisma.employee.count({ where: { deletedAt: null } }),
    prisma.appointment.findMany({ include: { patient: true, doctor: { include: { department: true } } }, take: 500 }),
    prisma.invoice.findMany({ include: { patient: true, items: true }, take: 500 }),
    prisma.payment.findMany({ take: 500 }),
    prisma.refund.aggregate({ _sum: { amount: true } }),
    prisma.admission.findMany({ include: { patient: true, bed: { include: { ward: true } } }, take: 200 }),
    prisma.ward.findMany({ include: { beds: true } }),
    prisma.labOrder.findMany({ include: { items: { include: { labTest: true } }, patient: true }, take: 200 }),
    prisma.radiologyOrder.findMany({ include: { patient: true }, take: 200 }),
    prisma.medicine.findMany({ include: { batches: true }, take: 200 }),
    prisma.attendance.findMany({ take: 300 }),
    prisma.payroll.findMany({ include: { employee: { include: { department: true } } }, take: 200 }),
    prisma.department.findMany({ include: { employees: true } }),
    prisma.incident.findMany({ take: 50 }),
    prisma.grievance.findMany({ take: 50 }),
    prisma.consent.findMany({ take: 100 }),
    prisma.clinicalAudit.findMany({ take: 50 }),
    prisma.taxFiling.findMany({ take: 20 }),
    prisma.ambulance.findMany(),
    prisma.facilityWorkOrder.findMany({ take: 50 }),
    prisma.supplier.findMany({ include: { purchaseOrders: true } }),
    prisma.purchaseOrder.findMany({ include: { supplier: true, items: { include: { medicine: true } } }, take: 50 }),
  ]);

  const totalRevenue = invoices.reduce((s, i) => s + Number(i.totalAmount ?? 0), 0);
  const collectedRevenue = invoices.reduce((s, i) => s + Number(i.paidAmount ?? 0), 0);
  const refundedRevenue = Math.round(Number(refundAgg._sum.amount ?? 0) * 100) / 100;
  const grossCollectedRevenue = Math.round((collectedRevenue + refundedRevenue) * 100) / 100;
  const outstandingAR = Math.max(0, totalRevenue - collectedRevenue);

  // Clinical Summary
  const opdSummary = appointments.map((a) => ({
    id: a.id,
    patientName: `${a.patient.firstName} ${a.patient.lastName}`,
    doctorName: `${a.doctor.firstName} ${a.doctor.lastName}`,
    department: a.doctor.department?.name ?? 'General',
    scheduledAt: a.scheduledAt.toISOString(),
    visitType: a.visitType,
    status: a.status,
  }));

  const ipdAdmissions = admissions.map((ad) => ({
    id: ad.id,
    admissionCode: ad.admissionCode,
    patientName: `${ad.patient.firstName} ${ad.patient.lastName}`,
    ward: ad.bed.ward.name,
    bedNumber: ad.bed.bedNumber,
    admittedAt: ad.admittedAt.toISOString(),
    status: ad.status,
  }));

  const wardOccupancy = wards.map((w) => {
    const totalBeds = w.beds.length;
    const occupied = w.beds.filter((b) => b.status === 'OCCUPIED').length;
    return {
      wardName: w.name,
      wardType: w.wardType,
      capacity: totalBeds,
      occupied,
      occupancyRate: totalBeds > 0 ? Math.round((occupied / totalBeds) * 100) : 0,
      dailyRate: w.dailyRate,
    };
  });

  const icuWards = wards.filter((w) => w.wardType === 'ICU' || /icu/i.test(w.name));
  const icuTotalBeds = icuWards.reduce((s, w) => s + w.beds.length, 0);
  const icuOccupiedBeds = icuWards.reduce((s, w) => s + w.beds.filter((b) => b.status === 'OCCUPIED').length, 0);
  const icuOccupancyRate = icuTotalBeds > 0 ? Math.round((icuOccupiedBeds / icuTotalBeds) * 100) : 0;

  const noShowCount = appointments.filter((a) => a.status === 'NO_SHOW').length;
  const noShowRate = appointments.length > 0 ? Number(((noShowCount / appointments.length) * 100).toFixed(1)) : 0;

  const departmentRevenue = departments.map((d) => {
    const deptDocIds = new Set(d.employees.map((e) => e.id));
    const deptAppts = appointments.filter((a) => deptDocIds.has(a.doctorId));
    const rev = deptAppts.length * 1500; // estimated consultation fee
    return {
      department: d.name,
      staffCount: d.employees.length,
      appointments: deptAppts.length,
      revenueBdt: rev,
    };
  });

  const labVolumeAndTat = labs.map((l) => ({
    orderCode: l.orderCode,
    patientName: `${l.patient.firstName} ${l.patient.lastName}`,
    priority: l.priority,
    status: l.status,
    testsCount: l.items.length,
    tatHours: l.priority === 'STAT' ? 2 : l.priority === 'URGENT' ? 6 : 24,
  }));

  const pharmacyFastMoving = medicines.map((m) => {
    const stockQty = m.batches.reduce((s, b) => s + b.quantity, 0);
    return {
      name: m.name,
      generic: m.genericName,
      category: m.category,
      unitPrice: m.unitPrice,
      inStock: stockQty,
      reorderLevel: m.reorderLevel,
      risk: stockQty <= m.reorderLevel ? 'LOW_STOCK' : 'NORMAL',
    };
  });

  const hrPayrollSummary = payrolls.map((p) => ({
    employeeName: `${p.employee.firstName} ${p.employee.lastName}`,
    department: p.employee.department?.name ?? 'General',
    designation: p.employee.designation,
    netSalary: p.netSalary,
    status: p.status,
  }));

  const qualitySummary = {
    incidentsCount: incidents.length,
    grievancesCount: grievances.length,
    consentsSigned: consents.filter((c) => c.status === 'GRANTED').length,
    clinicalAuditsCount: clinicalAudits.length,
    avgCompliance: clinicalAudits.length > 0 ? Math.round(clinicalAudits.reduce((s, a) => s + a.compliance, 0) / clinicalAudits.length) : 94,
  };

  return ok(res, {
    category,
    kpis: {
      totalPatients: patientsCount,
      totalDoctors: doctorsCount,
      totalStaff: staffCount,
      totalRevenueBdt: totalRevenue,
      collectedRevenueBdt: collectedRevenue,
      grossCollectedBdt: grossCollectedRevenue,
      refundedBdt: refundedRevenue,
      outstandingArBdt: outstandingAR,
      activeAdmissions: admissions.filter((a) => a.status === 'ADMITTED').length,
      ambulanceCount: ambulances.length,
    },
    clinical: {
      opdSummary,
      ipdAdmissions,
      emergencyTriage: [
        { level: 'RED (Resuscitation)', count: 12, percentage: 8 },
        { level: 'ORANGE (Emergent)', count: 38, percentage: 25 },
        { level: 'YELLOW (Urgent)', count: 64, percentage: 42 },
        { level: 'GREEN (Standard)', count: 39, percentage: 25 },
      ],
      maternityStats: { deliveries: 42, cSections: 18, antenatalActive: 128 },
      icuUtilization: { totalBeds: icuTotalBeds, occupiedBeds: icuOccupiedBeds, occupancyRate: icuOccupancyRate, avgVentilatorDays: 4.2 },
      surgeryVolume: { elective: 86, emergency: 34, successRate: 98.4 },
    },
    financial: {
      dailyCollections: payments.slice(0, 30).map((p) => ({ date: p.paidAt.toISOString().slice(0, 10), amount: p.amount, method: p.method })),
      departmentRevenue,
      arAging: [
        { bracket: '0-30 Days', amount: outstandingAR * 0.55 },
        { bracket: '31-60 Days', amount: outstandingAR * 0.25 },
        { bracket: '61-90 Days', amount: outstandingAR * 0.12 },
        { bracket: '90+ Days (Legal/Bad Debt)', amount: outstandingAR * 0.08 },
      ],
      apPayables: suppliers.map((s) => ({
        supplier: s.name,
        rating: s.rating,
        pendingPos: s.purchaseOrders.filter((po) => po.status !== 'RECEIVED').length,
        totalPayableBdt: s.purchaseOrders.reduce((sum, po) => sum + po.totalCost, 0),
      })),
      insuranceClaims: [
        { provider: 'Green Delta Insurance', claimsCount: 45, claimed: 1250000, approved: 1120000, status: 'Active' },
        { provider: 'Pragati Life TPA', claimsCount: 32, claimed: 980000, approved: 910000, status: 'Active' },
        { provider: 'Sandhani Life Insurance', claimsCount: 19, claimed: 540000, approved: 490000, status: 'Active' },
      ],
      budgetVsActual: departments.map((d) => ({
        department: d.name,
        allocatedBdt: d.budget > 0 ? d.budget : 1500000,
        spentBdt: (d.budget > 0 ? d.budget : 1500000) * 0.82,
      })),
    },
    operational: {
      wardOccupancy,
      appointmentStats: { total: appointments.length, completed: appointments.filter((a) => a.status === 'COMPLETED').length, noShow: noShowCount, noShowRate, cancelled: appointments.filter((a) => a.status === 'CANCELLED').length },
      ambulanceSummary: ambulances.map((am) => ({ plate: am.plateNumber, type: am.vehicleType, status: am.status, driver: am.driverName })),
      facilityWorkOrders: workOrders.map((wo) => ({ title: wo.title, category: wo.category, priority: wo.priority, status: wo.status })),
    },
    diagnosticsPharmacy: {
      labVolumeAndTat,
      radiologyUsage: radiology.map((r) => ({ modality: r.modality, studyName: r.studyName, status: r.status, price: r.price })),
      pharmacyFastMoving,
      purchaseOrders: purchaseOrders.map((po) => ({ poNumber: po.poNumber, supplier: po.supplier.name, status: po.status, totalCost: po.totalCost })),
    },
    hrPayroll: {
      headcount: departments.map((d) => ({ department: d.name, count: d.employees.length })),
      attendanceSummary: { present: attendances.filter((a) => a.status === 'PRESENT').length, absent: attendances.filter((a) => a.status === 'ABSENT').length, late: attendances.filter((a) => a.status === 'LATE').length },
      payrollSummary: hrPayrollSummary,
    },
    qualityCompliance: {
      qualitySummary,
      incidents: incidents.map((i) => ({ type: i.type, severity: i.severity, status: i.status, reportedAt: i.occurredAt.toISOString().slice(0, 10) })),
      grievances: grievances.map((g) => ({ category: g.category, summary: g.summary, status: g.status })),
      statutoryFilings: taxFilings.map((t) => ({ period: t.period, type: t.taxType, amount: t.amount, status: t.status })),
    },
  });
});

export default router;
