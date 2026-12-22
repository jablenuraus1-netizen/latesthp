import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

const dayMs = 86400000;
const hrMs = 3600000;
const ago = (days: number) => new Date(Date.now() - days * dayMs);
const ahead = (days: number) => new Date(Date.now() + days * dayMs);

async function setMeta(prefix: string, id: string, value: unknown) {
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

async function main() {
  const patients = await prisma.patient.findMany({ take: 15, orderBy: { createdAt: 'asc' } });
  const employees = await prisma.employee.findMany({ take: 10, orderBy: { createdAt: 'asc' } });

  // ── 1. Quality Indicators ──────────────────────────────────────────────────
  const existingQi = await prisma.qualityIndicator.findMany();
  const qiNames = new Set(existingQi.map((i) => i.name.toLowerCase()));
  const newIndicators = [
    { name: 'Hospital-Acquired Infection (HAI) Rate', target: 1.5, actual: 1.2, unit: 'per 1,000 pt-days', period: 'Dec 2026', meta: { category: 'Infection Control', direction: 'LOWER_BETTER', department: 'ICU & Wards', benchmark: 1.5, trend: '-0.3 vs Nov' } },
    { name: 'Inpatient Fall Rate', target: 2.0, actual: 2.3, unit: 'per 1,000 pt-days', period: 'Dec 2026', meta: { category: 'Patient Safety', direction: 'LOWER_BETTER', department: 'Inpatient Nursing', benchmark: 2.0, trend: '+0.2 vs Nov' } },
    { name: 'Medication Error Rate', target: 0.5, actual: 0.34, unit: 'per 1,000 orders', period: 'Dec 2026', meta: { category: 'Medication Safety', direction: 'LOWER_BETTER', department: 'Pharmacy & Wards', benchmark: 0.5, trend: '-0.12 vs Nov' } },
    { name: 'Surgical Site Infection (SSI) Rate', target: 1.0, actual: 0.8, unit: '%', period: 'Dec 2026', meta: { category: 'Infection Control', direction: 'LOWER_BETTER', department: 'Surgery & OT', benchmark: 1.0, trend: '-0.15 vs Nov' } },
    { name: '30-Day Unplanned Readmission Rate', target: 5.0, actual: 4.4, unit: '%', period: 'Dec 2026', meta: { category: 'Clinical Outcomes', direction: 'LOWER_BETTER', department: 'Internal Medicine', benchmark: 5.0, trend: '-0.4 vs Nov' } },
    { name: 'Critical Lab Panic Value Callout (<30m)', target: 98, actual: 96.5, unit: '%', period: 'Dec 2026', meta: { category: 'Diagnostics Safety', direction: 'HIGHER_BETTER', department: 'Laboratory', benchmark: 98, trend: '+1.2 vs Nov' } },
  ];

  for (const ind of newIndicators) {
    if (qiNames.has(ind.name.toLowerCase())) continue;
    const created = await prisma.qualityIndicator.create({
      data: { name: ind.name, target: ind.target, actual: ind.actual, unit: ind.unit, period: ind.period },
    });
    await setMeta('qi_meta', created.id, ind.meta);
  }

  // ── 2. Quality Audits ──────────────────────────────────────────────────────
  const existingAudits = await prisma.qualityAudit.findMany();
  const auditKeys = new Set(existingAudits.map((a) => `${a.standard}:${a.area}`));
  const newAudits = [
    { standard: 'ISO', area: 'Clinical Lab Competence (ISO 15189)', score: 95.2, findings: 'Westgard QC logs complete; minor reagent fridge probe calibration scheduled.', auditedAt: ago(11), meta: { leadAuditor: 'Eng. Mahmudul Haque', status: 'COMPLETED', nonConformities: 0 } },
    { standard: 'NABH', area: 'Surgical Safety & OT Sterilization', score: 89.4, findings: 'Two day-care charts lacked pre-induction airway reassessment stamp.', auditedAt: ago(19), meta: { leadAuditor: 'Dr. Arifur Rahman', status: 'FOLLOW_UP', nonConformities: 2 } },
    { standard: 'JCI', area: 'Emergency Triage & Resuscitation', score: 93.0, findings: 'Crash cart seals verified; defibrillator daily test logs 100% signed.', auditedAt: ago(28), meta: { leadAuditor: 'Dr. Mehjabin Sultana', status: 'COMPLETED', nonConformities: 0 } },
    { standard: 'ISO', area: 'Biomedical Equipment Calibration', score: 81.5, findings: 'CT gantry certificate renewal pending vendor sign-off.', auditedAt: ago(36), meta: { leadAuditor: 'Eng. Mahmudul Haque', status: 'ACTION_REQUIRED', nonConformities: 3 } },
  ];
  for (const a of newAudits) {
    if (auditKeys.has(`${a.standard}:${a.area}`)) continue;
    const created = await prisma.qualityAudit.create({
      data: { standard: a.standard, area: a.area, score: a.score, findings: a.findings, auditedAt: a.auditedAt },
    });
    await setMeta('qa_meta', created.id, a.meta);
  }

  // ── 3. CAPA Items ──────────────────────────────────────────────────────────
  const existingCapas = await prisma.cAPA.findMany();
  const capaTitles = new Set(existingCapas.map((c) => c.title.toLowerCase()));
  const newCapas = [
    { title: 'Complete Pre-Anesthesia Airway Documentation', rootCause: 'Day-care workflow skipped electronic checklist step', actionPlan: 'Make Mallampati & ASA score mandatory before OT slot release', owner: 'Dr. Rezaul Karim', dueDate: ahead(5), status: 'OPEN', meta: { code: 'CAPA-002', department: 'Anesthesiology', severity: 'HIGH', source: 'JCI Tracer Audit' } },
    { title: 'Reduce Night-Shift Inpatient Fall Events (Ward B)', rootCause: 'Delayed bed-alarm reset after evening mobility rounds', actionPlan: 'Deploy bedside fall-risk huddles and Morse reassessment alerts', owner: 'Senior Nurse Lead', dueDate: ago(2), status: 'IN_PROGRESS', meta: { code: 'CAPA-003', department: 'Internal Medicine', severity: 'CRITICAL', source: 'Incident Trend' } },
    { title: 'Renew CT Gantry Annual Calibration Certificate', rootCause: 'Vendor service window shifted during holiday schedule', actionPlan: 'Expedite certified physicist visit & lock contingency protocol', owner: 'Biomedical Engineer', dueDate: ahead(9), status: 'IN_PROGRESS', meta: { code: 'CAPA-004', department: 'Radiology', severity: 'HIGH', source: 'ISO Audit' } },
    { title: 'Close Panic Lab Callout Escalation Gap', rootCause: 'Single pager routing failed during handover', actionPlan: 'Add automated SMS escalation after 10 min unacknowledged alert', owner: 'Tariqul Hasan', dueDate: ahead(16), status: 'OPEN', meta: { code: 'CAPA-005', department: 'Laboratory', severity: 'MEDIUM', source: 'KPI Variance' } },
    { title: 'Standardize LASA Bin Labeling in Satellite Pharmacy', rootCause: 'New generic packaging closely matched existing stock', actionPlan: 'Apply tall-man lettering & separate shelf zones', owner: 'Nusrat Chowdhury', dueDate: ago(12), status: 'CLOSED', meta: { code: 'CAPA-006', department: 'Pharmacy', severity: 'MEDIUM', source: 'Near Miss Review', verificationNotes: 'Verified compliant during walk-through' } },
  ];
  for (const c of newCapas) {
    if (capaTitles.has(c.title.toLowerCase())) continue;
    const created = await prisma.cAPA.create({
      data: { title: c.title, rootCause: c.rootCause, actionPlan: c.actionPlan, owner: c.owner, dueDate: c.dueDate, status: c.status },
    });
    await setMeta('capa_meta', created.id, c.meta);
  }

  // ── 4. Safety Incidents ────────────────────────────────────────────────────
  const existingInc = await prisma.incident.count();
  if (existingInc < 4) {
    const incs = [
      { type: 'Patient Fall', severity: 'HIGH', description: 'Unassisted bedside transfer during night shift in Ward B; no fracture on X-ray.', reportedBy: 'Staff Nurse Ruma', status: 'INVESTIGATING', occurredAt: ago(3), meta: { department: 'Internal Medicine', category: 'Fall Safety' } },
      { type: 'Medication Near Miss', severity: 'MEDIUM', description: 'Look-alike vial intercepted at MAR barcode scan before administration.', reportedBy: 'Pharmacist Sadia', status: 'OPEN', occurredAt: ago(5), meta: { department: 'Pharmacy', category: 'Medication Safety' } },
      { type: 'Specimen Labeling', severity: 'LOW', description: 'Duplicate tube label flagged at hematology accessioning desk.', reportedBy: 'Lab Tech Rafiq', status: 'CLOSED', occurredAt: ago(9), meta: { department: 'Laboratory', category: 'Diagnostics' } },
    ];
    for (const i of incs) {
      const created = await prisma.incident.create({
        data: { type: i.type, severity: i.severity, description: i.description, reportedBy: i.reportedBy, status: i.status, occurredAt: i.occurredAt },
      });
      await setMeta('inc_meta', created.id, i.meta);
    }
  }

  // ── 5. Digital Consents (all 5 template categories & statuses) ────────────
  const existingConsents = await prisma.consent.count();
  if (existingConsents < 8 && patients.length >= 6) {
    const docNames = employees.map((e) => `Dr. ${e.firstName} ${e.lastName}`);
    const seeds = [
      {
        patientIdx: 0, title: 'Laparoscopic Cholecystectomy Surgical Consent', consentType: 'PROCEDURE', status: 'GRANTED', signedAt: ago(2),
        meta: { templateType: 'SURGICAL', displayStatus: 'SIGNED', witnessName: 'Nurse Sharmin Akter', witnessRole: 'OT Charge Nurse', clinicianName: docNames[0] ?? 'Dr. Kamrul Islam', clinicianRole: 'Consultant Surgeon', verifiedByClinician: true, verifiedAt: ago(2).toISOString(), encounterRef: 'SUR-2026-104 · OT Suite 2', procedureName: 'Laparoscopic Cholecystectomy', department: 'General Surgery', signatureMethod: 'Digital Pad (Patient)', language: 'English / Bengali', expiresAt: ahead(28).toISOString(), version: 'v3.2' },
      },
      {
        patientIdx: 1, title: 'General Anesthesia & Airway Management Consent', consentType: 'PROCEDURE', status: 'GRANTED', signedAt: ago(1),
        meta: { templateType: 'ANESTHESIA', displayStatus: 'PENDING', witnessName: 'Nurse Farzana Yasmin', witnessRole: 'Pre-Op Nurse', clinicianName: docNames[1] ?? 'Dr. Rezaul Karim', clinicianRole: 'Senior Anesthesiologist', verifiedByClinician: false, encounterRef: 'ADM-2026-218 · Surgical Ward Bed 305', procedureName: 'General Endotracheal Anesthesia', department: 'Anesthesiology', signatureMethod: 'Pending Patient Signature', language: 'Bengali', expiresAt: ahead(29).toISOString(), notes: 'Awaiting family representative review prior to morning induction.', version: 'v2.8' },
      },
      {
        patientIdx: 2, title: 'PRBC Blood Component Transfusion Consent', consentType: 'TRANSFUSION', status: 'GRANTED', signedAt: ago(3),
        meta: { templateType: 'BLOOD_TRANSFUSION', displayStatus: 'SIGNED', witnessName: 'Nurse Taslima Begum', witnessRole: 'ICU RN', clinicianName: docNames[2] ?? 'Dr. Farhana Rahman', clinicianRole: 'Intensivist', verifiedByClinician: true, verifiedAt: ago(3).toISOString(), encounterRef: 'ICU-2026-089 · ICU Bed 04', procedureName: '2 Units Packed Red Blood Cells', department: 'ICU & Critical Care', signatureMethod: 'Digital Pad (Guardian)', language: 'English / Bengali', expiresAt: ahead(4).toISOString(), version: 'v3.0' },
      },
      {
        patientIdx: 3, title: 'Discharge Against Medical Advice (AMA) Waiver', consentType: 'PROCEDURE', status: 'GRANTED', signedAt: ago(5),
        meta: { templateType: 'DISCHARGE_AMA', displayStatus: 'SIGNED', witnessName: 'Security Officer Hasan', witnessRole: 'Authorized Witness', clinicianName: docNames[3] ?? 'Dr. Imtiaz Ahmed', clinicianRole: 'Internal Medicine Specialist', verifiedByClinician: true, verifiedAt: ago(5).toISOString(), encounterRef: 'ADM-2026-197 · Ward A Bed 112', procedureName: 'Voluntary Early Discharge (AMA)', department: 'Internal Medicine', signatureMethod: 'Tablet Signature + Thumbprint', language: 'Bengali', expiresAt: ago(4).toISOString(), notes: 'Counseled extensively on acute cardiac decompensation risk; ER return instructions handed over.', version: 'v2.4' },
      },
      {
        patientIdx: 4, title: 'IV Iodinated Contrast CT Angiography Consent', consentType: 'PROCEDURE', status: 'GRANTED', signedAt: ago(1),
        meta: { templateType: 'IMAGING_CONTRAST', displayStatus: 'PENDING', witnessName: 'Tech. Jahidul Islam', witnessRole: 'Radiology Technologist', clinicianName: docNames[4] ?? 'Dr. Nafisa Zaman', clinicianRole: 'Radiologist', verifiedByClinician: false, encounterRef: 'RAD-2026-412 · CT Suite 1', procedureName: 'CT Pulmonary Angiogram with IV Contrast', department: 'Radiology', signatureMethod: 'Tablet Signature', language: 'English', expiresAt: ahead(13).toISOString(), notes: 'Confirm latest serum creatinine (eGFR > 60) prior to contrast bolus.', version: 'v2.1' },
      },
      {
        patientIdx: 5, title: 'Elective Coronary Angiography Consent', consentType: 'PROCEDURE', status: 'WITHDRAWN', signedAt: ago(10), withdrawnAt: ago(8),
        meta: { templateType: 'SURGICAL', displayStatus: 'REVOKED', witnessName: 'Nurse Marium Khatun', witnessRole: 'Cath Lab RN', clinicianName: docNames[5] ?? 'Dr. Tanvir Hossain', clinicianRole: 'Interventional Cardiologist', verifiedByClinician: true, verifiedAt: ago(10).toISOString(), encounterRef: 'CARD-2026-064 · Cath Lab 1', procedureName: 'Diagnostic Coronary Angiography', department: 'Cardiology', signatureMethod: 'Digital Pad (Patient)', language: 'English / Bengali', expiresAt: ahead(20).toISOString(), notes: 'Patient deferred procedure to seek second family opinion.', version: 'v3.2' },
      },
      {
        patientIdx: 6 % patients.length, title: 'MRI Gadolinium Contrast Safety Screening', consentType: 'PROCEDURE', status: 'EXPIRED', signedAt: ago(22),
        meta: { templateType: 'IMAGING_CONTRAST', displayStatus: 'EXPIRED', witnessName: 'Tech. Rubel Mia', witnessRole: 'MRI Technologist', clinicianName: docNames[4] ?? 'Dr. Nafisa Zaman', clinicianRole: 'Radiologist', verifiedByClinician: true, verifiedAt: ago(22).toISOString(), encounterRef: 'RAD-2026-305 · MRI Bay 2', procedureName: 'Brain MRI with Gadolinium', department: 'Radiology', signatureMethod: 'Digital Pad (Patient)', language: 'English', expiresAt: ago(8).toISOString(), notes: 'Re-consent required because prior validity window (14 days) elapsed.', version: 'v2.1' },
      },
      {
        patientIdx: 7 % patients.length, title: 'Platelet Concentrate Transfusion Consent', consentType: 'TRANSFUSION', status: 'GRANTED', signedAt: ago(2),
        meta: { templateType: 'BLOOD_TRANSFUSION', displayStatus: 'SIGNED', witnessName: 'Nurse Salma Akter', witnessRole: 'Oncology RN', clinicianName: docNames[0] ?? 'Dr. Farhana Rahman', clinicianRole: 'Hematologist', verifiedByClinician: true, verifiedAt: ago(2).toISOString(), encounterRef: 'ONC-2026-051 · Day Care Unit', procedureName: 'Single Donor Platelet Infusion', department: 'Oncology', signatureMethod: 'Digital Pad (Patient)', language: 'English / Bengali', expiresAt: ahead(5).toISOString(), version: 'v3.0' },
      },
    ];

    for (const s of seeds) {
      const p = patients[s.patientIdx];
      if (!p) continue;
      const created = await prisma.consent.create({
        data: {
          patientId: p.id,
          consentType: s.consentType,
          title: s.title,
          status: s.status,
          signedAt: s.signedAt,
          withdrawnAt: (s as { withdrawnAt?: Date }).withdrawnAt ?? null,
        },
      });
      await setMeta('consent_meta', created.id, s.meta);
    }
  }

  // ── 6. Grievances & Feedback ──────────────────────────────────────────────
  const existingGrv = await prisma.grievance.count();
  if (existingGrv < 6) {
    const grvs = [
      { source: 'DESK', category: 'Clinical', summary: 'Delayed physician review following post-op fever spike in Ward B overnight.', status: 'ESCALATED', resolution: null, createdAt: ago(1), meta: { caseCode: 'GRV-002', severity: 'CRITICAL', reporterName: 'Md. Shahidul Islam', reporterType: 'FAMILY', patientCode: patients[0]?.patientCode ?? 'PAT-0001', contactPhone: '+8801711-224490', assignedOwner: 'Chief Medical Officer', department: 'Internal Medicine', slaTargetHours: 4, slaDueAt: new Date(Date.now() - 2 * hrMs).toISOString(), escalatedReason: 'SLA exceeded without night-duty escalation acknowledgement' } },
      { source: 'QR', category: 'Wait Time', summary: 'OPD Cardiology queue exceeded 95 minutes past confirmed appointment slot.', status: 'INVESTIGATING', resolution: null, createdAt: ago(0), meta: { caseCode: 'GRV-003', severity: 'MEDIUM', reporterName: 'Ayesha Siddiqua', reporterType: 'PATIENT', patientCode: patients[1]?.patientCode ?? 'PAT-0002', contactPhone: '+8801812-883321', assignedOwner: 'OPD Floor Manager', department: 'Cardiology', slaTargetHours: 24, slaDueAt: new Date(Date.now() + 18 * hrMs).toISOString() } },
      { source: 'WEB', category: 'Hygiene', summary: 'Restroom dispenser near Diagnostic Waiting Lounge remained empty for two hours.', status: 'RESOLVED', resolution: 'Housekeeping supervisor dispatched rapid-clean team and increased hourly checklist rounds.', createdAt: ago(4), meta: { caseCode: 'GRV-004', severity: 'LOW', reporterName: 'Sajib Chowdhury', reporterType: 'VISITOR', assignedOwner: 'Housekeeping Supervisor', department: 'Housekeeping', slaTargetHours: 48, slaDueAt: ago(2).toISOString(), resolvedAt: ago(3).toISOString() } },
      { source: 'SMS', category: 'Staff Behavior', summary: 'Discourteous tone reported at emergency registration counter during admission.', status: 'INVESTIGATING', resolution: null, createdAt: ago(0), meta: { caseCode: 'GRV-005', severity: 'HIGH', reporterName: 'Nasrin Sultana', reporterType: 'FAMILY', patientCode: patients[3]?.patientCode ?? 'PAT-0004', contactPhone: '+8801911-557701', assignedOwner: 'Patient Relations Officer', department: 'Emergency', slaTargetHours: 12, slaDueAt: new Date(Date.now() + 6 * hrMs).toISOString() } },
      { source: 'WEB', category: 'Billing', summary: 'Duplicate radiology film fee appeared on interim discharge estimate.', status: 'RESOLVED', resolution: 'Billing desk audited RIS order ID, removed duplicate charge, and issued revised receipt.', createdAt: ago(6), meta: { caseCode: 'GRV-006', severity: 'MEDIUM', reporterName: 'Rashed Khan', reporterType: 'PATIENT', patientCode: patients[4]?.patientCode ?? 'PAT-0005', assignedOwner: 'Patient Billing Desk', department: 'Billing & Finance', slaTargetHours: 24, slaDueAt: ago(5).toISOString(), resolvedAt: ago(5).toISOString() } },
      { source: 'QR', category: 'Wait Time', summary: 'Evening pharmacy counter queue moved slowly during shift change.', status: 'OPEN', resolution: null, createdAt: ago(0), meta: { caseCode: 'GRV-007', severity: 'LOW', reporterName: 'Farid Uddin', reporterType: 'PATIENT', assignedOwner: 'Chief Pharmacist', department: 'Pharmacy', slaTargetHours: 48, slaDueAt: new Date(Date.now() + 41 * hrMs).toISOString() } },
    ];
    for (const g of grvs) {
      const created = await prisma.grievance.create({
        data: { source: g.source, category: g.category, summary: g.summary, status: g.status, resolution: g.resolution, createdAt: g.createdAt },
      });
      await setMeta('grv_meta', created.id, g.meta);
    }
  }

  const existingFb = await prisma.feedback.count();
  if (existingFb < 12) {
    const feedbacks = [
      { rating: 5, npsScore: 10, comment: 'Cardiac ICU nurses explained every medication clearly and checked on us constantly.', dept: 'ICU & Critical Care', ch: 'Discharge Desk' },
      { rating: 5, npsScore: 9, comment: 'Smooth admission and spotless private room throughout recovery.', dept: 'Inpatient Nursing', ch: 'Patient Portal' },
      { rating: 5, npsScore: 10, comment: 'Dr. Rahman spent extra time answering all our pre-surgery questions.', dept: 'Surgery', ch: 'SMS Follow-Up' },
      { rating: 4, npsScore: 8, comment: 'Very good diagnostics and fast lab report delivery on the app.', dept: 'Laboratory', ch: 'QR Survey' },
      { rating: 4, npsScore: 7, comment: 'Clinicians were wonderful; parking during morning peak was slightly crowded.', dept: 'Outpatient Clinic', ch: 'QR Survey' },
      { rating: 5, npsScore: 9, comment: 'Clear billing breakdown and helpful insurance desk coordination.', dept: 'Billing & Finance', ch: 'Discharge Desk' },
      { rating: 3, npsScore: 6, comment: 'Appointment started 35 minutes late but consultation itself was thorough.', dept: 'Outpatient Clinic', ch: 'SMS Follow-Up' },
      { rating: 2, npsScore: 4, comment: 'Pharmacy wait during evening handover took longer than expected.', dept: 'Pharmacy', ch: 'QR Survey' },
      { rating: 5, npsScore: 10, comment: 'Emergency triage team responded immediately and kept our family updated.', dept: 'Emergency', ch: 'SMS Follow-Up' },
      { rating: 4, npsScore: 8, comment: 'Clean imaging lounge and reassuring MRI technologist.', dept: 'Radiology', ch: 'Patient Portal' },
      { rating: 5, npsScore: 9, comment: 'Physiotherapy progress tracking made post-knee rehab easy to follow.', dept: 'Physiotherapy', ch: 'Patient Portal' },
      { rating: 3, npsScore: 5, comment: 'Expected clearer follow-up SMS for lab results.', dept: 'Laboratory', ch: 'QR Survey' },
    ];
    for (let i = 0; i < feedbacks.length; i++) {
      const f = feedbacks[i];
      const created = await prisma.feedback.create({
        data: {
          patientId: patients[i % Math.max(1, patients.length)]?.id ?? null,
          rating: f.rating,
          npsScore: f.npsScore,
          comment: f.comment,
          createdAt: ago(i * 2),
        },
      });
      await setMeta('fb_meta', created.id, { department: f.dept, channel: f.ch });
    }
  }

  console.log('Governance seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
