import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { useEffect } from 'react';
import { apiFetch } from './lib/api';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/ui/Primitives';
import { ProfilePage } from './pages/auth/ProfilePage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { OperationsOverviewPage } from './pages/dashboard/OperationsOverviewPage';
import { EmployeesPage } from './pages/employees/EmployeesPage';
import { DepartmentsPage } from './pages/departments/DepartmentsPage';
import { AttendancePage } from './pages/attendance/AttendancePage';
import { LeavesPage } from './pages/leaves/LeavesPage';
import { PayrollPage } from './pages/payroll/PayrollPage';
import { ShiftsPage } from './pages/shifts/ShiftsPage';
import { PatientsPage } from './pages/patients/PatientsPage';
import { AppointmentsPage } from './pages/appointments/AppointmentsPage';
import { DoctorsPage } from './pages/doctors/DoctorsPage';
import { EmrPage } from './pages/emr/EmrPage';
import { PrescriptionsPage } from './pages/prescriptions/PrescriptionsPage';
import { VitalsPage } from './pages/vitals/VitalsPage';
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
import { HospitalProfilePage } from './pages/settings/HospitalProfilePage';
import { NotificationsPage } from './pages/notifications/NotificationsPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { AuditPage } from './pages/audit/AuditPage';
import { PortalPage } from './pages/portal/PortalPage';
import { DoctorPortalPage } from './pages/portal/DoctorPortalPage';
import { NursePortalPage } from './pages/portal/NursePortalPage';
import { ReceptionistPortalPage } from './pages/portal/ReceptionistPortalPage';
import { SpecialtyPage } from './pages/specialty/SpecialtyPage';
import { OperationsPage } from './pages/operations/OperationsPage';
import { EnterprisePage } from './pages/enterprise/EnterprisePage';
import { usePermission } from './hooks/usePermission';
import { useLanguage } from './i18n/LanguageContext';

// Direct workspace access: hydrate the real server-side Super User profile once without blocking initial render
function SessionBootstrapper() {
  const setSession = useAuthStore((s) => s.setSession);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  useEffect(() => {
    let active = true;
    apiFetch<any>('/auth/me')
      .then((u) => {
        if (!active || !u?.id) return;
        const userObj = {
          id: u.id,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone ?? null,
          avatarUrl: u.avatarUrl ?? null,
          twoFactorEnabled: Boolean(u.twoFactorEnabled),
          roles: Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : ['SUPER_ADMIN'],
          employeeId: u.employee?.id ?? null,
        };
        if (accessToken && refreshToken) {
          setSession(userObj, accessToken, refreshToken);
        } else {
          useAuthStore.setState({ user: userObj });
        }
      })
      .catch(() => {
        // Keep DEFAULT_SUPER_USER active in store
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function RolePortalGuard({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { hasRole } = usePermission();
  const { t } = useLanguage();
  if (!hasRole(...roles)) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
        <p className="text-base font-semibold text-rose-600">{t('Access Restricted')}</p>
        <p className="text-xs text-slate-500">{t('Your account role does not have permission to access this portal.')}</p>
      </div>
    );
  }
  return <>{children}</>;
}

function RoleLandingRoute() {
  const { hasRole } = usePermission();
  if (hasRole('ADMIN')) return <DashboardPage />;
  if (hasRole('DOCTOR')) return <DoctorPortalPage />;
  if (hasRole('NURSE')) return <NursePortalPage />;
  if (hasRole('RECEPTIONIST')) return <ReceptionistPortalPage />;
  return <DashboardPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <SessionBootstrapper />
      <HashRouter>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/register" element={<Navigate to="/" replace />} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<RoleLandingRoute />} />
            <Route path="/dashboard" element={<OperationsOverviewPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/leaves" element={<LeavesPage />} />
            <Route path="/payroll" element={<PayrollPage />} />
            <Route path="/shifts" element={<ShiftsPage />} />
            <Route path="/patients" element={<PatientsPage />} />
            <Route path="/appointments" element={<AppointmentsPage />} />
            <Route path="/doctors" element={<DoctorsPage />} />
            <Route path="/emr" element={<EmrPage />} />
            <Route path="/prescriptions" element={<PrescriptionsPage />} />
            <Route path="/vitals" element={<VitalsPage />} />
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
            <Route path="/settings/hospital-profile" element={<HospitalProfilePage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/portal" element={<PortalPage />} />
            <Route path="/portal/doctor" element={<RolePortalGuard roles={['ADMIN', 'DOCTOR']}><DoctorPortalPage /></RolePortalGuard>} />
            <Route path="/portal/nurse" element={<RolePortalGuard roles={['ADMIN', 'NURSE']}><NursePortalPage /></RolePortalGuard>} />
            <Route path="/portal/receptionist" element={<RolePortalGuard roles={['ADMIN', 'RECEPTIONIST']}><ReceptionistPortalPage /></RolePortalGuard>} />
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
            <Route path="/cssd" element={<OperationsPage title="CSSD Sterilization" endpoint="cssd" subtitle="Autoclave cycle logs, biological indicators & instrument sets." pdfAction={{ path: (id: string) => `/ops/cssd/${id}/pdf`, filename: (id: string) => `cssd-${id}.pdf`, label: 'Cycle PDF' }} />} />
            <Route path="/ipc" element={<OperationsPage title="Infection Control (IPC)" endpoint="ipc" subtitle="HAI surveillance, isolation flags & notifiable organisms." />} />
            <Route path="/biomedical" element={<OperationsPage title="Biomedical Equipment" endpoint="biomedical" subtitle="Clinical asset register & calibration schedules." />} />
            <Route path="/coding" element={<OperationsPage title="Medical Coding & DRG" endpoint="coding" subtitle="ICD-10/11 & DRG weights for reimbursement." />} />
            <Route path="/mortuary" element={<OperationsPage title="Mortuary Management" endpoint="mortuary" subtitle="Compartment tracking, release workflow & death certificates." pdfAction={{ path: (id: string) => `/ops/mortuary/${id}/death-cert`, filename: (id: string) => `death-cert-${id}.pdf`, label: 'Death Cert' }} />} />
            <Route path="/housekeeping" element={<OperationsPage title="Housekeeping & Sanitation" endpoint="housekeeping" subtitle="Zone cleaning schedules & IPC turnaround logs." />} />
            <Route path="/linen" element={<OperationsPage title="Laundry & Linen" endpoint="linen" subtitle="Par-level management & soiled linen tracking." />} />
            <Route path="/visitors" element={<OperationsPage title="Security & Visitors" endpoint="visitors" subtitle="Visitor check-in/out logs & badge tracking." />} />
            <Route path="/facility" element={<OperationsPage title="Facility & Infrastructure" endpoint="facility" subtitle="HVAC, electrical, plumbing & fire safety work orders." />} />
            <Route path="/transport" element={<OperationsPage title="Transport & Fleet" endpoint="transport" subtitle="Non-ambulance vehicles & driver assignments." />} />
            <Route path="/cafeteria" element={<OperationsPage title="Cafeteria / Food Services" endpoint="cafeteria" subtitle="Patient therapeutic meals & staff POS menu." />} />
            <Route path="/parking" element={<OperationsPage title="Parking Management" endpoint="parking" subtitle="Slot allocation across staff & visitor zones." />} />
            <Route path="/rcm" element={<EnterprisePage title="Revenue Cycle Management (RCM)" endpoint="rcm" subtitle="Charge capture, claims rollup & AR aging summary." />} />
            <Route path="/ar-ap" element={<EnterprisePage title="Accounts Receivable / Payable" endpoint="ar-ap" subtitle="Open patient receivables & vendor purchase payables." />} />
            <Route path="/cost-accounting" element={<EnterprisePage title="Cost Accounting & Budgeting" endpoint="cost-accounting" subtitle="Department budgets vs actual spend." />} />
            <Route path="/fixed-assets" element={<EnterprisePage title="Fixed Assets Management" endpoint="fixed-assets" subtitle="Asset register, acquisition cost & depreciation." />} />
            <Route path="/tax-compliance" element={<EnterprisePage title="e-Invoicing & Tax Compliance" endpoint="tax-compliance" subtitle="VAT/GST statutory filings & periods." />} />
            <Route path="/payer-contracts" element={<EnterprisePage title="Payer / TPA Contracts" endpoint="payer-contracts" subtitle="Contracted fee schedules & validity dates." />} />
            <Route path="/quality" element={<EnterprisePage title="Quality & Accreditation" endpoint="quality" subtitle="NABH/JCI indicators, audits, CAPAs & incidents." pdfAction={{ path: (id: string) => `/enterprise/quality/${id}/pdf`, filename: (id: string) => `quality-audit-${id}.pdf`, label: 'Audit PDF' }} />} />
            <Route path="/consents" element={<EnterprisePage title="Consent Management" endpoint="consents" subtitle="Procedure, privacy & research consent tracking." />} />
            <Route path="/grievances" element={<EnterprisePage title="Grievances & Feedback" endpoint="grievances" subtitle="Patient complaints, SLA status & NPS ratings." />} />
            <Route path="/clinical-audit" element={<EnterprisePage title="Clinical Audit & Research" endpoint="clinical-audit" subtitle="Clinical compliance reviews & outcomes." />} />
            <Route path="/statutory" element={<EnterprisePage title="Statutory & Regulatory Reporting" endpoint="statutory" subtitle="MOH returns, vital registrations & reporting status." />} />
            <Route path="/interop" element={<EnterprisePage title="Integration Engine (HL7 / FHIR)" endpoint="interop" subtitle="Endpoints, HL7 v2 messages & FHIR R4 resources." />} />
            <Route path="/mpi" element={<EnterprisePage title="Master Patient Index (MPI)" endpoint="mpi" subtitle="Cross-facility identity matching & deduplication." />} />
            <Route path="/dms" element={<EnterprisePage title="Document Management (DMS)" endpoint="dms" subtitle="Central versioned repository & legal holds." />} />
            <Route path="/mobile-pwa" element={<EnterprisePage title="Mobile Apps / PWA" endpoint="mobile-pwa" subtitle="Doctor, Nurse & Patient PWA sync status." />} />
            <Route path="/ai-platform" element={<EnterprisePage title="AI & Analytics Platform" endpoint="ai-platform" subtitle="No-show risk, triage scoring & CDSS intelligence." />} />
            <Route path="/iot" element={<EnterprisePage title="IoT / Device Integration" endpoint="iot" subtitle="Live bedside monitor & telemetry device feeds." />} />
            <Route path="/crm" element={<EnterprisePage title="CRM & Campaigns" endpoint="crm" subtitle="Leads, referral sources & outreach campaigns." />} />
            <Route path="/patient-education" element={<EnterprisePage title="Patient Education" endpoint="patient-education" subtitle="Condition-specific guides & discharge literacy." />} />
            <Route path="/referrals" element={<EnterprisePage title="Referral Management" endpoint="referrals" subtitle="Inbound & outbound provider referral tracking." />} />
            <Route path="/health-packages" element={<EnterprisePage title="Health Checkup Packages" endpoint="health-packages" subtitle="Bundled wellness & preventive screening plans." />} />
            <Route path="/recruitment" element={<EnterprisePage title="Recruitment / ATS" endpoint="recruitment" subtitle="Open requisitions, vacancies & applicants." />} />
            <Route path="/training" element={<EnterprisePage title="Training & Competency" endpoint="training" subtitle="Mandatory certifications & scores." />} />
            <Route path="/credentialing" element={<EnterprisePage title="Credentialing & Privileging" endpoint="credentialing" subtitle="License verification & clinical privileges." />} />
            <Route path="/workforce-analytics" element={<EnterprisePage title="Workforce Analytics" endpoint="workforce-analytics" subtitle="Headcount, attendance & payroll cost metrics." />} />
            <Route path="/branches" element={<EnterprisePage title="Multi-Hospital / Multi-Branch" endpoint="branches" subtitle="Branch isolation, users & patient counts." />} />
            <Route path="/offline-sync" element={<EnterprisePage title="Offline Mode / Sync" endpoint="offline-sync" subtitle="PWA caching strategies & sync state." />} />
            <Route path="/disaster-recovery" element={<EnterprisePage title="Disaster Recovery & Continuity" endpoint="disaster-recovery" subtitle="RTO/RPO drills & backup verification logs." />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </ErrorBoundary>
  );
}
