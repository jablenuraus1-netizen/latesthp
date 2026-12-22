import { PrismaClient } from '@prisma/client';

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
}

main()
  .then(() => console.log('\nDone seeding missing tables!'))
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
