import { PrismaClient } from '../server/generated/prisma';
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

  // Departments (8 core clinical + 1 admin + Critical Care & Radiology)
  const deptSpecs = [
    { code: 'CARD', name: 'Cardiology', description: 'Non-invasive & interventional heart care, cath lab, and ECG diagnostics.', budget: 450000 },
    { code: 'EMER', name: 'Emergency Medicine', description: '24/7 Level-1 trauma resuscitation, acute triage, and blood bank coordination.', budget: 380000 },
    { code: 'ORTH', name: 'Orthopedics', description: 'Musculoskeletal surgery, joint replacement, fracture clinic, and rehabilitation.', budget: 320000 },
    { code: 'PEDI', name: 'Pediatrics', description: 'Inpatient and outpatient care for infants, children, and adolescents.', budget: 290000 },
    { code: 'NEUR', name: 'Neurology', description: 'Stroke unit, neuro-diagnostics (EEG/EMG), and movement disorder clinics.', budget: 360000 },
    { code: 'IMED', name: 'Internal Medicine', description: 'Comprehensive adult medicine, chronic disease management, pharmacy, and lab services.', budget: 340000 },
    { code: 'GSUR', name: 'General Surgery', description: 'Laparoscopic and open general surgical suites including CSSD sterilization.', budget: 410000 },
    { code: 'OBGY', name: 'Obstetrics & Gynecology', description: 'Maternity services, antenatal clinics, labor & delivery, and women’s health.', budget: 310000 },
    { code: 'ADMN', name: 'Administration & HR', description: 'Hospital operations, human resources, finance, billing, IT, and patient relations.', budget: 250000 },
    { code: 'ICU', name: 'Critical Care', description: 'Adult intensive care unit with mechanical ventilation and continuous monitoring.', budget: 480000 },
    { code: 'RAD', name: 'Radiology', description: 'Diagnostic imaging including MRI, CT, ultrasound, mammography, and digital X-ray.', budget: 390000 },
  ];
  const departments = [];
  for (const d of deptSpecs) {
    departments.push(await prisma.department.create({ data: { ...d, branchId: branch.id } }));
  }
  const clinicalDepts = departments.slice(0, 8);
  const adminDept = departments[8];
  const icuDept = departments[9];
  const radDept = departments[10];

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

  // Diverse realistic gender-matched name pools
  const femaleFirstNames = [
    'Amina', 'Nadia', 'Farhana', 'Sadia', 'Zoya', 'Tasnim', 'Maliha', 'Nusrat', 'Sabrina', 'Fariha',
    'Razia', 'Shamima', 'Tania', 'Laboni', 'Mehjabin', 'Sultana', 'Marium', 'Priya', 'Anika', 'Ruma',
    'Jannat', 'Sumaiya', 'Hafsa', 'Ayesha', 'Nabila', 'Ishrat', 'Samira', 'Sharmeen', 'Nazia', 'Rifat',
    'Sonia', 'Moumita', 'Farzana', 'Roksana', 'Humaira', 'Afroza', 'Mahfuza', 'Sharmin', 'Tanzina', 'Rubina',
    'Elena', 'Hannah', 'Sophia', 'Claire', 'Maya', 'Leila', 'Fatima', 'Grace', 'Chloe', 'Nora',
  ];
  const maleFirstNames = [
    'Tariq', 'Rohan', 'Karim', 'Imran', 'Hasan', 'Arif', 'Rafiq', 'Samiul', 'Faisal', 'Kamrul',
    'Mahmud', 'Shafiq', 'Nayeem', 'Tanvir', 'Zahin', 'Rashed', 'Ashfaq', 'Jubayer', 'Sajid', 'Farhan',
    'Mizanur', 'Badrul', 'Shakib', 'Mehedi', 'Adnan', 'Nasir', 'Omar', 'Rezaul', 'Tahmid', 'Kawsar',
    'Sohel', 'Habib', 'Riyad', 'Anis', 'Saiful', 'Monir', 'Parvez', 'Javed', 'Salman', 'Shuvo',
    'Daniel', 'David', 'Lucas', 'Noah', 'Ethan', 'Yusuf', 'Ibrahim', 'Aaron', 'Samuel', 'Adam',
  ];
  const lastNames = [
    'Rahman', 'Chowdhury', 'Ahmed', 'Islam', 'Khan', 'Hossain', 'Siddiqi', 'Ali', 'Alam', 'Karim',
    'Mahmud', 'Uddin', 'Miah', 'Haque', 'Bhuiyan', 'Talukder', 'Sarker', 'Akter', 'Das', 'Biswas',
    'Khandaker', 'Sikder', 'Molla', 'Patwary', 'Quazi', 'Patel', 'Bennett', 'Brooks', 'Hayes', 'Morgan',
  ];
  const cities = ['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh'];

  // 8 Specific Doctors (strictly clinical departments, realistic specialties & qualifications)
  const doctorProfiles = [
    { firstName: 'Amina', lastName: 'Rahman', gender: 'FEMALE', deptIdx: 0, designation: 'Senior Cardiologist', specialization: 'Interventional Cardiology', license: 'BMDC-10421', qual: 'MBBS, MD (Cardiology), FCPS', consultationFee: 2000, followUpFee: 1000 },
    { firstName: 'Tariq', lastName: 'Chowdhury', gender: 'MALE', deptIdx: 1, designation: 'ER Attending Physician', specialization: 'Emergency & Trauma Medicine', license: 'BMDC-10815', qual: 'MBBS, FCPS (Emergency Med)', consultationFee: 1200, followUpFee: 600 },
    { firstName: 'Farhana', lastName: 'Siddiqi', gender: 'FEMALE', deptIdx: 2, designation: 'Consultant Orthopedic Surgeon', specialization: 'Orthopedic Surgery', license: 'BMDC-11204', qual: 'MBBS, MS (Orthopedics)', consultationFee: 1500, followUpFee: 800 },
    { firstName: 'Karim', lastName: 'Hossain', gender: 'MALE', deptIdx: 3, designation: 'Senior Pediatrician', specialization: 'Pediatric Medicine', license: 'BMDC-11562', qual: 'MBBS, DCH, FCPS (Pediatrics)', consultationFee: 1200, followUpFee: 600 },
    { firstName: 'Nadia', lastName: 'Islam', gender: 'FEMALE', deptIdx: 4, designation: 'Consultant Neurologist', specialization: 'Neurology & Stroke Care', license: 'BMDC-11908', qual: 'MBBS, MD (Neurology)', consultationFee: 1800, followUpFee: 900 },
    { firstName: 'Rohan', lastName: 'Ahmed', gender: 'MALE', deptIdx: 5, designation: 'Senior Internist', specialization: 'Internal Medicine', license: 'BMDC-12340', qual: 'MBBS, FCPS (Medicine), MRCP', consultationFee: 1000, followUpFee: 500 },
    { firstName: 'Imran', lastName: 'Khan', gender: 'MALE', deptIdx: 6, designation: 'Consultant General Surgeon', specialization: 'General & Laparoscopic Surgery', license: 'BMDC-12775', qual: 'MBBS, MS (Surgery), FACS', consultationFee: 1500, followUpFee: 750 },
    { firstName: 'Sadia', lastName: 'Mahmud', gender: 'FEMALE', deptIdx: 7, designation: 'Consultant OB/GYN', specialization: 'Obstetrics & Gynecology', license: 'BMDC-13112', qual: 'MBBS, FCPS (OB/GYN)', consultationFee: 1400, followUpFee: 700 },
  ];

  const nurseProfiles: Array<{ firstName: string; lastName: string; gender: 'FEMALE' | 'MALE'; deptId: string; role: string }> = [
    { firstName: 'Tasnim', lastName: 'Akter', gender: 'FEMALE', deptId: icuDept.id, role: 'Charge Nurse' },
    { firstName: 'Maliha', lastName: 'Bhuiyan', gender: 'FEMALE', deptId: clinicalDepts[1].id, role: 'Charge Nurse' },
    { firstName: 'Daniel', lastName: 'Brooks', gender: 'MALE', deptId: icuDept.id, role: 'Registered Nurse' },
    { firstName: 'Nusrat', lastName: 'Sarker', gender: 'FEMALE', deptId: clinicalDepts[0].id, role: 'Registered Nurse' },
    { firstName: 'Sabrina', lastName: 'Talukder', gender: 'FEMALE', deptId: clinicalDepts[3].id, role: 'Registered Nurse' },
    { firstName: 'Fariha', lastName: 'Biswas', gender: 'FEMALE', deptId: clinicalDepts[7].id, role: 'Registered Nurse' },
    { firstName: 'Ethan', lastName: 'Morgan', gender: 'MALE', deptId: clinicalDepts[2].id, role: 'Registered Nurse' },
    { firstName: 'Elena', lastName: 'Hayes', gender: 'FEMALE', deptId: clinicalDepts[4].id, role: 'Registered Nurse' },
  ];

  const nonDocProfiles: Array<{ firstName: string; lastName: string; gender: 'FEMALE' | 'MALE'; designation: string; specialization: string; deptId: string; license?: string }> = [
    { firstName: 'Hannah', lastName: 'Bennett', gender: 'FEMALE', designation: 'HR Coordinator', specialization: 'Human Resources', deptId: adminDept.id },
    { firstName: 'Kamrul', lastName: 'Alam', gender: 'MALE', designation: 'Senior Accountant', specialization: 'Finance', deptId: adminDept.id },
    { firstName: 'Sophia', lastName: 'Patel', gender: 'FEMALE', designation: 'Billing Officer', specialization: 'Revenue Cycle', deptId: adminDept.id },
    { firstName: 'Faisal', lastName: 'Uddin', gender: 'MALE', designation: 'Clinical Pharmacist', specialization: 'Pharmacy', deptId: clinicalDepts[5].id, license: 'PCB-30412' },
    { firstName: 'Priya', lastName: 'Das', gender: 'FEMALE', designation: 'Lab Technologist', specialization: 'Laboratory', deptId: clinicalDepts[5].id, license: 'MLT-40188' },
    { firstName: 'Tanvir', lastName: 'Haque', gender: 'MALE', designation: 'Radiologic Technologist', specialization: 'Radiology', deptId: radDept.id, license: 'RRT-50231' },
    { firstName: 'Claire', lastName: 'Quazi', gender: 'FEMALE', designation: 'Front Desk Coordinator', specialization: 'Admissions', deptId: adminDept.id },
    { firstName: 'Arif', lastName: 'Sikder', gender: 'MALE', designation: 'Medical Records Officer', specialization: 'Health Information', deptId: adminDept.id },
    { firstName: 'Zoya', lastName: 'Khandaker', gender: 'FEMALE', designation: 'Quality Officer', specialization: 'Accreditation', deptId: adminDept.id },
    { firstName: 'Nayeem', lastName: 'Molla', gender: 'MALE', designation: 'CSSD Technician', specialization: 'Sterilization', deptId: clinicalDepts[6].id },
    { firstName: 'Maya', lastName: 'Patwary', gender: 'FEMALE', designation: 'Blood Bank Officer', specialization: 'Transfusion Medicine', deptId: clinicalDepts[1].id, license: 'BBO-60711' },
    { firstName: 'David', lastName: 'Karim', gender: 'MALE', designation: 'Inventory Officer', specialization: 'Supply Chain', deptId: adminDept.id },
    { firstName: 'Anika', lastName: 'Miah', gender: 'FEMALE', designation: 'IT Systems Analyst', specialization: 'Health IT', deptId: adminDept.id },
    { firstName: 'Samuel', lastName: 'Ali', gender: 'MALE', designation: 'Patient Relations Officer', specialization: 'Patient Services', deptId: adminDept.id },
  ];

  // 30 Unique Employees
  const employees = [];
  for (let i = 0; i < 30; i++) {
    const isDoctor = i < 8;
    const isNurse = i >= 8 && i < 16;
    const linkedUser = i < staffUsers.length ? staffUsers[i].user : null;

    if (isDoctor) {
      const dp = doctorProfiles[i];
      const dept = clinicalDepts[dp.deptIdx];
      const emp = await prisma.employee.create({
        data: {
          employeeCode: `EMP-${pad(i + 1)}`,
          userId: linkedUser?.id,
          departmentId: dept.id,
          firstName: dp.firstName,
          lastName: dp.lastName,
          email: `${dp.firstName.toLowerCase()}.${dp.lastName.toLowerCase()}@evercare-hms.com`,
          phone: `+880181100${pad(i + 1)}`,
          gender: dp.gender,
          designation: dp.designation,
          specialization: dp.specialization,
          licenseNumber: dp.license,
          employmentType: i % 4 === 3 ? 'PART_TIME' : 'FULL_TIME',
          status: i === 6 ? 'ON_LEAVE' : 'ACTIVE',
          baseSalary: 14000 + i * 750,
          consultationFee: dp.consultationFee,
          followUpFee: dp.followUpFee,
          bankAccount: `DBBL-${100000 + i}`,
          taxId: `TIN-${50000 + i}`,
        },
      });
      await prisma.credential.create({
        data: {
          employeeId: emp.id,
          name: dp.qual,
          issuer: 'BMDC Medical Council',
          expiryDate: new Date(Date.now() + (i === 1 ? 35 : 420 + i * 45) * 86400000),
          verified: true,
        },
      });
      employees.push(emp);
    } else if (isNurse) {
      const np = nurseProfiles[i - 8];
      const emp = await prisma.employee.create({
        data: {
          employeeCode: `EMP-${pad(i + 1)}`,
          userId: linkedUser?.id,
          departmentId: np.deptId,
          firstName: np.firstName,
          lastName: np.lastName,
          email: linkedUser?.email ?? `${np.firstName.toLowerCase()}.${np.lastName.toLowerCase()}@evercare-hms.com`,
          phone: `+880181100${pad(i + 1)}`,
          gender: np.gender,
          designation: np.role,
          specialization: np.role === 'Charge Nurse' ? 'Critical Care & Triage' : 'Inpatient Nursing',
          licenseNumber: `BNMC-${20000 + i}`,
          employmentType: 'FULL_TIME',
          status: 'ACTIVE',
          baseSalary: 4200 + i * 110,
          bankAccount: `DBBL-${100000 + i}`,
          taxId: `TIN-${50000 + i}`,
        },
      });
      employees.push(emp);
    } else {
      const rp = nonDocProfiles[i - 16];
      const emp = await prisma.employee.create({
        data: {
          employeeCode: `EMP-${pad(i + 1)}`,
          userId: linkedUser?.id,
          departmentId: rp.deptId,
          firstName: rp.firstName,
          lastName: rp.lastName,
          email: linkedUser?.email ?? `${rp.firstName.toLowerCase()}.${rp.lastName.toLowerCase()}@evercare-hms.com`,
          phone: `+880181100${pad(i + 1)}`,
          gender: rp.gender,
          designation: rp.designation,
          specialization: rp.specialization,
          licenseNumber: rp.license ?? null,
          employmentType: 'FULL_TIME',
          status: 'ACTIVE',
          baseSalary: 3500 + i * 100,
          bankAccount: `DBBL-${100000 + i}`,
          taxId: `TIN-${50000 + i}`,
        },
      });
      employees.push(emp);
    }
  }
  const doctors = employees.slice(0, 8);

  // Assign dept heads (clinical heads -> doctors, admin -> HR coord, ICU -> Charge Nurse, RAD -> Radiologic Tech)
  for (let i = 0; i < clinicalDepts.length; i++) {
    await prisma.department.update({ where: { id: clinicalDepts[i].id }, data: { headId: doctors[i].id } });
  }
  await prisma.department.update({ where: { id: adminDept.id }, data: { headId: employees[16].id } });
  await prisma.department.update({ where: { id: icuDept.id }, data: { headId: employees[8].id } });
  await prisma.department.update({ where: { id: radDept.id }, data: { headId: employees[21].id } });

  // Attendance, Leave Balances, Payroll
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

    for (let d = 0; d < 15; d++) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() - d);
      const status = pick(attStatuses, d + employees.indexOf(emp));
      const isOff = status === 'LEAVE' || status === 'ABSENT' || status === 'HOLIDAY';
      await prisma.attendance.create({
        data: {
          employeeId: emp.id,
          date: dt,
          checkIn: isOff ? null : new Date(dt.getTime() + (status === 'LATE' ? 9.5 : 8.9) * 3600000),
          checkOut: isOff ? null : new Date(dt.getTime() + 17 * 3600000),
          status,
          overtime: !isOff && d % 5 === 0 ? 1.5 : 0,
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

  // Leave requests first, so seeded shifts avoid approved leave dates
  const approvedLeaveKeys = new Set<string>();
  for (let i = 0; i < 12; i++) {
    const emp = pick(employees, i);
    const start = new Date(today);
    start.setDate(start.getDate() + i + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 2);
    const lvStatus = i < 4 ? 'PENDING' : i < 9 ? 'APPROVED' : 'REJECTED';
    if (lvStatus === 'APPROVED') {
      for (let d = 0; d < 3; d++) {
        const dt = new Date(start);
        dt.setDate(dt.getDate() + d);
        approvedLeaveKeys.add(`${emp.id}:${dt.toISOString().slice(0, 10)}`);
      }
    }
    await prisma.leaveRequest.create({
      data: {
        employeeId: emp.id,
        leaveType: i % 2 === 0 ? 'ANNUAL' : 'SICK',
        startDate: start,
        endDate: end,
        days: 3,
        reason: i % 2 === 0 ? 'Scheduled family vacation' : 'Medical recovery leave',
        status: lvStatus,
      },
    });
  }

  // Canonical shifts for doctors + nurses without approved-leave conflicts
  const canonicalHours: Record<string, [string, string]> = {
    MORNING: ['08:00', '16:00'],
    EVENING: ['16:00', '00:00'],
    NIGHT: ['00:00', '08:00'],
    ON_CALL: ['Flexible', 'Flexible'],
  };
  const rosterStaff = employees.slice(0, 16);
  for (let i = 0; i < rosterStaff.length; i++) {
    const shiftDate = new Date(today);
    shiftDate.setDate(shiftDate.getDate() + (i % 6));
    let tries = 0;
    while (approvedLeaveKeys.has(`${rosterStaff[i].id}:${shiftDate.toISOString().slice(0, 10)}`) && tries < 7) {
      shiftDate.setDate(shiftDate.getDate() + 1);
      tries += 1;
    }
    const shiftType = pick(['MORNING', 'EVENING', 'NIGHT', 'ON_CALL'], i);
    const [startTime, endTime] = canonicalHours[shiftType];
    await prisma.shift.create({
      data: {
        employeeId: rosterStaff[i].id,
        date: shiftDate,
        shiftType,
        startTime,
        endTime,
        wardName: i < 8 ? `${clinicalDepts[i].name} OPD` : i === 8 || i === 10 ? 'ICU Floor 3' : 'Inpatient Ward',
      },
    });
  }

  // 40 Real Distinct Medications (NO synthetic numbered names!)
  const realMedicines: Array<[string, string, string, string, string, number, string]> = [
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
    ['Lisinopril', 'Lisinopril', 'Cardiovascular', 'Tablet', '10mg', 1.4, 'Spironolactone'],
    ['Losartan', 'Losartan', 'Cardiovascular', 'Tablet', '50mg', 1.8, 'Spironolactone'],
    ['Clopidogrel', 'Clopidogrel', 'Antiplatelet', 'Tablet', '75mg', 2.1, 'Omeprazole,Warfarin'],
    ['Ciprofloxacin', 'Ciprofloxacin', 'Antibiotic', 'Tablet', '500mg', 2.0, 'Warfarin'],
    ['Ceftriaxone', 'Ceftriaxone', 'Antibiotic', 'Injection', '1g', 4.5, 'Calcium'],
    ['Doxycycline', 'Doxycycline', 'Antibiotic', 'Capsule', '100mg', 1.3, 'Antacids'],
    ['Pantoprazole', 'Pantoprazole', 'Gastrointestinal', 'Tablet', '40mg', 1.2, 'Methotrexate'],
    ['Esomeprazole', 'Esomeprazole', 'Gastrointestinal', 'Capsule', '40mg', 1.6, 'Clopidogrel'],
    ['Metoprolol', 'Metoprolol', 'Cardiovascular', 'Tablet', '50mg', 1.5, 'Verapamil'],
    ['Bisoprolol', 'Bisoprolol', 'Cardiovascular', 'Tablet', '5mg', 1.7, 'Diltiazem'],
    ['Furosemide', 'Furosemide', 'Diuretic', 'Tablet', '40mg', 0.7, 'Gentamicin'],
    ['Spironolactone', 'Spironolactone', 'Diuretic', 'Tablet', '25mg', 1.1, 'Lisinopril,Losartan'],
    ['Levothyroxine', 'Levothyroxine', 'Endocrine', 'Tablet', '50mcg', 0.9, 'Calcium'],
    ['Insulin Glargine', 'Insulin Glargine', 'Endocrine', 'Injection', '100U/mL', 14.0, 'Beta-blockers'],
    ['Glimepiride', 'Glimepiride', 'Endocrine', 'Tablet', '2mg', 1.0, 'Fluconazole'],
    ['Salbutamol', 'Albuterol', 'Respiratory', 'Inhaler', '100mcg', 3.5, 'Propranolol'],
    ['Montelukast', 'Montelukast', 'Respiratory', 'Tablet', '10mg', 1.8, 'Phenobarbital'],
    ['Cetirizine', 'Cetirizine', 'Antihistamine', 'Tablet', '10mg', 0.5, 'Alcohol'],
    ['Prednisolone', 'Prednisolone', 'Corticosteroid', 'Tablet', '20mg', 1.2, 'Ibuprofen,Aspirin'],
    ['Dexamethasone', 'Dexamethasone', 'Corticosteroid', 'Tablet', '4mg', 1.4, 'Warfarin'],
    ['Gabapentin', 'Gabapentin', 'Neurology', 'Capsule', '300mg', 1.9, 'Opioids'],
    ['Pregabalin', 'Pregabalin', 'Neurology', 'Capsule', '75mg', 2.2, 'Lorazepam'],
    ['Sertraline', 'Sertraline', 'Psychiatry', 'Tablet', '50mg', 1.7, 'Ibuprofen,Aspirin'],
    ['Escitalopram', 'Escitalopram', 'Psychiatry', 'Tablet', '10mg', 1.8, 'Aspirin'],
    ['Ondansetron', 'Ondansetron', 'Antiemetic', 'Tablet', '4mg', 1.6, 'Amiodarone'],
    ['Domperidone', 'Domperidone', 'Gastrointestinal', 'Tablet', '10mg', 0.6, 'Clarithromycin'],
    ['Naproxen', 'Naproxen', 'NSAID', 'Tablet', '500mg', 0.9, 'Warfarin,Aspirin'],
    ['Diclofenac', 'Diclofenac', 'NSAID', 'Tablet', '50mg', 0.8, 'Warfarin,Aspirin'],
    ['Clarithromycin', 'Clarithromycin', 'Antibiotic', 'Tablet', '500mg', 2.8, 'Atorvastatin,Simvastatin'],
    ['Simvastatin', 'Simvastatin', 'Cardiovascular', 'Tablet', '20mg', 1.3, 'Amlodipine'],
  ];

  const medicines = [];
  for (let i = 0; i < realMedicines.length; i++) {
    const m = realMedicines[i];
    const med = await prisma.medicine.create({
      data: {
        code: `MED-${pad(i + 1)}`,
        name: m[0],
        genericName: m[1],
        category: m[2],
        dosageForm: m[3],
        strength: m[4],
        unitPrice: m[5],
        interactions: m[6],
        manufacturer: pick(['Square Pharma', 'Beximco Pharma', 'Incepta', 'Pfizer', 'Novartis'], i),
      },
    });
    medicines.push(med);
    const exp = new Date(today);
    exp.setDate(exp.getDate() + (i % 8 === 0 ? 18 : 365));
    await prisma.medicineBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: `B-${yearStr(today)}-${pad(i + 1, 3)}`,
        quantity: 200 + i * 5,
        costPrice: Number((med.unitPrice * 0.6).toFixed(2)),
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

  // 100 Diverse Gender-Matched Patients across multiple cities
  const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
  const patients = [];
  const usedNames = new Set<string>();
  const streetNames = ['Gulshan Avenue', 'Agrabad Road', 'Zindabazar', 'Station Road', 'Banani Block C', 'Dhanmondi 27', 'Uttara Sector 7', 'College Road'];
  for (let i = 0; i < 100; i++) {
    const isFemale = i % 2 === 0;
    const pool = isFemale ? femaleFirstNames : maleFirstNames;
    let fn = pool[i % pool.length];
    let ln = lastNames[(i * 7 + (isFemale ? 3 : 11)) % lastNames.length];
    let attempt = 0;
    while (usedNames.has(`${fn} ${ln}`) && attempt < 30) {
      attempt++;
      fn = pool[(i + attempt) % pool.length];
      ln = lastNames[(i * 7 + attempt * 3) % lastNames.length];
    }
    usedNames.add(`${fn} ${ln}`);

    const dob = new Date(1955 + ((i * 7) % 52), (i * 5) % 12, ((i * 3) % 27) + 1);
    const city = cities[i % cities.length];
    const p = await prisma.patient.create({
      data: {
        patientCode: `PAT-${pad(i + 1)}`,
        firstName: fn,
        lastName: ln,
        email: `${fn.toLowerCase()}.${ln.toLowerCase()}${i + 1}@example.com`,
        phone: `+8801911${pad(1000 + i)}`,
        gender: isFemale ? 'FEMALE' : 'MALE',
        dateOfBirth: dob,
        bloodGroup: bloodGroups[(i * 3) % bloodGroups.length],
        address: `House ${10 + i}, ${streetNames[i % streetNames.length]}`,
        city,
        nationalId: `19${55 + ((i * 7) % 50)}${String(1023456700 + i).slice(-9)}`,
        emergencyName: `${lastNames[(i + 1) % lastNames.length]} Family Contact`,
        emergencyPhone: `+8801722${pad(1000 + i)}`,
        guardianName: `${isFemale ? maleFirstNames[(i + 3) % maleFirstNames.length] : femaleFirstNames[(i + 2) % femaleFirstNames.length]} ${ln}`,
        guardianRelation: ['Father', 'Mother', 'Spouse', 'Sibling', 'Son', 'Daughter', 'Legal Guardian'][i % 7],
        guardianPhone: `+8801819${pad(2000 + i)}`,
        guardianNid: `19${60 + (i % 35)}${String(261000000 + i * 17).slice(-9)}`,
        guardianAddress: `House ${10 + i}, ${streetNames[i % streetNames.length]}, ${city}`,
        chronicConditions: i % 4 === 0 ? 'Hypertension' : i % 5 === 0 ? 'Type 2 Diabetes' : i % 9 === 0 ? 'Asthma' : null,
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
    if (i % 4 === 0 || i === 99) {
      await prisma.allergy.create({
        data: {
          patientId: p.id,
          allergen: i % 8 === 0 || i === 99 ? 'Penicillin' : 'Sulfa Drugs',
          severity: i === 99 ? 'SEVERE' : pick(['MODERATE', 'SEVERE'], i),
          reaction: i % 8 === 0 || i === 99 ? 'Anaphylactic rash / hives' : 'Skin urticaria',
        },
      });
    }
  }

  // 160 Collision-Free Appointments (unique doctor+date+time slot & unique queueNumber per doctor per day!)
  const queueTracker = new Map<string, number>();
  const pastStatuses = ['COMPLETED', 'COMPLETED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
  const activeStatuses = ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'];
  const reasons = [
    'Routine cardiac checkup',
    'Follow-up blood pressure review',
    'Persistent chest discomfort',
    'Fever & upper respiratory review',
    'Knee joint pain assessment',
    'Diabetes HbA1c review',
    'Migraine consultation',
    'Prenatal wellness check',
  ];

  for (let i = 0; i < 160; i++) {
    const docIdx = i % doctors.length;
    const doc = doctors[docIdx];
    const dept = clinicalDepts[docIdx];
    const isFutureOrToday = i >= 64; // 96 today/future, 64 past
    const dayOffset = isFutureOrToday ? (i % 12) : -((i % 10) + 1);
    const dt = new Date(today);
    dt.setDate(dt.getDate() + dayOffset);
    const dateKey = `${doc.id}_${dt.toISOString().slice(0, 10)}`;
    const q = (queueTracker.get(dateKey) ?? 0) + 1;
    queueTracker.set(dateKey, q);
    // Assign strictly unique 30-min slot per doctor per day starting at 09:00
    dt.setHours(9 + Math.floor((q - 1) / 2), ((q - 1) % 2) * 30, 0, 0);

    const pat = patients[(i * 7 + docIdx * 3) % patients.length];
    const status = isFutureOrToday
      ? (dayOffset === 0 ? pick(activeStatuses, i) : pick(['SCHEDULED', 'CONFIRMED'], i))
      : pick(pastStatuses, i);

    await prisma.appointment.create({
      data: {
        patientId: pat.id,
        doctorId: doc.id,
        departmentId: dept.id,
        scheduledAt: dt,
        visitType: pick(['OPD', 'FOLLOW_UP', 'TELEHEALTH'], i),
        status,
        queueNumber: q,
        reason: pick(reasons, i),
      },
    });
  }

  // Ensure PAT-0100 (default patient when sorted by createdAt desc) & PAT-0001 have rich clinical histories
  const medByName = (name: string) => medicines.find((m) => m.name === name)!;
  const richTargets = [patients[0], patients[99]];

  for (const pat of richTargets) {
    const doc1 = doctors[0];
    const doc2 = doctors[5];

    const mr1 = await prisma.medicalRecord.create({
      data: {
        patientId: pat.id,
        doctorId: doc1.id,
        visitDate: new Date(today.getTime() - 2 * 86400000),
        subjective: 'Patient presents for follow-up of essential hypertension and intermittent mild exertional fatigue over the past 2 weeks. Reports good medication adherence.',
        objective: 'BP 134/84 mmHg (seated, left arm), HR 72 bpm regular, Temp 36.7°C, SpO2 98% on room air, RR 16/min. Heart sounds S1/S2 normal, no murmurs. Lungs clear bilaterally.',
        assessment: 'Essential (primary) hypertension (I10) — borderline controlled; mild dyslipidemia under active monitoring.',
        plan: 'Continue Amlodipine 5mg OD and Atorvastatin 20mg nocte. Low-sodium DASH diet reinforced. Check fasting lipid panel and HbA1c. Return in 4 weeks.',
        icd10Code: 'I10',
        icd10Label: 'Essential (primary) hypertension',
        followUpDate: new Date(today.getTime() + 28 * 86400000),
      },
    });
    await prisma.medicalRecord.create({
      data: {
        patientId: pat.id,
        doctorId: doc2.id,
        visitDate: new Date(today.getTime() - 18 * 86400000),
        subjective: 'Annual preventive checkup. No acute chest pain, dyspnea, or syncope. Occasional mild post-meal heartburn.',
        objective: 'BP 128/80 mmHg, HR 76 bpm, Temp 36.6°C, SpO2 99%, Weight 71 kg, Height 170 cm (BMI 24.6). Abdomen soft, non-tender.',
        assessment: 'Gastro-esophageal reflux disease (K21.9) — mild, responsive to lifestyle modifications and PPI.',
        plan: 'Start Omeprazole 20mg OD before breakfast for 4 weeks. Avoid late-night heavy meals. Repeat CBC and lipid screen.',
        icd10Code: 'K21.9',
        icd10Label: 'Gastro-esophageal reflux disease',
      },
    });

    // Multiple chronological vitals
    for (const [daysAgo, temp, hr, sys, dia, spo2, rr, wt] of [
      [2, 36.7, 72, 134, 84, 98, 16, 70.8],
      [18, 36.6, 76, 128, 80, 99, 15, 71.2],
      [45, 36.9, 80, 140, 88, 97, 17, 72.0],
    ]) {
      await prisma.vital.create({
        data: {
          patientId: pat.id,
          recordedAt: new Date(today.getTime() - daysAgo * 86400000),
          temperatureC: temp,
          heartRate: hr,
          bpSystolic: sys,
          bpDiastolic: dia,
          spo2,
          respRate: rr,
          weightKg: wt,
          heightCm: 170,
          recordedBy: 'Charge Nurse',
        },
      });
    }

    // Active insurance policy
    await prisma.patientInsurance.create({
      data: {
        patientId: pat.id,
        providerId: providers[0].id,
        policyNumber: `MET-${pat.patientCode}-2026`,
        groupNumber: 'GRP-CORP-44',
        coveragePct: 85,
        validFrom: new Date(today.getFullYear(), 0, 1),
        validUntil: new Date(today.getFullYear() + 1, 11, 31),
        isPrimary: true,
      },
    });

    // Rich prescriptions (including an intentional interaction example on Aspirin + Warfarin)
    const aspirin = medByName('Aspirin');
    const warfarin = medByName('Warfarin');
    const amlodipine = medByName('Amlodipine');
    const atorvastatin = medByName('Atorvastatin');
    await prisma.prescription.create({
      data: {
        patientId: pat.id,
        doctorId: doc1.id,
        medicalRecordId: mr1.id,
        status: 'ACTIVE',
        notes: 'Monitor INR closely due to concurrent antiplatelet therapy.',
        items: {
          create: [
            { medicineId: aspirin.id, medicineName: aspirin.name, dosage: '75mg', frequency: 'OD', duration: '30 days', route: 'ORAL', quantity: 30 },
            { medicineId: warfarin.id, medicineName: warfarin.name, dosage: '5mg', frequency: 'OD', duration: '30 days', route: 'ORAL', quantity: 30 },
          ],
        },
      },
    });
    await prisma.prescription.create({
      data: {
        patientId: pat.id,
        doctorId: doc2.id,
        status: 'DISPENSED',
        dispensedAt: new Date(today.getTime() - 10 * 86400000),
        notes: 'Take evening lipid therapy consistently.',
        items: {
          create: [
            { medicineId: amlodipine.id, medicineName: amlodipine.name, dosage: '5mg', frequency: 'OD', duration: '30 days', route: 'ORAL', quantity: 30 },
            { medicineId: atorvastatin.id, medicineName: atorvastatin.name, dosage: '20mg', frequency: 'OD', duration: '30 days', route: 'ORAL', quantity: 30 },
          ],
        },
      },
    });

    // Invoice + payment
    const inv = await prisma.invoice.create({
      data: {
        invoiceCode: `INV-${pat.patientCode}-01`,
        patientId: pat.id,
        subtotal: 420,
        taxAmount: 21,
        totalAmount: 441,
        paidAmount: 441,
        status: 'PAID',
        items: { create: [{ description: 'Cardiology Consultation, Labs & Chest X-Ray', category: 'CONSULTATION', unitPrice: 420, totalPrice: 420 }] },
      },
    });
    await prisma.payment.create({
      data: { paymentCode: `PAY-${pat.patientCode}-01`, invoiceId: inv.id, patientId: pat.id, amount: 441, method: 'CARD' },
    });

    // Documents: Immunization & Discharge Summary
    await prisma.document.create({
      data: {
        patientId: pat.id,
        title: 'Influenza Vaccine (Quadrivalent 2026) — Lot #FLU-8821',
        category: 'IMMUNIZATION',
        fileUrl: '#immunization-flu-2026',
        uploadedBy: 'nursing@hospital.com',
      },
    });
    await prisma.document.create({
      data: {
        patientId: pat.id,
        title: 'COVID-19 Booster (mRNA) — Dose 4 Completed',
        category: 'IMMUNIZATION',
        fileUrl: '#immunization-covid-2026',
        uploadedBy: 'nursing@hospital.com',
      },
    });
    await prisma.document.create({
      data: {
        patientId: pat.id,
        title: 'Tetanus-Diphtheria (Tdap) Booster',
        category: 'IMMUNIZATION',
        fileUrl: '#immunization-tdap',
        uploadedBy: 'nursing@hospital.com',
      },
    });
    await prisma.document.create({
      data: {
        patientId: pat.id,
        title: 'Signed General Treatment Consent Form',
        category: 'CONSENT',
        fileUrl: '#consent-general',
        uploadedBy: 'receptionist@hospital.com',
      },
    });
    await prisma.document.create({
      data: {
        patientId: pat.id,
        title: 'External ECG & Echocardiogram Report PDF',
        category: 'CLINICAL_REPORT',
        fileUrl: '#report-ecg',
        uploadedBy: 'cardiology@evercare-hms.com',
      },
    });

    // Radiology order for default patients
    const radOrder = await prisma.radiologyOrder.create({
      data: {
        patientId: pat.id,
        modality: 'XRAY',
        studyName: 'Chest X-Ray (PA View)',
        status: 'REPORTED',
        radiologist: 'Dr. Nadia Islam',
        reportText: 'Heart size normal. Lung fields clear bilaterally without focal consolidation, effusion, or pneumothorax. Costophrenic angles sharp.',
        price: 65,
      },
    });
    await prisma.imagingStudy.create({
      data: {
        radiologyOrderId: radOrder.id,
        dicomPath: `/pacs/${pat.patientCode}/cxr-pa.dcm`,
        modality: 'XRAY',
        studyUid: `1.2.840.10008.${pat.patientCode}.1`,
      },
    });
  }

  // Additional Medical Records + Prescriptions across other patients (including Ibuprofen + Aspirin interaction)
  const icdList = [
    ['I10', 'Essential (primary) hypertension'],
    ['E11', 'Type 2 diabetes mellitus'],
    ['J06.9', 'Acute upper respiratory infection'],
    ['M54.5', 'Low back pain'],
    ['K21.9', 'Gastro-esophageal reflux disease'],
  ];
  for (let i = 1; i < 60; i++) {
    const icd = pick(icdList, i);
    const pat = patients[i];
    const doc = pick(doctors, i);
    const mr = await prisma.medicalRecord.create({
      data: {
        patientId: pat.id,
        doctorId: doc.id,
        visitDate: new Date(today.getTime() - (i % 20) * 86400000),
        subjective: 'Patient reports mild intermittent symptoms over the past 4 days.',
        objective: `BP ${118 + (i % 22)}/${74 + (i % 14)} mmHg, HR ${68 + (i % 18)} bpm, Temp 36.8°C, SpO2 98%.`,
        assessment: `${icd[1]} (${icd[0]}). Stable clinical presentation.`,
        plan: 'Continue prescribed therapy, hydrate well, review in 14 days.',
        icd10Code: icd[0],
        icd10Label: icd[1],
      },
    });
    let pair: [any, any];
    if (i === 1) pair = [medByName('Ibuprofen'), medByName('Aspirin')];
    else if (i === 2) pair = [medByName('Clopidogrel'), medByName('Omeprazole')];
    else pair = [pick(medicines, i * 2), pick(medicines, i * 2 + 1)];

    await prisma.prescription.create({
      data: {
        patientId: pat.id,
        doctorId: doc.id,
        medicalRecordId: mr.id,
        status: i % 4 === 0 ? 'DISPENSED' : i % 7 === 0 ? 'CANCELLED' : 'ACTIVE',
        dispensedAt: i % 4 === 0 ? today : null,
        items: {
          create: [
            { medicineId: pair[0].id, medicineName: pair[0].name, dosage: pair[0].strength, frequency: 'BID', duration: '7 days', route: pair[0].dosageForm === 'Injection' ? 'IV' : 'ORAL', quantity: 14 },
            { medicineId: pair[1].id, medicineName: pair[1].name, dosage: pair[1].strength, frequency: 'OD', duration: '14 days', route: pair[1].dosageForm === 'Injection' ? 'IV' : 'ORAL', quantity: 14 },
          ],
        },
      },
    });
  }

  // Wards, Beds, Admissions (varied realistic diagnoses, dates, and admitting doctors)
  const ward = await prisma.ward.create({
    data: { name: 'General Ward A', wardType: 'GENERAL', floor: '3rd Floor', capacity: 20, dailyRate: 120 },
  });
  const icuWard = await prisma.ward.create({
    data: { name: 'ICU Wing', wardType: 'ICU', floor: '4th Floor', capacity: 10, dailyRate: 450 },
  });
  const admissionCases = [
    { diagnosis: 'Community-Acquired Pneumonia (CAP)', daysAgo: 6, docIdx: 0 },
    { diagnosis: 'Acute Exacerbation of COPD', daysAgo: 4, docIdx: 4 },
    { diagnosis: 'Unstable Angina — Telemetry Monitoring', daysAgo: 3, docIdx: 0 },
    { diagnosis: 'Acute Pyelonephritis with Dehydration', daysAgo: 2, docIdx: 1 },
    { diagnosis: 'Dengue Fever with Thrombocytopenia', daysAgo: 5, docIdx: 2 },
    { diagnosis: 'Post-Op Total Knee Arthroplasty Recovery', daysAgo: 1, docIdx: 3 },
  ];
  const beds = [];
  for (let i = 0; i < 15; i++) {
    const b = await prisma.bed.create({
      data: { wardId: i < 10 ? ward.id : icuWard.id, bedNumber: `B-${pad(i + 1, 2)}`, status: i < 6 ? 'OCCUPIED' : i === 14 ? 'CLEANING' : 'AVAILABLE', dailyRate: i < 10 ? 120 : 450 },
    });
    beds.push(b);
    if (i < 6) {
      const ac = admissionCases[i];
      await prisma.admission.create({
        data: {
          admissionCode: `ADM-${pad(i + 1)}`,
          patientId: patients[i + 2].id,
          bedId: b.id,
          admittingDocId: doctors[ac.docIdx % doctors.length].id,
          admittedAt: new Date(today.getTime() - ac.daysAgo * 86400000 - (i * 3 + 2) * 3600000),
          status: 'ADMITTED',
          diagnosis: ac.diagnosis,
        },
      });
    }
  }
  for (let i = 0; i < richTargets.length; i++) {
    await prisma.admission.create({
      data: {
        admissionCode: `ADM-DC-${pad(i + 1)}`,
        patientId: richTargets[i].id,
        bedId: beds[6 + i].id,
        admittingDocId: doctors[0].id,
        admittedAt: new Date(today.getTime() - 35 * 86400000),
        dischargedAt: new Date(today.getTime() - 31 * 86400000),
        status: 'DISCHARGED',
        diagnosis: 'Hypertensive Urgency — Resolved',
        dischargeSummary: 'Admitted for 4 days of blood pressure stabilization and telemetry monitoring. Responded well to oral Amlodipine titration. Discharged stable with home BP log, DASH diet counseling, and cardiology follow-up in 2 weeks.',
      },
    });
  }

  const erScenarios = [
    { triage: 'RED', complaint: 'Acute substernal chest pain radiating to left arm', status: 'IN_TREATMENT', minsAgo: 28, bay: 'Resus-1', docIdx: 0 },
    { triage: 'ORANGE', complaint: 'Road traffic injury with suspected femur fracture', status: 'IN_TREATMENT', minsAgo: 54, bay: 'Trauma-2', docIdx: 3 },
    { triage: 'YELLOW', complaint: 'Persistent high fever (39.4°C) and rigors', status: 'TRIAGED', minsAgo: 92, bay: 'Bay-3', docIdx: 2 },
    { triage: 'YELLOW', complaint: 'Acute right lower quadrant abdominal pain', status: 'WAITING', minsAgo: 130, bay: 'Bay-4', docIdx: 5 },
    { triage: 'GREEN', complaint: 'Minor forearm laceration needing dressing', status: 'WAITING', minsAgo: 165, bay: 'FastTrack-1', docIdx: 1 },
  ];
  for (let i = 0; i < erScenarios.length; i++) {
    const er = erScenarios[i];
    await prisma.emergencyCase.create({
      data: {
        patientName: `${patients[i + 10].firstName} ${patients[i + 10].lastName}`,
        patientId: patients[i + 10].id,
        triageLevel: er.triage,
        chiefComplaint: er.complaint,
        status: er.status,
        bedRef: er.bay,
        assignedDocId: doctors[er.docIdx % doctors.length].id,
        arrivedAt: new Date(Date.now() - er.minsAgo * 60000),
      },
    });
  }

  const cbc = await prisma.labTest.create({ data: { code: 'CBC', name: 'Complete Blood Count', category: 'Hematology', price: 25, normalRange: '4.5-11.0', unit: 'x10^9/L' } });
  const lft = await prisma.labTest.create({ data: { code: 'LFT', name: 'Liver Function Test (ALT)', category: 'Biochemistry', price: 40, normalRange: '10-40', unit: 'U/L' } });
  const hba1c = await prisma.labTest.create({ data: { code: 'HBA1C', name: 'Hemoglobin A1c', category: 'Endocrinology', price: 35, normalRange: '4.0-5.6', unit: '%' } });
  const lipid = await prisma.labTest.create({ data: { code: 'LIPID', name: 'Fasting Lipid Panel (Total)', category: 'Cardiology', price: 45, normalRange: '< 200', unit: 'mg/dL' } });

  for (const pat of richTargets) {
    const order = await prisma.labOrder.create({
      data: {
        orderCode: `LAB-${pat.patientCode}-1`,
        patientId: pat.id,
        orderedBy: doctors[0].id,
        priority: 'ROUTINE',
        status: 'COMPLETED',
        orderedAt: new Date(today.getTime() - 4 * 86400000),
        verifiedAt: new Date(today.getTime() - 3 * 86400000),
        items: {
          create: [
            { labTestId: cbc.id, result: '7.4', isAbnormal: false, notes: 'Within normal limits' },
            { labTestId: lipid.id, result: '214', isAbnormal: true, notes: 'Borderline elevated total cholesterol' },
            { labTestId: hba1c.id, result: '5.5', isAbnormal: false, notes: 'Normal glycemic control' },
          ],
        },
        specimens: {
          create: [{ barcode: `SPEC-${pat.patientCode}-01`, sampleType: 'BLOOD', status: 'COMPLETED' }],
        },
      },
    });
    void order;
  }
  const cbcVals = ['6.8', '13.4', '8.1', '9.2', '5.7'];
  for (let i = 0; i < 10; i++) {
    const isCompleted = i % 2 === 0;
    const isStat = i % 4 === 0;
    const ordTime = new Date(Date.now() - (i * 8 + 4) * 3600000);
    await prisma.labOrder.create({
      data: {
        orderCode: `LAB-${pad(i + 1)}`,
        patientId: patients[i + 5].id,
        orderedBy: doctors[i % doctors.length].id,
        priority: isStat ? 'STAT' : i % 3 === 0 ? 'URGENT' : 'ROUTINE',
        status: isCompleted ? 'COMPLETED' : i % 3 === 0 ? 'ORDERED' : 'PROCESSING',
        orderedAt: ordTime,
        verifiedAt: isCompleted ? new Date(ordTime.getTime() + 3 * 3600000) : null,
        items: {
          create: isCompleted
            ? [
                { labTestId: cbc.id, result: cbcVals[(i / 2) % cbcVals.length], isAbnormal: i === 2 },
                { labTestId: lft.id, result: i === 2 ? '58' : '26', isAbnormal: i === 2 },
              ]
            : [{ labTestId: i % 3 === 0 ? hba1c.id : lft.id, result: null, isAbnormal: false }],
        },
        specimens: {
          create: [
            {
              barcode: `SPEC-2026-${pad(100 + i, 3)}`,
              sampleType: i % 2 === 0 ? 'BLOOD' : 'SERUM',
              status: isCompleted ? 'COMPLETED' : 'PROCESSING',
            },
          ],
        },
      },
    });
  }

  for (let i = 1; i < 28; i++) {
    const subtotal = 150 + i * 25;
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const paid = i % 3 === 0 ? total : i % 3 === 1 ? Math.round(total / 2) : 0;
    const ageDays = i >= 23 ? 128 + (i - 23) * 6 : (i * 4) % 115 + 3; // Populates 0-30, 31-60, 61-90, and 90+ overdue buckets
    const createdAt = new Date(Date.now() - ageDays * 86400000);
    const dueDate = new Date(createdAt.getTime() + 30 * 86400000);
    const inv = await prisma.invoice.create({
      data: {
        invoiceCode: `INV-${pad(i + 1)}`,
        patientId: patients[i].id,
        subtotal,
        taxAmount: tax,
        totalAmount: total,
        paidAmount: paid,
        dueDate,
        createdAt,
        status: paid === total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        items: { create: [{ description: 'OPD Consultation & Diagnostics', category: 'CONSULTATION', unitPrice: subtotal, totalPrice: subtotal }] },
      },
    });
    if (paid > 0) {
      await prisma.payment.create({
        data: {
          paymentCode: `PAY-${pad(i + 1)}`,
          invoiceId: inv.id,
          patientId: patients[i].id,
          amount: paid,
          paidAt: new Date(createdAt.getTime() + 2 * 86400000),
          method: pick(['CASH', 'CARD', 'BANK_TRANSFER'], i),
        },
      });
    }
  }

  // Seed login history audit logs for super admin
  for (let i = 0; i < 4; i++) {
    await prisma.auditLog.create({
      data: {
        userId: staffUsers[0].user.id,
        action: i === 2 ? 'LOGOUT' : 'LOGIN',
        entity: 'User',
        entityId: staffUsers[0].user.id,
        ipAddress: i === 0 ? '127.0.0.1' : `192.168.1.${14 + i * 5}`,
        userAgent: i % 2 === 0
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0'
          : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1',
        createdAt: new Date(Date.now() - i * 6 * 3600000),
      },
    });
  }

  // Notifications, Announcements & Settings
  for (let i = 0; i < 12; i++) {
    await prisma.notification.create({
      data: {
        userId: staffUsers[0].user.id,
        title: pick(['Low stock alert', 'New appointment booked', 'Lab result ready', 'Payroll draft generated'], i),
        body: `Operational notice #${i + 1} requires your review.`,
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
    data: { key: 'currency', value: 'BDT', group: 'FINANCE' },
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
