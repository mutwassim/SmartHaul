const prisma = require('../config/db');
const { getRoute } = require('./osrm.service');
const logger = require('../utils/logger');

// One routing retry per shipment per interval, so a routing outage does not slow every view
const RETRY_INTERVAL_MS = 10 * 60 * 1000;
const lastAttempt = new Map();

/**
 * Replace an approximate distance once the routing service answers again (FR-RT-5).
 * A shipment that already has a road route is returned unchanged, so a repeated view uses the cache.
 * Returns the shipment with the new route fields, or the shipment as it was.
 */
async function refreshApproximateRoute(shipment) {
  if (!shipment || !shipment.isDistanceApproximate) return shipment;
  const now = Date.now();
  if (now - (lastAttempt.get(shipment.id) || 0) < RETRY_INTERVAL_MS) return shipment;
  lastAttempt.set(shipment.id, now);
  try {
    const route = await getRoute(shipment.pickupLat, shipment.pickupLng, shipment.dropoffLat, shipment.dropoffLng);
    if (!route || route.isDistanceApproximate) return shipment;
    const data = {
      distanceKm: route.distanceKm,
      durationMinutes: route.durationMinutes,
      routePolyline: route.polyline,
      isDistanceApproximate: false,
    };
    await prisma.shipment.update({ where: { id: shipment.id }, data });
    lastAttempt.delete(shipment.id);
    return { ...shipment, ...data };
  } catch (error) {
    logger.warn(`Route refresh failed for shipment ${shipment.id}: ${error.message}`);
    return shipment;
  }
}

module.exports = { refreshApproximateRoute };
