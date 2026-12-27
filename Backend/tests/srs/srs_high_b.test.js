/**
 * One separate test for each High requirement of administration, matching, payments, routing and tracking,
 * notifications, reporting and accounts (FR-AD, FR-RM, FR-PM, FR-RT, FR-NC, FR-AR, FR-SV).
 * The requirement ID comes first in every title. Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const {
  app, prisma, request, PNG, API, auth, rnd, hoursAhead, register, uploadDoc, verify, giveVehicle, verifiedDriver, shipmentBody, newShipment,
  bid, accept, bookedJob, setStatus, deliver, confirm, admin, get, post, put, setup, teardown, park, matched, sees, told, notices, shipmentRow,
  setAccount, fleetWithDriver, fleetJob, socket, wsSend, report, osrm,
} = require('./highHelpers');
const { runTrackingInterruptionCheck } = require('../../src/jobs/trackingInterruption.job');
const mail = require('../../src/services/email.service');
const { codeFor } = require('../mailFixture');

jest.setTimeout(120000);
beforeAll(setup);
afterAll(teardown);

const PASSWORD = 'SrsPass@2026!';
const login = (user, over = {}) =>
  request(app).post(`${API}/auth/login`).send({ identifier: user.body.email, password: PASSWORD, role: user.body.role, ...over });
const decide = (user, body) => post(admin, `/admin/verification/${user.id}/decision`, body);
const ranked = async (shipmentId) => (await get(admin, `/admin/shipments/${shipmentId}/recommendations`)).body.data.recommendations;
const rankOf = async (shipmentId, user) => (await ranked(shipmentId)).findIndex((r) => r.candidate.id === user.id);
const scoreOf = async (shipmentId, user) => (await ranked(shipmentId)).find((r) => r.candidate.id === user.id)?.score;
const setUser = (user, data) => prisma.user.update({ where: { id: user.id }, data });
const setVehicle = (user, data) => prisma.vehicle.update({ where: { id: user.vehicle.id }, data });
const uploadAll = async (user) => {
  const last = user.body.role === 'DRIVER' ? ['DRIVING_LICENCE', 'VEHICLE_REGISTRATION'] : ['BUSINESS_REGISTRATION'];
  for (const type of ['CNIC_FRONT', 'CNIC_BACK', ...last]) expect((await uploadDoc(user.token, type)).status).toBe(201);
};

/** A driver whose vehicle finished a trip hoursAgo hours ago at the given place. */
async function finishedTrip(tag, { lat, lng, hoursAgo = 2 }) {
  const driver = await verifiedDriver(tag);
  const owner = await register('CARGO_OWNER', `${tag}o`);
  const number = `SH-TEST-${rnd()}`;
  const at = new Date(Date.now() - hoursAgo * 3600 * 1000);
  const shipment = await prisma.shipment.create({
    data: {
      ...shipmentBody({ dropoffLat: lat, dropoffLng: lng }), expectedDeliveryDate: new Date(), cargoOwnerId: owner.id, shipmentNumber: number,
      distanceKm: 380, durationMinutes: 400, status: 'COMPLETED', completedAt: at,
    },
  });
  await prisma.trip.create({
    data: { shipmentId: shipment.id, driverId: driver.id, vehicleId: driver.vehicle.id, agreedFare: 1, startedAt: at, completedAt: at, updatedAt: at },
  });
  return driver;
}

describe('Administrator, High requirements', () => {
  test('FR-AD-1: only an administrator reaches the admin functions, and only an administrator can create another', async () => {
    const owner = await register('CARGO_OWNER', 'ad1');
    for (const path of ['/admin/users', '/admin/verification-queue', '/admin/audit-logs', '/admin/shipments']) {
      expect((await request(app).get(API + path)).status).toBe(401);
      expect((await get(owner, path)).status).toBe(403);
      expect((await get(admin, path)).status).toBe(200);
    }
    const body = { name: 'Second Admin', email: `srs_admin_${rnd()}@haul.pk`, phone: `+92300${rnd()}`, password: PASSWORD };
    expect((await request(app).post(`${API}/auth/register`).send({ ...body, role: 'ADMIN', emailCode: '123456' })).status).toBe(422);
    expect((await post(owner, '/admin/provision-account', body)).status).toBe(403);
    expect((await post(admin, '/admin/provision-account', body)).status).toBe(201);
    expect((await prisma.user.findFirst({ where: { email: body.email } })).role).toBe('ADMIN');
  });

  test('FR-AD-2: the queue holds pending requests and renewals, oldest upload first, in pages, with role, date and waiting time', async () => {
    const first = await register('DRIVER', 'ad2a');
    const second = await register('FLEET_OWNER', 'ad2b');
    const renewed = await register('DRIVER', 'ad2c');
    await verify(renewed);
    await uploadAll(first);
    await uploadAll(second);
    await uploadDoc(renewed.token, 'DRIVING_LICENCE');
    await prisma.verificationDocument.updateMany({ where: { userId: first.id }, data: { createdAt: new Date(Date.now() - 5 * 3600 * 1000) } });
    const rows = (await get(admin, '/admin/verification-queue?limit=100')).body.data;
    const at = (u) => rows.findIndex((r) => r.id === u.id);
    expect(at(first)).toBeGreaterThanOrEqual(0);
    expect(at(second)).toBeGreaterThan(at(first));
    expect(at(renewed)).toBeGreaterThan(at(second));
    expect(rows[at(first)]).toMatchObject({ role: 'DRIVER', elapsedWaitingHours: 5, submittedAt: expect.any(String) });
    const page = await get(admin, '/admin/verification-queue?limit=1&page=2');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.data[0].id).toBe(rows[1].id);
  });

  test('FR-AD-3: every submitted image opens through a time-limited link beside the details the user entered', async () => {
    const driver = await register('DRIVER', 'ad3');
    await uploadAll(driver);
    const { user, documents } = (await get(admin, `/admin/verification/${driver.id}/documents`)).body.data;
    expect(user).toMatchObject({ name: driver.body.name, cnicNumber: driver.body.cnicNumber });
    expect(documents.map((d) => d.documentType).sort()).toEqual(['CNIC_BACK', 'CNIC_FRONT', 'DRIVING_LICENCE', 'VEHICLE_REGISTRATION']);
    for (const d of documents) {
      expect((await request(app).get(d.signedUrl)).status).toBe(200);
      const expires = Number(new URL(d.signedUrl, 'http://x').searchParams.get('expires'));
      expect(expires - Date.now() / 1000).toBeLessThanOrEqual(900);
    }
  });

  test('FR-AD-4: a rejection needs a reason and allows resubmission; an approval verifies; a request is decided once', async () => {
    const driver = await register('DRIVER', 'ad4');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(409);
    await uploadAll(driver);
    expect((await decide(driver, { decision: 'REJECTED' })).status).toBeGreaterThanOrEqual(400);
    expect((await decide(driver, { decision: 'REJECTED', rejectionReason: 'Licence is not readable' })).status).toBe(200);
    expect((await get(driver, '/users/me')).body.data.accountStatus).toBe('REJECTED');
    expect(JSON.stringify(await notices(driver))).toContain('Licence is not readable');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(409);
    await uploadAll(driver);
    expect((await get(driver, '/users/me')).body.data.accountStatus).toBe('PENDING');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(200);
    expect((await get(driver, '/users/me')).body.data.accountStatus).toBe('VERIFIED');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(409);
  });

  test('FR-AD-5: suspension needs a reason, withdraws bids and ends sessions; reinstatement restores the earlier status', async () => {
    const driver = await verifiedDriver('ad5');
    const id = await newShipment(await register('CARGO_OWNER', 'ad5o'));
    const b = (await bid(driver, id)).body.data;
    expect((await post(admin, `/admin/users/${driver.id}/status`, { status: 'SUSPENDED' })).status).toBe(422);
    expect((await setAccount(driver, 'SUSPENDED')).status).toBe(200);
    expect((await prisma.bid.findUnique({ where: { id: b.id } })).status).toBe('WITHDRAWN');
    expect((await get(driver, '/users/me')).status).toBe(401);
    expect((await setAccount(driver, 'VERIFIED')).status).toBe(200);
    const again = await login(driver);
    expect(again.body.data.user.accountStatus).toBe('VERIFIED');

    // a driver suspended while Pending cannot come back as Verified
    const pending = await register('DRIVER', 'ad5p');
    await setAccount(pending, 'SUSPENDED');
    expect((await setAccount(pending, 'VERIFIED')).status).toBe(409);
    expect((await prisma.user.findUnique({ where: { id: pending.id } })).accountStatus).toBe('SUSPENDED');
  });

  test('FR-AD-13: an administrator action is logged with who, what, before, after and when, and the entry cannot be changed', async () => {
    const driver = await verifiedDriver('ad13');
    await setAccount(driver, 'SUSPENDED', 'Reported by a customer');
    const [entry] = await prisma.adminAuditLog.findMany({ where: { targetId: driver.id, action: 'SUSPEND_ACCOUNT' } });
    expect(entry).toMatchObject({
      adminId: admin.id, targetType: 'USER', previousState: { accountStatus: 'VERIFIED' }, newState: { accountStatus: 'SUSPENDED' },
      reason: 'Reported by a customer', timestamp: expect.any(Date),
    });
    await expect(prisma.adminAuditLog.update({ where: { id: entry.id }, data: { reason: 'x' } })).rejects.toThrow();
    await expect(prisma.adminAuditLog.delete({ where: { id: entry.id } })).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe('TRUNCATE "AdminAuditLog"')).rejects.toThrow();
    expect(await prisma.adminAuditLog.count({ where: { id: entry.id, reason: 'Reported by a customer' } })).toBe(1);
  });
});

describe('Matching, High requirements', () => {
  let owner;
  beforeAll(async () => {
    owner = await register('CARGO_OWNER', 'rm');
  });
  beforeEach(park);

  test('FR-RM-1: publication matches on place, cargo type, weight and vehicle type; a draft is not matched', async () => {
    const driver = await verifiedDriver('rm1');
    await setVehicle(driver, { vehicleType: 'MAZDA_MGV', ratedCapacity: 5 });
    await setUser(driver, { serviceArea: ['Lahore'] });
    const base = { requiredVehicleType: 'MAZDA_MGV', cargoWeight: 4 };
    const score = async (over) => scoreOf(await newShipment(owner, { ...base, ...over }), driver);
    const exact = await score({});
    expect(exact).toBeGreaterThan(0);
    expect(await score({ cargoType: 'BULK_GOODS', requiredVehicleType: 'HEAVY_SIX_WHEELER', cargoWeight: 9 })).toBeUndefined();
    expect(await score({ cargoWeight: 6 })).toBeUndefined();
    expect(await score({ requiredVehicleType: 'OPEN_BODY', cargoWeight: 2 })).toBe(exact - 10);
    expect(await score({ pickupAddress: 'Saddar, Karachi', pickupLat: 24.86, pickupLng: 67.0, dropoffAddress: 'Quetta' })).toBeUndefined();
    const draft = await newShipment(owner, { ...base, isDraft: true });
    expect(await ranked(draft)).toHaveLength(0);
  });

  test('FR-RM-2: a vehicle that is too small or cannot carry the cargo type is not recommended', async () => {
    const [fits, small, wrong] = [await verifiedDriver('rm2a'), await verifiedDriver('rm2b'), await verifiedDriver('rm2c')];
    await setVehicle(small, { ratedCapacity: 2.4 });
    await setVehicle(wrong, { vehicleType: 'REFRIGERATED' });
    const id = await newShipment(owner);
    expect((await ranked(id)).map((r) => r.candidate.id)).toEqual([fits.id]);
    expect(await sees(small, id)).toBe(false);
    expect(await sees(wrong, id)).toBe(false);
  });

  test('FR-RM-3: candidates who are not Verified, not Available or already committed are not recommended', async () => {
    const people = {};
    for (const k of ['ok', 'pending', 'suspended', 'inactive', 'busy']) people[k] = await verifiedDriver(`rm3${k}`);
    await setUser(people.pending, { accountStatus: 'PENDING' });
    await setAccount(people.suspended, 'SUSPENDED');
    await setVehicle(people.inactive, { availabilityStatus: 'INACTIVE' });
    await setVehicle(people.busy, { ratedCapacity: 2.5 }); // full once booked, so not even a shared-load suggestion
    const first = await newShipment(owner);
    await accept(owner, first, (await bid(people.busy, first)).body.data);
    const spare = await giveVehicle(people.busy.id);
    const id = await newShipment(owner);
    expect(spare.availabilityStatus).toBe('AVAILABLE');
    expect((await ranked(id)).map((r) => r.candidate.id)).toEqual([people.ok.id]);
  });

  test('FR-RM-5: candidates are ranked by distance, rating and completed trips, and the matched list follows the score', async () => {
    const people = {};
    for (const k of ['plain', 'trips', 'rated', 'near', 'best']) people[k] = await verifiedDriver(`rm5${k}`);
    const here = { lastLat: 31.47, lastLng: 74.24, lastLocationAt: new Date() };
    await setUser(people.trips, { completedTripsCount: 20 });
    await setUser(people.rated, { avgRating: 4.5 });
    await setUser(people.near, here);
    await setUser(people.best, { ...here, avgRating: 4.5, completedTripsCount: 20 });
    const id = await newShipment(owner);
    const rows = await ranked(id);
    expect(rows.map((r) => r.candidate.id)).toEqual(['best', 'near', 'rated', 'trips', 'plain'].map((k) => people[k].id));
    // weights of Algorithm 1: vehicle fit 15, experience 10, rating 25 x 4.5/5, proximity 30
    expect(rows.map((r) => r.score)).toEqual([78, 45, 38, 25, 15]);

    const far = await newShipment(owner, { pickupAddress: 'Multan', pickupLat: 30.2, pickupLng: 71.47 });
    const list = (await matched(people.near)).map((s) => s.id).filter((s) => [id, far].includes(s));
    expect(list).toEqual([id, far]);
  });

  test('FR-RM-6: a load reaches eligible drivers and fleets within 10 seconds and leaves every list once booked or cancelled', async () => {
    const [d1, d2] = [await verifiedDriver('rm6a'), await verifiedDriver('rm6b')];
    const { fleet } = await fleetWithDriver('rm6f');
    const start = Date.now();
    const id = await newShipment(owner);
    for (const u of [d1, d2, fleet]) expect(await sees(u, id)).toBe(true);
    expect(Date.now() - start).toBeLessThan(10000);
    await accept(owner, id, (await bid(d1, id)).body.data);
    for (const u of [d2, fleet]) expect(await sees(u, id)).toBe(false);

    const other = await newShipment(owner);
    expect(await sees(d2, other)).toBe(true);
    await put(owner, `/shipments/${other}/cancel`, { reason: 'Not needed' });
    expect(await sees(d2, other)).toBe(false);
  });

  test('FR-RM-7: a pickup within 50 km of the last drop-off is a return load; one beyond it or after 48 hours is not', async () => {
    const inside = await finishedTrip('rm7a', { lat: 31.47 + 0.4, lng: 74.24 }); // about 44 km
    const outside = await finishedTrip('rm7b', { lat: 31.47 + 0.5, lng: 74.24 }); // about 56 km
    const old = await finishedTrip('rm7c', { lat: 31.47, lng: 74.24, hoursAgo: 49 });
    const id = await newShipment(owner);
    const type = Object.fromEntries((await ranked(id)).map((r) => [r.candidate.id, r.matchType]));
    expect([type[inside.id], type[outside.id], type[old.id]]).toEqual(['RETURN_LOAD', 'ELIGIBLE', 'ELIGIBLE']);
  });

  test('FR-RM-8: a return load is ranked first and labelled, and the shorter empty distance breaks a tie', async () => {
    const back = await finishedTrip('rm8a', { lat: 31.47, lng: 74.24 });
    const plain = await verifiedDriver('rm8b');
    await setUser(plain, { lastLat: 31.47, lastLng: 74.24, lastLocationAt: new Date() }); // equally close, but no trip to return from
    const id = await newShipment(owner);
    expect(await rankOf(id, back)).toBe(0);
    expect((await scoreOf(id, back)) - (await scoreOf(id, plain))).toBe(20);
    expect((await matched(back)).find((s) => s.id === id).recommendation.isReturnLoad).toBe(true);

    await park();
    const [nearer, farther] = [await verifiedDriver('rm8c'), await verifiedDriver('rm8d')];
    // both beyond 200 km, so equal scores; only the empty distance differs
    await setUser(farther, { lastLat: 24.86, lastLng: 67.0, lastLocationAt: new Date() });
    await setUser(nearer, { lastLat: 28.4, lastLng: 70.3, lastLocationAt: new Date() });
    const tie = await newShipment(owner);
    expect(await scoreOf(tie, nearer)).toBe(await scoreOf(tie, farther));
    expect(await rankOf(tie, nearer)).toBeLessThan(await rankOf(tie, farther));
  });

  test('FR-RM-11: matching is repeated after a change of vehicle, availability, verification or shipment status', async () => {
    const id = await newShipment(owner);
    const { fleet } = await fleetWithDriver('rm11');
    await prisma.vehicle.delete({ where: { id: fleet.vehicle.id } });
    const has = async (u) => (await rankOf(id, u)) >= 0;
    expect(await has(fleet)).toBe(false);
    const v = (await post(fleet, '/fleet/vehicles', { registrationNumber: `RM-${rnd()}`, vehicleType: 'OPEN_BODY', ratedCapacity: 2.5, model: 'Hino', year: 2020 })).body.data;
    expect(await has(fleet)).toBe(true);
    await put(fleet, `/fleet/vehicles/${v.id}`, { availabilityStatus: 'INACTIVE' });
    expect(await has(fleet)).toBe(false);
    await put(fleet, `/fleet/vehicles/${v.id}`, { availabilityStatus: 'AVAILABLE' });
    expect(await has(fleet)).toBe(true);
    await setAccount(fleet, 'SUSPENDED');
    expect(await has(fleet)).toBe(false);

    const driver = await register('DRIVER', 'rm11d');
    await giveVehicle(driver.id, { ratedCapacity: 2.5 });
    await setUser(driver, { isAcceptingBids: true });
    expect(await has(driver)).toBe(false);
    await verify(driver);
    expect(await has(driver)).toBe(true);
    const other = await newShipment(owner);
    await accept(owner, other, (await bid(driver, other)).body.data);
    expect(await has(driver)).toBe(false);
  });
});

describe('Payments and reporting, High requirements', () => {
  test('FR-PM-1: booking creates one Pending payment record with every identifier, the fare and the time', async () => {
    const job = await bookedJob();
    const rows = await prisma.paymentRecord.findMany({ where: { shipmentId: job.shipmentId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      cargoOwnerId: job.owner.id, payeeId: job.driver.id, driverId: job.driver.id, agreedFare: job.bid.proposedFare, amountReceived: 0, status: 'PENDING',
      createdAt: expect.any(Date),
    });
    const fleetRecord = await prisma.paymentRecord.findUnique({ where: { shipmentId: (await fleetJob('pm1')).shipmentId } });
    expect(fleetRecord).toMatchObject({ fleetOwnerId: expect.any(String), agreedFare: 42000, status: 'PENDING' });
  });

  test('FR-PM-9: no card, bank or wallet field exists in the data model or is kept when sent', async () => {
    const columns = await prisma.$queryRaw`SELECT column_name::text AS name FROM information_schema.columns WHERE table_schema = 'public'`;
    expect(columns.length).toBeGreaterThan(100);
    expect(columns.map((c) => c.name).filter((n) => /card|iban|cvv|cvc|wallet|bank|account.?n(o|um)|routing/i.test(n))).toEqual([]);
    const job = await bookedJob();
    const res = await post(job.driver, `/payments/${job.payment.id}/status`, { status: 'PARTIAL', amountReceived: 1000, cardNumber: '4242424242424242', iban: 'TEST-IBAN' });
    expect(res.status).toBe(200);
    const all = JSON.stringify(await prisma.paymentRecord.findUnique({ where: { id: job.payment.id }, include: { statusLogs: true } }));
    expect(all).not.toMatch(/4242424242424242|TEST-IBAN/);
  });

  test('FR-AR-7: running every report changes no operational record', async () => {
    const counts = async () => {
      const [row] = await prisma.$queryRaw`SELECT (SELECT count(*) FROM "User")::int u, (SELECT count(*) FROM "Shipment")::int s, (SELECT count(*) FROM "Trip")::int t,
        (SELECT count(*) FROM "PaymentRecord")::int p, (SELECT count(*) FROM "Complaint")::int c, (SELECT max("updatedAt") FROM "Shipment") su,
        (SELECT max("updatedAt") FROM "Trip") tu, (SELECT max("updatedAt") FROM "PaymentRecord") pu, (SELECT max("updatedAt") FROM "User") uu`;
      return JSON.stringify(row);
    };
    const { fleet } = await fleetWithDriver('ar7');
    const before = await counts();
    for (const path of ['platform-summary', 'verifications', 'route-demand', 'empty-running', 'payments', 'export?reportType=shipments']) {
      expect([path, (await get(admin, `/analytics/${path}`)).status]).toEqual([path, 200]);
    }
    for (const path of ['driver-performance', 'vehicle-utilization']) expect((await get(fleet, `/fleet/reports/${path}`)).status).toBe(200);
    expect(await counts()).toBe(before);
    expect((await post(admin, '/analytics/payments')).status).toBe(404);
  });
});

describe('Routing and tracking, High requirements', () => {
  const start = async (job, ...s) => {
    for (const status of s) expect((await setStatus(job.driver, job.trip.id, status)).status).toBe(200);
  };

  test('FR-RT-1: a report in the tracking period is stored with all its fields and becomes the current position', async () => {
    const job = await bookedJob();
    await start(job, 'REACHED_PICKUP');
    await report(socket(), job.driver, job.trip.id, { latitude: 31.5, longitude: 74.3, accuracy: 12.5 });
    const [p] = await prisma.tripPosition.findMany({ where: { tripId: job.trip.id } });
    expect(p).toMatchObject({ driverId: job.driver.id, latitude: 31.5, longitude: 74.3, accuracy: 12.5, recordedAt: expect.any(Date) });
    expect((await prisma.trip.findUnique({ where: { id: job.trip.id } })).lastPositionAt).not.toBeNull();
    await report(socket(), await verifiedDriver('rt1x'), job.trip.id);
    expect(await prisma.tripPosition.count({ where: { tripId: job.trip.id } })).toBe(1);
  });

  test('FR-RT-2: after Delivered or Cancelled a report is refused and the device is told to stop', async () => {
    const done = await bookedJob();
    await deliver(done);
    const gone = await bookedJob();
    await start(gone, 'REACHED_PICKUP');
    await prisma.shipment.update({ where: { id: gone.shipmentId }, data: { status: 'CANCELLED' } });
    for (const [job, status] of [[done, 'DELIVERED'], [gone, 'CANCELLED']]) {
      const ws = socket();
      await report(ws, job.driver, job.trip.id);
      expect(ws.sent).toEqual([{ event: 'TRACKING_STOPPED', tripId: job.trip.id, status }]);
      expect(await prisma.tripPosition.count({ where: { tripId: job.trip.id } })).toBe(0);
    }
  });

  test('FR-RT-3: the road route between pickup and drop-off is given in the preview, to bidders and on the trip', async () => {
    const job = await bookedJob();
    const { pickupLat, pickupLng, dropoffLat, dropoffLng } = shipmentBody();
    const preview = (await post(job.owner, '/shipments/preview-route', { pickupLat, pickupLng, dropoffLat, dropoffLng })).body.data;
    expect(JSON.stringify(preview)).toContain('stub_polyline');
    expect((await get(job.driver, '/driver/active-trip')).body.data.shipment.routePolyline).toBe('stub_polyline');
    const other = await verifiedDriver('rt3');
    const id = await newShipment(job.owner);
    expect((await get(other, `/driver/matched-shipments/${id}`)).body.data.routePolyline).toBe('stub_polyline');
  });

  test('FR-RT-5: the road distance is stored with the shipment; with no answer in 5 seconds an approximate one is used and later replaced', async () => {
    const owner = await register('CARGO_OWNER', 'rt5');
    const road = await shipmentRow(await newShipment(owner));
    expect(road.isDistanceApproximate).toBe(false);
    const asked = osrm.requests;
    await get(owner, `/shipments/${road.id}`);
    expect(osrm.requests).toBe(asked); // the stored distance is used, the service is not asked again

    osrm.delayMs = 7000;
    const from = Date.now();
    const id = await newShipment(owner);
    const waited = Date.now() - from;
    osrm.delayMs = 0;
    expect(waited).toBeGreaterThan(4900);
    expect(waited).toBeLessThan(6500);
    const guess = await shipmentRow(id);
    expect(guess.isDistanceApproximate).toBe(true);
    expect(guess.distanceKm).toBeGreaterThan(0);
    const seen = (await get(owner, `/shipments/${id}`)).body.data;
    expect(seen).toMatchObject({ isDistanceApproximate: false, distanceKm: road.distanceKm });
    expect((await shipmentRow(id)).distanceKm).toBe(road.distanceKm);
  });

  test('FR-RT-7: the owner, the fleet owner and administrators receive the live position; nobody else does', async () => {
    const job = await fleetJob('rt7');
    await start(job, 'REACHED_PICKUP');
    const stranger = await register('CARGO_OWNER', 'rt7x');
    const watch = async (user, role) => {
      const ws = socket();
      await wsSend(ws, user, role, { action: 'JOIN_TRIP', tripId: job.trip.id });
      return ws;
    };
    const allowed = [await watch(job.owner, 'CARGO_OWNER'), await watch(job.fleet, 'FLEET_OWNER'), await watch(admin, 'ADMIN')];
    const refused = [await watch(stranger, 'CARGO_OWNER'), await watch(await verifiedDriver('rt7y'), 'DRIVER')];
    await report(socket(), job.driver, job.trip.id, { latitude: 31.7 });
    for (const ws of allowed) expect(ws.sent.find((m) => m.event === 'POSITION_UPDATE').position.latitude).toBe(31.7);
    for (const ws of refused) expect(ws.sent.map((m) => m.event)).toEqual(['ERROR']);
    expect((await get(stranger, `/tracking/shipment/${job.shipmentId}`)).status).toBe(403);
  });

  test('FR-RT-8: after 120 silent seconds tracking is unavailable, the last position stays, both parties are told, and it recovers', async () => {
    const job = await bookedJob();
    await start(job, 'REACHED_PICKUP');
    await report(socket(), job.driver, job.trip.id, { latitude: 31.8 });
    const silentFor = (s) => prisma.trip.update({ where: { id: job.trip.id }, data: { lastPositionAt: new Date(Date.now() - s * 1000) } });
    const view = async () => (await get(job.owner, `/tracking/shipment/${job.shipmentId}`)).body.data;
    const type = 'TRACKING_UNAVAILABLE_OR_RESUMED';
    await silentFor(110);
    await runTrackingInterruptionCheck();
    expect((await view()).isInterrupted).toBe(false);
    await silentFor(125);
    await runTrackingInterruptionCheck();
    await runTrackingInterruptionCheck();
    expect(await view()).toMatchObject({ isInterrupted: true, latestPosition: { latitude: 31.8, recordedAt: expect.any(String) } });
    expect(await told(job.owner, job.shipmentId, type)).toHaveLength(1);
    expect(await told(job.driver, job.shipmentId, type)).toHaveLength(1);
    await report(socket(), job.driver, job.trip.id);
    expect((await view()).isInterrupted).toBe(false);
    expect(await told(job.owner, job.shipmentId, type)).toHaveLength(2);
  });
});

describe('Notifications, High requirements', () => {
  test('FR-NC-2: verification, rejection, suspension and reinstatement are each notified, with the reason', async () => {
    const driver = await register('DRIVER', 'nc2');
    await uploadAll(driver);
    await decide(driver, { decision: 'REJECTED', rejectionReason: 'Photo is blurred' });
    await uploadAll(driver);
    await decide(driver, { decision: 'APPROVED' });
    await setAccount(driver, 'SUSPENDED', 'Unpaid fine');
    await setAccount(driver, 'VERIFIED', 'Fine paid');
    const text = (await notices(driver)).map((n) => `${n.title} ${n.message}`);
    for (const wanted of [/reject.*Photo is blurred/i, /approved|verified/i, /suspended.*Unpaid fine/i, /reinstated/i]) {
      expect([String(wanted), text.some((t) => wanted.test(t))]).toEqual([String(wanted), true]);
    }
  });

  test('FR-NC-3: the ten highest-ranked candidates are notified; the eleventh is not but still finds the load', async () => {
    await park();
    const people = [];
    for (let i = 0; i < 11; i += 1) {
      const d = await verifiedDriver(`nc3x${i}`);
      await setUser(d, { completedTripsCount: 20 - 2 * i });
      people.push(d);
    }
    await setUser(people[10], { completedTripsCount: 0 });
    const id = await newShipment(await register('CARGO_OWNER', 'nc3o'));
    const got = await Promise.all(people.map(async (d) => (await told(d, id, 'NEW_MATCHING_SHIPMENT')).length));
    expect(got).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
    expect(await sees(people[10], id)).toBe(true);
  });

  test('FR-NC-4: the cargo owner is notified of a new bid and of a revised bid', async () => {
    const owner = await register('CARGO_OWNER', 'nc4');
    const driver = await verifiedDriver('nc4d');
    const id = await newShipment(owner);
    const count = async () => (await told(owner, id)).length;
    const before = await count();
    const b = (await bid(driver, id)).body.data;
    expect(await count()).toBe(before + 1);
    await put(driver, `/driver/bids/${b.id}`, { proposedFare: 38000 });
    expect(await count()).toBe(before + 2);
    expect((await told(owner, id)).at(-1).message).toMatch(/revised/i);
  });

  test('FR-NC-5: the winner and every loser are notified on booking; bidders and the assigned driver on cancellation', async () => {
    const owner = await register('CARGO_OWNER', 'nc5');
    const [won, lost, lost2] = [await verifiedDriver('nc5a'), await verifiedDriver('nc5b'), await verifiedDriver('nc5c')];
    const id = await newShipment(owner);
    const b = (await bid(won, id)).body.data;
    await bid(lost, id, 41000);
    await bid(lost2, id, 42000);
    await accept(owner, id, b);
    expect((await told(won, id)).some((n) => /accepted/i.test(n.title + n.message))).toBe(true);
    for (const d of [lost, lost2]) expect((await told(d, id)).some((n) => n.type !== 'NEW_MATCHING_SHIPMENT')).toBe(true);
    await put(owner, `/shipments/${id}/cancel`, { reason: 'Factory closed' });
    expect((await told(won, id)).some((n) => /cancel/i.test(n.title))).toBe(true);

    const open = await newShipment(owner);
    await bid(lost, open);
    await put(owner, `/shipments/${open}/cancel`, { reason: 'Factory closed' });
    expect((await told(lost, open)).some((n) => /cancel/i.test(n.title))).toBe(true);

    const fj = await fleetJob('nc5f');
    await put(fj.owner, `/shipments/${fj.shipmentId}/cancel`, { reason: 'Factory closed' });
    for (const u of [fj.fleet, fj.driver]) expect((await told(u, fj.shipmentId)).some((n) => /cancel/i.test(n.title))).toBe(true);
  });

  test('FR-NC-6: each of the five trip updates reaches the cargo owner and the fleet owner', async () => {
    const job = await fleetJob('nc6');
    const before = { owner: (await told(job.owner, job.shipmentId, 'TRIP_STATUS_CHANGED')).length, fleet: (await told(job.fleet, job.shipmentId, 'TRIP_STATUS_CHANGED')).length };
    await deliver(job);
    const owner = (await told(job.owner, job.shipmentId, 'TRIP_STATUS_CHANGED')).slice(before.owner).map((n) => n.message);
    const fleet = (await told(job.fleet, job.shipmentId, 'TRIP_STATUS_CHANGED')).slice(before.fleet).map((n) => n.message);
    for (const s of ['REACHED.PICKUP', 'CARGO.LOADED', 'IN.TRANSIT', 'REACHED.DESTINATION', 'DELIVERED']) {
      expect([s, owner.some((m) => new RegExp(s).test(m)), fleet.some((m) => new RegExp(s).test(m))]).toEqual([s, true, true]);
    }
  });
});

describe('Accounts, High requirements', () => {
  const fresh = (role, over = {}) => ({
    role, name: 'SRS Visitor', email: `srs_sv_${rnd()}${rnd()}@haul.pk`, phone: `+92301${rnd()}`, password: PASSWORD,
    ...(role === 'CARGO_OWNER' ? {} : { cnicNumber: `${String(rnd()).slice(0, 5)}-${rnd()}-1` }), ...over,
  });
  const withCode = async (body) => {
    await mail.issue('Registration', { email: body.email, role: body.role });
    return request(app).post(`${API}/auth/register`).send({ ...body, emailCode: await codeFor(body.email, 'Registration') });
  };

  test('FR-SV-1: registration needs the e-mailed code, sets Active or Pending by role, and refuses a repeated phone or e-mail', async () => {
    const owner = fresh('CARGO_OWNER');
    await mail.issue('Registration', { email: owner.email, role: owner.role });
    const code = await codeFor(owner.email, 'Registration');
    const wrong = await request(app).post(`${API}/auth/register`).send({ ...owner, emailCode: code === '111111' ? '222222' : '111111' });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    const done = await request(app).post(`${API}/auth/register`).send({ ...owner, emailCode: code });
    expect([done.status, done.body.data.user.accountStatus]).toEqual([201, 'ACTIVE']);
    expect((await withCode(fresh('DRIVER'))).body.data.user.accountStatus).toBe('PENDING');
    expect((await withCode(fresh('FLEET_OWNER'))).body.data.user.accountStatus).toBe('PENDING');
    expect((await withCode(fresh('CARGO_OWNER', { phone: owner.phone }))).status).toBe(409);
    expect(await prisma.user.count({ where: { phone: owner.phone } })).toBe(1);
    await expect(prisma.user.create({ data: { role: 'CARGO_OWNER', name: 'x', email: owner.email, phone: '+923010000000', passwordHash: 'x' } })).rejects.toThrow();
  });

  test('FR-SV-2: login works by e-mail or phone, and a failure does not say which part was wrong', async () => {
    const user = await register('CARGO_OWNER', 'sv2');
    expect((await login(user)).status).toBe(200);
    expect((await login(user, { identifier: user.body.phone })).status).toBe(200);
    const badPassword = await login(user, { password: 'Wrong@2026!' });
    const badName = await login(user, { identifier: 'nobody@haul.pk' });
    expect([badPassword.status, badName.status]).toEqual([401, 401]);
    expect(badPassword.body).toEqual(badName.body);
    expect((await request(app).get(`${API}/users/me`)).status).toBe(401);
  });

  test('FR-SV-3: passwords are stored as salted bcrypt and each unmet condition is named', async () => {
    const [a, b] = [await register('CARGO_OWNER', 'sv3a'), await register('CARGO_OWNER', 'sv3b')];
    const hash = async (u) => (await prisma.user.findUnique({ where: { id: u.id } })).passwordHash;
    expect(await hash(a)).toMatch(/^\$2[aby]\$1\d\$/);
    expect(await hash(a)).not.toBe(await hash(b));
    const cases = { 'Aa1@aaa': /8 characters/, 'aaaaaa1@': /uppercase/, 'AAAAAA1@': /lowercase/, 'Aaaaaaa@': /number/, Aaaaaaa1: /special/ };
    for (const [password, message] of Object.entries(cases)) {
      const res = await request(app).post(`${API}/auth/register`).send({ ...fresh('CARGO_OWNER'), password, emailCode: '123456' });
      expect(res.status).toBe(422);
      const said = res.body.error.details.filter((d) => d.field === 'password').map((d) => d.message);
      expect(said).toHaveLength(1);
      expect(said[0]).toMatch(message);
    }
  });

  test('FR-SV-5: an account has exactly one role from the four and a user cannot change it', async () => {
    const user = await register('CARGO_OWNER', 'sv5');
    await put(user, '/users/me', { role: 'ADMIN', name: 'Same Person' });
    expect((await prisma.user.findUnique({ where: { id: user.id } })).role).toBe('CARGO_OWNER');
    for (const role of ['SUPERUSER', ['DRIVER', 'ADMIN'], undefined]) {
      expect((await request(app).post(`${API}/auth/register`).send({ ...fresh('CARGO_OWNER'), role, emailCode: '123456' })).status).toBe(422);
    }
    const kinds = await prisma.$queryRaw`SELECT e.enumlabel::text AS label FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'UserRole'`;
    expect(kinds.map((k) => k.label).sort()).toEqual(['ADMIN', 'CARGO_OWNER', 'DRIVER', 'FLEET_OWNER']);
  });

  test('FR-SV-6: a user reaches only the functions of the role and only their own records', async () => {
    const job = await bookedJob();
    const [owner, driver] = [await register('CARGO_OWNER', 'sv6'), await verifiedDriver('sv6d')];
    expect((await get(owner, '/driver/matched-shipments')).status).toBe(403);
    expect((await get(owner, '/fleet/vehicles')).status).toBe(403);
    expect((await post(driver, '/shipments', shipmentBody())).status).toBe(403);
    for (const u of [owner, driver]) {
      expect((await get(u, `/shipments/${job.shipmentId}`)).status).toBe(403);
      expect((await get(u, `/payments/${job.payment.id}`)).status).toBe(403);
      expect((await get(u, `/tracking/shipment/${job.shipmentId}`)).status).toBe(403);
      expect((await get(u, `/messages/shipment/${job.shipmentId}`)).status).toBe(403);
    }
    expect((await put(owner, `/shipments/${job.shipmentId}/cancel`, { reason: 'Not mine' })).status).toBe(404);
    expect((await put(driver, `/driver/bids/${job.bid.id}`, { proposedFare: 1 })).status).toBe(404);
    expect((await setStatus(driver, job.trip.id, 'REACHED_PICKUP')).status).toBe(404);
  });

  test('FR-SV-7: an unverified driver or fleet cannot work; a suspended user is stopped but can still read past records', async () => {
    const job = await bookedJob();
    for (const role of ['DRIVER', 'FLEET_OWNER']) {
      const user = await register(role, 'sv7');
      const v = await giveVehicle(user.id);
      const id = await newShipment(job.owner);
      const res = await post(user, '/driver/bids', { shipmentId: id, proposedFare: 1000, estimatedDeliveryTime: hoursAhead(30), vehicleId: v.id });
      expect([role, res.status]).toEqual([role, 403]);
    }
    await setAccount(job.owner, 'SUSPENDED');
    const back = await login(job.owner);
    expect(back.status).toBe(200);
    const owner = { token: back.body.data.token };
    expect((await get(owner, '/shipments')).body.data.map((s) => s.id)).toContain(job.shipmentId);
    expect((await get(owner, '/complaints')).status).toBe(200);
    expect((await get(owner, '/payments')).status).toBe(200);
    expect((await post(owner, '/shipments', shipmentBody())).status).toBe(403);
    expect((await put(owner, `/shipments/${job.shipmentId}/cancel`, { reason: 'Suspended' })).status).toBe(403);
    expect((await confirm(owner, job.shipmentId)).status).toBe(403);
  });

  test('FR-SV-8: each document type is accepted as JPEG or PNG up to 5 MB, and any other file is refused', async () => {
    const [driver, fleet] = [await register('DRIVER', 'sv8d'), await register('FLEET_OWNER', 'sv8f')];
    for (const type of ['CNIC_FRONT', 'CNIC_BACK', 'DRIVING_LICENCE', 'VEHICLE_REGISTRATION']) expect([type, (await uploadDoc(driver.token, type)).status]).toEqual([type, 201]);
    expect((await uploadDoc(fleet.token, 'BUSINESS_REGISTRATION')).status).toBe(201);
    const send = (buffer, name) => request(app).post(`${API}/users/me/documents`).set(auth(driver.token)).field('documentType', 'CNIC_FRONT').attach('document', buffer, name);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]);
    const sized = (n) => Buffer.concat([PNG, Buffer.alloc(n - PNG.length)]);
    expect((await send(jpeg, 'a.jpg')).status).toBe(201);
    expect((await send(sized(5 * 1024 * 1024), 'limit.png')).status).toBe(201);
    expect((await send(sized(5 * 1024 * 1024 + 1), 'over.png')).status).toBe(400);
    expect((await send(Buffer.from('%PDF-1.4'), 'a.pdf')).status).toBe(400);
    expect((await send(Buffer.from('not an image'), 'fake.png')).status).toBe(400);
  });

  test('FR-SV-9: the CNIC format is enforced and a number already used in the role is refused without naming the other account', async () => {
    const used = fresh('DRIVER');
    expect((await withCode(used)).status).toBe(201);
    for (const cnicNumber of ['3740512345671', '37405-123456-1', '37405-1234567-12', 'ABCDE-1234567-1', undefined]) {
      expect((await request(app).post(`${API}/auth/register`).send({ ...fresh('DRIVER'), cnicNumber, emailCode: '123456' })).status).toBe(422);
    }
    const repeat = await withCode(fresh('DRIVER', { cnicNumber: used.cnicNumber }));
    expect(repeat.status).toBe(409);
    expect(JSON.stringify(repeat.body)).not.toContain(used.email);
    expect(JSON.stringify(repeat.body)).not.toContain(used.phone);
    expect((await withCode(fresh('FLEET_OWNER', { cnicNumber: used.cnicNumber }))).status).toBe(201);
  });

  test('FR-SV-10: a document has its metadata and opens only by a signed link; CNIC and registration numbers are encrypted', async () => {
    const driver = await register('DRIVER', 'sv10');
    await uploadDoc(driver.token, 'DRIVING_LICENCE', '2099-01-01');
    const [doc] = await prisma.verificationDocument.findMany({ where: { userId: driver.id } });
    expect(doc).toMatchObject({ documentType: 'DRIVING_LICENCE', verificationStatus: 'PENDING', createdAt: expect.any(Date), expiryDate: expect.any(Date) });
    const link = (await get(driver, '/users/me/documents')).body.data[0].viewUrl;
    expect((await request(app).get(link)).status).toBe(200);
    expect((await request(app).get(`${API}/storage/file?key=${encodeURIComponent(doc.storageKey)}`)).status).toBe(403);
    expect((await request(app).get(link.replace(/sig=.{4}/, 'sig=0000'))).status).toBe(403);
    expect((await request(app).get(link.replace(/expires=\d+/, 'expires=4102444800'))).status).toBe(403);
    expect((await request(app).get(`/uploads/${doc.storageKey}`)).status).toBe(404);

    await verify(driver);
    const registrationNumber = `ENC-${rnd()}`;
    await post(driver, '/driver/vehicles', { registrationNumber, vehicleType: 'OPEN_BODY', ratedCapacity: 2, model: 'Hino', year: 2020 });
    const stored = JSON.stringify([await prisma.user.findUnique({ where: { id: driver.id } }), await prisma.vehicle.findMany({ where: { ownerId: driver.id } })]);
    expect(stored).not.toContain(driver.body.cnicNumber);
    expect(stored).not.toContain(registrationNumber);
    expect((await get(driver, '/driver/vehicles')).body.data[0].registrationNumber).toBe(registrationNumber);
  });

  test('FR-SV-11: a change of status takes effect on the next request of the same session', async () => {
    const driver = await register('DRIVER', 'sv11');
    const status = async () => (await get(driver, '/driver/matched-shipments')).status;
    expect(await status()).toBe(403);
    await verify(driver);
    expect(await status()).toBe(200);
    await setUser(driver, { accountStatus: 'REJECTED' });
    expect(await status()).toBe(403);
    await expect(prisma.$executeRaw`UPDATE "User" SET "accountStatus" = 'UNKNOWN' WHERE id = ${driver.id}`).rejects.toThrow();
  });

  test('FR-SV-13: each login attempt is recorded with user, time, outcome and address, and no job deletes the records', async () => {
    const user = await register('CARGO_OWNER', 'sv13');
    await login(user);
    await login(user, { password: 'Wrong@2026!' });
    const rows = (await get(admin, `/admin/auth-logs?search=${encodeURIComponent(user.body.email)}`)).body.data;
    for (const action of ['LOGIN_SUCCESS', 'LOGIN_FAILED']) {
      expect(rows.find((r) => r.action === action)).toMatchObject({ user: { id: user.id }, ipAddress: expect.any(String), timestamp: expect.any(String) });
    }
    const jobs = require('fs').readdirSync(`${__dirname}/../../src/jobs`).map((f) => require('fs').readFileSync(`${__dirname}/../../src/jobs/${f}`, 'utf8'));
    expect(jobs.join('')).not.toMatch(/authLog/);
    expect((await get(admin, '/admin/auth-logs?role=ADMIN&action=LOGIN_SUCCESS')).body.data.length).toBeGreaterThan(0);
  });
});
