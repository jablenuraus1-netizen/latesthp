import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function setMeta(prefix: string, id: string, value: unknown) {
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

async function setJson(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

async function main() {
  const patients = await prisma.patient.findMany({ take: 15 });
  if (patients.length === 0) {
    console.log('Run main seed first.');
    return;
  }
  const pid = (i: number) => patients[i % patients.length].id;

  // 1. ICU / Critical Care
  if ((await prisma.iCURecord.count()) === 0) {
    const icuProfiles = [
      { sofa: 9, news2: 10, gcs: 11, spo2: 92, ph: '7.31', pao2: '72', paco2: '48', lactate: '3.4', infusions: 'Norepinephrine 0.12 mcg/kg/min, Insulin 2 U/hr', inMl: 2850, outMl: 1920, bed: 'ICU-01', note: 'Septic shock resuscitation; serial lactate q2h.' },
      { sofa: 6, news2: 7, gcs: 13, spo2: 95, ph: '7.38', pao2: '84', paco2: '42', lactate: '1.9', infusions: 'Heparin 1000 U/hr, Pantoprazole 8 mg/hr', inMl: 2200, outMl: 2150, bed: 'ICU-02', note: 'Post-cardiac arrest monitoring; weaning vasopressors.' },
      { sofa: 4, news2: 5, gcs: 14, spo2: 97, ph: '7.41', pao2: '94', paco2: '39', lactate: '1.2', infusions: 'Dexmedetomidine 0.4 mcg/kg/hr', inMl: 1900, outMl: 1850, bed: 'ICU-03', note: 'ARDS recovery phase; SBT planned tomorrow.' },
      { sofa: 8, news2: 9, gcs: 10, spo2: 93, ph: '7.34', pao2: '76', paco2: '45', lactate: '2.7', infusions: 'Norepinephrine 0.08 mcg/kg/min, Propofol 25 mcg/kg/min', inMl: 2600, outMl: 1750, bed: 'ICU-04', note: 'Severe community-acquired pneumonia with hypoxemia.' },
      { sofa: 5, news2: 6, gcs: 14, spo2: 96, ph: '7.39', pao2: '89', paco2: '41', lactate: '1.4', infusions: 'Maintenance NS 75 mL/hr', inMl: 2100, outMl: 2050, bed: 'ICU-05', note: 'Post-op neuro observation; pupils equal & reactive.' },
      { sofa: 7, news2: 8, gcs: 12, spo2: 94, ph: '7.36', pao2: '80', paco2: '44', lactate: '2.1', infusions: 'Furosemide 5 mg/hr, Dobutamine 3 mcg/kg/min', inMl: 1650, outMl: 2450, bed: 'ICU-06', note: 'Acute decompensated heart failure; targeting negative balance.' },
    ];
    for (let i = 0; i < icuProfiles.length; i++) {
      const p = icuProfiles[i];
      const rec = await prisma.iCURecord.create({
        data: {
          patientId: pid(i),
          sofaScore: p.sofa,
          news2Score: p.news2,
          notes: p.note,
          recordedAt: new Date(Date.now() - i * 3600000 * 3),
        },
      });
      await setMeta('icu_meta', rec.id, {
        gcs: p.gcs,
        spo2: p.spo2,
        abgPh: p.ph,
        abgPao2: p.pao2,
        abgPaco2: p.paco2,
        abgLactate: p.lactate,
        infusions: p.infusions,
        fluidInMl: p.inMl,
        fluidOutMl: p.outMl,
        bedLabel: p.bed,
      });
      await prisma.ventilatorLog.create({
        data: {
          patientId: pid(i),
          mode: i % 2 === 0 ? 'AC/VC' : 'PSV',
          fio2: Number((0.4 + (i % 3) * 0.1).toFixed(2)),
          peep: 6 + (i % 4),
          tidalVolume: 440 + i * 15,
          recordedAt: new Date(Date.now() - i * 3600000 * 3),
        },
      });
    }
  }

  // 2. Nursing Station (Care Plans, MAR, SBAR Handovers)
  if ((await prisma.nursingCarePlan.count()) === 0) {
    const plans = [
      'Fall precautions active; monitor vitals q4h; assist ambulation with two-person support and reassess pain score q6h.',
      'Strict hourly intake/output fluid balance chart; daily standing weight before breakfast; notify MD if urine output < 30 mL/hr.',
      'Post-operative surgical wound inspection q8h; dry sterile dressing; encourage incentive spirometry 10 breaths/hr while awake.',
      'Diabetic glycemic protocol: capillary blood glucose AC/HS; slide-scale insulin per orders; inspect lower extremities daily.',
      'Respiratory support: keep SpO2 ≥ 94%; titrate O2 nasal cannula; reposition q2h and elevate head of bed 30 degrees.',
      'Pressure injury prevention: Braden reassessment daily; offload heels; skin barrier application and turn schedule q2h.',
    ];
    const marItems = [
      { med: 'Ceftriaxone 1g', dose: '1 g', route: 'IV', freq: 'q12h', status: 'GIVEN', by: 'RN Farhana Akter', co: 'RN Nusrat Jahan' },
      { med: 'Paracetamol 500mg', dose: '500 mg', route: 'PO', freq: 'q6h PRN', status: 'GIVEN', by: 'RN Taslima Begum', co: null },
      { med: 'Piperacillin-Tazobactam', dose: '4.5 g', route: 'IV', freq: 'q8h', status: 'GIVEN', by: 'RN Farhana Akter', co: 'RN Shirin Sultana' },
      { med: 'Furosemide', dose: '40 mg', route: 'IV', freq: 'BD', status: 'HELD', by: 'RN Rafiqul Islam', co: null },
      { med: 'Enoxaparin', dose: '40 mg', route: 'SC', freq: 'OD', status: 'SCHEDULED', by: 'RN Nusrat Jahan', co: null },
      { med: 'Pantoprazole', dose: '40 mg', route: 'IV', freq: 'OD', status: 'GIVEN', by: 'RN Taslima Begum', co: null },
    ];
    for (let i = 0; i < 6; i++) {
      await prisma.nursingCarePlan.create({
        data: { patientId: pid(i), plan: plans[i], status: i === 5 ? 'REVIEW' : 'ACTIVE' },
      });
      const m = marItems[i];
      const rec = await prisma.mARRecord.create({
        data: {
          patientId: pid(i),
          medication: `${m.med} ${m.route}`,
          dose: m.dose,
          administeredBy: m.by,
          administeredAt: new Date(Date.now() - i * 3600000 * 2),
        },
      });
      await setMeta('mar_meta', rec.id, {
        route: m.route,
        frequency: m.freq,
        scheduledAt: new Date(Date.now() - i * 3600000 * 2 - 600000).toISOString(),
        status: m.status,
        coSignedBy: m.co ?? undefined,
        coSignedAt: m.co ? new Date(Date.now() - i * 3600000 * 2).toISOString() : undefined,
        notes: m.status === 'HELD' ? 'Held due to BP 92/58 mmHg; MD notified.' : undefined,
      });
    }
    await setJson('nursing_handovers', [
      {
        id: 'sbar-seed-1',
        shift: 'Morning → Evening',
        patientId: pid(0),
        patientLabel: `${patients[0].firstName} ${patients[0].lastName} (${patients[0].patientCode})`,
        situation: 'Spiking low-grade fever 38.2°C post-op Day 2; IV Ceftriaxone given on schedule.',
        background: 'Admitted for laparoscopic cholecystectomy; no known drug allergies.',
        assessment: 'Hemodynamically stable, BP 122/76, HR 88, wound clean and dry without erythema.',
        recommendation: 'Repeat CBC and CRP at 18:00; continue q4h vitals and alert on-call surgeon if T > 38.5°C.',
        author: 'RN Farhana Akter',
        createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
      },
      {
        id: 'sbar-seed-2',
        shift: 'Night → Morning',
        patientId: pid(3),
        patientLabel: `${patients[3 % patients.length].firstName} ${patients[3 % patients.length].lastName} (${patients[3 % patients.length].patientCode})`,
        situation: 'Morning Furosemide 40 mg IV held for borderline hypotension (BP 92/58 mmHg).',
        background: 'Acute decompensated heart failure on strict I/O monitoring.',
        assessment: 'Alert and comfortable, SpO2 95% on 2L O2, urine output 42 mL/hr overnight.',
        recommendation: 'Recheck orthostatic BP after breakfast and confirm loop diuretic plan on morning rounds.',
        author: 'RN Rafiqul Islam',
        createdAt: new Date(Date.now() - 3600000 * 10).toISOString(),
      },
    ]);
  }

  // 3. Blood Bank & Transfusion (Realistic Donors, Units, Crossmatches, Cold Chain)
  if ((await prisma.bloodDonor.count()) === 0) {
    const donors = [
      { name: 'Rohan Das', group: 'A+', phone: '+8801711223341', tti: 'NEGATIVE', hb: 14.2 },
      { name: 'Nabila Rahman', group: 'O+', phone: '+8801711223342', tti: 'NEGATIVE', hb: 13.4 },
      { name: 'Farhan Ahmed', group: 'B+', phone: '+8801711223343', tti: 'NEGATIVE', hb: 14.8 },
      { name: 'Tania Islam', group: 'AB+', phone: '+8801711223344', tti: 'PENDING', hb: 12.9 },
      { name: 'Sajid Hossain', group: 'O-', phone: '+8801711223345', tti: 'NEGATIVE', hb: 15.1 },
      { name: 'Ruma Akter', group: 'A-', phone: '+8801711223346', tti: 'NEGATIVE', hb: 13.1 },
    ];
    const units: any[] = [];
    for (let i = 0; i < donors.length; i++) {
      const dn = donors[i];
      const donor = await prisma.bloodDonor.create({
        data: {
          fullName: dn.name,
          bloodGroup: dn.group,
          phone: dn.phone,
          lastDonated: new Date(Date.now() - (45 + i * 20) * 86400000),
        },
      });
      await setMeta('bb_donor_meta', donor.id, { ttiStatus: dn.tti, eligible: dn.tti !== 'REACTIVE', hemoglobin: dn.hb });
      const u = await prisma.bloodUnit.create({
        data: {
          bagCode: `BB-2026-0${i + 1}`,
          bloodGroup: dn.group,
          component: i % 3 === 0 ? 'PRBC' : i % 3 === 1 ? 'FFP' : 'PLATELETS',
          expiryDate: new Date(Date.now() + (i === 2 ? 4 : 18 + i * 6) * 86400000),
          status: i === 0 ? 'RESERVED' : 'AVAILABLE',
        },
      });
      await setMeta('bb_unit_meta', u.id, {
        volumeMl: u.component === 'FFP' ? 250 : u.component === 'PLATELETS' ? 60 : 350,
        storageTempC: u.component === 'FFP' ? -24.2 : u.component === 'PLATELETS' ? 22.0 : 3.8,
      });
      units.push(u);
    }
    if ((await prisma.crossmatch.count()) === 0 && units.length >= 5) {
      for (let i = 0; i < 5; i++) {
        const compat = i !== 3;
        const cm = await prisma.crossmatch.create({
          data: { patientId: pid(i), unitId: units[i].id, compatible: compat },
        });
        await setMeta('bb_cm_meta', cm.id, {
          method: i % 2 === 0 ? 'IAT / Gel Card' : 'Immediate Spin + AHG',
          performedBy: 'Md. Shakil Hossain (MT)',
          status: compat ? (i === 1 ? 'ISSUED' : 'COMPATIBLE') : 'INCOMPATIBLE',
          reaction: i === 1 ? 'None observed' : 'None',
          notes: compat ? 'Major & minor crossmatch negative.' : 'Agglutination 2+ noted; unit quarantined for patient.',
        });
      }
    }
    await setJson('bb_cold_chain', [
      { id: 'cc-1', unitName: 'PRBC Fridge A', tempC: 3.8, targetRange: '2°C to 6°C', inRange: true, recordedBy: 'Blood Bank Officer', recordedAt: new Date(Date.now() - 3600000 * 2).toISOString() },
      { id: 'cc-2', unitName: 'FFP Deep Freezer', tempC: -24.5, targetRange: '-30°C to -18°C', inRange: true, recordedBy: 'Blood Bank Officer', recordedAt: new Date(Date.now() - 3600000 * 4).toISOString() },
      { id: 'cc-3', unitName: 'PRBC Fridge B', tempC: 5.7, targetRange: '2°C to 6°C', inRange: true, recordedBy: 'Night Tech', recordedAt: new Date(Date.now() - 3600000 * 6).toISOString() },
    ]);
  }

  // 4. Dialysis / Renal Care
  if ((await prisma.dialysisSession.count()) === 0) {
    const metaList = [
      { zone: 'POSITIVE', ktv: 1.32, dry: 64, pre: 66.5, post: 64.2, uf: 2300, dialyzer: 'FX-80 High Flux', access: 'AV Fistula (Left Forearm)', preBp: '146/88', midBp: '132/80', postBp: '124/76', pulse: 80, note: 'Hepatitis-B isolation bay; tolerated session well.' },
      { zone: 'NEGATIVE', ktv: 1.41, dry: 70, pre: 72.1, post: 70.0, uf: 2100, dialyzer: 'Revaclear 400', access: 'AV Fistula (Right Forearm)', preBp: '138/82', midBp: '126/78', postBp: '120/74', pulse: 74, note: 'No intradialytic hypotension or cramping.' },
      { zone: 'NEGATIVE', ktv: 1.18, dry: 58, pre: 60.4, post: 58.6, uf: 1800, dialyzer: 'FX-60 Low Flux', access: 'Tunneled IJ Catheter', preBp: '134/80', midBp: '116/72', postBp: '118/74', pulse: 84, note: 'Mild cramping at hour 3; UF rate reduced slightly.' },
      { zone: 'NEGATIVE', ktv: 1.46, dry: 75, pre: 77.6, post: 75.1, uf: 2500, dialyzer: 'FX-80 High Flux', access: 'AV Graft (Left Upper Arm)', preBp: '142/86', midBp: '128/78', postBp: '122/76', pulse: 76, note: 'Achieved target dry weight; good clearance.' },
      { zone: 'NEGATIVE', ktv: 1.36, dry: 62, pre: 64.0, post: 62.1, uf: 1900, dialyzer: 'Revaclear 400', access: 'AV Fistula (Left Forearm)', preBp: '132/78', midBp: '124/76', postBp: '120/72', pulse: 72, note: 'Uneventful 4-hour hemodialysis session.' },
    ];
    for (let i = 0; i < metaList.length; i++) {
      const m = metaList[i];
      const rec = await prisma.dialysisSession.create({
        data: {
          patientId: pid(i),
          machineCode: `HD-0${i + 1}`,
          zone: m.zone,
          ktvValue: m.ktv,
          sessionDate: new Date(Date.now() - i * 86400000),
          notes: m.note,
        },
      });
      await setMeta('dialysis_meta', rec.id, {
        durationMin: 240,
        dialyzer: m.dialyzer,
        dryWeightKg: m.dry,
        preWeightKg: m.pre,
        postWeightKg: m.post,
        ufMl: m.uf,
        qbMlMin: 300,
        qdMlMin: 500,
        vascularAccess: m.access,
        preBp: m.preBp,
        midBp: m.midBp,
        postBp: m.postBp,
        pulse: m.pulse,
      });
    }
  }

  // 5. Oncology / Chemotherapy
  if ((await prisma.chemoProtocol.count()) === 0) {
    const chemos = [
      { diagnosis: 'Colorectal Adenocarcinoma', tnm: 'Stage IIIB (T3N1M0)', regimen: 'FOLFOX-6', cycle: 4, total: 6, h: 170, w: 72, doseM2: 85, anc: 2.3, plt: 186, alt: 31, bili: 0.7, chair: 'Chair A-01', grade: 1, tox: 'Grade 1 Nausea & cold sensitivity', status: 'ACTIVE', signed: 'pharmacist@hospital.com' },
      { diagnosis: 'Invasive Ductal Breast Cancer', tnm: 'Stage IIA (T2N0M0)', regimen: 'AC-T', cycle: 3, total: 8, h: 160, w: 62, doseM2: 60, anc: 1.9, plt: 154, alt: 29, bili: 0.6, chair: 'Chair A-03', grade: 0, tox: 'None', status: 'ACTIVE', signed: 'pharmacist@hospital.com' },
      { diagnosis: 'Non-Small Cell Lung Cancer', tnm: 'Stage IIIA (T2N2M0)', regimen: 'Carboplatin + Paclitaxel', cycle: 2, total: 6, h: 172, w: 68, doseM2: 175, anc: 1.1, plt: 92, alt: 48, bili: 0.9, chair: 'Chair B-02', grade: 3, tox: 'Grade 3 Neutropenia & thrombocytopenia', status: 'ON_HOLD', signed: null },
      { diagnosis: 'Diffuse Large B-Cell Lymphoma', tnm: 'Stage IIE', regimen: 'R-CHOP', cycle: 5, total: 6, h: 166, w: 65, doseM2: 375, anc: 2.8, plt: 210, alt: 25, bili: 0.5, chair: 'Chair B-04', grade: 1, tox: 'Grade 1 Fatigue', status: 'ACTIVE', signed: null },
    ];
    for (let i = 0; i < chemos.length; i++) {
      const c = chemos[i];
      const bsa = Math.round(Math.sqrt((c.h * c.w) / 3600) * 100) / 100;
      const rec = await prisma.chemoProtocol.create({
        data: { patientId: pid(i), regimen: c.regimen, cycle: c.cycle, totalCycles: c.total, toxicity: c.tox, status: c.status },
      });
      await setMeta('chemo_meta', rec.id, {
        diagnosis: c.diagnosis,
        tnmStage: c.tnm,
        heightCm: c.h,
        weightKg: c.w,
        bsaM2: bsa,
        doseMgPerM2: c.doseM2,
        calculatedDoseMg: Math.round(bsa * c.doseM2),
        anc: c.anc,
        platelets: c.plt,
        alt: c.alt,
        bilirubin: c.bili,
        labCleared: c.anc >= 1.5 && c.plt >= 100 && c.alt <= 120 && c.bili <= 1.5,
        cycleDate: new Date(Date.now() - (5 + i * 3) * 86400000).toISOString().slice(0, 10),
        nextCycleDate: new Date(Date.now() + (9 + i * 3) * 86400000).toISOString().slice(0, 10),
        infusionChair: c.chair,
        ctcaeGrade: c.grade,
        ...(c.signed ? { pharmacySignedBy: c.signed, pharmacySignedAt: new Date(Date.now() - 86400000).toISOString() } : {}),
      });
    }
  }

  // 6. Maternity / Antenatal (Varied LMP/EDD per patient!)
  if ((await prisma.pregnancyRecord.count()) === 0) {
    const femalePatients = await prisma.patient.findMany({
      where: { deletedAt: null, gender: 'FEMALE' },
      orderBy: { patientCode: 'asc' },
      select: { id: true },
      take: 10,
    });
    const pregs = [
      { lmpDaysAgo: 98, g: 1, p: 0, highRisk: false, risk: '', usg: '12wk NT scan normal; CRL matches dates.', bp: '112/72', wt: 59, fhr: 152, fh: 14, pres: 'Cephalic', note: 'Morning nausea improving; folic acid & iron continued.' },
      { lmpDaysAgo: 154, g: 2, p: 1, highRisk: false, risk: '', usg: '20wk anomaly scan normal; posterior placenta.', bp: '118/76', wt: 64.5, fhr: 144, fh: 22, pres: 'Cephalic', note: 'Good fetal movement; anatomy normal.' },
      { lmpDaysAgo: 210, g: 3, p: 1, highRisk: true, risk: 'Gestational diabetes & prior C-section', usg: '28wk growth scan: EFW 1.25 kg, AFI 14 cm.', bp: '132/84', wt: 71.2, fhr: 140, fh: 30, pres: 'Breech', note: 'Blood glucose log reviewed; dietitian follow-up scheduled.' },
      { lmpDaysAgo: 252, g: 2, p: 0, highRisk: true, risk: 'Mild gestational hypertension', usg: '34wk Doppler normal; cephalic presentation.', bp: '138/88', wt: 68.8, fhr: 138, fh: 36, pres: 'Cephalic', note: 'Twice-weekly NST monitoring; trace pedal edema.' },
    ];
    for (let i = 0; i < pregs.length; i++) {
      const m = pregs[i];
      const lmp = new Date(Date.now() - m.lmpDaysAgo * 86400000);
      const edd = new Date(lmp.getTime() + 280 * 86400000);
      const femaleId = femalePatients[i % Math.max(1, femalePatients.length)]?.id ?? pid(i + 4);
      const pr = await prisma.pregnancyRecord.create({
        data: { patientId: femaleId, lmpDate: lmp, eddDate: edd, gravida: m.g, para: m.p, status: 'ACTIVE' },
      });
      await setMeta('preg_meta', pr.id, { highRisk: m.highRisk, riskFactors: m.risk || undefined, ultrasoundLog: m.usg });
      const v = await prisma.antenatalVisit.create({
        data: {
          pregnancyRecordId: pr.id,
          visitDate: new Date(Date.now() - (i * 5 + 2) * 86400000),
          gestationWeeks: Math.floor(m.lmpDaysAgo / 7),
          weightKg: m.wt,
          bloodPressure: m.bp,
          fetalHeartRate: m.fhr,
          notes: m.note,
        },
      });
      await setMeta('anc_visit_meta', v.id, {
        fundalHeightCm: m.fh,
        presentation: m.pres,
        urineProtein: m.highRisk && i === 3 ? '1+' : 'Negative',
      });
    }
  }

  // 7. Dental (with surfaces, CDT code, provider, status)
  if ((await prisma.toothChart.count()) === 0) {
    const teeth = [
      { idx: 0, tooth: 14, cond: 'Caries', proc: 'Resin Composite (2 Surfaces)', surfaces: ['M', 'O'], cdt: 'D2392', prov: 'Dr. Sadia Karim', status: 'PLANNED' },
      { idx: 1, tooth: 19, cond: 'Missing', proc: 'Surgical Implant Placement', surfaces: [], cdt: 'D6010', prov: 'Dr. Tanvir Alam', status: 'PLANNED' },
      { idx: 2, tooth: 3, cond: 'Healthy', proc: 'Adult Prophylaxis (Scaling)', surfaces: ['B', 'L'], cdt: 'D1110', prov: 'Dr. Sadia Karim', status: 'COMPLETED' },
      { idx: 3, tooth: 30, cond: 'Fractured', proc: 'Porcelain/Ceramic Crown', surfaces: ['O', 'D', 'B'], cdt: 'D2740', prov: 'Dr. Tanvir Alam', status: 'IN_PROGRESS' },
      { idx: 0, tooth: 8, cond: 'Filled', proc: 'Resin Composite (1 Surface)', surfaces: ['M'], cdt: 'D2391', prov: 'Dr. Sadia Karim', status: 'COMPLETED' },
      { idx: 4, tooth: 18, cond: 'Caries', proc: 'Root Canal (Molar)', surfaces: ['O', 'D'], cdt: 'D3330', prov: 'Dr. Tanvir Alam', status: 'PLANNED' },
    ];
    for (const t of teeth) {
      const rec = await prisma.toothChart.create({
        data: { patientId: pid(t.idx), toothNumber: t.tooth, condition: t.cond, procedure: t.proc },
      });
      await setMeta('dental_meta', rec.id, {
        surfaces: t.surfaces,
        cdtCode: t.cdt,
        providerName: t.prov,
        status: t.status,
      });
    }
  }

  // 8. Ophthalmology (Distinct Rx per row + 1 Elevated IOP > 21 mmHg!)
  if ((await prisma.eyeRecord.count()) === 0) {
    const exams = [
      { idx: 0, ucvaR: '6/9', ucvaL: '6/12', bcvaR: '6/6', bcvaL: '6/6', iopR: 15, iopL: 16, odS: '-0.75', odC: '-0.50', odA: '90', odAdd: '', osS: '-1.25', osC: '-0.25', osA: '180', osAdd: '', pd: '62', slit: 'Clear cornea & lens OU; quiet AC.', fundus: 'Normal optic disc, C/D 0.3 OU.' },
      { idx: 1, ucvaR: '6/18', ucvaL: '6/12', bcvaR: '6/6', bcvaL: '6/6', iopR: 24, iopL: 23, odS: '-2.25', odC: '-0.75', odA: '175', odAdd: '+1.50', osS: '-1.75', osC: '-0.50', osA: '10', osAdd: '+1.50', pd: '64', slit: 'Mild nuclear sclerosis OU; narrow angles.', fundus: 'Elevated C/D ratio 0.6 OD, 0.55 OS — glaucoma workup ordered.' },
      { idx: 2, ucvaR: '6/6', ucvaL: '6/9', bcvaR: '6/6', bcvaL: '6/6', iopR: 14, iopL: 15, odS: 'Plano', odC: '', odA: '', odAdd: '+1.25', osS: '+0.50', osC: '-0.25', osA: '85', osAdd: '+1.25', pd: '61', slit: 'Clear anterior segment; tear film break-up 8s.', fundus: 'Pink healthy disc, intact macular reflex OU.' },
      { idx: 3, ucvaR: '6/12', ucvaL: '6/18', bcvaR: '6/9', bcvaL: '6/6', iopR: 17, iopL: 18, odS: '-1.50', odC: '-1.00', odA: '160', odAdd: '', osS: '-2.00', osC: '-0.75', osA: '20', osAdd: '', pd: '65', slit: 'Mild allergic conjunctivitis; clear cornea.', fundus: 'Normal retinal vessels and macula OU.' },
    ];
    for (let i = 0; i < exams.length; i++) {
      const e = exams[i];
      const rx = `OD ${e.odS}${e.odC ? ' ' + e.odC + 'x' + e.odA : ''} | OS ${e.osS}${e.osC ? ' ' + e.osC + 'x' + e.osA : ''} PD ${e.pd}mm`;
      const rec = await prisma.eyeRecord.create({
        data: {
          patientId: pid(e.idx),
          vaRight: e.bcvaR,
          vaLeft: e.bcvaL,
          iopRight: e.iopR,
          iopLeft: e.iopL,
          prescription: rx,
          recordedAt: new Date(Date.now() - i * 86400000 * 3),
        },
      });
      await setMeta('eye_meta', rec.id, {
        ucvaRight: e.ucvaR,
        ucvaLeft: e.ucvaL,
        bcvaRight: e.bcvaR,
        bcvaLeft: e.bcvaL,
        odSphere: e.odS,
        odCyl: e.odC,
        odAxis: e.odA,
        odAdd: e.odAdd,
        osSphere: e.osS,
        osCyl: e.osC,
        osAxis: e.osA,
        osAdd: e.osAdd,
        pdMm: e.pd,
        slitLampNotes: e.slit,
        fundusNotes: e.fundus,
        examiner: 'Dr. Mahfuzul Haque',
      });
    }
  }

  // 9–12. Physio, Dietary, Endoscopy, Cardiology
  const employees = await prisma.employee.findMany({ take: 12, select: { id: true, firstName: true, lastName: true, designation: true } });
  const emp = (i: number) => employees.length > 0 ? employees[i % employees.length] : null;
  const empName = (i: number, prefix = '') => {
    const e = emp(i);
    return e ? `${prefix}${e.firstName} ${e.lastName}` : `${prefix}Staff Clinician`;
  };

  if ((await prisma.physioSession.count()) === 0) {
    const physios = [
      { plan: 'Lumbar stabilization, McKenzie extension & core endurance', outcome: 'Pain reduced from 7/10 to 4/10; sitting tolerance improved to 45 min.', dur: 45, sNum: 4, tot: 8, pre: 7, post: 4, rom: 'Lumbar flexion 55° → 75°', att: 'ATTENDED', hep: 'Cat-cow 2×10, pelvic tilts 3×12, brisk walk 20 min daily.' },
      { plan: 'Post-ACL reconstruction quad activation & closed-chain gait drills', outcome: 'Full passive knee extension achieved; minimal effusion after session.', dur: 60, sNum: 6, tot: 12, pre: 5, post: 3, rom: 'Right knee flexion 95° → 118°', att: 'ATTENDED', hep: 'Heel slides 3×15, mini-squats 3×10, ice 15 min post-exercise.' },
      { plan: 'Adhesive capsulitis mobilization & scapular strengthening', outcome: 'Improved overhead reach with mild end-range stiffness.', dur: 45, sNum: 3, tot: 10, pre: 6, post: 4, rom: 'Left shoulder abduction 90° → 125°', att: 'ATTENDED', hep: 'Pendulum swings 3×2 min, wall crawls 2×10 twice daily.' },
      { plan: 'Post-stroke balance retraining, transfers & assisted ambulation', outcome: 'Scheduled for next gait evaluation with quad cane.', dur: 50, sNum: 2, tot: 12, pre: 4, post: 3, rom: 'Left ankle dorsiflexion 0° → 8°', att: 'SCHEDULED', hep: 'Seated weight shifts 3×10, ankle pumps 3×20 hourly.' },
    ];
    for (let i = 0; i < physios.length; i++) {
      const p = physios[i];
      const staff = emp(i + 4);
      const rec = await prisma.physioSession.create({
        data: {
          patientId: pid(i),
          therapist: empName(i + 4),
          plan: p.plan,
          outcome: p.outcome,
          sessionAt: new Date(Date.now() - (i === 3 ? -1 : i) * 86400000),
        },
      });
      await setMeta('physio_meta', rec.id, {
        therapistId: staff?.id,
        therapistName: empName(i + 4),
        durationMin: p.dur,
        sessionNumber: p.sNum,
        totalSessions: p.tot,
        vasPre: p.pre,
        vasPost: p.post,
        romMetric: p.rom,
        attendanceStatus: p.att,
        homeExercisePlan: p.hep,
      });
    }
  }

  if ((await prisma.dietOrder.count()) === 0) {
    const diets = [
      { type: 'Diabetic Low-Sodium', tool: 'MUST', score: 1, h: 170, w: 78, allergies: 'Peanuts', intol: '', npo: false, kcal: 1750, p: 82, c: 190, f: 58, fluid: 1800, tray: 'DELIVERED', signed: 'dietitian@hospital.com', note: 'Consistent carbohydrate meals; sodium ≤ 2 g/day.' },
      { type: 'High-Protein Soft', tool: 'SGA', score: 3, h: 164, w: 49, allergies: '', intol: 'Lactose', npo: false, kcal: 2100, p: 105, c: 245, f: 70, fluid: 2000, tray: 'PREPARING', signed: 'dietitian@hospital.com', note: 'Lactose-free oral nutrition supplement twice daily.' },
      { type: 'NPO (Nil By Mouth)', tool: 'MUST', score: 2, h: 174, w: 66, allergies: 'Shellfish', intol: '', npo: true, kcal: 0, p: 0, c: 0, f: 0, fluid: 0, tray: 'HELD_NPO', signed: null, note: 'Pre-operative hold from midnight for morning laparoscopy.' },
      { type: 'Renal Low-Potassium', tool: 'MNA', score: 10, h: 166, w: 64, allergies: '', intol: '', npo: false, kcal: 1850, p: 65, c: 235, f: 62, fluid: 1200, tray: 'DELIVERED', signed: 'dietitian@hospital.com', note: 'Fluid restriction 1.2 L/day; restrict potassium & phosphorus.' },
      { type: 'Heart-Healthy Regular', tool: 'MNA', score: 13, h: 168, w: 68, allergies: '', intol: 'Gluten', npo: false, kcal: 1900, p: 80, c: 225, f: 55, fluid: 2000, tray: 'PENDING', signed: null, note: 'DASH-aligned menu; gluten-free grains substituted.' },
    ];
    for (let i = 0; i < diets.length; i++) {
      const d = diets[i];
      const bmi = Math.round((d.w / ((d.h / 100) * (d.h / 100))) * 10) / 10;
      const riskTier = d.tool === 'MNA'
        ? (d.score >= 12 ? 'LOW' : d.score >= 8 ? 'MEDIUM' : 'HIGH')
        : d.tool === 'SGA'
          ? (d.score <= 1 ? 'LOW' : d.score === 2 ? 'MEDIUM' : 'HIGH')
          : (d.score >= 2 ? 'HIGH' : d.score === 1 ? 'MEDIUM' : 'LOW');
      const rec = await prisma.dietOrder.create({
        data: { patientId: pid(i), dietType: d.type, screening: d.tool, notes: d.note },
      });
      await setMeta('diet_meta', rec.id, {
        allergies: d.allergies || undefined,
        intolerances: d.intol || undefined,
        npo: d.npo,
        heightCm: d.h,
        weightKg: d.w,
        bmi,
        screeningScore: d.score,
        riskTier,
        calorieTargetKcal: d.kcal,
        proteinG: d.p,
        carbsG: d.c,
        fatG: d.f,
        fluidMl: d.fluid,
        mealTrayStatus: d.tray,
        ...(d.signed ? { dietitianSignedBy: d.signed, dietitianSignedAt: new Date(Date.now() - 7200000).toISOString() } : {}),
      });
    }
  }

  if ((await prisma.endoscopyProcedure.count()) === 0) {
    const endos = [
      { scope: 'EGD-01', proc: 'Upper GI Endoscopy', find: 'Mild antral gastritis; normal esophagus and duodenum; RUT biopsy obtained.', drug: 'Midazolam + Fentanyl', dose: '2 mg + 50 mcg IV', boston: null, biopsy: true, histo: 'PENDING', histoRes: '', hldId: 'HLD-2026-101', hld: 'STERILE_READY', rec: 'Aldrete 10/10; clear liquids after 2 hrs.' },
      { scope: 'COL-02', proc: 'Colonoscopy', find: 'Good prep; single 6 mm sessile polyp in sigmoid colon removed via cold snare; cecum intubated.', drug: 'Propofol TCI', dose: '120 mg IV total', boston: 8, biopsy: true, histo: 'BENIGN', histoRes: 'Tubular adenoma, low-grade dysplasia, clear margins.', hldId: 'HLD-2026-102', hld: 'PASSED', rec: 'Minimal bloating; discharged stable with escort.' },
      { scope: 'EGD-03', proc: 'Upper GI Endoscopy', find: 'LA Grade A reflux esophagitis at GEJ; no varices or active ulceration.', drug: 'Topical Lidocaine + Midazolam', dose: '2 mg IV', boston: null, biopsy: false, histo: 'NOT_TAKEN', histoRes: '', hldId: 'HLD-2026-103', hld: 'IN_REPROCESSING', rec: 'Post-sedation monitoring complete; PPI counseling given.' },
      { scope: 'COL-04', proc: 'Colonoscopy', find: 'Mild sigmoid diverticulosis without active bleeding; normal terminal ileum and rectum.', drug: 'Midazolam + Fentanyl', dose: '2.5 mg + 50 mcg IV', boston: 7, biopsy: false, histo: 'NOT_TAKEN', histoRes: '', hldId: 'HLD-2026-104', hld: 'STERILE_READY', rec: 'No complications; resume regular high-fiber diet.' },
    ];
    for (let i = 0; i < endos.length; i++) {
      const e = endos[i];
      const staff = emp(i + 1);
      const rec = await prisma.endoscopyProcedure.create({
        data: {
          patientId: pid(i),
          scopeCode: e.scope,
          procedure: e.proc,
          findings: e.find,
          performedAt: new Date(Date.now() - i * 86400000 * 2),
        },
      });
      await setMeta('endo_meta', rec.id, {
        endoscopistId: staff?.id,
        endoscopistName: empName(i + 1, 'Dr. '),
        sedationDrug: e.drug,
        sedationDose: e.dose,
        bostonPrepScore: e.boston,
        biopsyTaken: e.biopsy,
        histopathologyStatus: e.histo,
        histopathologyResult: e.histoRes || undefined,
        hldCycleId: e.hldId,
        hldStatus: e.hld,
        ...(e.hld !== 'IN_REPROCESSING' ? { hldVerifiedBy: 'cssd@hospital.com', hldVerifiedAt: new Date(Date.now() - i * 3600000 * 6).toISOString() } : {}),
        recoveryNotes: e.rec,
      });
    }
  }

  if ((await prisma.cardiologyStudy.count()) === 0) {
    const studies = [
      {
        type: 'ECG',
        findings: 'Normal sinus rhythm at 74 bpm; normal PR/QRS/QTc intervals; no acute ischemic ST-T wave changes.',
        crit: false, critReason: '', report: 'ecg-001-report.pdf', wave: 'ecg-001-12lead.xml',
        structured: { hrBpm: 74, prMs: 158, qrsMs: 88, qtcMs: 412, rhythm: 'Normal Sinus Rhythm', stChanges: 'None' },
      },
      {
        type: 'ECHO',
        findings: 'Severely reduced left ventricular systolic function (LVEF 28%) with diffuse hypokinesis and moderate functional MR.',
        crit: true, critReason: 'Critical low LVEF 28% — notify attending cardiologist immediately', report: 'echo-002-report.pdf', wave: '',
        structured: { lvefPct: 28, rvFunction: 'Mildly reduced', valveFindings: 'Moderate functional MR, trace TR', wallMotion: 'Diffuse global hypokinesis' },
      },
      {
        type: 'STRESS',
        findings: 'Exercised 9.5 min on Bruce protocol reaching 10.4 METs and 93% age-predicted max HR; no angina or diagnostic ST depression.',
        crit: false, critReason: '', report: 'tmt-003-summary.pdf', wave: '',
        structured: { protocol: 'Bruce', mets: 10.4, peakHrBpm: 164, targetHrPct: 93, durationMin: 9.5, ischemiaNotes: 'Negative for inducible ischemia' },
      },
      {
        type: 'HOLTER',
        findings: '24-hour ambulatory monitoring shows predominantly sinus rhythm with occasional isolated PVCs (0.6%) and brief paroxysmal AF (2.1%).',
        crit: false, critReason: '', report: 'holter-004-24h.pdf', wave: 'holter-004-strip.csv',
        structured: { monitorHours: 24, afBurdenPct: 2.1, pvcBurdenPct: 0.6, minHr: 52, maxHr: 138, pauses: 'None > 2.0s' },
      },
      {
        type: 'CATH',
        findings: 'Diagnostic angiography demonstrated 85% proximal LAD stenosis; successful primary PCI with single DES placed, achieving TIMI-3 flow.',
        crit: false, critReason: '', report: 'cath-005-angiogram.pdf', wave: '',
        structured: { accessSite: 'Right Radial', stenosisSummary: '85% proximal LAD; non-obstructive LCx/RCA', pciPerformed: true, stentDetails: '3.0×22 mm DES to proximal LAD', timiFlow: '3' },
      },
    ];
    for (let i = 0; i < studies.length; i++) {
      const s = studies[i];
      const staff = emp(i + 2);
      const rec = await prisma.cardiologyStudy.create({
        data: {
          patientId: pid(i),
          studyType: s.type,
          findings: s.findings,
          performedAt: new Date(Date.now() - i * 86400000),
        },
      });
      await setMeta('cardio_meta', rec.id, {
        cardiologistId: staff?.id,
        cardiologistName: empName(i + 2, 'Dr. '),
        criticalResult: s.crit,
        criticalReason: s.critReason || undefined,
        reportFile: s.report || undefined,
        waveformFile: s.wave || undefined,
        structured: s.structured,
      });
    }
  }
  if ((await prisma.backupLog.count()) === 0) {
    await prisma.backupLog.create({ data: { fileName: 'hms-backup-initial.db', sizeBytes: 4194304, status: 'SUCCESS' } });
  }
  console.log('Phase 3 seed complete!');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
