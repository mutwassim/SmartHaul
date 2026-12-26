/**
 * Who is told about a match, and what administrators can see of it (FR-RM-6, FR-RM-10, FR-RM-11).
 * Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const { ctx, app, prisma, request, API, auth, register, verify, giveVehicle, verifiedDriver, shipmentBody, newShipment, bookedJob } = require('./srsHelpers');
const { recomputeForUsers } = require('../../src/modules/matching/matching.service');

jest.setTimeout(120000);

// A tanker load, far from every other test's cargo, that only a tanker can take
const tankerLoad = (over = {}) => shipmentBody({ cargoType: 'LIQUIDS_AND_BULK_FLUID', requiredVehicleType: 'TANKER', cargoWeight: 12, ...over });
const tanker = { vehicleType: 'TANKER', ratedCapacity: 20 };
const publish = (owner, body) => request(app).post(`${API}/shipments`).set(auth(owner.token)).send(body);
const notices = (user) => prisma.notification.findMany({ where: { recipientId: user.id, type: 'NEW_MATCHING_SHIPMENT' }, orderBy: { createdAt: 'asc' } });
const parkTankers = () => prisma.vehicle.updateMany({ where: { vehicleType: 'TANKER' }, data: { availabilityStatus: 'INACTIVE' } });

beforeAll(async () => {
  const login = await request(app).post(`${API}/auth/login`).send({ identifier: 'admin@smarthaul.pk', password: 'SmartHaul@Admin2026!', role: 'ADMIN' });
  ctx.adminToken = login.body.data.token;
});

afterAll(() => prisma.$disconnect());

describe('The owner is told when no vehicle matches (FR-RM-6)', () => {
  test('publishing, publishing a draft and repeating all report how many carriers match', async () => {
    await parkTankers();
    const owner = await register('CARGO_OWNER', 'nm');
    const created = await publish(owner, tankerLoad());
    expect(created.status).toBe(201);
    expect(created.body.data.matchedCarriers).toBe(0);

    const draft = await publish(owner, tankerLoad({ isDraft: true }));
    expect(draft.body.data.matchedCarriers).toBeNull();
    const published = await request(app).post(`${API}/shipments/${draft.body.data.id}/publish`).set(auth(owner.token)).send({});
    expect(published.status).toBe(200);
    expect(published.body.data.matchedCarriers).toBe(0);

    const repeated = await request(app).post(`${API}/shipments/${created.body.data.id}/repeat`).set(auth(owner.token)).send({});
    expect(repeated.body.data.matchedCarriers).toBe(0);

    const driver = await verifiedDriver('nmd');
    await giveVehicle(driver.id, tanker);
    expect((await publish(owner, tankerLoad())).body.data.matchedCarriers).toBe(1);
  });
});

describe('Carriers who become eligible later are told once (FR-RM-11)', () => {
  test('a driver verified after publication gets one message, and none when evaluated again', async () => {
    const owner = await register('CARGO_OWNER', 'latero');
    const driver = await register('DRIVER', 'laterd');
    await giveVehicle(driver.id);
    await prisma.user.update({ where: { id: driver.id }, data: { isAcceptingBids: true } });
    await newShipment(owner);
    const id = await newShipment(owner);
    expect(await notices(driver)).toHaveLength(0);

    await verify(driver);
    const first = await notices(driver);
    expect(first).toHaveLength(1); // one message, however many shipments match
    expect(first[0].message).toMatch(/\d+ more in your matched list\.$/);

    await recomputeForUsers([driver.id]);
    expect(await notices(driver)).toHaveLength(1);
    expect(await prisma.recommendationLog.count({ where: { candidateId: driver.id, shipmentId: id } })).toBe(1);
  });

  test('a vehicle that becomes unavailable and available again does not repeat the message', async () => {
    await parkTankers();
    await prisma.shipment.updateMany({ where: { requiredVehicleType: 'TANKER', status: 'PENDING' }, data: { status: 'CANCELLED' } });
    const owner = await register('CARGO_OWNER', 'flipo');
    const driver = await verifiedDriver('flipd');
    await prisma.vehicle.deleteMany({ where: { ownerId: driver.id } });
    const id = (await publish(owner, tankerLoad())).body.data.id;
    const vehicle = await giveVehicle(driver.id, tanker);

    await recomputeForUsers([driver.id]);
    await prisma.vehicle.update({ where: { id: vehicle.id }, data: { availabilityStatus: 'INACTIVE' } });
    await recomputeForUsers([driver.id]);
    expect(await prisma.recommendationLog.count({ where: { candidateId: driver.id, shipmentId: id } })).toBe(0);
    await prisma.vehicle.update({ where: { id: vehicle.id }, data: { availabilityStatus: 'AVAILABLE' } });
    await recomputeForUsers([driver.id]);
    const told = (await notices(driver)).filter((n) => n.relatedShipmentId === id);
    expect(told).toHaveLength(1);
  });

  test('FT-33: a fleet vehicle set to Available is matched, and its owner is told within 10 seconds', async () => {
    const owner = await register('CARGO_OWNER', 'ft33o');
    const fleet = await register('FLEET_OWNER', 'ft33f');
    await verify(fleet);
    const vehicle = await giveVehicle(fleet.id, { availabilityStatus: 'INACTIVE' });
    const id = await newShipment(owner);
    expect(await notices(fleet)).toHaveLength(0);

    const started = Date.now();
    const res = await request(app).put(`${API}/fleet/vehicles/${vehicle.id}`).set(auth(fleet.token)).send({ availabilityStatus: 'AVAILABLE' });
    expect(res.status).toBe(200);
    expect(await notices(fleet)).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(10000);
    const row = await prisma.recommendationLog.findFirst({ where: { candidateId: fleet.id, shipmentId: id } });
    expect(row.matchScore).toBeGreaterThan(0);
    expect(row.matchReasons.length).toBeGreaterThan(0);
  });

  test('after a no-show the new match is told and the driver who missed the booking is not', async () => {
    const { owner, driver, shipmentId } = await bookedJob();
    const late = await verifiedDriver('nslate'); // joined while the shipment was booked
    const about = async (user) => (await notices(user)).filter((n) => n.relatedShipmentId === shipmentId).length;
    const before = await about(driver);
    expect(await about(late)).toBe(0);
    // Only this shipment is open to the late driver's eyes: rank them first so the top 10 includes them
    await prisma.user.update({ where: { id: late.id }, data: { avgRating: 5, completedTripsCount: 50 } });

    const flagged = await request(app).post(`${API}/shipments/${shipmentId}/no-show`).set(auth(owner.token)).send({});
    expect(flagged.status).toBe(200);
    expect(await about(late)).toBe(1);
    expect(await about(driver)).toBe(before);
  });
});

describe('Administrators can read the stored result (FR-RM-10)', () => {
  test('score, match type, reasons and time are returned best first, to administrators only', async () => {
    const owner = await register('CARGO_OWNER', 'rm10o');
    const driver = await verifiedDriver('rm10d');
    const id = await newShipment(owner);
    const get = (token, shipmentId = id) => request(app).get(`${API}/admin/shipments/${shipmentId}/recommendations`).set(auth(token));

    const res = await get(ctx.adminToken);
    expect(res.status).toBe(200);
    const rows = res.body.data.recommendations;
    const mine = rows.find((r) => r.candidate.id === driver.id);
    expect(mine).toMatchObject({ matchType: 'ELIGIBLE', candidate: { role: 'DRIVER' } });
    expect(mine.reasons.length).toBeGreaterThan(0);
    expect(typeof mine.score).toBe('number');
    expect(Date.parse(mine.computedAt)).not.toBeNaN();
    expect(rows.map((r) => r.score)).toEqual(rows.map((r) => r.score).sort((a, b) => b - a));

    expect((await get(owner.token)).status).toBe(403);
    expect((await get(ctx.adminToken, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});
