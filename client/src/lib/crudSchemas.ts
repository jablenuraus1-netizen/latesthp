import { CrudResourceConfig } from '../components/ui/CrudModule';

export const CRUD_MODULES: Record<string, { title: string; subtitle: string; resources: CrudResourceConfig[] }> = {
  icu: {
    title: 'ICU / Critical Care',
    subtitle: 'SOFA / NEWS2 scoring & ventilator telemetry.',
    resources: [
      { key: 'icuRecords', label: 'ICU Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'sofaScore', label: 'SOFA Score', type: 'number', defaultValue: 0 },
        { name: 'news2Score', label: 'NEWS2 Score', type: 'number', defaultValue: 0 },
        { name: 'notes', label: 'Clinical Notes', type: 'textarea' },
      ]},
      { key: 'ventilatorLogs', label: 'Ventilator Logs', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'mode', label: 'Mode', type: 'select', options: ['AC/VC', 'PSV', 'SIMV', 'CPAP'], required: true },
        { name: 'fio2', label: 'FiO2 (0.21–1.0)', type: 'number', required: true, defaultValue: 0.4 },
        { name: 'peep', label: 'PEEP', type: 'number', required: true, defaultValue: 6 },
        { name: 'tidalVolume', label: 'Tidal Volume (mL)', type: 'number', required: true, defaultValue: 480 },
      ]},
    ],
  },
  nursing: {
    title: 'Nursing Station',
    subtitle: 'Ward care plans & Medication Administration Record (MAR).',
    resources: [
      { key: 'nursingCarePlans', label: 'Care Plans', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'plan', label: 'Care Plan', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'COMPLETED', 'HOLD'], defaultValue: 'ACTIVE' },
      ]},
      { key: 'marRecords', label: 'MAR Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'medication', label: 'Medication', required: true },
        { name: 'dose', label: 'Dose', required: true },
        { name: 'administeredBy', label: 'Administered By' },
      ]},
    ],
  },
  'blood-bank': {
    title: 'Blood Bank & Transfusion',
    subtitle: 'Donor registry, component inventory, and crossmatch logs.',
    resources: [
      { key: 'bloodDonors', label: 'Blood Donors', fields: [
        { name: 'fullName', label: 'Full Name', required: true },
        { name: 'bloodGroup', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'], required: true },
        { name: 'phone', label: 'Phone', required: true },
      ]},
      { key: 'bloodUnits', label: 'Blood Units', fields: [
        { name: 'bagCode', label: 'Bag Code', required: true },
        { name: 'bloodGroup', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'], required: true },
        { name: 'component', label: 'Component', type: 'select', options: ['PRBC', 'FFP', 'PLATELET', 'WHOLE'], required: true },
        { name: 'expiryDate', label: 'Expiry Date', type: 'date', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['AVAILABLE', 'RESERVED', 'TRANSFUSED', 'EXPIRED'], defaultValue: 'AVAILABLE' },
      ]},
    ],
  },
  dialysis: {
    title: 'Dialysis / Renal Care',
    subtitle: 'Machine assignment, zone segregation & Kt/V adequacy.',
    resources: [{ key: 'dialysisSessions', label: 'Dialysis Sessions', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'machineCode', label: 'Machine Code', required: true },
      { name: 'zone', label: 'Zone', type: 'select', options: ['NEGATIVE', 'POSITIVE'], defaultValue: 'NEGATIVE' },
      { name: 'ktvValue', label: 'Kt/V Value', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ]}],
  },
  oncology: {
    title: 'Oncology / Chemotherapy',
    subtitle: 'Protocol regimens, cycle tracking & toxicity grading.',
    resources: [{ key: 'chemoProtocols', label: 'Chemo Protocols', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'regimen', label: 'Regimen', required: true },
      { name: 'cycle', label: 'Current Cycle', type: 'number', defaultValue: 1 },
      { name: 'totalCycles', label: 'Total Cycles', type: 'number', defaultValue: 6 },
      { name: 'toxicity', label: 'Toxicity Grade' },
      { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'COMPLETED', 'HOLD'], defaultValue: 'ACTIVE' },
    ]}],
  },
  maternity: {
    title: 'Maternity / Antenatal',
    subtitle: 'Pregnancy records, antenatal visits & EDD tracking.',
    resources: [
      { key: 'pregnancyRecords', label: 'Pregnancy Records', fields: [
        { name: 'patientId', label: 'Patient ID', required: true },
        { name: 'lmpDate', label: 'LMP Date', type: 'date', required: true },
        { name: 'eddDate', label: 'EDD Date', type: 'date', required: true },
        { name: 'gravida', label: 'Gravida', type: 'number', defaultValue: 1 },
        { name: 'para', label: 'Para', type: 'number', defaultValue: 0 },
      ]},
      { key: 'antenatalVisits', label: 'Antenatal Visits', fields: [
        { name: 'pregnancyRecordId', label: 'Pregnancy Record ID', required: true },
        { name: 'gestationWeeks', label: 'Gestation Weeks', type: 'number', required: true },
        { name: 'weightKg', label: 'Weight (kg)', type: 'number' },
        { name: 'bloodPressure', label: 'Blood Pressure' },
        { name: 'fetalHeartRate', label: 'Fetal HR (bpm)', type: 'number' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ]},
    ],
  },
  dental: {
    title: 'Dental',
    subtitle: 'Universal tooth numbering chart (1–32) & procedures.',
    resources: [{ key: 'toothCharts', label: 'Tooth Chart Entries', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'toothNumber', label: 'Tooth # (1–32)', type: 'number', required: true },
      { name: 'condition', label: 'Condition', required: true },
      { name: 'procedure', label: 'Planned Procedure' },
    ]}],
  },
  ophthalmology: {
    title: 'Ophthalmology',
    subtitle: 'Visual acuity, intraocular pressure & refraction.',
    resources: [{ key: 'eyeRecords', label: 'Eye Records', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'vaRight', label: 'VA Right (e.g. 6/6)' },
      { name: 'vaLeft', label: 'VA Left (e.g. 6/9)' },
      { name: 'iopRight', label: 'IOP Right', type: 'number' },
      { name: 'iopLeft', label: 'IOP Left', type: 'number' },
      { name: 'prescription', label: 'Refraction Rx' },
    ]}],
  },
  physio: {
    title: 'Physiotherapy & Rehab',
    subtitle: 'Treatment plans, sessions & outcomes.',
    resources: [{ key: 'physioSessions', label: 'Physio Sessions', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'therapist', label: 'Therapist' },
      { name: 'plan', label: 'Treatment Plan', required: true },
      { name: 'outcome', label: 'Outcome' },
    ]}],
  },
  dietary: {
    title: 'Dietary & Nutrition',
    subtitle: 'Therapeutic diet orders & SGA/MNA/MUST screening.',
    resources: [{ key: 'dietOrders', label: 'Diet Orders', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'dietType', label: 'Diet Type', required: true },
      { name: 'screening', label: 'Screening Tool', type: 'select', options: ['MUST', 'SGA', 'MNA'] },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ]}],
  },
  endoscopy: {
    title: 'Endoscopy',
    subtitle: 'Scope tracking, procedures & clinical findings.',
    resources: [{ key: 'endoscopyProcedures', label: 'Endoscopy Procedures', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'scopeCode', label: 'Scope Code', required: true },
      { name: 'procedure', label: 'Procedure', required: true },
      { name: 'findings', label: 'Findings', type: 'textarea' },
    ]}],
  },
  cardiology: {
    title: 'Cardiology Diagnostics',
    subtitle: 'ECG, Echo, Stress Test, Holter & Cath Lab studies.',
    resources: [{ key: 'cardiologyStudies', label: 'Cardiology Studies', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'studyType', label: 'Study Type', type: 'select', options: ['ECG', 'ECHO', 'STRESS', 'HOLTER', 'CATH'], required: true },
      { name: 'findings', label: 'Findings', type: 'textarea' },
    ]}],
  },
  'lis-qc': {
    title: 'LIS Analyzer QC',
    subtitle: 'Daily laboratory quality control samples.',
    resources: [{ key: 'qcSamples', label: 'QC Samples', fields: [
      { name: 'analyzer', label: 'Analyzer', required: true },
      { name: 'controlLot', label: 'Control Lot', required: true },
      { name: 'result', label: 'Result', type: 'number', required: true },
      { name: 'expected', label: 'Expected', type: 'number', required: true },
      { name: 'passed', label: 'Passed QC', type: 'checkbox', defaultValue: true },
    ]}],
  },
  cssd: {
    title: 'CSSD Sterilization',
    subtitle: 'Autoclave cycle logs, biological indicators & instrument sets.',
    resources: [
      { key: 'cssdCycles', label: 'Sterilization Cycles', fields: [
        { name: 'cycleNumber', label: 'Cycle Number', required: true },
        { name: 'sterilizer', label: 'Sterilizer', required: true },
        { name: 'indicatorOk', label: 'Indicator Passed', type: 'checkbox', defaultValue: true },
      ], pdfAction: { path: (id) => `/ops/cssd/${id}/pdf`, filename: (id) => `cssd-${id}.pdf`, label: 'Cycle PDF' } },
      { key: 'instrumentSets', label: 'Instrument Sets', fields: [
        { name: 'code', label: 'Set Code', required: true },
        { name: 'name', label: 'Set Name', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['STERILE', 'IN_USE', 'DIRTY'], defaultValue: 'STERILE' },
      ]},
    ],
  },
  ipc: {
    title: 'Infection Control (IPC)',
    subtitle: 'HAI surveillance, isolation flags & notifiable organisms.',
    resources: [{ key: 'infectionSurveillance', label: 'IPC Cases', fields: [
      { name: 'wardName', label: 'Ward Name', required: true },
      { name: 'organism', label: 'Organism', required: true },
      { name: 'isolated', label: 'Patient Isolated', type: 'checkbox', defaultValue: false },
    ]}],
  },
  biomedical: {
    title: 'Biomedical Equipment',
    subtitle: 'Clinical asset register & calibration schedules.',
    resources: [{ key: 'biomedicalAssets', label: 'Biomedical Assets', fields: [
      { name: 'assetCode', label: 'Asset Code', required: true },
      { name: 'name', label: 'Equipment Name', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'nextCalibration', label: 'Next Calibration', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: ['OPERATIONAL', 'MAINTENANCE', 'RETIRED'], defaultValue: 'OPERATIONAL' },
    ]}],
  },
  coding: {
    title: 'Medical Coding & DRG',
    subtitle: 'ICD-10/11 & DRG weights for reimbursement.',
    resources: [{ key: 'drgCodes', label: 'DRG Codes', fields: [
      { name: 'code', label: 'DRG Code', required: true },
      { name: 'description', label: 'Description', required: true },
      { name: 'weight', label: 'Weight', type: 'number', defaultValue: 1 },
    ]}],
  },
  mortuary: {
    title: 'Mortuary Management',
    subtitle: 'Compartment tracking, release workflow & death certificates.',
    resources: [{ key: 'mortuary', label: 'Mortuary Records', fields: [
      { name: 'compartment', label: 'Compartment', required: true },
      { name: 'deceasedName', label: 'Deceased Name', required: true },
      { name: 'dateOfDeath', label: 'Date of Death', type: 'date', required: true },
      { name: 'causeOfDeath', label: 'Cause of Death' },
      { name: 'status', label: 'Status', type: 'select', options: ['OCCUPIED', 'RELEASED'], defaultValue: 'OCCUPIED' },
    ], pdfAction: { path: (id) => `/ops/mortuary/${id}/death-cert`, filename: (id) => `death-cert-${id}.pdf`, label: 'Death Cert' } }],
  },
  housekeeping: {
    title: 'Housekeeping & Sanitation',
    subtitle: 'Zone cleaning schedules & IPC turnaround logs.',
    resources: [{ key: 'housekeepingTasks', label: 'Housekeeping Tasks', fields: [
      { name: 'zone', label: 'Zone', required: true },
      { name: 'taskType', label: 'Task Type', required: true },
      { name: 'assignedTo', label: 'Assigned To' },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'IN_PROGRESS', 'COMPLETED'], defaultValue: 'PENDING' },
    ]}],
  },
  linen: {
    title: 'Laundry & Linen',
    subtitle: 'Par-level management & soiled linen tracking.',
    resources: [{ key: 'linenInventory', label: 'Linen Inventory', fields: [
      { name: 'itemName', label: 'Item Name', required: true },
      { name: 'parLevel', label: 'Par Level', type: 'number', required: true },
      { name: 'inStock', label: 'In Stock', type: 'number', required: true },
      { name: 'soiled', label: 'Soiled', type: 'number', defaultValue: 0 },
    ]}],
  },
  visitors: {
    title: 'Security & Visitors',
    subtitle: 'Visitor check-in/out logs & badge tracking.',
    resources: [{ key: 'visitorLogs', label: 'Visitor Logs', fields: [
      { name: 'photoUrl', label: 'Photo', type: 'photo', category: 'visitors' },
      { name: 'visitorName', label: 'Visitor Name', required: true },
      { name: 'badgeNumber', label: 'Badge Number', required: true },
      { name: 'visiting', label: 'Visiting Patient / Ward', required: true },
    ]}],
  },
  facility: {
    title: 'Facility & Infrastructure',
    subtitle: 'HVAC, electrical, plumbing & fire safety work orders.',
    resources: [{ key: 'facilityWorkOrders', label: 'Work Orders', fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ['HVAC', 'PLUMBING', 'ELECTRICAL', 'FIRE'], required: true },
      { name: 'priority', label: 'Priority', type: 'select', options: ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'], defaultValue: 'NORMAL' },
      { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'CLOSED'], defaultValue: 'OPEN' },
    ]}],
  },
  transport: {
    title: 'Transport & Fleet',
    subtitle: 'Non-ambulance vehicles & driver assignments.',
    resources: [{ key: 'vehicles', label: 'Vehicles', fields: [
      { name: 'plateNumber', label: 'Plate Number', required: true },
      { name: 'type', label: 'Vehicle Type', required: true },
      { name: 'driverName', label: 'Driver Name' },
      { name: 'status', label: 'Status', type: 'select', options: ['AVAILABLE', 'IN_USE', 'MAINTENANCE'], defaultValue: 'AVAILABLE' },
    ]}],
  },
  cafeteria: {
    title: 'Cafeteria / Food Services',
    subtitle: 'Patient therapeutic meals & staff POS menu.',
    resources: [{ key: 'cafeteriaMenu', label: 'Menu Items', fields: [
      { name: 'name', label: 'Item Name', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'price', label: 'Price (৳)', type: 'number', required: true },
      { name: 'available', label: 'Available', type: 'checkbox', defaultValue: true },
    ]}],
  },
  parking: {
    title: 'Parking Management',
    subtitle: 'Slot allocation across staff & visitor zones.',
    resources: [{ key: 'parkingSlots', label: 'Parking Slots', fields: [
      { name: 'slotCode', label: 'Slot Code', required: true },
      { name: 'zone', label: 'Zone', type: 'select', options: ['Staff', 'Visitor', 'Emergency', 'VIP'], required: true },
      { name: 'occupiedBy', label: 'Occupied By' },
      { name: 'status', label: 'Status', type: 'select', options: ['FREE', 'OCCUPIED', 'RESERVED'], defaultValue: 'FREE' },
    ]}],
  },
  'fixed-assets': {
    title: 'Fixed Assets Management',
    subtitle: 'Asset register, acquisition cost & depreciation.',
    resources: [{ key: 'fixedAssets', label: 'Fixed Assets', fields: [
      { name: 'assetTag', label: 'Asset Tag', required: true },
      { name: 'name', label: 'Asset Name', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'purchaseCost', label: 'Purchase Cost', type: 'number', required: true },
      { name: 'purchaseDate', label: 'Purchase Date', type: 'date', required: true },
      { name: 'depreciation', label: 'Depreciation', type: 'number', defaultValue: 0 },
    ]}],
  },
  'tax-compliance': {
    title: 'e-Invoicing & Tax Compliance',
    subtitle: 'VAT/GST statutory filings & periods.',
    resources: [{ key: 'taxFilings', label: 'Tax Filings', fields: [
      { name: 'period', label: 'Period (e.g. 2026-Q4)', required: true },
      { name: 'taxType', label: 'Tax Type', type: 'select', options: ['VAT', 'GST'], required: true },
      { name: 'amount', label: 'Amount (৳)', type: 'number', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'FILED', 'PAID'], defaultValue: 'PENDING' },
    ]}],
  },
  quality: {
    title: 'Quality & Accreditation',
    subtitle: 'NABH/JCI indicators, audits, CAPAs & incidents.',
    resources: [
      { key: 'qualityIndicators', label: 'Quality Indicators', fields: [
        { name: 'name', label: 'Indicator Name', required: true },
        { name: 'target', label: 'Target', type: 'number', required: true },
        { name: 'actual', label: 'Actual', type: 'number', required: true },
        { name: 'unit', label: 'Unit', required: true },
        { name: 'period', label: 'Period', required: true },
      ]},
      { key: 'qualityAudits', label: 'Quality Audits', fields: [
        { name: 'standard', label: 'Standard', type: 'select', options: ['NABH', 'JCI', 'ISO'], required: true },
        { name: 'area', label: 'Area', required: true },
        { name: 'score', label: 'Score (%)', type: 'number', required: true },
        { name: 'findings', label: 'Findings', type: 'textarea' },
      ], pdfAction: { path: (id) => `/enterprise/quality/${id}/pdf`, filename: (id) => `quality-audit-${id}.pdf`, label: 'Audit PDF' } },
      { key: 'capas', label: 'CAPA Tracker', fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'rootCause', label: 'Root Cause', required: true },
        { name: 'actionPlan', label: 'Action Plan', type: 'textarea', required: true },
        { name: 'owner', label: 'Owner' },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'CLOSED'], defaultValue: 'OPEN' },
      ]},
      { key: 'incidents', label: 'Incident Reports', fields: [
        { name: 'type', label: 'Type', required: true },
        { name: 'severity', label: 'Severity', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'SENTINEL'], required: true },
        { name: 'description', label: 'Description', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'INVESTIGATING', 'CLOSED'], defaultValue: 'OPEN' },
      ]},
    ],
  },
  consents: {
    title: 'Consent Management',
    subtitle: 'Procedure, privacy & research consent tracking.',
    resources: [{ key: 'consents', label: 'Consents', fields: [
      { name: 'patientId', label: 'Patient ID', required: true },
      { name: 'consentType', label: 'Type', type: 'select', options: ['PROCEDURE', 'DATA_PRIVACY', 'RESEARCH', 'TRANSFUSION'], required: true },
      { name: 'title', label: 'Title', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['GRANTED', 'WITHDRAWN', 'EXPIRED'], defaultValue: 'GRANTED' },
    ]}],
  },
  grievances: {
    title: 'Grievances & Feedback',
    subtitle: 'Patient complaints, SLA status & NPS ratings.',
    resources: [
      { key: 'grievances', label: 'Grievances', fields: [
        { name: 'source', label: 'Source', type: 'select', options: ['WEB', 'QR', 'SMS', 'DESK'], required: true },
        { name: 'category', label: 'Category', required: true },
        { name: 'summary', label: 'Summary', type: 'textarea', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], defaultValue: 'OPEN' },
      ]},
      { key: 'feedback', label: 'Patient Feedback', fields: [
        { name: 'rating', label: 'Rating (1–5)', type: 'number', required: true },
        { name: 'npsScore', label: 'NPS (0–10)', type: 'number' },
        { name: 'comment', label: 'Comment', type: 'textarea' },
      ]},
    ],
  },
  'clinical-audit': {
    title: 'Clinical Audit & Research',
    subtitle: 'Clinical compliance reviews & outcomes.',
    resources: [{ key: 'clinicalAudits', label: 'Clinical Audits', fields: [
      { name: 'title', label: 'Audit Title', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'sampleSize', label: 'Sample Size', type: 'number', required: true },
      { name: 'compliance', label: 'Compliance (%)', type: 'number', required: true },
    ]}],
  },
  interop: {
    title: 'Integration Engine (HL7 / FHIR)',
    subtitle: 'Endpoints, HL7 v2 messages & FHIR R4 resources.',
    resources: [
      { key: 'integrationEndpoints', label: 'Integration Endpoints', fields: [
        { name: 'name', label: 'Endpoint Name', required: true },
        { name: 'protocol', label: 'Protocol', type: 'select', options: ['HL7_V2', 'FHIR_R4', 'REST'], required: true },
        { name: 'url', label: 'URL / Host', required: true },
        { name: 'isActive', label: 'Active', type: 'checkbox', defaultValue: true },
      ]},
    ],
  },
  crm: {
    title: 'CRM & Campaigns',
    subtitle: 'Leads, referral sources & outreach campaigns.',
    resources: [
      { key: 'leads', label: 'Leads', fields: [
        { name: 'name', label: 'Lead Name', required: true },
        { name: 'phone', label: 'Phone', required: true },
        { name: 'source', label: 'Source', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED'], defaultValue: 'NEW' },
      ]},
      { key: 'campaigns', label: 'Campaigns', fields: [
        { name: 'name', label: 'Campaign Name', required: true },
        { name: 'channel', label: 'Channel', required: true },
        { name: 'reach', label: 'Reach', type: 'number', defaultValue: 0 },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'PAUSED', 'COMPLETED'], defaultValue: 'ACTIVE' },
      ]},
    ],
  },
  referrals: {
    title: 'Referral Management',
    subtitle: 'Inbound & outbound provider referral tracking.',
    resources: [{ key: 'referrals', label: 'Referrals', fields: [
      { name: 'patientId', label: 'Patient ID (optional)' },
      { name: 'direction', label: 'Direction', type: 'select', options: ['INBOUND', 'OUTBOUND'], required: true },
      { name: 'provider', label: 'Referring Provider', required: true },
      { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'ACCEPTED', 'COMPLETED'], defaultValue: 'PENDING' },
    ]}],
  },
  'health-packages': {
    title: 'Health Checkup Packages',
    subtitle: 'Bundled wellness & preventive screening plans.',
    resources: [{ key: 'healthPackages', label: 'Health Packages', fields: [
      { name: 'name', label: 'Package Name', required: true },
      { name: 'description', label: 'Included Tests', type: 'textarea' },
      { name: 'price', label: 'Price (৳)', type: 'number', required: true },
      { name: 'isActive', label: 'Active', type: 'checkbox', defaultValue: true },
    ]}],
  },
  recruitment: {
    title: 'Recruitment / ATS',
    subtitle: 'Open requisitions, vacancies & applicants.',
    resources: [{ key: 'recruitments', label: 'Job Requisitions', fields: [
      { name: 'jobTitle', label: 'Job Title', required: true },
      { name: 'department', label: 'Department', required: true },
      { name: 'vacancies', label: 'Vacancies', type: 'number', defaultValue: 1 },
      { name: 'applicants', label: 'Applicants', type: 'number', defaultValue: 0 },
      { name: 'status', label: 'Status', type: 'select', options: ['OPEN', 'INTERVIEWING', 'CLOSED'], defaultValue: 'OPEN' },
    ]}],
  },
  training: {
    title: 'Training & Competency',
    subtitle: 'Mandatory certifications & scores.',
    resources: [{ key: 'trainingRecords', label: 'Training Records', fields: [
      { name: 'employeeId', label: 'Employee ID', required: true },
      { name: 'title', label: 'Course Title', required: true },
      { name: 'category', label: 'Category', required: true },
      { name: 'score', label: 'Score (%)', type: 'number' },
      { name: 'status', label: 'Status', type: 'select', options: ['SCHEDULED', 'COMPLETED', 'EXPIRED'], defaultValue: 'SCHEDULED' },
    ]}],
  },
  credentialing: {
    title: 'Credentialing & Privileging',
    subtitle: 'License verification & clinical privileges.',
    resources: [
      { key: 'credentials', label: 'Credentials', fields: [
        { name: 'employeeId', label: 'Employee ID', required: true },
        { name: 'name', label: 'Credential Name', required: true },
        { name: 'issuer', label: 'Issuer', required: true },
        { name: 'verified', label: 'Verified', type: 'checkbox', defaultValue: true },
      ]},
      { key: 'privileges', label: 'Privileges', fields: [
        { name: 'employeeId', label: 'Employee ID', required: true },
        { name: 'privilege', label: 'Privilege', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'SUSPENDED'], defaultValue: 'ACTIVE' },
      ]},
    ],
  },
  branches: {
    title: 'Multi-Hospital / Multi-Branch',
    subtitle: 'Hospital branch management & tenant isolation.',
    resources: [{ key: 'branches', label: 'Branches', fields: [
      { name: 'code', label: 'Branch Code', required: true },
      { name: 'name', label: 'Branch Name', required: true },
      { name: 'city', label: 'City', required: true },
      { name: 'isMain', label: 'Main Campus', type: 'checkbox', defaultValue: false },
    ]}],
  },
  'disaster-recovery': {
    title: 'Disaster Recovery & Continuity',
    subtitle: 'RTO/RPO drills & failover verification logs.',
    resources: [{ key: 'drDrills', label: 'DR Drills', fields: [
      { name: 'rtoMinutes', label: 'RTO (minutes)', type: 'number', required: true },
      { name: 'rpoMinutes', label: 'RPO (minutes)', type: 'number', required: true },
      { name: 'passed', label: 'Passed Drill', type: 'checkbox', defaultValue: true },
    ]}],
  },

  'cost-accounting': {
    title: 'Cost & Budgeting',
    subtitle: 'Department fiscal budgets, allocations, and spend tracking.',
    resources: [
      { key: 'budgets', label: 'Department Budgets', fields: [
        { name: 'departmentId', label: 'Department ID', required: true },
        { name: 'fiscalYear', label: 'Fiscal Year', type: 'number', required: true, defaultValue: 2026 },
        { name: 'allocated', label: 'Allocated (৳)', type: 'number', required: true, defaultValue: 50000 },
        { name: 'spent', label: 'Spent (৳)', type: 'number', defaultValue: 0 },
      ]},
    ],
  },
  'payer-contracts': {
    title: 'Payer / TPA Contracts',
    subtitle: 'Manage insurance payer agreements and fee schedules.',
    resources: [
      { key: 'payerContracts', label: 'Payer Contracts', fields: [
        { name: 'providerId', label: 'Insurance Provider ID', required: true },
        { name: 'name', label: 'Contract Name', required: true },
        { name: 'feeSchedule', label: 'Fee Schedule' },
        { name: 'validFrom', label: 'Valid From', type: 'date', required: true },
        { name: 'validUntil', label: 'Valid Until', type: 'date', required: true },
      ]},
    ],
  },
  mpi: {
    title: 'Master Patient Index (MPI)',
    subtitle: 'Review potential duplicate patient matches and merge decisions.',
    resources: [
      { key: 'mpiMatches', label: 'MPI Matches', fields: [
        { name: 'patientAId', label: 'Patient A ID', required: true },
        { name: 'patientBId', label: 'Patient B ID', required: true },
        { name: 'confidence', label: 'Confidence (0–100)', type: 'number', required: true, defaultValue: 85 },
        { name: 'status', label: 'Status', type: 'select', options: ['PENDING', 'MERGED', 'REJECTED'], defaultValue: 'PENDING' },
      ]},
    ],
  },
  dms: {
    title: 'Document Management (DMS)',
    subtitle: 'Patient and hospital document registry with versioning and legal hold.',
    resources: [
      { key: 'documents', label: 'Documents', fields: [
        { name: 'patientId', label: 'Patient ID (optional)' },
        { name: 'title', label: 'Document Title', required: true },
        { name: 'category', label: 'Category', type: 'select', options: ['CLINICAL', 'CONSENT', 'LAB', 'REFERRAL', 'ADMIN', 'LEGAL'], required: true, defaultValue: 'CLINICAL' },
        { name: 'version', label: 'Version', type: 'number', defaultValue: 1 },
        { name: 'fileUrl', label: 'File URL / Path', required: true },
        { name: 'mimeType', label: 'MIME Type', defaultValue: 'application/pdf' },
        { name: 'uploadedBy', label: 'Uploaded By' },
      ]},
    ],
  },
  iot: {
    title: 'IoT / Device Feeds',
    subtitle: 'Telemetry feeds from bedside monitors and medical devices.',
    resources: [
      { key: 'deviceFeeds', label: 'Device Telemetry', fields: [
        { name: 'deviceCode', label: 'Device Code', required: true },
        { name: 'patientId', label: 'Patient ID (optional)' },
        { name: 'metric', label: 'Metric (e.g. SpO2, HR, BP)', required: true },
        { name: 'value', label: 'Reading Value', required: true },
      ]},
    ],
  },
};
