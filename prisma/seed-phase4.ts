import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function setMeta(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

async function main() {
  if ((await prisma.qCSample.count()) === 0) {
    const qcRuns = [
      // Roche Cobas c311 Glucose (Mean 100, SD 4.0) — realistic L-J series with 1-2s warning & 1-3s spike
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 99.2, daysAgo: 7, cal: 'VALID', capa: null },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 101.8, daysAgo: 6, cal: 'VALID', capa: null },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 103.5, daysAgo: 5, cal: 'VALID', capa: null },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 108.9, daysAgo: 4, cal: 'VALID', capa: '1-2s warning monitored; verified reagent temperature.' },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 113.4, daysAgo: 3, cal: 'DUE_SOON', capa: 'Replaced reagent cassette & recalibrated analyzer.' },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 98.7, daysAgo: 2, cal: 'VALID', capa: null },
      { analyzer: 'Roche Cobas c311', lot: 'LOT-26B', analyte: 'Glucose', unit: 'mg/dL', level: 'L2', mean: 100, sd: 4.0, result: 100.6, daysAgo: 1, cal: 'VALID', capa: null },
      // Sysmex XN-1000 WBC (Mean 6.5, SD 0.3)
      { analyzer: 'Sysmex XN-1000', lot: 'LOT-26A', analyte: 'WBC', unit: '×10⁹/L', level: 'L2', mean: 6.5, sd: 0.3, result: 6.4, daysAgo: 3, cal: 'VALID', capa: null },
      { analyzer: 'Sysmex XN-1000', lot: 'LOT-26A', analyte: 'WBC', unit: '×10⁹/L', level: 'L2', mean: 6.5, sd: 0.3, result: 6.7, daysAgo: 2, cal: 'VALID', capa: null },
      { analyzer: 'Sysmex XN-1000', lot: 'LOT-26A', analyte: 'WBC', unit: '×10⁹/L', level: 'L2', mean: 6.5, sd: 0.3, result: 6.3, daysAgo: 1, cal: 'VALID', capa: null },
      // Mindray BC-6800 Hb (Mean 13.0, SD 0.5) — 2-2s consecutive violation
      { analyzer: 'Mindray BC-6800', lot: 'LOT-26C', analyte: 'Hemoglobin', unit: 'g/dL', level: 'L1', mean: 13.0, sd: 0.5, result: 14.2, daysAgo: 2, cal: 'DUE_SOON', capa: null },
      { analyzer: 'Mindray BC-6800', lot: 'LOT-26C', analyte: 'Hemoglobin', unit: 'g/dL', level: 'L1', mean: 13.0, sd: 0.5, result: 14.4, daysAgo: 1, cal: 'EXPIRED', capa: null },
    ];
    for (const r of qcRuns) {
      const passed = Math.abs((r.result - r.mean) / r.sd) <= 2;
      const rec = await prisma.qCSample.create({
        data: {
          analyzer: r.analyzer,
          controlLot: r.lot,
          result: r.result,
          expected: r.mean,
          passed,
          testedAt: new Date(Date.now() - r.daysAgo * 86400000),
        },
      });
      await setMeta(`lis_qc_meta:${rec.id}`, {
        analyte: r.analyte,
        unit: r.unit,
        controlLevel: r.level,
        sd: r.sd,
        calibrationStatus: r.cal,
        calibrationDue: new Date(Date.now() + (r.cal === 'EXPIRED' ? -3 : r.cal === 'DUE_SOON' ? 5 : 28) * 86400000).toISOString().slice(0, 10),
        ...(r.capa ? { correctiveAction: r.capa, correctedBy: 'lab.supervisor@hospital.com', correctedAt: new Date(Date.now() - r.daysAgo * 86400000 + 3600000).toISOString() } : {}),
      });
    }
  }

  // Enrich existing RadiologyOrders with RIS/PACS accession metadata
  const radOrders = await prisma.radiologyOrder.findMany({ take: 20, orderBy: { createdAt: 'desc' } });
  const refDocs = ['Dr. Tariq Rahman', 'Dr. Nadia Islam', 'Dr. Kamrul Hasan', 'Dr. Farhana Siddiqi'];
  const findings = [
    'No acute consolidation, pleural effusion, or pneumothorax; normal cardiomediastinal silhouette.',
    'Clear lung fields bilaterally; mild degenerative changes in thoracic spine.',
    'No acute intracranial hemorrhage, mass effect, or territorial infarction.',
    'Mild hepatic steatosis; normal gallbladder wall thickness without cholelithiasis.',
  ];
  for (let i = 0; i < radOrders.length; i++) {
    const r = radOrders[i];
    await setMeta(`ris_meta:${r.id}`, {
      accessionNumber: `ACC-2026-${String(1101 + i)}`,
      referringMd: refDocs[i % refDocs.length],
      seriesCount: r.modality === 'MRI' ? 6 : r.modality === 'CT' ? 4 : 2,
      imageCount: r.modality === 'CT' ? 248 : r.modality === 'MRI' ? 192 : r.modality === 'XRAY' ? 2 : 28,
      keyFinding: r.reportText || findings[i % findings.length],
    });
  }

  // Seed initial CDSS fire log
  await setMeta('cdss_fire_log', [
    { id: 'fire-seed-1', ruleId: 'cdss-2', ruleName: 'Sepsis Early Warning (SOFA + Lactate)', category: 'Sepsis', severity: 'CRITICAL', patientLabel: 'ICU-01 · Septic Shock', detail: 'Trigger Sepsis 1-Hour Bundle CPOE alert', firedAt: new Date(Date.now() - 3600000 * 3).toISOString() },
    { id: 'fire-seed-2', ruleId: 'cdss-1', ruleName: 'Warfarin + NSAID Major Bleeding Alert', category: 'Drug Safety', severity: 'CRITICAL', patientLabel: 'OPD Order Check', detail: 'Block sign-off until GI bleed justification logged', firedAt: new Date(Date.now() - 3600000 * 8).toISOString() },
    { id: 'fire-seed-3', ruleId: 'cdss-6', ruleName: 'High Fall Risk Inpatient Precaution', category: 'Fall Risk', severity: 'WARNING', patientLabel: 'General Ward A · B-04', detail: 'Enable yellow wristband, bed alarm & q2h rounding', firedAt: new Date(Date.now() - 86400000).toISOString() },
  ]);
  if ((await prisma.cSSDCycle.count()) === 0) {
    await prisma.cSSDCycle.createMany({
      data: [
        { cycleNumber: 'ST-2026-001', sterilizer: 'Autoclave-A1', indicatorOk: true },
        { cycleNumber: 'ST-2026-002', sterilizer: 'Autoclave-A2', indicatorOk: true },
        { cycleNumber: 'ST-2026-003', sterilizer: 'Plasma-P1', indicatorOk: true },
      ],
    });
    await prisma.instrumentSet.createMany({
      data: [
        { code: 'SET-LAP-01', name: 'Laparoscopy Basic Tray', status: 'STERILE' },
        { code: 'SET-ORT-02', name: 'Ortho Trauma Kit', status: 'IN_USE' },
        { code: 'SET-CARD-03', name: 'Cardiac Valve Set', status: 'STERILE' },
      ],
    });
  }
  if ((await prisma.infectionSurveillance.count()) === 0) {
    await prisma.infectionSurveillance.createMany({
      data: [
        { wardName: 'ICU Wing', organism: 'MRSA', isolated: true },
        { wardName: 'General Ward A', organism: 'E. coli ESBL', isolated: false },
      ],
    });
  }
  // Enrich & expand Biomedical Assets (8 clinical assets with full OEM/calibration/PM/warranty/WO metadata)
  const bioSeed = [
    {
      assetCode: 'BIO-001',
      name: 'GE Ventilator Carescape R860',
      department: 'Critical Care',
      nextCalibration: new Date(Date.now() + 45 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'GE HealthCare',
        model: 'Carescape R860',
        serialNumber: 'SN-GE-R860-24109',
        location: 'ICU Wing · Bed Bay 1-4',
        riskClass: 'HIGH',
        pmDueDate: new Date(Date.now() + 28 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 420 * 86400000).toISOString(),
        warrantyProvider: 'GE Gold Service Agreement',
        purchaseDate: new Date(Date.now() - 310 * 86400000).toISOString(),
        purchaseCost: 34500,
        lastServicedAt: new Date(Date.now() - 35 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-1', woNumber: 'BMWO-1041', type: 'PM', priority: 'NORMAL', issue: 'Quarterly O2 flow sensor & exhalation valve check', technicianName: 'Engr. Hasan Mahmud (EMP-0018)', status: 'COMPLETED', downtimeHours: 2.0, cost: 280, resolutionNote: 'Passed tidal volume & PEEP verification', openedAt: new Date(Date.now() - 35 * 86400000).toISOString(), closedAt: new Date(Date.now() - 35 * 86400000 + 7200000).toISOString() },
        ],
      },
    },
    {
      assetCode: 'BIO-002',
      name: 'Philips HeartStart Intrepid Defibrillator',
      department: 'Emergency Medicine',
      nextCalibration: new Date(Date.now() + 18 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'Philips Medical',
        model: 'HeartStart Intrepid',
        serialNumber: 'SN-PH-DEF-88312',
        location: 'ER Trauma Resus Bay 1',
        riskClass: 'HIGH',
        pmDueDate: new Date(Date.now() + 14 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 180 * 86400000).toISOString(),
        warrantyProvider: 'Philips Biomedical Care',
        purchaseDate: new Date(Date.now() - 540 * 86400000).toISOString(),
        purchaseCost: 16200,
        lastServicedAt: new Date(Date.now() - 60 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-2', woNumber: 'BMWO-1038', type: 'CALIBRATION', priority: 'HIGH', issue: 'Biphasic energy output calibration (200J/360J)', technicianName: 'Engr. Hasan Mahmud (EMP-0018)', status: 'COMPLETED', downtimeHours: 1.5, cost: 150, resolutionNote: 'Energy delivery within ±2% tolerance', openedAt: new Date(Date.now() - 60 * 86400000).toISOString(), closedAt: new Date(Date.now() - 60 * 86400000 + 5400000).toISOString() },
        ],
      },
    },
    {
      assetCode: 'BIO-003',
      name: 'Siemens SOMATOM go.Top CT Scanner',
      department: 'Radiology',
      nextCalibration: new Date(Date.now() - 5 * 86400000),
      status: 'MAINTENANCE',
      meta: {
        manufacturer: 'Siemens Healthineers',
        model: 'SOMATOM go.Top 128-Slice',
        serialNumber: 'SN-SIE-CT-77104',
        location: 'Imaging Wing · CT Suite 2',
        riskClass: 'HIGH',
        pmDueDate: new Date(Date.now() - 3 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 260 * 86400000).toISOString(),
        warrantyProvider: 'Siemens UPTIME Contract',
        purchaseDate: new Date(Date.now() - 480 * 86400000).toISOString(),
        purchaseCost: 420000,
        lastServicedAt: new Date(Date.now() - 95 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-3', woNumber: 'BMWO-1052', type: 'REPAIR', priority: 'CRITICAL', issue: 'Gantry slip-ring thermal warning during contrast scan; awaiting OEM tube calibration', technicianName: 'Engr. Tanvir Alam (EMP-0021)', status: 'IN_PROGRESS', downtimeHours: 14.5, cost: 4200, openedAt: new Date(Date.now() - 86400000).toISOString(), closedAt: null },
        ],
      },
    },
    {
      assetCode: 'BIO-004',
      name: 'Fresenius 5008S Hemodialysis System',
      department: 'Internal Medicine',
      nextCalibration: new Date(Date.now() + 62 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'Fresenius Medical Care',
        model: '5008S CorDiax',
        serialNumber: 'SN-FMC-5008-55019',
        location: 'Renal Dialysis Unit · Station 3',
        riskClass: 'HIGH',
        pmDueDate: new Date(Date.now() + 40 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 35 * 86400000).toISOString(),
        warrantyProvider: 'Fresenius Technical Support',
        purchaseDate: new Date(Date.now() - 695 * 86400000).toISOString(),
        purchaseCost: 26800,
        lastServicedAt: new Date(Date.now() - 45 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-4', woNumber: 'BMWO-1029', type: 'PM', priority: 'NORMAL', issue: 'Conductivity cell & blood leak detector verification', technicianName: 'Engr. Hasan Mahmud (EMP-0018)', status: 'COMPLETED', downtimeHours: 2.5, cost: 310, resolutionNote: 'Dialysate flow & ultrafiltration calibrated', openedAt: new Date(Date.now() - 45 * 86400000).toISOString(), closedAt: new Date(Date.now() - 45 * 86400000 + 9000000).toISOString() },
        ],
      },
    },
    {
      assetCode: 'BIO-005',
      name: 'Mindray BeneVision N17 Multiparameter Monitor',
      department: 'Critical Care',
      nextCalibration: new Date(Date.now() + 110 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'Mindray',
        model: 'BeneVision N17',
        serialNumber: 'SN-MR-N17-33910',
        location: 'ICU Wing · Bed Bay 2',
        riskClass: 'MEDIUM',
        pmDueDate: new Date(Date.now() + 75 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 520 * 86400000).toISOString(),
        warrantyProvider: 'Mindray Standard Warranty',
        purchaseDate: new Date(Date.now() - 210 * 86400000).toISOString(),
        purchaseCost: 8900,
        lastServicedAt: new Date(Date.now() - 20 * 86400000).toISOString(),
        workOrders: [],
      },
    },
    {
      assetCode: 'BIO-006',
      name: 'Dräger Fabius Plus XL Anesthesia Workstation',
      department: 'General Surgery',
      nextCalibration: new Date(Date.now() + 11 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'Dräger Medical',
        model: 'Fabius Plus XL',
        serialNumber: 'SN-DRG-FAB-91022',
        location: 'Main Operating Theatre · OT-1',
        riskClass: 'HIGH',
        pmDueDate: new Date(Date.now() + 11 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 300 * 86400000).toISOString(),
        warrantyProvider: 'Dräger TotalCare',
        purchaseDate: new Date(Date.now() - 400 * 86400000).toISOString(),
        purchaseCost: 48500,
        lastServicedAt: new Date(Date.now() - 80 * 86400000).toISOString(),
        workOrders: [],
      },
    },
    {
      assetCode: 'BIO-007',
      name: 'B. Braun Infusomat Space Infusion Pump',
      department: 'Cardiology',
      nextCalibration: new Date(Date.now() + 85 * 86400000),
      status: 'OPERATIONAL',
      meta: {
        manufacturer: 'B. Braun',
        model: 'Infusomat Space',
        serialNumber: 'SN-BB-INF-66201',
        location: 'Cardiology Telemetry · Med Cart 2',
        riskClass: 'MEDIUM',
        pmDueDate: new Date(Date.now() + 50 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() - 42 * 86400000).toISOString(),
        warrantyProvider: 'Warranty Expired (T&M)',
        purchaseDate: new Date(Date.now() - 1150 * 86400000).toISOString(),
        purchaseCost: 2450,
        lastServicedAt: new Date(Date.now() - 18 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-5', woNumber: 'BMWO-1044', type: 'REPAIR', priority: 'NORMAL', issue: 'Occluded downstream pressure sensor alarm fault', technicianName: 'Engr. Tanvir Alam (EMP-0021)', status: 'COMPLETED', downtimeHours: 3.5, cost: 195, resolutionNote: 'Replaced pressure diaphragm & verified flow accuracy', openedAt: new Date(Date.now() - 19 * 86400000).toISOString(), closedAt: new Date(Date.now() - 18 * 86400000).toISOString() },
        ],
      },
    },
    {
      assetCode: 'BIO-008',
      name: 'Olympus EVIS EXERA III Video Processor',
      department: 'Internal Medicine',
      nextCalibration: new Date(Date.now() - 12 * 86400000),
      status: 'DOWN',
      meta: {
        manufacturer: 'Olympus Medical',
        model: 'CV-190 EVIS EXERA III',
        serialNumber: 'SN-OLY-190-44081',
        location: 'Endoscopy Suite · Procedure Room 1',
        riskClass: 'LOW',
        pmDueDate: new Date(Date.now() - 9 * 86400000).toISOString(),
        warrantyUntil: new Date(Date.now() + 90 * 86400000).toISOString(),
        warrantyProvider: 'Olympus EndoCare',
        purchaseDate: new Date(Date.now() - 620 * 86400000).toISOString(),
        purchaseCost: 29400,
        lastServicedAt: new Date(Date.now() - 130 * 86400000).toISOString(),
        workOrders: [
          { id: 'wo-seed-6', woNumber: 'BMWO-1055', type: 'REPAIR', priority: 'HIGH', issue: 'Xenon light source lamp ignition failure during EGD prep', technicianName: 'Engr. Hasan Mahmud (EMP-0018)', status: 'OPEN', downtimeHours: 18.0, cost: 950, openedAt: new Date(Date.now() - 86400000 * 2).toISOString(), closedAt: null },
        ],
      },
    },
  ];

  for (const item of bioSeed) {
    const rec = await prisma.biomedicalAsset.upsert({
      where: { assetCode: item.assetCode },
      update: {
        name: item.name,
        department: item.department,
        nextCalibration: item.nextCalibration,
        status: item.status,
      },
      create: {
        assetCode: item.assetCode,
        name: item.name,
        department: item.department,
        nextCalibration: item.nextCalibration,
        status: item.status,
      },
    });
    await setMeta(`bio_meta:${rec.id}`, item.meta);
  }

  // Expand DRG Catalog to 10 realistic MS-DRG codes
  const drgSeed = [
    { code: 'DRG-470', description: 'Major Hip & Knee Joint Replacement w/o MCC', weight: 1.92 },
    { code: 'DRG-291', description: 'Heart Failure & Shock w/ MCC', weight: 1.38 },
    { code: 'DRG-194', description: 'Simple Pneumonia & Pleurisy w/ CC', weight: 0.94 },
    { code: 'DRG-392', description: 'Esophagitis, Gastroenteritis & Misc Digestive Disorders', weight: 0.78 },
    { code: 'DRG-190', description: 'Chronic Obstructive Pulmonary Disease w/ MCC', weight: 1.18 },
    { code: 'DRG-247', description: 'Percutaneous Cardiovascular Proc w/ Drug-Eluting Stent', weight: 2.14 },
    { code: 'DRG-689', description: 'Kidney & Urinary Tract Infections w/ MCC', weight: 1.12 },
    { code: 'DRG-871', description: 'Septicemia or Severe Sepsis w/o MV >96 Hours w/ MCC', weight: 1.89 },
    { code: 'DRG-638', description: 'Diabetes w/ CC', weight: 0.86 },
    { code: 'DRG-208', description: 'Respiratory System Diagnosis w/ Ventilator Support <=96 Hours', weight: 2.46 },
  ];
  const drgRows: Record<string, { id: string; code: string; weight: number }> = {};
  for (const d of drgSeed) {
    const rec = await prisma.dRGCode.upsert({
      where: { code: d.code },
      update: { description: d.description, weight: d.weight },
      create: d,
    });
    drgRows[d.code] = { id: rec.id, code: rec.code, weight: rec.weight };
  }

  // Seed Coding Encounters linked to real Admissions & Employees
  const admissions = await prisma.admission.findMany({ take: 8, orderBy: { admittedAt: 'asc' } });
  const coders = await prisma.employee.findMany({ take: 4, orderBy: { employeeCode: 'asc' } });
  const codingTemplates = [
    {
      drg: 'DRG-194',
      status: 'BILLED',
      primary: { code: 'J18.9', description: 'Pneumonia, unspecified organism (Community-Acquired)' },
      secondary: [{ code: 'I10', description: 'Essential (primary) hypertension' }],
      procedures: [{ code: '99223', description: 'Initial hospital inpatient care, high complexity' }, { code: '71260', description: 'CT thorax / chest with contrast material' }],
      actualFactor: 0.98,
      payer: 'MetLife Health Insurance',
      queries: [],
    },
    {
      drg: 'DRG-190',
      status: 'AUDITED',
      primary: { code: 'J44.1', description: 'Chronic obstructive pulmonary disease with acute exacerbation' },
      secondary: [{ code: 'Z87.891', description: 'Personal history of nicotine dependence' }, { code: 'E87.6', description: 'Hypokalemia' }],
      procedures: [{ code: '99233', description: 'Subsequent hospital care, high complexity' }],
      actualFactor: 1.0,
      payer: 'National Care TPA',
      queries: [
        { id: 'cq-seed-1', type: 'PHYSICIAN_QUERY', reason: 'Clarify acute vs chronic hypercapnic respiratory failure for MCC specificity', targetRole: 'Pulmonology Attending', raisedBy: 'coder.lead@hospital.com', raisedAt: new Date(Date.now() - 86400000 * 3).toISOString(), status: 'RESOLVED', resolutionNote: 'Confirmed acute on chronic respiratory acidosis in progress note.', resolvedAt: new Date(Date.now() - 86400000 * 2).toISOString() },
      ],
    },
    {
      drg: 'DRG-247',
      status: 'CODED',
      primary: { code: 'I20.0', description: 'Unstable angina' },
      secondary: [{ code: 'I10', description: 'Essential (primary) hypertension' }, { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications' }],
      procedures: [{ code: '93458', description: 'Left heart catheterization w/ coronary angiography' }, { code: '92928', description: 'Percutaneous transcatheter placement of intracoronary stent' }],
      actualFactor: 0.85,
      payer: 'Prudential Corporate Plan',
      queries: [
        { id: 'cq-seed-2', type: 'PAYER_REJECTION', reason: 'Payer requested cath lab stent lot & vessel modifier documentation prior to remittance', targetRole: 'RCM Billing Desk', raisedBy: 'claims@prudential-health.com', raisedAt: new Date(Date.now() - 86400000).toISOString(), status: 'OPEN' },
      ],
    },
    {
      drg: 'DRG-689',
      status: 'IN_REVIEW',
      primary: { code: 'N10', description: 'Acute pyelonephritis' },
      secondary: [{ code: 'N17.9', description: 'Acute kidney failure, unspecified' }],
      procedures: [{ code: '99223', description: 'Initial hospital inpatient care, high complexity' }],
      actualFactor: 0.4,
      payer: 'CityCare Medical Shield',
      queries: [
        { id: 'cq-seed-3', type: 'PHYSICIAN_QUERY', reason: 'Confirm whether AKI (N17.9) meets KDIGO stage 2 criteria for secondary MCC capture', targetRole: 'Dr. Attending MD', raisedBy: 'coder.lead@hospital.com', raisedAt: new Date(Date.now() - 43200000).toISOString(), status: 'OPEN' },
      ],
    },
    {
      drg: 'DRG-871',
      status: 'BILLED',
      primary: { code: 'A41.9', description: 'Sepsis, unspecified organism' },
      secondary: [{ code: 'R65.20', description: 'Severe sepsis without septic shock' }, { code: 'D64.9', description: 'Anemia, unspecified' }],
      procedures: [{ code: '36556', description: 'Insertion of non-tunneled centrally inserted venous catheter' }, { code: '99223', description: 'Initial hospital inpatient care, high complexity' }],
      actualFactor: 1.02,
      payer: 'Apex National Insurer',
      queries: [],
    },
    {
      drg: 'DRG-291',
      status: 'CODED',
      primary: { code: 'I50.23', description: 'Acute on chronic systolic (congestive) heart failure' },
      secondary: [{ code: 'I48.91', description: 'Unspecified atrial fibrillation' }],
      procedures: [{ code: '93306', description: 'Transthoracic echocardiography (TTE) complete w/ Doppler' }],
      actualFactor: 0.72,
      payer: 'Medicare Advantage TPA',
      queries: [],
    },
    {
      drg: null,
      status: 'UN_CODED',
      primary: null,
      secondary: [],
      procedures: [],
      actualFactor: 0,
      payer: 'Self-Pay / Insurance Pending',
      queries: [],
    },
  ];

  const existingCoding = await prisma.setting.findUnique({ where: { key: 'coding_encounters_v1' } });
  if (!existingCoding && admissions.length > 0) {
    const seededEncounters = admissions.map((adm, i) => {
      const tpl = codingTemplates[i % codingTemplates.length];
      const drgObj = tpl.drg ? drgRows[tpl.drg] : undefined;
      const coder = coders[i % Math.max(1, coders.length)];
      const expected = drgObj ? Math.round(drgObj.weight * 6200 * 100) / 100 : 0;
      const actual = Math.round(expected * tpl.actualFactor * 100) / 100;
      return {
        id: `enc-${adm.id}`,
        admissionId: adm.id,
        encounterCode: adm.admissionCode,
        patientId: adm.patientId,
        primaryIcd10: tpl.primary,
        secondaryIcd10s: tpl.secondary,
        procedures: tpl.procedures,
        drgId: drgObj?.id ?? null,
        drgCode: drgObj?.code ?? null,
        status: tpl.status,
        coderId: tpl.status === 'UN_CODED' ? null : (coder?.id ?? null),
        coderName: tpl.status === 'UN_CODED' ? null : (coder ? `${coder.firstName} ${coder.lastName} (${coder.employeeCode})` : 'Certified Coder'),
        codedAt: ['CODED', 'AUDITED', 'BILLED'].includes(tpl.status) ? new Date(Date.now() - (i + 1) * 86400000).toISOString() : null,
        auditorName: ['AUDITED', 'BILLED'].includes(tpl.status) ? 'Senior Coding Auditor' : null,
        auditedAt: ['AUDITED', 'BILLED'].includes(tpl.status) ? new Date(Date.now() - i * 43200000).toISOString() : null,
        expectedReimbursement: expected,
        actualReimbursement: actual,
        payerName: tpl.payer,
        notes: adm.diagnosis ?? '',
        queries: tpl.queries,
        updatedAt: new Date(Date.now() - i * 3600000).toISOString(),
      };
    });
    await setMeta('coding_encounters_v1', seededEncounters);
  }
  if ((await prisma.mortuary.count()) === 0) {
    await prisma.mortuary.createMany({
      data: [
        { compartment: 'M-01', deceasedName: 'Recorded Case #101', dateOfDeath: new Date(Date.now() - 86400000), causeOfDeath: 'Cardiac arrest', status: 'OCCUPIED' },
        { compartment: 'M-02', deceasedName: 'Recorded Case #102', dateOfDeath: new Date(Date.now() - 3 * 86400000), causeOfDeath: 'Respiratory failure', status: 'RELEASED', releasedAt: new Date() },
      ],
    });
  }
  if ((await prisma.housekeepingTask.count()) === 0) {
    await prisma.housekeepingTask.createMany({
      data: [
        { zone: 'ICU Wing', taskType: 'Terminal Disinfection', assignedTo: 'Team A', status: 'IN_PROGRESS' },
        { zone: 'OPD Lobby', taskType: 'Floor Sanitization', assignedTo: 'Team B', status: 'COMPLETED' },
        { zone: 'OT-4', taskType: 'Post-Op Cleaning', assignedTo: 'Team C', status: 'PENDING' },
      ],
    });
  }
  if ((await prisma.linenInventory.count()) === 0) {
    await prisma.linenInventory.createMany({
      data: [
        { itemName: 'Bed Sheets (White)', parLevel: 300, inStock: 265, soiled: 35 },
        { itemName: 'Surgical Gowns', parLevel: 150, inStock: 120, soiled: 22 },
        { itemName: 'Patient Pillows', parLevel: 200, inStock: 190, soiled: 10 },
      ],
    });
  }
  if ((await prisma.visitorLog.count()) === 0) {
    await prisma.visitorLog.createMany({
      data: [
        { visitorName: 'Salman Rahman', badgeNumber: 'BDG-1001', visiting: 'General Ward A / B-02' },
        { visitorName: 'Nusrat Jahan', badgeNumber: 'BDG-1002', visiting: 'ICU Wing / B-11' },
      ],
    });
  }
  if ((await prisma.facilityWorkOrder.count()) === 0) {
    await prisma.facilityWorkOrder.createMany({
      data: [
        { title: 'Chiller Unit #2 Pressure Check', category: 'HVAC', priority: 'HIGH', status: 'OPEN' },
        { title: 'Emergency Exit Lighting Audit', category: 'FIRE', priority: 'NORMAL', status: 'IN_PROGRESS' },
      ],
    });
  }
  if ((await prisma.vehicle.count()) === 0) {
    await prisma.vehicle.createMany({
      data: [
        { plateNumber: 'DHA-FLT-201', type: 'Staff Shuttle', driverName: 'Anwar Hossain', status: 'AVAILABLE' },
        { plateNumber: 'DHA-FLT-202', type: 'Courier Van', driverName: 'Rubel Mia', status: 'IN_USE' },
      ],
    });
  }
  if ((await prisma.cafeteriaMenu.count()) === 0) {
    await prisma.cafeteriaMenu.createMany({
      data: [
        { name: 'Low-Sodium Chicken Khichuri', category: 'Patient Meal', price: 3.5, available: true },
        { name: 'Grilled Fish & Steamed Veg', category: 'Staff Lunch', price: 5.0, available: true },
        { name: 'Diabetic Oats Bowl', category: 'Patient Meal', price: 2.8, available: true },
      ],
    });
  }
  if ((await prisma.parkingSlot.count()) === 0) {
    await prisma.parkingSlot.createMany({
      data: [
        { slotCode: 'P-A01', zone: 'Staff', occupiedBy: 'Dr. Rahman', status: 'OCCUPIED' },
        { slotCode: 'P-A02', zone: 'Staff', status: 'FREE' },
        { slotCode: 'P-B01', zone: 'Visitor', occupiedBy: 'DHA-12-3456', status: 'OCCUPIED' },
        { slotCode: 'P-B02', zone: 'Visitor', status: 'FREE' },
      ],
    });
  }
  console.log('Phase 4 seed complete!');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
