import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function main() {
  const [patients, employees, users, admissions, beds, surgeries, radOrders, labOrders, medicines, payments, providers, bloodUnits] =
    await Promise.all([
      prisma.patient.findMany({ take: 20, select: { id: true } }),
      prisma.employee.findMany({ take: 15, select: { id: true } }),
      prisma.user.findMany({ take: 10, select: { id: true } }),
      prisma.admission.findMany({ take: 6, select: { id: true, bedId: true } }),
      prisma.bed.findMany({ take: 10, select: { id: true } }),
      prisma.surgery.findMany({ take: 8, select: { id: true } }),
      prisma.radiologyOrder.findMany({ take: 10, select: { id: true, modality: true } }),
      prisma.labOrder.findMany({ take: 10, select: { id: true } }),
      prisma.medicine.findMany({ take: 15, select: { id: true } }),
      prisma.payment.findMany({ take: 10, select: { id: true, amount: true } }),
      prisma.insuranceProvider.findMany({ take: 5, select: { id: true } }),
      prisma.bloodUnit.findMany({ take: 6, select: { id: true } }),
    ]);

  const seedIfEmpty = async (label: string, countFn: () => Promise<number>, run: () => Promise<void>) => {
    const c = await countFn();
    if (c > 0) {
      console.log(`  skip ${label} (already ${c})`);
      return;
    }
    await run();
    const after = await countFn();
    console.log(`  seeded ${label}: ${after}`);
  };

  await seedIfEmpty('EmployeeDocument', () => prisma.employeeDocument.count(), async () => {
    await prisma.employeeDocument.createMany({
      data: employees.slice(0, 6).map((e, i) => ({
        employeeId: e.id,
        title: ['Medical License', 'Employment Contract', 'BLS Certificate', 'NID Copy', 'Vaccination Record', 'Joining Letter'][i % 6],
        docType: ['LICENSE', 'CONTRACT', 'CERTIFICATION', 'ID', 'HEALTH', 'HR'][i % 6],
        fileUrl: `/uploads/employee/doc-${i + 1}.pdf`,
      })),
    });
  });

  await seedIfEmpty('PerformanceReview', () => prisma.performanceReview.count(), async () => {
    await prisma.performanceReview.createMany({
      data: employees.slice(0, 6).map((e, i) => ({
        employeeId: e.id,
        reviewerId: employees[0]?.id ?? null,
        period: i % 2 === 0 ? '2026-Q3' : '2026-Q4',
        rating: Number((3.8 + (i % 3) * 0.4).toFixed(1)),
        strengths: 'Strong patient communication and timely documentation.',
        improvements: 'Reduce turnaround time during peak OPD hours.',
        goals: 'Complete CME workshop and mentor junior staff.',
        status: 'COMPLETED',
      })),
    });
  });

  await seedIfEmpty('PatientVisit', () => prisma.patientVisit.count(), async () => {
    const types = ['OPD', 'IPD', 'EMERGENCY', 'TELEHEALTH'];
    const statuses = ['OPEN', 'COMPLETED', 'IN_PROGRESS', 'COMPLETED'];
    await prisma.patientVisit.createMany({
      data: patients.slice(0, 12).map((p, i) => ({
        patientId: p.id,
        visitType: types[i % types.length],
        visitDate: new Date(Date.now() - i * 86400000),
        reason: ['Routine follow-up', 'Fever and cough', 'Post-op check', 'BP monitoring'][i % 4],
        doctorId: employees[i % employees.length]?.id ?? null,
        status: statuses[i % statuses.length],
      })),
    });
  });

  await seedIfEmpty('Vital', () => prisma.vital.count(), async () => {
    await prisma.vital.createMany({
      data: patients.slice(0, 12).map((p, i) => ({
        patientId: p.id,
        recordedAt: new Date(Date.now() - i * 3600000 * 4),
        temperatureC: Number((36.4 + (i % 5) * 0.3).toFixed(1)),
        heartRate: 68 + (i % 6) * 6,
        bpSystolic: 112 + (i % 5) * 6,
        bpDiastolic: 72 + (i % 4) * 4,
        respRate: 14 + (i % 5),
        spo2: 96 + (i % 4),
        weightKg: 54 + (i % 8) * 5,
        heightCm: 158 + (i % 7) * 4,
        recordedBy: employees[i % employees.length]?.id ?? null,
      })),
    });
  });

  // Ensure every currently admitted inpatient has at least one baseline vital reading
  const activeAdmissions = await prisma.admission.findMany({
    where: { status: 'ADMITTED' },
    select: { patientId: true },
  });
  const admittedIds = Array.from(new Set(activeAdmissions.map((a) => a.patientId)));
  if (admittedIds.length > 0) {
    const existingVitals = await prisma.vital.findMany({
      where: { patientId: { in: admittedIds } },
      select: { patientId: true },
      distinct: ['patientId'],
    });
    const hasVitalSet = new Set(existingVitals.map((v) => v.patientId));
    const missingIds = admittedIds.filter((id) => !hasVitalSet.has(id));
    if (missingIds.length > 0) {
      await prisma.vital.createMany({
        data: missingIds.map((patientId, i) => ({
          patientId,
          recordedAt: new Date(Date.now() - (i + 1) * 3600000 * 2),
          temperatureC: Number((36.6 + (i % 4) * 0.2).toFixed(1)),
          heartRate: 72 + (i % 5) * 5,
          bpSystolic: 118 + (i % 4) * 6,
          bpDiastolic: 76 + (i % 3) * 4,
          respRate: 16 + (i % 3),
          spo2: 97 + (i % 3),
          weightKg: 58 + (i % 6) * 4,
          heightCm: 162 + (i % 5) * 3,
          recordedBy: employees[i % Math.max(1, employees.length)]?.id ?? null,
        })),
      });
      console.log(`  backfilled baseline vitals for ${missingIds.length} admitted patients`);
    }
  }

  await seedIfEmpty('Diagnosis', () => prisma.diagnosis.count(), async () => {
    const icd = [
      ['I10', 'Essential (primary) hypertension', 'CHRONIC'],
      ['E11.9', 'Type 2 diabetes mellitus without complications', 'CHRONIC'],
      ['J06.9', 'Acute upper respiratory infection', 'ACTIVE'],
      ['K21.9', 'Gastro-esophageal reflux disease', 'RESOLVED'],
      ['J45.909', 'Unspecified asthma, uncomplicated', 'CHRONIC'],
      ['M54.5', 'Low back pain', 'ACTIVE'],
    ];
    await prisma.diagnosis.createMany({
      data: patients.slice(0, 12).map((p, i) => ({
        patientId: p.id,
        icd10Code: icd[i % icd.length][0],
        description: icd[i % icd.length][1],
        status: icd[i % icd.length][2],
        diagnosedAt: new Date(Date.now() - i * 86400000 * 3),
      })),
    });
  });

  await seedIfEmpty('PatientInsurance', () => prisma.patientInsurance.count(), async () => {
    if (!providers.length) return;
    await prisma.patientInsurance.createMany({
      data: patients.slice(0, 8).map((p, i) => ({
        patientId: p.id,
        providerId: providers[i % providers.length].id,
        policyNumber: `POL-2026-${String(1001 + i)}`,
        groupNumber: `GRP-${10 + (i % 3)}`,
        coveragePct: [70, 80, 90, 100][i % 4],
        validFrom: new Date('2026-01-01'),
        validUntil: new Date('2027-12-31'),
        isPrimary: true,
      })),
    });
  });

  await seedIfEmpty('Document', () => prisma.document.count(), async () => {
    await prisma.document.createMany({
      data: patients.slice(0, 8).map((p, i) => ({
        patientId: p.id,
        title: ['Discharge Summary', 'Consent Form', 'Lab Report Scan', 'Referral Letter'][i % 4],
        category: ['CLINICAL', 'CONSENT', 'LAB', 'REFERRAL'][i % 4],
        version: 1,
        fileUrl: `/uploads/dms/patient-doc-${i + 1}.pdf`,
        mimeType: 'application/pdf',
        legalHold: i === 0,
        uploadedBy: users[0]?.id ?? null,
      })),
    });
  });

  await seedIfEmpty('BedTransfer', () => prisma.bedTransfer.count(), async () => {
    if (beds.length < 2 || !admissions.length) return;
    await prisma.bedTransfer.createMany({
      data: admissions.slice(0, 4).map((a, i) => ({
        admissionId: a.id,
        fromBedId: a.bedId,
        toBedId: beds.find((b) => b.id !== a.bedId)?.id ?? beds[(i + 1) % beds.length].id,
        reason: ['Stepped down from ICU', 'Isolation requirement', 'Patient preference', 'Ward balancing'][i % 4],
      })),
    });
  });

  await seedIfEmpty('SurgeryTeam', () => prisma.surgeryTeam.count(), async () => {
    if (!surgeries.length || employees.length < 3) return;
    const rows = [];
    for (const s of surgeries.slice(0, 5)) {
      rows.push(
        { surgeryId: s.id, employeeId: employees[0].id, role: 'LEAD_SURGEON' },
        { surgeryId: s.id, employeeId: employees[1].id, role: 'ANESTHESIOLOGIST' },
        { surgeryId: s.id, employeeId: employees[2].id, role: 'SCRUB_NURSE' }
      );
    }
    await prisma.surgeryTeam.createMany({ data: rows });
  });

  await seedIfEmpty('ImagingStudy', () => prisma.imagingStudy.count(), async () => {
    if (!radOrders.length) return;
    await prisma.imagingStudy.createMany({
      data: radOrders.slice(0, 8).map((r, i) => ({
        radiologyOrderId: r.id,
        dicomPath: `/uploads/dicom/study-${i + 1}.dcm`,
        modality: (r as any).modality || ['XRAY', 'CT', 'MRI', 'USG'][i % 4],
        studyUid: `1.2.840.113619.2.55.3.${1000 + i}`,
      })),
    });
  });

  await seedIfEmpty('Specimen', () => prisma.specimen.count(), async () => {
    if (!labOrders.length) return;
    await prisma.specimen.createMany({
      data: labOrders.slice(0, 8).map((l, i) => ({
        labOrderId: l.id,
        barcode: `SPEC-2026-${String(5001 + i)}`,
        sampleType: ['BLOOD', 'URINE', 'SERUM', 'SWAB'][i % 4],
        status: ['RECEIVED', 'PROCESSING', 'COMPLETED', 'RECEIVED'][i % 4],
      })),
    });
  });

  await seedIfEmpty('StockMovement', () => prisma.stockMovement.count(), async () => {
    if (!medicines.length) return;
    const types = ['IN', 'DISPENSE', 'ADJUSTMENT', 'OUT'];
    await prisma.stockMovement.createMany({
      data: medicines.slice(0, 12).map((m, i) => ({
        medicineId: m.id,
        type: types[i % types.length],
        quantity: (i % 4 === 0 ? 100 : 10 + i * 2),
        reference: `REF-STK-${202600 + i}`,
        notes: ['Initial restock', 'OPD pharmacy dispense', 'Physical count adjustment', 'Ward issue'][i % 4],
        createdAt: new Date(Date.now() - (i * 36 + 5) * 3600000),
      })),
    });
  });

  await seedIfEmpty('Refund', () => prisma.refund.count(), async () => {
    if (!payments.length) return;
    await prisma.refund.createMany({
      data: payments.slice(0, 3).map((p, i) => ({
        paymentId: p.id,
        amount: Math.max(50, Number((p.amount * 0.1).toFixed(2))),
        reason: ['Overpayment adjustment', 'Cancelled lab test', 'Insurance co-pay reversal'][i % 3],
        status: ['APPROVED', 'COMPLETED', 'PENDING'][i % 3],
      })),
    });
  });

  await seedIfEmpty('Crossmatch', () => prisma.crossmatch.count(), async () => {
    if (!bloodUnits.length || !patients.length) return;
    await prisma.crossmatch.createMany({
      data: bloodUnits.slice(0, 5).map((u, i) => ({
        patientId: patients[i % patients.length].id,
        unitId: u.id,
        compatible: i !== 3,
      })),
    });
  });

  await seedIfEmpty('Message', () => prisma.message.count(), async () => {
    if (users.length < 2) return;
    await prisma.message.createMany({
      data: [
        { senderId: users[0].id, receiverId: users[1].id, body: 'Morning handover notes are ready for Ward A.', isRead: true },
        { senderId: users[1].id, receiverId: users[0].id, body: 'Received, checking ICU bed availability now.', isRead: false },
        { senderId: users[0].id, receiverId: users[Math.min(2, users.length - 1)].id, body: 'Please approve the pending radiology urgent order.', isRead: false },
        { senderId: users[Math.min(2, users.length - 1)].id, receiverId: users[0].id, body: 'Approved and routed to CT unit.', isRead: true },
      ],
    });
  });

  await seedIfEmpty('Report', () => prisma.report.count(), async () => {
    await prisma.report.createMany({
      data: [
        { name: 'Daily Census Summary', type: 'OPERATIONS', fileUrl: '/uploads/reports/daily-census.pdf' },
        { name: 'Monthly Revenue Breakdown', type: 'FINANCE', fileUrl: '/uploads/reports/monthly-revenue.csv' },
        { name: 'Lab Turnaround Time Report', type: 'CLINICAL', fileUrl: '/uploads/reports/lab-tat.pdf' },
        { name: 'Pharmacy Low-Stock Alert', type: 'INVENTORY', fileUrl: '/uploads/reports/low-stock.csv' },
      ],
    });
  });

  await seedIfEmpty('Queue', () => prisma.queue.count(), async () => {
    await prisma.queue.createMany({
      data: [
        { tokenNumber: 'OPD-001', department: 'General Medicine', status: 'IN_PROGRESS' },
        { tokenNumber: 'OPD-002', department: 'General Medicine', status: 'WAITING' },
        { tokenNumber: 'CARD-001', department: 'Cardiology', status: 'WAITING' },
        { tokenNumber: 'PED-001', department: 'Pediatrics', status: 'COMPLETED' },
        { tokenNumber: 'ORTH-001', department: 'Orthopedics', status: 'WAITING' },
        { tokenNumber: 'LAB-001', department: 'Laboratory', status: 'WAITING' },
      ],
    });
  });

  // 1) Reconcile Invoice.paidAmount and Invoice.status with gross payments minus refunds
  const allInvoices = await prisma.invoice.findMany({
    where: { status: { not: 'VOID' } },
    include: { payments: { include: { refunds: true } } },
  });
  let reconciledInvoices = 0;
  for (const inv of allInvoices) {
    if (inv.payments.length === 0) continue;
    const grossPaid = inv.payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const refunded = inv.payments.reduce(
      (s, p) => s + p.refunds.reduce((rs, r) => rs + Number(r.amount ?? 0), 0),
      0,
    );
    const netPaid = Math.max(0, Number((grossPaid - refunded).toFixed(2)));
    const total = Number(inv.totalAmount ?? 0);
    const nextStatus =
      netPaid >= total - 0.01 ? 'PAID' : netPaid > 0 ? 'PARTIAL' : inv.status === 'OVERDUE' ? 'OVERDUE' : 'UNPAID';
    if (Math.abs(Number(inv.paidAmount ?? 0) - netPaid) > 0.009 || inv.status !== nextStatus) {
      await prisma.invoice.update({
        where: { id: inv.id },
        data: { paidAmount: netPaid, status: nextStatus },
      });
      reconciledInvoices += 1;
    }
  }
  console.log(`  reconciled invoices: ${reconciledInvoices}`);

  // 2) Backfill missing claim_meta:<id> entries in Setting for InsuranceClaim rows
  const claims = await prisma.insuranceClaim.findMany({
    include: { invoice: { select: { patientId: true } } },
    orderBy: { submittedAt: 'asc' },
  });
  const patientIns = await prisma.patientInsurance.findMany({
    where: { isPrimary: true },
    select: { patientId: true, policyNumber: true },
  });
  const policyByPatient = new Map(patientIns.map((pi) => [pi.patientId, pi.policyNumber]));
  const icdPairs: Array<[string, string]> = [
    ['I10', '99213'],
    ['E11.9', '99214'],
    ['J06.9', '99203'],
    ['K21.9', '43239'],
    ['J45.909', '94010'],
    ['M54.5', '97110'],
  ];
  let backfilledClaims = 0;
  for (let i = 0; i < claims.length; i++) {
    const c = claims[i];
    const key = `claim_meta:${c.id}`;
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (existing) {
      try {
        const parsed = JSON.parse(existing.value);
        if (parsed.policyNumber && parsed.preAuthNumber && parsed.icd10Code && parsed.cptCode) continue;
        const [icd, cpt] = icdPairs[i % icdPairs.length];
        await prisma.setting.update({
          where: { key },
          data: {
            value: JSON.stringify({
              ...parsed,
              policyNumber: parsed.policyNumber || policyByPatient.get(c.invoice.patientId) || `POL-2026-${String(2001 + i)}`,
              preAuthNumber: parsed.preAuthNumber || `PA-2026-${String(4101 + i)}`,
              icd10Code: parsed.icd10Code || icd,
              cptCode: parsed.cptCode || cpt,
            }),
          },
        });
        backfilledClaims += 1;
        continue;
      } catch {
        // overwrite malformed JSON below
      }
    }
    const [icd, cpt] = icdPairs[i % icdPairs.length];
    const meta = {
      policyNumber: policyByPatient.get(c.invoice.patientId) || `POL-2026-${String(2001 + i)}`,
      preAuthNumber: `PA-2026-${String(4101 + i)}`,
      icd10Code: icd,
      cptCode: cpt,
      decisionDate: ['APPROVED', 'PARTIAL', 'REJECTED', 'PAID'].includes(c.status) ? c.updatedAt.toISOString() : undefined,
    };
    await prisma.setting.upsert({
      where: { key },
      update: { value: JSON.stringify(meta) },
      create: { key, value: JSON.stringify(meta), group: 'META' },
    });
    backfilledClaims += 1;
  }
  console.log(`  backfilled claim_meta: ${backfilledClaims}`);

  // 3) Backfill missing radiology_meta:<id> entries in Setting for RadiologyOrder rows
  const allDocs = await prisma.employee.findMany({
    select: { firstName: true, lastName: true, designation: true, department: { select: { name: true } } },
  });
  const doctorNames = allDocs
    .filter((d) => /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|gynec|intern|md/i.test(`${d.designation ?? ''} ${d.department?.name ?? ''}`))
    .map((d) => {
      const full = `${d.firstName} ${d.lastName}`.trim();
      return /^dr\.?\s/i.test(full) ? full : `Dr. ${full}`;
    });
  const fallbackDoctors = doctorNames.length > 0 ? doctorNames : ['Dr. Amina Rahman', 'Dr. Tariq Chowdhury'];
  const allRadOrders = await prisma.radiologyOrder.findMany({ orderBy: { createdAt: 'asc' } });
  let backfilledRad = 0;
  for (let i = 0; i < allRadOrders.length; i++) {
    const r = allRadOrders[i];
    const key = `radiology_meta:${r.id}`;
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (existing) {
      try {
        const parsed = JSON.parse(existing.value);
        if (parsed.orderingDoctor && parsed.orderCode && parsed.priority) continue;
        await prisma.setting.update({
          where: { key },
          data: {
            value: JSON.stringify({
              orderCode: parsed.orderCode || `RAD-${String(i + 1).padStart(4, '0')}`,
              priority: parsed.priority || (i % 2 === 0 ? 'ROUTINE' : 'URGENT'),
              orderingDoctor: parsed.orderingDoctor || fallbackDoctors[i % fallbackDoctors.length],
            }),
          },
        });
        backfilledRad += 1;
        continue;
      } catch {
        // overwrite malformed JSON below
      }
    }
    const meta = {
      orderCode: `RAD-${String(i + 1).padStart(4, '0')}`,
      priority: i % 2 === 0 ? 'ROUTINE' : 'URGENT',
      orderingDoctor: fallbackDoctors[i % fallbackDoctors.length],
    };
    await prisma.setting.upsert({
      where: { key },
      update: { value: JSON.stringify(meta) },
      create: { key, value: JSON.stringify(meta), group: 'META' },
    });
    backfilledRad += 1;
  }
  console.log(`  backfilled radiology_meta: ${backfilledRad}`);

  // 4) Backfill missing cred_meta:<id> entries (issueDate, licenseNumber, verifiedBy, committeeApproved)
  const allCreds = await prisma.credential.findMany({
    include: { employee: { select: { licenseNumber: true, employeeCode: true } } },
    orderBy: { id: 'asc' },
  });
  let backfilledCreds = 0;
  for (let i = 0; i < allCreds.length; i++) {
    const c = allCreds[i];
    const key = `cred_meta:${c.id}`;
    const existing = await prisma.setting.findUnique({ where: { key } });
    const parsed = existing ? (() => { try { return JSON.parse(existing.value); } catch { return {}; } })() : {};
    if (parsed.issueDate && parsed.licenseNumber && (!c.verified || parsed.verifiedBy)) continue;
    const expiry = c.expiryDate ? new Date(c.expiryDate) : null;
    const defaultIssue = expiry
      ? new Date(Date.UTC(expiry.getUTCFullYear() - 2, expiry.getUTCMonth(), expiry.getUTCDate())).toISOString().slice(0, 10)
      : '2025-01-15';
    const nextMeta = {
      ...parsed,
      issueDate: parsed.issueDate || defaultIssue,
      licenseNumber: parsed.licenseNumber || c.employee?.licenseNumber || `LIC-${c.employee?.employeeCode ?? String(1001 + i)}`,
      verifiedBy: parsed.verifiedBy || (c.verified ? 'credentialing@evercare-hms.com' : undefined),
      verifiedAt: parsed.verifiedAt || (c.verified ? '2025-02-10T09:00:00.000Z' : undefined),
      committeeApproved: parsed.committeeApproved !== undefined ? parsed.committeeApproved : c.verified,
    };
    await prisma.setting.upsert({
      where: { key },
      update: { value: JSON.stringify(nextMeta) },
      create: { key, value: JSON.stringify(nextMeta), group: 'META' },
    });
    backfilledCreds += 1;
  }
  console.log(`  backfilled cred_meta: ${backfilledCreds}`);

  // 5) Fix Guardian Care feeSchedule & backfill distinct contract_meta:<id> entries
  const allContracts = await prisma.payerContract.findMany({
    include: { provider: { select: { name: true, code: true, email: true } } },
    orderBy: { name: 'asc' },
  });
  const contractProfiles = [
    { copayPct: 5, discountPct: 18, creditLimit: 500000, slaTurnaroundDays: 14, contactPhone: '+880-2-9881201', desk: 'Corporate Key Accounts' },
    { copayPct: 10, discountPct: 12, creditLimit: 350000, slaTurnaroundDays: 21, contactPhone: '+880-2-9843412', desk: 'Claims Operations Desk' },
    { copayPct: 15, discountPct: 8, creditLimit: 250000, slaTurnaroundDays: 30, contactPhone: '+880-2-5861920', desk: 'Provider Relations Unit' },
    { copayPct: 20, discountPct: 15, creditLimit: 180000, slaTurnaroundDays: 15, contactPhone: '+880-2-8837645', desk: 'TPA Pre-Auth Desk' },
    { copayPct: 12, discountPct: 10, creditLimit: 400000, slaTurnaroundDays: 45, contactPhone: '+880-2-9124580', desk: 'Government Billing Cell' },
  ];
  let updatedContracts = 0;
  for (let i = 0; i < allContracts.length; i++) {
    const c = allContracts[i];
    if (/guardian/i.test(c.name) && c.feeSchedule === 'BlueCross Regional Cap') {
      await prisma.payerContract.update({
        where: { id: c.id },
        data: { feeSchedule: 'Guardian Capitated Network' },
      });
    }
    const profile = contractProfiles[i % contractProfiles.length];
    const key = `contract_meta:${c.id}`;
    const existing = await prisma.setting.findUnique({ where: { key } });
    const parsed = existing ? (() => { try { return JSON.parse(existing.value); } catch { return {}; } })() : {};
    const slug = (c.provider?.code || `payer${i + 1}`).toLowerCase().replace(/[^a-z0-9]/g, '');
    const nextMeta = {
      ...parsed,
      copayPct: parsed.copayPct ?? profile.copayPct,
      discountPct: parsed.discountPct ?? profile.discountPct,
      creditLimit: parsed.creditLimit ?? profile.creditLimit,
      slaTurnaroundDays: parsed.slaTurnaroundDays ?? profile.slaTurnaroundDays,
      contactName: parsed.contactName || `${c.provider?.name ?? c.name} — ${profile.desk}`,
      contactEmail: parsed.contactEmail || c.provider?.email || `claims@${slug}.com.bd`,
      contactPhone: (!parsed.contactPhone || parsed.contactPhone === '+1-800-555-0190') ? profile.contactPhone : parsed.contactPhone,
    };
    await prisma.setting.upsert({
      where: { key },
      update: { value: JSON.stringify(nextMeta) },
      create: { key, value: JSON.stringify(nextMeta), group: 'META' },
    });
    updatedContracts += 1;
  }
  console.log(`  updated contract_meta: ${updatedContracts}`);

  // 6) Replace generic role-placeholder Employee.email values ONLY (keep User.email untouched for login)
  const nurseEmailUpdates: Array<{ oldEmail: string; firstName: string; lastName: string; newEmail: string }> = [
    { oldEmail: 'radiologist@hospital.com', firstName: 'Tasnim', lastName: 'Akter', newEmail: 'tasnim.akter@evercare-hms.com' },
    { oldEmail: 'accountant@hospital.com', firstName: 'Maliha', lastName: 'Bhuiyan', newEmail: 'maliha.bhuiyan@evercare-hms.com' },
    { oldEmail: 'billing_clerk@hospital.com', firstName: 'Daniel', lastName: 'Brooks', newEmail: 'daniel.brooks@evercare-hms.com' },
    { oldEmail: 'blood_bank_tech@hospital.com', firstName: 'Nusrat', lastName: 'Sarker', newEmail: 'nusrat.sarker@evercare-hms.com' },
    { oldEmail: 'cssd_tech@hospital.com', firstName: 'Sabrina', lastName: 'Talukder', newEmail: 'sabrina.talukder@evercare-hms.com' },
    { oldEmail: 'quality_officer@hospital.com', firstName: 'Fariha', lastName: 'Biswas', newEmail: 'fariha.biswas@evercare-hms.com' },
    { oldEmail: 'staff@hospital.com', firstName: 'Ethan', lastName: 'Morgan', newEmail: 'ethan.morgan@evercare-hms.com' },
  ];
  let updatedEmpEmails = 0;
  for (const item of nurseEmailUpdates) {
    const taken = await prisma.employee.findUnique({ where: { email: item.newEmail }, select: { id: true } });
    if (taken) continue;
    const emp = await prisma.employee.findFirst({
      where: {
        OR: [
          { email: item.oldEmail },
          { firstName: item.firstName, lastName: item.lastName, email: item.oldEmail },
        ],
      },
      select: { id: true, email: true },
    });
    if (!emp || emp.email === item.newEmail) continue;
    await prisma.employee.update({
      where: { id: emp.id },
      data: { email: item.newEmail },
    });
    updatedEmpEmails += 1;
  }
  console.log(`  updated generic employee emails: ${updatedEmpEmails}`);

  // 7) Ensure all PregnancyRecord rows are linked to FEMALE patients (replace Samiul Rahman / any male)
  const allPregs = await prisma.pregnancyRecord.findMany({ orderBy: { createdAt: 'asc' } });
  const usedPregPatientIds = new Set(allPregs.map((p) => p.patientId));
  const femalePool = await prisma.patient.findMany({
    where: { deletedAt: null, gender: 'FEMALE' },
    orderBy: { patientCode: 'asc' },
    select: { id: true, firstName: true, lastName: true },
  });
  const patientGenderMap = new Map(
    (await prisma.patient.findMany({
      where: { id: { in: Array.from(usedPregPatientIds) } },
      select: { id: true, gender: true },
    })).map((p) => [p.id, p.gender]),
  );
  let fixedPregs = 0;
  for (const pr of allPregs) {
    if (patientGenderMap.get(pr.patientId) === 'FEMALE') continue;
    const replacement = femalePool.find((fp) => !usedPregPatientIds.has(fp.id));
    if (!replacement) break;
    await prisma.pregnancyRecord.update({
      where: { id: pr.id },
      data: { patientId: replacement.id },
    });
    usedPregPatientIds.add(replacement.id);
    fixedPregs += 1;
  }
  console.log(`  fixed male pregnancy records: ${fixedPregs}`);

  // 8) Ensure Amina Islam and Rohan Das have active ADMITTED bed assignments for Nursing Station subtitles
  const nursingTargets = [
    { firstName: 'Amina', lastName: 'Islam', bedNumber: 'B-07', diagnosis: 'Post-observation respiratory care' },
    { firstName: 'Rohan', lastName: 'Das', bedNumber: 'B-08', diagnosis: 'Acute gastroenteritis & IV rehydration' },
  ];
  let nursingBedsAssigned = 0;
  const existingAdmCount = await prisma.admission.count();
  let admSeq = existingAdmCount + 1;
  for (const target of nursingTargets) {
    const pt = await prisma.patient.findFirst({
      where: { firstName: target.firstName, lastName: target.lastName, deletedAt: null },
      select: { id: true },
    });
    if (!pt) continue;
    const activeAdm = await prisma.admission.findFirst({ where: { patientId: pt.id, status: 'ADMITTED' } });
    if (activeAdm) continue;
    const bed = await prisma.bed.findFirst({ where: { bedNumber: target.bedNumber } });
    if (!bed) continue;
    const dischargedAdm = await prisma.admission.findFirst({ where: { patientId: pt.id }, orderBy: { admittedAt: 'desc' } });
    if (dischargedAdm) {
      await prisma.admission.update({
        where: { id: dischargedAdm.id },
        data: { status: 'ADMITTED', dischargedAt: null, bedId: bed.id },
      });
    } else {
      const code = `ADM-${String(admSeq++).padStart(4, '0')}`;
      await prisma.admission.create({
        data: {
          admissionCode: code,
          patientId: pt.id,
          bedId: bed.id,
          admittingDocId: employees[0]?.id ?? null,
          status: 'ADMITTED',
          diagnosis: target.diagnosis,
        },
      });
    }
    await prisma.bed.update({ where: { id: bed.id }, data: { status: 'OCCUPIED' } });
    nursingBedsAssigned += 1;
  }
  console.log(`  assigned nursing active beds: ${nursingBedsAssigned}`);

  // 9) Blood Bank: ensure AVAILABLE units for A+, AB-, B- and sample transfusion requests
  const extraUnits: Array<{ bagCode: string; bloodGroup: string; component: string; daysToExp: number; volumeMl: number; storageTempC: number }> = [
    { bagCode: 'BB-2026-07', bloodGroup: 'A+', component: 'PRBC', daysToExp: 32, volumeMl: 350, storageTempC: 3.6 },
    { bagCode: 'BB-2026-08', bloodGroup: 'AB-', component: 'FFP', daysToExp: 45, volumeMl: 250, storageTempC: -24.0 },
    { bagCode: 'BB-2026-09', bloodGroup: 'B-', component: 'PRBC', daysToExp: 28, volumeMl: 350, storageTempC: 3.9 },
  ];
  let addedBloodUnits = 0;
  for (const eu of extraUnits) {
    const exists = await prisma.bloodUnit.findUnique({ where: { bagCode: eu.bagCode } });
    if (exists) continue;
    const created = await prisma.bloodUnit.create({
      data: {
        bagCode: eu.bagCode,
        bloodGroup: eu.bloodGroup,
        component: eu.component,
        expiryDate: new Date(Date.now() + eu.daysToExp * 86400000),
        status: 'AVAILABLE',
      },
    });
    await prisma.setting.upsert({
      where: { key: `bb_unit_meta:${created.id}` },
      update: { value: JSON.stringify({ volumeMl: eu.volumeMl, storageTempC: eu.storageTempC }) },
      create: { key: `bb_unit_meta:${created.id}`, value: JSON.stringify({ volumeMl: eu.volumeMl, storageTempC: eu.storageTempC }), group: 'META' },
    });
    addedBloodUnits += 1;
  }
  console.log(`  added blood units (A+/AB-/B-): ${addedBloodUnits}`);

  const bbReqSetting = await prisma.setting.findUnique({ where: { key: 'bb_requests' } });
  const existingBbReqs = bbReqSetting ? (() => { try { const v = JSON.parse(bbReqSetting.value); return Array.isArray(v) ? v : []; } catch { return []; } })() : [];
  if (existingBbReqs.length === 0) {
    const reqPatients = await prisma.patient.findMany({ where: { deletedAt: null }, take: 3, select: { id: true, firstName: true, lastName: true } });
    const sampleReqs = [
      {
        id: 'req-seed-1',
        patientId: reqPatients[0]?.id ?? null,
        patientName: reqPatients[0] ? `${reqPatients[0].firstName} ${reqPatients[0].lastName}` : 'Farhana Akter',
        bloodGroup: 'A+',
        component: 'PRBC',
        units: 2,
        urgency: 'URGENT',
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 3 * 3600000).toISOString(),
      },
      {
        id: 'req-seed-2',
        patientId: reqPatients[1]?.id ?? null,
        patientName: reqPatients[1] ? `${reqPatients[1].firstName} ${reqPatients[1].lastName}` : 'Imran Ahmed',
        bloodGroup: 'B-',
        component: 'PRBC',
        units: 1,
        urgency: 'ROUTINE',
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 18 * 3600000).toISOString(),
      },
    ];
    await prisma.setting.upsert({
      where: { key: 'bb_requests' },
      update: { value: JSON.stringify(sampleReqs) },
      create: { key: 'bb_requests', value: JSON.stringify(sampleReqs), group: 'META' },
    });
    console.log(`  seeded bb_requests: ${sampleReqs.length}`);
  } else {
    console.log(`  skip bb_requests (already ${existingBbReqs.length})`);
  }

  // 10) Governance & Interop: backfill witness/procedure metadata for SIGNED/GRANTED consents and category metadata for ECG reports
  const rawConsents = await prisma.consent.findMany({ where: { status: 'GRANTED' } });
  let backfilledConsents = 0;
  for (const c of rawConsents) {
    const key = `consent_meta:${c.id}`;
    const exists = await prisma.setting.findUnique({ where: { key } });
    if (exists) continue;
    await prisma.setting.create({
      data: {
        key,
        group: 'META',
        value: JSON.stringify({
          displayStatus: 'SIGNED',
          templateType: 'SURGICAL',
          witnessName: 'Nurse Tasnim Akter',
          witnessRole: 'Charge Nurse',
          verifiedByClinician: true,
          procedureName: 'Laparoscopic Cholecystectomy (Pre-op)',
          encounterRef: 'SUR-2026-104 · OT Suite 2',
          department: 'General Surgery',
          signatureMethod: 'Digital Pad (Patient)',
          language: 'English / Bengali',
        }),
      },
    });
    backfilledConsents += 1;
  }
  console.log(`  backfilled consent_meta: ${backfilledConsents}`);

  const ecgDocs = await prisma.document.findMany({ where: { category: 'CLINICAL_REPORT' } });
  let backfilledDms = 0;
  for (const d of ecgDocs) {
    const key = `dms_meta:${d.id}`;
    const exists = await prisma.setting.findUnique({ where: { key } });
    if (exists) continue;
    await prisma.setting.create({
      data: {
        key,
        group: 'META',
        value: JSON.stringify({
          displayCategory: 'Clinical Reports',
          accessLevel: 'CLINICAL_TEAM',
          department: 'Cardiology',
          retentionYears: 7,
          summary: 'External 12-lead ECG and transthoracic echocardiogram report PDF.',
        }),
      },
    });
    backfilledDms += 1;
  }
  console.log(`  backfilled dms_meta (Clinical Reports): ${backfilledDms}`);
}

main()
  .then(() => console.log('\nDone seeding missing tables!'))
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
