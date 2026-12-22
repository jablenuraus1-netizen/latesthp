import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function main() {
  const patients = await prisma.patient.findMany({ orderBy: { patientCode: 'asc' }, take: 30 });
  const doctors = await prisma.employee.findMany({
    where: { OR: [{ designation: { contains: 'Doctor' } }, { designation: { contains: 'Surgeon' } }, { designation: { contains: 'Cardiologist' } }, { designation: { contains: 'Specialist' } }, { licenseNumber: { startsWith: 'BMDC-' } }] },
    orderBy: { employeeCode: 'asc' },
  });
  const meds = await prisma.medicine.findMany({ orderBy: { code: 'asc' }, take: 20 });
  const invoices = await prisma.invoice.findMany({ take: 15 });
  const providers = await prisma.insuranceProvider.findMany();

  if (patients.length === 0) {
    console.log('No patients found. Run main seed first.');
    return;
  }

  const femalePatients = patients.filter((p) => String(p.gender).toUpperCase() === 'FEMALE');
  const getDocId = (idx: number) => doctors[idx % Math.max(1, doctors.length)]?.id ?? null;

  // Ambulances with rich driver phone, active dispatch trip, and maintenance log metadata
  if ((await prisma.ambulance.count()) === 0) {
    const amb1 = await prisma.ambulance.create({
      data: { plateNumber: 'DHA-AMB-101', vehicleType: 'ALS', driverName: 'Rafiq Hasan', status: 'AVAILABLE', lastService: new Date(Date.now() - 18 * 86400000) },
    });
    const amb2 = await prisma.ambulance.create({
      data: { plateNumber: 'DHA-AMB-102', vehicleType: 'BLS', driverName: 'Kamal Uddin', status: 'DISPATCHED', lastService: new Date(Date.now() - 32 * 86400000) },
    });
    const amb3 = await prisma.ambulance.create({
      data: { plateNumber: 'DHA-AMB-103', vehicleType: 'NEONATAL', driverName: 'Sujon Mia', status: 'AVAILABLE', lastService: new Date(Date.now() - 10 * 86400000) },
    });
    const amb4 = await prisma.ambulance.create({
      data: { plateNumber: 'DHA-AMB-104', vehicleType: 'ALS', driverName: 'Imran Chowdhury', status: 'MAINTENANCE', lastService: new Date(Date.now() - 2 * 86400000) },
    });

    const ambMetas = [
      [amb1.id, { driverPhone: '+8801711-402201', paramedicName: 'Farzana Akter', maintenanceLog: [{ date: new Date(Date.now() - 18 * 86400000).toISOString().slice(0, 10), type: 'Routine Service', notes: 'Brake pads & defibrillator check completed', cost: 240 }] }],
      [amb2.id, { driverPhone: '+8801711-402202', paramedicName: 'Tariqul Islam', activeTrip: { patientName: `${patients[1].firstName} ${patients[1].lastName}`, pickup: 'Dhanmondi Road 27', destination: 'Evercare ER Bay-2', dispatchTime: new Date(Date.now() - 22 * 60000).toISOString(), eta: '8 mins', paramedic: 'Tariqul Islam' }, maintenanceLog: [{ date: new Date(Date.now() - 32 * 86400000).toISOString().slice(0, 10), type: 'O2 System Check', notes: 'Oxygen regulator calibrated & cylinders refilled', cost: 110 }] }],
      [amb3.id, { driverPhone: '+8801711-402203', paramedicName: 'Nadia Sultana', maintenanceLog: [{ date: new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10), type: 'Incubator Inspection', notes: 'Transport incubator thermal check passed', cost: 185 }] }],
      [amb4.id, { driverPhone: '+8801711-402204', paramedicName: 'Sajib Rahman', maintenanceLog: [{ date: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10), type: 'Engine Diagnostics', notes: 'Alternator replacement in progress — ETA tomorrow', cost: 520 }] }],
    ] as const;

    for (const [id, meta] of ambMetas) {
      await prisma.setting.upsert({
        where: { key: `ambulance_meta:${id}` },
        update: { value: JSON.stringify(meta) },
        create: { key: `ambulance_meta:${id}`, value: JSON.stringify(meta), group: 'META' },
      });
    }
  }

  // Operating Theaters & Surgeries — strictly specialty-matched!
  if ((await prisma.operatingTheater.count()) === 0) {
    const otCardiac = await prisma.operatingTheater.create({ data: { name: 'OT-1 (Cardiac)', specialty: 'Cardiology', status: 'IN_USE' } });
    const otOrtho = await prisma.operatingTheater.create({ data: { name: 'OT-2 (Ortho)', specialty: 'Orthopedics', status: 'AVAILABLE' } });
    const otGeneral = await prisma.operatingTheater.create({ data: { name: 'OT-3 (General)', specialty: 'General Surgery', status: 'AVAILABLE' } });
    const otNeuro = await prisma.operatingTheater.create({ data: { name: 'OT-4 (Neuro)', specialty: 'Neurosurgery', status: 'CLEANING' } });

    const matchedCases = [
      { theater: otCardiac.id, procedure: 'Coronary Artery Bypass Grafting (CABG)', daysOffset: 0, hour: 8, duration: 240, status: 'IN_PROGRESS', surgIdx: 0, anesIdx: 6, preOp: 'NPO since midnight. Crossmatch 4 units PRBC confirmed. Consent signed.', postOp: '' },
      { theater: otCardiac.id, procedure: 'Aortic Valve Replacement', daysOffset: 2, hour: 9, duration: 210, status: 'SCHEDULED', surgIdx: 0, anesIdx: 6, preOp: 'Echo & cath labs cleared. Anesthesia consult complete.', postOp: '' },
      { theater: otOrtho.id, procedure: 'Total Knee Replacement (Right)', daysOffset: -1, hour: 10, duration: 150, status: 'COMPLETED', surgIdx: 3, anesIdx: 6, preOp: 'Prophylactic cefazolin administered 30 min prior.', postOp: 'Hemostasis achieved. Recovery stable in PACU.' },
      { theater: otOrtho.id, procedure: 'Arthroscopic ACL Reconstruction', daysOffset: 1, hour: 13, duration: 90, status: 'SCHEDULED', surgIdx: 3, anesIdx: 6, preOp: 'MRI reviewed. Leg marked by attending surgeon.', postOp: '' },
      { theater: otGeneral.id, procedure: 'Laparoscopic Cholecystectomy', daysOffset: -2, hour: 11, duration: 75, status: 'COMPLETED', surgIdx: 5, anesIdx: 6, preOp: 'Gallbladder ultrasound confirmed cholelithiasis.', postOp: 'Uncomplicated recovery. Discharged to Ward A.' },
      { theater: otGeneral.id, procedure: 'Laparoscopic Appendectomy', daysOffset: 0, hour: 15, duration: 60, status: 'SCHEDULED', surgIdx: 5, anesIdx: 6, preOp: 'IV fluids & broad-spectrum antibiotics started.', postOp: '' },
      { theater: otNeuro.id, procedure: 'Craniotomy for Meningioma Resection', daysOffset: 3, hour: 8, duration: 270, status: 'SCHEDULED', surgIdx: 1, anesIdx: 6, preOp: 'Contrast MRI navigation dataset loaded.', postOp: '' },
      { theater: otNeuro.id, procedure: 'Lumbar Microdiscectomy (L4-L5)', daysOffset: 1, hour: 10, duration: 120, status: 'SCHEDULED', surgIdx: 1, anesIdx: 6, preOp: 'Neuro check baseline documented. Informed consent verified.', postOp: '' },
    ];

    for (let i = 0; i < matchedCases.length; i++) {
      const sc = matchedCases[i];
      const when = new Date();
      when.setDate(when.getDate() + sc.daysOffset);
      when.setHours(sc.hour, (i % 2) * 30, 0, 0);
      await prisma.surgery.create({
        data: {
          patientId: patients[(i + 1) % patients.length].id,
          theaterId: sc.theater,
          procedureName: sc.procedure,
          surgeonId: getDocId(sc.surgIdx),
          anesthetistId: getDocId(sc.anesIdx),
          scheduledAt: when,
          durationMin: sc.duration,
          status: sc.status,
          preOpNotes: sc.preOp,
          postOpNotes: sc.postOp || null,
        },
      });
    }
  }

  // Radiology Orders — clinically gender-matched and deduplicated!
  if ((await prisma.radiologyOrder.count()) === 0) {
    const studies = [
      { modality: 'XRAY', study: 'Chest X-Ray PA View', price: 45, femaleOnly: false, report: 'Lungs are clear bilaterally. Heart size normal. No effusion or pneumothorax.' },
      { modality: 'CT', study: 'CT Brain (Non-Contrast)', price: 180, femaleOnly: false, report: 'No acute intracranial hemorrhage, mass effect, or midline shift.' },
      { modality: 'MRI', study: 'MRI Lumbar Spine', price: 320, femaleOnly: false, report: 'Mild L4-L5 disc desiccation without severe central canal stenosis.' },
      { modality: 'ULTRASOUND', study: 'Abdominal Ultrasound', price: 75, femaleOnly: false, report: 'Liver, spleen, pancreas, and kidneys appear sonographically unremarkable.' },
      { modality: 'MAMMOGRAM', study: 'Bilateral Screening Mammography', price: 120, femaleOnly: true, report: 'BI-RADS 1: Negative. No suspicious masses or microcalcifications.' },
      { modality: 'CT', study: 'CT Pulmonary Angiogram', price: 240, femaleOnly: false, report: 'No filling defects to suggest pulmonary embolism.' },
      { modality: 'XRAY', study: 'Right Knee AP & Lateral X-Ray', price: 50, femaleOnly: false, report: 'Mild medial compartment joint space narrowing. No fracture.' },
    ];
    const usedKeys = new Set<string>();
    let orderIdx = 0;
    for (let i = 0; i < 14; i++) {
      const s = studies[i % studies.length];
      const pool = s.femaleOnly && femalePatients.length > 0 ? femalePatients : patients;
      let pat = pool[(i * 2 + 1) % pool.length];
      let guard = 0;
      while (usedKeys.has(`${pat.id}:${s.modality}:${s.study}`) && guard < pool.length) {
        pat = pool[(i * 2 + 1 + ++guard) % pool.length];
      }
      usedKeys.add(`${pat.id}:${s.modality}:${s.study}`);
      orderIdx++;
      const reported = i % 2 === 0;
      const created = await prisma.radiologyOrder.create({
        data: {
          patientId: pat.id,
          modality: s.modality,
          studyName: s.study,
          price: s.price,
          status: reported ? 'REPORTED' : 'ORDERED',
          reportText: reported ? s.report : null,
          radiologist: reported ? 'Dr. Farhan Ahmed (Radiology)' : null,
          createdAt: new Date(Date.now() - (i * 14 + 3) * 3600000),
        },
      });
      await prisma.setting.upsert({
        where: { key: `radiology_meta:${created.id}` },
        update: { value: JSON.stringify({ orderCode: `RAD-${String(orderIdx).padStart(4, '0')}`, priority: i % 5 === 0 ? 'STAT' : i % 3 === 0 ? 'URGENT' : 'ROUTINE', orderingDoctor: `Dr. ${doctors[i % Math.max(1, doctors.length)]?.firstName ?? 'A.'} ${doctors[i % Math.max(1, doctors.length)]?.lastName ?? 'Rahman'}` }) },
        create: { key: `radiology_meta:${created.id}`, value: JSON.stringify({ orderCode: `RAD-${String(orderIdx).padStart(4, '0')}`, priority: i % 5 === 0 ? 'STAT' : i % 3 === 0 ? 'URGENT' : 'ROUTINE', orderingDoctor: `Dr. ${doctors[i % Math.max(1, doctors.length)]?.firstName ?? 'A.'} ${doctors[i % Math.max(1, doctors.length)]?.lastName ?? 'Rahman'}` }), group: 'META' },
      });
    }
  }

  // Suppliers & Purchase Orders with full addresses, realistic emails, and expected delivery metadata
  if ((await prisma.supplier.count()) === 0) {
    const sup1 = await prisma.supplier.create({
      data: { name: 'Square Pharma Distributors', contact: 'Naim Islam', email: 'orders@squarepharma.com', phone: '+8801711-223344', address: '48 Mohakhali C/A, Dhaka 1212', rating: 4.8 },
    });
    const sup2 = await prisma.supplier.create({
      data: { name: 'Beximco MedSupply', contact: 'Tania Begum', email: 'supply@beximcomed.com', phone: '+8801711-556677', address: '19 Dhanmondi R/A, Dhaka 1205', rating: 4.6 },
    });
    const sup3 = await prisma.supplier.create({
      data: { name: 'Incepta Healthcare', contact: 'Arif Khan', email: 'procurement@inceptahealth.com', phone: '+8801711-889900', address: '40 Shahid Tajuddin Ave, Dhaka 1208', rating: 4.7 },
    });

    const sups = [sup1, sup2, sup3];
    for (let i = 0; i < 8; i++) {
      const med = meds[i % meds.length];
      const med2 = meds[(i + 3) % meds.length];
      const status = i % 3 === 0 ? 'RECEIVED' : i % 3 === 1 ? 'APPROVED' : 'DRAFT';
      const item1Qty = 100 + i * 20;
      const item1Cost = Number((med.unitPrice * 0.6).toFixed(2));
      const item2Qty = 50;
      const item2Cost = Number((med2.unitPrice * 0.58).toFixed(2));
      const totalCost = Number((item1Qty * item1Cost + item2Qty * item2Cost).toFixed(2));
      const orderedAt = new Date(Date.now() - (i * 4 + 2) * 86400000);

      const po = await prisma.purchaseOrder.create({
        data: {
          poNumber: `PO-2026-${String(i + 1).padStart(3, '0')}`,
          supplierId: sups[i % sups.length].id,
          status,
          totalCost,
          orderedAt,
          receivedAt: status === 'RECEIVED' ? new Date(orderedAt.getTime() + 5 * 86400000) : null,
          items: {
            create: [
              { medicineId: med.id, quantity: item1Qty, unitCost: item1Cost },
              { medicineId: med2.id, quantity: item2Qty, unitCost: item2Cost },
            ],
          },
        },
      });
      await prisma.setting.upsert({
        where: { key: `po_meta:${po.id}` },
        update: { value: JSON.stringify({ expectedDate: new Date(orderedAt.getTime() + 7 * 86400000).toISOString().slice(0, 10), notes: status === 'DRAFT' ? 'Awaiting pharmacy manager approval' : status === 'APPROVED' ? 'Scheduled for warehouse receiving' : 'Inspected & stocked into FEFO inventory' }) },
        create: { key: `po_meta:${po.id}`, value: JSON.stringify({ expectedDate: new Date(orderedAt.getTime() + 7 * 86400000).toISOString().slice(0, 10), notes: status === 'DRAFT' ? 'Awaiting pharmacy manager approval' : status === 'APPROVED' ? 'Scheduled for warehouse receiving' : 'Inspected & stocked into FEFO inventory' }), group: 'META' },
      });
    }
  }

  // Insurance Claims
  if ((await prisma.insuranceClaim.count()) === 0 && providers.length > 0 && invoices.length > 0) {
    for (let i = 0; i < Math.min(12, invoices.length); i++) {
      await prisma.insuranceClaim.create({
        data: {
          invoiceId: invoices[i].id,
          providerId: providers[i % providers.length].id,
          claimNumber: `CLM-2026-${String(i + 1).padStart(4, '0')}`,
          claimedAmount: invoices[i].totalAmount,
          approvedAmount: i % 3 === 0 ? invoices[i].totalAmount : null,
          status: i % 3 === 0 ? 'APPROVED' : i % 3 === 1 ? 'UNDER_REVIEW' : 'SUBMITTED',
        },
      });
    }
  }

  // Low-stock, out-of-stock, and near-expiry FEFO batches
  if (meds.length >= 8) {
    // 2 out-of-stock
    for (let i = 0; i < 2; i++) {
      await prisma.medicineBatch.updateMany({
        where: { medicineId: meds[i].id },
        data: { quantity: 0 },
      });
    }
    // 3 low-stock
    for (let i = 2; i < 5; i++) {
      await prisma.medicineBatch.updateMany({
        where: { medicineId: meds[i].id },
        data: { quantity: 10 + i * 4 },
      });
    }
    // Add secondary FEFO batches (some expiring soon!)
    for (let i = 5; i < 9; i++) {
      const daysUntilExpiry = i === 5 ? 18 : i === 6 ? 42 : i === 7 ? 75 : -10;
      const bn = `FEFO-26-${String(i + 1).padStart(2, '0')}`;
      const exists = await prisma.medicineBatch.findFirst({ where: { medicineId: meds[i].id, batchNumber: bn } });
      if (!exists) {
        await prisma.medicineBatch.create({
          data: {
            medicineId: meds[i].id,
            batchNumber: bn,
            quantity: 25 + i * 5,
            costPrice: Number((meds[i].unitPrice * 0.55).toFixed(2)),
            expiryDate: new Date(Date.now() + daysUntilExpiry * 86400000),
          },
        });
      }
    }
  }

  console.log('Phase 2 seed complete!');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
