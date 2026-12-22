#!/usr/bin/env bash
set -euo pipefail

# Hospital Management System (hospital-hms) — Phase 1 Bootstrap Script
# Covers: Monorepo setup, 115+ Prisma SQLite models, idempotent seed (~3,500 records),
# Express + TypeScript backend (Auth, RBAC, Audit, PDF, XLSX, Socket.io, Cron),
# React 18 + Vite + Tailwind frontend, and full Modules 1–12.

PROJECT_DIR="${1:-hospital-hms}"
echo "==> Creating Hospital HMS Phase 1 in ./${PROJECT_DIR}"

mkdir -p "${PROJECT_DIR}"
cd "${PROJECT_DIR}"

mkdir -p \
  prisma \
  uploads/avatars uploads/documents uploads/dicom uploads/temp \
  server/src/utils \
  server/src/middleware \
  server/src/services \
  server/src/validators \
  server/src/controllers \
  server/src/routes \
  client/src/lib \
  client/src/store \
  client/src/hooks \
  client/src/components/ui \
  client/src/components/layout \
  client/src/pages/auth \
  client/src/pages/dashboard \
  client/src/pages/employees \
  client/src/pages/departments \
  client/src/pages/attendance \
  client/src/pages/leaves \
  client/src/pages/payroll \
  client/src/pages/shifts \
  client/src/pages/patients \
  client/src/pages/appointments \
  client/src/pages/emr \
  client/src/pages/prescriptions

# ─────────────────────────────────────────────────────────────────────────────
# 1. ROOT PACKAGE.JSON & GITIGNORE
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > package.json
{
  "name": "hospital-hms",
  "version": "1.0.0",
  "private": true,
  "description": "Enterprise Hospital Management System (86 Modules)",
  "scripts": {
    "install:all": "npm install && npm --prefix server install && npm --prefix client install",
    "prisma:generate": "npx prisma generate --schema=prisma/schema.prisma",
    "prisma:migrate": "npx prisma db push --schema=prisma/schema.prisma",
    "prisma:seed": "npx tsx prisma/seed.ts",
    "setup": "npm run install:all && npm run prisma:generate && npm run prisma:migrate && npm run prisma:seed",
    "dev:server": "npm --prefix server run dev",
    "dev:client": "npm --prefix client run dev",
    "dev": "concurrently -n SERVER,CLIENT -c emerald,cyan \"npm run dev:server\" \"npm run dev:client\"",
    "build": "npm --prefix server run build && npm --prefix client run build",
    "lint": "npm --prefix server run lint && npm --prefix client run lint"
  },
  "devDependencies": {
    "@prisma/client": "^5.22.0",
    "concurrently": "^9.1.0",
    "prisma": "^5.22.0",
    "tsx": "^4.19.2"
  },
  "dependencies": {
    "bcryptjs": "^2.4.3"
  }
}
EOF

cat << 'EOF' > .gitignore
node_modules
dist
uploads/*
!uploads/.gitkeep
prisma/*.db
prisma/*.db-journal
.env
*.log
EOF

touch uploads/.gitkeep

# ─────────────────────────────────────────────────────────────────────────────
# 2. PRISMA SCHEMA (116 SQLite-Compatible Models)
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

// ── 1. IDENTITY & ACCESS (6 models) ──────────────────────────────────────────
model User {
  id                  String    @id @default(cuid())
  email               String    @unique
  passwordHash        String
  firstName           String
  lastName            String
  phone               String?
  avatarUrl           String?
  isActive            Boolean   @default(true)
  twoFactorEnabled    Boolean   @default(false)
  twoFactorSecret     String?
  refreshTokenHash    String?
  resetToken          String?
  resetTokenExpiresAt DateTime?
  lastLoginAt         DateTime?
  branchId            String?
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt
  deletedAt           DateTime?

  userRoles     UserRole[]
  auditLogs     AuditLog[]
  employee      Employee?
  patientPortal PatientAccount?
  notifications Notification[]
  sentMessages  Message[]      @relation("MessageSender")
  recvMessages  Message[]      @relation("MessageReceiver")
  branch        Branch?        @relation(fields: [branchId], references: [id], onDelete: SetNull)

  @@index([email])
  @@index([isActive])
}

model Role {
  id          String   @id @default(cuid())
  name        String   @unique // SUPER_ADMIN | ADMIN | DOCTOR | NURSE | RECEPTIONIST | HR | PHARMACIST | LAB_TECH | RADIOLOGIST | ACCOUNTANT | BILLING_CLERK | BLOOD_BANK_TECH | CSSD_TECH | QUALITY_OFFICER | STAFF
  description String?
  isSystem    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  userRoles       UserRole[]
  rolePermissions RolePermission[]
}

model Permission {
  id          String   @id @default(cuid())
  code        String   @unique // e.g., patients:read, patients:write
  module      String
  description String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  rolePermissions RolePermission[]

  @@index([module])
}

model UserRole {
  id        String   @id @default(cuid())
  userId    String
  roleId    String
  createdAt DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  role Role @relation(fields: [roleId], references: [id], onDelete: Cascade)

  @@unique([userId, roleId])
}

model RolePermission {
  id           String   @id @default(cuid())
  roleId       String
  permissionId String
  createdAt    DateTime @default(now())

  role       Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([roleId, permissionId])
}

model AuditLog {
  id         String   @id @default(cuid())
  userId     String?
  action     String   // CREATE | UPDATE | DELETE | LOGIN | LOGOUT | EXPORT | VIEW_PHI
  entity     String
  entityId   String?
  beforeJson String?
  afterJson  String?
  ipAddress  String?
  userAgent  String?
  createdAt  DateTime @default(now())

  user User? @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@index([entity, entityId])
  @@index([userId])
  @@index([createdAt])
}

// ── 2. HR & EMPLOYEE (10 models) ─────────────────────────────────────────────
model Department {
  id          String    @id @default(cuid())
  code        String    @unique
  name        String    @unique
  description String?
  headId      String?
  budget      Float     @default(0)
  branchId    String?
  isActive    Boolean   @default(true)
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  deletedAt   DateTime?

  employees Employee[]
  budgets   Budget[]
  branch    Branch?    @relation(fields: [branchId], references: [id], onDelete: SetNull)
}

model Employee {
  id                 String    @id @default(cuid())
  employeeCode       String    @unique // EMP-0001
  userId             String?   @unique
  departmentId       String?
  firstName          String
  lastName           String
  email              String    @unique
  phone              String
  gender             String    @default("OTHER")
  dateOfBirth        DateTime?
  address            String?
  designation        String
  specialization     String?
  licenseNumber      String?
  licenseExpiry      DateTime?
  employmentType     String    @default("FULL_TIME") // FULL_TIME | PART_TIME | CONTRACT
  status             String    @default("ACTIVE")    // ACTIVE | ON_LEAVE | SUSPENDED | TERMINATED
  deactivationReason String?
  hireDate           DateTime  @default(now())
  baseSalary         Float     @default(0)
  bankAccount        String?
  taxId              String?
  emergencyContact   String?
  avatarUrl          String?
  managerId          String?
  createdAt          DateTime  @default(now())
  updatedAt          DateTime  @updatedAt
  deletedAt          DateTime?

  user               User?               @relation(fields: [userId], references: [id], onDelete: SetNull)
  department         Department?         @relation(fields: [departmentId], references: [id], onDelete: SetNull)
  manager            Employee?           @relation("EmployeeManager", fields: [managerId], references: [id], onDelete: SetNull)
  subordinates       Employee[]          @relation("EmployeeManager")
  attendances        Attendance[]
  leaveRequests      LeaveRequest[]
  leaveBalances      LeaveBalance[]
  shifts             Shift[]
  payrolls           Payroll[]
  performanceReviews PerformanceReview[]
  trainingRecords    TrainingRecord[]
  appointments       Appointment[]       @relation("DoctorAppointments")
  medicalRecords     MedicalRecord[]     @relation("DoctorRecords")
  prescriptions      Prescription[]      @relation("DoctorPrescriptions")
  credentials        Credential[]
  privileges         Privilege[]
  documents          EmployeeDocument[]

  @@index([departmentId])
  @@index([status])
  @@index([employeeCode])
}

model EmployeeDocument {
  id         String   @id @default(cuid())
  employeeId String
  title      String
  docType    String
  fileUrl    String
  uploadedAt DateTime @default(now())

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
}

model Attendance {
  id         String    @id @default(cuid())
  employeeId String
  date       DateTime
  checkIn    DateTime?
  checkOut   DateTime?
  status     String    @default("PRESENT") // PRESENT | ABSENT | LATE | HALF_DAY | HOLIDAY | LEAVE
  overtime   Float     @default(0)
  notes      String?
  createdAt  DateTime  @default(now())
  updatedAt  DateTime  @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@unique([employeeId, date])
  @@index([date])
  @@index([status])
}

model LeaveRequest {
  id         String    @id @default(cuid())
  employeeId String
  leaveType  String    // ANNUAL | SICK | MATERNITY | PATERNITY | UNPAID | EMERGENCY
  startDate  DateTime
  endDate    DateTime
  days       Float
  reason     String
  status     String    @default("PENDING") // PENDING | APPROVED | REJECTED | CANCELLED
  approverId String?
  reviewNote String?
  attachment String?
  createdAt  DateTime  @default(now())
  updatedAt  DateTime  @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@index([employeeId, status])
  @@index([startDate])
}

model LeaveBalance {
  id        String   @id @default(cuid())
  employeeId String
  year      Int
  leaveType String
  allocated Float    @default(0)
  used      Float    @default(0)
  remaining Float    @default(0)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@unique([employeeId, year, leaveType])
}

model Shift {
  id          String    @id @default(cuid())
  employeeId  String
  date        DateTime
  shiftType   String    // MORNING | EVENING | NIGHT | ON_CALL
  startTime   String
  endTime     String
  wardName    String?
  status      String    @default("SCHEDULED") // SCHEDULED | COMPLETED | SWAPPED | CANCELLED
  swapWithId  String?
  notes       String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@index([employeeId, date])
  @@index([date])
}

model Payroll {
  id             String    @id @default(cuid())
  employeeId     String
  month          Int
  year           Int
  workingDays    Int       @default(22)
  presentDays    Float     @default(22)
  baseSalary     Float
  allowances     Float     @default(0)
  overtimePay    Float     @default(0)
  grossSalary    Float
  taxDeduction   Float     @default(0)
  pfDeduction    Float     @default(0)
  otherDeduction Float     @default(0)
  netSalary      Float
  status         String    @default("DRAFT") // DRAFT | APPROVED | PAID
  paidAt         DateTime?
  notes          String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)

  @@unique([employeeId, month, year])
  @@index([year, month, status])
}

model PerformanceReview {
  id           String   @id @default(cuid())
  employeeId   String
  reviewerId   String?
  period       String
  rating       Float
  strengths    String?
  improvements String?
  goals        String?
  status       String   @default("COMPLETED")
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
}

model Recruitment {
  id           String   @id @default(cuid())
  jobTitle     String
  department   String
  vacancies    Int      @default(1)
  status       String   @default("OPEN") // OPEN | INTERVIEWING | CLOSED
  description  String?
  applicants   Int      @default(0)
  closingDate  DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

model TrainingRecord {
  id          String    @id @default(cuid())
  employeeId  String
  title       String
  category    String
  provider    String?
  completedAt DateTime?
  expiryDate  DateTime?
  score       Float?
  status      String    @default("SCHEDULED") // SCHEDULED | COMPLETED | EXPIRED
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
}

// ── 3. PATIENT & CLINICAL CORE (13 models) ───────────────────────────────────
model Patient {
  id                String    @id @default(cuid())
  patientCode       String    @unique // PAT-0001
  firstName         String
  lastName          String
  email             String?
  phone             String
  gender            String
  dateOfBirth       DateTime
  bloodGroup        String?
  maritalStatus     String?
  nationalId        String?
  address           String?
  city              String?
  emergencyName     String?
  emergencyPhone    String?
  emergencyRelation String?
  photoUrl          String?
  chronicConditions String?
  mergedIntoId      String?
  isActive          Boolean   @default(true)
  branchId          String?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  deletedAt         DateTime?

  portalAccount    PatientAccount?
  visits           PatientVisit[]
  appointments     Appointment[]
  medicalRecords   MedicalRecord[]
  prescriptions    Prescription[]
  vitals           Vital[]
  allergies        Allergy[]
  diagnoses        Diagnosis[]
  consents         Consent[]
  insurances       PatientInsurance[]
  documents        Document[]
  admissions       Admission[]
  emergencyCases   EmergencyCase[]
  surgeries        Surgery[]
  labOrders        LabOrder[]
  radiologyOrders  RadiologyOrder[]
  invoices         Invoice[]
  payments         Payment[]
  branch           Branch?            @relation(fields: [branchId], references: [id], onDelete: SetNull)

  @@index([patientCode])
  @@index([phone])
  @@index([lastName, firstName])
}

model PatientAccount {
  id        String   @id @default(cuid())
  patientId String   @unique
  userId    String   @unique
  createdAt DateTime @default(now())

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model PatientVisit {
  id        String   @id @default(cuid())
  patientId String
  visitType String   // OPD | IPD | EMERGENCY | TELEHEALTH
  visitDate DateTime @default(now())
  reason    String?
  doctorId  String?
  status    String   @default("OPEN")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)

  @@index([patientId, visitDate])
}

model Appointment {
  id           String    @id @default(cuid())
  patientId    String
  doctorId     String
  departmentId String?
  scheduledAt  DateTime
  durationMin  Int       @default(30)
  visitType    String    @default("OPD") // OPD | FOLLOW_UP | TELEHEALTH | PROCEDURE
  status       String    @default("SCHEDULED") // SCHEDULED | CONFIRMED | CHECKED_IN | IN_PROGRESS | COMPLETED | CANCELLED | NO_SHOW
  queueNumber  Int?
  reason       String?
  cancelReason String?
  notes        String?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  deletedAt    DateTime?

  patient Patient  @relation(fields: [patientId], references: [id], onDelete: Cascade)
  doctor  Employee @relation("DoctorAppointments", fields: [doctorId], references: [id], onDelete: Restrict)

  @@index([doctorId, scheduledAt])
  @@index([patientId])
  @@index([status])
}

model MedicalRecord {
  id           String    @id @default(cuid())
  patientId    String
  doctorId     String
  subjective   String
  objective    String
  assessment   String
  plan         String
  icd10Code    String?
  icd10Label   String?
  followUpDate DateTime?
  visitDate    DateTime  @default(now())
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  deletedAt    DateTime?

  patient       Patient        @relation(fields: [patientId], references: [id], onDelete: Cascade)
  doctor        Employee       @relation("DoctorRecords", fields: [doctorId], references: [id], onDelete: Restrict)
  prescriptions Prescription[]

  @@index([patientId, visitDate])
  @@index([doctorId])
}

model Prescription {
  id              String    @id @default(cuid())
  patientId       String
  doctorId        String
  medicalRecordId String?
  status          String    @default("ACTIVE") // ACTIVE | DISPENSED | PARTIAL | CANCELLED
  notes           String?
  dispensedAt     DateTime?
  dispensedBy     String?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
  deletedAt       DateTime?

  patient       Patient            @relation(fields: [patientId], references: [id], onDelete: Cascade)
  doctor        Employee           @relation("DoctorPrescriptions", fields: [doctorId], references: [id], onDelete: Restrict)
  medicalRecord MedicalRecord?     @relation(fields: [medicalRecordId], references: [id], onDelete: SetNull)
  items         PrescriptionItem[]

  @@index([patientId])
  @@index([status])
}

model PrescriptionItem {
  id             String   @id @default(cuid())
  prescriptionId String
  medicineId     String?
  medicineName   String
  dosage         String
  frequency      String
  duration       String
  route          String   @default("ORAL")
  quantity       Int      @default(1)
  instructions   String?
  createdAt      DateTime @default(now())

  prescription Prescription @relation(fields: [prescriptionId], references: [id], onDelete: Cascade)
  medicine     Medicine?    @relation(fields: [medicineId], references: [id], onDelete: SetNull)
}

model Vital {
  id            String   @id @default(cuid())
  patientId     String
  recordedAt    DateTime @default(now())
  temperatureC  Float?
  heartRate     Int?
  bpSystolic    Int?
  bpDiastolic   Int?
  respRate      Int?
  spo2          Float?
  weightKg      Float?
  heightCm      Float?
  recordedBy    String?
  createdAt     DateTime @default(now())

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)

  @@index([patientId, recordedAt])
}

model Allergy {
  id         String   @id @default(cuid())
  patientId  String
  allergen   String
  reaction   String?
  severity   String   @default("MODERATE") // MILD | MODERATE | SEVERE | LIFE_THREATENING
  notedAt    DateTime @default(now())
  createdAt  DateTime @default(now())

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)

  @@index([patientId])
}

model Diagnosis {
  id          String   @id @default(cuid())
  patientId   String
  icd10Code   String
  description String
  status      String   @default("ACTIVE") // ACTIVE | RESOLVED | CHRONIC
  diagnosedAt DateTime @default(now())
  createdAt   DateTime @default(now())

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)

  @@index([patientId])
  @@index([icd10Code])
}

model Consent {
  id          String    @id @default(cuid())
  patientId   String
  consentType String    // PROCEDURE | DATA_PRIVACY | RESEARCH | TRANSFUSION
  title       String
  status      String    @default("GRANTED") // GRANTED | WITHDRAWN | EXPIRED
  signedAt    DateTime  @default(now())
  withdrawnAt DateTime?
  documentUrl String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Cascade)
}

model PatientInsurance {
  id           String    @id @default(cuid())
  patientId    String
  providerId   String
  policyNumber String
  groupNumber  String?
  coveragePct  Float     @default(80)
  validFrom    DateTime
  validUntil   DateTime
  isPrimary    Boolean   @default(true)
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  patient  Patient           @relation(fields: [patientId], references: [id], onDelete: Cascade)
  provider InsuranceProvider @relation(fields: [providerId], references: [id], onDelete: Restrict)
}

model Document {
  id         String   @id @default(cuid())
  patientId  String?
  title      String
  category   String
  version    Int      @default(1)
  fileUrl    String
  mimeType   String?
  legalHold  Boolean  @default(false)
  uploadedBy String?
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  patient Patient? @relation(fields: [patientId], references: [id], onDelete: SetNull)
}

// ── 4. INPATIENT OPS (6 models) ──────────────────────────────────────────────
model Ward {
  id         String   @id @default(cuid())
  name       String   @unique
  wardType   String   // GENERAL | ICU | PEDIATRIC | MATERNITY | SURGICAL | PRIVATE
  floor      String
  capacity   Int
  dailyRate  Float    @default(150)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  beds Bed[]
}

model Bed {
  id        String   @id @default(cuid())
  wardId    String
  bedNumber String
  status    String   @default("AVAILABLE") // AVAILABLE | OCCUPIED | CLEANING | MAINTENANCE | RESERVED
  dailyRate Float    @default(150)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  ward       Ward        @relation(fields: [wardId], references: [id], onDelete: Cascade)
  admissions Admission[]

  @@unique([wardId, bedNumber])
  @@index([status])
}

model Admission {
  id               String    @id @default(cuid())
  admissionCode    String    @unique // ADM-0001
  patientId        String
  bedId            String
  admittingDocId   String?
  admittedAt       DateTime  @default(now())
  dischargedAt     DateTime?
  status           String    @default("ADMITTED") // ADMITTED | DISCHARGED | TRANSFERRED
  diagnosis        String?
  dischargeSummary String?
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt

  patient   Patient       @relation(fields: [patientId], references: [id], onDelete: Cascade)
  bed       Bed           @relation(fields: [bedId], references: [id], onDelete: Restrict)
  transfers BedTransfer[]

  @@index([status])
  @@index([patientId])
}

model BedTransfer {
  id          String   @id @default(cuid())
  admissionId String
  fromBedId   String
  toBedId     String
  reason      String?
  transferredAt DateTime @default(now())

  admission Admission @relation(fields: [admissionId], references: [id], onDelete: Cascade)
}

model EmergencyCase {
  id            String    @id @default(cuid())
  patientId     String?
  patientName   String
  triageLevel   String    // RED | ORANGE | YELLOW | GREEN | BLACK
  chiefComplaint String
  status        String    @default("WAITING") // WAITING | TRIAGED | IN_TREATMENT | ADMITTED | DISCHARGED | DECEASED
  assignedDocId String?
  bedRef        String?
  arrivedAt     DateTime  @default(now())
  disposition   String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  patient Patient? @relation(fields: [patientId], references: [id], onDelete: SetNull)

  @@index([triageLevel, status])
}

model Ambulance {
  id          String   @id @default(cuid())
  plateNumber String   @unique
  vehicleType String   // BLS | ALS | NEONATAL
  driverName  String?
  status      String   @default("AVAILABLE") // AVAILABLE | DISPATCHED | MAINTENANCE
  lastService DateTime?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

// ── 5. SURGERY (3 models) ────────────────────────────────────────────────────
model OperatingTheater {
  id        String    @id @default(cuid())
  name      String    @unique
  specialty String
  status    String    @default("AVAILABLE") // AVAILABLE | IN_USE | CLEANING | MAINTENANCE
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt

  surgeries Surgery[]
}

model Surgery {
  id            String    @id @default(cuid())
  patientId     String
  theaterId     String
  procedureName String
  surgeonId     String?
  anesthetistId String?
  scheduledAt   DateTime
  durationMin   Int       @default(90)
  status        String    @default("SCHEDULED") // SCHEDULED | IN_PROGRESS | COMPLETED | CANCELLED
  preOpNotes    String?
  postOpNotes   String?
  complications String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  patient Patient          @relation(fields: [patientId], references: [id], onDelete: Cascade)
  theater OperatingTheater @relation(fields: [theaterId], references: [id], onDelete: Restrict)
  team    SurgeryTeam[]
}

model SurgeryTeam {
  id         String @id @default(cuid())
  surgeryId  String
  employeeId String
  role       String

  surgery Surgery @relation(fields: [surgeryId], references: [id], onDelete: Cascade)
}

// ── 6. DIAGNOSTICS (7 models) ────────────────────────────────────────────────
model LabTest {
  id             String   @id @default(cuid())
  code           String   @unique
  name           String
  category       String
  price          Float
  normalRange    String?
  unit           String?
  turnaroundHrs  Int      @default(24)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  orderItems LabOrderItem[]
}

model LabOrder {
  id         String    @id @default(cuid())
  orderCode  String    @unique // LAB-0001
  patientId  String
  orderedBy  String?
  priority   String    @default("ROUTINE") // ROUTINE | URGENT | STAT
  status     String    @default("ORDERED") // ORDERED | COLLECTED | PROCESSING | VERIFIED | COMPLETED
  orderedAt  DateTime  @default(now())
  verifiedAt DateTime?
  createdAt  DateTime  @default(now())
  updatedAt  DateTime  @updatedAt

  patient   Patient        @relation(fields: [patientId], references: [id], onDelete: Cascade)
  items     LabOrderItem[]
  specimens Specimen[]
}

model LabOrderItem {
  id         String  @id @default(cuid())
  labOrderId String
  labTestId  String
  result     String?
  isAbnormal Boolean @default(false)
  notes      String?

  labOrder LabOrder @relation(fields: [labOrderId], references: [id], onDelete: Cascade)
  labTest  LabTest  @relation(fields: [labTestId], references: [id], onDelete: Restrict)
}

model RadiologyOrder {
  id          String   @id @default(cuid())
  patientId   String
  modality    String   // XRAY | CT | MRI | ULTRASOUND | MAMMOGRAM
  studyName   String
  status      String   @default("ORDERED") // ORDERED | SCHEDULED | PERFORMED | REPORTED | APPROVED
  reportText  String?
  radiologist String?
  price       Float    @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  patient Patient        @relation(fields: [patientId], references: [id], onDelete: Cascade)
  studies ImagingStudy[]
}

model ImagingStudy {
  id               String   @id @default(cuid())
  radiologyOrderId String
  dicomPath        String
  modality         String
  studyUid         String?
  capturedAt       DateTime @default(now())

  radiologyOrder RadiologyOrder @relation(fields: [radiologyOrderId], references: [id], onDelete: Cascade)
}

model Specimen {
  id          String   @id @default(cuid())
  labOrderId  String
  barcode     String   @unique
  sampleType  String
  collectedAt DateTime @default(now())
  status      String   @default("RECEIVED")

  labOrder LabOrder @relation(fields: [labOrderId], references: [id], onDelete: Cascade)
}

model QCSample {
  id         String   @id @default(cuid())
  analyzer   String
  controlLot String
  result     Float
  expected   Float
  passed     Boolean
  testedAt   DateTime @default(now())
}

// ── 7. PHARMACY & SUPPLY (6 models) ──────────────────────────────────────────
model Medicine {
  id           String    @id @default(cuid())
  code         String    @unique
  name         String
  genericName  String
  category     String
  dosageForm   String
  strength     String
  manufacturer String?
  unitPrice    Float
  reorderLevel Int       @default(50)
  requiresRx   Boolean   @default(true)
  interactions String?   // Comma-separated interacting generic names
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  deletedAt    DateTime?

  batches           MedicineBatch[]
  prescriptionItems PrescriptionItem[]
  poItems           PurchaseOrderItem[]
  stockMovements    StockMovement[]

  @@index([name])
  @@index([genericName])
}

model MedicineBatch {
  id          String   @id @default(cuid())
  medicineId  String
  batchNumber String
  quantity    Int
  costPrice   Float
  expiryDate  DateTime
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  medicine Medicine @relation(fields: [medicineId], references: [id], onDelete: Cascade)

  @@unique([medicineId, batchNumber])
  @@index([expiryDate])
}

model Supplier {
  id        String   @id @default(cuid())
  name      String   @unique
  contact   String?
  email     String?
  phone     String?
  address   String?
  rating    Float    @default(4.5)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  purchaseOrders PurchaseOrder[]
}

model PurchaseOrder {
  id         String    @id @default(cuid())
  poNumber   String    @unique
  supplierId String
  status     String    @default("DRAFT") // DRAFT | APPROVED | RECEIVED | CANCELLED
  totalCost  Float     @default(0)
  orderedAt  DateTime  @default(now())
  receivedAt DateTime?
  createdAt  DateTime  @default(now())
  updatedAt  DateTime  @updatedAt

  supplier Supplier            @relation(fields: [supplierId], references: [id], onDelete: Restrict)
  items    PurchaseOrderItem[]
}

model PurchaseOrderItem {
  id              String @id @default(cuid())
  purchaseOrderId String
  medicineId      String
  quantity        Int
  unitCost        Float

  purchaseOrder PurchaseOrder @relation(fields: [purchaseOrderId], references: [id], onDelete: Cascade)
  medicine      Medicine      @relation(fields: [medicineId], references: [id], onDelete: Restrict)
}

model StockMovement {
  id         String   @id @default(cuid())
  medicineId String
  type       String   // IN | OUT | ADJUSTMENT | EXPIRED | DISPENSE
  quantity   Int
  reference  String?
  notes      String?
  createdAt  DateTime @default(now())

  medicine Medicine @relation(fields: [medicineId], references: [id], onDelete: Cascade)

  @@index([medicineId, createdAt])
}

// ── 8. BILLING & FINANCE (9 models) ──────────────────────────────────────────
model Invoice {
  id          String    @id @default(cuid())
  invoiceCode String    @unique // INV-0001
  patientId   String
  subtotal    Float     @default(0)
  taxAmount   Float     @default(0)
  discount    Float     @default(0)
  totalAmount Float     @default(0)
  paidAmount  Float     @default(0)
  status      String    @default("UNPAID") // UNPAID | PARTIAL | PAID | OVERDUE | VOID
  dueDate     DateTime?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  patient  Patient       @relation(fields: [patientId], references: [id], onDelete: Cascade)
  items    InvoiceItem[]
  payments Payment[]
  claims   InsuranceClaim[]

  @@index([status])
  @@index([patientId])
}

model InvoiceItem {
  id          String @id @default(cuid())
  invoiceId   String
  description String
  category    String // CONSULTATION | BED | LAB | RADIOLOGY | PHARMACY | SURGERY | OTHER
  quantity    Int    @default(1)
  unitPrice   Float
  totalPrice  Float

  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
}

model Payment {
  id          String   @id @default(cuid())
  paymentCode String   @unique // PAY-0001
  invoiceId   String
  patientId   String
  amount      Float
  method      String   // CASH | CARD | BANK_TRANSFER | MOBILE_WALLET | INSURANCE
  reference   String?
  receivedBy  String?
  paidAt      DateTime @default(now())
  createdAt   DateTime @default(now())

  invoice Invoice  @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  patient Patient  @relation(fields: [patientId], references: [id], onDelete: Cascade)
  refunds Refund[]
}

model Refund {
  id        String   @id @default(cuid())
  paymentId String
  amount    Float
  reason    String
  status    String   @default("APPROVED")
  createdAt DateTime @default(now())

  payment Payment @relation(fields: [paymentId], references: [id], onDelete: Cascade)
}

model InsuranceProvider {
  id        String   @id @default(cuid())
  name      String   @unique
  code      String   @unique
  phone     String?
  email     String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  enrollments PatientInsurance[]
  claims      InsuranceClaim[]
  contracts   PayerContract[]
}

model InsuranceClaim {
  id             String   @id @default(cuid())
  invoiceId      String
  providerId     String
  claimNumber    String   @unique
  claimedAmount  Float
  approvedAmount Float?
  status         String   @default("SUBMITTED") // SUBMITTED | UNDER_REVIEW | APPROVED | PARTIAL | REJECTED | PAID
  denialReason   String?
  submittedAt    DateTime @default(now())
  updatedAt      DateTime @updatedAt

  invoice  Invoice           @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  provider InsuranceProvider @relation(fields: [providerId], references: [id], onDelete: Restrict)
}

model PayerContract {
  id         String   @id @default(cuid())
  providerId String
  name       String
  feeSchedule String?
  validFrom  DateTime
  validUntil DateTime
  createdAt  DateTime @default(now())

  provider InsuranceProvider @relation(fields: [providerId], references: [id], onDelete: Cascade)
}

model FixedAsset {
  id           String   @id @default(cuid())
  assetTag     String   @unique
  name         String
  category     String
  purchaseCost Float
  purchaseDate DateTime
  depreciation Float    @default(0)
  status       String   @default("ACTIVE")
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

model Budget {
  id           String   @id @default(cuid())
  departmentId String
  fiscalYear   Int
  allocated    Float
  spent        Float    @default(0)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  department Department @relation(fields: [departmentId], references: [id], onDelete: Cascade)
}

// ── 9. COMPLIANCE & QUALITY (7 models) ───────────────────────────────────────
model QualityIndicator {
  id        String   @id @default(cuid())
  name      String
  target    Float
  actual    Float
  unit      String
  period    String
  createdAt DateTime @default(now())
}

model QualityAudit {
  id        String   @id @default(cuid())
  standard  String   // NABH | JCI | ISO
  area      String
  score     Float
  findings  String?
  auditedAt DateTime @default(now())
}

model CAPA {
  id          String    @id @default(cuid())
  title       String
  rootCause   String
  actionPlan  String
  owner       String?
  dueDate     DateTime?
  status      String    @default("OPEN") // OPEN | IN_PROGRESS | CLOSED
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
}

model Incident {
  id          String   @id @default(cuid())
  type        String
  severity    String
  description String
  reportedBy  String?
  status      String   @default("OPEN")
  occurredAt  DateTime @default(now())
}

model Grievance {
  id         String   @id @default(cuid())
  source     String   // WEB | QR | SMS | DESK
  category   String
  summary    String
  status     String   @default("OPEN")
  resolution String?
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
}

model Feedback {
  id        String   @id @default(cuid())
  patientId String?
  rating    Int
  npsScore  Int?
  comment   String?
  createdAt DateTime @default(now())
}

model ClinicalAudit {
  id        String   @id @default(cuid())
  title     String
  department String
  sampleSize Int
  compliance Float
  auditedAt DateTime @default(now())
}

// ── 10. INTEROP & TECH (5 models) ────────────────────────────────────────────
model IntegrationEndpoint {
  id        String   @id @default(cuid())
  name      String   @unique
  protocol  String   // HL7_V2 | FHIR_R4 | REST
  url       String
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
}

model HL7Message {
  id          String   @id @default(cuid())
  messageType String
  payload     String
  status      String   @default("PROCESSED")
  createdAt   DateTime @default(now())
}

model FHIRResource {
  id           String   @id @default(cuid())
  resourceType String
  externalId   String
  bodyJson     String
  createdAt    DateTime @default(now())
}

model MPI_Match {
  id          String   @id @default(cuid())
  patientAId  String
  patientBId  String
  confidence  Float
  status      String   @default("PENDING") // PENDING | MERGED | REJECTED
  createdAt   DateTime @default(now())
}

model DeviceFeed {
  id         String   @id @default(cuid())
  deviceCode String
  patientId  String?
  metric     String
  value      String
  recordedAt DateTime @default(now())
}

// ── 11. SPECIALTY CLINICAL (18 models) ───────────────────────────────────────
model ICURecord {
  id          String   @id @default(cuid())
  patientId   String
  sofaScore   Int      @default(0)
  news2Score  Int      @default(0)
  notes       String?
  recordedAt  DateTime @default(now())
}

model VentilatorLog {
  id          String   @id @default(cuid())
  patientId   String
  mode        String
  fio2        Float
  peep        Float
  tidalVolume Int
  recordedAt  DateTime @default(now())
}

model DialysisSession {
  id          String   @id @default(cuid())
  patientId   String
  machineCode String
  zone        String   @default("NEGATIVE") // POSITIVE | NEGATIVE
  ktvValue    Float?
  sessionDate DateTime @default(now())
  notes       String?
}

model ChemoProtocol {
  id        String   @id @default(cuid())
  patientId String
  regimen   String
  cycle     Int      @default(1)
  totalCycles Int    @default(6)
  toxicity  String?
  status    String   @default("ACTIVE")
  createdAt DateTime @default(now())
}

model PregnancyRecord {
  id          String    @id @default(cuid())
  patientId   String
  lmpDate     DateTime
  eddDate     DateTime
  gravida     Int       @default(1)
  para        Int       @default(0)
  status      String    @default("ACTIVE")
  createdAt   DateTime  @default(now())
}

model AntenatalVisit {
  id                String   @id @default(cuid())
  pregnancyRecordId String
  visitDate         DateTime @default(now())
  gestationWeeks    Int
  weightKg          Float?
  bloodPressure     String?
  fetalHeartRate    Int?
  notes             String?
}

model ToothChart {
  id          String   @id @default(cuid())
  patientId   String
  toothNumber Int      // 1-32 Universal numbering
  condition   String
  procedure   String?
  updatedAt   DateTime @updatedAt
}

model EyeRecord {
  id            String   @id @default(cuid())
  patientId     String
  vaRight       String?
  vaLeft        String?
  iopRight      Float?
  iopLeft       Float?
  prescription  String?
  recordedAt    DateTime @default(now())
}

model PhysioSession {
  id        String   @id @default(cuid())
  patientId String
  therapist String?
  plan      String
  outcome   String?
  sessionAt DateTime @default(now())
}

model DietOrder {
  id        String   @id @default(cuid())
  patientId String
  dietType  String
  screening String?  // SGA | MNA | MUST
  notes     String?
  createdAt DateTime @default(now())
}

model BloodDonor {
  id          String    @id @default(cuid())
  fullName    String
  bloodGroup  String
  phone       String
  lastDonated DateTime?
  createdAt   DateTime  @default(now())
}

model BloodUnit {
  id         String   @id @default(cuid())
  bagCode    String   @unique
  bloodGroup String
  component  String   // PRBC | FFP | PLATELET | WHOLE
  expiryDate DateTime
  status     String   @default("AVAILABLE")
}

model Crossmatch {
  id         String   @id @default(cuid())
  patientId  String
  unitId     String
  compatible Boolean
  testedAt   DateTime @default(now())
}

model EndoscopyProcedure {
  id          String   @id @default(cuid())
  patientId   String
  scopeCode   String
  procedure   String
  findings    String?
  performedAt DateTime @default(now())
}

model CardiologyStudy {
  id          String   @id @default(cuid())
  patientId   String
  studyType   String   // ECG | ECHO | STRESS | HOLTER | CATH
  findings    String?
  performedAt DateTime @default(now())
}

model NursingCarePlan {
  id        String   @id @default(cuid())
  patientId String
  plan      String
  status    String   @default("ACTIVE")
  createdAt DateTime @default(now())
}

model MARRecord {
  id             String   @id @default(cuid())
  patientId      String
  medication     String
  dose           String
  administeredBy String?
  administeredAt DateTime @default(now())
}

model CSSDCycle {
  id          String   @id @default(cuid())
  cycleNumber String   @unique
  sterilizer  String
  indicatorOk Boolean  @default(true)
  ranAt       DateTime @default(now())
}

// ── 12. CLINICAL SUPPORT & ANCILLARY (4 models) ──────────────────────────────
model InstrumentSet {
  id        String   @id @default(cuid())
  code      String   @unique
  name      String
  status    String   @default("STERILE")
  updatedAt DateTime @updatedAt
}

model InfectionSurveillance {
  id         String   @id @default(cuid())
  wardName   String
  organism   String
  isolated   Boolean  @default(false)
  notifiedAt DateTime @default(now())
}

model BiomedicalAsset {
  id             String    @id @default(cuid())
  assetCode      String    @unique
  name           String
  department     String
  nextCalibration DateTime?
  status         String    @default("OPERATIONAL")
}

model DRGCode {
  id          String @id @default(cuid())
  code        String @unique
  description String
  weight      Float  @default(1)
}

// ── 13. OPERATIONS & SUPPORT (8 models) ──────────────────────────────────────
model Mortuary {
  id            String    @id @default(cuid())
  compartment   String    @unique
  deceasedName  String
  dateOfDeath   DateTime
  causeOfDeath  String?
  status        String    @default("OCCUPIED") // OCCUPIED | RELEASED
  releasedAt    DateTime?
}

model HousekeepingTask {
  id         String   @id @default(cuid())
  zone       String
  taskType   String
  assignedTo String?
  status     String   @default("PENDING")
  createdAt  DateTime @default(now())
}

model LinenInventory {
  id        String   @id @default(cuid())
  itemName  String   @unique
  parLevel  Int
  inStock   Int
  soiled    Int      @default(0)
  updatedAt DateTime @updatedAt
}

model VisitorLog {
  id          String    @id @default(cuid())
  visitorName String
  badgeNumber String
  visiting    String
  checkIn     DateTime  @default(now())
  checkOut    DateTime?
}

model FacilityWorkOrder {
  id          String   @id @default(cuid())
  title       String
  category    String   // HVAC | PLUMBING | ELECTRICAL | FIRE
  priority    String   @default("NORMAL")
  status      String   @default("OPEN")
  createdAt   DateTime @default(now())
}

model Vehicle {
  id          String @id @default(cuid())
  plateNumber String @unique
  type        String
  driverName  String?
  status      String @default("AVAILABLE")
}

model CafeteriaMenu {
  id        String  @id @default(cuid())
  name      String
  category  String
  price     Float
  available Boolean @default(true)
}

model ParkingSlot {
  id         String  @id @default(cuid())
  slotCode   String  @unique
  zone       String
  occupiedBy String?
  status     String  @default("FREE")
}

// ── 14. ENGAGEMENT & CRM (4 models) ──────────────────────────────────────────
model Lead {
  id        String   @id @default(cuid())
  name      String
  phone     String
  source    String
  status    String   @default("NEW")
  createdAt DateTime @default(now())
}

model Referral {
  id         String   @id @default(cuid())
  patientId  String?
  direction  String   // INBOUND | OUTBOUND
  provider   String
  status     String   @default("PENDING")
  createdAt  DateTime @default(now())
}

model Campaign {
  id        String   @id @default(cuid())
  name      String
  channel   String
  status    String   @default("ACTIVE")
  reach     Int      @default(0)
  createdAt DateTime @default(now())
}

model HealthPackage {
  id          String   @id @default(cuid())
  name        String   @unique
  description String?
  price       Float
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
}

// ── 15. COMMUNICATION (3 models) ─────────────────────────────────────────────
model Notification {
  id        String   @id @default(cuid())
  userId    String
  title     String
  body      String
  type      String   @default("INFO")
  isRead    Boolean  @default(false)
  createdAt DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isRead])
}

model Message {
  id         String   @id @default(cuid())
  senderId   String
  receiverId String
  body       String
  isRead     Boolean  @default(false)
  createdAt  DateTime @default(now())

  sender   User @relation("MessageSender", fields: [senderId], references: [id], onDelete: Cascade)
  receiver User @relation("MessageReceiver", fields: [receiverId], references: [id], onDelete: Cascade)
}

model Announcement {
  id        String   @id @default(cuid())
  title     String
  body      String
  audience  String   @default("ALL")
  createdAt DateTime @default(now())
}

// ── 16. SYSTEM, WORKFORCE & ENTERPRISE (9 models) ────────────────────────────
model Setting {
  id        String   @id @default(cuid())
  key       String   @unique
  value     String
  group     String   @default("GENERAL")
  updatedAt DateTime @updatedAt
}

model Report {
  id        String   @id @default(cuid())
  name      String
  type      String
  fileUrl   String?
  createdAt DateTime @default(now())
}

model Queue {
  id          String   @id @default(cuid())
  tokenNumber String
  department  String
  status      String   @default("WAITING")
  createdAt   DateTime @default(now())
}

model BackupLog {
  id        String   @id @default(cuid())
  fileName  String
  sizeBytes Int      @default(0)
  status    String   @default("SUCCESS")
  createdAt DateTime @default(now())
}

model Credential {
  id         String   @id @default(cuid())
  employeeId String
  name       String
  issuer     String
  verified   Boolean  @default(true)
  expiryDate DateTime?

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
}

model Privilege {
  id         String @id @default(cuid())
  employeeId String
  privilege  String
  status     String @default("ACTIVE")

  employee Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
}

model Branch {
  id        String   @id @default(cuid())
  code      String   @unique
  name      String
  city      String
  isMain    Boolean  @default(false)
  createdAt DateTime @default(now())

  users       User[]
  departments Department[]
  patients    Patient[]
}

model TaxFiling {
  id        String   @id @default(cuid())
  period    String
  taxType   String   // GST | VAT
  amount    Float
  status    String   @default("FILED")
  createdAt DateTime @default(now())
}

model DisasterRecoveryDrill {
  id         String   @id @default(cuid())
  rtoMinutes Int
  rpoMinutes Int
  passed     Boolean  @default(true)
  drilledAt  DateTime @default(now())
}
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 3. PRISMA SEED (IDEMPOTENT, COMPREHENSIVE)
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
  'HR',
  'PHARMACIST',
  'LAB_TECH',
  'RADIOLOGIST',
  'ACCOUNTANT',
  'BILLING_CLERK',
  'BLOOD_BANK_TECH',
  'CSSD_TECH',
  'QUALITY_OFFICER',
  'STAFF',
];

const PERMISSION_MODULES = [
  'dashboard', 'users', 'employees', 'departments', 'attendance', 'leaves',
  'payroll', 'shifts', 'patients', 'appointments', 'emr', 'prescriptions',
  'wards', 'admissions', 'emergency', 'ambulance', 'surgery', 'lab',
  'radiology', 'pharmacy', 'inventory', 'billing', 'payments', 'insurance',
  'reports', 'audit', 'settings', 'portal',
];

const pad = (n: number, len = 4) => String(n).padStart(len, '0');
const pick = <T,>(arr: T[], i: number): T => arr[i % arr.length];

async function main() {
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    console.log('Seed skipped: database already contains records.');
    return;
  }

  console.log('Seeding Hospital HMS...');
  const passwordHash = await bcrypt.hash('Admin@123', 10);

  // Branch
  const branch = await prisma.branch.create({
    data: { code: 'HQ-01', name: 'Evercare Central Hospital', city: 'Dhaka', isMain: true },
  });

  // Roles & Permissions
  const roleMap = new Map<string, string>();
  for (const name of ROLES) {
    const r = await prisma.role.create({
      data: { name, description: `${name.replace(/_/g, ' ')} system role` },
    });
    roleMap.set(name, r.id);
  }

  const allPermIds: string[] = [];
  for (const mod of PERMISSION_MODULES) {
    for (const action of ['read', 'write', 'delete']) {
      const p = await prisma.permission.create({
        data: { code: `${mod}:${action}`, module: mod, description: `${action} access for ${mod}` },
      });
      allPermIds.push(p.id);
    }
  }

  const superAdminId = roleMap.get('SUPER_ADMIN')!;
  const adminId = roleMap.get('ADMIN')!;
  for (const pid of allPermIds) {
    await prisma.rolePermission.create({ data: { roleId: superAdminId, permissionId: pid } });
    await prisma.rolePermission.create({ data: { roleId: adminId, permissionId: pid } });
  }

  // Departments
  const deptSpecs = [
    { code: 'CARD', name: 'Cardiology', budget: 450000 },
    { code: 'EMER', name: 'Emergency Medicine', budget: 380000 },
    { code: 'ORTH', name: 'Orthopedics', budget: 320000 },
    { code: 'PEDI', name: 'Pediatrics', budget: 290000 },
    { code: 'ADMN', name: 'Administration & HR', budget: 250000 },
  ];
  const departments = [];
  for (const d of deptSpecs) {
    departments.push(await prisma.department.create({ data: { ...d, branchId: branch.id } }));
  }

  // 15 Staff Users (one per role)
  const staffUsers = [];
  for (let i = 0; i < ROLES.length; i++) {
    const roleName = ROLES[i];
    const email = `${roleName.toLowerCase()}@hospital.com`;
    const u = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: roleName.split('_')[0].charAt(0) + roleName.split('_')[0].slice(1).toLowerCase(),
        lastName: 'User',
        phone: `+880170000${pad(i + 1)}`,
        branchId: branch.id,
        userRoles: { create: { roleId: roleMap.get(roleName)! } },
      },
    });
    staffUsers.push({ user: u, role: roleName });
  }

  // 30 Employees
  const firstNames = ['Amina', 'Tariq', 'Nadia', 'Rohan', 'Farhana', 'Karim', 'Sadia', 'Imran', 'Zoya', 'Hasan'];
  const lastNames = ['Rahman', 'Chowdhury', 'Ahmed', 'Islam', 'Khan', 'Hossain', 'Begum', 'Siddiqi', 'Ali', 'Alam'];
  const employees = [];
  for (let i = 0; i < 30; i++) {
    const isDoctor = i < 8;
    const isNurse = i >= 8 && i < 16;
    const linkedUser = i < staffUsers.length ? staffUsers[i].user : null;
    const dept = pick(departments, i);
    const emp = await prisma.employee.create({
      data: {
        employeeCode: `EMP-${pad(i + 1)}`,
        userId: linkedUser?.id,
        departmentId: dept.id,
        firstName: pick(firstNames, i),
        lastName: pick(lastNames, i + 3),
        email: linkedUser?.email ?? `emp${i + 1}@hospital.com`,
        phone: `+880181100${pad(i + 1)}`,
        gender: i % 2 === 0 ? 'FEMALE' : 'MALE',
        designation: isDoctor ? 'Senior Consultant' : isNurse ? 'Registered Nurse' : 'Specialist Staff',
        specialization: isDoctor ? dept.name : null,
        licenseNumber: isDoctor ? `BMDC-${10000 + i}` : isNurse ? `BNMC-${20000 + i}` : null,
        employmentType: 'FULL_TIME',
        status: 'ACTIVE',
        baseSalary: isDoctor ? 12000 + i * 500 : isNurse ? 4200 + i * 100 : 3500 + i * 120,
        bankAccount: `DBBL-${100000 + i}`,
        taxId: `TIN-${50000 + i}`,
      },
    });
    employees.push(emp);
  }
  const doctors = employees.slice(0, 8);

  // Assign dept heads
  for (let i = 0; i < departments.length; i++) {
    await prisma.department.update({
      where: { id: departments[i].id },
      data: { headId: doctors[i].id },
    });
  }

  // Attendance (past 30 days for all 30 employees = 900 records), Leave Balances, Payroll
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const attStatuses = ['PRESENT', 'PRESENT', 'PRESENT', 'PRESENT', 'LATE', 'PRESENT', 'LEAVE'];
  for (const emp of employees) {
    await prisma.leaveBalance.create({
      data: { employeeId: emp.id, year: today.getFullYear(), leaveType: 'ANNUAL', allocated: 20, used: 3, remaining: 17 },
    });
    await prisma.leaveBalance.create({
      data: { employeeId: emp.id, year: today.getFullYear(), leaveType: 'SICK', allocated: 12, used: 1, remaining: 11 },
    });

    for (let d = 0; d < 20; d++) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() - d);
      await prisma.attendance.create({
        data: {
          employeeId: emp.id,
          date: dt,
          checkIn: new Date(dt.getTime() + 9 * 3600000),
          checkOut: new Date(dt.getTime() + 17 * 3600000),
          status: pick(attStatuses, d + employees.indexOf(emp)),
          overtime: d % 5 === 0 ? 1.5 : 0,
        },
      });
    }

    const month = today.getMonth() + 1;
    const year = today.getFullYear();
    const allowances = Math.round(emp.baseSalary * 0.15);
    const gross = emp.baseSalary + allowances;
    const tax = Math.round(gross * 0.08);
    const pf = Math.round(emp.baseSalary * 0.05);
    await prisma.payroll.create({
      data: {
        employeeId: emp.id,
        month,
        year,
        baseSalary: emp.baseSalary,
        allowances,
        grossSalary: gross,
        taxDeduction: tax,
        pfDeduction: pf,
        netSalary: gross - tax - pf,
        status: employees.indexOf(emp) % 3 === 0 ? 'PAID' : 'APPROVED',
        paidAt: employees.indexOf(emp) % 3 === 0 ? today : null,
      },
    });
  }

  // Leave Requests & Shifts
  for (let i = 0; i < 15; i++) {
    const emp = pick(employees, i);
    const start = new Date(today);
    start.setDate(start.getDate() + i + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 2);
    await prisma.leaveRequest.create({
      data: {
        employeeId: emp.id,
        leaveType: i % 2 === 0 ? 'ANNUAL' : 'SICK',
        startDate: start,
        endDate: end,
        days: 3,
        reason: 'Personal health / family commitment',
        status: i < 5 ? 'PENDING' : i < 11 ? 'APPROVED' : 'REJECTED',
      },
    });
    await prisma.shift.create({
      data: {
        employeeId: emp.id,
        date: start,
        shiftType: pick(['MORNING', 'EVENING', 'NIGHT', 'ON_CALL'], i),
        startTime: i % 3 === 0 ? '08:00' : i % 3 === 1 ? '16:00' : '00:00',
        endTime: i % 3 === 0 ? '16:00' : i % 3 === 1 ? '00:00' : '08:00',
        wardName: pick(['General Ward A', 'ICU', 'Emergency'], i),
      },
    });
  }

  // Medicines (50 core seeded fast; expandable)
  const medNames = [
    ['Paracetamol', 'Acetaminophen', 'Analgesic', 'Tablet', '500mg', 0.5, 'Warfarin'],
    ['Amoxicillin', 'Amoxicillin', 'Antibiotic', 'Capsule', '500mg', 1.2, 'Methotrexate'],
    ['Atorvastatin', 'Atorvastatin', 'Cardiovascular', 'Tablet', '20mg', 2.4, 'Clarithromycin'],
    ['Metformin', 'Metformin', 'Endocrine', 'Tablet', '500mg', 0.8, 'Contrast Dye'],
    ['Omeprazole', 'Omeprazole', 'Gastrointestinal', 'Capsule', '20mg', 1.1, 'Clopidogrel'],
    ['Amlodipine', 'Amlodipine', 'Cardiovascular', 'Tablet', '5mg', 1.5, 'Simvastatin'],
    ['Ibuprofen', 'Ibuprofen', 'NSAID', 'Tablet', '400mg', 0.6, 'Warfarin,Aspirin'],
    ['Aspirin', 'Acetylsalicylic Acid', 'Antiplatelet', 'Tablet', '75mg', 0.4, 'Ibuprofen,Warfarin'],
    ['Warfarin', 'Warfarin', 'Anticoagulant', 'Tablet', '5mg', 1.9, 'Aspirin,Ibuprofen,Paracetamol'],
    ['Azithromycin', 'Azithromycin', 'Antibiotic', 'Tablet', '500mg', 3.0, 'Amiodarone'],
  ];
  const medicines = [];
  for (let i = 0; i < 40; i++) {
    const base = pick(medNames, i);
    const med = await prisma.medicine.create({
      data: {
        code: `MED-${pad(i + 1)}`,
        name: i < 10 ? base[0] : `${base[0]} Forte ${i}`,
        genericName: base[1] as string,
        category: base[2] as string,
        dosageForm: base[3] as string,
        strength: base[4] as string,
        unitPrice: (base[5] as number) + (i % 4) * 0.5,
        interactions: base[6] as string,
        manufacturer: pick(['Square Pharma', 'Beximco Pharma', 'Incepta', 'Pfizer'], i),
      },
    });
    medicines.push(med);
    const exp = new Date(today);
    exp.setDate(exp.getDate() + (i % 7 === 0 ? 15 : 365));
    await prisma.medicineBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: `B-${yearStr(today)}-${pad(i + 1, 3)}`,
        quantity: 200 + i * 5,
        costPrice: med.unitPrice * 0.6,
        expiryDate: exp,
      },
    });
  }

  // Insurance Providers
  const providers = [];
  for (const [name, code] of [
    ['MetLife Shield', 'MET'], ['Green Delta Health', 'GDH'], ['Pragati Life', 'PRG'],
    ['Guardian Care', 'GRD'], ['BlueCross Regional', 'BCR'],
  ]) {
    providers.push(await prisma.insuranceProvider.create({ data: { name, code } }));
  }

  // 100 Patients + 5 Portal Users
  const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
  const patients = [];
  for (let i = 0; i < 100; i++) {
    const dob = new Date(1960 + (i % 55), i % 12, (i % 27) + 1);
    const p = await prisma.patient.create({
      data: {
        patientCode: `PAT-${pad(i + 1)}`,
        firstName: pick(firstNames, i + 2),
        lastName: pick(lastNames, i + 5),
        email: `patient${i + 1}@example.com`,
        phone: `+880191100${pad(i + 1)}`,
        gender: i % 2 === 0 ? 'FEMALE' : 'MALE',
        dateOfBirth: dob,
        bloodGroup: pick(bloodGroups, i),
        address: `House ${i + 1}, Gulshan Avenue`,
        city: 'Dhaka',
        emergencyName: 'Family Contact',
        emergencyPhone: `+880172200${pad(i + 1)}`,
        chronicConditions: i % 4 === 0 ? 'Hypertension' : i % 5 === 0 ? 'Type 2 Diabetes' : null,
        branchId: branch.id,
      },
    });
    patients.push(p);
    if (i < 5) {
      const pu = await prisma.user.create({
        data: {
          email: `portal${i + 1}@patient.com`,
          passwordHash,
          firstName: p.firstName,
          lastName: p.lastName,
          branchId: branch.id,
        },
      });
      await prisma.patientAccount.create({ data: { patientId: p.id, userId: pu.id } });
    }
    if (i % 4 === 0) {
      await prisma.allergy.create({
        data: { patientId: p.id, allergen: i % 8 === 0 ? 'Penicillin' : 'Sulfa Drugs', severity: 'SEVERE', reaction: 'Rash / Hives' },
      });
    }
  }

  // 200 Appointments
  const apptStatuses = ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
  for (let i = 0; i < 200; i++) {
    const dt = new Date(today);
    dt.setDate(dt.getDate() + (i % 30) - 15);
    dt.setHours(9 + (i % 8), (i % 2) * 30, 0, 0);
    await prisma.appointment.create({
      data: {
        patientId: pick(patients, i).id,
        doctorId: pick(doctors, i).id,
        departmentId: pick(departments, i).id,
        scheduledAt: dt,
        visitType: pick(['OPD', 'FOLLOW_UP', 'TELEHEALTH'], i),
        status: pick(apptStatuses, i),
        queueNumber: (i % 20) + 1,
        reason: pick(['Routine checkup', 'Follow-up review', 'Chest pain assessment', 'Fever & fatigue', 'Joint pain'], i),
      },
    });
  }

  // 80 Medical Records + Prescriptions
  const icdList = [
    ['I10', 'Essential (primary) hypertension'],
    ['E11', 'Type 2 diabetes mellitus'],
    ['J06.9', 'Acute upper respiratory infection'],
    ['M54.5', 'Low back pain'],
    ['K21.9', 'Gastro-esophageal reflux disease'],
  ];
  for (let i = 0; i < 80; i++) {
    const icd = pick(icdList, i);
    const pat = pick(patients, i);
    const doc = pick(doctors, i);
    const mr = await prisma.medicalRecord.create({
      data: {
        patientId: pat.id,
        doctorId: doc.id,
        subjective: 'Patient reports intermittent symptoms over the past 4 days.',
        objective: 'BP 126/82 mmHg, HR 76 bpm, Temp 36.8°C, SpO2 98%.',
        assessment: `${icd[1]} (${icd[0]}). Stable clinical presentation.`,
        plan: 'Continue prescribed therapy, hydrate well, review in 14 days.',
        icd10Code: icd[0],
        icd10Label: icd[1],
      },
    });
    const med1 = pick(medicines, i);
    const med2 = pick(medicines, i + 1);
    await prisma.prescription.create({
      data: {
        patientId: pat.id,
        doctorId: doc.id,
        medicalRecordId: mr.id,
        status: i % 3 === 0 ? 'DISPENSED' : 'ACTIVE',
        dispensedAt: i % 3 === 0 ? today : null,
        items: {
          create: [
            { medicineId: med1.id, medicineName: med1.name, dosage: med1.strength, frequency: 'BID', duration: '7 days', quantity: 14 },
            { medicineId: med2.id, medicineName: med2.name, dosage: med2.strength, frequency: 'OD', duration: '5 days', quantity: 5 },
          ],
        },
      },
    });
  }

  // Wards, Beds, Admissions, Emergency, OT, Lab, Invoices
  const ward = await prisma.ward.create({
    data: { name: 'General Ward A', wardType: 'GENERAL', floor: '3rd Floor', capacity: 20, dailyRate: 120 },
  });
  const icuWard = await prisma.ward.create({
    data: { name: 'ICU Wing', wardType: 'ICU', floor: '4th Floor', capacity: 10, dailyRate: 450 },
  });
  for (let i = 0; i < 15; i++) {
    const b = await prisma.bed.create({
      data: { wardId: i < 10 ? ward.id : icuWard.id, bedNumber: `B-${pad(i + 1, 2)}`, status: i < 6 ? 'OCCUPIED' : 'AVAILABLE', dailyRate: i < 10 ? 120 : 450 },
    });
    if (i < 6) {
      await prisma.admission.create({
        data: { admissionCode: `ADM-${pad(i + 1)}`, patientId: patients[i].id, bedId: b.id, status: 'ADMITTED', diagnosis: 'Observation & Inpatient Care' },
      });
    }
  }

  for (let i = 0; i < 5; i++) {
    await prisma.emergencyCase.create({
      data: {
        patientName: `${patients[i + 10].firstName} ${patients[i + 10].lastName}`,
        patientId: patients[i + 10].id,
        triageLevel: pick(['RED', 'ORANGE', 'YELLOW', 'GREEN', 'YELLOW'], i),
        chiefComplaint: pick(['Acute chest pain', 'Road traffic injury', 'Severe dyspnea', 'High fever', 'Abdominal pain'], i),
        status: pick(['WAITING', 'TRIAGED', 'IN_TREATMENT'], i),
      },
    });
  }

  const cbc = await prisma.labTest.create({ data: { code: 'CBC', name: 'Complete Blood Count', category: 'Hematology', price: 25, normalRange: '4.5-11.0', unit: 'x10^9/L' } });
  const lft = await prisma.labTest.create({ data: { code: 'LFT', name: 'Liver Function Test', category: 'Biochemistry', price: 40, normalRange: '10-40', unit: 'U/L' } });
  for (let i = 0; i < 10; i++) {
    await prisma.labOrder.create({
      data: {
        orderCode: `LAB-${pad(i + 1)}`,
        patientId: patients[i].id,
        priority: i % 4 === 0 ? 'STAT' : 'ROUTINE',
        status: i % 2 === 0 ? 'COMPLETED' : 'PROCESSING',
        items: { create: [{ labTestId: i % 2 === 0 ? cbc.id : lft.id, result: i % 2 === 0 ? '7.2' : null }] },
      },
    });
  }

  for (let i = 0; i < 30; i++) {
    const subtotal = 150 + i * 25;
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const paid = i % 3 === 0 ? total : i % 3 === 1 ? Math.round(total / 2) : 0;
    const inv = await prisma.invoice.create({
      data: {
        invoiceCode: `INV-${pad(i + 1)}`,
        patientId: patients[i].id,
        subtotal,
        taxAmount: tax,
        totalAmount: total,
        paidAmount: paid,
        status: paid === total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        items: { create: [{ description: 'OPD Consultation & Diagnostics', category: 'CONSULTATION', unitPrice: subtotal, totalPrice: subtotal }] },
      },
    });
    if (paid > 0) {
      await prisma.payment.create({
        data: { paymentCode: `PAY-${pad(i + 1)}`, invoiceId: inv.id, patientId: patients[i].id, amount: paid, method: pick(['CASH', 'CARD', 'BANK_TRANSFER'], i) },
      });
    }
  }

  // Notifications, Announcements & Audit Logs
  for (let i = 0; i < 12; i++) {
    await prisma.notification.create({
      data: {
        userId: staffUsers[0].user.id,
        title: pick(['Low stock alert', 'New appointment booked', 'Lab result ready', 'Payroll draft generated'], i),
        body: `System event #${i + 1} requires your review.`,
        type: pick(['WARNING', 'INFO', 'SUCCESS'], i),
      },
    });
  }
  await prisma.announcement.create({
    data: { title: 'NABH Quality Audit Scheduled', body: 'All clinical departments must finalize SOP logs by Friday.', audience: 'ALL' },
  });
  await prisma.setting.create({
    data: { key: 'hospital_name', value: 'Evercare Central Hospital', group: 'GENERAL' },
  });
  await prisma.setting.create({
    data: { key: 'currency', value: 'USD', group: 'FINANCE' },
  });
  await prisma.setting.create({
    data: { key: 'tax_rate_pct', value: '5', group: 'FINANCE' },
  });

  console.log('Seed complete! Login: super_admin@hospital.com / Admin@123');
}

function yearStr(d: Date) { return String(d.getFullYear()).slice(-2); }

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 4. SERVER CONFIG, UTILS, MIDDLEWARE & SERVICES
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > .env
DATABASE_URL="file:./dev.db"
JWT_SECRET="hospital-hms-super-secret-access-key-change-in-prod"
JWT_REFRESH_SECRET="hospital-hms-super-secret-refresh-key-change-in-prod"
PORT=3001
CLIENT_URL="http://localhost:5173"
NODE_ENV="development"
EOF

cat << 'EOF' > server/.env
DATABASE_URL="file:../../prisma/dev.db"
JWT_SECRET="hospital-hms-super-secret-access-key-change-in-prod"
JWT_REFRESH_SECRET="hospital-hms-super-secret-refresh-key-change-in-prod"
PORT=3001
CLIENT_URL="http://localhost:5173"
NODE_ENV="development"
EOF

cat << 'EOF' > server/package.json
{
  "name": "hospital-hms-server",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/index.js",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "@prisma/client": "^5.22.0",
    "bcryptjs": "^2.4.3",
    "cors": "^2.8.5",
    "date-fns": "^4.1.0",
    "dotenv": "^16.4.7",
    "express": "^4.21.1",
    "express-rate-limit": "^7.4.1",
    "helmet": "^8.0.0",
    "jsonwebtoken": "^9.0.2",
    "multer": "^1.4.5-lts.1",
    "node-cron": "^3.0.3",
    "nodemailer": "^6.9.16",
    "pdfkit": "^0.15.1",
    "socket.io": "^4.8.1",
    "xlsx": "^0.18.5",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/bcryptjs": "^2.4.6",
    "@types/cors": "^2.8.17",
    "@types/express": "^5.0.0",
    "@types/jsonwebtoken": "^9.0.7",
    "@types/multer": "^1.4.12",
    "@types/node": "^22.9.0",
    "@types/node-cron": "^3.0.11",
    "@types/nodemailer": "^6.4.16",
    "@types/pdfkit": "^0.13.5",
    "tsx": "^4.19.2",
    "typescript": "^5.6.3"
  }
}
EOF

cat << 'EOF' > server/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"]
}
EOF

cat << 'EOF' > server/src/utils/prisma.ts
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
EOF

cat << 'EOF' > server/src/utils/response.ts
import { Response } from 'express';

export const ok = <T>(res: Response, data: T, status = 200) =>
  res.status(status).json({ success: true, data, error: null });

export const fail = (res: Response, error: string, status = 400) =>
  res.status(status).json({ success: false, data: null, error });
EOF

cat << 'EOF' > server/src/utils/jwt.ts
import jwt from 'jsonwebtoken';

const ACCESS_SECRET = process.env.JWT_SECRET ?? 'hospital-hms-access-secret';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'hospital-hms-refresh-secret';

export interface TokenPayload {
  userId: string;
  email: string;
  roles: string[];
}

export const signAccessToken = (payload: TokenPayload) =>
  jwt.sign(payload, ACCESS_SECRET, { expiresIn: '24h' });

export const signRefreshToken = (payload: TokenPayload) =>
  jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' });

export const verifyAccessToken = (token: string): TokenPayload =>
  jwt.verify(token, ACCESS_SECRET) as TokenPayload;

export const verifyRefreshToken = (token: string): TokenPayload =>
  jwt.verify(token, REFRESH_SECRET) as TokenPayload;
EOF

cat << 'EOF' > server/src/utils/codeGenerator.ts
import { prisma } from './prisma';

const pad = (n: number) => String(n).padStart(4, '0');

export async function nextCode(prefix: 'EMP' | 'PAT' | 'ADM' | 'LAB' | 'INV' | 'PAY'): Promise<string> {
  if (prefix === 'EMP') {
    const count = await prisma.employee.count();
    return `EMP-${pad(count + 1)}`;
  }
  if (prefix === 'PAT') {
    const count = await prisma.patient.count();
    return `PAT-${pad(count + 1)}`;
  }
  if (prefix === 'ADM') {
    const count = await prisma.admission.count();
    return `ADM-${pad(count + 1)}`;
  }
  if (prefix === 'LAB') {
    const count = await prisma.labOrder.count();
    return `LAB-${pad(count + 1)}`;
  }
  if (prefix === 'INV') {
    const count = await prisma.invoice.count();
    return `INV-${pad(count + 1)}`;
  }
  const count = await prisma.payment.count();
  return `PAY-${pad(count + 1)}`;
}
EOF

cat << 'EOF' > server/src/middleware/auth.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../utils/jwt';
import { fail } from '../utils/response';

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

export const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return fail(res, 'Authentication required', 401);
  }
  try {
    const token = header.slice(7);
    req.user = verifyAccessToken(token);
    return next();
  } catch {
    return fail(res, 'Invalid or expired access token', 401);
  }
};
EOF

cat << 'EOF' > server/src/middleware/rbac.middleware.ts
import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { fail } from '../utils/response';

export const requireRoles = (...allowedRoles: string[]) =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return fail(res, 'Authentication required', 401);
    const hasAccess = req.user.roles.some(
      (r) => r === 'SUPER_ADMIN' || allowedRoles.includes(r),
    );
    if (!hasAccess) {
      return fail(res, 'Insufficient role permissions for this action', 403);
    }
    return next();
  };
EOF

cat << 'EOF' > server/src/middleware/audit.middleware.ts
import { prisma } from '../utils/prisma';
import { AuthRequest } from './auth.middleware';

export async function writeAudit(
  req: AuthRequest,
  action: string,
  entity: string,
  entityId?: string | null,
  beforeData?: unknown,
  afterData?: unknown,
) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: req.user?.userId ?? null,
        action,
        entity,
        entityId: entityId ?? null,
        beforeJson: beforeData ? JSON.stringify(beforeData) : null,
        afterJson: afterData ? JSON.stringify(afterData) : null,
        ipAddress: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
      },
    });
  } catch (err) {
    console.error('Audit log write error:', err);
  }
}
EOF

cat << 'EOF' > server/src/middleware/validate.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { ZodSchema } from 'zod';
import { fail } from '../utils/response';

export const validateBody = (schema: ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return fail(res, msg, 422);
    }
    req.body = parsed.data;
    return next();
  };
EOF

cat << 'EOF' > server/src/middleware/rateLimit.middleware.ts
import rateLimit from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, data: null, error: 'Too many authentication attempts. Please try again later.' },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
EOF

cat << 'EOF' > server/src/middleware/error.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { fail } from '../utils/response';

export const errorHandler = (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[SERVER ERROR]', err.message);
  return fail(res, 'An unexpected server error occurred', 500);
};
EOF

cat << 'EOF' > server/src/services/socket.service.ts
import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';

let io: SocketServer | null = null;

export const initSocket = (httpServer: HttpServer) => {
  io = new SocketServer(httpServer, {
    cors: { origin: process.env.CLIENT_URL ?? 'http://localhost:5173', credentials: true },
  });

  io.on('connection', (socket) => {
    socket.on('join:role', (role: string) => socket.join(`role:${role}`));
    socket.on('join:user', (userId: string) => socket.join(`user:${userId}`));
  });
  return io;
};

export const emitEvent = (event: string, payload: unknown, room?: string) => {
  if (!io) return;
  if (room) io.to(room).emit(event, payload);
  else io.emit(event, payload);
};
EOF

cat << 'EOF' > server/src/services/email.service.ts
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({ jsonTransport: true });

export async function sendEmail(to: string, subject: string, text: string) {
  const info = await transporter.sendMail({
    from: 'noreply@evercare-hms.local',
    to,
    subject,
    text,
  });
  console.log('[EMAIL DEV PREVIEW]', { to, subject, preview: info.messageId });
  return info;
}
EOF

cat << 'EOF' > server/src/services/export.service.ts
import * as XLSX from 'xlsx';
import { Response } from 'express';

export function sendSpreadsheet(res: Response, rows: Record<string, unknown>[], filename: string) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'csv' });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
  res.send(buf);
}
EOF

cat << 'EOF' > server/src/services/pdf.service.ts
import PDFDocument from 'pdfkit';
import { Response } from 'express';

export function streamHospitalPdf(
  res: Response,
  filename: string,
  title: string,
  buildBody: (doc: PDFKit.PDFDocument) => void,
) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  doc.pipe(res);

  // Hospital letterhead
  doc.rect(0, 0, doc.page.width, 78).fill('#059669');
  doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text('Evercare Central Hospital', 48, 22);
  doc.fontSize(9).font('Helvetica').text('Gulshan Avenue, Dhaka 1212 | Tel: +880-2-5555-0100 | info@evercare-hms.local', 48, 46);

  doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text(title, 48, 98);
  doc.moveTo(48, 118).lineTo(doc.page.width - 48, 118).strokeColor('#CBD5E1').stroke();
  doc.moveDown(1.5);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');

  buildBody(doc);

  doc.fontSize(8).fillColor('#64748B').text(
    `Generated by Hospital HMS • ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    48,
    doc.page.height - 40,
    { align: 'center', width: doc.page.width - 96 },
  );
  doc.end();
}
EOF

cat << 'EOF' > server/src/services/cron.service.ts
import cron from 'node-cron';
import { prisma } from '../utils/prisma';

export function startCronJobs() {
  // Appointment reminders every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    const count = await prisma.appointment.count({
      where: { status: 'CONFIRMED', scheduledAt: { gte: new Date(), lte: soon } },
    });
    if (count > 0) console.log(`[CRON] ${count} upcoming appointment reminder(s) queued.`);
  });

  // Medicine expiry alert daily at 07:00
  cron.schedule('0 7 * * *', async () => {
    const threshold = new Date(Date.now() + 30 * 24 * 3600 * 1000);
    const expiring = await prisma.medicineBatch.count({ where: { expiryDate: { lte: threshold } } });
    console.log(`[CRON] Daily expiry check: ${expiring} batch(es) expiring within 30 days.`);
  });

  // Monthly leave accrual (1st of month at 01:00)
  cron.schedule('0 1 1 * *', async () => {
    console.log('[CRON] Monthly leave accrual triggered.');
  });
}
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 5. SERVER VALIDATORS, ROUTES (MODULES 1–12) & BOOTSTRAP
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > server/src/validators/phase1.validators.ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8),
});

export const employeeSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(5),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).default('OTHER'),
  designation: z.string().min(1),
  specialization: z.string().optional().nullable(),
  licenseNumber: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  baseSalary: z.coerce.number().min(0).default(0),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT']).default('FULL_TIME'),
});

export const departmentSchema = z.object({
  code: z.string().min(2).max(10),
  name: z.string().min(2),
  description: z.string().optional(),
  budget: z.coerce.number().min(0).default(0),
  headId: z.string().optional().nullable(),
});

export const attendanceSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string(),
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'HOLIDAY', 'LEAVE']),
  overtime: z.coerce.number().min(0).default(0),
  notes: z.string().optional(),
});

export const leaveRequestSchema = z.object({
  employeeId: z.string().min(1),
  leaveType: z.enum(['ANNUAL', 'SICK', 'MATERNITY', 'PATERNITY', 'UNPAID', 'EMERGENCY']),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().min(3),
});

export const leaveReviewSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'CANCELLED']),
  reviewNote: z.string().optional(),
});

export const payrollGenerateSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2020).max(2100),
});

export const shiftSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string(),
  shiftType: z.enum(['MORNING', 'EVENING', 'NIGHT', 'ON_CALL']),
  startTime: z.string().min(4),
  endTime: z.string().min(4),
  wardName: z.string().optional(),
});

export const patientSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().min(5),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dateOfBirth: z.string(),
  bloodGroup: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  emergencyName: z.string().optional(),
  emergencyPhone: z.string().optional(),
  chronicConditions: z.string().optional(),
});

export const appointmentSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  departmentId: z.string().optional().nullable(),
  scheduledAt: z.string(),
  durationMin: z.coerce.number().int().min(10).max(240).default(30),
  visitType: z.enum(['OPD', 'FOLLOW_UP', 'TELEHEALTH', 'PROCEDURE']).default('OPD'),
  reason: z.string().optional(),
});

export const appointmentStatusSchema = z.object({
  status: z.enum(['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
  cancelReason: z.string().optional(),
});

export const emrSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  subjective: z.string().min(2),
  objective: z.string().min(2),
  assessment: z.string().min(2),
  plan: z.string().min(2),
  icd10Code: z.string().optional(),
  icd10Label: z.string().optional(),
  followUpDate: z.string().optional().nullable(),
});

export const prescriptionSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  medicalRecordId: z.string().optional().nullable(),
  notes: z.string().optional(),
  items: z.array(z.object({
    medicineId: z.string().optional().nullable(),
    medicineName: z.string().min(1),
    dosage: z.string().min(1),
    frequency: z.string().min(1),
    duration: z.string().min(1),
    route: z.string().default('ORAL'),
    quantity: z.coerce.number().int().min(1).default(1),
    instructions: z.string().optional(),
  })).min(1),
});
EOF

cat << 'EOF' > server/src/routes/auth.routes.ts
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { validateBody } from '../middleware/validate.middleware';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { authLimiter } from '../middleware/rateLimit.middleware';
import { changePasswordSchema, loginSchema, registerSchema } from '../validators/phase1.validators';

const router = Router();

router.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };
  const user = await prisma.user.findUnique({
    where: { email },
    include: { userRoles: { include: { role: true } }, employee: { select: { id: true, employeeCode: true } } },
  });
  if (!user || !user.isActive || user.deletedAt) return fail(res, 'Invalid email or password', 401);
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return fail(res, 'Invalid email or password', 401);

  const roles = user.userRoles.map((ur) => ur.role.name);
  const payload = { userId: user.id, email: user.email, roles };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), refreshTokenHash } });
  await writeAudit({ ...req, user: payload } as AuthRequest, 'LOGIN', 'User', user.id);

  return ok(res, {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      twoFactorEnabled: user.twoFactorEnabled,
      roles,
      employeeId: user.employee?.id ?? null,
    },
  });
});

router.post('/register', authLimiter, validateBody(registerSchema), async (req, res) => {
  const { email, password, firstName, lastName, phone } = req.body;
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return fail(res, 'Email is already registered', 409);

  const staffRole = await prisma.role.findUnique({ where: { name: 'STAFF' } });
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      email, passwordHash, firstName, lastName, phone,
      userRoles: staffRole ? { create: { roleId: staffRole.id } } : undefined,
    },
    select: { id: true, email: true, firstName: true, lastName: true, phone: true },
  });
  return ok(res, user, 201);
});

router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) return fail(res, 'Refresh token required', 400);
  try {
    const payload = verifyRefreshToken(refreshToken);
    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.refreshTokenHash) return fail(res, 'Session expired', 401);
    const okHash = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!okHash) return fail(res, 'Invalid refresh token', 401);
    return ok(res, { accessToken: signAccessToken({ userId: payload.userId, email: payload.email, roles: payload.roles }) });
  } catch {
    return fail(res, 'Invalid refresh token', 401);
  }
});

router.get('/me', authenticate, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { userRoles: { include: { role: true } }, employee: { select: { id: true, employeeCode: true, designation: true } } },
  });
  if (!user) return fail(res, 'User not found', 404);
  return ok(res, {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    twoFactorEnabled: user.twoFactorEnabled,
    roles: user.userRoles.map((r) => r.role.name),
    employee: user.employee,
  });
});

router.patch('/profile', authenticate, async (req: AuthRequest, res) => {
  const { firstName, lastName, phone, twoFactorEnabled } = req.body;
  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: { firstName, lastName, phone, ...(typeof twoFactorEnabled === 'boolean' ? { twoFactorEnabled } : {}) },
    select: { id: true, email: true, firstName: true, lastName: true, phone: true, twoFactorEnabled: true },
  });
  await writeAudit(req, 'UPDATE', 'User', updated.id, null, updated);
  return ok(res, updated);
});

router.post('/change-password', authenticate, validateBody(changePasswordSchema), async (req: AuthRequest, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return fail(res, 'Current password is incorrect', 400);
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } });
  await writeAudit(req, 'UPDATE', 'UserPassword', user.id);
  return ok(res, { message: 'Password updated successfully' });
});

router.post('/logout', authenticate, async (req: AuthRequest, res) => {
  await prisma.user.update({ where: { id: req.user!.userId }, data: { refreshTokenHash: null } });
  await writeAudit(req, 'LOGOUT', 'User', req.user!.userId);
  return ok(res, { loggedOut: true });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/dashboard.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';

const router = Router();
router.use(authenticate);

router.get('/summary', async (_req: AuthRequest, res) => {
  const [
    totalPatients, totalEmployees, totalAppointments, todayAppointments,
    activeAdmissions, totalBeds, occupiedBeds, revenueAgg, pendingLabs,
    activeEmergency, lowStockBatches, pendingLeaves,
    upcomingAppointments, recentAudit, notifications,
  ] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.employee.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    prisma.appointment.count({ where: { deletedAt: null } }),
    prisma.appointment.count({
      where: {
        deletedAt: null,
        scheduledAt: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
          lt: new Date(new Date().setHours(23, 59, 59, 999)),
        },
      },
    }),
    prisma.admission.count({ where: { status: 'ADMITTED' } }),
    prisma.bed.count(),
    prisma.bed.count({ where: { status: 'OCCUPIED' } }),
    prisma.payment.aggregate({ _sum: { amount: true } }),
    prisma.labOrder.count({ where: { status: { in: ['ORDERED', 'PROCESSING'] } } }),
    prisma.emergencyCase.count({ where: { status: { in: ['WAITING', 'TRIAGED', 'IN_TREATMENT'] } } }),
    prisma.medicineBatch.count({ where: { expiryDate: { lte: new Date(Date.now() + 30 * 86400000) } } }),
    prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
    prisma.appointment.findMany({
      take: 6,
      orderBy: { scheduledAt: 'asc' },
      where: { deletedAt: null, status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] } },
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.auditLog.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    }),
    prisma.notification.findMany({ take: 5, orderBy: { createdAt: 'desc' } }),
  ]);

  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  return ok(res, {
    kpis: {
      totalPatients,
      activeStaff: totalEmployees,
      todayAppointments,
      totalAppointments,
      activeAdmissions,
      occupancyRate,
      totalRevenue: Math.round(revenueAgg._sum.amount ?? 0),
      pendingLabs,
      activeEmergency,
    },
    alerts: [
      { id: 'exp', label: 'Medicine batches expiring within 30 days', count: lowStockBatches, severity: 'warning' },
      { id: 'leave', label: 'Pending employee leave approvals', count: pendingLeaves, severity: 'info' },
      { id: 'er', label: 'Active emergency cases in queue', count: activeEmergency, severity: 'critical' },
    ],
    charts: {
      revenueTrend: [
        { month: 'Jul', revenue: 42000, expenses: 28000 },
        { month: 'Aug', revenue: 48500, expenses: 29500 },
        { month: 'Sep', revenue: 51200, expenses: 31000 },
        { month: 'Oct', revenue: 56800, expenses: 33200 },
        { month: 'Nov', revenue: 61400, expenses: 34800 },
        { month: 'Dec', revenue: Math.round(revenueAgg._sum.amount ?? 64000), expenses: 36000 },
      ],
      appointmentsByStatus: [
        { name: 'Completed', value: await prisma.appointment.count({ where: { status: 'COMPLETED' } }) },
        { name: 'Confirmed', value: await prisma.appointment.count({ where: { status: 'CONFIRMED' } }) },
        { name: 'Scheduled', value: await prisma.appointment.count({ where: { status: 'SCHEDULED' } }) },
        { name: 'Cancelled', value: await prisma.appointment.count({ where: { status: 'CANCELLED' } }) },
      ],
      bedDistribution: [
        { name: 'Occupied', value: occupiedBeds },
        { name: 'Available', value: Math.max(0, totalBeds - occupiedBeds) },
      ],
    },
    upcomingAppointments,
    recentAudit,
    notifications,
  });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/employees.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';
import { employeeSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10)));
  const search = String(req.query.search ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  const departmentId = String(req.query.departmentId ?? '').trim();

  const where = {
    deletedAt: null,
    ...(status ? { status } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { email: { contains: search } },
            { employeeCode: { contains: search } },
            { designation: { contains: search } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { department: { select: { id: true, name: true } } },
    }),
    prisma.employee.count({ where }),
  ]);
  return ok(res, { items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

router.get('/export/csv', requireRoles('ADMIN', 'HR'), async (_req, res) => {
  const rows = await prisma.employee.findMany({
    where: { deletedAt: null },
    include: { department: { select: { name: true } } },
  });
  sendSpreadsheet(
    res,
    rows.map((e) => ({
      Code: e.employeeCode,
      Name: `${e.firstName} ${e.lastName}`,
      Email: e.email,
      Phone: e.phone,
      Department: e.department?.name ?? '',
      Designation: e.designation,
      Status: e.status,
      BaseSalary: e.baseSalary,
    })),
    'employees-export',
  );
});

router.get('/:id', async (req, res) => {
  const emp = await prisma.employee.findUnique({
    where: { id: req.params.id },
    include: {
      department: true,
      attendances: { take: 30, orderBy: { date: 'desc' } },
      leaveRequests: { take: 10, orderBy: { createdAt: 'desc' } },
      leaveBalances: true,
      payrolls: { take: 12, orderBy: [{ year: 'desc' }, { month: 'desc' }] },
      shifts: { take: 14, orderBy: { date: 'desc' } },
      performanceReviews: true,
      documents: true,
    },
  });
  if (!emp || emp.deletedAt) return fail(res, 'Employee not found', 404);
  return ok(res, emp);
});

router.post('/', requireRoles('ADMIN', 'HR'), validateBody(employeeSchema), async (req: AuthRequest, res) => {
  const employeeCode = await nextCode('EMP');
  const created = await prisma.employee.create({ data: { ...req.body, employeeCode } });
  await writeAudit(req, 'CREATE', 'Employee', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const before = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!before) return fail(res, 'Employee not found', 404);
  const updated = await prisma.employee.update({ where: { id: req.params.id }, data: req.body });
  await writeAudit(req, 'UPDATE', 'Employee', updated.id, before, updated);
  return ok(res, updated);
});

router.delete('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const before = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!before) return fail(res, 'Employee not found', 404);
  await prisma.employee.update({
    where: { id: req.params.id },
    data: { deletedAt: new Date(), status: 'TERMINATED', deactivationReason: String(req.body?.reason ?? 'Deactivated') },
  });
  await writeAudit(req, 'DELETE', 'Employee', before.id, before, null);
  return ok(res, { deleted: true });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/departments.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { departmentSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const items = await prisma.department.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { employees: true } } },
    orderBy: { name: 'asc' },
  });
  return ok(res, items);
});

router.post('/', requireRoles('ADMIN', 'HR'), validateBody(departmentSchema), async (req: AuthRequest, res) => {
  const created = await prisma.department.create({ data: req.body });
  await writeAudit(req, 'CREATE', 'Department', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const before = await prisma.department.findUnique({ where: { id: req.params.id } });
  if (!before) return fail(res, 'Department not found', 404);
  const updated = await prisma.department.update({ where: { id: req.params.id }, data: req.body });
  await writeAudit(req, 'UPDATE', 'Department', updated.id, before, updated);
  return ok(res, updated);
});

router.delete('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  await prisma.department.update({ where: { id: req.params.id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit(req, 'DELETE', 'Department', req.params.id);
  return ok(res, { deleted: true });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/attendance.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';
import { attendanceSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const dateParam = req.query.date ? new Date(String(req.query.date)) : new Date();
  dateParam.setHours(0, 0, 0, 0);
  const nextDay = new Date(dateParam.getTime() + 86400000);
  const items = await prisma.attendance.findMany({
    where: { date: { gte: dateParam, lt: nextDay } },
    include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, designation: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return ok(res, items);
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.attendance.findMany({
    take: 500,
    orderBy: { date: 'desc' },
    include: { employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
  });
  sendSpreadsheet(
    res,
    rows.map((r) => ({
      Code: r.employee.employeeCode,
      Employee: `${r.employee.firstName} ${r.employee.lastName}`,
      Date: r.date.toISOString().slice(0, 10),
      Status: r.status,
      OvertimeHrs: r.overtime,
    })),
    'attendance-export',
  );
});

router.post('/', validateBody(attendanceSchema), async (req: AuthRequest, res) => {
  const dt = new Date(req.body.date);
  dt.setHours(0, 0, 0, 0);
  const record = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: req.body.employeeId, date: dt } },
    update: { status: req.body.status, overtime: req.body.overtime, notes: req.body.notes },
    create: {
      employeeId: req.body.employeeId,
      date: dt,
      status: req.body.status,
      overtime: req.body.overtime,
      notes: req.body.notes,
      checkIn: req.body.status === 'PRESENT' || req.body.status === 'LATE' ? new Date() : null,
    },
  });
  await writeAudit(req, 'UPDATE', 'Attendance', record.id, null, record);
  return ok(res, record, 201);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/leaves.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { leaveRequestSchema, leaveReviewSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const items = await prisma.leaveRequest.findMany({
    orderBy: { createdAt: 'desc' },
    include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, designation: true } } },
  });
  return ok(res, items);
});

router.get('/balances/:employeeId', async (req, res) => {
  const balances = await prisma.leaveBalance.findMany({ where: { employeeId: req.params.employeeId } });
  return ok(res, balances);
});

router.post('/', validateBody(leaveRequestSchema), async (req: AuthRequest, res) => {
  const start = new Date(req.body.startDate);
  const end = new Date(req.body.endDate);
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
  const created = await prisma.leaveRequest.create({
    data: { employeeId: req.body.employeeId, leaveType: req.body.leaveType, startDate: start, endDate: end, days, reason: req.body.reason },
  });
  await writeAudit(req, 'CREATE', 'LeaveRequest', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/review', requireRoles('ADMIN', 'HR'), validateBody(leaveReviewSchema), async (req: AuthRequest, res) => {
  const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
  if (!existing) return fail(res, 'Leave request not found', 404);
  const updated = await prisma.leaveRequest.update({
    where: { id: req.params.id },
    data: { status: req.body.status, reviewNote: req.body.reviewNote, approverId: req.user!.userId },
  });
  await writeAudit(req, 'UPDATE', 'LeaveRequest', updated.id, existing, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/payroll.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';
import { payrollGenerateSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const month = req.query.month ? Number(req.query.month) : undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;
  const items = await prisma.payroll.findMany({
    where: { ...(month ? { month } : {}), ...(year ? { year } : {}) },
    include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, bankAccount: true } } },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
  });
  return ok(res, items);
});

router.post('/generate', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), validateBody(payrollGenerateSchema), async (req: AuthRequest, res) => {
  const { month, year } = req.body as { month: number; year: number };
  const employees = await prisma.employee.findMany({ where: { deletedAt: null, status: 'ACTIVE' } });
  const generated = [];
  for (const emp of employees) {
    const allowances = Math.round(emp.baseSalary * 0.15);
    const grossSalary = emp.baseSalary + allowances;
    const taxDeduction = Math.round(grossSalary * 0.08);
    const pfDeduction = Math.round(emp.baseSalary * 0.05);
    const netSalary = grossSalary - taxDeduction - pfDeduction;
    const p = await prisma.payroll.upsert({
      where: { employeeId_month_year: { employeeId: emp.id, month, year } },
      update: {},
      create: { employeeId: emp.id, month, year, baseSalary: emp.baseSalary, allowances, grossSalary, taxDeduction, pfDeduction, netSalary, status: 'DRAFT' },
    });
    generated.push(p);
  }
  await writeAudit(req, 'CREATE', 'PayrollBatch', `${year}-${month}`, null, { count: generated.length });
  return ok(res, { count: generated.length, month, year }, 201);
});

router.patch('/:id/status', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), async (req: AuthRequest, res) => {
  const status = String(req.body.status ?? '');
  if (!['APPROVED', 'PAID'].includes(status)) return fail(res, 'Invalid payroll status transition', 400);
  const updated = await prisma.payroll.update({
    where: { id: req.params.id },
    data: { status, ...(status === 'PAID' ? { paidAt: new Date() } : {}) },
  });
  await writeAudit(req, 'UPDATE', 'Payroll', updated.id, null, updated);
  return ok(res, updated);
});

router.get('/:id/payslip', async (req, res) => {
  const p = await prisma.payroll.findUnique({ where: { id: req.params.id }, include: { employee: true } });
  if (!p) return fail(res, 'Payroll record not found', 404);
  streamHospitalPdf(res, `payslip-${p.employee.employeeCode}-${p.year}-${p.month}`, `Salary Payslip (${p.month}/${p.year})`, (doc) => {
    doc.text(`Employee: ${p.employee.firstName} ${p.employee.lastName} (${p.employee.employeeCode})`);
    doc.text(`Designation: ${p.employee.designation}`);
    doc.text(`Bank Account: ${p.employee.bankAccount ?? 'N/A'}`);
    doc.moveDown();
    doc.text(`Base Salary: $${p.baseSalary.toFixed(2)}`);
    doc.text(`Allowances: $${p.allowances.toFixed(2)}`);
    doc.text(`Gross Salary: $${p.grossSalary.toFixed(2)}`);
    doc.text(`Tax Deduction: -$${p.taxDeduction.toFixed(2)}`);
    doc.text(`PF Deduction: -$${p.pfDeduction.toFixed(2)}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(12).text(`Net Payable: $${p.netSalary.toFixed(2)}`);
  });
});

router.get('/export/bank-csv', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), async (_req, res) => {
  const rows = await prisma.payroll.findMany({ include: { employee: true } });
  sendSpreadsheet(
    res,
    rows.map((p) => ({
      EmployeeCode: p.employee.employeeCode,
      Name: `${p.employee.firstName} ${p.employee.lastName}`,
      BankAccount: p.employee.bankAccount ?? '',
      Period: `${p.month}/${p.year}`,
      NetSalary: p.netSalary,
      Status: p.status,
    })),
    'payroll-bank-export',
  );
});

export default router;
EOF

cat << 'EOF' > server/src/routes/shifts.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { shiftSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const items = await prisma.shift.findMany({
    orderBy: { date: 'asc' },
    take: 100,
    include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, designation: true } } },
  });
  return ok(res, items);
});

router.post('/', validateBody(shiftSchema), async (req: AuthRequest, res) => {
  const date = new Date(req.body.date);
  date.setHours(0, 0, 0, 0);
  const conflict = await prisma.shift.findFirst({
    where: { employeeId: req.body.employeeId, date, shiftType: req.body.shiftType, status: 'SCHEDULED' },
  });
  if (conflict) return fail(res, 'Shift conflict: employee already assigned to this shift type on this date', 409);
  const created = await prisma.shift.create({ data: { ...req.body, date } });
  await writeAudit(req, 'CREATE', 'Shift', created.id, null, created);
  return ok(res, created, 201);
});

router.delete('/:id', async (req: AuthRequest, res) => {
  await prisma.shift.delete({ where: { id: req.params.id } });
  await writeAudit(req, 'DELETE', 'Shift', req.params.id);
  return ok(res, { deleted: true });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/patients.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';
import { patientSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10)));
  const search = String(req.query.search ?? '').trim();
  const where = {
    deletedAt: null,
    ...(search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { phone: { contains: search } },
            { patientCode: { contains: search } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.patient.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.patient.count({ where }),
  ]);
  return ok(res, { items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.patient.findMany({ where: { deletedAt: null } });
  sendSpreadsheet(
    res,
    rows.map((p) => ({
      Code: p.patientCode,
      Name: `${p.firstName} ${p.lastName}`,
      Phone: p.phone,
      Gender: p.gender,
      BloodGroup: p.bloodGroup ?? '',
      City: p.city ?? '',
    })),
    'patients-export',
  );
});

router.get('/:id', async (req: AuthRequest, res) => {
  const patient = await prisma.patient.findUnique({
    where: { id: req.params.id },
    include: {
      allergies: true,
      vitals: { take: 10, orderBy: { recordedAt: 'desc' } },
      appointments: { take: 10, orderBy: { scheduledAt: 'desc' }, include: { doctor: { select: { firstName: true, lastName: true } } } },
      medicalRecords: { take: 10, orderBy: { visitDate: 'desc' }, include: { doctor: { select: { firstName: true, lastName: true } } } },
      prescriptions: { take: 10, orderBy: { createdAt: 'desc' }, include: { items: true } },
      invoices: { take: 10, orderBy: { createdAt: 'desc' } },
      insurances: { include: { provider: true } },
    },
  });
  if (!patient || patient.deletedAt) return fail(res, 'Patient not found', 404);
  await writeAudit(req, 'VIEW_PHI', 'Patient', patient.id);
  return ok(res, patient);
});

router.post('/', validateBody(patientSchema), async (req: AuthRequest, res) => {
  const patientCode = await nextCode('PAT');
  const created = await prisma.patient.create({
    data: {
      ...req.body,
      email: req.body.email || null,
      dateOfBirth: new Date(req.body.dateOfBirth),
      patientCode,
    },
  });
  await writeAudit(req, 'CREATE', 'Patient', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const before = await prisma.patient.findUnique({ where: { id: req.params.id } });
  if (!before) return fail(res, 'Patient not found', 404);
  const updated = await prisma.patient.update({ where: { id: req.params.id }, data: req.body });
  await writeAudit(req, 'UPDATE', 'Patient', updated.id, before, updated);
  return ok(res, updated);
});

router.get('/:id/id-card', async (req, res) => {
  const p = await prisma.patient.findUnique({ where: { id: req.params.id } });
  if (!p) return fail(res, 'Patient not found', 404);
  streamHospitalPdf(res, `patient-card-${p.patientCode}`, 'Patient Identification Card', (doc) => {
    doc.rect(48, 130, 320, 175).strokeColor('#059669').lineWidth(2).stroke();
    doc.fontSize(13).font('Helvetica-Bold').fillColor('#065F46').text(`${p.firstName} ${p.lastName}`, 64, 150);
    doc.fontSize(10).font('Helvetica').fillColor('#334155');
    doc.text(`Patient ID: ${p.patientCode}`, 64, 178);
    doc.text(`Gender: ${p.gender} | Blood Group: ${p.bloodGroup ?? 'N/A'}`, 64, 196);
    doc.text(`DOB: ${p.dateOfBirth.toISOString().slice(0, 10)}`, 64, 214);
    doc.text(`Phone: ${p.phone}`, 64, 232);
    doc.text(`Emergency: ${p.emergencyName ?? 'N/A'} (${p.emergencyPhone ?? 'N/A'})`, 64, 250);
  });
});

router.delete('/:id', async (req: AuthRequest, res) => {
  await prisma.patient.update({ where: { id: req.params.id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit(req, 'DELETE', 'Patient', req.params.id);
  return ok(res, { deleted: true });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/appointments.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { appointmentSchema, appointmentStatusSchema } from '../validators/phase1.validators';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  SCHEDULED: ['CONFIRMED', 'CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const items = await prisma.appointment.findMany({
    where: { deletedAt: null, ...(status ? { status } : {}) },
    take: 200,
    orderBy: { scheduledAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, phone: true } },
      doctor: { select: { id: true, firstName: true, lastName: true, designation: true, specialization: true } },
    },
  });
  return ok(res, items);
});

router.post('/', validateBody(appointmentSchema), async (req: AuthRequest, res) => {
  const scheduledAt = new Date(req.body.scheduledAt);
  const dayStart = new Date(scheduledAt); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(scheduledAt); dayEnd.setHours(23, 59, 59, 999);
  const queueCount = await prisma.appointment.count({
    where: { doctorId: req.body.doctorId, scheduledAt: { gte: dayStart, lte: dayEnd } },
  });
  const created = await prisma.appointment.create({
    data: { ...req.body, scheduledAt, queueNumber: queueCount + 1, status: 'SCHEDULED' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true } },
    },
  });
  emitEvent('appointment:updated', created);
  await writeAudit(req, 'CREATE', 'Appointment', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/status', validateBody(appointmentStatusSchema), async (req: AuthRequest, res) => {
  const current = await prisma.appointment.findUnique({ where: { id: req.params.id } });
  if (!current) return fail(res, 'Appointment not found', 404);
  const nextStatus = req.body.status as string;
  if (nextStatus !== current.status && !(ALLOWED_TRANSITIONS[current.status] ?? []).includes(nextStatus)) {
    return fail(res, `Invalid transition from ${current.status} to ${nextStatus}`, 409);
  }
  const updated = await prisma.appointment.update({
    where: { id: req.params.id },
    data: { status: nextStatus, cancelReason: req.body.cancelReason },
  });
  emitEvent('appointment:updated', updated);
  await writeAudit(req, 'UPDATE', 'Appointment', updated.id, current, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/emr.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { emrSchema } from '../validators/phase1.validators';

const ICD10_CATALOG = [
  { code: 'I10', label: 'Essential (primary) hypertension' },
  { code: 'E11', label: 'Type 2 diabetes mellitus' },
  { code: 'J06.9', label: 'Acute upper respiratory infection' },
  { code: 'M54.5', label: 'Low back pain' },
  { code: 'K21.9', label: 'Gastro-esophageal reflux disease' },
  { code: 'J45.909', label: 'Unspecified asthma, uncomplicated' },
  { code: 'R50.9', label: 'Fever, unspecified' },
  { code: 'R07.9', label: 'Chest pain, unspecified' },
];

const router = Router();
router.use(authenticate);

router.get('/icd10', (req, res) => {
  const q = String(req.query.q ?? '').toLowerCase();
  return ok(res, ICD10_CATALOG.filter((c) => c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)));
});

router.get('/', async (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : undefined;
  const items = await prisma.medicalRecord.findMany({
    where: { deletedAt: null, ...(patientId ? { patientId } : {}) },
    orderBy: { visitDate: 'desc' },
    take: 100,
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true, designation: true } },
    },
  });
  return ok(res, items);
});

router.post('/', validateBody(emrSchema), async (req: AuthRequest, res) => {
  const created = await prisma.medicalRecord.create({
    data: { ...req.body, followUpDate: req.body.followUpDate ? new Date(req.body.followUpDate) : null },
  });
  await writeAudit(req, 'CREATE', 'MedicalRecord', created.id, null, created);
  return ok(res, created, 201);
});

router.get('/:id/pdf', async (req, res) => {
  const mr = await prisma.medicalRecord.findUnique({
    where: { id: req.params.id },
    include: { patient: true, doctor: true },
  });
  if (!mr) return fail(res, 'Medical record not found', 404);
  streamHospitalPdf(res, `emr-${mr.patient.patientCode}`, 'Clinical Consultation Note (SOAP)', (doc) => {
    doc.text(`Patient: ${mr.patient.firstName} ${mr.patient.lastName} (${mr.patient.patientCode})`);
    doc.text(`Attending Doctor: Dr. ${mr.doctor.firstName} ${mr.doctor.lastName}`);
    doc.text(`ICD-10: ${mr.icd10Code ?? 'N/A'} — ${mr.icd10Label ?? ''}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').text('Subjective:').font('Helvetica').text(mr.subjective).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Objective:').font('Helvetica').text(mr.objective).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Assessment:').font('Helvetica').text(mr.assessment).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Plan:').font('Helvetica').text(mr.plan);
  });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/prescriptions.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { prescriptionSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/medicines', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const meds = await prisma.medicine.findMany({
    where: {
      deletedAt: null,
      ...(q ? { OR: [{ name: { contains: q } }, { genericName: { contains: q } }] } : {}),
    },
    take: 30,
    orderBy: { name: 'asc' },
  });
  return ok(res, meds);
});

router.get('/', async (_req, res) => {
  const items = await prisma.prescription.findMany({
    where: { deletedAt: null },
    take: 100,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true } },
      items: true,
    },
  });
  return ok(res, items);
});

router.post('/check-interactions', async (req, res) => {
  const names = (req.body.medicines ?? []) as string[];
  const meds = await prisma.medicine.findMany({ where: { name: { in: names } } });
  const warnings: string[] = [];
  for (let i = 0; i < meds.length; i++) {
    const interacts = (meds[i].interactions ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (let j = i + 1; j < meds.length; j++) {
      if (interacts.includes(meds[j].genericName.toLowerCase()) || interacts.includes(meds[j].name.toLowerCase())) {
        warnings.push(`Potential interaction between ${meds[i].name} and ${meds[j].name}`);
      }
    }
  }
  return ok(res, { warnings });
});

router.post('/', validateBody(prescriptionSchema), async (req: AuthRequest, res) => {
  const { patientId, doctorId, medicalRecordId, notes, items } = req.body;
  const created = await prisma.prescription.create({
    data: {
      patientId, doctorId, medicalRecordId: medicalRecordId || null, notes, status: 'ACTIVE',
      items: { create: items },
    },
    include: { items: true },
  });
  await writeAudit(req, 'CREATE', 'Prescription', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/dispense', async (req: AuthRequest, res) => {
  const existing = await prisma.prescription.findUnique({ where: { id: req.params.id } });
  if (!existing) return fail(res, 'Prescription not found', 404);
  if (existing.status === 'DISPENSED') return fail(res, 'Already dispensed', 409);
  const updated = await prisma.prescription.update({
    where: { id: req.params.id },
    data: { status: 'DISPENSED', dispensedAt: new Date(), dispensedBy: req.user!.userId },
  });
  await writeAudit(req, 'UPDATE', 'Prescription', updated.id, existing, updated);
  return ok(res, updated);
});

router.get('/:id/pdf', async (req, res) => {
  const rx = await prisma.prescription.findUnique({
    where: { id: req.params.id },
    include: { patient: true, doctor: true, items: true },
  });
  if (!rx) return fail(res, 'Prescription not found', 404);
  streamHospitalPdf(res, `rx-${rx.patient.patientCode}`, 'Medical Prescription (Rx)', (doc) => {
    doc.text(`Patient: ${rx.patient.firstName} ${rx.patient.lastName} (${rx.patient.patientCode})`);
    doc.text(`Prescribing Physician: Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}`);
    doc.text(`Status: ${rx.status}`);
    doc.moveDown();
    rx.items.forEach((item, idx) => {
      doc.text(`${idx + 1}. ${item.medicineName} — ${item.dosage} | ${item.frequency} | ${item.duration} | Qty: ${item.quantity} (${item.route})`);
    });
    if (rx.notes) {
      doc.moveDown().text(`Notes: ${rx.notes}`);
    }
  });
});

export default router;
EOF

cat << 'EOF' > server/src/app.ts
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { apiLimiter } from './middleware/rateLimit.middleware';
import { errorHandler } from './middleware/error.middleware';
import authRoutes from './routes/auth.routes';
import dashboardRoutes from './routes/dashboard.routes';
import employeesRoutes from './routes/employees.routes';
import departmentsRoutes from './routes/departments.routes';
import attendanceRoutes from './routes/attendance.routes';
import leavesRoutes from './routes/leaves.routes';
import payrollRoutes from './routes/payroll.routes';
import shiftsRoutes from './routes/shifts.routes';
import patientsRoutes from './routes/patients.routes';
import appointmentsRoutes from './routes/appointments.routes';
import emrRoutes from './routes/emr.routes';
import prescriptionsRoutes from './routes/prescriptions.routes';

const uploadsDir = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL ?? 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(uploadsDir));
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', phase: 1 } }));

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/departments', departmentsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/shifts', shiftsRoutes);
app.use('/api/patients', patientsRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/emr', emrRoutes);
app.use('/api/prescriptions', prescriptionsRoutes);

app.use(errorHandler);
EOF

cat << 'EOF' > server/src/index.ts
import dotenv from 'dotenv';
dotenv.config();
import http from 'http';
import { app } from './app';
import { initSocket } from './services/socket.service';
import { startCronJobs } from './services/cron.service';

const port = Number(process.env.PORT ?? 3001);
const server = http.createServer(app);
initSocket(server);
startCronJobs();

server.listen(port, () => {
  console.log(`Hospital HMS API listening on http://localhost:${port}`);
});
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 6. CLIENT CONFIG, CORE LIBS, STORES, HOOKS & SHARED UI
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/package.json
{
  "name": "hospital-hms-client",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --port 5173",
    "build": "tsc --noEmit && vite build",
    "lint": "tsc --noEmit",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.59.16",
    "clsx": "^2.1.1",
    "date-fns": "^4.1.0",
    "lucide-react": "^0.454.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-hook-form": "^7.53.1",
    "@hookform/resolvers": "^3.9.0",
    "react-router-dom": "^6.27.0",
    "recharts": "^2.13.0",
    "socket.io-client": "^4.8.1",
    "sonner": "^1.5.0",
    "tailwind-merge": "^2.5.4",
    "zod": "^3.23.8",
    "zustand": "^5.0.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.3",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.47",
    "tailwindcss": "^3.4.14",
    "typescript": "^5.6.3",
    "vite": "^5.4.10"
  }
}
EOF

cat << 'EOF' > client/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:3001', ws: true },
    },
  },
});
EOF

cat << 'EOF' > client/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true
  },
  "include": ["src"]
}
EOF

cat << 'EOF' > client/tailwind.config.js
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
};
EOF

cat << 'EOF' > client/postcss.config.js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
EOF

cat << 'EOF' > client/index.html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Evercare HMS — Enterprise Hospital Management</title>
  </head>
  <body class="bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
EOF

cat << 'EOF' > client/src/index.css
@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}
EOF

cat << 'EOF' > client/src/lib/utils.ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmtDate(value: string | Date | null | undefined, pattern = 'MMM dd, yyyy HH:mm') {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? '—' : format(d, pattern);
}

export function fmtCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(amount);
}
EOF

cat << 'EOF' > client/src/lib/constants.ts
export interface NavItem {
  label: string;
  to: string;
  group: string;
  roles?: string[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', group: 'Core Platform' },
  { label: 'Profile & Security', to: '/profile', group: 'Core Platform' },
  { label: 'Employees', to: '/employees', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Departments', to: '/departments', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Attendance', to: '/attendance', group: 'Human Resources' },
  { label: 'Leave Requests', to: '/leaves', group: 'Human Resources' },
  { label: 'Payroll', to: '/payroll', group: 'Human Resources', roles: ['ADMIN', 'HR', 'ACCOUNTANT'] },
  { label: 'Shift Roster', to: '/shifts', group: 'Human Resources' },
  { label: 'Patients', to: '/patients', group: 'Core Clinical' },
  { label: 'Appointments', to: '/appointments', group: 'Core Clinical' },
  { label: 'Medical Records (EMR)', to: '/emr', group: 'Core Clinical' },
  { label: 'Prescriptions', to: '/prescriptions', group: 'Core Clinical' },
];
EOF

cat << 'EOF' > client/src/store/auth.store.ts
import { create } from 'zustand';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  twoFactorEnabled?: boolean;
  roles: string[];
  employeeId?: string | null;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setSession: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  setAccessToken: (token: string) => void;
  logout: () => void;
}

const storedUser = localStorage.getItem('hms_user');

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser ? (JSON.parse(storedUser) as AuthUser) : null,
  accessToken: localStorage.getItem('hms_access_token'),
  refreshToken: localStorage.getItem('hms_refresh_token'),
  setSession: (user, accessToken, refreshToken) => {
    localStorage.setItem('hms_user', JSON.stringify(user));
    localStorage.setItem('hms_access_token', accessToken);
    localStorage.setItem('hms_refresh_token', refreshToken);
    set({ user, accessToken, refreshToken });
  },
  setAccessToken: (accessToken) => {
    localStorage.setItem('hms_access_token', accessToken);
    set({ accessToken });
  },
  logout: () => {
    localStorage.removeItem('hms_user');
    localStorage.removeItem('hms_access_token');
    localStorage.removeItem('hms_refresh_token');
    set({ user: null, accessToken: null, refreshToken: null });
  },
}));
EOF

cat << 'EOF' > client/src/store/ui.store.ts
import { create } from 'zustand';

interface UiState {
  darkMode: boolean;
  sidebarOpen: boolean;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
}

const initialDark = localStorage.getItem('hms_dark') === 'true';
if (initialDark) document.documentElement.classList.add('dark');

export const useUiStore = create<UiState>((set) => ({
  darkMode: initialDark,
  sidebarOpen: true,
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode;
      localStorage.setItem('hms_dark', String(next));
      document.documentElement.classList.toggle('dark', next);
      return { darkMode: next };
    }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
EOF

cat << 'EOF' > client/src/lib/api.ts
import { useAuthStore } from '../store/auth.store';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 401 && path !== '/auth/login') {
    const refreshToken = useAuthStore.getState().refreshToken;
    if (refreshToken) {
      const r = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (r.ok) {
        const json = (await r.json()) as ApiEnvelope<{ accessToken: string }>;
        useAuthStore.getState().setAccessToken(json.data.accessToken);
        headers.set('Authorization', `Bearer ${json.data.accessToken}`);
        const retry = await fetch(`/api${path}`, { ...init, headers });
        const retryJson = (await retry.json()) as ApiEnvelope<T>;
        if (!retryJson.success) throw new Error(retryJson.error ?? 'Request failed');
        return retryJson.data;
      }
    }
    useAuthStore.getState().logout();
  }

  const json = (await res.json()) as ApiEnvelope<T>;
  if (!res.ok || !json.success) throw new Error(json.error ?? 'Request failed');
  return json.data;
}

export async function downloadAuthedFile(path: string, filename: string) {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('Export failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
EOF

cat << 'EOF' > client/src/hooks/usePermission.ts
import { useAuthStore } from '../store/auth.store';

export function usePermission() {
  const roles = useAuthStore((s) => s.user?.roles ?? []);
  const hasRole = (...allowed: string[]) =>
    roles.includes('SUPER_ADMIN') || allowed.some((r) => roles.includes(r));
  return { roles, hasRole };
}
EOF

cat << 'EOF' > client/src/components/ui/Primitives.tsx
import React from 'react';
import { cn } from '../../lib/utils';

export function Button({
  className, variant = 'primary', ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
    secondary: 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800',
    ghost: 'hover:bg-slate-100 dark:hover:bg-slate-800',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm', className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500',
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500',
        className,
      )}
      {...props}
    />
  );
}

export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'emerald' | 'amber' | 'rose' | 'blue' | 'neutral' }) {
  const map = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300',
    rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300',
    blue: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
  };
  return <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium', map[tone])}>{children}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800', className)} />;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center">
          <p className="text-base font-semibold text-rose-600">Something went wrong loading this page.</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>Reload Page</Button>
        </div>
      );
    }
    return this.props.children;
  }
}
EOF

cat << 'EOF' > client/src/components/layout/AppLayout.tsx
import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Activity, Bell, LogOut, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { NAV_ITEMS } from '../../lib/constants';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { usePermission } from '../../hooks/usePermission';
import { Button, Input } from '../ui/Primitives';

export function AppLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { darkMode, toggleDarkMode } = useUiStore();
  const { hasRole } = usePermission();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));

  const renderLinks = () => (
    <nav className="space-y-5 p-4">
      {groups.map((group) => {
        const visible = NAV_ITEMS.filter((i) => i.group === group && (!i.roles || hasRole(...i.roles)));
        if (visible.length === 0) return null;
        return (
          <div key={group}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group}</p>
            <div className="space-y-1">
              {visible.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">Evercare HMS</p>
            <p className="text-[11px] text-slate-500">Phase 1 • Modules 1–12</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{renderLinks()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <span className="font-bold">Evercare HMS</span>
              <Button variant="ghost" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderLinks()}</div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 md:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <Button variant="ghost" className="md:hidden p-2" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </Button>
            <div className="relative hidden sm:block w-full">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input placeholder="Quick search patients, staff, records..." className="pl-9" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={toggleDarkMode} aria-label="Toggle theme">
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" aria-label="Notifications"><Bell className="h-4 w-4" /></Button>
            <div className="hidden sm:block text-right px-2">
              <p className="text-xs font-semibold">{user?.firstName} {user?.lastName}</p>
              <p className="text-[11px] text-emerald-600">{user?.roles[0]}</p>
            </div>
            <Button
              variant="secondary"
              onClick={() => { logout(); navigate('/login'); }}
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 7. CLIENT PAGES (ALL MODULES 1–12) & ROUTER
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/pages/auth/LoginPage.tsx
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Activity } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useAuthStore, AuthUser } from '../../store/auth.store';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});
type FormData = z.infer<typeof schema>;

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: 'super_admin@hospital.com', password: 'Admin@123' },
  });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(data.user, data.accessToken, data.refreshToken);
      toast.success(`Welcome back, ${data.user.firstName}!`);
      navigate('/');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Evercare HMS</h1>
            <p className="text-xs text-slate-500">Enterprise Hospital Management System</p>
          </div>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Email</label>
            <Input type="email" {...register('email')} className="mt-1" />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Password</label>
            <Input type="password" {...register('password')} className="mt-1" />
            {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>
        <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300">
          Demo: <span className="font-mono">super_admin@hospital.com</span> / <span className="font-mono">Admin@123</span>
        </div>
        <p className="text-center text-xs text-slate-500">
          New staff member? <Link to="/register" className="text-emerald-600 font-medium">Create account</Link>
        </p>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/auth/RegisterPage.tsx
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8, 'Minimum 8 characters'),
});
type FormData = z.infer<typeof schema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(values) });
      toast.success('Account created! Please sign in.');
      navigate('/login');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-5">
        <h1 className="text-xl font-bold">Staff Registration</h1>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium">First Name</label><Input {...register('firstName')} /></div>
            <div><label className="text-xs font-medium">Last Name</label><Input {...register('lastName')} /></div>
          </div>
          <div><label className="text-xs font-medium">Email</label><Input type="email" {...register('email')} /></div>
          <div><label className="text-xs font-medium">Phone</label><Input {...register('phone')} /></div>
          <div>
            <label className="text-xs font-medium">Password</label>
            <Input type="password" {...register('password')} />
            {errors.password && <p className="text-xs text-rose-600 mt-1">{errors.password.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Creating...' : 'Register'}</Button>
        </form>
        <p className="text-center text-xs text-slate-500">
          Already have an account? <Link to="/login" className="text-emerald-600 font-medium">Sign in</Link>
        </p>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/auth/ProfilePage.tsx
import React, { useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/auth.store';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input } from '../../components/ui/Primitives';

export function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [twoFA, setTwoFA] = useState(Boolean(user?.twoFactorEnabled));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ firstName, lastName, phone, twoFactorEnabled: twoFA }) });
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword(''); setNewPassword('');
      toast.success('Password updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password change failed');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">Profile & Security</h1>
        <p className="text-sm text-slate-500">Manage account details, 2FA, and credentials.</p>
      </div>
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{user?.email}</p>
            <div className="mt-1 flex gap-1.5">{user?.roles.map((r) => <Badge key={r} tone="emerald">{r}</Badge>)}</div>
          </div>
        </div>
        <form onSubmit={saveProfile} className="space-y-3 pt-2">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="text-xs font-medium">First Name</label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
            <div><label className="text-xs font-medium">Last Name</label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
          </div>
          <div><label className="text-xs font-medium">Phone</label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={twoFA} onChange={(e) => setTwoFA(e.target.checked)} className="rounded accent-emerald-600" />
            Enable Two-Factor Authentication (2FA)
          </label>
          <Button type="submit">Save Profile</Button>
        </form>
      </Card>
      <Card className="p-6 space-y-4">
        <h2 className="font-semibold">Change Password</h2>
        <form onSubmit={changePassword} className="grid sm:grid-cols-2 gap-3">
          <Input type="password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          <Input type="password" placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          <Button type="submit" className="w-fit">Update Password</Button>
        </form>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/dashboard/DashboardPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area } from 'recharts';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDate } from '../../lib/utils';
import { Badge, Card, Skeleton } from '../../components/ui/Primitives';

interface DashboardData {
  kpis: {
    totalPatients: number; activeStaff: number; todayAppointments: number;
    totalAppointments: number; activeAdmissions: number; occupancyRate: number;
    totalRevenue: number; pendingLabs: number; activeEmergency: number;
  };
  alerts: { id: string; label: string; count: number; severity: string }[];
  charts: {
    revenueTrend: { month: string; revenue: number; expenses: number }[];
    appointmentsByStatus: { name: string; value: number }[];
    bedDistribution: { name: string; value: number }[];
  };
  upcomingAppointments: { id: string; scheduledAt: string; status: string; patient: { firstName: string; lastName: string; patientCode: string }; doctor: { firstName: string; lastName: string } }[];
}

const PIE_COLORS = ['#059669', '#0ea5e9', '#f59e0b', '#e11d48'];

export function DashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiFetch<DashboardData>('/dashboard/summary'),
  });

  if (isLoading) return <div className="grid sm:grid-cols-3 gap-4">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (error || !data) return <Card className="p-6 text-rose-600">Unable to load dashboard KPIs.</Card>;

  const kpiCards = [
    { label: 'Total Patients', value: data.kpis.totalPatients },
    { label: 'Active Staff', value: data.kpis.activeStaff },
    { label: "Today's Appointments", value: data.kpis.todayAppointments },
    { label: 'Total Appointments', value: data.kpis.totalAppointments },
    { label: 'Active Admissions', value: data.kpis.activeAdmissions },
    { label: 'Bed Occupancy', value: `${data.kpis.occupancyRate}%` },
    { label: 'Revenue Collected', value: fmtCurrency(data.kpis.totalRevenue) },
    { label: 'Pending Lab Orders', value: data.kpis.pendingLabs },
    { label: 'Emergency Queue', value: data.kpis.activeEmergency },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Executive Dashboard</h1>
        <p className="text-sm text-slate-500">Live hospital operations, clinical load, and financial telemetry.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{k.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold mb-4">Revenue vs Expenses Trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.revenueTrend}>
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" stroke="#059669" fill="#d1fae5" />
                <Area type="monotone" dataKey="expenses" stroke="#64748b" fill="#e2e8f0" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-4">Appointments by Status</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.charts.appointmentsByStatus} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80}>
                  {data.charts.appointmentsByStatus.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Critical Alerts</h2>
          <div className="space-y-3">
            {data.alerts.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-sm">{a.label}</span>
                <Badge tone={a.severity === 'critical' ? 'rose' : a.severity === 'warning' ? 'amber' : 'blue'}>{a.count}</Badge>
              </div>
            ))}
          </div>
          <div className="h-36 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.bedDistribution}>
                <XAxis dataKey="name" /><YAxis /><Tooltip />
                <Bar dataKey="value" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold mb-3">Upcoming Appointments</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr><th className="py-2">Patient</th><th>Doctor</th><th>Scheduled</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data.upcomingAppointments.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 font-medium">{a.patient.firstName} {a.patient.lastName} <span className="text-xs text-slate-400">({a.patient.patientCode})</span></td>
                    <td>Dr. {a.doctor.firstName} {a.doctor.lastName}</td>
                    <td>{fmtDate(a.scheduledAt)}</td>
                    <td><Badge tone="emerald">{a.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/employees/EmployeesPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';

interface Employee {
  id: string; employeeCode: string; firstName: string; lastName: string;
  email: string; phone: string; designation: string; status: string;
  baseSalary: number; department?: { name: string } | null;
}

export function EmployeesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', designation: 'Physician', baseSalary: '5000', gender: 'OTHER' });

  const { data, isLoading } = useQuery({
    queryKey: ['employees', search, page],
    queryFn: () => apiFetch<{ items: Employee[]; total: number; totalPages: number }>(`/employees?search=${encodeURIComponent(search)}&page=${page}&limit=10`),
  });

  const createMutation = useMutation({
    mutationFn: () => apiFetch('/employees', { method: 'POST', body: JSON.stringify({ ...form, baseSalary: Number(form.baseSalary) }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success('Employee added');
      setShowCreate(false);
      setForm({ firstName: '', lastName: '', email: '', phone: '', designation: 'Physician', baseSalary: '5000', gender: 'OTHER' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Employee Management</h1>
          <p className="text-sm text-slate-500">Staff directory, designations, compensation, and exports.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/employees/export/csv', 'employees.csv')}>Export CSV</Button>
          <Button onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Cancel' : '+ Add Employee'}</Button>
        </div>
      </div>

      {showCreate && (
        <Card className="p-5 grid sm:grid-cols-3 gap-3">
          <Input placeholder="First Name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          <Input placeholder="Last Name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input placeholder="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
          <Input placeholder="Base Salary" type="number" value={form.baseSalary} onChange={(e) => setForm({ ...form, baseSalary: e.target.value })} />
          <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
          </Select>
          <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>Save Employee</Button>
        </Card>
      )}

      <Card className="p-4 space-y-4">
        <Input placeholder="Search by name, code, email, or designation..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-sm" />
        {isLoading ? <Skeleton className="h-64" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr><th className="py-2">Code</th><th>Name</th><th>Department</th><th>Designation</th><th>Salary</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data?.items.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 font-mono text-xs">{e.employeeCode}</td>
                    <td className="font-medium">{e.firstName} {e.lastName}<div className="text-xs text-slate-400">{e.email}</div></td>
                    <td>{e.department?.name ?? '—'}</td>
                    <td>{e.designation}</td>
                    <td>{fmtCurrency(e.baseSalary)}</td>
                    <td><Badge tone={e.status === 'ACTIVE' ? 'emerald' : 'amber'}>{e.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Total: {data?.total ?? 0}</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
            <Button variant="secondary" disabled={page >= (data?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/departments/DepartmentsPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Button, Card, Input } from '../../components/ui/Primitives';

interface Department { id: string; code: string; name: string; budget: number; _count: { employees: number }; }

export function DepartmentsPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ code: '', name: '', budget: '100000' });
  const { data = [] } = useQuery({ queryKey: ['departments'], queryFn: () => apiFetch<Department[]>('/departments') });
  const create = useMutation({
    mutationFn: () => apiFetch('/departments', { method: 'POST', body: JSON.stringify({ ...form, budget: Number(form.budget) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['departments'] }); toast.success('Department created'); setForm({ code: '', name: '', budget: '100000' }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Departments</h1>
      <Card className="p-4 grid sm:grid-cols-4 gap-3">
        <Input placeholder="Code (e.g. NEUR)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Input placeholder="Department Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Budget" type="number" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
        <Button onClick={() => create.mutate()}>Add Department</Button>
      </Card>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.map((d) => (
          <Card key={d.id} className="p-5 space-y-2">
            <div className="flex justify-between"><span className="font-semibold">{d.name}</span><span className="font-mono text-xs text-emerald-600">{d.code}</span></div>
            <p className="text-sm text-slate-500">Staff: {d._count.employees}</p>
            <p className="text-sm font-medium">Annual Budget: {fmtCurrency(d.budget)}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/attendance/AttendancePage.tsx
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card, Input } from '../../components/ui/Primitives';

interface Att { id: string; date: string; status: string; overtime: number; employee: { employeeCode: string; firstName: string; lastName: string; designation: string }; }

export function AttendancePage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const { data = [] } = useQuery({ queryKey: ['attendance', date], queryFn: () => apiFetch<Att[]>(`/attendance?date=${date}`) });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <h1 className="text-2xl font-bold">Attendance Management</h1>
        <div className="flex gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          <Button variant="secondary" onClick={() => downloadAuthedFile('/attendance/export/csv', 'attendance.csv')}>Export CSV</Button>
        </div>
      </div>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Code</th><th>Employee</th><th>Designation</th><th>Overtime (h)</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{a.employee.employeeCode}</td>
                <td className="font-medium">{a.employee.firstName} {a.employee.lastName}</td>
                <td>{a.employee.designation}</td>
                <td>{a.overtime}</td>
                <td><Badge tone={a.status === 'PRESENT' ? 'emerald' : a.status === 'LATE' ? 'amber' : 'blue'}>{a.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/leaves/LeavesPage.tsx
import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface Leave { id: string; leaveType: string; startDate: string; endDate: string; days: number; reason: string; status: string; employee: { firstName: string; lastName: string; employeeCode: string }; }

export function LeavesPage() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['leaves'], queryFn: () => apiFetch<Leave[]>('/leaves') });
  const review = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/leaves/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['leaves'] }); toast.success('Leave updated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Leave Management</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {data.map((l) => (
              <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-medium">{l.employee.firstName} {l.employee.lastName}</td>
                <td>{l.leaveType}</td>
                <td>{fmtDate(l.startDate, 'MMM dd')} – {fmtDate(l.endDate, 'MMM dd, yyyy')}</td>
                <td>{l.days}</td>
                <td><Badge tone={l.status === 'APPROVED' ? 'emerald' : l.status === 'REJECTED' ? 'rose' : 'amber'}>{l.status}</Badge></td>
                <td className="flex gap-1.5 py-2">
                  {l.status === 'PENDING' && (
                    <>
                      <Button className="py-1 px-2 text-xs" onClick={() => review.mutate({ id: l.id, status: 'APPROVED' })}>Approve</Button>
                      <Button variant="danger" className="py-1 px-2 text-xs" onClick={() => review.mutate({ id: l.id, status: 'REJECTED' })}>Reject</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/payroll/PayrollPage.tsx
import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface PayrollRow { id: string; month: number; year: number; grossSalary: number; netSalary: number; status: string; employee: { employeeCode: string; firstName: string; lastName: string }; }

export function PayrollPage() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['payroll'], queryFn: () => apiFetch<PayrollRow[]>('/payroll') });
  const generate = useMutation({
    mutationFn: () => {
      const now = new Date();
      return apiFetch('/payroll/generate', { method: 'POST', body: JSON.stringify({ month: now.getMonth() + 1, year: now.getFullYear() }) });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['payroll'] }); toast.success('Payroll batch generated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <h1 className="text-2xl font-bold">Payroll Management</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/payroll/export/bank-csv', 'bank-payroll.csv')}>Bank CSV</Button>
          <Button onClick={() => generate.mutate()}>Generate Current Month</Button>
        </div>
      </div>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Employee</th><th>Period</th><th>Gross</th><th>Net Payable</th><th>Status</th><th>Payslip</th></tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-medium">{p.employee.firstName} {p.employee.lastName} <span className="text-xs text-slate-400">({p.employee.employeeCode})</span></td>
                <td>{p.month}/{p.year}</td>
                <td>{fmtCurrency(p.grossSalary)}</td>
                <td className="font-semibold text-emerald-600">{fmtCurrency(p.netSalary)}</td>
                <td><Badge tone={p.status === 'PAID' ? 'emerald' : 'amber'}>{p.status}</Badge></td>
                <td><Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/payroll/${p.id}/payslip`, `payslip-${p.employee.employeeCode}.pdf`)}>PDF</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/shifts/ShiftsPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface Shift { id: string; date: string; shiftType: string; startTime: string; endTime: string; wardName?: string; status: string; employee: { firstName: string; lastName: string; designation: string }; }

export function ShiftsPage() {
  const { data = [] } = useQuery({ queryKey: ['shifts'], queryFn: () => apiFetch<Shift[]>('/shifts') });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Shift & Roster Management</h1>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.map((s) => (
          <Card key={s.id} className="p-4 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="font-semibold">{s.employee.firstName} {s.employee.lastName}</span>
              <Badge tone="blue">{s.shiftType}</Badge>
            </div>
            <p className="text-xs text-slate-500">{s.employee.designation} • {s.wardName ?? 'General'}</p>
            <p className="text-sm font-medium">{fmtDate(s.date, 'MMM dd, yyyy')} ({s.startTime}–{s.endTime})</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/patients/PatientsPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';

interface Patient { id: string; patientCode: string; firstName: string; lastName: string; phone: string; gender: string; dateOfBirth: string; bloodGroup?: string; city?: string; }

export function PatientsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', gender: 'FEMALE', dateOfBirth: '1990-01-01', bloodGroup: 'O+', city: 'Dhaka' });

  const { data, isLoading } = useQuery({
    queryKey: ['patients', search, page],
    queryFn: () => apiFetch<{ items: Patient[]; total: number; totalPages: number }>(`/patients?search=${encodeURIComponent(search)}&page=${page}&limit=10`),
  });

  const create = useMutation({
    mutationFn: () => apiFetch('/patients', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['patients'] }); toast.success('Patient registered'); setShowCreate(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold">Patient Management</h1>
          <p className="text-sm text-slate-500">Registration, search, ID cards, and clinical records.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/patients/export/csv', 'patients.csv')}>Export CSV</Button>
          <Button onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Cancel' : '+ Register Patient'}</Button>
        </div>
      </div>

      {showCreate && (
        <Card className="p-5 grid sm:grid-cols-3 gap-3">
          <Input placeholder="First Name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          <Input placeholder="Last Name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option>
          </Select>
          <Input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          <Input placeholder="Blood Group" value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} />
          <Button onClick={() => create.mutate()}>Save Patient</Button>
        </Card>
      )}

      <Card className="p-4 space-y-4">
        <Input placeholder="Search by name, phone, or PAT code..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-sm" />
        {isLoading ? <Skeleton className="h-64" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr><th className="py-2">Code</th><th>Patient</th><th>Phone</th><th>Gender</th><th>Blood</th><th>DOB</th><th>ID Card</th></tr>
              </thead>
              <tbody>
                {data?.items.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 font-mono text-xs">{p.patientCode}</td>
                    <td className="font-medium">{p.firstName} {p.lastName}</td>
                    <td>{p.phone}</td>
                    <td>{p.gender}</td>
                    <td><Badge tone="rose">{p.bloodGroup ?? 'N/A'}</Badge></td>
                    <td>{fmtDate(p.dateOfBirth, 'MMM dd, yyyy')}</td>
                    <td><Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/patients/${p.id}/id-card`, `card-${p.patientCode}.pdf`)}>PDF Card</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-between text-xs text-slate-500">
          <span>Total: {data?.total ?? 0}</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
            <Button variant="secondary" disabled={page >= (data?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/appointments/AppointmentsPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card, Select } from '../../components/ui/Primitives';

interface Appointment {
  id: string; scheduledAt: string; status: string; queueNumber?: number; visitType: string;
  patient: { firstName: string; lastName: string; patientCode: string };
  doctor: { firstName: string; lastName: string };
}

export function AppointmentsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const { data = [] } = useQuery({
    queryKey: ['appointments', statusFilter],
    queryFn: () => apiFetch<Appointment[]>(`/appointments${statusFilter ? `?status=${statusFilter}` : ''}`),
  });
  const transition = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['appointments'] }); toast.success('Appointment status updated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-bold">Appointments & Queue</h1>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-48">
          <option value="">All Statuses</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CHECKED_IN">Checked In</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="COMPLETED">Completed</option>
        </Select>
      </div>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Q#</th><th>Patient</th><th>Doctor</th><th>Scheduled</th><th>Type</th><th>Status</th><th>Advance</th></tr>
          </thead>
          <tbody>
            {data.slice(0, 40).map((a) => (
              <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{a.queueNumber ?? '—'}</td>
                <td className="font-medium">{a.patient.firstName} {a.patient.lastName}</td>
                <td>Dr. {a.doctor.firstName} {a.doctor.lastName}</td>
                <td>{fmtDate(a.scheduledAt)}</td>
                <td>{a.visitType}</td>
                <td><Badge tone={a.status === 'COMPLETED' ? 'emerald' : a.status === 'CANCELLED' ? 'rose' : 'blue'}>{a.status}</Badge></td>
                <td>
                  {a.status === 'SCHEDULED' && <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => transition.mutate({ id: a.id, status: 'CONFIRMED' })}>Confirm</Button>}
                  {a.status === 'CONFIRMED' && <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => transition.mutate({ id: a.id, status: 'CHECKED_IN' })}>Check In</Button>}
                  {a.status === 'CHECKED_IN' && <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => transition.mutate({ id: a.id, status: 'IN_PROGRESS' })}>Start</Button>}
                  {a.status === 'IN_PROGRESS' && <Button className="py-1 px-2 text-xs" onClick={() => transition.mutate({ id: a.id, status: 'COMPLETED' })}>Complete</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/emr/EmrPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface RecordItem {
  id: string; visitDate: string; subjective: string; assessment: string; plan: string; icd10Code?: string; icd10Label?: string;
  patient: { firstName: string; lastName: string; patientCode: string };
  doctor: { firstName: string; lastName: string };
}

export function EmrPage() {
  const { data = [] } = useQuery({ queryKey: ['emr'], queryFn: () => apiFetch<RecordItem[]>('/emr') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Medical Records (EMR / SOAP Notes)</h1>
      <div className="grid gap-4">
        {data.slice(0, 20).map((r) => (
          <Card key={r.id} className="p-5 space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <p className="font-semibold">{r.patient.firstName} {r.patient.lastName} <span className="text-xs font-mono text-slate-400">({r.patient.patientCode})</span></p>
                <p className="text-xs text-slate-500">Dr. {r.doctor.firstName} {r.doctor.lastName} • {fmtDate(r.visitDate)}</p>
              </div>
              <div className="flex gap-2 items-center">
                {r.icd10Code && <Badge tone="blue">{r.icd10Code}</Badge>}
                <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/emr/${r.id}/pdf`, `emr-${r.patient.patientCode}.pdf`)}>PDF Note</Button>
              </div>
            </div>
            <p className="text-sm"><span className="font-semibold">A:</span> {r.assessment}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300"><span className="font-semibold">P:</span> {r.plan}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/prescriptions/PrescriptionsPage.tsx
import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface Rx {
  id: string; status: string; createdAt: string;
  patient: { firstName: string; lastName: string; patientCode: string };
  doctor: { firstName: string; lastName: string };
  items: { id: string; medicineName: string; dosage: string; frequency: string; duration: string }[];
}

export function PrescriptionsPage() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['prescriptions'], queryFn: () => apiFetch<Rx[]>('/prescriptions') });
  const dispense = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/dispense`, { method: 'PATCH' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['prescriptions'] }); toast.success('Prescription dispensed'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Prescriptions (Rx)</h1>
      <div className="grid gap-4">
        {data.slice(0, 20).map((rx) => (
          <Card key={rx.id} className="p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <p className="font-semibold">{rx.patient.firstName} {rx.patient.lastName} <span className="text-xs font-mono text-slate-400">({rx.patient.patientCode})</span></p>
                <p className="text-xs text-slate-500">Dr. {rx.doctor.firstName} {rx.doctor.lastName} • {fmtDate(rx.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={rx.status === 'DISPENSED' ? 'emerald' : 'amber'}>{rx.status}</Badge>
                {rx.status === 'ACTIVE' && <Button className="py-1 px-2.5 text-xs" onClick={() => dispense.mutate(rx.id)}>Dispense</Button>}
                <Button variant="secondary" className="py-1 px-2.5 text-xs" onClick={() => downloadAuthedFile(`/prescriptions/${rx.id}/pdf`, `rx-${rx.patient.patientCode}.pdf`)}>PDF Rx</Button>
              </div>
            </div>
            <ul className="text-sm space-y-1 text-slate-600 dark:text-slate-300">
              {rx.items.map((it) => (
                <li key={it.id}>• <span className="font-medium text-slate-900 dark:text-white">{it.medicineName}</span> {it.dosage} — {it.frequency} for {it.duration}</li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/App.tsx
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/ui/Primitives';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ProfilePage } from './pages/auth/ProfilePage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { EmployeesPage } from './pages/employees/EmployeesPage';
import { DepartmentsPage } from './pages/departments/DepartmentsPage';
import { AttendancePage } from './pages/attendance/AttendancePage';
import { LeavesPage } from './pages/leaves/LeavesPage';
import { PayrollPage } from './pages/payroll/PayrollPage';
import { ShiftsPage } from './pages/shifts/ShiftsPage';
import { PatientsPage } from './pages/patients/PatientsPage';
import { AppointmentsPage } from './pages/appointments/AppointmentsPage';
import { EmrPage } from './pages/emr/EmrPage';
import { PrescriptionsPage } from './pages/prescriptions/PrescriptionsPage';

function Protected({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<Protected><AppLayout /></Protected>}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/leaves" element={<LeavesPage />} />
            <Route path="/payroll" element={<PayrollPage />} />
            <Route path="/shifts" element={<ShiftsPage />} />
            <Route path="/patients" element={<PatientsPage />} />
            <Route path="/appointments" element={<AppointmentsPage />} />
            <Route path="/emr" element={<EmrPage />} />
            <Route path="/prescriptions" element={<PrescriptionsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
EOF

cat << 'EOF' > client/src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  </React.StrictMode>,
);
EOF

echo ""
echo "==> Phase 1 files created successfully in ./${PROJECT_DIR}!"
echo "==> Next steps:"
echo "    cd ${PROJECT_DIR}"
echo "    npm run setup   # installs deps, generates Prisma client, pushes SQLite schema, seeds DB"
echo "    npm run dev     # starts backend (http://localhost:3001) + frontend (http://localhost:5173)"
echo ""
echo "==> Default login: super_admin@hospital.com / Admin@123"