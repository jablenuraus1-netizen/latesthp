import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();
const hrMs = 3600000;
const dayMs = 86400000;

async function setMeta(prefix: string, id: string, value: unknown) {
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'SUPPORT_OPS' },
  });
}

async function main() {
  // ── 1. Facility Work Orders ────────────────────────────────────────────────
  const existingFac = await prisma.facilityWorkOrder.count();
  if (existingFac < 7) {
    const orders = [
      { title: 'ICU Oxygen Manifold Pressure Drop Alert', category: 'Medical Gas', priority: 'CRITICAL', status: 'OPEN', createdAt: new Date(Date.now() - 3 * hrMs), meta: { code: 'WO-003', location: 'ICU Floor 4 · Manifold B', assignedTech: 'Eng. Rafiqul Islam', slaHours: 2, downtimeHours: 1.5, dueAt: new Date(Date.now() - 1 * hrMs).toISOString(), notes: 'Switched to reserve bank; valve seal inspection underway.' } },
      { title: 'Main OT Bed Elevator #2 Door Sensor Fault', category: 'Elevators', priority: 'HIGH', status: 'IN_PROGRESS', createdAt: new Date(Date.now() - 4 * hrMs), meta: { code: 'WO-004', location: 'Central Tower Shaft 2', assignedTech: 'Otis Service Team', slaHours: 6, downtimeHours: 2.0, dueAt: new Date(Date.now() + 2 * hrMs).toISOString() } },
      { title: 'Backup Generator Auto-Transfer Switch Test', category: 'Electrical', priority: 'MEDIUM', status: 'OPEN', createdAt: new Date(Date.now() - 6 * hrMs), meta: { code: 'WO-005', location: 'Substation East', assignedTech: 'Tech. Mizanur Rahman', slaHours: 24, downtimeHours: 0, dueAt: new Date(Date.now() + 18 * hrMs).toISOString() } },
      { title: 'Ward C Hot Water Return Line Minor Leak', category: 'Plumbing', priority: 'LOW', status: 'OPEN', createdAt: new Date(Date.now() - 10 * hrMs), meta: { code: 'WO-006', location: 'Ward C Utility Chase', assignedTech: 'Tech. Kabir Hossain', slaHours: 48, downtimeHours: 0, dueAt: new Date(Date.now() + 38 * hrMs).toISOString() } },
      { title: 'Radiology Suite AHU Filter Replacement', category: 'HVAC', priority: 'MEDIUM', status: 'RESOLVED', createdAt: new Date(Date.now() - 2 * dayMs), meta: { code: 'WO-007', location: 'Imaging Wing L1', assignedTech: 'Eng. Sohel Rana', slaHours: 24, downtimeHours: 0.5, notes: 'HEPA pre-filters replaced; differential pressure normal.' } },
    ];
    for (const o of orders) {
      const created = await prisma.facilityWorkOrder.create({
        data: { title: o.title, category: o.category, priority: o.priority, status: o.status, createdAt: o.createdAt },
      });
      await setMeta('fac_meta', created.id, o.meta);
    }
  }

  // ── 2. Transport & Fleet (Non-Ambulance) ───────────────────────────────────
  const fleet = [
    { plateNumber: 'DHA-FLT-203', type: 'Supply Van', driverName: 'Sohel Mia', status: 'AVAILABLE', meta: { unitCode: 'FLT-03', fuelLevelPct: 76, odometerKm: 41200, nextServiceDueKm: 45000, nextServiceDate: new Date(Date.now() + 22 * dayMs).toISOString().slice(0, 10), assignedRoute: 'Pharmacy Cold-Chain Loop', capacity: '1.8 Ton Refrigerated' } },
    { plateNumber: 'DHA-FLT-204', type: 'Mobile Clinic', driverName: 'Kamal Uddin', status: 'AVAILABLE', meta: { unitCode: 'FLT-04', fuelLevelPct: 62, odometerKm: 29450, nextServiceDueKm: 30000, nextServiceDate: new Date(Date.now() + 4 * dayMs).toISOString().slice(0, 10), assignedRoute: 'Community Outreach Camps', capacity: '4 Exam Bays' } },
    { plateNumber: 'DHA-FLT-205', type: 'Staff Shuttle', driverName: 'Mofizul Islam', status: 'MAINTENANCE', meta: { unitCode: 'FLT-05', fuelLevelPct: 38, odometerKm: 84600, nextServiceDueKm: 85000, nextServiceDate: new Date(Date.now() - 1 * dayMs).toISOString().slice(0, 10), assignedRoute: 'Night Shift Loop B', capacity: '22 Passengers' } },
    { plateNumber: 'DHA-FLT-206', type: 'Linen & Utility Van', driverName: 'Harun Rashid', status: 'IN_USE', meta: { unitCode: 'FLT-06', fuelLevelPct: 88, odometerKm: 19300, nextServiceDueKm: 25000, nextServiceDate: new Date(Date.now() + 54 * dayMs).toISOString().slice(0, 10), assignedRoute: 'Laundry Annex Shuttle', capacity: '2.0 Ton Cargo' } },
  ];
  for (const v of fleet) {
    const existing = await prisma.vehicle.findUnique({ where: { plateNumber: v.plateNumber } });
    if (existing) continue;
    const created = await prisma.vehicle.create({
      data: { plateNumber: v.plateNumber, type: v.type, driverName: v.driverName, status: v.status },
    });
    await setMeta('veh_meta', created.id, v.meta);
  }

  // ── 3. Cafeteria Menu Items ────────────────────────────────────────────────
  const existingMenu = await prisma.cafeteriaMenu.count();
  if (existingMenu < 8) {
    const items = [
      { name: 'Steamed Herb Chicken & Brown Rice', category: 'Patient Meal', price: 4.0, available: true, meta: { dietType: 'Regular', calories: 490, sodiumMg: 460, carbsG: 52, allergens: 'None declared', mealSlot: 'Lunch', soldToday: 28 } },
      { name: 'DASH Low-Sodium Vegetable Lentil Soup', category: 'Patient Meal', price: 3.2, available: true, meta: { dietType: 'Low-Sodium', calories: 260, sodiumMg: 195, carbsG: 34, allergens: 'None declared', mealSlot: 'Dinner', soldToday: 19 } },
      { name: 'Soft Pureed Pumpkin & Fish Congee', category: 'Patient Meal', price: 3.6, available: true, meta: { dietType: 'Soft', calories: 295, sodiumMg: 310, carbsG: 38, allergens: 'Fish', mealSlot: 'Lunch', soldToday: 14 } },
      { name: 'Low-GI Wholegrain Roti & Egg Whites', category: 'Patient Meal', price: 3.0, available: true, meta: { dietType: 'Diabetic', calories: 310, sodiumMg: 290, carbsG: 28, allergens: 'Egg, Gluten', mealSlot: 'Breakfast', soldToday: 22 } },
      { name: 'Staff Balanced Bento Box', category: 'Staff Lunch', price: 5.5, available: true, meta: { dietType: 'Regular', calories: 610, sodiumMg: 620, carbsG: 64, allergens: 'Soy', mealSlot: 'Lunch', soldToday: 44 } },
      { name: 'Fresh Citrus & Mint Cooler', category: 'Visitor Café', price: 2.2, available: true, meta: { dietType: 'Regular', calories: 95, sodiumMg: 15, carbsG: 22, allergens: 'None declared', mealSlot: 'All Day', soldToday: 51 } },
    ];
    for (const m of items) {
      const created = await prisma.cafeteriaMenu.create({
        data: { name: m.name, category: m.category, price: m.price, available: m.available },
      });
      await setMeta('cafe_meta', created.id, m.meta);
    }
  }

  // Ensure at least 1 NPO DietOrder exists for safety check demonstration
  const npoCount = await prisma.dietOrder.count({ where: { dietType: { contains: 'NPO' } } });
  if (npoCount === 0) {
    const pat = await prisma.patient.findFirst({ orderBy: { createdAt: 'asc' } });
    if (pat) {
      await prisma.dietOrder.create({
        data: { patientId: pat.id, dietType: 'NPO (Nil Per Os)', screening: 'Pre-Op Check', notes: 'Nothing by mouth from 00:00 — scheduled morning surgery.' },
      });
    }
  }

  // ── 4. Parking Slots across all 4 zones ────────────────────────────────────
  const slots = [
    { slotCode: 'P-A03', zone: 'Staff', status: 'OCCUPIED', occupiedBy: 'Dr. Farhana Rahman', meta: { passType: 'Staff Permit', gate: 'Gate 3 (Staff)', feeDue: 0 } },
    { slotCode: 'P-A04', zone: 'Staff', status: 'RESERVED', occupiedBy: 'Chief Medical Officer', meta: { passType: 'Reserved VIP', gate: 'Gate 3 (Staff)', reservedFor: 'Chief Medical Officer', feeDue: 0 } },
    { slotCode: 'P-B03', zone: 'Patients / Visitors', status: 'OCCUPIED', occupiedBy: 'DHA-21-7789', meta: { passType: 'Hourly Visitor', gate: 'Gate 2 (Main)', feeDue: 6.0 } },
    { slotCode: 'P-B04', zone: 'Patients / Visitors', status: 'FREE', occupiedBy: null, meta: { passType: 'Hourly Visitor', gate: 'Gate 2 (Main)', feeDue: 0 } },
    { slotCode: 'P-B05', zone: 'Patients / Visitors', status: 'OCCUPIED', occupiedBy: 'DHA-18-4410', meta: { passType: 'Hourly Visitor', gate: 'Gate 2 (Main)', feeDue: 3.0 } },
    { slotCode: 'P-E01', zone: 'Emergency', status: 'OCCUPIED', occupiedBy: 'DHA-15-9921', meta: { passType: 'Emergency Pass', gate: 'Gate 1 (ER)', feeDue: 0 } },
    { slotCode: 'P-E02', zone: 'Emergency', status: 'FREE', occupiedBy: null, meta: { passType: 'Emergency Pass', gate: 'Gate 1 (ER)', feeDue: 0 } },
    { slotCode: 'P-E03', zone: 'Emergency', status: 'RESERVED', occupiedBy: 'On-Call Trauma MD', meta: { passType: 'Emergency Pass', gate: 'Gate 1 (ER)', reservedFor: 'On-Call Trauma MD', feeDue: 0 } },
    { slotCode: 'AMB-01', zone: 'Ambulances', status: 'OCCUPIED', occupiedBy: 'AMB-101 (ALS Unit)', meta: { passType: 'Ambulance Bay', gate: 'Gate 1 (ER)', feeDue: 0 } },
    { slotCode: 'AMB-02', zone: 'Ambulances', status: 'FREE', occupiedBy: null, meta: { passType: 'Ambulance Bay', gate: 'Gate 1 (ER)', feeDue: 0 } },
    { slotCode: 'AMB-03', zone: 'Ambulances', status: 'RESERVED', occupiedBy: 'ICU Transfer Bay', meta: { passType: 'Ambulance Bay', gate: 'Gate 1 (ER)', reservedFor: 'ICU Transfer Bay', feeDue: 0 } },
  ];
  for (const s of slots) {
    const existing = await prisma.parkingSlot.findUnique({ where: { slotCode: s.slotCode } });
    if (existing) continue;
    const created = await prisma.parkingSlot.create({
      data: { slotCode: s.slotCode, zone: s.zone, status: s.status, occupiedBy: s.occupiedBy },
    });
    await setMeta('park_meta', created.id, s.meta);
  }

  console.log('Support operations seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
