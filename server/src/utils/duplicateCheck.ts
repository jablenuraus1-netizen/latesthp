import { Response } from 'express';
import { prisma } from './prisma';

export interface DuplicateConflictPayload {
  entity: string;
  field?: string;
  matchReasons?: string[];
  existingId?: string;
  existingCode?: string;
  existingLabel?: string;
  matches?: Array<{
    id: string;
    code?: string;
    label: string;
    matchReasons: string[];
    meta?: Record<string, unknown>;
  }>;
}

export function sendDuplicate(res: Response, message: string, conflict?: DuplicateConflictPayload) {
  return res.status(409).json({
    success: false,
    data: null,
    error: message,
    code: 'DUPLICATE_RECORD',
    ...(conflict ? { conflict } : {}),
  });
}

export function normalizePhone(val: string | null | undefined): string {
  const digits = String(val ?? '').replace(/\D+/g, '');
  // Treat +8801XXXXXXXXX and 01XXXXXXXXX as equivalent
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2);
  return digits;
}

export function normalizeEmail(val: string | null | undefined): string {
  return String(val ?? '').trim().toLowerCase();
}

export function normalizeIdNumber(val: string | null | undefined): string {
  return String(val ?? '').trim().toUpperCase().replace(/[\s-]+/g, '');
}

export function normalizeText(val: string | null | undefined): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isPrismaUniqueError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { code?: string }).code === 'P2002';
}

export function prismaUniqueMessage(err: unknown, entityLabel = 'record'): string {
  const target = (err as { meta?: { target?: unknown } })?.meta?.target;
  const fields = Array.isArray(target)
    ? target.map((t) => String(t))
    : typeof target === 'string'
      ? [target]
      : [];
  if (fields.length > 0) {
    const pretty = fields
      .map((f) =>
        f
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .replace(/_/g, ' ')
          .replace(/^./, (c) => c.toUpperCase()),
      )
      .join(' + ');
    return `A ${entityLabel} with this ${pretty} already exists. Please use a unique value.`;
  }
  return `A duplicate ${entityLabel} already exists. Please check your entries and try again.`;
}

export function mapPrismaError(err: unknown, entityLabel = 'record'): { status: number; message: string; isDuplicate: boolean } | null {
  if (!err || typeof err !== 'object') return null;
  const code = (err as { code?: string }).code;
  if (code === 'P2002') {
    return { status: 409, message: prismaUniqueMessage(err, entityLabel), isDuplicate: true };
  }
  if (code === 'P2025') {
    return { status: 404, message: `The requested ${entityLabel} was not found.`, isDuplicate: false };
  }
  if (code === 'P2003') {
    return { status: 400, message: `Invalid or missing linked record for this ${entityLabel}.`, isDuplicate: false };
  }
  return null;
}

export interface PatientDuplicateCandidate {
  id: string;
  patientCode: string;
  name: string;
  phone: string;
  email: string | null;
  nationalId: string | null;
  dateOfBirth: string;
  matchReasons: string[];
  isArchived: boolean;
}

export async function findPatientDuplicates(
  input: {
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    email?: string | null;
    nationalId?: string | null;
    dateOfBirth?: string | Date | null;
  },
  excludeId?: string,
): Promise<PatientDuplicateCandidate[]> {
  const normPhone = normalizePhone(input.phone);
  const normEmail = normalizeEmail(input.email);
  const normNid = normalizeIdNumber(input.nationalId);
  const fullName = normalizeText(`${input.firstName ?? ''} ${input.lastName ?? ''}`);
  let dobStr = '';
  if (input.dateOfBirth) {
    const d = input.dateOfBirth instanceof Date ? input.dateOfBirth : new Date(input.dateOfBirth);
    if (!Number.isNaN(d.getTime())) dobStr = d.toISOString().slice(0, 10);
  }

  if (!normPhone && !normEmail && !normNid && !(fullName && dobStr)) {
    return [];
  }

  const orFilters: Record<string, unknown>[] = [];
  if (normPhone.length >= 6) {
    orFilters.push({ phone: { contains: normPhone.slice(-8) } });
  }
  if (normEmail) {
    orFilters.push({ email: { contains: normEmail } });
  }
  if (normNid.length >= 5) {
    orFilters.push({ nationalId: { contains: normNid.slice(-6) } });
  }
  if (input.firstName && input.lastName && dobStr) {
    const dayStart = new Date(`${dobStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dobStr}T23:59:59.999Z`);
    if (!Number.isNaN(dayStart.getTime())) {
      orFilters.push({ dateOfBirth: { gte: dayStart, lte: dayEnd } });
    }
  }

  if (orFilters.length === 0) return [];

  const candidates = await prisma.patient.findMany({
    where: {
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: orFilters,
    },
    select: {
      id: true,
      patientCode: true,
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
      nationalId: true,
      dateOfBirth: true,
      deletedAt: true,
    },
    take: 50,
  });

  const results: PatientDuplicateCandidate[] = [];
  for (const p of candidates) {
    const reasons: string[] = [];
    if (normPhone.length >= 6 && normalizePhone(p.phone) === normPhone) {
      reasons.push('Phone');
    }
    if (normEmail && normalizeEmail(p.email) === normEmail) {
      reasons.push('Email');
    }
    if (normNid.length >= 5 && p.nationalId && normalizeIdNumber(p.nationalId) === normNid) {
      reasons.push('National ID');
    }
    const pName = normalizeText(`${p.firstName} ${p.lastName}`);
    const pDob = p.dateOfBirth.toISOString().slice(0, 10);
    if (fullName && dobStr && pName === fullName && pDob === dobStr) {
      reasons.push('Full Name & DOB');
    }
    if (reasons.length > 0) {
      results.push({
        id: p.id,
        patientCode: p.patientCode,
        name: `${p.firstName} ${p.lastName}`.trim(),
        phone: p.phone,
        email: p.email,
        nationalId: p.nationalId,
        dateOfBirth: pDob,
        matchReasons: reasons,
        isArchived: Boolean(p.deletedAt),
      });
    }
  }
  return results;
}

export interface AppointmentConflictResult {
  doctorOverlap: {
    id: string;
    patientId: string;
    patientName: string;
    patientCode: string;
    doctorName: string;
    scheduledAt: string;
    durationMin: number;
    status: string;
  } | null;
  samePatientSameDay: {
    id: string;
    patientName: string;
    patientCode: string;
    doctorName: string;
    scheduledAt: string;
    status: string;
  } | null;
}

export async function findAppointmentConflicts(
  input: {
    doctorId: string;
    patientId: string;
    scheduledAt: Date;
    durationMin?: number;
  },
  excludeId?: string,
): Promise<AppointmentConflictResult> {
  const durationMin = Math.max(10, Number(input.durationMin ?? 30));
  const startMs = input.scheduledAt.getTime();
  const endMs = startMs + durationMin * 60000;

  const dayStart = new Date(input.scheduledAt);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(input.scheduledAt);
  dayEnd.setHours(23, 59, 59, 999);

  // Also expand window by 24h on each side to catch any cross-timezone edge slots safely
  const searchStart = new Date(dayStart.getTime() - 4 * 3600000);
  const searchEnd = new Date(dayEnd.getTime() + 4 * 3600000);

  const active = await prisma.appointment.findMany({
    where: {
      doctorId: input.doctorId,
      deletedAt: null,
      status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      scheduledAt: { gte: searchStart, lte: searchEnd },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true } },
    },
  });

  let doctorOverlap: AppointmentConflictResult['doctorOverlap'] = null;
  let samePatientSameDay: AppointmentConflictResult['samePatientSameDay'] = null;

  for (const a of active) {
    const aStart = a.scheduledAt.getTime();
    const aDur = Math.max(10, Number(a.durationMin ?? 30));
    const aEnd = aStart + aDur * 60000;
    const doctorName = `Dr. ${a.doctor.firstName} ${a.doctor.lastName}`.trim();
    const patientName = `${a.patient.firstName} ${a.patient.lastName}`.trim();

    if (!doctorOverlap && startMs < aEnd && aStart < endMs) {
      doctorOverlap = {
        id: a.id,
        patientId: a.patientId,
        patientName,
        patientCode: a.patient.patientCode,
        doctorName,
        scheduledAt: a.scheduledAt.toISOString(),
        durationMin: aDur,
        status: a.status,
      };
    }

    const sameLocalDay = a.scheduledAt >= dayStart && a.scheduledAt <= dayEnd;
    if (!samePatientSameDay && a.patientId === input.patientId && sameLocalDay) {
      samePatientSameDay = {
        id: a.id,
        patientName,
        patientCode: a.patient.patientCode,
        doctorName,
        scheduledAt: a.scheduledAt.toISOString(),
        status: a.status,
      };
    }
  }

  return { doctorOverlap, samePatientSameDay };
}
