import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function main() {
  const depts = await prisma.department.findMany();
  const emps = await prisma.employee.findMany({ orderBy: { employeeCode: 'asc' }, take: 20 });
  const providers = await prisma.insuranceProvider.findMany();
  const patients = await prisma.patient.findMany({ take: 6 });

  if ((await prisma.budget.count()) === 0 && depts.length > 0) {
    for (const [i, d] of depts.entries()) {
      await prisma.budget.create({ data: { departmentId: d.id, fiscalYear: 2026, allocated: d.budget, spent: Math.round(d.budget * (0.42 + i * 0.06)) } });
    }
  }
  if ((await prisma.fixedAsset.count()) === 0) {
    await prisma.fixedAsset.createMany({
      data: [
        { assetTag: 'FA-2026-001', name: 'MRI Scanner 3T', category: 'Medical Imaging', purchaseCost: 1450000, purchaseDate: new Date('2024-03-12'), depreciation: 145000, status: 'ACTIVE' },
        { assetTag: 'FA-2026-002', name: 'Backup Diesel Generator', category: 'Facility', purchaseCost: 220000, purchaseDate: new Date('2023-07-01'), depreciation: 44000, status: 'ACTIVE' },
      ],
    });
  }
  if ((await prisma.taxFiling.count()) === 0) {
    await prisma.taxFiling.createMany({
      data: [
        { period: '2026-Q3', taxType: 'VAT', amount: 18420, status: 'FILED' },
        { period: '2026-Q4', taxType: 'VAT', amount: 21300, status: 'PENDING' },
      ],
    });
  }
  if ((await prisma.payerContract.count()) === 0 && providers.length > 0) {
    const schedules = ['Tier-1 Hospital Rate', 'Preferred PPO Network', 'Government Tariff', 'Guardian Capitated Network', 'Corporate TPA Plus'];
    for (let i = 0; i < providers.length; i++) {
      const p = providers[i];
      const expiringSoon = i === 3;
      await prisma.payerContract.create({
        data: {
          providerId: p.id,
          name: `${p.name} Standard TPA`,
          feeSchedule: schedules[i % schedules.length],
          validFrom: new Date('2025-01-01'),
          validUntil: expiringSoon ? new Date(Date.now() + 28 * 86400000) : new Date('2027-12-31'),
        },
      });
    }
  }
  if ((await prisma.qualityIndicator.count()) === 0) {
    await prisma.qualityIndicator.createMany({
      data: [
        { name: 'Hand Hygiene Compliance', target: 90, actual: 92.4, unit: '%', period: 'Dec 2026' },
        { name: 'ER Triage Wait Time', target: 15, actual: 11.2, unit: 'min', period: 'Dec 2026' },
      ],
    });
    await prisma.qualityAudit.createMany({
      data: [
        { standard: 'NABH', area: 'Patient Safety & IPC', score: 94.5, findings: 'Minor documentation delay in Ward A.' },
        { standard: 'JCI', area: 'Medication Management', score: 91.0, findings: 'FEFO batch rotation verified compliant.' },
      ],
    });
    await prisma.cAPA.create({
      data: { title: 'Standardize High-Alert Med Double Check', rootCause: 'Shift handover gap', actionPlan: 'Digital co-sign checklist in MAR', owner: 'Nursing Lead', status: 'IN_PROGRESS' },
    });
    await prisma.incident.create({
      data: { type: 'Near Miss', severity: 'LOW', description: 'Barcode label smudge caught prior to draw.', reportedBy: 'Lab Tech', status: 'CLOSED' },
    });
  }
  if ((await prisma.consent.count()) === 0 && patients.length > 0) {
    await prisma.consent.create({ data: { patientId: patients[0].id, consentType: 'PROCEDURE', title: 'General Surgical Consent', status: 'GRANTED' } });
  }
  if ((await prisma.grievance.count()) === 0) {
    await prisma.grievance.create({ data: { source: 'QR', category: 'Billing', summary: 'Clarification requested on itemized lab charge.', status: 'OPEN' } });
    await prisma.feedback.create({ data: { rating: 5, npsScore: 9, comment: 'Attentive nursing staff and clean ward.' } });
  }
  if ((await prisma.clinicalAudit.count()) === 0) {
    await prisma.clinicalAudit.create({ data: { title: 'Antibiotic Stewardship Review', department: 'ICU', sampleSize: 40, compliance: 88.5 } });
  }
  if ((await prisma.integrationEndpoint.count()) === 0) {
    await prisma.integrationEndpoint.createMany({
      data: [
        { name: 'National Health Exchange', protocol: 'FHIR_R4', url: 'https://fhir.health.local/r4', isActive: true },
        { name: 'Central Lab Analyzer Bridge', protocol: 'HL7_V2', url: 'mllp://10.0.10.22:2575', isActive: true },
      ],
    });
    await prisma.hL7Message.create({ data: { messageType: 'ORU^R01', payload: 'MSH|^~\\&|LIS|HMS|...CBC Result', status: 'PROCESSED' } });
    await prisma.fHIRResource.create({ data: { resourceType: 'Patient', externalId: 'PAT-0001', bodyJson: '{"resourceType":"Patient","active":true}' } });
  }
  if ((await prisma.mPI_Match.count()) === 0 && patients.length >= 2) {
    await prisma.mPI_Match.create({ data: { patientAId: patients[0].id, patientBId: patients[1].id, confidence: 0.62, status: 'PENDING' } });
  }
  if ((await prisma.deviceFeed.count()) === 0 && patients.length > 0) {
    await prisma.deviceFeed.createMany({
      data: [
        { deviceCode: 'MON-ICU-01', patientId: patients[0].id, metric: 'SpO2', value: '98%' },
        { deviceCode: 'MON-ICU-01', patientId: patients[0].id, metric: 'HR', value: '74 bpm' },
      ],
    });
  }
  if ((await prisma.lead.count()) === 0) {
    await prisma.lead.create({ data: { name: 'Corporate Wellness Inquiry', phone: '+8801711009988', source: 'Website', status: 'QUALIFIED' } });
    await prisma.campaign.create({ data: { name: 'Winter Cardiac Screening Camp', channel: 'SMS / Email', status: 'ACTIVE', reach: 1450 } });
    await prisma.referral.create({ data: { direction: 'INBOUND', provider: 'City Care Clinic', status: 'PENDING' } });
    await prisma.healthPackage.createMany({
      data: [
        { name: 'Executive Health Check', description: 'CBC, LFT, Lipid, ECG, Chest X-Ray', price: 149 },
        { name: 'Comprehensive Cardiac Panel', description: 'Echo, TMT, Lipid Profile, Consult', price: 229 },
      ],
    });
  }
  if ((await prisma.recruitment.count()) === 0) {
    await prisma.recruitment.createMany({
      data: [
        { jobTitle: 'ICU Staff Nurse', department: 'Critical Care', vacancies: 4, status: 'OPEN', applicants: 18 },
        { jobTitle: 'Consultant Radiologist', department: 'Radiology', vacancies: 1, status: 'INTERVIEWING', applicants: 6 },
      ],
    });
  }
  if ((await prisma.trainingRecord.count()) === 0 && emps.length > 0) {
    const courses = [
      { title: 'BLS / Basic Life Support Renewal', category: 'Clinical Safety', mandatory: true },
      { title: 'ACLS Advanced Cardiac Life Support', category: 'Critical Care', mandatory: true },
      { title: 'Infection Prevention & Control (IPC)', category: 'Patient Safety', mandatory: true },
      { title: 'Fire & Hospital Evacuation Drill', category: 'Facility Safety', mandatory: true },
      { title: 'HIPAA & Patient Data Privacy', category: 'Compliance', mandatory: true },
      { title: 'Radiation Safety & ALARA Protocol', category: 'Diagnostics', mandatory: false },
    ];
    for (let i = 0; i < Math.min(14, emps.length); i++) {
      const c = courses[i % courses.length];
      const status = i % 5 === 4 ? 'SCHEDULED' : i % 5 === 3 ? 'IN_PROGRESS' : 'COMPLETED';
      const completedAt = status === 'COMPLETED' ? new Date(Date.now() - (i * 12 + 8) * 86400000) : null;
      const rec = await prisma.trainingRecord.create({
        data: {
          employeeId: emps[i].id,
          title: c.title,
          category: c.category,
          status,
          score: status === 'COMPLETED' ? 88 + (i % 11) : null,
          completedAt,
        },
      });
      await prisma.setting.upsert({
        where: { key: `training_meta:${rec.id}` },
        update: { value: JSON.stringify({ mandatory: c.mandatory, expiryDate: completedAt ? new Date(completedAt.getTime() + 365 * 86400000).toISOString() : undefined }) },
        create: { key: `training_meta:${rec.id}`, group: 'META', value: JSON.stringify({ mandatory: c.mandatory, expiryDate: completedAt ? new Date(completedAt.getTime() + 365 * 86400000).toISOString() : undefined }) },
      });
    }
  }
  if ((await prisma.privilege.count()) === 0 && emps.length >= 8) {
    const scopes = [
      'Inpatient Admission & ICU Management',
      'Emergency Resuscitation & Intubation',
      'Orthopedic Surgical Procedures',
      'Pediatric Inpatient & NICU Coverage',
      'Neurology Thrombolysis & Stroke Care',
      'Internal Medicine & Critical Consults',
      'General & Laparoscopic Surgery',
      'Obstetric Delivery & C-Section',
    ];
    for (let i = 0; i < 8; i++) {
      await prisma.privilege.create({
        data: { employeeId: emps[i].id, privilege: scopes[i], status: 'ACTIVE' },
      });
    }
  }
  if (emps.length >= 16) {
    const existingNurseCreds = await prisma.credential.count({ where: { employeeId: emps[8].id } });
    if (existingNurseCreds === 0) {
      for (let i = 8; i < 14; i++) {
        const expDays = i === 9 ? 42 : i === 12 ? 21 : 300 + i * 25;
        const verified = i !== 13;
        const cred = await prisma.credential.create({
          data: {
            employeeId: emps[i].id,
            name: i < 10 ? 'Registered Nurse & CCRN Certification' : 'Registered Nurse License (RN)',
            issuer: 'BNMC Nursing Council',
            expiryDate: new Date(Date.now() + expDays * 86400000),
            verified,
          },
        });
        await prisma.setting.upsert({
          where: { key: `cred_meta:${cred.id}` },
          update: {},
          create: {
            key: `cred_meta:${cred.id}`,
            group: 'META',
            value: JSON.stringify({
              licenseNumber: `RN-${202600 + i}`,
              issueDate: new Date(Date.now() - 400 * 86400000).toISOString(),
              committeeApproved: verified,
              verifiedBy: verified ? 'credentialing@evercare-hms.com' : undefined,
              verifiedAt: verified ? new Date().toISOString() : undefined,
            }),
          },
        });
      }
    }
  }
  if ((await prisma.disasterRecoveryDrill.count()) === 0) {
    await prisma.disasterRecoveryDrill.create({ data: { rtoMinutes: 18, rpoMinutes: 5, passed: true } });
  }
  console.log('Phase 5 seed complete!');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
