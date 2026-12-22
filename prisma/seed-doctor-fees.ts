import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

const DOCTOR_FEE_BY_CODE: Record<string, { consultationFee: number; followUpFee: number }> = {
  'EMP-0001': { consultationFee: 2000, followUpFee: 1000 }, // Senior Cardiologist
  'EMP-0002': { consultationFee: 1200, followUpFee: 600 },  // ER Attending Physician
  'EMP-0003': { consultationFee: 1500, followUpFee: 800 },  // Consultant Orthopedic Surgeon
  'EMP-0004': { consultationFee: 1200, followUpFee: 600 },  // Senior Pediatrician
  'EMP-0005': { consultationFee: 1800, followUpFee: 900 },  // Consultant Neurologist
  'EMP-0006': { consultationFee: 1000, followUpFee: 500 },  // Senior Internist
  'EMP-0007': { consultationFee: 1500, followUpFee: 750 },  // Consultant General Surgeon
  'EMP-0008': { consultationFee: 1400, followUpFee: 700 },  // Consultant OB/GYN
};

const DOCTOR_RE = /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro|internist|ob\/gyn/i;

function inferFee(designation: string, specialization: string): { consultationFee: number; followUpFee: number } {
  const txt = `${designation} ${specialization}`.toLowerCase();
  if (/cardio|neuro|oncol/.test(txt)) return { consultationFee: 1800, followUpFee: 900 };
  if (/surgeon|orthop|ob\/gyn|gyne/.test(txt)) return { consultationFee: 1500, followUpFee: 750 };
  if (/senior|consultant/.test(txt)) return { consultationFee: 1200, followUpFee: 600 };
  return { consultationFee: 800, followUpFee: 500 };
}

async function main() {
  const employees = await prisma.employee.findMany({ where: { deletedAt: null } });
  let updated = 0;

  for (const e of employees) {
    const isDoctor =
      Boolean(DOCTOR_FEE_BY_CODE[e.employeeCode]) ||
      (e.licenseNumber?.startsWith('BMDC') ?? false) ||
      DOCTOR_RE.test(e.designation) ||
      DOCTOR_RE.test(e.specialization ?? '');

    if (!isDoctor) continue;
    if (e.consultationFee > 0) continue;

    const fees =
      DOCTOR_FEE_BY_CODE[e.employeeCode] ?? inferFee(e.designation, e.specialization ?? '');

    await prisma.employee.update({
      where: { id: e.id },
      data: {
        consultationFee: fees.consultationFee,
        followUpFee: e.followUpFee > 0 ? e.followUpFee : fees.followUpFee,
      },
    });
    updated++;
  }

  console.log(`Updated BDT consultation & follow-up fees for ${updated} doctor(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
