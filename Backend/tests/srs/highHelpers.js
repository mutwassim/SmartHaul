/** Helpers shared by the two suites that hold one test for each High requirement. */
const h = require('./srsHelpers');
const osrm = require('../osrmStub');
const { handleTrackingMessage } = require('../../src/websocket/tracking.handler');

const { app, prisma, request, API, auth, register, verify, giveVehicle, bid, accept, newShipment, hoursAhead } = h;

const get = (user, path) => request(app).get(`${API}${path}`).set(auth(user.token));
const post = (user, path, body = {}) => request(app).post(`${API}${path}`).set(auth(user.token)).send(body);
const put = (user, path, body = {}) => request(app).put(`${API}${path}`).set(auth(user.token)).send(body);
const del = (user, path) => request(app).delete(`${API}${path}`).set(auth(user.token));

const admin = { token: null };

/** Starts the local routing server, signs the administrator in and parks vehicles left by other suites. */
async function setup() {
  await osrm.start();
  const res = await request(app)
    .post(`${API}/auth/login`)
    .send({ identifier: 'admin@smarthaul.pk', password: 'SmartHaul@Admin2026!', role: 'ADMIN' });
  expect(res.status).toBe(200);
  admin.token = res.body.data.token;
  admin.id = res.body.data.user.id;
  h.ctx.adminToken = admin.token;
  await park();
}

async function teardown() {
  await osrm.stop();
  await prisma.$disconnect();
}

/** Takes every existing vehicle out of matching, so a ranking contains only the test's own candidates. */
const park = () => prisma.vehicle.updateMany({ where: { availabilityStatus: 'AVAILABLE' }, data: { availabilityStatus: 'INACTIVE' } });

const matched = async (user) => (await get(user, '/driver/matched-shipments')).body.data;
const sees = async (user, shipmentId) => (await matched(user)).some((s) => s.id === shipmentId);
const notices = (user, type) => prisma.notification.findMany({ where: { recipientId: user.id, ...(type ? { type } : {}) }, orderBy: { createdAt: 'asc' } });
const told = async (user, shipmentId, type) => (await notices(user, type)).filter((n) => n.relatedShipmentId === shipmentId);
const shipmentRow = (id) => prisma.shipment.findUnique({ where: { id } });
const setAccount = (user, status, reason = 'Reason given by the test') => post(admin, `/admin/users/${user.id}/status`, { status, reason });

async function joinFleet(fleet, driver) {
  expect((await post(fleet, '/fleet/drivers', { driverId: driver.id })).status).toBeLessThan(300);
  const link = await prisma.driverFleetLink.findFirst({ where: { fleetOwnerId: fleet.id, driverId: driver.id } });
  expect((await post(driver, `/driver/fleet-invitations/${link.id}/accept`)).status).toBeLessThan(300);
}

/** A verified fleet with one vehicle and one driver who has joined it. */
async function fleetWithDriver(tag) {
  const fleet = await register('FLEET_OWNER', tag);
  await verify(fleet);
  fleet.vehicle = await giveVehicle(fleet.id);
  const driver = await register('DRIVER', `${tag}d`);
  await verify(driver);
  await joinFleet(fleet, driver);
  return { fleet, driver };
}

/** A shipment won by the fleet and assigned to its driver. */
async function fleetJob(tag) {
  const { fleet, driver } = await fleetWithDriver(tag);
  const owner = await register('CARGO_OWNER', `${tag}o`);
  const shipmentId = await newShipment(owner);
  const offered = await post(fleet, '/driver/bids', { shipmentId, proposedFare: 42000, estimatedDeliveryTime: hoursAhead(36), vehicleId: fleet.vehicle.id });
  expect(offered.status).toBe(201);
  expect((await accept(owner, shipmentId, offered.body.data)).status).toBe(200);
  const assigned = await post(fleet, '/fleet/assign', { shipmentId, vehicleId: fleet.vehicle.id, driverId: driver.id });
  expect(assigned.status).toBeLessThan(300);
  const trip = await prisma.trip.findUnique({ where: { shipmentId } });
  return { fleet, driver, owner, shipmentId, trip };
}

/** A stand-in for one WebSocket connection; it keeps what the server sends. */
const socket = () => ({ sent: [], readyState: 1, tripIds: new Set(), send(m) { this.sent.push(JSON.parse(m)); } });
const wsSend = (ws, user, role, message) => handleTrackingMessage(ws, JSON.stringify(message), { id: user.id, role });
const report = (ws, driver, tripId, over = {}) =>
  wsSend(ws, driver, 'DRIVER', { action: 'LOCATION_UPDATE', tripId, latitude: 32.1, longitude: 74.0, accuracy: 10, ...over });

module.exports = { ...h, osrm, admin, get, post, put, del, setup, teardown, park, matched, sees, notices, told, shipmentRow, setAccount, joinFleet, fleetWithDriver, fleetJob, socket, wsSend, report, bid };
