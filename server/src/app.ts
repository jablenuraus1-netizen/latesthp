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
import enterpriseRoutes from './routes/enterprise.routes';
import crudRoutes from './routes/crud.routes';
import uploadsRoutes, { getCandidateUploadDirs } from './routes/uploads.routes';
import portalsRoutes from './routes/portals.routes';

const uploadDirs = getCandidateUploadDirs();
for (const dir of uploadDirs) {
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {
    // ignore read-only fallback dir during boot
  }
}

export const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  frameguard: false,
}));
app.use(cors({
  origin: process.env.CLIENT_URL
    ? [process.env.CLIENT_URL, 'http://localhost:3000', 'http://localhost:5173']
    : true,
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));
for (const dir of uploadDirs) {
  app.use(
    '/uploads',
    express.static(dir, {
      fallthrough: true,
      maxAge: '365d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );
}
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', phase: 5, modules: 86 } }));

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
app.use('/api/enterprise', enterpriseRoutes);
app.use('/api/crud', crudRoutes);
app.use('/api/uploads', uploadsRoutes);
app.use('/api/portals', portalsRoutes);

app.use('/api', (_req, res) => res.status(404).json({ success: false, data: null, error: 'API endpoint not found' }));

const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use(errorHandler);
