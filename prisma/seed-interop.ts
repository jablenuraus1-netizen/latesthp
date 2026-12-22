import { PrismaClient } from '../server/node_modules/@prisma/client';

const prisma = new PrismaClient();

function dayIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

async function upsertMeta(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'INTEROP' },
  });
}

async function main() {
  // ── 1. INTEROP ENDPOINTS ───────────────────────────────────────────────────
  const endpoints = [
    { name: 'National Health Exchange', protocol: 'FHIR_R4', url: 'https://fhir.health.local/r4', isActive: true, meta: { direction: 'BIDIRECTIONAL', latencyMs: 112, messagesToday: 342, errorRatePct: 0.6 } },
    { name: 'Central Lab Analyzer Bridge', protocol: 'HL7_V2', url: 'mllp://10.0.10.22:2575', isActive: true, meta: { direction: 'INBOUND', latencyMs: 36, messagesToday: 518, errorRatePct: 0.2 } },
    { name: 'RIS / PACS Modality Gateway', protocol: 'HL7_V2', url: 'mllp://10.0.12.40:2576', isActive: true, meta: { direction: 'BIDIRECTIONAL', latencyMs: 54, messagesToday: 186, errorRatePct: 0.0 } },
    { name: 'Insurance Claims FHIR Hub', protocol: 'FHIR_R4', url: 'https://claims.tpa-bridge.local/r4', isActive: true, meta: { direction: 'OUTBOUND', latencyMs: 148, messagesToday: 124, errorRatePct: 1.6 } },
    { name: 'Pharmacy eRx REST Relay', protocol: 'REST', url: 'https://erx.evercare.local/api/v2', isActive: false, meta: { direction: 'OUTBOUND', latencyMs: 0, messagesToday: 29, errorRatePct: 3.4 } },
  ];

  for (const ep of endpoints) {
    const row = await prisma.integrationEndpoint.upsert({
      where: { name: ep.name },
      update: { protocol: ep.protocol, url: ep.url },
      create: { name: ep.name, protocol: ep.protocol, url: ep.url, isActive: ep.isActive },
    });
    await upsertMeta(`iep_meta:${row.id}`, { ...ep.meta, lastHeartbeat: new Date().toISOString() });
  }

  // ── 2. HL7 v2 MESSAGES ─────────────────────────────────────────────────────
  const existingHl7 = await prisma.hL7Message.findMany();
  const hl7Seeds = [
    {
      msgCode: 'HL7-1041',
      messageType: 'ADT^A01',
      status: 'PROCESSED',
      payload: 'MSH|^~\\&|EVERCARE_HIS|MAIN|NHE|MOH|202612212130||ADT^A01|MSG1041|P|2.5\rEVN|A01|202612212130\rPID|1||PAT-0001^^^EVR^MR||Rahman^Tariq||19840512|M|||12 Gulshan Ave^Dhaka\rPV1|1|I|ICU^201^A||||DR102^Islam^Kamrul',
      meta: { msgCode: 'HL7-1041', endpointName: 'National Health Exchange', direction: 'OUTBOUND', queueStatus: 'DELIVERED', attempts: 1, latencyMs: 42, patientRef: 'PAT-0001' },
    },
    {
      msgCode: 'HL7-1042',
      messageType: 'ORU^R01',
      status: 'PROCESSED',
      payload: 'MSH|^~\\&|ROCHE_LIS|LAB1|EVERCARE_HIS|MAIN|202612212134||ORU^R01|MSG1042|P|2.5\rPID|1||PAT-0002^^^EVR^MR||Akter^Nusrat||19910820|F\rOBR|1|ORD-8812|RES-4401|CBC^Complete Blood Count\rOBX|1|NM|718-7^Hemoglobin^LN||13.4|g/dL|12.0-16.0|N|||F',
      meta: { msgCode: 'HL7-1042', endpointName: 'Central Lab Analyzer Bridge', direction: 'INBOUND', queueStatus: 'DELIVERED', attempts: 1, latencyMs: 28, patientRef: 'PAT-0002' },
    },
    {
      msgCode: 'HL7-1043',
      messageType: 'ORM^O01',
      status: 'QUEUED',
      payload: 'MSH|^~\\&|EVERCARE_HIS|OPD|RIS_PACS|RAD|202612212138||ORM^O01|MSG1043|P|2.5\rPID|1||PAT-0003^^^EVR^MR||Hossain^Anwar||19761104|M\rORC|NW|ORD-9021|||IP\rOBR|1|ORD-9021||CT-CHEST^CT Chest w/ Contrast',
      meta: { msgCode: 'HL7-1043', endpointName: 'RIS / PACS Modality Gateway', direction: 'OUTBOUND', queueStatus: 'RETRYING', attempts: 2, latencyMs: 145, errorMessage: 'Temporary socket reset on MLLP port 2576 — retrying in 45s', patientRef: 'PAT-0003' },
    },
    {
      msgCode: 'HL7-1044',
      messageType: 'ADT^A08',
      status: 'FAILED',
      payload: 'MSH|^~\\&|EVERCARE_HIS|MAIN|ERX_GW|PHARM|202612212140||ADT^A08|MSG1044|P|2.5\rPID|1||PAT-0004^^^EVR^MR||Begum^Salma||19690217|F\rPV1|1|O|CARD^102',
      meta: { msgCode: 'HL7-1044', endpointName: 'Pharmacy eRx REST Relay', direction: 'OUTBOUND', queueStatus: 'FAILED', attempts: 3, latencyMs: 0, errorMessage: 'Endpoint disabled or HTTP 503 Service Unavailable', patientRef: 'PAT-0004' },
    },
    {
      msgCode: 'HL7-1045',
      messageType: 'ORU^R01',
      status: 'QUEUED',
      payload: 'MSH|^~\\&|ABBOTT_CHEM|LAB1|EVERCARE_HIS|MAIN|202612212144||ORU^R01|MSG1045|P|2.5\rPID|1||PAT-0005^^^EVR^MR||Karim^Rezaul||19890709|M\rOBX|1|NM|2345-7^Glucose^LN||148|mg/dL|70-110|H|||F',
      meta: { msgCode: 'HL7-1045', endpointName: 'Central Lab Analyzer Bridge', direction: 'INBOUND', queueStatus: 'QUEUED', attempts: 0, latencyMs: 0, patientRef: 'PAT-0005' },
    },
  ];

  for (const s of hl7Seeds) {
    const found = existingHl7.find((m) => m.payload.includes(s.msgCode.replace('HL7-', 'MSG')));
    if (!found) {
      const created = await prisma.hL7Message.create({
        data: { messageType: s.messageType, payload: s.payload, status: s.status },
      });
      await upsertMeta(`hl7_meta:${created.id}`, s.meta);
    }
  }

  // ── 3. FHIR R4 RESOURCES ───────────────────────────────────────────────────
  const existingFhir = await prisma.fHIRResource.findMany();
  const fhirSeeds = [
    {
      resourceType: 'Patient',
      externalId: 'fhir-pat-0001',
      bodyJson: JSON.stringify({ resourceType: 'Patient', id: 'pat-0001', identifier: [{ system: 'urn:evercare:mrn', value: 'PAT-0001' }], name: [{ family: 'Rahman', given: ['Tariq'] }], gender: 'male', birthDate: '1984-05-12', telecom: [{ system: 'phone', value: '+880-1711-000101' }] }, null, 2),
      meta: { msgCode: 'FHIR-2041', endpointName: 'National Health Exchange', direction: 'OUTBOUND', queueStatus: 'DELIVERED', attempts: 1, latencyMs: 98, patientRef: 'PAT-0001' },
    },
    {
      resourceType: 'Observation',
      externalId: 'fhir-obs-7712',
      bodyJson: JSON.stringify({ resourceType: 'Observation', id: 'obs-7712', status: 'final', category: [{ coding: [{ code: 'laboratory' }] }], code: { coding: [{ system: 'http://loinc.org', code: '718-7', display: 'Hemoglobin' }] }, subject: { reference: 'Patient/pat-0002' }, valueQuantity: { value: 13.4, unit: 'g/dL' } }, null, 2),
      meta: { msgCode: 'FHIR-2042', endpointName: 'National Health Exchange', direction: 'OUTBOUND', queueStatus: 'DELIVERED', attempts: 1, latencyMs: 116, patientRef: 'PAT-0002' },
    },
    {
      resourceType: 'Encounter',
      externalId: 'fhir-enc-3309',
      bodyJson: JSON.stringify({ resourceType: 'Encounter', id: 'enc-3309', status: 'in-progress', class: { code: 'IMP', display: 'inpatient encounter' }, subject: { reference: 'Patient/pat-0003' }, serviceProvider: { display: 'Evercare General Hospital' }, period: { start: '2026-12-21T08:15:00Z' } }, null, 2),
      meta: { msgCode: 'FHIR-2043', endpointName: 'Insurance Claims FHIR Hub', direction: 'OUTBOUND', queueStatus: 'RETRYING', attempts: 2, latencyMs: 210, errorMessage: 'HTTP 429 rate limit — exponential backoff scheduled', patientRef: 'PAT-0003' },
    },
    {
      resourceType: 'DiagnosticReport',
      externalId: 'fhir-dr-9014',
      bodyJson: JSON.stringify({ resourceType: 'DiagnosticReport', id: 'dr-9014', status: 'final', code: { text: 'Chest CT Angiogram' }, subject: { reference: 'Patient/pat-0004' }, conclusion: 'No acute pulmonary embolism detected.' }, null, 2),
      meta: { msgCode: 'FHIR-2044', endpointName: 'RIS / PACS Modality Gateway', direction: 'INBOUND', queueStatus: 'DELIVERED', attempts: 1, latencyMs: 134, patientRef: 'PAT-0004' },
    },
  ];

  for (const f of fhirSeeds) {
    if (!existingFhir.find((x) => x.externalId === f.externalId)) {
      const created = await prisma.fHIRResource.create({
        data: { resourceType: f.resourceType, externalId: f.externalId, bodyJson: f.bodyJson },
      });
      await upsertMeta(`fhir_meta:${created.id}`, f.meta);
    }
  }

  // ── 4. MPI CANDIDATE MATCHES ───────────────────────────────────────────────
  const patients = await prisma.patient.findMany({ take: 10, orderBy: { createdAt: 'asc' } });
  const existingMpi = await prisma.mPI_Match.findMany();

  if (patients.length >= 6) {
    const pairDefs = [
      { a: patients[0], b: patients[1], confidence: 0.91, status: 'PENDING', code: 'MPI-002', fields: ['Phone', 'Address', 'Gender'] },
      { a: patients[2], b: patients[3], confidence: 0.84, status: 'PENDING', code: 'MPI-003', fields: ['Date of Birth', 'Full Name'] },
      { a: patients[4], b: patients[5], confidence: 0.56, status: 'REJECTED', code: 'MPI-004', fields: ['City'], note: 'Verified different national IDs and guardians.' },
    ];
    for (const pair of pairDefs) {
      const exists = existingMpi.find(
        (m) => (m.patientAId === pair.a.id && m.patientBId === pair.b.id) || (m.patientAId === pair.b.id && m.patientBId === pair.a.id),
      );
      if (!exists) {
        const created = await prisma.mPI_Match.create({
          data: { patientAId: pair.a.id, patientBId: pair.b.id, confidence: pair.confidence, status: pair.status },
        });
        await upsertMeta(`mpi_meta:${created.id}`, {
          caseCode: pair.code,
          matchedFields: pair.fields,
          ...(pair.status === 'REJECTED'
            ? { reviewedBy: 'mpi-steward@evercare-hms.com', reviewedAt: new Date(Date.now() - 86400000).toISOString(), decisionNote: pair.note }
            : {}),
        });
      }
    }
  }

  // Ensure initial audit trail has at least one example entry if empty
  const existingTrail = await prisma.setting.findUnique({ where: { key: 'interop:mpi_audit_trail' } });
  if (!existingTrail && patients.length >= 6) {
    await upsertMeta('interop:mpi_audit_trail', [
      {
        id: 'mrg-seed-1',
        caseCode: 'MPI-004',
        action: 'DISMISSED',
        survivorCode: patients[4].patientCode,
        survivorName: `${patients[4].firstName} ${patients[4].lastName}`,
        duplicateCode: patients[5].patientCode,
        duplicateName: `${patients[5].firstName} ${patients[5].lastName}`,
        confidencePct: 56,
        performedBy: 'mpi-steward@evercare-hms.com',
        performedAt: new Date(Date.now() - 86400000).toISOString(),
        note: 'Verified distinct national IDs and family phone numbers; dismissed candidate pair.',
      },
    ]);
  }

  // ── 5. DMS REPOSITORY DOCUMENTS ────────────────────────────────────────────
  const existingDocs = await prisma.document.findMany();
  const docSeeds = [
    {
      title: 'Cardiology Discharge Summary — Post-PCI Follow-Up',
      category: 'DISCHARGE_SUMMARY',
      patientId: patients[0]?.id ?? null,
      version: 2,
      legalHold: false,
      uploadedBy: 'dr.rahman@evercare-hms.com',
      meta: { displayCategory: 'Discharge Summaries', accessLevel: 'RESTRICTED_PHI', department: 'Cardiology', retentionYears: 7, expiresAt: dayIso(2555), fileSizeKb: 482, summary: 'Signed inpatient discharge summary with medication reconciliation and 2-week echo follow-up.' },
    },
    {
      title: 'Comprehensive CBC & Troponin-I Lab Report PDF',
      category: 'LAB_PDF',
      patientId: patients[1]?.id ?? null,
      version: 1,
      legalHold: false,
      uploadedBy: 'pathology@evercare-hms.com',
      meta: { displayCategory: 'Lab PDFs', accessLevel: 'CLINICAL_TEAM', department: 'Laboratory', retentionYears: 5, expiresAt: dayIso(1820), fileSizeKb: 215, summary: 'Authenticated analyzer output signed by consultant pathologist.' },
    },
    {
      title: 'Signed Surgical & Anesthesia Consent Scan (Laparoscopic Cholecystectomy)',
      category: 'CONSENT_SCAN',
      patientId: patients[2]?.id ?? null,
      version: 1,
      legalHold: true,
      uploadedBy: 'ot.nursing@evercare-hms.com',
      meta: { displayCategory: 'Consent Scans', accessLevel: 'RESTRICTED_PHI', department: 'Surgery', retentionYears: 10, expiresAt: dayIso(3650), fileSizeKb: 760, summary: 'Witnessed informed consent scan placed under medico-legal retention hold.' },
    },
    {
      title: 'MetLife Corporate TPA Coverage Schedule & Pre-Auth Policy',
      category: 'INSURANCE_POLICY',
      patientId: patients[3]?.id ?? null,
      version: 3,
      legalHold: false,
      uploadedBy: 'tpa.desk@evercare-hms.com',
      meta: { displayCategory: 'Insurance Policies', accessLevel: 'ADMIN_ONLY', department: 'Billing & TPA', retentionYears: 3, expiresAt: dayIso(38), fileSizeKb: 640, summary: 'Policy schedule expiring soon; renewal endorsement requested from payer.' },
    },
    {
      title: 'SOP-HIC-04: Hand Hygiene & Isolation Room Decontamination',
      category: 'SOP',
      patientId: null,
      version: 4,
      legalHold: false,
      uploadedBy: 'quality@evercare-hms.com',
      meta: { displayCategory: 'SOPs', accessLevel: 'PUBLIC_STAFF', department: 'Quality & Governance', retentionYears: 2, expiresAt: dayIso(45), fileSizeKb: 1120, summary: 'Hospital-wide infection control SOP scheduled for annual committee revision.' },
    },
    {
      title: 'SOP-MMU-09: High-Alert Medication Double-Check Protocol',
      category: 'SOP',
      patientId: null,
      version: 2,
      legalHold: false,
      uploadedBy: 'pharmacy@evercare-hms.com',
      meta: { displayCategory: 'SOPs', accessLevel: 'PUBLIC_STAFF', department: 'Pharmacy', retentionYears: 3, expiresAt: dayIso(640), fileSizeKb: 890, summary: 'Mandatory independent two-nurse verification workflow for insulin, heparin, and opioids.' },
    },
  ];

  for (const d of docSeeds) {
    if (!existingDocs.find((x) => x.title === d.title)) {
      const created = await prisma.document.create({
        data: {
          title: d.title,
          category: d.category,
          patientId: d.patientId,
          version: d.version,
          fileUrl: `#dms-${d.category.toLowerCase()}`,
          mimeType: 'application/pdf',
          legalHold: d.legalHold,
          uploadedBy: d.uploadedBy,
        },
      });
      await upsertMeta(`dms_meta:${created.id}`, d.meta);
    }
  }

  console.log('Interop, MPI, and DMS seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
