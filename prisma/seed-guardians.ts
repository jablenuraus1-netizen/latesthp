import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

const GUARDIAN_FIRST_NAMES = [
  'Rafiqul', 'Nasima', 'Kamrul', 'Salma', 'Mahbubur', 'Farida', 'Anwarul', 'Rehana',
  'Shafiqul', 'Taslima', 'Jahangir', 'Momena', 'Delwar', 'Hasina', 'Monirul', 'Rasheda',
];
const RELATIONS = ['Father', 'Mother', 'Spouse', 'Sibling', 'Son', 'Daughter', 'Legal Guardian'];

async function main() {
  const patients = await prisma.patient.findMany({
    where: { deletedAt: null },
    orderBy: { patientCode: 'asc' },
  });

  let updated = 0;
  for (let i = 0; i < patients.length; i++) {
    const p = patients[i];
    if (p.guardianName && p.guardianRelation && p.guardianPhone) continue;

    const first = GUARDIAN_FIRST_NAMES[i % GUARDIAN_FIRST_NAMES.length];
    const rel = RELATIONS[i % RELATIONS.length];
    const phoneSuffix = String(2100 + i).padStart(4, '0');
    const addr = p.address
      ? `${p.address}${p.city ? `, ${p.city}` : ''}`
      : `House ${12 + (i % 40)}, Road ${3 + (i % 15)}, ${p.city || 'Dhaka'}`;

    await prisma.patient.update({
      where: { id: p.id },
      data: {
        nationalId: p.nationalId || `19${58 + (i % 40)}${String(104567890 + i * 31).slice(-9)}`,
        guardianName: p.guardianName || `${first} ${p.lastName}`,
        guardianRelation: p.guardianRelation || rel,
        guardianPhone: p.guardianPhone || `+8801819${phoneSuffix}`,
        guardianNid: p.guardianNid || `19${62 + (i % 34)}${String(268000100 + i * 29).slice(-9)}`,
        guardianAddress: p.guardianAddress || addr,
      },
    });
    updated++;
  }

  // Link unlinked ER cases matching a patient name or sample patients so guardian info shows on ER board
  const erCases = await prisma.emergencyCase.findMany({ where: { patientId: null } });
  let linked = 0;
  for (let i = 0; i < erCases.length; i++) {
    const c = erCases[i];
    const match = patients.find((p) => `${p.firstName} ${p.lastName}`.toLowerCase() === c.patientName.trim().toLowerCase());
    if (match) {
      await prisma.emergencyCase.update({ where: { id: c.id }, data: { patientId: match.id } });
      linked++;
    } else if (i < 3 && patients[i]) {
      await prisma.emergencyCase.update({
        where: { id: c.id },
        data: { patientId: patients[i].id, patientName: `${patients[i].firstName} ${patients[i].lastName}` },
      });
      linked++;
    }
  }

  console.log(`Seeded guardian details on ${updated} patient(s), linked ${linked} ER case(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
