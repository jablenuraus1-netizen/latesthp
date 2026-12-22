import { PrismaClient } from '../server/node_modules/@prisma/client';

const prisma = new PrismaClient();

function dayOffset(days: number): Date {
  return new Date(Date.now() + days * 86400000);
}

function dayIso(days: number): string {
  return dayOffset(days).toISOString().slice(0, 10);
}

async function upsertMeta(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'COMPLIANCE' },
  });
}

async function main() {
  const seedAudits = [
    {
      title: 'Sepsis 1-Hour Bundle Compliance Audit',
      department: 'Emergency',
      sampleSize: 48,
      compliance: 77.1,
      auditedAt: dayOffset(-4),
      meta: {
        auditCode: 'AUD-005',
        topic: 'Sepsis Bundle Compliance',
        targetPct: 90,
        leadAuditor: 'Dr. Mehjabin Sultana',
        findingSeverity: 'CRITICAL',
        findingsSummary: 'Lactate draw & broad-spectrum antibiotic delivery exceeded 60 minutes in 11 of 48 cases during night surge.',
        status: 'ACTION_REQUIRED',
        reviewDate: dayIso(12),
        period: 'Dec 2026',
      },
    },
    {
      title: 'WHO 5-Moments Hand Hygiene Observation',
      department: 'Internal Medicine',
      sampleSize: 120,
      compliance: 84.2,
      auditedAt: dayOffset(-7),
      meta: {
        auditCode: 'AUD-004',
        topic: 'Hand Hygiene',
        targetPct: 90,
        leadAuditor: 'Infection Control Officer',
        findingSeverity: 'MAJOR',
        findingsSummary: 'Day shift reached 91.5%; evening shift dropped to 76.8% before bedside patient contact.',
        status: 'ACTION_REQUIRED',
        reviewDate: dayIso(15),
        period: 'Dec 2026',
      },
    },
    {
      title: 'WHO Surgical Safety Checklist Timeout & Sign-Out',
      department: 'Surgery',
      sampleSize: 60,
      compliance: 95.0,
      auditedAt: dayOffset(-10),
      meta: {
        auditCode: 'AUD-003',
        topic: 'Surgical Safety Checklist',
        targetPct: 98,
        leadAuditor: 'Dr. Arifur Rahman',
        findingSeverity: 'MINOR',
        findingsSummary: 'Sign-in & timeout 100% documented; 3 cases lacked completed post-op sponge count sign-out.',
        status: 'UNDER_REVIEW',
        reviewDate: dayIso(20),
        period: 'Dec 2026',
      },
    },
    {
      title: 'High-Alert Medication Reconciliation Audit',
      department: 'Cardiology',
      sampleSize: 35,
      compliance: 94.3,
      auditedAt: dayOffset(-14),
      meta: {
        auditCode: 'AUD-002',
        topic: 'Medication Reconciliation',
        targetPct: 90,
        leadAuditor: 'Sadia Afrin, PharmD',
        findingSeverity: 'OBSERVATION',
        findingsSummary: '33 of 35 discharge prescriptions reconciled within 24 hours; anticoagulant counseling verified.',
        status: 'COMPLIANT',
        reviewDate: dayIso(28),
        period: 'Nov 2026',
      },
    },
    {
      title: 'Morse Fall Risk Reassessment Cycle',
      department: 'ICU',
      sampleSize: 44,
      compliance: 90.9,
      auditedAt: dayOffset(-18),
      meta: {
        auditCode: 'AUD-006',
        topic: 'Fall Risk Assessment',
        targetPct: 90,
        leadAuditor: 'Senior Nurse Lead',
        findingSeverity: 'OBSERVATION',
        findingsSummary: 'Post-sedation reassessment documented in 40 of 44 ICU transfer charts.',
        status: 'COMPLIANT',
        reviewDate: dayIso(30),
        period: 'Nov 2026',
      },
    },
  ];

  const existing = await prisma.clinicalAudit.findMany();
  const byTitle = new Map(existing.map((e) => [e.title, e]));

  for (const row of seedAudits) {
    let record = byTitle.get(row.title);
    if (!record) {
      record = await prisma.clinicalAudit.create({
        data: {
          title: row.title,
          department: row.department,
          sampleSize: row.sampleSize,
          compliance: row.compliance,
          auditedAt: row.auditedAt,
        },
      });
    }
    await upsertMeta(`ca_meta:${record.id}`, row.meta);
  }

  // Enrich the original seeded Antibiotic Stewardship Review if present
  const abx = existing.find((e) => e.title.toLowerCase().includes('antibiotic'));
  if (abx) {
    await upsertMeta(`ca_meta:${abx.id}`, {
      auditCode: 'AUD-001',
      topic: 'Antibiotic Stewardship',
      targetPct: 92,
      leadAuditor: 'Sadia Afrin, PharmD',
      findingSeverity: 'MINOR',
      findingsSummary: 'Culture-guided de-escalation documented in 35 of 40 ICU cases; 5 carbapenem continuations needed ID review.',
      status: 'UNDER_REVIEW',
      reviewDate: dayIso(10),
      period: 'Dec 2026',
    });
  }

  console.log('Compliance seed complete (Clinical Audit metadata & records).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
