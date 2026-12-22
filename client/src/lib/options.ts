export const DOCTOR_SPECIALTIES = [
  'Anesthesiology',
  'Cardiology',
  'Critical Care',
  'Dermatology',
  'Emergency & Trauma Medicine',
  'Endocrinology',
  'Gastroenterology',
  'General & Laparoscopic Surgery',
  'Hematology',
  'Internal Medicine',
  'Interventional Cardiology',
  'Nephrology',
  'Neurology & Stroke Care',
  'Obstetrics & Gynecology',
  'Oncology',
  'Ophthalmology',
  'Orthopedic Surgery',
  'Otolaryngology (ENT)',
  'Pediatric Medicine',
  'Psychiatry',
  'Pulmonology',
  'Radiology',
  'Urology',
] as const;

export const DOCTOR_DESIGNATIONS = [
  'Attending Physician',
  'Chief Consultant',
  'Clinical Specialist',
  'Consultant Doctor',
  'Consultant General Surgeon',
  'Consultant Neurologist',
  'Consultant OB/GYN',
  'Consultant Orthopedic Surgeon',
  'ER Attending Physician',
  'Medical Officer',
  'Resident Physician',
  'Senior Cardiologist',
  'Senior Consultant',
  'Senior Internist',
  'Senior Pediatrician',
] as const;

export const STAFF_DESIGNATIONS = [
  ...DOCTOR_DESIGNATIONS,
  'Billing Officer',
  'Blood Bank Officer',
  'Charge Nurse',
  'Clinical Pharmacist',
  'CSSD Technician',
  'Front Desk Coordinator',
  'HR Coordinator',
  'Inventory Officer',
  'IT Systems Analyst',
  'Lab Technologist',
  'Medical Records Officer',
  'Patient Relations Officer',
  'Quality Officer',
  'Radiologic Technologist',
  'Registered Nurse',
  'Senior Accountant',
  'Ward Supervisor',
] as const;

export const BLOOD_GROUPS = ['A+', 'A-', 'AB+', 'AB-', 'B+', 'B-', 'O+', 'O-'] as const;

export const GUARDIAN_RELATIONS = [
  'Daughter',
  'Father',
  'Legal Guardian',
  'Mother',
  'Other',
  'Sibling',
  'Son',
  'Spouse',
] as const;

export const DOSAGE_ROUTES = [
  'IM',
  'INHALATION',
  'IV',
  'NASAL',
  'OPHTHALMIC',
  'ORAL',
  'OTIC',
  'RECTAL',
  'SUBCUTANEOUS',
  'SUBLINGUAL',
  'TOPICAL',
] as const;

export const MEDICATION_CATEGORIES = [
  'Analgesics',
  'Antibiotics',
  'Anticoagulants',
  'Antidiabetics',
  'Antihypertensives',
  'Cardiovascular',
  'Gastrointestinal',
  'IV Fluids & Electrolytes',
  'Oncology',
  'Respiratory',
  'Steroids',
  'Vitamins & Supplements',
] as const;

export const ASSET_CATEGORIES = [
  'Biomedical Equipment',
  'Diagnostic Imaging',
  'Facility & HVAC',
  'Furniture & Fixtures',
  'IT & Servers',
  'Laboratory Equipment',
  'Surgical Instruments',
  'Vehicles & Ambulances',
] as const;

export const TRAINING_CATEGORIES = [
  'Clinical Safety',
  'Compliance & Ethics',
  'Emergency & Life Support',
  'Equipment & Tech',
  'Infection Control',
  'Medication Safety',
  'Nursing Care',
  'Patient Privacy',
] as const;

export const QUALITY_INDICATOR_CATEGORIES = [
  'Clinical Outcomes',
  'Diagnostic Accuracy',
  'Infection Control',
  'Medication Safety',
  'Operational Efficiency',
  'Patient Safety',
  'Surgical Safety',
] as const;

export const QUALITY_INDICATOR_UNITS = [
  '%',
  'Days',
  'Events / 1,000 Patient-Days',
  'Hours',
  'Minutes',
  'Score (0–10)',
  'Seconds',
] as const;

export const HOSPITAL_DEPARTMENT_NAMES = [
  'Administration & HR',
  'Cardiology',
  'Critical Care',
  'Emergency Medicine',
  'General Surgery',
  'Internal Medicine',
  'Laboratory',
  'Neurology',
  'Obstetrics & Gynecology',
  'Orthopedics',
  'Pediatrics',
  'Pharmacy',
  'Radiology',
] as const;
