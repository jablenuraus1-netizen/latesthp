#!/usr/bin/env bash
set -euo pipefail

# Hospital Management System (hospital-hms) — Phase 4 Patch Script
# 1. FIXES Sidebar Navigation (independent h-screen scrolling, collapsible
#    accordion groups, live module filter, auto scroll-to-top on route change).
# 2. ADDS Modules 43–58: CPOE, CDSS, RIS/PACS, LIS/QC, CSSD (+ cycle PDF),
#    IPC, Biomedical, Medical Coding/DRG, Mortuary (+ Death Cert PDF),
#    Housekeeping, Laundry/Linen, Security/Visitors, Facility, Transport,
#    Cafeteria, Parking + idempotent seed-phase4.ts.

PROJECT_DIR="${1:-.}"
if [ ! -f "${PROJECT_DIR}/package.json" ]; then
  echo "Error: Run inside hospital-hms/ or pass path: bash setup_phase4.bash <path>"
  exit 1
fi
cd "${PROJECT_DIR}"
echo "==> Applying Phase 4 (Modules 43–58 + Fixed Sidebar) to $(pwd)"

mkdir -p client/src/pages/operations

# ─────────────────────────────────────────────────────────────────────────────
# 1. FIXED SIDEBAR & INDEPENDENT SCROLL LAYOUT (AppLayout.tsx)
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/components/layout/AppLayout.tsx
import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, Bell, ChevronDown, ChevronRight, LogOut, Menu, Moon, Search, Sun, X } from 'lucide-react';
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
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [navFilter, setNavFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // Scroll main pane back to top whenever route changes
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Auto-expand the group containing the active route
  useEffect(() => {
    const active = NAV_ITEMS.find((i) => i.to === location.pathname);
    if (active) {
      setCollapsed((prev) => ({ ...prev, [active.group]: false }));
    }
  }, [location.pathname]);

  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));
  const q = navFilter.trim().toLowerCase();

  const toggleGroup = (g: string) => setCollapsed((prev) => ({ ...prev, [g]: !prev[g] }));

  const renderLinks = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
            placeholder="Filter modules..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-2">
        {groups.map((group) => {
          const visible = NAV_ITEMS.filter(
            (i) =>
              i.group === group &&
              (!i.roles || hasRole(...i.roles)) &&
              (!q || i.label.toLowerCase().includes(q) || group.toLowerCase().includes(q)),
          );
          if (visible.length === 0) return null;
          const isClosed = !q && Boolean(collapsed[group]);
          return (
            <div key={group} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <span>{group}</span>
                {isClosed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {!isClosed && (
                <div className="space-y-0.5 pl-1">
                  {visible.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `block rounded-lg px-3 py-1.5 text-sm font-medium transition truncate ${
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
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Fixed Independent-Scroll Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col shrink-0 h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">Evercare HMS</p>
            <p className="text-[11px] text-slate-500">Phase 4 • Modules 1–58</p>
          </div>
        </div>
        <div className="flex-1 min-h-0">{renderLinks()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col h-full bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <span className="font-bold">Evercare HMS</span>
              <Button variant="ghost" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 min-h-0">{renderLinks()}</div>
          </aside>
        </div>
      )}

      {/* Main Scroll Pane */}
      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <header className="shrink-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 md:px-6">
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
            <Button variant="ghost" onClick={() => navigate('/notifications')} aria-label="Notifications"><Bell className="h-4 w-4" /></Button>
            <div className="hidden sm:block text-right px-2">
              <p className="text-xs font-semibold">{user?.firstName} {user?.lastName}</p>
              <p className="text-[11px] text-emerald-600">{user?.roles[0]}</p>
            </div>
            <Button variant="secondary" onClick={() => { logout(); navigate('/login'); }} title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 2. SERVER ROUTES FOR MODULES 43–58 (SUPPORT & OPERATIONS)
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > server/src/routes/operations.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';

const router = Router();
router.use(authenticate);

// 43. CPOE (structured order sets summary)
router.get('/cpoe', async (_req, res) => ok(res, {
  labs: await prisma.labOrder.findMany({ take: 15, orderBy: { orderedAt: 'desc' }, include: { patient: { select: { firstName: true, lastName: true, patientCode: true } } } }),
  prescriptions: await prisma.prescription.findMany({ take: 15, orderBy: { createdAt: 'desc' }, include: { patient: { select: { firstName: true, lastName: true } }, items: true } }),
}));

// 44. CDSS (drug interaction rules)
router.get('/cdss', async (_req, res) => {
  const meds = await prisma.medicine.findMany({ where: { interactions: { not: null } }, take: 25, select: { code: true, name: true, genericName: true, interactions: true } });
  return ok(res, meds);
});

// 45. RIS/PACS
router.get('/ris-pacs', async (_req, res) => ok(res, await prisma.radiologyOrder.findMany({ take: 30, orderBy: { createdAt: 'desc' }, include: { patient: { select: { firstName: true, lastName: true, patientCode: true } } } })));

// 46. LIS & Analyzer QC
router.get('/lis-qc', async (_req, res) => ok(res, await prisma.qCSample.findMany({ orderBy: { testedAt: 'desc' }, take: 30 })));

// 47. CSSD (+ Cycle PDF)
router.get('/cssd', async (_req, res) => ok(res, {
  cycles: await prisma.cSSDCycle.findMany({ orderBy: { ranAt: 'desc' }, take: 30 }),
  instruments: await prisma.instrumentSet.findMany({ orderBy: { code: 'asc' }, take: 30 }),
}));
router.get('/cssd/:id/pdf', async (req, res) => {
  const c = await prisma.cSSDCycle.findUnique({ where: { id: req.params.id } });
  if (!c) return fail(res, 'CSSD cycle not found', 404);
  streamHospitalPdf(res, `cssd-${c.cycleNumber}`, `CSSD Sterilization Cycle Report (${c.cycleNumber})`, (doc) => {
    doc.text(`Sterilizer: ${c.sterilizer}`);
    doc.text(`Biological / Chemical Indicator: ${c.indicatorOk ? 'PASS' : 'FAIL'}`);
    doc.text(`Cycle Date: ${c.ranAt.toISOString()}`);
  });
});

// 48. Infection Control (IPC)
router.get('/ipc', async (_req, res) => ok(res, await prisma.infectionSurveillance.findMany({ orderBy: { notifiedAt: 'desc' }, take: 30 })));

// 49. Biomedical Equipment
router.get('/biomedical', async (_req, res) => ok(res, await prisma.biomedicalAsset.findMany({ orderBy: { assetCode: 'asc' }, take: 30 })));

// 50. Medical Coding / DRG
router.get('/coding', async (_req, res) => ok(res, await prisma.dRGCode.findMany({ orderBy: { code: 'asc' }, take: 40 })));

// 51. Mortuary (+ Death Certificate PDF)
router.get('/mortuary', async (_req, res) => ok(res, await prisma.mortuary.findMany({ orderBy: { dateOfDeath: 'desc' }, take: 30 })));
router.get('/mortuary/:id/death-cert', async (req, res) => {
  const m = await prisma.mortuary.findUnique({ where: { id: req.params.id } });
  if (!m) return fail(res, 'Mortuary record not found', 404);
  streamHospitalPdf(res, `death-cert-${m.compartment}`, 'Medical Certificate of Death', (doc) => {
    doc.text(`Deceased Name: ${m.deceasedName}`);
    doc.text(`Compartment: ${m.compartment}`);
    doc.text(`Date of Death: ${m.dateOfDeath.toISOString().slice(0, 10)}`);
    doc.text(`Cause of Death: ${m.causeOfDeath ?? 'Pending Coroner Review'}`);
    doc.text(`Status: ${m.status}`);
  });
});

// 52. Housekeeping
router.get('/housekeeping', async (_req, res) => ok(res, await prisma.housekeepingTask.findMany({ orderBy: { createdAt: 'desc' }, take: 30 })));

// 53. Laundry & Linen
router.get('/linen', async (_req, res) => ok(res, await prisma.linenInventory.findMany({ orderBy: { itemName: 'asc' }, take: 30 })));

// 54. Security & Visitors
router.get('/visitors', async (_req, res) => ok(res, await prisma.visitorLog.findMany({ orderBy: { checkIn: 'desc' }, take: 30 })));
router.post('/visitors', async (req: AuthRequest, res) => {
  const v = await prisma.visitorLog.create({
    data: { visitorName: String(req.body.visitorName), badgeNumber: `BDG-${Date.now().toString().slice(-4)}`, visiting: String(req.body.visiting) },
  });
  await writeAudit(req, 'CREATE', 'VisitorLog', v.id, null, v);
  return ok(res, v, 201);
});

// 55. Facility & Infrastructure
router.get('/facility', async (_req, res) => ok(res, await prisma.facilityWorkOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 30 })));

// 56. Transport & Fleet
router.get('/transport', async (_req, res) => ok(res, await prisma.vehicle.findMany({ orderBy: { plateNumber: 'asc' }, take: 30 })));

// 57. Cafeteria
router.get('/cafeteria', async (_req, res) => ok(res, await prisma.cafeteriaMenu.findMany({ orderBy: { category: 'asc' }, take: 30 })));

// 58. Parking
router.get('/parking', async (_req, res) => ok(res, await prisma.parkingSlot.findMany({ orderBy: { slotCode: 'asc' }, take: 40 })));

export default router;
EOF

# Update server/src/app.ts to mount /api/ops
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
import wardsRoutes from './routes/wards.routes';
import admissionsRoutes from './routes/admissions.routes';
import emergencyRoutes from './routes/emergency.routes';
import ambulancesRoutes from './routes/ambulances.routes';
import surgeryRoutes from './routes/surgery.routes';
import labRoutes from './routes/lab.routes';
import radiologyRoutes from './routes/radiology.routes';
import pharmacyRoutes from './routes/pharmacy.routes';
import inventoryRoutes from './routes/inventory.routes';
import suppliersRoutes from './routes/suppliers.routes';
import billingRoutes from './routes/billing.routes';
import paymentsRoutes from './routes/payments.routes';
import insuranceRoutes from './routes/insurance.routes';
import systemRoutes from './routes/system.routes';
import specialtyRoutes from './routes/specialty.routes';
import operationsRoutes from './routes/operations.routes';

const uploadsDir = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL ?? 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(uploadsDir));
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', phase: 4 } }));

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
app.use('/api/wards', wardsRoutes);
app.use('/api/admissions', admissionsRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/ambulances', ambulancesRoutes);
app.use('/api/surgery', surgeryRoutes);
app.use('/api/lab', labRoutes);
app.use('/api/radiology', radiologyRoutes);
app.use('/api/pharmacy', pharmacyRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/insurance', insuranceRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/specialty', specialtyRoutes);
app.use('/api/ops', operationsRoutes);

app.use(errorHandler);
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 3. IDEMPOTENT PHASE 4 SEED DATA
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > prisma/seed-phase4.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if ((await prisma.qCSample.count()) === 0) {
    await prisma.qCSample.createMany({
      data: [
        { analyzer: 'Sysmex XN-1000', controlLot: 'LOT-26A', result: 6.4, expected: 6.5, passed: true },
        { analyzer: 'Roche Cobas c311', controlLot: 'LOT-26B', result: 98.2, expected: 100.0, passed: true },
        { analyzer: 'Mindray BC-6800', controlLot: 'LOT-26C', result: 14.9, expected: 13.0, passed: false },
      ],
    });
  }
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
  if ((await prisma.biomedicalAsset.count()) === 0) {
    await prisma.biomedicalAsset.createMany({
      data: [
        { assetCode: 'BIO-001', name: 'GE Ventilator Carescape R860', department: 'ICU', nextCalibration: new Date(Date.now() + 45 * 86400000), status: 'OPERATIONAL' },
        { assetCode: 'BIO-002', name: 'Philips Defibrillator', department: 'Emergency', nextCalibration: new Date(Date.now() + 15 * 86400000), status: 'OPERATIONAL' },
        { assetCode: 'BIO-003', name: 'Siemens CT Scanner', department: 'Radiology', nextCalibration: new Date(Date.now() + 90 * 86400000), status: 'MAINTENANCE' },
      ],
    });
  }
  if ((await prisma.dRGCode.count()) === 0) {
    await prisma.dRGCode.createMany({
      data: [
        { code: 'DRG-470', description: 'Major Joint Replacement', weight: 1.92 },
        { code: 'DRG-291', description: 'Heart Failure w/ MCC', weight: 1.38 },
        { code: 'DRG-194', description: 'Simple Pneumonia w/ CC', weight: 0.94 },
        { code: 'DRG-392', description: 'Esophagitis & GI Disorders', weight: 0.78 },
      ],
    });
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
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 4. GENERIC DATA PAGE FOR MODULES 43–58 + PDF ACTIONS FOR CSSD/MORTUARY
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/pages/operations/OperationsPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface OpsProps {
  title: string;
  endpoint: string;
  subtitle: string;
  pdfAction?: { path: (id: string) => string; filename: (id: string) => string; label: string };
}

export function OperationsPage({ title, endpoint, subtitle, pdfAction }: OpsProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['ops', endpoint],
    queryFn: () => apiFetch<unknown>(`/ops/${endpoint}`),
  });

  const sections: { label: string; rows: Record<string, unknown>[] }[] = Array.isArray(data)
    ? [{ label: title, rows: data as Record<string, unknown>[] }]
    : data && typeof data === 'object'
      ? Object.entries(data as Record<string, unknown[]>).map(([k, v]) => ({ label: k, rows: Array.isArray(v) ? (v as Record<string, unknown>[]) : [] }))
      : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Loading module data...</Card>
      ) : (
        sections.map((sec) => (
          <Card key={sec.label} className="p-4 space-y-3 overflow-x-auto">
            <div className="flex justify-between items-center">
              <h2 className="font-semibold capitalize">{sec.label}</h2>
              <Badge tone="emerald">{sec.rows.length} record(s)</Badge>
            </div>
            {sec.rows.length === 0 ? (
              <p className="text-xs text-slate-500">No records yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {Object.keys(sec.rows[0]).filter((k) => k !== 'id').slice(0, 6).map((k) => (
                      <th key={k} className="py-2 pr-3 capitalize">{k}</th>
                    ))}
                    {pdfAction && sec.label !== 'instruments' && <th className="py-2">PDF</th>}
                  </tr>
                </thead>
                <tbody>
                  {sec.rows.slice(0, 25).map((row, idx) => (
                    <tr key={String(row.id ?? idx)} className="border-b border-slate-100 dark:border-slate-800/60">
                      {Object.keys(sec.rows[0]).filter((k) => k !== 'id').slice(0, 6).map((k) => {
                        const val = row[k];
                        const display = typeof val === 'object' && val !== null ? JSON.stringify(val).slice(0, 40) : String(val ?? '—').slice(0, 48);
                        return <td key={k} className="py-2 pr-3">{display}</td>;
                      })}
                      {pdfAction && sec.label !== 'instruments' && typeof row.id === 'string' && (
                        <td className="py-1.5">
                          <Button variant="secondary" className="py-0.5 px-2 text-[11px]" onClick={() => downloadAuthedFile(pdfAction.path(String(row.id)), pdfAction.filename(String(row.id)))}>
                            {pdfAction.label}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        ))
      )}
    </div>
  );
}
EOF

# Update constants.ts (Modules 1–58)
cat << 'EOF' > client/src/lib/constants.ts
export interface NavItem { label: string; to: string; group: string; roles?: string[]; }

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', group: 'Core Platform' },
  { label: 'Profile & Security', to: '/profile', group: 'Core Platform' },
  { label: 'Patients', to: '/patients', group: 'Core Clinical' },
  { label: 'Appointments', to: '/appointments', group: 'Core Clinical' },
  { label: 'Medical Records (EMR)', to: '/emr', group: 'Core Clinical' },
  { label: 'Prescriptions', to: '/prescriptions', group: 'Core Clinical' },
  { label: 'Wards & Beds', to: '/wards', group: 'Inpatient & Ops' },
  { label: 'Admissions', to: '/admissions', group: 'Inpatient & Ops' },
  { label: 'Emergency Board', to: '/emergency', group: 'Inpatient & Ops' },
  { label: 'Ambulances', to: '/ambulances', group: 'Inpatient & Ops' },
  { label: 'Surgery / OT', to: '/surgery', group: 'Inpatient & Ops' },
  { label: 'Laboratory (LIS)', to: '/lab', group: 'Diagnostics & Pharmacy' },
  { label: 'Radiology (RIS)', to: '/radiology', group: 'Diagnostics & Pharmacy' },
  { label: 'Pharmacy (FEFO)', to: '/pharmacy', group: 'Diagnostics & Pharmacy' },
  { label: 'Inventory Alerts', to: '/inventory', group: 'Diagnostics & Pharmacy' },
  { label: 'Suppliers & POs', to: '/suppliers', group: 'Diagnostics & Pharmacy' },
  { label: 'Billing & Invoices', to: '/billing', group: 'Billing & Finance' },
  { label: 'Payments & Cash', to: '/payments', group: 'Billing & Finance' },
  { label: 'Insurance Claims', to: '/insurance', group: 'Billing & Finance' },
  { label: 'Employees', to: '/employees', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Departments', to: '/departments', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Attendance', to: '/attendance', group: 'Human Resources' },
  { label: 'Leave Requests', to: '/leaves', group: 'Human Resources' },
  { label: 'Payroll', to: '/payroll', group: 'Human Resources', roles: ['ADMIN', 'HR', 'ACCOUNTANT'] },
  { label: 'Shift Roster', to: '/shifts', group: 'Human Resources' },
  { label: 'ICU / Critical Care', to: '/icu', group: 'Specialty Clinical' },
  { label: 'Nursing Station', to: '/nursing', group: 'Specialty Clinical' },
  { label: 'Blood Bank', to: '/blood-bank', group: 'Specialty Clinical' },
  { label: 'Dialysis / Renal', to: '/dialysis', group: 'Specialty Clinical' },
  { label: 'Oncology / Chemo', to: '/oncology', group: 'Specialty Clinical' },
  { label: 'Maternity / Antenatal', to: '/maternity', group: 'Specialty Clinical' },
  { label: 'Dental', to: '/dental', group: 'Specialty Clinical' },
  { label: 'Ophthalmology', to: '/ophthalmology', group: 'Specialty Clinical' },
  { label: 'Physiotherapy', to: '/physio', group: 'Specialty Clinical' },
  { label: 'Dietary / Nutrition', to: '/dietary', group: 'Specialty Clinical' },
  { label: 'Endoscopy', to: '/endoscopy', group: 'Specialty Clinical' },
  { label: 'Cardiology Diagnostics', to: '/cardiology', group: 'Specialty Clinical' },
  { label: 'CPOE Orders', to: '/cpoe', group: 'Clinical Support' },
  { label: 'CDSS Rules', to: '/cdss', group: 'Clinical Support' },
  { label: 'RIS / PACS Archive', to: '/ris-pacs', group: 'Clinical Support' },
  { label: 'LIS Analyzer QC', to: '/lis-qc', group: 'Clinical Support' },
  { label: 'CSSD Sterilization', to: '/cssd', group: 'Clinical Support' },
  { label: 'Infection Control (IPC)', to: '/ipc', group: 'Clinical Support' },
  { label: 'Biomedical Assets', to: '/biomedical', group: 'Clinical Support' },
  { label: 'Medical Coding / DRG', to: '/coding', group: 'Clinical Support' },
  { label: 'Mortuary', to: '/mortuary', group: 'Operations & Support' },
  { label: 'Housekeeping', to: '/housekeeping', group: 'Operations & Support' },
  { label: 'Laundry & Linen', to: '/linen', group: 'Operations & Support' },
  { label: 'Security & Visitors', to: '/visitors', group: 'Operations & Support' },
  { label: 'Facility Maintenance', to: '/facility', group: 'Operations & Support' },
  { label: 'Transport & Fleet', to: '/transport', group: 'Operations & Support' },
  { label: 'Cafeteria', to: '/cafeteria', group: 'Operations & Support' },
  { label: 'Parking', to: '/parking', group: 'Operations & Support' },
  { label: 'Reports & Analytics', to: '/reports', group: 'System & Admin' },
  { label: 'Notifications', to: '/notifications', group: 'System & Admin' },
  { label: 'Audit Logs', to: '/audit', group: 'System & Admin', roles: ['ADMIN', 'QUALITY_OFFICER'] },
  { label: 'Settings & RBAC', to: '/settings', group: 'System & Admin', roles: ['ADMIN'] },
  { label: 'Patient Portal', to: '/portal', group: 'System & Admin' },
];
EOF

# Update App.tsx (Modules 1–58)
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
import { WardsPage } from './pages/wards/WardsPage';
import { AdmissionsPage } from './pages/admissions/AdmissionsPage';
import { EmergencyPage } from './pages/emergency/EmergencyPage';
import { AmbulancesPage } from './pages/ambulances/AmbulancesPage';
import { SurgeryPage } from './pages/surgery/SurgeryPage';
import { LabPage } from './pages/lab/LabPage';
import { RadiologyPage } from './pages/radiology/RadiologyPage';
import { PharmacyPage } from './pages/pharmacy/PharmacyPage';
import { InventoryPage } from './pages/inventory/InventoryPage';
import { SuppliersPage } from './pages/suppliers/SuppliersPage';
import { BillingPage } from './pages/billing/BillingPage';
import { PaymentsPage } from './pages/payments/PaymentsPage';
import { InsurancePage } from './pages/insurance/InsurancePage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { NotificationsPage } from './pages/notifications/NotificationsPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { AuditPage } from './pages/audit/AuditPage';
import { PortalPage } from './pages/portal/PortalPage';
import { SpecialtyPage } from './pages/specialty/SpecialtyPage';
import { OperationsPage } from './pages/operations/OperationsPage';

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
            <Route path="/wards" element={<WardsPage />} />
            <Route path="/admissions" element={<AdmissionsPage />} />
            <Route path="/emergency" element={<EmergencyPage />} />
            <Route path="/ambulances" element={<AmbulancesPage />} />
            <Route path="/surgery" element={<SurgeryPage />} />
            <Route path="/lab" element={<LabPage />} />
            <Route path="/radiology" element={<RadiologyPage />} />
            <Route path="/pharmacy" element={<PharmacyPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/insurance" element={<InsurancePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/portal" element={<PortalPage />} />
            <Route path="/icu" element={<SpecialtyPage title="ICU / Critical Care" endpoint="icu" subtitle="SOFA / NEWS2 scoring & ventilator telemetry." />} />
            <Route path="/nursing" element={<SpecialtyPage title="Nursing Station" endpoint="nursing" subtitle="Ward care plans & Medication Administration Record (MAR)." />} />
            <Route path="/blood-bank" element={<SpecialtyPage title="Blood Bank & Transfusion" endpoint="blood-bank" subtitle="Donor registry, component inventory, and crossmatch logs." />} />
            <Route path="/dialysis" element={<SpecialtyPage title="Dialysis / Renal Care" endpoint="dialysis" subtitle="Machine assignment, zone segregation & Kt/V adequacy." />} />
            <Route path="/oncology" element={<SpecialtyPage title="Oncology / Chemotherapy" endpoint="oncology" subtitle="Protocol regimens, cycle tracking & toxicity grading." />} />
            <Route path="/maternity" element={<SpecialtyPage title="Maternity / Antenatal" endpoint="maternity" subtitle="Pregnancy records, antenatal visits & EDD tracking." />} />
            <Route path="/dental" element={<SpecialtyPage title="Dental" endpoint="dental" subtitle="Universal tooth numbering chart (1–32) & procedures." />} />
            <Route path="/ophthalmology" element={<SpecialtyPage title="Ophthalmology" endpoint="ophthalmology" subtitle="Visual acuity, intraocular pressure & refraction." />} />
            <Route path="/physio" element={<SpecialtyPage title="Physiotherapy & Rehab" endpoint="physio" subtitle="Treatment plans, sessions & outcomes." />} />
            <Route path="/dietary" element={<SpecialtyPage title="Dietary & Nutrition" endpoint="dietary" subtitle="Therapeutic diet orders & SGA/MNA/MUST screening." />} />
            <Route path="/endoscopy" element={<SpecialtyPage title="Endoscopy" endpoint="endoscopy" subtitle="Scope tracking, procedures & clinical findings." />} />
            <Route path="/cardiology" element={<SpecialtyPage title="Cardiology Diagnostics" endpoint="cardiology" subtitle="ECG, Echo, Stress Test, Holter & Cath Lab studies." />} />
            <Route path="/cpoe" element={<OperationsPage title="CPOE Orders" endpoint="cpoe" subtitle="Unified physician lab & medication order entry." />} />
            <Route path="/cdss" element={<OperationsPage title="CDSS Rules Engine" endpoint="cdss" subtitle="Drug interaction & clinical safety checks." />} />
            <Route path="/ris-pacs" element={<OperationsPage title="RIS / PACS Archive" endpoint="ris-pacs" subtitle="Radiology imaging workflow & study metadata." />} />
            <Route path="/lis-qc" element={<OperationsPage title="LIS Analyzer QC" endpoint="lis-qc" subtitle="Daily laboratory quality control samples." />} />
            <Route path="/cssd" element={<OperationsPage title="CSSD Sterilization" endpoint="cssd" subtitle="Autoclave cycle logs, biological indicators & instrument sets." pdfAction={{ path: (id) => `/ops/cssd/${id}/pdf`, filename: (id) => `cssd-${id}.pdf`, label: 'Cycle PDF' }} />} />
            <Route path="/ipc" element={<OperationsPage title="Infection Control (IPC)" endpoint="ipc" subtitle="HAI surveillance, isolation flags & notifiable organisms." />} />
            <Route path="/biomedical" element={<OperationsPage title="Biomedical Equipment" endpoint="biomedical" subtitle="Clinical asset register & calibration schedules." />} />
            <Route path="/coding" element={<OperationsPage title="Medical Coding & DRG" endpoint="coding" subtitle="ICD-10/11 & DRG weights for reimbursement." />} />
            <Route path="/mortuary" element={<OperationsPage title="Mortuary Management" endpoint="mortuary" subtitle="Compartment tracking, release workflow & death certificates." pdfAction={{ path: (id) => `/ops/mortuary/${id}/death-cert`, filename: (id) => `death-cert-${id}.pdf`, label: 'Death Cert' }} />} />
            <Route path="/housekeeping" element={<OperationsPage title="Housekeeping & Sanitation" endpoint="housekeeping" subtitle="Zone cleaning schedules & IPC turnaround logs." />} />
            <Route path="/linen" element={<OperationsPage title="Laundry & Linen" endpoint="linen" subtitle="Par-level management & soiled linen tracking." />} />
            <Route path="/visitors" element={<OperationsPage title="Security & Visitors" endpoint="visitors" subtitle="Visitor check-in/out logs & badge tracking." />} />
            <Route path="/facility" element={<OperationsPage title="Facility & Infrastructure" endpoint="facility" subtitle="HVAC, electrical, plumbing & fire safety work orders." />} />
            <Route path="/transport" element={<OperationsPage title="Transport & Fleet" endpoint="transport" subtitle="Non-ambulance vehicles & driver assignments." />} />
            <Route path="/cafeteria" element={<OperationsPage title="Cafeteria / Food Services" endpoint="cafeteria" subtitle="Patient therapeutic meals & staff POS menu." />} />
            <Route path="/parking" element={<OperationsPage title="Parking Management" endpoint="parking" subtitle="Slot allocation across staff & visitor zones." />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
EOF

echo "==> Running idempotent Phase 4 seed..."
npx tsx prisma/seed-phase4.ts
echo "==> Phase 4 (Modules 43–58 + Fixed Sidebar) applied cleanly! Run 'npm run dev' to view."