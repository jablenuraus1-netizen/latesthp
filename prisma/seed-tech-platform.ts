import { PrismaClient } from '../server/node_modules/@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const patients = await prisma.patient.findMany({ where: { deletedAt: null }, take: 6, orderBy: { createdAt: 'asc' } });

  // ── 1. Seed realistic IoT DeviceFeed telemetry streams ─────────────────────
  const existingFeeds = await prisma.deviceFeed.findMany();
  const feedSeeds = [
    { deviceCode: 'MON-ICU-02', patientId: patients[1]?.id ?? null, metric: 'SpO2', value: '91%', minutesAgo: 3 },
    { deviceCode: 'MON-ICU-02', patientId: patients[1]?.id ?? null, metric: 'HR', value: '118 bpm', minutesAgo: 3 },
    { deviceCode: 'PUMP-INF-01', patientId: patients[2]?.id ?? null, metric: 'Flow Rate', value: '45 mL/hr', minutesAgo: 5 },
    { deviceCode: 'PUMP-INF-02', patientId: patients[3]?.id ?? null, metric: 'Line Pressure', value: '19.4 psi (Occl)', minutesAgo: 8 },
    { deviceCode: 'COLD-TMP-01', patientId: null, metric: 'Temperature', value: '4.2°C', minutesAgo: 6 },
    { deviceCode: 'COLD-TMP-02', patientId: null, metric: 'Temperature', value: '9.1°C', minutesAgo: 4 },
    { deviceCode: 'OXY-LOX-01', patientId: null, metric: 'Tank Pressure', value: '52.4 bar', minutesAgo: 7 },
    { deviceCode: 'OXY-LOX-02', patientId: null, metric: 'Tank Pressure', value: 'No Signal', minutesAgo: 95 },
  ];

  for (const s of feedSeeds) {
    const exists = existingFeeds.find((f) => f.deviceCode === s.deviceCode && f.metric === s.metric);
    if (!exists) {
      await prisma.deviceFeed.create({
        data: {
          deviceCode: s.deviceCode,
          patientId: s.patientId,
          metric: s.metric,
          value: s.value,
          recordedAt: new Date(Date.now() - s.minutesAgo * 60000),
        },
      });
    }
  }

  // ── 2. Update Physiotherapy therapist credentials to realistic PT roles ────
  const physioRows = await prisma.physioSession.findMany({ orderBy: { sessionAt: 'desc' } });
  const ptProfiles = [
    { therapistName: 'Dr. Tahmina Akter, DPT', therapistDesignation: 'Neuro-Physiotherapist', therapistCode: 'PT-01' },
    { therapistName: 'Rakibul Hasan, MPT', therapistDesignation: 'Orthopedic Physiotherapist', therapistCode: 'PT-02' },
    { therapistName: 'Mehedi Chowdhury, DPT', therapistDesignation: 'Musculoskeletal Physiotherapist', therapistCode: 'PT-03' },
    { therapistName: 'Nusrat Jahan, BPT', therapistDesignation: 'Neuro-Rehab Physiotherapist', therapistCode: 'PT-04' },
  ];

  for (let i = 0; i < physioRows.length; i++) {
    const row = physioRows[i];
    const profile = ptProfiles[i % ptProfiles.length];
    const metaKey = `physio_meta:${row.id}`;
    const existingMetaRow = await prisma.setting.findUnique({ where: { key: metaKey } });
    let prev: Record<string, unknown> = {};
    if (existingMetaRow) {
      try { prev = JSON.parse(existingMetaRow.value); } catch { prev = {}; }
    }
    const nextMeta = {
      ...prev,
      therapistName: profile.therapistName,
      therapistDesignation: profile.therapistDesignation,
      therapistCode: profile.therapistCode,
    };
    await prisma.physioSession.update({
      where: { id: row.id },
      data: { therapist: profile.therapistName },
    });
    await prisma.setting.upsert({
      where: { key: metaKey },
      update: { value: JSON.stringify(nextMeta) },
      create: { key: metaKey, value: JSON.stringify(nextMeta), group: 'META' },
    });
  }

  console.log('Tech platform IoT feeds & Physiotherapy therapist roles seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
