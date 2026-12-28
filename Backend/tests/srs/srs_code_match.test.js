/**
 * Behaviour found to differ from the SRS when the document was compared with the code, one test for each point.
 * Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const h = require('./highHelpers');
const logger = require('../../src/utils/logger');

const { prisma, admin, get, post, put, del, register, verify, verifiedDriver, giveVehicle, newShipment, accept, bookedJob, setStatus, hoursAhead } = h;

jest.setTimeout(120000);

beforeAll(h.setup);
afterAll(h.teardown);

const fleetBid = (fleet, shipmentId) =>
  post(fleet, '/driver/bids', { shipmentId, proposedFare: 42000, estimatedDeliveryTime: hoursAhead(36), vehicleId: fleet.vehicle.id });

describe('A fleet owner can make the whole fleet unavailable (FR-FO-2)', () => {
  test('no vehicle is matched while the switch is off, and all are matched again when it is on', async () => {
    await h.park();
    const fleet = await register('FLEET_OWNER', 'cmfleet');
    await verify(fleet);
    fleet.vehicle = await giveVehicle(fleet.id);
    const owner = await register('CARGO_OWNER', 'cmowner');
    const first = await newShipment(owner);
    expect(await h.sees(fleet, first)).toBe(true);

    const off = await put(fleet, '/users/me', { isFleetAvailable: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isFleetAvailable).toBe(false);
    expect(await h.matched(fleet)).toEqual([]);
    expect(await prisma.recommendationLog.count({ where: { candidateId: fleet.id } })).toBe(0);

    const second = await newShipment(owner);
    expect(await h.told(fleet, second)).toHaveLength(0);
    // The vehicle keeps its own status, so nothing is lost when the fleet returns
    expect((await prisma.vehicle.findUnique({ where: { id: fleet.vehicle.id } })).availabilityStatus).toBe('AVAILABLE');

    expect((await put(fleet, '/users/me', { isFleetAvailable: true })).status).toBe(200);
    expect(await h.sees(fleet, first)).toBe(true);
    expect(await h.sees(fleet, second)).toBe(true);
    expect((await get(fleet, '/users/me')).body.data.isFleetAvailable).toBe(true);
  });

  test('other roles cannot use the switch, and it must be true or false', async () => {
    const driver = await register('DRIVER', 'cmdrv');
    const refused = await put(driver, '/users/me', { isFleetAvailable: false });
    expect(refused.status).toBe(403);
    expect((await prisma.user.findUnique({ where: { id: driver.id } })).isFleetAvailable).toBe(true);
    const fleet = await register('FLEET_OWNER', 'cmbad');
    expect((await put(fleet, '/users/me', { isFleetAvailable: 'no' })).status).toBe(422);
  });
});

describe('Cancellation reaches the fleet owner who won (FR-CO-8, FR-NC-5)', () => {
  test('before a driver is assigned, the winning fleet owner is told', async () => {
    const fleet = await register('FLEET_OWNER', 'cmwin');
    await verify(fleet);
    fleet.vehicle = await giveVehicle(fleet.id);
    const owner = await register('CARGO_OWNER', 'cmwino');
    const shipmentId = await newShipment(owner);
    const offer = await fleetBid(fleet, shipmentId);
    expect(offer.status).toBe(201);
    expect((await accept(owner, shipmentId, offer.body.data)).status).toBe(200);
    expect(await prisma.trip.findUnique({ where: { shipmentId } })).toBeNull();
    const before = (await h.told(fleet, shipmentId)).length;

    expect((await put(owner, `/shipments/${shipmentId}/cancel`, { reason: 'Plans changed' })).status).toBe(200);
    const after = await h.told(fleet, shipmentId);
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1).title).toBe('Shipment Cancelled');
  });
});

describe('Unlinking a driver (FR-FO-7)', () => {
  test('the driver is no longer the default driver of any fleet vehicle', async () => {
    const { fleet, driver } = await h.fleetWithDriver('cmunl');
    await prisma.vehicle.update({ where: { id: fleet.vehicle.id }, data: { defaultDriverId: driver.id } });
    expect((await del(fleet, `/fleet/drivers/${driver.id}`)).status).toBe(200);
    expect((await prisma.vehicle.findUnique({ where: { id: fleet.vehicle.id } })).defaultDriverId).toBeNull();
    expect(await prisma.driverFleetLink.findUnique({ where: { driverId: driver.id } })).toBeNull();
  });
});

describe('Active trips on the platform summary (FR-AR-4)', () => {
  const active = async () => (await get(admin, '/analytics/platform-summary')).body.data.shipments.activeTrips;

  test('a booked trip counts before tracking starts, and a delivered one does not', async () => {
    const before = await active();
    const job = await bookedJob();
    expect(await active()).toBe(before + 1);
    expect((await setStatus(job.driver, job.trip.id, 'REACHED_PICKUP')).status).toBe(200);
    expect(await active()).toBe(before + 1);
    await prisma.shipment.update({ where: { id: job.shipmentId }, data: { status: 'DELIVERED' } });
    expect(await active()).toBe(before);
  });
});

describe('Signed links to identity documents are logged (SD-6)', () => {
  test('an administrator opening documents leaves an audit entry naming them', async () => {
    const driver = await verifiedDriver('cmsd6');
    const res = await get(admin, `/admin/verification/${driver.id}/documents`);
    expect(res.status).toBe(200);
    const entry = await prisma.adminAuditLog.findFirst({ where: { action: 'DOCUMENTS_VIEWED', targetId: driver.id } });
    expect(entry.adminId).toBe(admin.id);
    const ids = (await prisma.verificationDocument.findMany({ where: { userId: driver.id } })).map((d) => d.id);
    expect(ids.length).toBeGreaterThan(0);
    expect([...entry.newState.documentIds].sort()).toEqual(ids.sort());
    expect(JSON.stringify(entry)).not.toMatch(/signature|token=|https?:/i); // the link itself is never stored
  });

  test('a user opening their own documents is written to the server log', async () => {
    const driver = await verifiedDriver('cmsd6o');
    const info = jest.spyOn(logger, 'info');
    expect((await get(driver, '/users/me/documents')).status).toBe(200);
    const lines = info.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('[DOCUMENT_LINK]'));
    info.mockRestore();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).toContain(driver.id);
  });
});

describe('Notifications list (FR-NC-13)', () => {
  test('more than five are returned, and opening one marks only that one read', async () => {
    const user = await register('CARGO_OWNER', 'cmbell');
    for (let i = 0; i < 8; i += 1) {
      await prisma.notification.create({ data: { recipientId: user.id, type: 'PLATFORM_ANNOUNCEMENT', title: `Notice ${i}`, message: 'Text' } });
    }
    const list = (await get(user, '/notifications?limit=20')).body.data;
    const rows = Array.isArray(list) ? list : list.notifications;
    expect(rows).toHaveLength(9); // with the welcome notice
    expect((await put(user, `/notifications/${rows[6].id}/read`)).status).toBe(200);
    const read = await prisma.notification.findMany({ where: { recipientId: user.id, isRead: true } });
    expect(read.map((n) => n.id)).toEqual([rows[6].id]);
  });
});
