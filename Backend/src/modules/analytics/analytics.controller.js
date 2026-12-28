const prisma = require('../../config/db');
const { successResponse, errorResponse } = require('../../utils/response');
const { ROLES, SHIPMENT_STATUS, ACCOUNT_STATUS } = require('../../config/constants');
const { computeEmptyRunning, EMPTY_RUNNING_BASIS } = require('../../services/emptyRunning.service');
const { parsePeriod } = require('../../utils/period');

const ACTIVE_TRIP_STATUSES = [
  SHIPMENT_STATUS.BOOKED,
  SHIPMENT_STATUS.REACHED_PICKUP,
  SHIPMENT_STATUS.CARGO_LOADED,
  SHIPMENT_STATUS.IN_TRANSIT,
  SHIPMENT_STATUS.REACHED_DESTINATION,
];

/**
 * Platform headline statistics
 * Requirement: FR-AR-1, FR-AD-12, BR-34
 */
async function getPlatformSummary(req, res, next) {
  try {
    const [
      totalCargoOwners,
      totalDrivers,
      totalFleetOwners,
      totalVehicles,
      pendingVerifications,
      activeTrips,
      completedShipments,
      openComplaints,
      usersByRoleStatus,
      shipmentsByStatus,
    ] = await Promise.all([
      prisma.user.count({ where: { role: ROLES.CARGO_OWNER } }),
      prisma.user.count({ where: { role: ROLES.DRIVER } }),
      prisma.user.count({ where: { role: ROLES.FLEET_OWNER } }),
      prisma.vehicle.count(),
      prisma.user.count({ where: { accountStatus: ACCOUNT_STATUS.PENDING } }),
      // An active trip is a shipment from Booked to Reached Destination (SRS Appendix B)
      prisma.shipment.count({ where: { isDraft: false, status: { in: ACTIVE_TRIP_STATUSES } } }),
      prisma.shipment.count({ where: { status: SHIPMENT_STATUS.COMPLETED } }),
      prisma.complaint.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
      prisma.user.groupBy({ by: ['role', 'accountStatus'], _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ['status'], where: { isDraft: false }, _count: { _all: true } }),
    ]);

    // Counts by role and status and by shipment status, each linked to its list on the dashboard (FR-AD-12)
    const byRoleStatus = {};
    for (const row of usersByRoleStatus) {
      byRoleStatus[row.role] = byRoleStatus[row.role] || {};
      byRoleStatus[row.role][row.accountStatus] = row._count._all;
    }
    const byShipmentStatus = {};
    for (const row of shipmentsByStatus) byShipmentStatus[row.status] = row._count._all;

    return successResponse(
      res,
      {
        users: {
          cargoOwners: totalCargoOwners,
          drivers: totalDrivers,
          fleetOwners: totalFleetOwners,
          pendingVerifications,
          byRoleAndStatus: byRoleStatus,
        },
        vehicles: {
          total: totalVehicles,
        },
        shipments: {
          activeTrips,
          completedDeliveries: completedShipments,
          byStatus: byShipmentStatus,
        },
        complaints: {
          open: openComplaints,
        },
      },
      'Platform summary statistics retrieved (FR-AR-1)'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Verification throughput report
 * Requirement: FR-AR-1
 */
async function getVerificationThroughput(req, res, next) {
  try {
    const [pending, approved, rejected] = await Promise.all([
      prisma.verificationDocument.count({ where: { verificationStatus: 'PENDING' } }),
      prisma.verificationDocument.count({ where: { verificationStatus: 'APPROVED' } }),
      prisma.verificationDocument.count({ where: { verificationStatus: 'REJECTED' } }),
    ]);

    return successResponse(
      res,
      {
        pending,
        approved,
        rejected,
        total: pending + approved + rejected,
      },
      'Verification throughput report retrieved (FR-AR-1)'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Route demand analysis (Corridors) over an optional period of shipment creation dates
 * Requirement: FR-AR-3
 */
async function getRouteDemand(req, res, next) {
  try {
    const period = parsePeriod(req.query);
    if (period.error) return errorResponse(res, 'INVALID_DATE_FILTER', period.error, 400);

    // Only the two address columns are read, so every shipment in the period is counted (no sample)
    const shipments = await prisma.shipment.findMany({
      where: { isDraft: false, ...(period.range ? { createdAt: period.range } : {}) },
      select: {
        pickupAddress: true,
        dropoffAddress: true,
      },
    });

    const routeCounts = {};
    shipments.forEach((s) => {
      // Simplified city extraction
      const pickupCity = s.pickupAddress.split(',').pop().trim();
      const dropoffCity = s.dropoffAddress.split(',').pop().trim();
      const corridor = `${pickupCity} -> ${dropoffCity}`;
      routeCounts[corridor] = (routeCounts[corridor] || 0) + 1;
    });

    const formattedRoutes = Object.entries(routeCounts)
      .map(([corridor, count]) => ({ corridor, shipmentCount: count }))
      .sort((a, b) => b.shipmentCount - a.shipmentCount);

    return successResponse(res, formattedRoutes, 'Route demand statistics retrieved (FR-AR-3)');
  } catch (error) {
    next(error);
  }
}

/** Empty-running figures for one group of trips, in the report's field names */
function utilisationFigures(trips) {
  const r = computeEmptyRunning(trips);
  return {
    completedTrips: r.tripCount,
    loadedDistanceKm: r.loadedDistanceKm,
    emptyDistanceKm: r.emptyDistanceKm,
    totalDistanceKm: r.totalDistanceKm,
    emptyRunningPercentage: r.emptyRunningPercentage,
    measuredLegs: r.measuredLegs,
  };
}

/**
 * Empty running & vehicle utilisation report for an optional period (by completion date),
 * with the figures for each vehicle and each fleet
 * Requirement: FR-AR-6
 */
async function getEmptyRunningReport(req, res, next) {
  try {
    const period = parsePeriod(req.query);
    if (period.error) return errorResponse(res, 'INVALID_DATE_FILTER', period.error, 400);

    // Admins see the whole platform; a fleet owner sees only their own vehicles
    const trips = await prisma.trip.findMany({
      where: {
        shipment: { status: SHIPMENT_STATUS.COMPLETED, ...(period.range ? { completedAt: period.range } : {}) },
        ...(req.user.role === ROLES.FLEET_OWNER ? { vehicle: { ownerId: req.user.id } } : {}),
      },
      include: {
        shipment: true,
        vehicle: {
          select: {
            id: true,
            model: true,
            vehicleType: true,
            ownerId: true,
            owner: { select: { id: true, name: true, businessName: true, role: true } },
          },
        },
      },
    });

    const result = computeEmptyRunning(trips);

    // Group by vehicle and by fleet (the vehicle's owner: a fleet owner, or an owner-driver's own one-vehicle fleet)
    const byVehicleMap = new Map();
    const byFleetMap = new Map();
    for (const trip of trips) {
      if (!byVehicleMap.has(trip.vehicleId)) byVehicleMap.set(trip.vehicleId, []);
      byVehicleMap.get(trip.vehicleId).push(trip);
      const ownerId = trip.vehicle ? trip.vehicle.ownerId : null;
      if (!ownerId) continue;
      if (!byFleetMap.has(ownerId)) byFleetMap.set(ownerId, []);
      byFleetMap.get(ownerId).push(trip);
    }

    const byVehicle = [...byVehicleMap.entries()].map(([vehicleId, list]) => {
      const v = list[0].vehicle || {};
      return {
        vehicleId,
        model: v.model || null,
        vehicleType: v.vehicleType || null,
        ownerName: v.owner ? v.owner.businessName || v.owner.name : null,
        ...utilisationFigures(list),
      };
    });

    const byFleet = [...byFleetMap.entries()].map(([ownerId, list]) => {
      const owner = list[0].vehicle.owner || {};
      return {
        ownerId,
        ownerName: owner.businessName || owner.name || null,
        ownerRole: owner.role || null,
        vehicleCount: new Set(list.map((t) => t.vehicleId)).size,
        ...utilisationFigures(list),
      };
    });

    byVehicle.sort((a, b) => b.totalDistanceKm - a.totalDistanceKm);
    byFleet.sort((a, b) => b.totalDistanceKm - a.totalDistanceKm);

    return successResponse(
      res,
      {
        totalCompletedTrips: result.tripCount,
        totalLoadedDistanceKm: result.loadedDistanceKm,
        estimatedTotalDistanceKm: result.totalDistanceKm,
        estimatedEmptyDistanceKm: result.emptyDistanceKm,
        emptyRunningPercentage: result.emptyRunningPercentage,
        measuredLegs: result.measuredLegs,
        basis: EMPTY_RUNNING_BASIS,
        period: { from: req.query.from || null, to: req.query.to || null },
        byVehicle,
        byFleet,
      },
      'Vehicle utilisation & empty running report retrieved (FR-AR-6)'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Payment records and settled amounts, for an optional period of booking dates (read-only)
 * Requirement: FR-PM-8, FR-AR-7
 */
async function getPaymentSummary(req, res, next) {
  try {
    const period = parsePeriod(req.query);
    if (period.error) return errorResponse(res, 'INVALID_DATE_FILTER', period.error, 400);
    const where = period.range ? { createdAt: period.range } : {};

    const [totals, byStatus, frozen] = await Promise.all([
      prisma.paymentRecord.aggregate({ where, _count: { _all: true }, _sum: { agreedFare: true, amountReceived: true } }),
      prisma.paymentRecord.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.paymentRecord.count({ where: { ...where, isFrozen: true } }),
    ]);

    const agreed = totals._sum.agreedFare || 0;
    const received = totals._sum.amountReceived || 0;
    const counts = { PENDING: 0, PARTIAL: 0, PAID: 0 };
    for (const row of byStatus) counts[row.status] = row._count._all;

    return successResponse(
      res,
      {
        recordCount: totals._count._all,
        agreedFarePKR: agreed,
        recordedReceivedPKR: received,
        outstandingPKR: Math.max(0, agreed - received),
        byStatus: counts,
        frozenByDispute: frozen,
        period: { from: req.query.from || null, to: req.query.to || null },
      },
      'Payment summary retrieved (FR-PM-8)'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Export data to CSV format
 * Requirement: FR-AR-5
 */
// Quote a CSV cell, double embedded quotes and neutralise spreadsheet formulas (CSV injection)
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

async function exportReport(req, res, next) {
  try {
    const { reportType } = req.query;

    if (reportType === 'shipments') {
      const shipments = await prisma.shipment.findMany({
        take: 10000, // the largest report of PER-7
        orderBy: { createdAt: 'desc' },
        select: {
          shipmentNumber: true,
          status: true,
          cargoType: true,
          cargoWeight: true,
          requiredVehicleType: true,
          distanceKm: true,
          pickupAddress: true,
          dropoffAddress: true,
          createdAt: true,
        },
      });

      const header = 'Shipment Number,Status,Cargo Type,Weight (t),Vehicle Type,Distance (km),Pickup,Dropoff,Created At\n';
      const rows = shipments
        .map(
          (s) =>
            [
              s.shipmentNumber,
              s.status,
              s.cargoType,
              s.cargoWeight,
              s.requiredVehicleType,
              s.distanceKm,
              s.pickupAddress,
              s.dropoffAddress,
              s.createdAt.toISOString(),
            ]
              .map(csvCell)
              .join(',')
        )
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="shipments_report.csv"');
      return res.status(200).send('\uFEFF' + header + rows);
    }

    return errorResponse(res, 'INVALID_REPORT_TYPE', 'Supported report types for export: shipments', 400);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getPlatformSummary,
  getVerificationThroughput,
  getRouteDemand,
  getEmptyRunningReport,
  getPaymentSummary,
  exportReport,
};
