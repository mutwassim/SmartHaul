const { randomUUID } = require('crypto');
const prisma = require('../../config/db');
const { calculateHaversineDistance } = require('../../services/osrm.service');
const {
  VEHICLE_TYPES,
  ACCOUNT_STATUS,
  LIMITS,
  MATCH_WEIGHTS,
  ROLES,
} = require('../../config/constants');
const logger = require('../../utils/logger');
const { bidCutoff } = require('../../utils/bids');
const { today, deadline } = require('../../utils/deliveryDate');
const { dispatchNotification } = require('../../services/fcm.service');

// Shipment states in which a vehicle is committed to a route (BR-33)
const ACTIVE_TRIP_STATUSES = ['BOOKED', 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT'];
// A driver is committed to a shipment until it is delivered (FR-RM-3)
const COMMITTED_STATUSES = [...ACTIVE_TRIP_STATUSES, 'REACHED_DESTINATION'];
const { ROAD_FACTOR, AVERAGE_SPEED_KMH } = LIMITS; // One speed and road factor for every estimate (C-52)
// Cargo that must not be mixed with a different cargo type on the same vehicle
const SAME_CARGO_ONLY_VEHICLES = ['TANKER', 'REFRIGERATED'];

const MATCHED_LIST_SIZE = 100; // Loads in the matched list of one driver or fleet owner

const straightKm = (a, b) => calculateHaversineDistance(a.lat, a.lng, b.lat, b.lng).distanceKm;

/**
 * Remaining unused capacity in tonnes: rated capacity less the weight already assigned
 * Requirement: FR-RM-9, BR-4, BR-33
 */
function computeRemainingCapacity(ratedCapacity, assignedWeights = []) {
  const used = assignedWeights.reduce((sum, weight) => sum + (Number(weight) || 0), 0);
  return Math.max(0, Math.round((ratedCapacity - used) * 1000) / 1000);
}

/**
 * Extra distance caused by collecting a candidate on the way: A->P->Q->B compared with A->B
 * route = { pickupLat, pickupLng, dropoffLat, dropoffLng } of the committed trip, candidate likewise
 */
function computeDetour(route, candidate) {
  const a = { lat: route.pickupLat, lng: route.pickupLng };
  const b = { lat: route.dropoffLat, lng: route.dropoffLng };
  const p = { lat: candidate.pickupLat, lng: candidate.pickupLng };
  const q = { lat: candidate.dropoffLat, lng: candidate.dropoffLng };

  const baseKm = straightKm(a, b);
  const viaKm = straightKm(a, p) + straightKm(p, q) + straightKm(q, b);
  const detourKm = Math.max(0, viaKm - baseKm);

  return { baseKm, viaKm, detourKm, detourRatio: baseKm > 0 ? detourKm / baseKm : Infinity };
}

/**
 * Route similarity score from 0 (unrelated) to 1 (candidate lies exactly along the committed route)
 * Requirement: FR-RM-7
 */
function computeRouteSimilarity(route, candidate) {
  const { detourRatio } = computeDetour(route, candidate);
  if (!Number.isFinite(detourRatio)) return 0;
  return Math.round(Math.min(1, Math.max(0, 1 - detourRatio)) * 1000) / 1000;
}

/**
 * Decides whether a candidate shipment can share a partially loaded vehicle
 * Requirement: Algorithm 3 (deferred shared loads), BR-33 (weight, cargo compatibility, route closeness, delivery windows)
 * Returns null when not eligible, otherwise { remainingCapacity, similarity, detourKm }
 */
function evaluateSharedLoadEligibility({ vehicle, activeShipments, candidate, now = new Date() }) {
  if (!activeShipments || activeShipments.length === 0) return null;

  // 1. Weight (BR-33)
  const remainingCapacity = computeRemainingCapacity(
    vehicle.ratedCapacity,
    activeShipments.map((s) => s.cargoWeight)
  );
  if (remainingCapacity < candidate.cargoWeight) return null;

  // 2. Cargo compatibility with the vehicle body and, for tankers/reefers, with each other
  const bodyOk =
    isCargoCompatibleWithVehicle(vehicle.vehicleType, candidate.cargoType) &&
    activeShipments.every((s) => isCargoCompatibleWithVehicle(vehicle.vehicleType, s.cargoType));
  if (!bodyOk) return null;
  if (
    SAME_CARGO_ONLY_VEHICLES.includes(vehicle.vehicleType) &&
    activeShipments.some((s) => s.cargoType !== candidate.cargoType)
  ) {
    return null;
  }

  // 3. Candidate must lie close to the committed route (Algorithm 3 (deferred shared loads))
  const committed = activeShipments[0];
  const { detourKm, detourRatio, viaKm } = computeDetour(committed, candidate);
  if (!Number.isFinite(detourRatio) || detourRatio > LIMITS.SHARED_LOAD_DETOUR_PERCENT_MAX / 100) return null;

  // 4. Neither delivery window may be breached (BR-33)
  const hoursFor = (km) => (km * ROAD_FACTOR) / AVERAGE_SPEED_KMH;
  const committedEta = now.getTime() + hoursFor(viaKm) * 3600 * 1000;
  const candidateKm =
    straightKm({ lat: committed.pickupLat, lng: committed.pickupLng }, { lat: candidate.pickupLat, lng: candidate.pickupLng }) +
    straightKm({ lat: candidate.pickupLat, lng: candidate.pickupLng }, { lat: candidate.dropoffLat, lng: candidate.dropoffLng });
  const candidateEta = now.getTime() + hoursFor(candidateKm) * 3600 * 1000;

  if (committedEta > deadline(committed.expectedDeliveryDate).getTime()) return null;
  if (candidateEta > deadline(candidate.expectedDeliveryDate).getTime()) return null;

  return {
    remainingCapacity,
    similarity: computeRouteSimilarity(committed, candidate),
    detourKm: Math.round(detourKm * 10) / 10,
  };
}

/**
 * Proximity points: 60 at the pickup, falling in a straight line to 0 at 200 km or more
 * Requirement: FR-RM-4, Algorithm 1 proximity term (UT-12, DEF-09)
 */
function computeProximityScore(distanceKm) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 0;
  const { PROXIMITY_MAX_POINTS, PROXIMITY_RADIUS_KM } = LIMITS;
  return Math.round(PROXIMITY_MAX_POINTS * Math.max(0, 1 - distanceKm / PROXIMITY_RADIUS_KM));
}

/**
 * Ranking score out of 100 (FR-RM-5, Algorithm 1). Weights are in MATCH_WEIGHTS; none is above 30.
 * A driver with no rating yet (avgRating 0) earns 0 rating points: no credit and no penalty beyond that.
 */
function computeMatchScore({ avgRating, completedTrips, isReturnLoad, isExactType, proximityPoints, sharedSimilarity }) {
  const w = MATCH_WEIGHTS;
  const rating = avgRating > 0 ? (avgRating / 5) * w.RATING : 0;
  const experience = (Math.min(completedTrips || 0, LIMITS.EXPERIENCE_FULL_TRIPS) / LIMITS.EXPERIENCE_FULL_TRIPS) * w.EXPERIENCE;
  const returnLoad = isReturnLoad ? w.RETURN_LOAD : 0;
  const fit = isExactType ? w.VEHICLE_FIT_EXACT : w.VEHICLE_FIT_COMPATIBLE;
  const shared = sharedSimilarity === null || sharedSimilarity === undefined ? 0 : sharedSimilarity * w.SHARED_LOAD;
  return Math.round(rating + experience + returnLoad + fit + shared + (proximityPoints || 0));
}

/**
 * Checks vehicle body type vs cargo type compatibility
 * Requirement: BR-5, Table C-5
 */
function isCargoCompatibleWithVehicle(vehicleType, cargoType) {
  const spec = VEHICLE_TYPES[vehicleType];
  if (!spec || !cargoType) return false;
  // Exact match against the Table C-5 list; cargoType is an enum, so no substring matching (C-13)
  return spec.compatibleCargos.includes(cargoType);
}

/** Smaller empty distance first; an unknown distance sorts after a known one */
function compareDeadhead(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a - b;
}

/**
 * Loads the vehicles that may be recommended, with what ranking needs to know about each: active and
 * recent trips, and which owner-drivers are busy. userIds limits it to vehicles those users own or drive;
 * shipment limits it to vehicles that can carry that load, so the database does the first filtering (PER-3).
 */
async function loadCandidates({ userIds = null, shipment = null } = {}) {
  // 1. Fetch all verified and available vehicles (BR-32)
  const candidates = await prisma.vehicle.findMany({
    where: {
      // ASSIGNED vehicles are kept only so they can be offered shared loads (Algorithm 3 (deferred shared loads))
      availabilityStatus: { in: ['AVAILABLE', 'ASSIGNED'] },
      owner: {
        accountStatus: ACCOUNT_STATUS.VERIFIED,
        isFleetAvailable: true, // a fleet switched to Unavailable offers no vehicle (FR-FO-2)
      },
      // Limited to the vehicles a user owns or drives by default, when re-evaluating that user (FR-RM-11)
      ...(userIds ? { OR: [{ ownerId: { in: userIds } }, { defaultDriverId: { in: userIds } }] } : {}),
      // Capacity and body type (BR-4, BR-5); rankCandidates applies them again with every other rule
      ...(shipment
        ? {
            ratedCapacity: { gte: shipment.cargoWeight },
            vehicleType: { in: Object.keys(VEHICLE_TYPES).filter((type) => isCargoCompatibleWithVehicle(type, shipment.cargoType)) },
          }
        : {}),
    },
    select: {
      id: true,
      vehicleType: true,
      ratedCapacity: true,
      availabilityStatus: true,
      owner: {
        select: {
          id: true,
          role: true,
          name: true,
          phone: true,
          avgRating: true,
          completedTripsCount: true,
          serviceArea: true,
          isAcceptingBids: true,
          lastLat: true,
          lastLng: true,
          lastLocationAt: true,
        },
      },
      defaultDriver: { select: { accountStatus: true, isAcceptingBids: true, lastLat: true, lastLng: true, lastLocationAt: true } },
    },
  });

  // 2. Two queries for every vehicle, not two per vehicle (C-34)
  const vehicleIds = candidates.map((v) => v.id);
  const windowStart = new Date(Date.now() - LIMITS.RETURN_LOAD_WINDOW_HOURS * 60 * 60 * 1000);

  const ownerDriverIds = [...new Set(candidates.filter((v) => v.owner.role === ROLES.DRIVER).map((v) => v.owner.id))];

  // The three lookups do not depend on each other, so they run together (PER-3)
  const [activeTrips, recentTrips, committedTrips] = await Promise.all([
    candidates.some((v) => v.availabilityStatus === 'ASSIGNED')
      ? prisma.trip.findMany({
          where: { vehicleId: { in: vehicleIds }, shipment: { status: { in: ACTIVE_TRIP_STATUSES } } },
          select: { vehicleId: true, shipment: { omit: { routePolyline: true } } },
        })
      : [],
    // Only a recent trip can make a new load a return load (FR-RM-4, C-34)
    prisma.trip.findMany({
      where: {
        vehicleId: { in: vehicleIds },
        updatedAt: { gte: windowStart },
        shipment: { status: { in: ['IN_TRANSIT', 'REACHED_DESTINATION', 'COMPLETED'] } },
      },
      select: { vehicleId: true, shipment: { select: { dropoffLat: true, dropoffLng: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
    // Owner-drivers already committed to another shipment are not available (FR-RM-3)
    ownerDriverIds.length
      ? prisma.trip.findMany({
          where: { driverId: { in: ownerDriverIds }, shipment: { status: { in: COMMITTED_STATUSES } } },
          select: { driverId: true },
        })
      : [],
  ]);

  const activeByVehicle = new Map();
  for (const trip of activeTrips) {
    if (!activeByVehicle.has(trip.vehicleId)) activeByVehicle.set(trip.vehicleId, []);
    activeByVehicle.get(trip.vehicleId).push(trip.shipment);
  }
  const latestTripByVehicle = new Map();
  for (const trip of recentTrips) {
    if (!latestTripByVehicle.has(trip.vehicleId)) latestTripByVehicle.set(trip.vehicleId, trip);
  }
  const busyDrivers = new Set(committedTrips.map((t) => t.driverId));

  return { candidates, activeByVehicle, latestTripByVehicle, busyDrivers };
}

/**
 * Ranks the loaded candidates for one shipment, best vehicle per candidate, best first (FR-RM-2 to FR-RM-8).
 * Pure: reads nothing from the database.
 */
function rankCandidates(shipment, { candidates, activeByVehicle, latestTripByVehicle, busyDrivers }) {
  const recommendations = [];

  for (const vehicle of candidates) {
    const reasons = [];

    // A driver who switched Accepting bids off is not offered loads (FR-DR-19)
    const driverUser = vehicle.defaultDriver || vehicle.owner;
    // The owner's switch counts only for an owner-driver; a fleet owner has no switch (FR-FO-9)
    const ownerOff = vehicle.owner.role === ROLES.DRIVER && vehicle.owner.isAcceptingBids === false;
    if (ownerOff || (vehicle.defaultDriver && vehicle.defaultDriver.isAcceptingBids === false)) {
      continue;
    }

    // The driver who would drive must be verified: a fleet vehicle's default driver too (FR-RM-3)
    if (vehicle.defaultDriver && vehicle.defaultDriver.accountStatus !== ACCOUNT_STATUS.VERIFIED) {
      continue;
    }

    // A free vehicle of an owner-driver who is on another trip is not available; a partly loaded
    // vehicle is still considered below as a shared load (FR-RM-3)
    if (vehicle.availabilityStatus === 'AVAILABLE' && vehicle.owner.role === ROLES.DRIVER && busyDrivers.has(vehicle.owner.id)) {
      continue;
    }

    // Physical capacity filter (BR-4)
    if (vehicle.ratedCapacity < shipment.cargoWeight) {
      continue;
    }
    reasons.push(`Rated capacity (${vehicle.ratedCapacity}t) satisfies cargo weight (${shipment.cargoWeight}t)`);

    // The vehicle body must be able to carry this cargo type (BR-5); the exact requested type ranks higher
    if (!isCargoCompatibleWithVehicle(vehicle.vehicleType, shipment.cargoType)) {
      continue;
    }
    const isExactType = vehicle.vehicleType === shipment.requiredVehicleType;
    if (isExactType) reasons.push('Exact vehicle type match');

    // Service area corridor check (FR-RM-4)
    if (vehicle.owner.serviceArea && vehicle.owner.serviceArea.length > 0) {
      const matchesArea = vehicle.owner.serviceArea.some(
        (area) =>
          shipment.pickupAddress.toLowerCase().includes(area.toLowerCase()) ||
          shipment.dropoffAddress.toLowerCase().includes(area.toLowerCase())
      );
      if (!matchesArea) {
        continue;
      }
      reasons.push('Service area covers shipment corridor');
    }

    // Partially loaded vehicle: only eligible as a shared load (Algorithm 3 (deferred shared loads), BR-33)
    let sharedLoad = null;
    if (vehicle.availabilityStatus === 'ASSIGNED') {
      sharedLoad = evaluateSharedLoadEligibility({
        vehicle,
        activeShipments: activeByVehicle.get(vehicle.id) || [],
        candidate: shipment,
      });

      if (!sharedLoad) {
        continue;
      }
      reasons.push(
        `Shared load: ${sharedLoad.remainingCapacity}t spare, route similarity ${sharedLoad.similarity}, detour ${sharedLoad.detourKm}km`
      );
    }
    const isSharedLoad = sharedLoad !== null;

    // Return-load opportunity (FR-RM-7, FR-RM-8)
    let isReturnLoad = false;
    const recentTrip = latestTripByVehicle.get(vehicle.id);
    if (recentTrip && recentTrip.shipment) {
      const destDist = calculateHaversineDistance(
        recentTrip.shipment.dropoffLat,
        recentTrip.shipment.dropoffLng,
        shipment.pickupLat,
        shipment.pickupLng
      );

      if (destDist.distanceKm <= LIMITS.RETURN_LOAD_RADIUS_KM) {
        isReturnLoad = true;
        reasons.push(`Return-load match: completing previous delivery within ${destDist.distanceKm}km`);
      }
    }

    // Proximity (FR-RM-4): distance from where the vehicle will be free to this pickup. The reference is the
    // destination of its current trip; else the driver's shared live position (Accepting bids on, not older than
    // LIVE_LOCATION_MAX_AGE_MINUTES); else the destination of its latest trip. No known reference: no points.
    let proximityScore = 0;
    let deadheadKm = null; // Estimated empty kilometres to reach the pickup (FR-RM-8 tie-break)
    const activeShipment = (activeByVehicle.get(vehicle.id) || [])[0] || null;
    const liveMaxAgeMs = LIMITS.LIVE_LOCATION_MAX_AGE_MINUTES * 60 * 1000;
    const liveSource = [driverUser, vehicle.owner].find(
      (u) => u && u.lastLat != null && u.lastLng != null && u.lastLocationAt && Date.now() - new Date(u.lastLocationAt).getTime() <= liveMaxAgeMs
    );
    let reference = null;
    let referenceLabel = 'its next free point';
    if (activeShipment) {
      reference = { lat: activeShipment.dropoffLat, lng: activeShipment.dropoffLng };
    } else if (liveSource) {
      reference = { lat: liveSource.lastLat, lng: liveSource.lastLng };
      referenceLabel = 'its current position';
    } else if (recentTrip && recentTrip.shipment) {
      reference = { lat: recentTrip.shipment.dropoffLat, lng: recentTrip.shipment.dropoffLng };
    }
    if (reference) {
      const roadKm = straightKm(reference, { lat: shipment.pickupLat, lng: shipment.pickupLng }) * ROAD_FACTOR;
      deadheadKm = Math.round(roadKm * 10) / 10;
      proximityScore = computeProximityScore(roadKm);
      if (proximityScore > 0) reasons.push(`Proximity: about ${Math.round(roadKm)}km from ${referenceLabel} to pickup`);
    }

    // Composite ranking score (FR-RM-5, Algorithm 1)
    const totalScore = computeMatchScore({
      avgRating: vehicle.owner.avgRating,
      completedTrips: vehicle.owner.completedTripsCount,
      isReturnLoad,
      isExactType,
      proximityPoints: proximityScore,
      sharedSimilarity: isSharedLoad ? sharedLoad.similarity : null,
    });

    recommendations.push({
      candidateId: vehicle.owner.id,
      vehicleId: vehicle.id,
      vehicleType: vehicle.vehicleType,
      ratedCapacity: vehicle.ratedCapacity,
      owner: vehicle.owner,
      matchScore: totalScore,
      matchReasons: reasons,
      isReturnLoad,
      isSharedLoad,
      deadheadKm,
    });
  }

  // Best vehicle per candidate, highest score first (FR-RM-5)
  // Equal scores: fewer kilometres driven empty to the pickup (FR-RM-8), then the higher average rating (Algorithm 1)
  recommendations.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      compareDeadhead(a.deadheadKm, b.deadheadKm) ||
      (b.owner.avgRating || 0) - (a.owner.avgRating || 0)
  );
  const seen = new Set();
  const ranked = recommendations.filter((rec) => {
    if (seen.has(rec.candidateId)) return false;
    seen.add(rec.candidateId);
    return true;
  });

  return ranked;
}

/**
 * Tells candidates who became eligible after publication, once per shipment (FR-RM-11).
 * matches = [{ candidateId, shipment, matchScore, isReturnLoad }]. Each candidate gets one message however
 * many shipments they now match: it names the best one and counts the rest. Shipments whose delivery date
 * has passed are left out, because the matched list does not show them either.
 */
async function notifyNewMatches(matches) {
  const current = matches.filter((m) => m.shipment.expectedDeliveryDate >= today());
  if (current.length === 0) return;

  const told = await prisma.notification.findMany({
    where: {
      type: 'NEW_MATCHING_SHIPMENT',
      recipientId: { in: [...new Set(current.map((m) => m.candidateId))] },
      relatedShipmentId: { in: [...new Set(current.map((m) => m.shipment.id))] },
    },
    select: { recipientId: true, relatedShipmentId: true },
  });
  const alreadyTold = new Set(told.map((n) => `${n.recipientId}|${n.relatedShipmentId}`));

  const byCandidate = new Map();
  for (const match of current) {
    if (alreadyTold.has(`${match.candidateId}|${match.shipment.id}`)) continue;
    if (!byCandidate.has(match.candidateId)) byCandidate.set(match.candidateId, []);
    byCandidate.get(match.candidateId).push(match);
  }

  await Promise.allSettled(
    [...byCandidate].map(([recipientId, found]) => {
      const best = found.reduce((a, b) => (b.matchScore > a.matchScore ? b : a));
      const others = found.length - 1;
      return dispatchNotification({
        recipientId,
        type: 'NEW_MATCHING_SHIPMENT',
        title: 'New Matching Shipment',
        message: matchMessage(best.shipment, best.isReturnLoad) + (others ? ` ${others} more in your matched list.` : ''),
        relatedShipmentId: best.shipment.id,
      });
    })
  );
}

const matchMessage = (shipment, isReturnLoad) =>
  `${shipment.shipmentNumber}: ${shipment.pickupAddress} to ${shipment.dropoffAddress}, ${shipment.cargoWeight}t.${isReturnLoad ? ' Return load for you.' : ''}`;

/**
 * Computes recommendations for a shipment, stores them, and notifies the best candidates
 * Requirement: MOD-5, FR-RM-1 to FR-RM-10, FR-NC-3
 * reopened: true when a booked shipment is open again; only candidates who were not matched to it
 * before are told (FR-RM-11), instead of the top candidates at publication (FR-NC-3).
 * Returns the ranked candidates, or null when matching failed, so "nobody matches" is never claimed by mistake.
 */
async function computeRecommendationsForShipment(shipmentId, { reopened = false } = {}) {
  try {
    const shipment = await prisma.shipment.findUnique({
      where: { id: shipmentId },
    });

    if (!shipment || shipment.isDraft || shipment.status !== 'PENDING') {
      return [];
    }

    const ranked = rankCandidates(shipment, await loadCandidates({ shipment }));

    // Persist the latest run for the feed and for audit (FR-RM-10)
    const kept = ranked.slice(0, 50);
    const before = reopened
      ? await prisma.recommendationLog.findMany({ where: { shipmentId }, select: { candidateId: true } })
      : [];
    await prisma.$transaction([
      prisma.recommendationLog.deleteMany({ where: { shipmentId } }),
      prisma.recommendationLog.createMany({
        data: kept.map((rec) => ({
          shipmentId,
          candidateId: rec.candidateId,
          matchScore: rec.matchScore,
          matchReasons: rec.matchReasons,
          isReturnLoad: rec.isReturnLoad,
          isSharedLoad: rec.isSharedLoad,
          deadheadKm: rec.deadheadKm,
        })),
      }),
    ]);

    if (reopened) {
      const known = new Set(before.map((row) => row.candidateId));
      const fresh = kept.filter((rec) => !rec.isSharedLoad && !known.has(rec.candidateId));
      await notifyNewMatches(fresh.slice(0, LIMITS.NOTIFY_TOP_CANDIDATES).map((rec) => ({ ...rec, shipment })));
      return ranked;
    }

    // Tell the best-ranked candidates when the shipment is published (FR-NC-3). Shared-load suggestions are
    // experimental and cannot be booked, so they must not take a place from a carrier who can carry the load.
    await Promise.allSettled(
      kept.filter((rec) => !rec.isSharedLoad).slice(0, LIMITS.NOTIFY_TOP_CANDIDATES).map((rec) =>
        dispatchNotification({
          recipientId: rec.candidateId,
          type: 'NEW_MATCHING_SHIPMENT',
          title: 'New Matching Shipment',
          message: matchMessage(shipment, rec.isReturnLoad),
          relatedShipmentId: shipmentId,
        })
      )
    );

    return ranked;
  } catch (error) {
    logger.error('Error computing recommendations:', error);
    return null;
  }
}

/**
 * Re-evaluates the given users against every open shipment after a change to their eligibility: availability,
 * a vehicle added or changed, a booking made or finished, verification or suspension (FR-RM-11).
 * Only these users' recommendation rows are replaced. A user who had no row for a shipment and now has one is
 * newly eligible and is told once; notify: false is for a change the user made while looking at the list.
 * Never throws: a failure is logged and the request that caused it still succeeds.
 */
async function recomputeForUsers(userIds, { notify = true } = {}) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (ids.length === 0) return 0;
  try {
    // The users themselves, and the fleet owners whose vehicles they drive by default. Every vehicle of
    // those owners is loaded, so replacing an owner's rows keeps the recommendations of their other vehicles.
    const drivenBy = await prisma.vehicle.findMany({ where: { defaultDriverId: { in: ids } }, select: { ownerId: true } });
    const affected = [...new Set([...ids, ...drivenBy.map((v) => v.ownerId)])];
    const context = await loadCandidates({ userIds: affected });
    // Only what matching reads, and only loads one of these vehicles could lift (BR-4)
    const maxCapacity = Math.max(0, ...context.candidates.map((v) => v.ratedCapacity));
    const open = await prisma.shipment.findMany({
      where: { status: 'PENDING', isDraft: false, cargoWeight: { lte: maxCapacity } },
      select: {
        id: true, shipmentNumber: true, pickupAddress: true, pickupLat: true, pickupLng: true, dropoffAddress: true, dropoffLat: true,
        dropoffLng: true, cargoType: true, cargoWeight: true, requiredVehicleType: true, expectedDeliveryDate: true,
      },
    });

    const theirRows = { candidateId: { in: affected }, shipment: { status: 'PENDING', isDraft: false } };
    const before = await prisma.recommendationLog.findMany({ where: theirRows, select: { candidateId: true, shipmentId: true } });
    const known = new Set(before.map((row) => `${row.candidateId}|${row.shipmentId}`));

    const rows = [];
    const fresh = [];
    for (const shipment of open) {
      for (const rec of rankCandidates(shipment, context)) {
        // Shared-load suggestions are experimental, so they appear in the list but raise no message
        if (!rec.isSharedLoad && !known.has(`${rec.candidateId}|${shipment.id}`)) fresh.push({ ...rec, shipment });
        rows.push({
          id: randomUUID(),
          shipmentId: shipment.id,
          candidateId: rec.candidateId,
          matchScore: rec.matchScore,
          matchReasons: rec.matchReasons,
          isReturnLoad: rec.isReturnLoad,
          isSharedLoad: rec.isSharedLoad,
          deadheadKm: rec.deadheadKm,
        });
      }
    }

    // One user can match thousands of open loads, so the rows are sent as one value, not eight parameters each (PER-3)
    await prisma.$transaction([
      prisma.recommendationLog.deleteMany({ where: theirRows }),
      prisma.$executeRaw`
        INSERT INTO "RecommendationLog" ("id", "shipmentId", "candidateId", "matchScore", "matchReasons", "isReturnLoad", "isSharedLoad", "deadheadKm", "computedAt")
        SELECT r."id", r."shipmentId", r."candidateId", r."matchScore", r."matchReasons", r."isReturnLoad", r."isSharedLoad", r."deadheadKm", now() AT TIME ZONE 'UTC'
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("id" text, "shipmentId" text, "candidateId" text, "matchScore" float8,
          "matchReasons" text[], "isReturnLoad" boolean, "isSharedLoad" boolean, "deadheadKm" float8)
        JOIN "Shipment" s ON s."id" = r."shipmentId"`,
    ]);
    if (notify) await notifyNewMatches(fresh);
    return rows.length;
  } catch (error) {
    logger.error('Error re-evaluating recommendations:', error);
    return 0;
  }
}

/**
 * Returns matched open shipments for a driver or fleet owner, best match first
 * Requirement: FR-DR-3, FR-FO-9, FR-RM-5
 */
async function getMatchedShipmentsForUser(user) {
  try {
    if (user.isFleetAvailable === false) return []; // the whole fleet is out of matching (FR-FO-2)
    // Best stored recommendations first, so a high-scoring load is never lost behind newer ones (FR-RM-5)
    const logs = await prisma.recommendationLog.findMany({
      where: { candidateId: user.id, shipment: { status: 'PENDING', isDraft: false, expectedDeliveryDate: { gte: today() } } },
      // Among equals the newest comes first, so a load published a moment ago is in the list
      orderBy: [{ matchScore: 'desc' }, { deadheadKm: { sort: 'asc', nulls: 'last' } }, { shipment: { createdAt: 'desc' } }],
      take: MATCHED_LIST_SIZE,
    });
    const listFull = logs.length === MATCHED_LIST_SIZE;
    const recByShipment = new Map();
    for (const log of logs) {
      if (!recByShipment.has(log.shipmentId)) recByShipment.set(log.shipmentId, log);
    }

    // Shipments the user's available vehicles can carry but that have no stored recommendation yet
    const vehicles = await prisma.vehicle.findMany({
      where: { ownerId: user.id, availabilityStatus: 'AVAILABLE' },
    });
    const maxCapacity = vehicles.length ? Math.max(...vehicles.map((v) => v.ratedCapacity)) : 0;

    const shipments = await prisma.shipment.findMany({
      where: {
        status: 'PENDING',
        isDraft: false,
        expectedDeliveryDate: { gte: today() },
        OR: [
          { id: { in: [...recByShipment.keys()] } },
          ...(vehicles.length && !listFull ? [{ cargoWeight: { lte: maxCapacity } }] : []),
        ],
      },
      // C-33; pickup and drop-off contacts are for the booked carrier only
      omit: { routePolyline: true, pickupContactPhone: true, dropoffContactPhone: true, pickupContactName: true, dropoffContactName: true },
      include: {
        cargoOwner: {
          select: { id: true, name: true, avgRating: true },
        },
        bids: {
          where: { bidderId: user.id, status: 'ACTIVE', createdAt: { gt: bidCutoff() } },
          select: { id: true, proposedFare: true, status: true, estimatedDeliveryTime: true, vehicleId: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    // A shipment without a stored recommendation still needs the declared service area (FR-RM-4);
    // the authentication middleware loads it with the user
    const areas = Array.isArray(user.serviceArea) ? user.serviceArea : [];
    const inArea = (s) =>
      areas.length === 0 ||
      areas.some(
        (area) =>
          s.pickupAddress.toLowerCase().includes(area.toLowerCase()) ||
          s.dropoffAddress.toLowerCase().includes(area.toLowerCase())
      );

    const eligible = shipments.filter(
      (s) =>
        recByShipment.has(s.id) ||
        (inArea(s) &&
          vehicles.some((v) => v.ratedCapacity >= s.cargoWeight && isCargoCompatibleWithVehicle(v.vehicleType, s.cargoType)))
    );

    return eligible
      .map((s) => {
        const rec = recByShipment.get(s.id);
        return {
          ...s,
          myBid: s.bids.length > 0 ? s.bids[0] : null,
          bids: undefined,
          // Which of the user's available vehicles can carry it (FR-FO-9)
          qualifyingVehicleIds: vehicles
            .filter((v) => v.ratedCapacity >= s.cargoWeight && isCargoCompatibleWithVehicle(v.vehicleType, s.cargoType))
            .map((v) => v.id),
          recommendation: rec
            ? {
                score: rec.matchScore,
                reasons: rec.matchReasons,
                isReturnLoad: rec.isReturnLoad,
                isSharedLoad: rec.isSharedLoad,
                deadheadKm: rec.deadheadKm,
              }
            : null,
        };
      })
      .sort((a, b) => {
        // Ranked matches first by score, then the rest newest first
        if (a.recommendation && b.recommendation) {
          // Comparable matches: the one with fewer kilometres driven empty first (FR-RM-8)
          return (
            b.recommendation.score - a.recommendation.score ||
            compareDeadhead(a.recommendation.deadheadKm, b.recommendation.deadheadKm)
          );
        }
        if (a.recommendation) return -1;
        if (b.recommendation) return 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
      .slice(0, MATCHED_LIST_SIZE);
  } catch (error) {
    logger.error('Error fetching matched shipments for user:', error);
    throw error;
  }
}

module.exports = {
  isCargoCompatibleWithVehicle,
  computeRemainingCapacity,
  computeMatchScore,
  computeRouteSimilarity,
  computeProximityScore,
  evaluateSharedLoadEligibility,
  computeRecommendationsForShipment,
  recomputeForUsers,
  getMatchedShipmentsForUser,
};
