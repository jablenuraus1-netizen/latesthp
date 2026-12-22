
Object.defineProperty(exports, "__esModule", { value: true });

const {
  Decimal,
  objectEnumValues,
  makeStrictEnum,
  Public,
  getRuntime,
  skip
} = require('./runtime/index-browser.js')


const Prisma = {}

exports.Prisma = Prisma
exports.$Enums = {}

/**
 * Prisma Client JS version: 5.22.0
 * Query Engine version: 605197351a3c8bdd595af2d2a9bc3025bca48ea2
 */
Prisma.prismaVersion = {
  client: "5.22.0",
  engine: "605197351a3c8bdd595af2d2a9bc3025bca48ea2"
}

Prisma.PrismaClientKnownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientKnownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)};
Prisma.PrismaClientUnknownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientUnknownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientRustPanicError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientRustPanicError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientInitializationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientInitializationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientValidationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientValidationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.NotFoundError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`NotFoundError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.Decimal = Decimal

/**
 * Re-export of sql-template-tag
 */
Prisma.sql = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`sqltag is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.empty = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`empty is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.join = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`join is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.raw = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`raw is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.validator = Public.validator

/**
* Extensions
*/
Prisma.getExtensionContext = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.getExtensionContext is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.defineExtension = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.defineExtension is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}

/**
 * Shorthand utilities for JSON filtering
 */
Prisma.DbNull = objectEnumValues.instances.DbNull
Prisma.JsonNull = objectEnumValues.instances.JsonNull
Prisma.AnyNull = objectEnumValues.instances.AnyNull

Prisma.NullTypes = {
  DbNull: objectEnumValues.classes.DbNull,
  JsonNull: objectEnumValues.classes.JsonNull,
  AnyNull: objectEnumValues.classes.AnyNull
}



/**
 * Enums
 */

exports.Prisma.TransactionIsolationLevel = makeStrictEnum({
  Serializable: 'Serializable'
});

exports.Prisma.UserScalarFieldEnum = {
  id: 'id',
  email: 'email',
  passwordHash: 'passwordHash',
  firstName: 'firstName',
  lastName: 'lastName',
  phone: 'phone',
  avatarUrl: 'avatarUrl',
  isActive: 'isActive',
  twoFactorEnabled: 'twoFactorEnabled',
  twoFactorSecret: 'twoFactorSecret',
  refreshTokenHash: 'refreshTokenHash',
  resetToken: 'resetToken',
  resetTokenExpiresAt: 'resetTokenExpiresAt',
  lastLoginAt: 'lastLoginAt',
  branchId: 'branchId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.RoleScalarFieldEnum = {
  id: 'id',
  name: 'name',
  description: 'description',
  isSystem: 'isSystem',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PermissionScalarFieldEnum = {
  id: 'id',
  code: 'code',
  module: 'module',
  description: 'description',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.UserRoleScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  roleId: 'roleId',
  createdAt: 'createdAt'
};

exports.Prisma.RolePermissionScalarFieldEnum = {
  id: 'id',
  roleId: 'roleId',
  permissionId: 'permissionId',
  createdAt: 'createdAt'
};

exports.Prisma.AuditLogScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  action: 'action',
  entity: 'entity',
  entityId: 'entityId',
  beforeJson: 'beforeJson',
  afterJson: 'afterJson',
  ipAddress: 'ipAddress',
  userAgent: 'userAgent',
  createdAt: 'createdAt'
};

exports.Prisma.DepartmentScalarFieldEnum = {
  id: 'id',
  code: 'code',
  name: 'name',
  description: 'description',
  headId: 'headId',
  budget: 'budget',
  branchId: 'branchId',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.EmployeeScalarFieldEnum = {
  id: 'id',
  employeeCode: 'employeeCode',
  userId: 'userId',
  departmentId: 'departmentId',
  firstName: 'firstName',
  lastName: 'lastName',
  email: 'email',
  phone: 'phone',
  gender: 'gender',
  dateOfBirth: 'dateOfBirth',
  address: 'address',
  designation: 'designation',
  specialization: 'specialization',
  licenseNumber: 'licenseNumber',
  licenseExpiry: 'licenseExpiry',
  employmentType: 'employmentType',
  status: 'status',
  deactivationReason: 'deactivationReason',
  hireDate: 'hireDate',
  baseSalary: 'baseSalary',
  consultationFee: 'consultationFee',
  followUpFee: 'followUpFee',
  bankAccount: 'bankAccount',
  taxId: 'taxId',
  emergencyContact: 'emergencyContact',
  avatarUrl: 'avatarUrl',
  managerId: 'managerId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.EmployeeDocumentScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  title: 'title',
  docType: 'docType',
  fileUrl: 'fileUrl',
  uploadedAt: 'uploadedAt'
};

exports.Prisma.AttendanceScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  date: 'date',
  checkIn: 'checkIn',
  checkOut: 'checkOut',
  status: 'status',
  overtime: 'overtime',
  notes: 'notes',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.LeaveRequestScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  leaveType: 'leaveType',
  startDate: 'startDate',
  endDate: 'endDate',
  days: 'days',
  reason: 'reason',
  status: 'status',
  approverId: 'approverId',
  reviewNote: 'reviewNote',
  attachment: 'attachment',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.LeaveBalanceScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  year: 'year',
  leaveType: 'leaveType',
  allocated: 'allocated',
  used: 'used',
  remaining: 'remaining',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ShiftScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  date: 'date',
  shiftType: 'shiftType',
  startTime: 'startTime',
  endTime: 'endTime',
  wardName: 'wardName',
  status: 'status',
  swapWithId: 'swapWithId',
  notes: 'notes',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PayrollScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  month: 'month',
  year: 'year',
  workingDays: 'workingDays',
  presentDays: 'presentDays',
  baseSalary: 'baseSalary',
  allowances: 'allowances',
  overtimePay: 'overtimePay',
  grossSalary: 'grossSalary',
  taxDeduction: 'taxDeduction',
  pfDeduction: 'pfDeduction',
  otherDeduction: 'otherDeduction',
  netSalary: 'netSalary',
  status: 'status',
  paidAt: 'paidAt',
  notes: 'notes',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PerformanceReviewScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  reviewerId: 'reviewerId',
  period: 'period',
  rating: 'rating',
  strengths: 'strengths',
  improvements: 'improvements',
  goals: 'goals',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.RecruitmentScalarFieldEnum = {
  id: 'id',
  jobTitle: 'jobTitle',
  department: 'department',
  vacancies: 'vacancies',
  status: 'status',
  description: 'description',
  applicants: 'applicants',
  closingDate: 'closingDate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.TrainingRecordScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  title: 'title',
  category: 'category',
  provider: 'provider',
  completedAt: 'completedAt',
  expiryDate: 'expiryDate',
  score: 'score',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PatientScalarFieldEnum = {
  id: 'id',
  patientCode: 'patientCode',
  firstName: 'firstName',
  lastName: 'lastName',
  email: 'email',
  phone: 'phone',
  gender: 'gender',
  dateOfBirth: 'dateOfBirth',
  bloodGroup: 'bloodGroup',
  maritalStatus: 'maritalStatus',
  nationalId: 'nationalId',
  address: 'address',
  city: 'city',
  emergencyName: 'emergencyName',
  emergencyPhone: 'emergencyPhone',
  emergencyRelation: 'emergencyRelation',
  guardianName: 'guardianName',
  guardianRelation: 'guardianRelation',
  guardianPhone: 'guardianPhone',
  guardianNid: 'guardianNid',
  guardianAddress: 'guardianAddress',
  guardianPhotoUrl: 'guardianPhotoUrl',
  photoUrl: 'photoUrl',
  chronicConditions: 'chronicConditions',
  mergedIntoId: 'mergedIntoId',
  isActive: 'isActive',
  branchId: 'branchId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.PatientAccountScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  userId: 'userId',
  createdAt: 'createdAt'
};

exports.Prisma.PatientVisitScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  visitType: 'visitType',
  visitDate: 'visitDate',
  reason: 'reason',
  doctorId: 'doctorId',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.AppointmentScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  doctorId: 'doctorId',
  departmentId: 'departmentId',
  scheduledAt: 'scheduledAt',
  durationMin: 'durationMin',
  visitType: 'visitType',
  status: 'status',
  queueNumber: 'queueNumber',
  reason: 'reason',
  cancelReason: 'cancelReason',
  notes: 'notes',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.MedicalRecordScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  doctorId: 'doctorId',
  subjective: 'subjective',
  objective: 'objective',
  assessment: 'assessment',
  plan: 'plan',
  icd10Code: 'icd10Code',
  icd10Label: 'icd10Label',
  followUpDate: 'followUpDate',
  visitDate: 'visitDate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.PrescriptionScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  doctorId: 'doctorId',
  medicalRecordId: 'medicalRecordId',
  status: 'status',
  notes: 'notes',
  dispensedAt: 'dispensedAt',
  dispensedBy: 'dispensedBy',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.PrescriptionItemScalarFieldEnum = {
  id: 'id',
  prescriptionId: 'prescriptionId',
  medicineId: 'medicineId',
  medicineName: 'medicineName',
  dosage: 'dosage',
  frequency: 'frequency',
  duration: 'duration',
  route: 'route',
  quantity: 'quantity',
  instructions: 'instructions',
  createdAt: 'createdAt'
};

exports.Prisma.VitalScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  recordedAt: 'recordedAt',
  temperatureC: 'temperatureC',
  heartRate: 'heartRate',
  bpSystolic: 'bpSystolic',
  bpDiastolic: 'bpDiastolic',
  respRate: 'respRate',
  spo2: 'spo2',
  weightKg: 'weightKg',
  heightCm: 'heightCm',
  recordedBy: 'recordedBy',
  createdAt: 'createdAt'
};

exports.Prisma.AllergyScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  allergen: 'allergen',
  reaction: 'reaction',
  severity: 'severity',
  notedAt: 'notedAt',
  createdAt: 'createdAt'
};

exports.Prisma.DiagnosisScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  icd10Code: 'icd10Code',
  description: 'description',
  status: 'status',
  diagnosedAt: 'diagnosedAt',
  createdAt: 'createdAt'
};

exports.Prisma.ConsentScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  consentType: 'consentType',
  title: 'title',
  status: 'status',
  signedAt: 'signedAt',
  withdrawnAt: 'withdrawnAt',
  documentUrl: 'documentUrl',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PatientInsuranceScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  providerId: 'providerId',
  policyNumber: 'policyNumber',
  groupNumber: 'groupNumber',
  coveragePct: 'coveragePct',
  validFrom: 'validFrom',
  validUntil: 'validUntil',
  isPrimary: 'isPrimary',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.DocumentScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  title: 'title',
  category: 'category',
  version: 'version',
  fileUrl: 'fileUrl',
  mimeType: 'mimeType',
  legalHold: 'legalHold',
  uploadedBy: 'uploadedBy',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.WardScalarFieldEnum = {
  id: 'id',
  name: 'name',
  wardType: 'wardType',
  floor: 'floor',
  capacity: 'capacity',
  dailyRate: 'dailyRate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.BedScalarFieldEnum = {
  id: 'id',
  wardId: 'wardId',
  bedNumber: 'bedNumber',
  status: 'status',
  dailyRate: 'dailyRate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.AdmissionScalarFieldEnum = {
  id: 'id',
  admissionCode: 'admissionCode',
  patientId: 'patientId',
  bedId: 'bedId',
  admittingDocId: 'admittingDocId',
  admittedAt: 'admittedAt',
  dischargedAt: 'dischargedAt',
  status: 'status',
  diagnosis: 'diagnosis',
  dischargeSummary: 'dischargeSummary',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.BedTransferScalarFieldEnum = {
  id: 'id',
  admissionId: 'admissionId',
  fromBedId: 'fromBedId',
  toBedId: 'toBedId',
  reason: 'reason',
  transferredAt: 'transferredAt'
};

exports.Prisma.EmergencyCaseScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  patientName: 'patientName',
  triageLevel: 'triageLevel',
  chiefComplaint: 'chiefComplaint',
  status: 'status',
  assignedDocId: 'assignedDocId',
  bedRef: 'bedRef',
  arrivedAt: 'arrivedAt',
  disposition: 'disposition',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.AmbulanceScalarFieldEnum = {
  id: 'id',
  plateNumber: 'plateNumber',
  vehicleType: 'vehicleType',
  driverName: 'driverName',
  status: 'status',
  lastService: 'lastService',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.OperatingTheaterScalarFieldEnum = {
  id: 'id',
  name: 'name',
  specialty: 'specialty',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.SurgeryScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  theaterId: 'theaterId',
  procedureName: 'procedureName',
  surgeonId: 'surgeonId',
  anesthetistId: 'anesthetistId',
  scheduledAt: 'scheduledAt',
  durationMin: 'durationMin',
  status: 'status',
  preOpNotes: 'preOpNotes',
  postOpNotes: 'postOpNotes',
  complications: 'complications',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.SurgeryTeamScalarFieldEnum = {
  id: 'id',
  surgeryId: 'surgeryId',
  employeeId: 'employeeId',
  role: 'role'
};

exports.Prisma.LabTestScalarFieldEnum = {
  id: 'id',
  code: 'code',
  name: 'name',
  category: 'category',
  price: 'price',
  normalRange: 'normalRange',
  unit: 'unit',
  turnaroundHrs: 'turnaroundHrs',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.LabOrderScalarFieldEnum = {
  id: 'id',
  orderCode: 'orderCode',
  patientId: 'patientId',
  orderedBy: 'orderedBy',
  priority: 'priority',
  status: 'status',
  orderedAt: 'orderedAt',
  verifiedAt: 'verifiedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.LabOrderItemScalarFieldEnum = {
  id: 'id',
  labOrderId: 'labOrderId',
  labTestId: 'labTestId',
  result: 'result',
  isAbnormal: 'isAbnormal',
  notes: 'notes'
};

exports.Prisma.RadiologyOrderScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  modality: 'modality',
  studyName: 'studyName',
  status: 'status',
  reportText: 'reportText',
  radiologist: 'radiologist',
  price: 'price',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ImagingStudyScalarFieldEnum = {
  id: 'id',
  radiologyOrderId: 'radiologyOrderId',
  dicomPath: 'dicomPath',
  modality: 'modality',
  studyUid: 'studyUid',
  capturedAt: 'capturedAt'
};

exports.Prisma.SpecimenScalarFieldEnum = {
  id: 'id',
  labOrderId: 'labOrderId',
  barcode: 'barcode',
  sampleType: 'sampleType',
  collectedAt: 'collectedAt',
  status: 'status'
};

exports.Prisma.QCSampleScalarFieldEnum = {
  id: 'id',
  analyzer: 'analyzer',
  controlLot: 'controlLot',
  result: 'result',
  expected: 'expected',
  passed: 'passed',
  testedAt: 'testedAt'
};

exports.Prisma.MedicineScalarFieldEnum = {
  id: 'id',
  code: 'code',
  name: 'name',
  genericName: 'genericName',
  category: 'category',
  dosageForm: 'dosageForm',
  strength: 'strength',
  manufacturer: 'manufacturer',
  unitPrice: 'unitPrice',
  reorderLevel: 'reorderLevel',
  requiresRx: 'requiresRx',
  interactions: 'interactions',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  deletedAt: 'deletedAt'
};

exports.Prisma.MedicineBatchScalarFieldEnum = {
  id: 'id',
  medicineId: 'medicineId',
  batchNumber: 'batchNumber',
  quantity: 'quantity',
  costPrice: 'costPrice',
  expiryDate: 'expiryDate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.SupplierScalarFieldEnum = {
  id: 'id',
  name: 'name',
  contact: 'contact',
  email: 'email',
  phone: 'phone',
  address: 'address',
  rating: 'rating',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PurchaseOrderScalarFieldEnum = {
  id: 'id',
  poNumber: 'poNumber',
  supplierId: 'supplierId',
  status: 'status',
  totalCost: 'totalCost',
  orderedAt: 'orderedAt',
  receivedAt: 'receivedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PurchaseOrderItemScalarFieldEnum = {
  id: 'id',
  purchaseOrderId: 'purchaseOrderId',
  medicineId: 'medicineId',
  quantity: 'quantity',
  unitCost: 'unitCost'
};

exports.Prisma.StockMovementScalarFieldEnum = {
  id: 'id',
  medicineId: 'medicineId',
  type: 'type',
  quantity: 'quantity',
  reference: 'reference',
  notes: 'notes',
  createdAt: 'createdAt'
};

exports.Prisma.InvoiceScalarFieldEnum = {
  id: 'id',
  invoiceCode: 'invoiceCode',
  patientId: 'patientId',
  subtotal: 'subtotal',
  taxAmount: 'taxAmount',
  discount: 'discount',
  totalAmount: 'totalAmount',
  paidAmount: 'paidAmount',
  status: 'status',
  dueDate: 'dueDate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.InvoiceItemScalarFieldEnum = {
  id: 'id',
  invoiceId: 'invoiceId',
  description: 'description',
  category: 'category',
  quantity: 'quantity',
  unitPrice: 'unitPrice',
  totalPrice: 'totalPrice'
};

exports.Prisma.PaymentScalarFieldEnum = {
  id: 'id',
  paymentCode: 'paymentCode',
  invoiceId: 'invoiceId',
  patientId: 'patientId',
  amount: 'amount',
  method: 'method',
  reference: 'reference',
  receivedBy: 'receivedBy',
  paidAt: 'paidAt',
  createdAt: 'createdAt'
};

exports.Prisma.RefundScalarFieldEnum = {
  id: 'id',
  paymentId: 'paymentId',
  amount: 'amount',
  reason: 'reason',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.InsuranceProviderScalarFieldEnum = {
  id: 'id',
  name: 'name',
  code: 'code',
  phone: 'phone',
  email: 'email',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.InsuranceClaimScalarFieldEnum = {
  id: 'id',
  invoiceId: 'invoiceId',
  providerId: 'providerId',
  claimNumber: 'claimNumber',
  claimedAmount: 'claimedAmount',
  approvedAmount: 'approvedAmount',
  status: 'status',
  denialReason: 'denialReason',
  submittedAt: 'submittedAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PayerContractScalarFieldEnum = {
  id: 'id',
  providerId: 'providerId',
  name: 'name',
  feeSchedule: 'feeSchedule',
  validFrom: 'validFrom',
  validUntil: 'validUntil',
  createdAt: 'createdAt'
};

exports.Prisma.FixedAssetScalarFieldEnum = {
  id: 'id',
  assetTag: 'assetTag',
  name: 'name',
  category: 'category',
  purchaseCost: 'purchaseCost',
  purchaseDate: 'purchaseDate',
  depreciation: 'depreciation',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.BudgetScalarFieldEnum = {
  id: 'id',
  departmentId: 'departmentId',
  fiscalYear: 'fiscalYear',
  allocated: 'allocated',
  spent: 'spent',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.QualityIndicatorScalarFieldEnum = {
  id: 'id',
  name: 'name',
  target: 'target',
  actual: 'actual',
  unit: 'unit',
  period: 'period',
  createdAt: 'createdAt'
};

exports.Prisma.QualityAuditScalarFieldEnum = {
  id: 'id',
  standard: 'standard',
  area: 'area',
  score: 'score',
  findings: 'findings',
  auditedAt: 'auditedAt'
};

exports.Prisma.CAPAScalarFieldEnum = {
  id: 'id',
  title: 'title',
  rootCause: 'rootCause',
  actionPlan: 'actionPlan',
  owner: 'owner',
  dueDate: 'dueDate',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.IncidentScalarFieldEnum = {
  id: 'id',
  type: 'type',
  severity: 'severity',
  description: 'description',
  reportedBy: 'reportedBy',
  status: 'status',
  occurredAt: 'occurredAt'
};

exports.Prisma.GrievanceScalarFieldEnum = {
  id: 'id',
  source: 'source',
  category: 'category',
  summary: 'summary',
  status: 'status',
  resolution: 'resolution',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.FeedbackScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  rating: 'rating',
  npsScore: 'npsScore',
  comment: 'comment',
  createdAt: 'createdAt'
};

exports.Prisma.ClinicalAuditScalarFieldEnum = {
  id: 'id',
  title: 'title',
  department: 'department',
  sampleSize: 'sampleSize',
  compliance: 'compliance',
  auditedAt: 'auditedAt'
};

exports.Prisma.IntegrationEndpointScalarFieldEnum = {
  id: 'id',
  name: 'name',
  protocol: 'protocol',
  url: 'url',
  isActive: 'isActive',
  createdAt: 'createdAt'
};

exports.Prisma.HL7MessageScalarFieldEnum = {
  id: 'id',
  messageType: 'messageType',
  payload: 'payload',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.FHIRResourceScalarFieldEnum = {
  id: 'id',
  resourceType: 'resourceType',
  externalId: 'externalId',
  bodyJson: 'bodyJson',
  createdAt: 'createdAt'
};

exports.Prisma.MPI_MatchScalarFieldEnum = {
  id: 'id',
  patientAId: 'patientAId',
  patientBId: 'patientBId',
  confidence: 'confidence',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.DeviceFeedScalarFieldEnum = {
  id: 'id',
  deviceCode: 'deviceCode',
  patientId: 'patientId',
  metric: 'metric',
  value: 'value',
  recordedAt: 'recordedAt'
};

exports.Prisma.ICURecordScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  sofaScore: 'sofaScore',
  news2Score: 'news2Score',
  notes: 'notes',
  recordedAt: 'recordedAt'
};

exports.Prisma.VentilatorLogScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  mode: 'mode',
  fio2: 'fio2',
  peep: 'peep',
  tidalVolume: 'tidalVolume',
  recordedAt: 'recordedAt'
};

exports.Prisma.DialysisSessionScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  machineCode: 'machineCode',
  zone: 'zone',
  ktvValue: 'ktvValue',
  sessionDate: 'sessionDate',
  notes: 'notes'
};

exports.Prisma.ChemoProtocolScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  regimen: 'regimen',
  cycle: 'cycle',
  totalCycles: 'totalCycles',
  toxicity: 'toxicity',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.PregnancyRecordScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  lmpDate: 'lmpDate',
  eddDate: 'eddDate',
  gravida: 'gravida',
  para: 'para',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.AntenatalVisitScalarFieldEnum = {
  id: 'id',
  pregnancyRecordId: 'pregnancyRecordId',
  visitDate: 'visitDate',
  gestationWeeks: 'gestationWeeks',
  weightKg: 'weightKg',
  bloodPressure: 'bloodPressure',
  fetalHeartRate: 'fetalHeartRate',
  notes: 'notes'
};

exports.Prisma.ToothChartScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  toothNumber: 'toothNumber',
  condition: 'condition',
  procedure: 'procedure',
  updatedAt: 'updatedAt'
};

exports.Prisma.EyeRecordScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  vaRight: 'vaRight',
  vaLeft: 'vaLeft',
  iopRight: 'iopRight',
  iopLeft: 'iopLeft',
  prescription: 'prescription',
  recordedAt: 'recordedAt'
};

exports.Prisma.PhysioSessionScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  therapist: 'therapist',
  plan: 'plan',
  outcome: 'outcome',
  sessionAt: 'sessionAt'
};

exports.Prisma.DietOrderScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  dietType: 'dietType',
  screening: 'screening',
  notes: 'notes',
  createdAt: 'createdAt'
};

exports.Prisma.BloodDonorScalarFieldEnum = {
  id: 'id',
  fullName: 'fullName',
  bloodGroup: 'bloodGroup',
  phone: 'phone',
  lastDonated: 'lastDonated',
  createdAt: 'createdAt'
};

exports.Prisma.BloodUnitScalarFieldEnum = {
  id: 'id',
  bagCode: 'bagCode',
  bloodGroup: 'bloodGroup',
  component: 'component',
  expiryDate: 'expiryDate',
  status: 'status'
};

exports.Prisma.CrossmatchScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  unitId: 'unitId',
  compatible: 'compatible',
  testedAt: 'testedAt'
};

exports.Prisma.EndoscopyProcedureScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  scopeCode: 'scopeCode',
  procedure: 'procedure',
  findings: 'findings',
  performedAt: 'performedAt'
};

exports.Prisma.CardiologyStudyScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  studyType: 'studyType',
  findings: 'findings',
  performedAt: 'performedAt'
};

exports.Prisma.NursingCarePlanScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  plan: 'plan',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.MARRecordScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  medication: 'medication',
  dose: 'dose',
  administeredBy: 'administeredBy',
  administeredAt: 'administeredAt'
};

exports.Prisma.CSSDCycleScalarFieldEnum = {
  id: 'id',
  cycleNumber: 'cycleNumber',
  sterilizer: 'sterilizer',
  indicatorOk: 'indicatorOk',
  ranAt: 'ranAt'
};

exports.Prisma.InstrumentSetScalarFieldEnum = {
  id: 'id',
  code: 'code',
  name: 'name',
  status: 'status',
  updatedAt: 'updatedAt'
};

exports.Prisma.InfectionSurveillanceScalarFieldEnum = {
  id: 'id',
  wardName: 'wardName',
  organism: 'organism',
  isolated: 'isolated',
  notifiedAt: 'notifiedAt'
};

exports.Prisma.BiomedicalAssetScalarFieldEnum = {
  id: 'id',
  assetCode: 'assetCode',
  name: 'name',
  department: 'department',
  nextCalibration: 'nextCalibration',
  status: 'status'
};

exports.Prisma.DRGCodeScalarFieldEnum = {
  id: 'id',
  code: 'code',
  description: 'description',
  weight: 'weight'
};

exports.Prisma.MortuaryScalarFieldEnum = {
  id: 'id',
  compartment: 'compartment',
  deceasedName: 'deceasedName',
  dateOfDeath: 'dateOfDeath',
  causeOfDeath: 'causeOfDeath',
  status: 'status',
  releasedAt: 'releasedAt'
};

exports.Prisma.HousekeepingTaskScalarFieldEnum = {
  id: 'id',
  zone: 'zone',
  taskType: 'taskType',
  assignedTo: 'assignedTo',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.LinenInventoryScalarFieldEnum = {
  id: 'id',
  itemName: 'itemName',
  parLevel: 'parLevel',
  inStock: 'inStock',
  soiled: 'soiled',
  updatedAt: 'updatedAt'
};

exports.Prisma.VisitorLogScalarFieldEnum = {
  id: 'id',
  visitorName: 'visitorName',
  badgeNumber: 'badgeNumber',
  visiting: 'visiting',
  photoUrl: 'photoUrl',
  checkIn: 'checkIn',
  checkOut: 'checkOut'
};

exports.Prisma.FacilityWorkOrderScalarFieldEnum = {
  id: 'id',
  title: 'title',
  category: 'category',
  priority: 'priority',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.VehicleScalarFieldEnum = {
  id: 'id',
  plateNumber: 'plateNumber',
  type: 'type',
  driverName: 'driverName',
  status: 'status'
};

exports.Prisma.CafeteriaMenuScalarFieldEnum = {
  id: 'id',
  name: 'name',
  category: 'category',
  price: 'price',
  available: 'available'
};

exports.Prisma.ParkingSlotScalarFieldEnum = {
  id: 'id',
  slotCode: 'slotCode',
  zone: 'zone',
  occupiedBy: 'occupiedBy',
  status: 'status'
};

exports.Prisma.LeadScalarFieldEnum = {
  id: 'id',
  name: 'name',
  phone: 'phone',
  source: 'source',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.ReferralScalarFieldEnum = {
  id: 'id',
  patientId: 'patientId',
  direction: 'direction',
  provider: 'provider',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.CampaignScalarFieldEnum = {
  id: 'id',
  name: 'name',
  channel: 'channel',
  status: 'status',
  reach: 'reach',
  createdAt: 'createdAt'
};

exports.Prisma.HealthPackageScalarFieldEnum = {
  id: 'id',
  name: 'name',
  description: 'description',
  price: 'price',
  isActive: 'isActive',
  createdAt: 'createdAt'
};

exports.Prisma.NotificationScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  title: 'title',
  body: 'body',
  type: 'type',
  isRead: 'isRead',
  createdAt: 'createdAt'
};

exports.Prisma.MessageScalarFieldEnum = {
  id: 'id',
  senderId: 'senderId',
  receiverId: 'receiverId',
  body: 'body',
  isRead: 'isRead',
  createdAt: 'createdAt'
};

exports.Prisma.AnnouncementScalarFieldEnum = {
  id: 'id',
  title: 'title',
  body: 'body',
  audience: 'audience',
  createdAt: 'createdAt'
};

exports.Prisma.SettingScalarFieldEnum = {
  id: 'id',
  key: 'key',
  value: 'value',
  group: 'group',
  updatedAt: 'updatedAt'
};

exports.Prisma.ReportScalarFieldEnum = {
  id: 'id',
  name: 'name',
  type: 'type',
  fileUrl: 'fileUrl',
  createdAt: 'createdAt'
};

exports.Prisma.QueueScalarFieldEnum = {
  id: 'id',
  tokenNumber: 'tokenNumber',
  department: 'department',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.BackupLogScalarFieldEnum = {
  id: 'id',
  fileName: 'fileName',
  sizeBytes: 'sizeBytes',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.CredentialScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  name: 'name',
  issuer: 'issuer',
  verified: 'verified',
  expiryDate: 'expiryDate'
};

exports.Prisma.PrivilegeScalarFieldEnum = {
  id: 'id',
  employeeId: 'employeeId',
  privilege: 'privilege',
  status: 'status'
};

exports.Prisma.BranchScalarFieldEnum = {
  id: 'id',
  code: 'code',
  name: 'name',
  city: 'city',
  isMain: 'isMain',
  createdAt: 'createdAt'
};

exports.Prisma.TaxFilingScalarFieldEnum = {
  id: 'id',
  period: 'period',
  taxType: 'taxType',
  amount: 'amount',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.DisasterRecoveryDrillScalarFieldEnum = {
  id: 'id',
  rtoMinutes: 'rtoMinutes',
  rpoMinutes: 'rpoMinutes',
  passed: 'passed',
  drilledAt: 'drilledAt'
};

exports.Prisma.HospitalProfileScalarFieldEnum = {
  id: 'id',
  hospitalNameEn: 'hospitalNameEn',
  hospitalNameBn: 'hospitalNameBn',
  tagline: 'tagline',
  logoUrl: 'logoUrl',
  address: 'address',
  city: 'city',
  district: 'district',
  postalCode: 'postalCode',
  country: 'country',
  primaryPhone: 'primaryPhone',
  secondaryPhone: 'secondaryPhone',
  emergencyHotline: 'emergencyHotline',
  ambulanceHotline: 'ambulanceHotline',
  email: 'email',
  website: 'website',
  socialLink: 'socialLink',
  licenseNo: 'licenseNo',
  tinBinNo: 'tinBinNo',
  opdHours: 'opdHours',
  emergencyHours: 'emergencyHours',
  visitingHours: 'visitingHours',
  footerDisclaimer: 'footerDisclaimer',
  updatedAt: 'updatedAt'
};

exports.Prisma.SortOrder = {
  asc: 'asc',
  desc: 'desc'
};

exports.Prisma.NullsOrder = {
  first: 'first',
  last: 'last'
};


exports.Prisma.ModelName = {
  User: 'User',
  Role: 'Role',
  Permission: 'Permission',
  UserRole: 'UserRole',
  RolePermission: 'RolePermission',
  AuditLog: 'AuditLog',
  Department: 'Department',
  Employee: 'Employee',
  EmployeeDocument: 'EmployeeDocument',
  Attendance: 'Attendance',
  LeaveRequest: 'LeaveRequest',
  LeaveBalance: 'LeaveBalance',
  Shift: 'Shift',
  Payroll: 'Payroll',
  PerformanceReview: 'PerformanceReview',
  Recruitment: 'Recruitment',
  TrainingRecord: 'TrainingRecord',
  Patient: 'Patient',
  PatientAccount: 'PatientAccount',
  PatientVisit: 'PatientVisit',
  Appointment: 'Appointment',
  MedicalRecord: 'MedicalRecord',
  Prescription: 'Prescription',
  PrescriptionItem: 'PrescriptionItem',
  Vital: 'Vital',
  Allergy: 'Allergy',
  Diagnosis: 'Diagnosis',
  Consent: 'Consent',
  PatientInsurance: 'PatientInsurance',
  Document: 'Document',
  Ward: 'Ward',
  Bed: 'Bed',
  Admission: 'Admission',
  BedTransfer: 'BedTransfer',
  EmergencyCase: 'EmergencyCase',
  Ambulance: 'Ambulance',
  OperatingTheater: 'OperatingTheater',
  Surgery: 'Surgery',
  SurgeryTeam: 'SurgeryTeam',
  LabTest: 'LabTest',
  LabOrder: 'LabOrder',
  LabOrderItem: 'LabOrderItem',
  RadiologyOrder: 'RadiologyOrder',
  ImagingStudy: 'ImagingStudy',
  Specimen: 'Specimen',
  QCSample: 'QCSample',
  Medicine: 'Medicine',
  MedicineBatch: 'MedicineBatch',
  Supplier: 'Supplier',
  PurchaseOrder: 'PurchaseOrder',
  PurchaseOrderItem: 'PurchaseOrderItem',
  StockMovement: 'StockMovement',
  Invoice: 'Invoice',
  InvoiceItem: 'InvoiceItem',
  Payment: 'Payment',
  Refund: 'Refund',
  InsuranceProvider: 'InsuranceProvider',
  InsuranceClaim: 'InsuranceClaim',
  PayerContract: 'PayerContract',
  FixedAsset: 'FixedAsset',
  Budget: 'Budget',
  QualityIndicator: 'QualityIndicator',
  QualityAudit: 'QualityAudit',
  CAPA: 'CAPA',
  Incident: 'Incident',
  Grievance: 'Grievance',
  Feedback: 'Feedback',
  ClinicalAudit: 'ClinicalAudit',
  IntegrationEndpoint: 'IntegrationEndpoint',
  HL7Message: 'HL7Message',
  FHIRResource: 'FHIRResource',
  MPI_Match: 'MPI_Match',
  DeviceFeed: 'DeviceFeed',
  ICURecord: 'ICURecord',
  VentilatorLog: 'VentilatorLog',
  DialysisSession: 'DialysisSession',
  ChemoProtocol: 'ChemoProtocol',
  PregnancyRecord: 'PregnancyRecord',
  AntenatalVisit: 'AntenatalVisit',
  ToothChart: 'ToothChart',
  EyeRecord: 'EyeRecord',
  PhysioSession: 'PhysioSession',
  DietOrder: 'DietOrder',
  BloodDonor: 'BloodDonor',
  BloodUnit: 'BloodUnit',
  Crossmatch: 'Crossmatch',
  EndoscopyProcedure: 'EndoscopyProcedure',
  CardiologyStudy: 'CardiologyStudy',
  NursingCarePlan: 'NursingCarePlan',
  MARRecord: 'MARRecord',
  CSSDCycle: 'CSSDCycle',
  InstrumentSet: 'InstrumentSet',
  InfectionSurveillance: 'InfectionSurveillance',
  BiomedicalAsset: 'BiomedicalAsset',
  DRGCode: 'DRGCode',
  Mortuary: 'Mortuary',
  HousekeepingTask: 'HousekeepingTask',
  LinenInventory: 'LinenInventory',
  VisitorLog: 'VisitorLog',
  FacilityWorkOrder: 'FacilityWorkOrder',
  Vehicle: 'Vehicle',
  CafeteriaMenu: 'CafeteriaMenu',
  ParkingSlot: 'ParkingSlot',
  Lead: 'Lead',
  Referral: 'Referral',
  Campaign: 'Campaign',
  HealthPackage: 'HealthPackage',
  Notification: 'Notification',
  Message: 'Message',
  Announcement: 'Announcement',
  Setting: 'Setting',
  Report: 'Report',
  Queue: 'Queue',
  BackupLog: 'BackupLog',
  Credential: 'Credential',
  Privilege: 'Privilege',
  Branch: 'Branch',
  TaxFiling: 'TaxFiling',
  DisasterRecoveryDrill: 'DisasterRecoveryDrill',
  HospitalProfile: 'HospitalProfile'
};

/**
 * This is a stub Prisma Client that will error at runtime if called.
 */
class PrismaClient {
  constructor() {
    return new Proxy(this, {
      get(target, prop) {
        let message
        const runtime = getRuntime()
        if (runtime.isEdge) {
          message = `PrismaClient is not configured to run in ${runtime.prettyName}. In order to run Prisma Client on edge runtime, either:
- Use Prisma Accelerate: https://pris.ly/d/accelerate
- Use Driver Adapters: https://pris.ly/d/driver-adapters
`;
        } else {
          message = 'PrismaClient is unable to run in this browser environment, or has been bundled for the browser (running in `' + runtime.prettyName + '`).'
        }
        
        message += `
If this is unexpected, please open an issue: https://pris.ly/prisma-prisma-bug-report`

        throw new Error(message)
      }
    })
  }
}

exports.PrismaClient = PrismaClient

Object.assign(exports, Prisma)
