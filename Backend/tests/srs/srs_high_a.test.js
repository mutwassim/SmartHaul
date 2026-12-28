/**
 * One separate test for each High requirement of cargo owners, drivers and fleet owners (FR-CO, FR-DR, FR-FO).
 * The requirement ID comes first in every title. Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const {
  app, prisma, request, PNG, API, auth, hoursAhead, register, verify, giveVehicle, verifiedDriver, shipmentBody, newShipment,
  bid, accept, bookedJob, setStatus, deliver, confirm, get, post, put, del, setup, teardown, matched, sees, told, shipmentRow,
  setAccount, fleetWithDriver, fleetJob, joinFleet, socket, wsSend, report, rnd,
} = require('./highHelpers');

const { dateOnly } = require('../../src/utils/deliveryDate');

jest.setTimeout(120000);
beforeAll(setup);
afterAll(teardown);

const advance = async (job, ...statuses) => {
  for (const s of statuses) expect([s, (await setStatus(job.driver, job.trip.id, s)).status]).toEqual([s, 200]);
};
const uploadProof = (job, n = 1) => {
  let r = request(app).post(`${API}/driver/trips/${job.trip.id}/proof-of-delivery`).set(auth(job.driver.token)).field('note', 'Left at gate 2');
  for (let i = 0; i < n; i += 1) r = r.attach('podImages', PNG, `p${i}.png`);
  return r;
};

describe('Cargo owner, High requirements', () => {
  test('FR-CO-2: a shipment is created from pickup, drop-off, cargo, weight, optional dimensions, vehicle type and date', async () => {
    const owner = await register('CARGO_OWNER', 'co2');
    const body = shipmentBody({ cargoDimensions: '4 x 2 x 2 m' });
    const res = await post(owner, '/shipments', body);
    expect(res.status).toBe(201);
    const saved = await shipmentRow(res.body.data.id);
    for (const f of ['pickupAddress', 'pickupLat', 'pickupLng', 'dropoffAddress', 'dropoffLat', 'dropoffLng', 'cargoType', 'cargoWeight', 'cargoDimensions', 'requiredVehicleType']) {
      expect([f, saved[f]]).toEqual([f, body[f]]);
    }
    expect(saved.expectedDeliveryDate).toEqual(dateOnly(body.expectedDeliveryDate)); // the Pakistan calendar day
  });

  test('FR-CO-3: each missing or invalid mandatory field is named and no record is created', async () => {
    const owner = await register('CARGO_OWNER', 'co3');
    for (const field of ['pickupAddress', 'pickupLat', 'dropoffAddress', 'dropoffLng', 'cargoType', 'cargoWeight', 'requiredVehicleType', 'expectedDeliveryDate']) {
      const body = shipmentBody();
      delete body[field];
      const res = await post(owner, '/shipments', body);
      expect([field, res.status]).toEqual([field, 422]);
      expect(res.body.error.details.map((d) => d.field)).toContain(field);
    }
    const two = await post(owner, '/shipments', shipmentBody({ cargoWeight: -1, expectedDeliveryDate: '2020-01-01' }));
    expect(two.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['cargoWeight', 'expectedDeliveryDate']));
    expect(await prisma.shipment.count({ where: { cargoOwnerId: owner.id } })).toBe(0);
  });

  test('FR-CO-5: a submitted shipment is Pending, has a unique number and is passed to matching', async () => {
    const owner = await register('CARGO_OWNER', 'co5');
    const driver = await verifiedDriver('co5d');
    const [a, b] = [await shipmentRow(await newShipment(owner)), await shipmentRow(await newShipment(owner))];
    expect(a.status).toBe('PENDING');
    expect(a.shipmentNumber).toMatch(/^SH-\d{4}-\d{5,}$/);
    expect(a.shipmentNumber).not.toBe(b.shipmentNumber);
    expect(await prisma.recommendationLog.count({ where: { shipmentId: a.id, candidateId: driver.id } })).toBe(1);
  });

  test('FR-CO-6: the owner sees every active bid with bidder, type, vehicle, fare, time, rating and trips', async () => {
    const owner = await register('CARGO_OWNER', 'co6');
    const driver = await verifiedDriver('co6d');
    const { fleet } = await fleetWithDriver('co6f');
    const id = await newShipment(owner);
    expect((await bid(driver, id, 41000)).status).toBe(201);
    expect((await post(fleet, '/driver/bids', { shipmentId: id, proposedFare: 39000, estimatedDeliveryTime: hoursAhead(30), vehicleId: fleet.vehicle.id })).status).toBe(201);
    const bids = (await get(owner, `/shipments/${id}`)).body.data.bids;
    expect(bids.map((b) => b.proposedFare)).toEqual([39000, 41000]);
    expect(bids.map((b) => b.bidder.role)).toEqual(['FLEET_OWNER', 'DRIVER']);
    for (const b of bids) {
      expect(b.offeredVehicleType).toBe('OPEN_BODY');
      expect(new Date(b.estimatedDeliveryTime).getTime()).toBeGreaterThan(Date.now());
      expect(b.bidder).toEqual(expect.objectContaining({ name: expect.any(String), avgRating: expect.any(Number), completedTripsCount: expect.any(Number) }));
    }
  });

  test('FR-CO-7: accepting one bid books it, reserves the vehicle, rejects the others and creates the payment record', async () => {
    const owner = await register('CARGO_OWNER', 'co7');
    const [d1, d2] = [await verifiedDriver('co7a'), await verifiedDriver('co7b')];
    const id = await newShipment(owner);
    const b1 = (await bid(d1, id, 40000)).body.data;
    const b2 = (await bid(d2, id, 45000)).body.data;

    // the fare changed after the owner looked: refused, and the new fare is shown
    expect((await put(d1, `/driver/bids/${b1.id}`, { proposedFare: 43000 })).status).toBe(200);
    const stale = await accept(owner, id, b1);
    expect(stale.status).toBe(409);
    expect(JSON.stringify(stale.body)).toMatch(/43,?000/);

    expect((await accept(owner, id, { ...b1, proposedFare: 43000 })).status).toBe(200);
    expect((await shipmentRow(id)).status).toBe('BOOKED');
    const bids = await prisma.bid.findMany({ where: { shipmentId: id } });
    expect(bids.find((b) => b.id === b1.id).status).toBe('ACCEPTED');
    expect(bids.find((b) => b.id === b2.id).status).toBe('REJECTED');
    expect((await prisma.vehicle.findUnique({ where: { id: d1.vehicle.id } })).availabilityStatus).toBe('ASSIGNED');
    expect(await prisma.paymentRecord.findUnique({ where: { shipmentId: id } })).toMatchObject({ agreedFare: 43000, status: 'PENDING' });
    expect((await accept(owner, id, b2)).status).toBe(409);
    expect((await bid(await verifiedDriver('co7c'), id)).status).toBe(409);

    // a bid older than 24 hours cannot be accepted
    const late = await newShipment(owner);
    const old = (await bid(d2, late)).body.data;
    await prisma.bid.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 25 * 3600 * 1000) } });
    expect((await accept(owner, late, old)).status).toBe(409);
    expect((await shipmentRow(late)).status).toBe('PENDING');
  });

  test('FR-CO-8: cancelling needs a reason, withdraws bids, releases the vehicle and tells everyone affected', async () => {
    const owner = await register('CARGO_OWNER', 'co8');
    const driver = await verifiedDriver('co8d');
    const id = await newShipment(owner);
    const b = (await bid(driver, id)).body.data;
    expect((await put(owner, `/shipments/${id}/cancel`, {})).status).toBe(422);
    expect((await put(owner, `/shipments/${id}/cancel`, { reason: 'Order cancelled' })).status).toBe(200);
    expect((await shipmentRow(id)).status).toBe('CANCELLED');
    expect((await prisma.bid.findUnique({ where: { id: b.id } })).status).not.toBe('ACTIVE');
    expect((await told(driver, id)).some((n) => /cancel/i.test(n.title + n.message))).toBe(true);

    const job = await bookedJob();
    expect((await put(job.owner, `/shipments/${job.shipmentId}/cancel`, { reason: 'Order cancelled' })).status).toBe(200);
    expect((await prisma.vehicle.findUnique({ where: { id: job.driver.vehicle.id } })).availabilityStatus).toBe('AVAILABLE');
    expect((await told(job.driver, job.shipmentId)).some((n) => /cancel/i.test(n.title + n.message))).toBe(true);
  });

  test('FR-CO-9: the owner sees each status from Pending to Completed, and Cancelled', async () => {
    const owner = await register('CARGO_OWNER', 'co9');
    const waiting = await newShipment(owner);
    const status = async (who, id) => (await get(who, `/shipments/${id}`)).body.data.status;
    expect(await status(owner, waiting)).toBe('PENDING');
    await put(owner, `/shipments/${waiting}/cancel`, { reason: 'Not needed' });
    expect(await status(owner, waiting)).toBe('CANCELLED');

    const job = await bookedJob();
    expect(await status(job.owner, job.shipmentId)).toBe('BOOKED');
    for (const s of ['REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION']) {
      await advance(job, s);
      expect(await status(job.owner, job.shipmentId)).toBe(s);
    }
    await uploadProof(job);
    await advance(job, 'DELIVERED');
    expect(await status(job.owner, job.shipmentId)).toBe('DELIVERED');
    await confirm(job.owner, job.shipmentId);
    expect(await status(job.owner, job.shipmentId)).toBe('COMPLETED');
  });

  test('FR-CO-10: during the tracking period the owner gets the last position, its time and the planned route', async () => {
    const job = await bookedJob();
    await advance(job, 'REACHED_PICKUP');
    await report(socket(), job.driver, job.trip.id, { latitude: 31.9, longitude: 74.1 });
    const view = (await get(job.owner, `/tracking/shipment/${job.shipmentId}`)).body.data;
    expect(view.latestPosition).toMatchObject({ latitude: 31.9, longitude: 74.1 });
    expect(Date.now() - new Date(view.latestPosition.recordedAt).getTime()).toBeLessThan(30000);
    expect(view.routePolyline).toBeTruthy();
  });

  test('FR-CO-11: the owner can open every proof-of-delivery image and read the note', async () => {
    const job = await bookedJob();
    await advance(job, 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION');
    expect((await uploadProof(job, 3)).status).toBeLessThan(300);
    const proof = (await get(job.owner, `/shipments/${job.shipmentId}`)).body.data.proofOfDelivery;
    expect(proof.note).toBe('Left at gate 2');
    const links = JSON.stringify(proof).match(/\/api\/v1\/storage\/file[^"]+/g);
    expect(links).toHaveLength(3);
    for (const link of links) expect((await request(app).get(link)).status).toBe(200);
  });

  test('FR-CO-12: only a Delivered shipment can be confirmed; it completes, frees the vehicle and opens ratings', async () => {
    const job = await bookedJob();
    expect((await confirm(job.owner, job.shipmentId)).status).toBeGreaterThanOrEqual(400);
    await deliver(job);
    expect((await post(job.owner, '/ratings', { shipmentId: job.shipmentId, score: 5 })).status).toBeGreaterThanOrEqual(400);
    expect((await confirm(job.owner, job.shipmentId)).status).toBe(200);
    const s = await shipmentRow(job.shipmentId);
    expect(s.status).toBe('COMPLETED');
    expect(s.completedAt).not.toBeNull();
    expect((await prisma.paymentRecord.findUnique({ where: { shipmentId: job.shipmentId } })).status).toBe('PENDING');
    expect((await prisma.vehicle.findUnique({ where: { id: job.driver.vehicle.id } })).availabilityStatus).toBe('AVAILABLE');
    expect((await post(job.owner, '/ratings', { shipmentId: job.shipmentId, score: 5 })).status).toBe(201);
    expect((await post(job.driver, '/ratings', { shipmentId: job.shipmentId, score: 4 })).status).toBe(201);
  });
});

describe('Driver, High requirements', () => {
  test('FR-DR-1: a driver who is not Verified cannot bid, join a fleet or move a trip', async () => {
    const driver = await register('DRIVER', 'dr1');
    await giveVehicle(driver.id);
    const id = await newShipment(await register('CARGO_OWNER', 'dr1o'));
    expect((await bid(driver, id)).status).toBe(403);
    expect((await get(driver, '/driver/matched-shipments')).status).toBe(403);
    const job = await bookedJob();
    await prisma.user.update({ where: { id: job.driver.id }, data: { accountStatus: 'PENDING' } });
    expect((await setStatus(job.driver, job.trip.id, 'REACHED_PICKUP')).status).toBe(403);
    expect((await shipmentRow(job.shipmentId)).status).toBe('BOOKED');
  });

  test('FR-DR-2: the driver updates the service area and registers a vehicle whose type, number and capacity are fixed', async () => {
    const driver = await register('DRIVER', 'dr2');
    await verify(driver);
    expect((await put(driver, '/users/me', { serviceArea: ['Lahore', 'Islamabad'] })).status).toBe(200);
    expect((await get(driver, '/users/me')).body.data.serviceArea).toEqual(['Lahore', 'Islamabad']);
    const add = await post(driver, '/driver/vehicles', { registrationNumber: `HI-${rnd()}`, vehicleType: 'OPEN_BODY', ratedCapacity: 2.5, model: 'Shehzore', year: 2019 });
    expect(add.status).toBe(201);
    const id = add.body.data.id;
    await put(driver, `/driver/vehicles/${id}`, { model: 'Shehzore X', year: 2021, vehicleType: 'TANKER', ratedCapacity: 3, registrationNumber: 'ZZ-1' });
    const v = await prisma.vehicle.findUnique({ where: { id } });
    expect(v).toMatchObject({ model: 'Shehzore X', year: 2021, vehicleType: 'OPEN_BODY', ratedCapacity: 2.5 });
  });

  test('FR-DR-3: a load is shown only when body, capacity, availability and verification all fit', async () => {
    const owner = await register('CARGO_OWNER', 'dr3');
    const people = {};
    for (const k of ['fits', 'body', 'weight', 'parked', 'unverified']) people[k] = await verifiedDriver(`dr3${k}`);
    const change = (k, data) => prisma.vehicle.update({ where: { id: people[k].vehicle.id }, data });
    await change('body', { vehicleType: 'TANKER' });
    await change('weight', { ratedCapacity: 2 });
    await change('parked', { availabilityStatus: 'UNDER_MAINTENANCE' });
    await prisma.user.update({ where: { id: people.unverified.id }, data: { accountStatus: 'PENDING' } });
    const id = await newShipment(owner);
    expect(await sees(people.fits, id)).toBe(true);
    for (const k of ['body', 'weight', 'parked']) expect([k, await sees(people[k], id)]).toEqual([k, false]);
    expect((await get(people.unverified, '/driver/matched-shipments')).status).toBe(403);
  });

  test('FR-DR-5: the load detail shows all eight facts before a bid and marks an approximate distance', async () => {
    const driver = await verifiedDriver('dr5');
    const id = await newShipment(await register('CARGO_OWNER', 'dr5o'), { cargoDimensions: '3 x 2 x 2 m' });
    const load = (await get(driver, `/driver/matched-shipments/${id}`)).body.data;
    for (const f of ['pickupAddress', 'dropoffAddress', 'cargoType', 'cargoWeight', 'cargoDimensions', 'requiredVehicleType', 'expectedDeliveryDate', 'distanceKm']) {
      expect([f, Boolean(load[f])]).toEqual([f, true]);
    }
    expect(load.isDistanceApproximate).toBe(false);
  });

  test('FR-DR-6: a bid needs a suitable vehicle and a time within the delivery date; only one of two simultaneous bids is kept', async () => {
    const driver = await verifiedDriver('dr6');
    const id = await newShipment(await register('CARGO_OWNER', 'dr6o'));
    const offer = (over = {}) => post(driver, '/driver/bids', { shipmentId: id, proposedFare: 40000, estimatedDeliveryTime: hoursAhead(36), vehicleId: driver.vehicle.id, ...over });
    expect((await offer({ estimatedDeliveryTime: hoursAhead(24 * 9) })).status).toBe(422);
    const small = await giveVehicle(driver.id, { ratedCapacity: 1 });
    expect((await offer({ vehicleId: small.id })).status).toBe(422);
    const tanker = await giveVehicle(driver.id, { vehicleType: 'TANKER', ratedCapacity: 20 });
    expect((await offer({ vehicleId: tanker.id })).status).toBe(422);
    const parked = await giveVehicle(driver.id, { availabilityStatus: 'INACTIVE' });
    expect((await offer({ vehicleId: parked.id })).status).toBe(409);
    const both = await Promise.all([offer(), offer()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.bid.count({ where: { shipmentId: id, bidderId: driver.id, status: 'ACTIVE' } })).toBe(1);
  });

  test('FR-DR-7: a bid can be revised and withdrawn before acceptance, and neither afterwards', async () => {
    const owner = await register('CARGO_OWNER', 'dr7');
    const driver = await verifiedDriver('dr7d');
    const id = await newShipment(owner);
    const b = (await bid(driver, id)).body.data;
    expect((await put(driver, `/driver/bids/${b.id}`, { proposedFare: 38000 })).status).toBe(200);
    expect((await del(driver, `/driver/bids/${b.id}`)).status).toBe(200);
    expect((await prisma.bid.findUnique({ where: { id: b.id } })).status).toBe('WITHDRAWN');
    const again = (await bid(driver, id)).body.data;
    expect((await accept(owner, id, again)).status).toBe(200);
    expect((await put(driver, `/driver/bids/${again.id}`, { proposedFare: 1000 })).status).toBe(400);
    expect((await del(driver, `/driver/bids/${again.id}`)).status).toBe(400);
    expect((await prisma.bid.findUnique({ where: { id: again.id } })).proposedFare).toBe(again.proposedFare);
  });

  test('FR-DR-8: the confirmed trip shows places, owner contact, cargo, fare, date and route; a fleet driver sees it once assigned', async () => {
    const job = await bookedJob();
    const trip = (await get(job.driver, '/driver/active-trip')).body.data;
    expect(trip.agreedFare).toBe(40000);
    expect(trip.shipment).toMatchObject({ id: job.shipmentId, cargoType: 'CONSTRUCTION_MATERIAL', cargoWeight: 2.5 });
    for (const f of ['pickupAddress', 'dropoffAddress', 'expectedDeliveryDate', 'routePolyline']) expect([f, Boolean(trip.shipment[f])]).toEqual([f, true]);
    expect(trip.shipment.cargoOwner).toMatchObject({ phone: job.owner.body.phone });
    const fj = await fleetJob('dr8');
    expect((await get(fj.driver, '/driver/active-trip')).body.data.shipment.id).toBe(fj.shipmentId);
  });

  test('FR-DR-9: statuses move only in order; a cancellation before loading reopens the shipment and is counted', async () => {
    const job = await bookedJob();
    expect((await setStatus(job.driver, job.trip.id, 'DELIVERED')).status).toBe(422);
    await advance(job, 'REACHED_PICKUP');
    expect((await setStatus(job.driver, job.trip.id, 'IN_TRANSIT')).status).toBe(422);
    expect((await setStatus(job.driver, job.trip.id, 'CANCELLED')).status).toBeGreaterThanOrEqual(400);
    expect((await setStatus(job.driver, job.trip.id, 'CANCELLED', { note: 'Engine fault' })).status).toBe(200);
    expect((await shipmentRow(job.shipmentId)).status).toBe('PENDING');
    expect(await prisma.paymentRecord.count({ where: { shipmentId: job.shipmentId } })).toBe(0);
    expect((await prisma.vehicle.findUnique({ where: { id: job.driver.vehicle.id } })).availabilityStatus).toBe('AVAILABLE');
    expect((await prisma.user.findUnique({ where: { id: job.driver.id } })).cancelledTripsCount).toBe(1);
    expect((await told(job.owner, job.shipmentId)).some((n) => /cancelled/i.test(n.title))).toBe(true);

    const loaded = await bookedJob();
    await advance(loaded, 'REACHED_PICKUP', 'CARGO_LOADED');
    expect((await setStatus(loaded.driver, loaded.trip.id, 'REACHED_PICKUP')).status).toBe(422);
    expect((await setStatus(loaded.driver, loaded.trip.id, 'CANCELLED', { note: 'Changed my mind' })).status).toBeGreaterThanOrEqual(400);

    const paid = await bookedJob();
    await post(paid.driver, `/payments/${paid.payment.id}/status`, { status: 'PARTIAL', amountReceived: 5000 });
    expect((await setStatus(paid.driver, paid.trip.id, 'CANCELLED', { note: 'Engine fault' })).status).toBeGreaterThanOrEqual(400);
    expect((await shipmentRow(paid.shipmentId)).status).toBe('BOOKED');
  });

  test('FR-DR-10: every status update is kept with its time and the driver who made it', async () => {
    const job = await bookedJob();
    await deliver(job);
    await confirm(job.owner, job.shipmentId);
    const logs = await prisma.tripStatusLog.findMany({ where: { tripId: job.trip.id, changedById: job.driver.id }, orderBy: { timestamp: 'asc' } });
    expect(logs.map((l) => l.status).filter((s) => s !== 'BOOKED')).toEqual(['REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION', 'DELIVERED']);
    for (const l of logs) expect(l.timestamp).toBeInstanceOf(Date);
  });

  test('FR-DR-12: positions are taken during the tracking period, one worse than 100 m is discarded, and the end stops them', async () => {
    const job = await bookedJob();
    const ws = socket();
    const count = () => prisma.tripPosition.count({ where: { tripId: job.trip.id } });
    await report(ws, job.driver, job.trip.id);
    expect(await count()).toBe(0);
    await advance(job, 'REACHED_PICKUP');
    await report(ws, job.driver, job.trip.id, { accuracy: 100 });
    await report(ws, job.driver, job.trip.id, { accuracy: 101 });
    expect(await count()).toBe(1);
    await advance(job, 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION');
    await uploadProof(job);
    await advance(job, 'DELIVERED');
    await report(ws, job.driver, job.trip.id);
    expect(await count()).toBe(1);
  });

  test('FR-DR-14: one to five images are accepted at the destination and the owner is told', async () => {
    const job = await bookedJob();
    expect((await uploadProof(job)).status).toBeGreaterThanOrEqual(400);
    await advance(job, 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION');
    expect((await uploadProof(job, 0)).status).toBe(400);
    const before = (await told(job.owner, job.shipmentId)).length;
    expect((await uploadProof(job, 5)).status).toBeLessThan(300);
    expect((await uploadProof(job, 1)).status).toBe(400);
    expect((await prisma.proofOfDelivery.findUnique({ where: { shipmentId: job.shipmentId } })).imageKeys).toHaveLength(5);
    expect((await told(job.owner, job.shipmentId)).length).toBeGreaterThan(before);
  });

  test('FR-DR-15: Delivered is refused until one proof image is stored', async () => {
    const job = await bookedJob();
    await advance(job, 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION');
    expect((await setStatus(job.driver, job.trip.id, 'DELIVERED')).status).toBe(400);
    expect((await shipmentRow(job.shipmentId)).status).toBe('REACHED_DESTINATION');
    await uploadProof(job);
    await advance(job, 'DELIVERED');
  });

  test('FR-DR-19: Accepting bids starts off, shares only the latest position while on, and off deletes it and hides loads', async () => {
    const driver = await register('DRIVER', 'dr19');
    await verify(driver);
    await giveVehicle(driver.id);
    const id = await newShipment(await register('CARGO_OWNER', 'dr19o'));
    const me = () => prisma.user.findUnique({ where: { id: driver.id } });
    const place = (latitude) => request(app).put(`${API}/driver/location`).set(auth(driver.token)).send({ latitude, longitude: 74.24 });
    const locate = async (latitude) => { const r = await place(latitude); return r.status === 404 ? post(driver, '/driver/location', { latitude, longitude: 74.24 }) : r; };
    const toggle = (accepting) => put(driver, '/driver/availability', { accepting });
    expect((await me()).isAcceptingBids).toBe(false);
    expect((await locate(31.47)).status).toBe(409);
    expect(await sees(driver, id)).toBe(false);
    expect((await toggle(true)).status).toBe(200);
    await locate(31.47);
    expect((await locate(31.48)).status).toBeLessThan(300);
    expect((await me()).lastLat).toBe(31.48);
    expect(await sees(driver, id)).toBe(true);
    expect((await toggle(false)).status).toBe(200);
    expect(await me()).toMatchObject({ lastLat: null, lastLng: null, lastLocationAt: null });
    expect(await sees(driver, id)).toBe(false);
    expect(await prisma.recommendationLog.count({ where: { candidateId: driver.id, shipmentId: id } })).toBe(0);
  });
});

describe('Fleet owner, High requirements', () => {
  const vehicle = (over = {}) => ({ registrationNumber: `HF-${rnd()}`, vehicleType: 'OPEN_BODY', ratedCapacity: 2.5, model: 'Hino', year: 2020, ...over });

  test('FR-FO-1: a fleet owner who is not Verified cannot register vehicles, bid or assign', async () => {
    const fleet = await register('FLEET_OWNER', 'fo1');
    const v = await giveVehicle(fleet.id);
    const id = await newShipment(await register('CARGO_OWNER', 'fo1o'));
    expect((await post(fleet, '/fleet/vehicles', vehicle())).status).toBe(403);
    expect((await post(fleet, '/driver/bids', { shipmentId: id, proposedFare: 1000, estimatedDeliveryTime: hoursAhead(30), vehicleId: v.id })).status).toBe(403);
    expect((await post(fleet, '/fleet/assign', { shipmentId: id, vehicleId: v.id, driverId: fleet.id })).status).toBe(403);
  });

  test('FR-FO-3: a vehicle is added as Available; a duplicate number and an out-of-range capacity are refused', async () => {
    const { fleet } = await fleetWithDriver('fo3');
    const v = vehicle();
    const add = await post(fleet, '/fleet/vehicles', v);
    expect(add.status).toBe(201);
    expect(add.body.data.availabilityStatus).toBe('AVAILABLE');
    const other = (await fleetWithDriver('fo3b')).fleet;
    expect((await post(other, '/fleet/vehicles', v)).status).toBe(409);
    expect((await post(fleet, '/fleet/vehicles', vehicle({ ratedCapacity: 3.5 }))).status).toBe(422);
  });

  test('FR-FO-5: the owner sets Available, Inactive or Under Maintenance, never Assigned, and only Available is matched', async () => {
    const { fleet } = await fleetWithDriver('fo5');
    await prisma.vehicle.delete({ where: { id: fleet.vehicle.id } });
    fleet.vehicle = (await post(fleet, '/fleet/vehicles', vehicle())).body.data;
    const id = await newShipment(await register('CARGO_OWNER', 'fo5o'));
    const set = (availabilityStatus) => put(fleet, `/fleet/vehicles/${fleet.vehicle.id}`, { availabilityStatus });
    expect(await sees(fleet, id)).toBe(true);
    for (const s of ['INACTIVE', 'UNDER_MAINTENANCE']) {
      expect((await set(s)).status).toBe(200);
      expect((await get(fleet, '/fleet/vehicles')).body.data[0].availabilityStatus).toBe(s);
      expect([s, await sees(fleet, id)]).toEqual([s, false]);
    }
    expect((await set('ASSIGNED')).status).toBe(422);
    expect((await set('AVAILABLE')).status).toBe(200);
    expect(await sees(fleet, id)).toBe(true);
    await prisma.vehicle.update({ where: { id: fleet.vehicle.id }, data: { availabilityStatus: 'ASSIGNED' } });
    expect((await set('INACTIVE')).status).toBe(409);
  });

  test('FR-FO-6: a verified driver is invited by number, joins only by accepting, may decline, and the owner is told', async () => {
    const { fleet } = await fleetWithDriver('fo6');
    const [yes, no] = [await verifiedDriver('fo6y'), await verifiedDriver('fo6n')];
    const list = (await get(fleet, '/fleet/drivers/available')).body.data;
    for (const d of list) expect(Object.keys(d).sort()).toEqual(['avgRating', 'completedTripsCount', 'id', 'name']);
    const invite = async (d) => {
      expect((await post(fleet, '/fleet/drivers', { phone: d.body.phone })).status).toBeLessThan(300);
      return prisma.driverFleetLink.findUnique({ where: { driverId: d.id } });
    };
    const before = await prisma.notification.count({ where: { recipientId: fleet.id } });
    const l1 = await invite(yes);
    expect(l1.status).toBe('INVITED');
    expect((await post(yes, `/driver/fleet-invitations/${l1.id}/accept`)).status).toBeLessThan(300);
    expect((await prisma.driverFleetLink.findUnique({ where: { driverId: yes.id } })).status).toBe('ACTIVE');
    const l2 = await invite(no);
    expect((await post(no, `/driver/fleet-invitations/${l2.id}/decline`)).status).toBeLessThan(300);
    expect(await prisma.driverFleetLink.findUnique({ where: { driverId: no.id } })).toBeNull();
    expect(await prisma.notification.count({ where: { recipientId: fleet.id } })).toBe(before + 2);
  });

  test('FR-FO-8: each driver shows account status, link status and Accepting bids; a Suspended driver cannot be assigned', async () => {
    const { fleet, driver } = await fleetWithDriver('fo8');
    const invited = await verifiedDriver('fo8i');
    await post(fleet, '/fleet/drivers', { driverId: invited.id });
    const rows = (await get(fleet, '/fleet/drivers')).body.data;
    expect(rows.find((d) => d.id === driver.id)).toMatchObject({ accountStatus: 'VERIFIED', linkStatus: 'ACTIVE', isAcceptingBids: false });
    expect(rows.find((d) => d.id === invited.id)).toMatchObject({ linkStatus: 'INVITED', isAcceptingBids: true });

    const owner = await register('CARGO_OWNER', 'fo8o');
    const id = await newShipment(owner);
    const b = (await post(fleet, '/driver/bids', { shipmentId: id, proposedFare: 42000, estimatedDeliveryTime: hoursAhead(36), vehicleId: fleet.vehicle.id })).body.data;
    await accept(owner, id, b);
    expect((await setAccount(driver, 'SUSPENDED')).status).toBe(200);
    expect((await get(fleet, '/fleet/drivers')).body.data.find((d) => d.id === driver.id).accountStatus).toBe('SUSPENDED');
    expect((await post(fleet, '/fleet/assign', { shipmentId: id, vehicleId: fleet.vehicle.id, driverId: driver.id })).status).toBe(400);
  });

  test('FR-FO-9: a fleet sees a load only when one Available vehicle can carry it, with the facts needed to filter', async () => {
    const { fleet } = await fleetWithDriver('fo9');
    const owner = await register('CARGO_OWNER', 'fo9o');
    const fits = await newShipment(owner);
    const tanker = await newShipment(owner, { cargoType: 'LIQUIDS_AND_BULK_FLUID', requiredVehicleType: 'TANKER', cargoWeight: 12 });
    const list = await matched(fleet);
    const load = list.find((s) => s.id === fits);
    for (const f of ['pickupAddress', 'dropoffAddress', 'cargoType', 'cargoWeight', 'requiredVehicleType']) expect([f, Boolean(load[f])]).toEqual([f, true]);
    expect(list.some((s) => s.id === tanker)).toBe(false);
    await giveVehicle(fleet.id, { ratedCapacity: 1 });
    expect((await matched(fleet)).find((s) => s.id === fits).qualifyingVehicleIds).toEqual([fleet.vehicle.id]); // the small one is not offered
  });

  test('FR-FO-10: a fleet bids with a named suitable vehicle, once per shipment, and can revise and withdraw', async () => {
    const { fleet } = await fleetWithDriver('fo10');
    const id = await newShipment(await register('CARGO_OWNER', 'fo10o'));
    const small = await giveVehicle(fleet.id, { ratedCapacity: 1 });
    const offer = (vehicleId) => post(fleet, '/driver/bids', { shipmentId: id, proposedFare: 42000, estimatedDeliveryTime: hoursAhead(36), vehicleId });
    expect((await offer(undefined)).status).toBe(422);
    expect((await offer(small.id)).status).toBe(422);
    const b = await offer(fleet.vehicle.id);
    expect(b.status).toBe(201);
    expect((await offer(fleet.vehicle.id)).status).toBe(409);
    expect((await put(fleet, `/driver/bids/${b.body.data.id}`, { proposedFare: 40000 })).status).toBe(200);
    expect((await matched(fleet)).find((s) => s.id === id).myBid).toMatchObject({ proposedFare: 40000, vehicleId: fleet.vehicle.id });
    expect((await del(fleet, `/driver/bids/${b.body.data.id}`)).status).toBe(200);
  });

  test('FR-FO-11: a free verified driver is assigned and both sides are told; a busy driver and a parked vehicle are refused', async () => {
    const job = await fleetJob('fo11');
    expect((await told(job.driver, job.shipmentId)).length).toBeGreaterThan(0);
    expect((await told(job.owner, job.shipmentId)).some((n) => n.message.includes(job.driver.body.name))).toBe(true);

    const second = await giveVehicle(job.fleet.id);
    const parked = await giveVehicle(job.fleet.id, { availabilityStatus: 'UNDER_MAINTENANCE' });
    const free = await verifiedDriver('fo11f');
    await joinFleet(job.fleet, free);
    const id = await newShipment(job.owner);
    const b = (await post(job.fleet, '/driver/bids', { shipmentId: id, proposedFare: 42000, estimatedDeliveryTime: hoursAhead(36), vehicleId: second.id })).body.data;
    await accept(job.owner, id, b);
    const assign = (vehicleId, driverId) => post(job.fleet, '/fleet/assign', { shipmentId: id, vehicleId, driverId });
    expect((await assign(second.id, job.driver.id)).status).toBe(409);
    expect((await assign(parked.id, free.id)).status).toBe(400);
    // A driver on a trip is not linked to another vehicle, and an assigned vehicle is not removed; the reason names the shipment (FR-FO-4, FR-FO-7)
    const { shipmentNumber } = await prisma.shipment.findUnique({ where: { id: job.shipmentId } });
    const link = await put(job.fleet, `/fleet/vehicles/${parked.id}`, { defaultDriverId: job.driver.id });
    expect([link.status, link.body.error.message.includes(shipmentNumber)]).toEqual([409, true]);
    const removal = await del(job.fleet, `/fleet/vehicles/${job.fleet.vehicle.id}`);
    expect([removal.status, removal.body.error.message.includes(shipmentNumber)]).toEqual([400, true]);
    expect((await assign(second.id, free.id)).status).toBeLessThan(300);
  });

  test('FR-FO-12: the live map lists each active fleet trip with driver, vehicle, route, status and last position', async () => {
    const job = await fleetJob('fo12');
    await advance(job, 'REACHED_PICKUP');
    await wsSend(socket(), job.driver, 'DRIVER', { action: 'LOCATION_UPDATE', tripId: job.trip.id, latitude: 31.6, longitude: 74.2, accuracy: 9 });
    const [row] = (await get(job.fleet, '/fleet/live-map')).body.data;
    expect(row).toMatchObject({ tripId: job.trip.id, driver: { id: job.driver.id }, vehicle: { id: job.fleet.vehicle.id }, lastKnownPosition: { latitude: 31.6 } });
    expect(row.shipment.status).toBe('REACHED_PICKUP');
    expect(row.shipment.routePolyline).toBeTruthy();
  });
});
