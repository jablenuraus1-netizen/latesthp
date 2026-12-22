import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';

const router = Router();
router.use(authenticate);

router.get('/summary', async (_req: AuthRequest, res) => {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const [
    totalPatients, totalEmployees, totalAppointments, todayAppointments,
    activeAdmissions, totalBeds, occupiedBeds, revenueAgg, pendingLabs,
    activeEmergency, lowStockBatches, pendingLeaves,
    upcomingAppointments, recentAudit, notifications,
    cntScheduled, cntConfirmed, cntCheckedIn, cntInProgress, cntCompleted, cntCancelled, cntNoShow,
  ] = await Promise.all([
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.employee.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    prisma.appointment.count({ where: { deletedAt: null } }),
    prisma.appointment.count({
      where: {
        deletedAt: null,
        scheduledAt: { gte: startOfToday, lte: endOfToday },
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
      take: 8,
      orderBy: { scheduledAt: 'asc' },
      where: {
        deletedAt: null,
        scheduledAt: { gte: startOfToday },
        status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] },
      },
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
    prisma.appointment.count({ where: { deletedAt: null, status: 'SCHEDULED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CONFIRMED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CHECKED_IN' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'IN_PROGRESS' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'COMPLETED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'CANCELLED' } }),
    prisma.appointment.count({ where: { deletedAt: null, status: 'NO_SHOW' } }),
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
