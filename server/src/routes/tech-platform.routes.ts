import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

export const techPlatformRouter = Router();

// ── Shared Setting Metadata Helpers ──────────────────────────────────────────
async function getSettingJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function setSettingJson(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'TECH_PLATFORM' },
  });
}

// ── 1. MOBILE APPS / PWA ─────────────────────────────────────────────────────
interface PwaAppItem {
  id: string;
  name: string;
  audience: string;
  platform: string;
  version: string;
  buildNumber: string;
  status: 'Operational' | 'Degraded' | 'Maintenance';
  activeDevices: number;
  offlineCachePct: number;
  cachedRecords: string;
  offlineSync: 'Enabled' | 'Cache Only';
  pushSent24h: number;
  pushDelivered24h: number;
  pushFailed24h: number;
  lastSyncAt: string;
  releaseChannel: 'Production' | 'Canary' | 'Beta';
}

interface FeatureFlagItem {
  key: string;
  label: string;
  appScope: string;
  description: string;
  enabled: boolean;
  updatedAt: string;
}

const DEFAULT_PWA_APPS: PwaAppItem[] = [
  {
    id: 'pwa-patient',
    name: 'Patient App',
    audience: 'Patients & Families',
    platform: 'iOS · Android · Web PWA',
    version: 'v2.4.1',
    buildNumber: '2418',
    status: 'Operational',
    activeDevices: 1284,
    offlineCachePct: 92,
    cachedRecords: 'Appointments, Rx & Discharge PDFs',
    offlineSync: 'Cache Only',
    pushSent24h: 842,
    pushDelivered24h: 826,
    pushFailed24h: 16,
    lastSyncAt: new Date(Date.now() - 4 * 60000).toISOString(),
    releaseChannel: 'Production',
  },
  {
    id: 'pwa-doctor',
    name: 'Doctor Rounding App',
    audience: 'Physicians & Consultants',
    platform: 'iPadOS · Android · Web PWA',
    version: 'v3.1.0',
    buildNumber: '3104',
    status: 'Operational',
    activeDevices: 64,
    offlineCachePct: 98,
    cachedRecords: 'Inpatient Census, Labs & CPOE Drafts',
    offlineSync: 'Enabled',
    pushSent24h: 214,
    pushDelivered24h: 211,
    pushFailed24h: 3,
    lastSyncAt: new Date(Date.now() - 90 * 1000).toISOString(),
    releaseChannel: 'Production',
  },
  {
    id: 'pwa-nurse',
    name: 'Nursing Bedside PWA',
    audience: 'Ward & ICU Nurses',
    platform: 'Handheld Scanner · Tablet PWA',
    version: 'v2.9.2',
    buildNumber: '2921',
    status: 'Operational',
    activeDevices: 118,
    offlineCachePct: 99,
    cachedRecords: 'MAR Schedule, Vitals Queue & Barcode Lists',
    offlineSync: 'Enabled',
    pushSent24h: 496,
    pushDelivered24h: 484,
    pushFailed24h: 12,
    lastSyncAt: new Date(Date.now() - 60 * 1000).toISOString(),
    releaseChannel: 'Canary',
  },
];

const DEFAULT_FEATURE_FLAGS: FeatureFlagItem[] = [
  { key: 'biometric_login', label: 'Biometric Sign-In', appScope: 'All Apps', description: 'Face ID / fingerprint quick unlock on managed devices.', enabled: true, updatedAt: new Date(Date.now() - 3 * 86400000).toISOString() },
  { key: 'offline_mar_queue', label: 'Offline MAR Queue', appScope: 'Nursing Bedside PWA', description: 'Allow bedside medication charting during brief Wi-Fi drops with auto-replay.', enabled: true, updatedAt: new Date(Date.now() - 2 * 86400000).toISOString() },
  { key: 'critical_lab_push', label: 'Critical Lab Push Alerts', appScope: 'Doctor Rounding App', description: 'Immediate high-priority push notification for panic-range lab values.', enabled: true, updatedAt: new Date(Date.now() - 86400000).toISOString() },
  { key: 'barcode_specimen_scan', label: 'Barcode Specimen Scan', appScope: 'Nursing Bedside PWA', description: 'Camera-based two-identifier verification before blood draw.', enabled: true, updatedAt: new Date(Date.now() - 5 * 86400000).toISOString() },
  { key: 'patient_self_checkin', label: 'Mobile Self Check-In', appScope: 'Patient App', description: 'QR arrival check-in for outpatient clinic visits within 2 hours.', enabled: false, updatedAt: new Date(Date.now() - 4 * 86400000).toISOString() },
  { key: 'ambient_round_notes', label: 'Voice Rounding Notes', appScope: 'Doctor Rounding App', description: 'Hands-free structured note capture during morning ward rounds (beta).', enabled: false, updatedAt: new Date(Date.now() - 7 * 86400000).toISOString() },
];

techPlatformRouter.get('/mobile-pwa', async (_req, res) => {
  const [apps, flags] = await Promise.all([
    getSettingJson<PwaAppItem[]>('tech:pwa_apps', DEFAULT_PWA_APPS),
    getSettingJson<FeatureFlagItem[]>('tech:pwa_flags', DEFAULT_FEATURE_FLAGS),
  ]);

  const totalDevices = apps.reduce((s, a) => s + a.activeDevices, 0);
  const avgCache = apps.length > 0 ? Math.round(apps.reduce((s, a) => s + a.offlineCachePct, 0) / apps.length) : 0;
  const totalSent = apps.reduce((s, a) => s + a.pushSent24h, 0);
  const totalDelivered = apps.reduce((s, a) => s + a.pushDelivered24h, 0);
  const totalFailed = apps.reduce((s, a) => s + a.pushFailed24h, 0);
  const pushDeliveryRate = totalSent > 0 ? Math.round((totalDelivered / totalSent) * 1000) / 10 : 0;

  return ok(res, {
    apps,
    flags,
    summary: {
      totalApps: apps.length,
      operationalApps: apps.filter((a) => a.status === 'Operational').length,
      totalDevices,
      avgOfflineCachePct: avgCache,
      pushSent24h: totalSent,
      pushDelivered24h: totalDelivered,
      pushFailed24h: totalFailed,
      pushDeliveryRate,
      enabledFlags: flags.filter((f) => f.enabled).length,
      totalFlags: flags.length,
    },
  });
});

techPlatformRouter.patch('/mobile-pwa/flags/:key', async (req: AuthRequest, res) => {
  const key = String(req.params.key);
  const flags = await getSettingJson<FeatureFlagItem[]>('tech:pwa_flags', DEFAULT_FEATURE_FLAGS);
  const idx = flags.findIndex((f) => f.key === key);
  if (idx === -1) return fail(res, 'Feature flag not found', 404);
  const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !flags[idx].enabled;
  flags[idx] = { ...flags[idx], enabled, updatedAt: new Date().toISOString() };
  await setSettingJson('tech:pwa_flags', flags);
  await writeAudit(req, 'UPDATE', 'FeatureFlag', key, { enabled: !enabled }, { enabled });
  return ok(res, flags[idx]);
});

techPlatformRouter.patch('/mobile-pwa/apps/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const apps = await getSettingJson<PwaAppItem[]>('tech:pwa_apps', DEFAULT_PWA_APPS);
  const idx = apps.findIndex((a) => a.id === id);
  if (idx === -1) return fail(res, 'App record not found', 404);
  const b = req.body ?? {};
  apps[idx] = {
    ...apps[idx],
    ...(b.status && ['Operational', 'Degraded', 'Maintenance'].includes(b.status) ? { status: b.status } : {}),
    ...(b.releaseChannel && ['Production', 'Canary', 'Beta'].includes(b.releaseChannel) ? { releaseChannel: b.releaseChannel } : {}),
    lastSyncAt: new Date().toISOString(),
  };
  await setSettingJson('tech:pwa_apps', apps);
  await writeAudit(req, 'UPDATE', 'PwaApp', id, null, apps[idx]);
  return ok(res, apps[idx]);
});

// ── 2. AI & ANALYTICS PLATFORM ───────────────────────────────────────────────
interface AiAlertItem {
  id: string;
  modelName: string;
  patientName: string;
  patientCode: string;
  department: string;
  riskScore: number;
  severity: 'High' | 'Moderate' | 'Low';
  rationale: string;
  recommendation: string;
  status: 'Open' | 'Reviewed' | 'Dismissed';
  detectedAt: string;
}

techPlatformRouter.get('/ai-platform', async (_req, res) => {
  const [totalAppts, noShows, erHigh, patients, savedAlerts] = await Promise.all([
    prisma.appointment.count(),
    prisma.appointment.count({ where: { status: 'NO_SHOW' } }),
    prisma.emergencyCase.count({ where: { triageLevel: { in: ['RED', 'ORANGE'] } } }),
    prisma.patient.findMany({ where: { deletedAt: null }, take: 8, orderBy: { createdAt: 'asc' }, select: { firstName: true, lastName: true, patientCode: true } }),
    getSettingJson<AiAlertItem[] | null>('tech:ai_alerts', null),
  ]);

  const noShowRate = totalAppts > 0 ? Math.round((noShows / totalAppts) * 1000) / 10 : 8.4;

  const models = [
    {
      id: 'mdl-readmit',
      name: '30-Day Readmission Risk',
      category: 'Care Transitions',
      version: 'v2.3',
      accuracyPct: 86.4,
      auc: 0.89,
      precisionPct: 81.2,
      driftStatus: 'Stable',
      confidencePct: 91,
      predictions24h: 148,
      lastCalibrated: '2026-12-10',
      cohortSize: 18420,
      liveSignal: '3 high-risk discharges flagged',
    },
    {
      id: 'mdl-icu',
      name: 'ICU Deterioration',
      category: 'Critical Care',
      version: 'v3.0',
      accuracyPct: 91.2,
      auc: 0.94,
      precisionPct: 87.5,
      driftStatus: 'Stable',
      confidencePct: 95,
      predictions24h: 412,
      lastCalibrated: '2026-12-14',
      cohortSize: 12950,
      liveSignal: `${erHigh} high-acuity ${erHigh === 1 ? 'case' : 'cases'} active`,
    },
    {
      id: 'mdl-noshow',
      name: 'No-Show Prediction',
      category: 'Outpatient Access',
      version: 'v1.8',
      accuracyPct: 82.6,
      auc: 0.85,
      precisionPct: 78.4,
      driftStatus: 'Mild Drift',
      confidencePct: 84,
      predictions24h: 265,
      lastCalibrated: '2026-11-28',
      cohortSize: 42100,
      liveSignal: `${noShowRate}% historical no-show rate`,
    },
    {
      id: 'mdl-bed',
      name: 'Bed Demand Forecast',
      category: 'Capacity Planning',
      version: 'v2.1',
      accuracyPct: 88.9,
      auc: 0.91,
      precisionPct: 85.0,
      driftStatus: 'Retraining Queued',
      confidencePct: 87,
      predictions24h: 24,
      lastCalibrated: '2026-11-18',
      cohortSize: 9640,
      liveSignal: 'Peak occupancy projected +6% Fri',
    },
  ];

  const p = (idx: number, fallbackName: string, fallbackCode: string) => {
    const row = patients[idx];
    return row ? { name: `${row.firstName} ${row.lastName}`, code: row.patientCode } : { name: fallbackName, code: fallbackCode };
  };

  let alerts = savedAlerts;
  if (!alerts) {
    const p0 = p(0, 'Amina Islam', 'PAT-0001');
    const p1 = p(1, 'Rohan Das', 'PAT-0002');
    const p2 = p(2, 'Farhana Akter', 'PAT-0003');
    const p3 = p(3, 'Imran Ahmed', 'PAT-0004');
    const p4 = p(4, 'Zoya Chowdhury', 'PAT-0005');
    alerts = [
      {
        id: 'ai-al-1',
        modelName: 'ICU Deterioration',
        patientName: p0.name,
        patientCode: p0.code,
        department: 'Critical Care (ICU)',
        riskScore: 87,
        severity: 'High',
        rationale: 'Rising lactate trend + heart rate variability drop over 4 hours.',
        recommendation: 'Request bedside physician review and repeat ABG within 30 min.',
        status: 'Open',
        detectedAt: new Date(Date.now() - 18 * 60000).toISOString(),
      },
      {
        id: 'ai-al-2',
        modelName: '30-Day Readmission Risk',
        patientName: p1.name,
        patientCode: p1.code,
        department: 'Cardiology',
        riskScore: 76,
        severity: 'High',
        rationale: 'Prior HF admission within 60 days and pending medication reconciliation.',
        recommendation: 'Schedule 7-day telehealth follow-up and pharmacy counseling.',
        status: 'Open',
        detectedAt: new Date(Date.now() - 52 * 60000).toISOString(),
      },
      {
        id: 'ai-al-3',
        modelName: 'No-Show Prediction',
        patientName: p2.name,
        patientCode: p2.code,
        department: 'Outpatient Clinic',
        riskScore: 68,
        severity: 'Moderate',
        rationale: '2 prior rescheduled morning visits and unconfirmed SMS reminder.',
        recommendation: 'Place automated confirmation call or offer afternoon slot.',
        status: 'Reviewed',
        detectedAt: new Date(Date.now() - 135 * 60000).toISOString(),
      },
      {
        id: 'ai-al-4',
        modelName: '30-Day Readmission Risk',
        patientName: p3.name,
        patientCode: p3.code,
        department: 'Internal Medicine',
        riskScore: 54,
        severity: 'Moderate',
        rationale: 'Elevated HbA1c with missed outpatient nutrition consult.',
        recommendation: 'Attach diabetes self-care guide to discharge packet.',
        status: 'Open',
        detectedAt: new Date(Date.now() - 210 * 60000).toISOString(),
      },
      {
        id: 'ai-al-5',
        modelName: 'ICU Deterioration',
        patientName: p4.name,
        patientCode: p4.code,
        department: 'Emergency Medicine',
        riskScore: 41,
        severity: 'Low',
        rationale: 'Transient SpO2 dip during transfer; returned to 97% on room air.',
        recommendation: 'Continue standard hourly vitals observation.',
        status: 'Dismissed',
        detectedAt: new Date(Date.now() - 320 * 60000).toISOString(),
      },
    ];
    await setSettingJson('tech:ai_alerts', alerts);
  }

  const avgAccuracy = Math.round((models.reduce((s, m) => s + m.accuracyPct, 0) / models.length) * 10) / 10;
  const avgAuc = Math.round((models.reduce((s, m) => s + m.auc, 0) / models.length) * 100) / 100;

  return ok(res, {
    models,
    alerts,
    chartData: models.map((m) => ({
      name: m.name.replace(' Prediction', '').replace(' Risk', '').replace(' Forecast', ''),
      accuracy: m.accuracyPct,
      aucPct: Math.round(m.auc * 1000) / 10,
      confidence: m.confidencePct,
    })),
    summary: {
      activeModels: models.length,
      avgAccuracyPct: avgAccuracy,
      avgAuc,
      driftWatchCount: models.filter((m) => m.driftStatus !== 'Stable').length,
      predictions24h: models.reduce((s, m) => s + m.predictions24h, 0),
      openAlerts: alerts.filter((a) => a.status === 'Open').length,
      highRiskAlerts: alerts.filter((a) => a.severity === 'High' && a.status === 'Open').length,
    },
  });
});

techPlatformRouter.patch('/ai-platform/alerts/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const status = req.body?.status;
  if (!['Open', 'Reviewed', 'Dismissed'].includes(status)) return fail(res, 'Invalid alert status', 400);
  const alerts = await getSettingJson<AiAlertItem[]>('tech:ai_alerts', []);
  const idx = alerts.findIndex((a) => a.id === id);
  if (idx === -1) return fail(res, 'Alert not found', 404);
  alerts[idx] = { ...alerts[idx], status };
  await setSettingJson('tech:ai_alerts', alerts);
  await writeAudit(req, 'UPDATE', 'AiAlert', id, null, { status });
  return ok(res, alerts[idx]);
});

// ── 3. IoT / DEVICE FEEDS ────────────────────────────────────────────────────
type IotCategory = 'ICU Monitors' | 'Infusion Pumps' | 'Cold-Chain Temp Sensors' | 'Oxygen Tank Pressure';

interface IotRuleItem {
  id: string;
  category: IotCategory;
  metric: string;
  condition: string;
  severity: 'Critical' | 'Warning';
  notifyChannel: string;
  active: boolean;
}

const DEFAULT_IOT_RULES: IotRuleItem[] = [
  { id: 'iot-r-1', category: 'ICU Monitors', metric: 'SpO2 Saturation', condition: '< 92% for 60 sec', severity: 'Critical', notifyChannel: 'ICU Charge Nurse + Doctor App', active: true },
  { id: 'iot-r-2', category: 'ICU Monitors', metric: 'Heart Rate', condition: '< 50 or > 130 bpm', severity: 'Warning', notifyChannel: 'Bedside Telemetry Desk', active: true },
  { id: 'iot-r-3', category: 'Infusion Pumps', metric: 'Line Occlusion Pressure', condition: '> 18 psi', severity: 'Critical', notifyChannel: 'Ward Nursing Station', active: true },
  { id: 'iot-r-4', category: 'Cold-Chain Temp Sensors', metric: 'Vaccine Fridge Temp', condition: '< 2°C or > 8°C', severity: 'Critical', notifyChannel: 'Pharmacy On-Call SMS', active: true },
  { id: 'iot-r-5', category: 'Oxygen Tank Pressure', metric: 'Main LOX Tank Level', condition: '< 35 bar', severity: 'Warning', notifyChannel: 'Facility Engineering SLA', active: true },
];

function inferDeviceMeta(code: string, metric: string, value: string): {
  name: string;
  category: IotCategory;
  location: string;
  status: 'Online' | 'Warning' | 'Offline';
  batteryPct: number;
  signalPct: number;
  thresholdNote: string;
} {
  const c = code.toUpperCase();
  const numVal = parseFloat(value.replace(/[^0-9.-]/g, ''));
  if (c.includes('PUMP') || metric.toLowerCase().includes('flow') || metric.toLowerCase().includes('infus')) {
    const warn = value.toLowerCase().includes('occl') || (metric.toLowerCase().includes('pressure') && numVal > 16);
    return {
      name: c.includes('02') ? 'Smart Infusion Pump B2' : 'Smart Infusion Pump A1',
      category: 'Infusion Pumps',
      location: c.includes('02') ? 'Oncology Day Care' : 'Surgical Ward · Bed 14',
      status: warn ? 'Warning' : 'Online',
      batteryPct: c.includes('02') ? 41 : 88,
      signalPct: c.includes('02') ? 76 : 94,
      thresholdNote: 'Flow 0.1–200 mL/hr · Alert > 18 psi',
    };
  }
  if (c.includes('COLD') || c.includes('TMP') || metric.toLowerCase().includes('temp')) {
    const warn = !Number.isNaN(numVal) && (numVal > 8 || numVal < 2);
    return {
      name: c.includes('02') ? 'Blood Bank Freezer Probe' : 'Vaccine Cold-Room Sensor',
      category: 'Cold-Chain Temp Sensors',
      location: c.includes('02') ? 'Blood Bank Storage' : 'Central Pharmacy Cold Room',
      status: warn ? 'Warning' : 'Online',
      batteryPct: c.includes('02') ? 63 : 92,
      signalPct: c.includes('02') ? 82 : 97,
      thresholdNote: 'Safe band 2.0–8.0°C',
    };
  }
  if (c.includes('OXY') || c.includes('LOX') || metric.toLowerCase().includes('pressure')) {
    const offline = c.includes('02');
    const warn = !offline && !Number.isNaN(numVal) && numVal < 40;
    return {
      name: offline ? 'Backup Manifold Sensor #2' : 'Primary LOX Tank Monitor',
      category: 'Oxygen Tank Pressure',
      location: offline ? 'Utility Annex · Reserve Bay' : 'Central Medical Gas Yard',
      status: offline ? 'Offline' : warn ? 'Warning' : 'Online',
      batteryPct: offline ? 18 : 100,
      signalPct: offline ? 0 : 89,
      thresholdNote: 'Nominal 45–60 bar · Alert < 35 bar',
    };
  }
  const warn = (metric.toLowerCase().includes('spo2') && !Number.isNaN(numVal) && numVal < 93)
    || (metric.toLowerCase().includes('hr') && !Number.isNaN(numVal) && numVal > 115);
  return {
    name: c.includes('02') ? 'ICU Bedside Monitor #02' : 'ICU Bedside Monitor #01',
    category: 'ICU Monitors',
    location: c.includes('02') ? 'ICU · Bed 04' : 'ICU · Bed 01',
    status: warn ? 'Warning' : 'Online',
    batteryPct: c.includes('02') ? 79 : 96,
    signalPct: c.includes('02') ? 91 : 98,
    thresholdNote: 'SpO2 ≥ 92% · HR 50–120 bpm',
  };
}

techPlatformRouter.get('/iot', async (_req, res) => {
  const [rows, patients, rules] = await Promise.all([
    prisma.deviceFeed.findMany({ take: 60, orderBy: { recordedAt: 'desc' } }),
    prisma.patient.findMany({ where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, patientCode: true } }),
    getSettingJson<IotRuleItem[]>('tech:iot_rules', DEFAULT_IOT_RULES),
  ]);
  const patMap = new Map(patients.map((p) => [p.id, p]));

  const feeds = rows.map((r) => {
    const pat = r.patientId ? patMap.get(r.patientId) : null;
    const meta = inferDeviceMeta(r.deviceCode, r.metric, r.value);
    return {
      id: r.id,
      deviceCode: r.deviceCode,
      deviceName: meta.name,
      category: meta.category,
      location: meta.location,
      patientName: pat ? `${pat.firstName} ${pat.lastName}` : 'Facility / Non-Patient',
      patientCode: pat?.patientCode ?? null,
      metric: r.metric,
      value: r.value,
      status: meta.status,
      batteryPct: meta.batteryPct,
      signalPct: meta.signalPct,
      thresholdNote: meta.thresholdNote,
      recordedAt: r.recordedAt.toISOString(),
    };
  });

  // Build latest-status device cards grouped by deviceCode
  const deviceMap = new Map<string, (typeof feeds)[number] & { readingCount: number }>();
  for (const f of feeds) {
    const existing = deviceMap.get(f.deviceCode);
    if (!existing) deviceMap.set(f.deviceCode, { ...f, readingCount: 1 });
    else existing.readingCount += 1;
  }
  const devices = Array.from(deviceMap.values());

  return ok(res, {
    devices,
    feeds,
    rules,
    summary: {
      totalDevices: devices.length,
      online: devices.filter((d) => d.status === 'Online').length,
      warning: devices.filter((d) => d.status === 'Warning').length,
      offline: devices.filter((d) => d.status === 'Offline').length,
      activeRules: rules.filter((r) => r.active).length,
      totalReadings: feeds.length,
    },
  });
});

techPlatformRouter.post('/iot', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.deviceCode || !b.metric || !b.value) return fail(res, 'Device code, metric, and reading value are required', 400);
  const created = await prisma.deviceFeed.create({
    data: {
      deviceCode: String(b.deviceCode).trim().toUpperCase(),
      metric: String(b.metric).trim(),
      value: String(b.value).trim(),
      patientId: b.patientId ? String(b.patientId) : null,
      recordedAt: new Date(),
    },
  });
  await writeAudit(req, 'CREATE', 'DeviceFeed', created.id, null, created);
  return ok(res, created, 201);
});

techPlatformRouter.patch('/iot/rules/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const rules = await getSettingJson<IotRuleItem[]>('tech:iot_rules', DEFAULT_IOT_RULES);
  const idx = rules.findIndex((r) => r.id === id);
  if (idx === -1) return fail(res, 'Alert rule not found', 404);
  const active = req.body?.active !== undefined ? Boolean(req.body.active) : !rules[idx].active;
  rules[idx] = { ...rules[idx], active };
  await setSettingJson('tech:iot_rules', rules);
  await writeAudit(req, 'UPDATE', 'IotAlertRule', id, null, { active });
  return ok(res, rules[idx]);
});
