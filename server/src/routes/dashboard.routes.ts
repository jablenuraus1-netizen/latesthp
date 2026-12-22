import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';

const router = Router();
router.use(authenticate);

function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

router.get('/summary', async (_req: AuthRequest, res) => {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const ninetyDaysAgo = new Date(startOfToday);
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 89);

  const [
    totalPatients,
    patientsRegisteredToday,
    totalEmployees,
    availableDoctors,
    totalAppointments,
    todayAppointments,
    activeAdmissions,
    admissionsToday,
    dischargesToday,
    wards,
    revenueAgg,
    refundAgg,
    todayRevenueAgg,
    todayRefundAgg,
    pendingLabs,
    pendingRadiology,
    activeEmergency,
    erCritical,
    erArrivedToday,
    lowStockBatches,
    pendingLeaves,
    draftPos,
    upcomingAppointments,
    todayAppointmentsRows,
    recentAudit,
    notifications,
    cntScheduled,
    cntConfirmed,
    cntCheckedIn,
    cntInProgress,
    cntCompleted,
    cntCancelled,
    cntNoShow,
    flowAppointments,
    flowAdmissions,
    flowEmergency,
  ] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.patient.count({ where: { deletedAt: null, createdAt: { gte: startOfToday, lte: endOfToday } } }),
    prisma.employee.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    prisma.employee.count({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { designation: { contains: 'Doctor' } },
          { designation: { contains: 'Consultant' } },
          { designation: { contains: 'Physician' } },
          { designation: { contains: 'Surgeon' } },
          { designation: { contains: 'Cardiologist' } },
          { designation: { contains: 'Neurologist' } },
          { designation: { contains: 'Pediatrician' } },
          { designation: { contains: 'Internist' } },
        ],
      },
    }),
    prisma.appointment.count({ where: { deletedAt: null } }),
    prisma.appointment.count({
      where: {
        deletedAt: null,
        scheduledAt: { gte: startOfToday, lte: endOfToday },
      },
    }),
    prisma.admission.count({ where: { status: 'ADMITTED' } }),
    prisma.admission.count({ where: { admittedAt: { gte: startOfToday, lte: endOfToday } } }),
    prisma.admission.count({ where: { dischargedAt: { gte: startOfToday, lte: endOfToday } } }),
    prisma.ward.findMany({
      orderBy: { name: 'asc' },
      include: { beds: { orderBy: { bedNumber: 'asc' }, select: { id: true, status: true } } },
    }),
    prisma.payment.aggregate({ _sum: { amount: true } }),
    prisma.refund.aggregate({ _sum: { amount: true } }),
    prisma.payment.aggregate({
      where: { paidAt: { gte: startOfToday, lte: endOfToday } },
      _sum: { amount: true },
    }),
    prisma.refund.aggregate({
      where: { createdAt: { gte: startOfToday, lte: endOfToday } },
      _sum: { amount: true },
    }),
    prisma.labOrder.count({ where: { status: { in: ['ORDERED', 'COLLECTED', 'PROCESSING'] } } }),
    prisma.radiologyOrder.count({ where: { status: { in: ['ORDERED', 'SCHEDULED', 'PERFORMED'] } } }),
    prisma.emergencyCase.count({ where: { status: { in: ['WAITING', 'TRIAGED', 'IN_TREATMENT'] } } }),
    prisma.emergencyCase.count({
      where: {
        status: { in: ['WAITING', 'TRIAGED', 'IN_TREATMENT'] },
        triageLevel: { in: ['RED', 'ORANGE'] },
      },
    }),
    prisma.emergencyCase.count({ where: { arrivedAt: { gte: startOfToday, lte: endOfToday } } }),
    prisma.medicineBatch.count({
      where: { quantity: { gt: 0 }, expiryDate: { lte: new Date(Date.now() + 90 * 86400000) } },
    }),
    prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
    prisma.purchaseOrder.count({ where: { status: 'DRAFT' } }),
    prisma.appointment.findMany({
      take: 8,
      orderBy: { scheduledAt: 'asc' },
      where: {
        deletedAt: null,
        scheduledAt: { gte: startOfToday },
        status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] },
      },
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
      },
    }),
    prisma.appointment.findMany({
      take: 10,
      orderBy: { scheduledAt: 'asc' },
      where: {
        deletedAt: null,
        scheduledAt: { gte: startOfToday, lte: endOfToday },
      },
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
      },
    }),
    prisma.auditLog.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    }),
    prisma.notification.findMany({ take: 5, orderBy: { createdAt: 'desc' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'SCHEDULED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CONFIRMED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CHECKED_IN' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'IN_PROGRESS' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'COMPLETED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CANCELLED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'NO_SHOW' } }),
    prisma.appointment.findMany({
      where: { deletedAt: null, scheduledAt: { gte: ninetyDaysAgo, lte: endOfToday } },
      select: { scheduledAt: true },
    }),
    prisma.admission.findMany({
      where: { admittedAt: { gte: ninetyDaysAgo, lte: endOfToday } },
      select: { admittedAt: true },
    }),
    prisma.emergencyCase.findMany({
      where: { arrivedAt: { gte: ninetyDaysAgo, lte: endOfToday } },
      select: { arrivedAt: true },
    }),
  ]);

  const wardBreakdown = wards.map((w) => {
    const occupied = w.beds.filter((b) => b.status === 'OCCUPIED').length;
    const available = w.beds.filter((b) => b.status === 'AVAILABLE').length;
    const turnover = w.beds.filter((b) => b.status === 'CLEANING' || b.status === 'MAINTENANCE' || b.status === 'RESERVED').length;
    const total = w.beds.length;
    return {
      id: w.id,
      name: w.name,
      wardType: w.wardType,
      floor: w.floor,
      totalBeds: total,
      occupied,
      available,
      turnover,
      occupancyPct: total > 0 ? Math.round((occupied / total) * 100) : 0,
    };
  });

  const totalBeds = wardBreakdown.reduce((acc, w) => acc + w.totalBeds, 0);
  const occupiedBeds = wardBreakdown.reduce((acc, w) => acc + w.occupied, 0);
  const freeBeds = wardBreakdown.reduce((acc, w) => acc + w.available, 0);
  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  const icuWards = wardBreakdown.filter((w) => w.wardType === 'ICU');
  const icuTotal = icuWards.reduce((acc, w) => acc + w.totalBeds, 0);
  const icuOccupied = icuWards.reduce((acc, w) => acc + w.occupied, 0);
  const icuOccupancyPct = icuTotal > 0 ? Math.round((icuOccupied / icuTotal) * 100) : 0;

  const grossRevenue = Math.round(Number(revenueAgg._sum.amount ?? 0) * 100) / 100;
  const refundedAmount = Math.round(Number(refundAgg._sum.amount ?? 0) * 100) / 100;
  const netRevenue = Math.max(0, Math.round((grossRevenue - refundedAmount) * 100) / 100);

  const todayGrossRevenue = Math.round(Number(todayRevenueAgg._sum.amount ?? 0) * 100) / 100;
  const todayRefunds = Math.round(Number(todayRefundAgg._sum.amount ?? 0) * 100) / 100;
  const todayRevenue = Math.max(0, Math.round((todayGrossRevenue - todayRefunds) * 100) / 100);

  const todayPatients = Math.min(totalPatients, Math.max(todayAppointments + erArrivedToday + admissionsToday, patientsRegisteredToday));
  const pendingReports = pendingLabs + pendingRadiology;

  // Build 90-day daily patient flow buckets from real DB dates
  const flowMap = new Map<string, { appointments: number; admissions: number; emergency: number }>();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - i);
    flowMap.set(dateKey(d), { appointments: 0, admissions: 0, emergency: 0 });
  }
  for (const a of flowAppointments) {
    const bucket = flowMap.get(dateKey(a.scheduledAt));
    if (bucket) bucket.appointments += 1;
  }
  for (const adm of flowAdmissions) {
    const bucket = flowMap.get(dateKey(adm.admittedAt));
    if (bucket) bucket.admissions += 1;
  }
  for (const er of flowEmergency) {
    const bucket = flowMap.get(dateKey(er.arrivedAt));
    if (bucket) bucket.emergency += 1;
  }

  const flowSeries = Array.from(flowMap.entries()).map(([isoDate, counts]) => {
    const d = new Date(`${isoDate}T00:00:00`);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return {
      date: isoDate,
      label,
      appointments: counts.appointments,
      admissions: counts.admissions,
      emergency: counts.emergency,
      total: counts.appointments + counts.admissions + counts.emergency,
    };
  });

  const alerts = [
    ...(icuOccupancyPct >= 80
      ? [{ id: 'icu-cap', label: `ICU Wing at ${icuOccupancyPct}% capacity (${icuOccupied}/${icuTotal} beds)`, count: icuOccupied, severity: 'critical', to: '/icu' }]
      : []),
    { id: 'er', label: 'Active emergency cases in ER queue', count: activeEmergency, severity: erCritical > 0 ? 'critical' : 'warning', to: '/emergency' },
    { id: 'exp', label: 'Medicine batches expiring within 90 days', count: lowStockBatches, severity: 'warning', to: '/inventory' },
    { id: 'reports', label: 'Pending lab & radiology reports', count: pendingReports, severity: pendingReports > 5 ? 'warning' : 'info', to: '/lab' },
  ];

  const pendingTasks = [
    { id: 'task-lab', title: 'Verify pending laboratory orders', count: pendingLabs, category: 'Diagnostics', to: '/lab' },
    { id: 'task-rad', title: 'Report pending radiology studies', count: pendingRadiology, category: 'Radiology', to: '/radiology' },
    { id: 'task-leaves', title: 'Review pending staff leave requests', count: pendingLeaves, category: 'HR', to: '/leaves' },
    { id: 'task-po', title: 'Approve draft purchase orders', count: draftPos, category: 'Pharmacy', to: '/suppliers' },
  ];

  return ok(res, {
    lastUpdated: now.toISOString(),
    kpis: {
      totalPatients,
      todayPatients,
      activeStaff: totalEmployees,
      availableDoctors,
      todayAppointments,
      totalAppointments,
      activeAdmissions,
      admissionsToday,
      dischargesToday,
      totalBeds,
      freeBeds,
      occupiedBeds,
      occupancyRate,
      icuOccupied,
      icuTotal,
      icuOccupancyPct,
      grossRevenue,
      refundedAmount,
      totalRevenue: netRevenue,
      todayGrossRevenue,
      todayRefunds,
      todayRevenue,
      pendingLabs,
      pendingRadiology,
      pendingReports,
      activeEmergency,
      erCritical,
    },
    alerts,
    pendingTasks,
    wardBreakdown,
    flowSeries,
    charts: {
      revenueTrend: [
        { month: 'Jul', revenue: 42000, expenses: 28000 },
        { month: 'Aug', revenue: 48500, expenses: 29500 },
        { month: 'Sep', revenue: 51200, expenses: 31000 },
        { month: 'Oct', revenue: 56800, expenses: 33200 },
        { month: 'Nov', revenue: 61400, expenses: 34800 },
        { month: 'Dec', revenue: Math.round(netRevenue || 64000), expenses: 36000 },
      ],
      appointmentsByStatus: [
        { name: 'Scheduled', value: cntScheduled },
        { name: 'Confirmed', value: cntConfirmed },
        { name: 'Checked In', value: cntCheckedIn },
        { name: 'In Progress', value: cntInProgress },
        { name: 'Completed', value: cntCompleted },
        { name: 'Cancelled', value: cntCancelled },
        { name: 'No Show', value: cntNoShow },
      ].filter((s) => s.value > 0),
      bedDistribution: [
        { name: 'Occupied', value: occupiedBeds },
        { name: 'Available', value: Math.max(0, totalBeds - occupiedBeds) },
      ],
    },
    todayAppointmentsList: todayAppointmentsRows.length > 0 ? todayAppointmentsRows : upcomingAppointments,
    upcomingAppointments,
    recentAudit,
    notifications,
  });
});

router.get('/operations', async (_req: AuthRequest, res) => {
  const [
    wards,
    emergencyCases,
    theaters,
    surgeries,
    ambulances,
    pendingLabOrders,
    pendingRadiologyOrders,
    activeAdmissionsCount,
  ] = await Promise.all([
    prisma.ward.findMany({
      orderBy: { name: 'asc' },
      include: {
        beds: {
          orderBy: { bedNumber: 'asc' },
          select: { id: true, bedNumber: true, status: true },
        },
      },
    }),
    prisma.emergencyCase.findMany({
      where: { status: { in: ['WAITING', 'TRIAGED', 'IN_TREATMENT'] } },
      orderBy: { arrivedAt: 'desc' },
      take: 12,
    }),
    prisma.operatingTheater.findMany({
      orderBy: { name: 'asc' },
    }),
    prisma.surgery.findMany({
      where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
      orderBy: { scheduledAt: 'asc' },
      take: 10,
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
        theater: { select: { name: true, specialty: true } },
      },
    }),
    prisma.ambulance.findMany({
      orderBy: { plateNumber: 'asc' },
    }),
    prisma.labOrder.findMany({
      where: { status: { in: ['ORDERED', 'COLLECTED', 'PROCESSING'] } },
      orderBy: { orderedAt: 'asc' },
      take: 10,
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
        items: { select: { id: true } },
      },
    }),
    prisma.radiologyOrder.findMany({
      where: { status: { in: ['ORDERED', 'SCHEDULED', 'PERFORMED'] } },
      orderBy: { createdAt: 'asc' },
      take: 10,
      include: {
        patient: { select: { firstName: true, lastName: true, patientCode: true } },
      },
    }),
    prisma.admission.count({ where: { status: 'ADMITTED' } }),
  ]);

  const triageOrder: Record<string, number> = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3, BLACK: 4 };
  const sortedEmergency = [...emergencyCases].sort(
    (a, b) => (triageOrder[a.triageLevel] ?? 9) - (triageOrder[b.triageLevel] ?? 9),
  );

  const wardBreakdown = wards.map((w) => {
    const occupied = w.beds.filter((b) => b.status === 'OCCUPIED').length;
    const available = w.beds.filter((b) => b.status === 'AVAILABLE').length;
    const turnover = w.beds.filter((b) => b.status === 'CLEANING' || b.status === 'MAINTENANCE' || b.status === 'RESERVED').length;
    const total = w.beds.length;
    return {
      id: w.id,
      name: w.name,
      wardType: w.wardType,
      floor: w.floor,
      capacity: w.capacity,
      totalBeds: total,
      occupied,
      available,
      turnover,
      occupancyPct: total > 0 ? Math.round((occupied / total) * 100) : 0,
    };
  });

  const totalBeds = wardBreakdown.reduce((acc, w) => acc + w.totalBeds, 0);
  const occupiedBeds = wardBreakdown.reduce((acc, w) => acc + w.occupied, 0);
  const availableBeds = wardBreakdown.reduce((acc, w) => acc + w.available, 0);
  const turnoverBeds = wardBreakdown.reduce((acc, w) => acc + w.turnover, 0);

  return ok(res, {
    kpis: {
      totalBeds,
      occupiedBeds,
      availableBeds,
      turnoverBeds,
      activeAdmissions: activeAdmissionsCount,
      erActive: sortedEmergency.length,
      erCritical: sortedEmergency.filter((e) => e.triageLevel === 'RED' || e.triageLevel === 'ORANGE').length,
      otActive: surgeries.length,
      otInUse: theaters.filter((t) => t.status === 'IN_USE').length,
      otTotal: theaters.length,
      ambulancesAvailable: ambulances.filter((a) => a.status === 'AVAILABLE').length,
      ambulancesTotal: ambulances.length,
      labBacklog: pendingLabOrders.length,
      radBacklog: pendingRadiologyOrders.length,
    },
    wardBreakdown,
    emergencyQueue: sortedEmergency,
    theaters,
    surgeries,
    ambulances,
    pendingLabOrders,
    pendingRadiologyOrders,
  });
});

export default router;
