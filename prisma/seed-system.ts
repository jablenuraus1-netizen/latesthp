import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function setJson(key: string, value: unknown, group = 'SYSTEM_CFG') {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value), group },
    create: { key, value: JSON.stringify(value), group },
  });
}

async function main() {
  // ── 1. Enrich existing notifications into realistic hospital alerts ─────────
  const notifs = await prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
  const richAlerts = [
    { title: 'Panic Lab Result: K+ 6.4 mmol/L', body: 'ICU Bed 04 (Maliha Talukder) potassium exceeds critical threshold. Immediate physician verification required.', category: 'Critical Clinical', severity: 'Critical', moduleLabel: 'Laboratory', deepLink: '/lab', refCode: 'LAB-4082', type: 'ERROR', isRead: false },
    { title: 'Sepsis Bundle Alert Triggered', body: 'Emergency Bay 2 lactate rose to 4.1 mmol/L. Initiate 1-hour bundle protocol and blood cultures.', category: 'Critical Clinical', severity: 'Critical', moduleLabel: 'Emergency', deepLink: '/emergency', refCode: 'ER-1194', type: 'ERROR', isRead: false },
    { title: 'Purchase Order Pending Approval', body: 'PO-2026-084 (৳14,250) for surgical suture restock awaits final Finance Director sign-off.', category: 'Approvals', severity: 'Warning', moduleLabel: 'Inventory & PO', deepLink: '/inventory', refCode: 'PO-084', type: 'WARNING', isRead: false },
    { title: 'Insurance Claim Denial Review', body: 'Claim CLM-9042 (৳3,480) returned for missing prior-auth modifier. Resubmission window closes in 5 days.', category: 'Billing', severity: 'Warning', moduleLabel: 'Billing & RCM', deepLink: '/rcm', refCode: 'CLM-9042', type: 'WARNING', isRead: false },
    { title: 'December Payroll Draft Ready', body: 'Monthly payroll summary for 68 active staff is prepared and ready for HR & Finance verification.', category: 'HR', severity: 'Info', moduleLabel: 'Payroll', deepLink: '/payroll', refCode: 'PAY-2026-12', type: 'INFO', isRead: false },
    { title: 'Consent Verification Pending', body: 'OR-2 laparoscopic cholecystectomy scheduled tomorrow lacks signed anesthesia consent.', category: 'Approvals', severity: 'Warning', moduleLabel: 'Consent Mgmt', deepLink: '/consents', refCode: 'CNS-204', type: 'WARNING', isRead: false },
    { title: 'Nightly Database Backup Completed', body: 'Automated encrypted SQLite snapshot saved cleanly (4.26 MB) with integrity check passed.', category: 'System', severity: 'Success', moduleLabel: 'Settings & RBAC', deepLink: '/settings', refCode: 'BKP-1222', type: 'SUCCESS', isRead: true },
    { title: 'Low Stock: Meropenem 1g Vial', body: 'Central Pharmacy inventory dropped below 20 vials (minimum par level: 60).', category: 'Critical Clinical', severity: 'Warning', moduleLabel: 'Pharmacy', deepLink: '/pharmacy', refCode: 'RX-772', type: 'WARNING', isRead: false },
    { title: 'Leave Request Awaiting Sign-Off', body: '3 nursing staff submitted overlapping holiday shift swap and annual leave requests.', category: 'HR', severity: 'Info', moduleLabel: 'Leaves', deepLink: '/leaves', refCode: 'LV-319', type: 'INFO', isRead: true },
    { title: 'Invoice Batch Settled', body: 'Corporate TPA remittance batch (৳28,640) posted and reconciled against 14 open invoices.', category: 'Billing', severity: 'Success', moduleLabel: 'AR / AP', deepLink: '/ar-ap', refCode: 'REM-440', type: 'SUCCESS', isRead: true },
    { title: 'HL7 Endpoint Retry Recovered', body: 'Lab Analyzer Interface reconnected cleanly after a 90-second network timeout; 0 messages dropped.', category: 'System', severity: 'Info', moduleLabel: 'Interop (HL7/FHIR)', deepLink: '/interop', refCode: 'MSG-882', type: 'INFO', isRead: true },
    { title: 'Credential Renewal Reminder', body: '2 specialist medical licenses expire within 45 days. Review verification packets in Credentialing.', category: 'HR', severity: 'Warning', moduleLabel: 'Credentialing', deepLink: '/credentialing', refCode: 'CRD-118', type: 'WARNING', isRead: false },
  ];

  for (let i = 0; i < Math.min(notifs.length, richAlerts.length); i++) {
    const a = richAlerts[i];
    await prisma.notification.update({
      where: { id: notifs[i].id },
      data: { title: a.title, body: a.body, type: a.type, isRead: a.isRead },
    });
    await setJson(`notif_meta:${notifs[i].id}`, {
      category: a.category,
      severity: a.severity,
      moduleLabel: a.moduleLabel,
      deepLink: a.deepLink,
      refCode: a.refCode,
      title: a.title,
      body: a.body,
    });
  }

  // ── 2. Ensure realistic hospital announcements ──────────────────────────────
  const annDefs = [
    {
      title: 'Scheduled HIS Maintenance Window',
      body: 'Read-only archival indexing runs Sunday 02:00–02:30 AM. Emergency and ICU bedside charting remain fully available offline.',
      audience: 'ALL',
    },
    {
      title: 'Updated Sepsis 1-Hour Bundle Checklist',
      body: 'All ED and ICU clinicians must document initial lactate draw and broad-spectrum antibiotic start time using the revised checklist.',
      audience: 'DOCTORS',
    },
    {
      title: 'Year-End Pharmacy Stock Count',
      body: 'Ward floor-stock reconciliation closes Dec 29 at 17:00. Please submit controlled-substance variance sheets directly to Chief Pharmacist.',
      audience: 'NURSES',
    },
  ];
  for (const ad of annDefs) {
    const exists = await prisma.announcement.findFirst({ where: { title: ad.title } });
    if (!exists) await prisma.announcement.create({ data: ad });
  }

  // ── 3. Seed rich Audit Logs with before/after diffs ─────────────────────────
  const alreadySeeded = await prisma.setting.findUnique({ where: { key: 'sys:audit_seeded_v1' } });
  if (!alreadySeeded) {
    const users = await prisma.user.findMany({
      include: { userRoles: { include: { role: { select: { name: true } } } } },
    });
    const byRole = (r: string) => users.find((u) => u.userRoles.some((ur) => ur.role.name === r))?.id ?? users[0]?.id ?? null;

    const auditDefs = [
      { userId: byRole('ADMIN'), action: 'APPROVE', entity: 'PurchaseOrder', entityId: 'PO-2026-083', before: { status: 'Pending Approval', totalUsd: 11400 }, after: { status: 'Approved', totalUsd: 11400, approvedBy: 'Admin User' }, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.12.4.18', minsAgo: 14 },
      { userId: byRole('DOCTOR'), action: 'UPDATE', entity: 'Prescription', entityId: 'RX-2026-1482', before: { dosage: '500mg BID', status: 'Draft' }, after: { dosage: '500mg TID', status: 'Signed' }, ua: 'Mozilla/5.0 (iPad; CPU OS 18_1) Safari/604.1', ip: '10.12.7.42', minsAgo: 38 },
      { userId: byRole('ADMIN'), action: 'MERGE', entity: 'MasterPatientIndex', entityId: 'MPI-DUP-004', before: { primaryMrn: 'PAT-0018', duplicateMrn: 'PAT-0092', status: 'Candidate' }, after: { primaryMrn: 'PAT-0018', duplicateMrn: 'PAT-0092', status: 'Merged', auditPreserved: true }, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Chrome/131.0', ip: '10.12.4.18', minsAgo: 72 },
      { userId: byRole('BILLING_CLERK'), action: 'EXPORT', entity: 'RevenueReport', entityId: 'RPT-REV-DEC', before: null, after: { format: 'CSV', rows: 142, watermarked: true, range: 'Dec 2026' }, ua: 'Mozilla/5.0 (Windows NT 10.0) Edg/131.0', ip: '10.12.5.11', minsAgo: 115 },
      { userId: byRole('HR'), action: 'CREATE', entity: 'LeaveRequest', entityId: 'LV-2026-320', before: null, after: { staff: 'Nusrat Jahan', type: 'Annual Leave', days: 4, status: 'Pending' }, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.12.6.9', minsAgo: 160 },
      { userId: byRole('PHARMACIST'), action: 'UPDATE', entity: 'InventoryBatch', entityId: 'MED-MERO-1G', before: { stockQty: 48, status: 'In Stock' }, after: { stockQty: 18, status: 'Low Stock Alert' }, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.12.8.23', minsAgo: 210 },
      { userId: byRole('LAB_TECH'), action: 'APPROVE', entity: 'LabResult', entityId: 'LAB-4082', before: { status: 'Preliminary', potassium: '6.4 mmol/L' }, after: { status: 'Verified Critical', potassium: '6.4 mmol/L', physicianNotified: true }, ua: 'Mozilla/5.0 (Windows NT 10.0) Firefox/133.0', ip: '10.12.9.14', minsAgo: 265 },
      { userId: byRole('ADMIN'), action: 'DELETE', entity: 'DuplicateDraft', entityId: 'TMP-9921', before: { title: 'Draft Test Package (Unused)', status: 'Draft' }, after: null, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Chrome/131.0', ip: '10.12.4.18', minsAgo: 340 },
      { userId: byRole('NURSE'), action: 'UPDATE', entity: 'ConsentForm', entityId: 'CNS-201', before: { status: 'Pending', witness: null }, after: { status: 'Signed', witness: 'Farida Begum, RN' }, ua: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0', ip: '10.12.7.55', minsAgo: 420 },
      { userId: byRole('SUPER_ADMIN'), action: 'UPDATE', entity: 'SecurityPolicy', entityId: 'SECURITY', before: { sessionTimeoutMin: 60, maxLoginAttempts: 8 }, after: { sessionTimeoutMin: 30, maxLoginAttempts: 5 }, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Chrome/131.0', ip: '10.12.4.10', minsAgo: 580 },
      { userId: byRole('RECEPTIONIST'), action: 'CREATE', entity: 'Appointment', entityId: 'APT-2026-884', before: null, after: { patient: 'Amina Islam', department: 'Cardiology', visitType: 'Follow-Up' }, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.12.2.15', minsAgo: 690 },
      { userId: byRole('ADMIN'), action: 'EXPORT', entity: 'AuditTrail', entityId: 'AUD-Q4-2026', before: null, after: { format: 'PDF', compliancePack: 'JCI-2026', recordCount: 412 }, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.12.4.18', minsAgo: 840 },
    ];

    for (const d of auditDefs) {
      await prisma.auditLog.create({
        data: {
          userId: d.userId,
          action: d.action,
          entity: d.entity,
          entityId: d.entityId,
          beforeJson: d.before ? JSON.stringify(d.before) : null,
          afterJson: d.after ? JSON.stringify(d.after) : null,
          ipAddress: d.ip,
          userAgent: d.ua,
          createdAt: new Date(Date.now() - d.minsAgo * 60000),
        },
      });
    }
    await setJson('sys:audit_seeded_v1', { seededAt: new Date().toISOString() });
  }

  console.log('System & Admin seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
