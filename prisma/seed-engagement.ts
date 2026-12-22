import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function setSetting(key: string, value: unknown, group = 'ENGAGEMENT') {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group },
  });
}

async function main() {
  const patients = await prisma.patient.findMany({
    where: { deletedAt: null },
    take: 10,
    orderBy: { createdAt: 'asc' },
    select: { id: true, firstName: true, lastName: true, patientCode: true },
  });
  const patId = (i: number) => patients[i]?.id ?? null;

  // ── 1. Campaigns ──────────────────────────────────────────────────────────
  const campaignDefs = [
    {
      name: 'Winter Cardiac Screening Camp',
      channel: 'SMS / Email',
      status: 'ACTIVE',
      reach: 1450,
      meta: {
        campaignCode: 'CMP-1001',
        category: 'Annual Checkup Reminders',
        segmentName: 'Adults 40+ · High CV Risk',
        deliveryRate: 96.4,
        openRate: 51.2,
        conversionRate: 14.8,
        owner: 'Nadia Karim',
        scheduledDate: '2026-12-05',
        description: 'Multi-touch outreach encouraging lipid panel, ECG, and cardiologist consults.',
      },
    },
    {
      name: 'Seasonal Flu & Pneumococcal Vaccination Drive',
      channel: 'WhatsApp / SMS / Push',
      status: 'ACTIVE',
      reach: 3200,
      meta: {
        campaignCode: 'CMP-1002',
        category: 'Vaccination Drives',
        segmentName: 'Seniors 60+ & Pediatric Families',
        deliveryRate: 97.1,
        openRate: 63.5,
        conversionRate: 19.2,
        owner: 'Dr. Mahmudul Hasan',
        scheduledDate: '2026-12-01',
        description: 'Walk-in weekend immunization reminders with direct slot booking link.',
      },
    },
    {
      name: 'Diabetes HbA1c 90-Day Follow-Up',
      channel: 'WhatsApp / Email',
      status: 'ACTIVE',
      reach: 860,
      meta: {
        campaignCode: 'CMP-1003',
        category: 'Chronic Care Follow-ups',
        segmentName: 'Endocrinology Cohort · Overdue Lab',
        deliveryRate: 95.0,
        openRate: 58.4,
        conversionRate: 22.6,
        owner: 'Farida Begum, RN',
        scheduledDate: '2026-12-10',
        description: 'Automated quarterly HbA1c lab reminder paired with nutritionist telehealth option.',
      },
    },
    {
      name: 'Annual Executive Wellness Renewal',
      channel: 'Email / Push',
      status: 'SCHEDULED',
      reach: 2100,
      meta: {
        campaignCode: 'CMP-1004',
        category: 'Annual Checkup Reminders',
        segmentName: 'Corporate Partner Members',
        deliveryRate: 0,
        openRate: 0,
        conversionRate: 0,
        owner: 'Sadia Afrin',
        scheduledDate: '2027-01-03',
        description: 'New-year preventive screening bundle reminder with 20% early-booking discount.',
      },
    },
    {
      name: 'Hypertension Medication Refill Nudge',
      channel: 'SMS / Push',
      status: 'COMPLETED',
      reach: 1120,
      meta: {
        campaignCode: 'CMP-1005',
        category: 'Chronic Care Follow-ups',
        segmentName: 'Cardiology Chronic Rx Patients',
        deliveryRate: 94.8,
        openRate: 49.7,
        conversionRate: 17.5,
        owner: 'Nadia Karim',
        scheduledDate: '2026-11-12',
        description: 'Adherence reminder targeting patients within 7 days of antihypertensive refill.',
      },
    },
    {
      name: 'Maternity Prenatal Workshop Series',
      channel: 'WhatsApp / Email',
      status: 'PAUSED',
      reach: 480,
      meta: {
        campaignCode: 'CMP-1006',
        category: 'Vaccination Drives',
        segmentName: '2nd & 3rd Trimester OB Patients',
        deliveryRate: 92.3,
        openRate: 54.0,
        conversionRate: 11.9,
        owner: 'Dr. Tasnim Rahman',
        scheduledDate: '2026-11-28',
        description: 'Hospital tour, breastfeeding readiness, and Tdap vaccine scheduling.',
      },
    },
  ];

  for (const cd of campaignDefs) {
    const existing = await prisma.campaign.findFirst({ where: { name: cd.name } });
    const row = existing
      ? await prisma.campaign.update({ where: { id: existing.id }, data: { channel: cd.channel, status: cd.status, reach: cd.reach } })
      : await prisma.campaign.create({ data: { name: cd.name, channel: cd.channel, status: cd.status, reach: cd.reach } });
    await setSetting(`camp_meta:${row.id}`, cd.meta);
  }

  // ── 2. Leads ──────────────────────────────────────────────────────────────
  const leadDefs = [
    {
      name: 'Corporate Wellness Inquiry',
      phone: '+8801711009988',
      source: 'Website',
      status: 'QUALIFIED',
      meta: { leadCode: 'LD-501', interest: 'Annual Executive Wellness', campaignName: 'Annual Executive Wellness Renewal', assignedTo: 'Sadia Afrin', notes: 'HR team evaluating 150 employee health packages.' },
    },
    {
      name: 'Sharmin Akter',
      phone: '+8801712340912',
      source: 'WhatsApp',
      status: 'ENROLLED',
      meta: { leadCode: 'LD-502', interest: "Women's Wellness Panel", campaignName: 'Seasonal Flu & Pneumococcal Vaccination Drive', assignedTo: 'Nadia Karim', notes: 'Booked morning slot for Dec 24.' },
    },
    {
      name: 'Tanvir Hossain',
      phone: '+8801819223344',
      source: 'Website',
      status: 'CONTACTED',
      meta: { leadCode: 'LD-503', interest: 'Comprehensive Cardiac Panel', campaignName: 'Winter Cardiac Screening Camp', assignedTo: 'Nadia Karim', notes: 'Asked about fasting instructions and TMT availability.' },
    },
    {
      name: 'Maliha Chowdhury',
      phone: '+8801911776655',
      source: 'Walk-in Desk',
      status: 'NEW',
      meta: { leadCode: 'LD-504', interest: 'Diabetes Care Check', campaignName: 'Diabetes HbA1c 90-Day Follow-Up', assignedTo: 'Farida Begum, RN', notes: 'Interested in endocrinology follow-up bundle.' },
    },
    {
      name: 'Rafiqul Islam',
      phone: '+8801755889900',
      source: 'Referral',
      status: 'QUALIFIED',
      meta: { leadCode: 'LD-505', interest: 'Senior Care Screening', campaignName: 'Direct Physician Referral', assignedTo: 'Sadia Afrin', notes: 'Requires wheelchair-assisted radiology route.' },
    },
  ];

  for (const ld of leadDefs) {
    const existing = await prisma.lead.findFirst({ where: { name: ld.name, phone: ld.phone } });
    const row = existing
      ? await prisma.lead.update({ where: { id: existing.id }, data: { status: ld.status, source: ld.source } })
      : await prisma.lead.create({ data: { name: ld.name, phone: ld.phone, source: ld.source, status: ld.status } });
    await setSetting(`lead_meta:${row.id}`, ld.meta);
  }

  // ── 3. Referrals ──────────────────────────────────────────────────────────
  const refDefs = [
    {
      provider: 'City Care Clinic',
      direction: 'INBOUND',
      status: 'PENDING',
      patientId: patId(0),
      meta: { refCode: 'REF-2001', referringPhysician: 'Dr. Ashraful Alam', specialty: 'Cardiology', urgency: 'Urgent', turnaroundHours: 4, reason: 'Abnormal resting ECG with exertional chest tightness.', targetDepartment: 'Cardiology OPD', scheduledDate: null, notes: 'Awaiting echo slot confirmation.' },
    },
    {
      provider: 'Metro Heart Institute',
      direction: 'OUTBOUND',
      status: 'ACCEPTED',
      patientId: patId(1),
      meta: { refCode: 'REF-2002', referringPhysician: 'Dr. Tanvir Siddique', specialty: 'Interventional Cardiology', urgency: 'Stat', turnaroundHours: 2, reason: 'Transfer evaluation for urgent coronary angiography.', targetDepartment: 'Cath Lab Referral Desk', scheduledDate: '2026-12-22', notes: 'Bed and receiving cardiologist confirmed.' },
    },
    {
      provider: 'Greenlife Diagnostic Center',
      direction: 'INBOUND',
      status: 'SCHEDULED',
      patientId: patId(2),
      meta: { refCode: 'REF-2003', referringPhysician: 'Dr. Nasima Khatun', specialty: 'Obstetrics & Gynecology', urgency: 'Routine', turnaroundHours: 18, reason: 'High-risk prenatal anatomy scan and OB review.', targetDepartment: 'Maternity Clinic', scheduledDate: '2026-12-24', notes: 'Previous ultrasound PDF attached.' },
    },
    {
      provider: 'National Ortho & Trauma Hospital',
      direction: 'OUTBOUND',
      status: 'COMPLETED',
      patientId: patId(3),
      meta: { refCode: 'REF-2004', referringPhysician: 'Dr. Rakibul Karim', specialty: 'Orthopedics', urgency: 'Urgent', turnaroundHours: 11, reason: 'Post-reduction complex pelvic fracture opinion.', targetDepartment: 'Spine & Trauma Unit', scheduledDate: '2026-12-16', notes: 'Consultation summary received and filed.' },
    },
    {
      provider: 'Crescent General Clinic',
      direction: 'INBOUND',
      status: 'COMPLETED',
      patientId: patId(4),
      meta: { refCode: 'REF-2005', referringPhysician: 'Dr. Salma Begum', specialty: 'Endocrinology', urgency: 'Routine', turnaroundHours: 22, reason: 'Uncontrolled HbA1c (9.8%) needing insulin titration.', targetDepartment: 'Diabetes Clinic', scheduledDate: '2026-12-14', notes: 'Follow-up education assigned.' },
    },
    {
      provider: 'Northside Eye Institute',
      direction: 'OUTBOUND',
      status: 'DECLINED',
      patientId: patId(5),
      meta: { refCode: 'REF-2006', referringPhysician: 'Dr. Imran Kabir', specialty: 'Ophthalmology', urgency: 'Routine', turnaroundHours: 28, reason: 'Retinal screening consultation.', targetDepartment: 'Retina Clinic', scheduledDate: null, notes: 'Declined due to temporary laser suite maintenance; redirected.' },
    },
    {
      provider: 'Sunrise Family Medical',
      direction: 'INBOUND',
      status: 'ACCEPTED',
      patientId: patId(6),
      meta: { refCode: 'REF-2007', referringPhysician: 'Dr. Mizanur Rahman', specialty: 'Neurology', urgency: 'Urgent', turnaroundHours: 6, reason: 'Recurrent migraine with visual aura and MRI review.', targetDepartment: 'Neurology OPD', scheduledDate: '2026-12-23', notes: 'Insurance pre-auth verified.' },
    },
  ];

  for (const rd of refDefs) {
    const existing = await prisma.referral.findFirst({ where: { provider: rd.provider, direction: rd.direction } });
    const row = existing
      ? await prisma.referral.update({ where: { id: existing.id }, data: { status: rd.status, patientId: rd.patientId } })
      : await prisma.referral.create({ data: { provider: rd.provider, direction: rd.direction, status: rd.status, patientId: rd.patientId } });
    await setSetting(`ref_meta:${row.id}`, rd.meta);
  }

  // ── 4. Health Packages ────────────────────────────────────────────────────
  const pkgDefs = [
    {
      name: 'Executive Health Check',
      description: 'CBC, LFT, Lipid, ECG, Chest X-Ray',
      price: 149,
      isActive: true,
      meta: {
        pkgCode: 'PKG-301',
        category: 'Executive Health',
        originalPrice: 195,
        validityLabel: 'Valid 90 days',
        validUntil: '2027-06-30',
        activeEnrollments: 38,
        completedCount: 164,
        bookingStatus: 'Open',
        prepNote: '10–12 hrs overnight fasting required; morning slots 7:30–10:30 AM.',
        includedTests: [
          { name: 'Complete Blood Count (CBC)', dept: 'Lab' },
          { name: 'Liver Function Panel (LFT)', dept: 'Lab' },
          { name: 'Lipid Profile', dept: 'Lab' },
          { name: '12-Lead ECG', dept: 'Cardiology' },
          { name: 'Chest X-Ray (PA View)', dept: 'Radiology' },
          { name: 'Internal Medicine Consult', dept: 'Consult' },
        ],
      },
    },
    {
      name: 'Comprehensive Cardiac Panel',
      description: 'Echo, TMT, Lipid Profile, Consult',
      price: 229,
      isActive: true,
      meta: {
        pkgCode: 'PKG-302',
        category: 'Cardiac Check',
        originalPrice: 295,
        validityLabel: 'Valid 60 days',
        validUntil: '2027-05-31',
        activeEnrollments: 24,
        completedCount: 92,
        bookingStatus: 'Limited Slots',
        prepNote: 'Wear walking shoes for treadmill test; avoid caffeine 6 hrs prior.',
        includedTests: [
          { name: '2D Echocardiogram', dept: 'Cardiology' },
          { name: 'Treadmill Stress Test (TMT)', dept: 'Cardiology' },
          { name: 'Lipid Profile & hs-CRP', dept: 'Lab' },
          { name: 'HbA1c & Fasting Glucose', dept: 'Lab' },
          { name: 'Cardiologist Consult', dept: 'Consult' },
        ],
      },
    },
    {
      name: "Women's Wellness Essential",
      description: 'CBC, Thyroid, Vitamin D, Mammogram, OB/GYN Consult',
      price: 185,
      isActive: true,
      meta: {
        pkgCode: 'PKG-303',
        category: "Women's Wellness",
        originalPrice: 240,
        validityLabel: 'Valid 120 days',
        validUntil: '2027-08-31',
        activeEnrollments: 31,
        completedCount: 118,
        bookingStatus: 'Open',
        prepNote: 'Avoid lotions or deodorants on the day of mammography.',
        includedTests: [
          { name: 'CBC & Iron Studies', dept: 'Lab' },
          { name: 'Thyroid Profile (TSH, FT4)', dept: 'Lab' },
          { name: 'Vitamin D & Calcium', dept: 'Lab' },
          { name: 'Digital Mammogram', dept: 'Radiology' },
          { name: 'Pelvic Ultrasound', dept: 'Radiology' },
          { name: 'OB/GYN Consult', dept: 'Consult' },
        ],
      },
    },
    {
      name: 'Senior Care Comprehensive (60+)',
      description: 'CBC, Renal, HbA1c, DEXA Scan, ECG, Geriatric Review',
      price: 265,
      isActive: true,
      meta: {
        pkgCode: 'PKG-304',
        category: 'Senior Care',
        originalPrice: 340,
        validityLabel: 'Valid 90 days',
        validUntil: '2027-07-31',
        activeEnrollments: 19,
        completedCount: 74,
        bookingStatus: 'Open',
        prepNote: 'Bring current medication list; wheelchair escort included on request.',
        includedTests: [
          { name: 'Renal Function & Electrolytes', dept: 'Lab' },
          { name: 'HbA1c & Lipid Profile', dept: 'Lab' },
          { name: 'DEXA Bone Density Scan', dept: 'Radiology' },
          { name: 'Chest X-Ray', dept: 'Radiology' },
          { name: '12-Lead ECG', dept: 'Cardiology' },
          { name: 'Geriatric Physician Review', dept: 'Consult' },
        ],
      },
    },
    {
      name: 'Diabetes & Metabolic Care Bundle',
      description: 'HbA1c, Fasting Glucose, Microalbumin, Eye & Diet Consult',
      price: 119,
      isActive: true,
      meta: {
        pkgCode: 'PKG-305',
        category: 'Diabetes Screening',
        originalPrice: 155,
        validityLabel: 'Valid 90 days',
        validUntil: '2027-09-30',
        activeEnrollments: 42,
        completedCount: 205,
        bookingStatus: 'Open',
        prepNote: 'Fasting sample drawn first; breakfast voucher provided before consult.',
        includedTests: [
          { name: 'HbA1c & Fasting Glucose', dept: 'Lab' },
          { name: 'Urine Microalbumin', dept: 'Lab' },
          { name: 'Lipid Profile', dept: 'Lab' },
          { name: 'Nutritionist Diet Review', dept: 'Consult' },
        ],
      },
    },
    {
      name: 'Pre-Employment Corporate Basic',
      description: 'CBC, Urinalysis, Chest X-Ray, Fitness Consult',
      price: 79,
      isActive: false,
      meta: {
        pkgCode: 'PKG-306',
        category: 'Executive Health',
        originalPrice: 99,
        validityLabel: 'Seasonal Pause',
        validUntil: '2027-03-31',
        activeEnrollments: 0,
        completedCount: 310,
        bookingStatus: 'Paused',
        prepNote: 'Temporarily paused pending corporate contract renewal.',
        includedTests: [
          { name: 'CBC & Blood Group', dept: 'Lab' },
          { name: 'Routine Urinalysis', dept: 'Lab' },
          { name: 'Chest X-Ray', dept: 'Radiology' },
          { name: 'Occupational Health Consult', dept: 'Consult' },
        ],
      },
    },
  ];

  for (const pd of pkgDefs) {
    const row = await prisma.healthPackage.upsert({
      where: { name: pd.name },
      update: { description: pd.description, price: pd.price, isActive: pd.isActive },
      create: { name: pd.name, description: pd.description, price: pd.price, isActive: pd.isActive },
    });
    await setSetting(`pkg_meta:${row.id}`, pd.meta);
  }

  console.log('Engagement & CRM seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
