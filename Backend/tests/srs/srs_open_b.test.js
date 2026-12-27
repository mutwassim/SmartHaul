/**
 * SRS Chapter 6 plan, tests that were still open, part B: supervision (FT-29), return loads (FT-31), notifications with push
 * blocked (FT-35, IT-07), payments and trips in the reports (FT-37, IT-10), one week of trips (FT-39), the tracking period
 * (BRT-11, BRT-12), services blocked in turn (NF-05) and reports at 10,000 records (NF-13),
 * and the parts of UT-09, UT-13, FT-03, FT-23, FT-24, FT-28 and IT-09 that earlier suites left out. The plan ID comes first in every title.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});
// Only the connection to Google is replaced; push is switched on, and each test decides how the service behaves
const mockSend = jest.fn();
jest.mock('firebase-admin/app', () => ({ initializeApp: () => ({}), cert: (a) => a, getApps: () => [] }));
jest.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast: mockSend }) }));

const fs = require('fs');
const os = require('os');
const path = require('path');
const env = require('../../src/config/env');
const {
  app, prisma, request, PNG, API, auth, rnd, register, verifiedDriver, shipmentBody, newShipment, bid, accept, bookedJob, setStatus, deliver, confirm,
  admin, get, post, put, setup, teardown, park, matched, told, shipmentRow, fleetWithDriver, socket, report, osrm,
} = require('./highHelpers');

jest.setTimeout(180000);
const keyFile = path.join(os.tmpdir(), `srs-push-${process.pid}.json`);
beforeAll(async () => {
  fs.writeFileSync(keyFile, '{}');
  env.FIREBASE_SERVICE_ACCOUNT_PATH = keyFile;
  await setup();
});
afterAll(async () => {
  fs.unlinkSync(keyFile);
  await teardown();
});
const delivered = async ({ tokens }) => ({ successCount: tokens.length, failureCount: 0, responses: tokens.map(() => ({ success: true })) });
const refused = async () => { throw Object.assign(new Error('blocked'), { code: 'messaging/server-unavailable' }); };
const silent = () => new Promise(() => {});
beforeEach(() => mockSend.mockReset().mockImplementation(delivered));

const phone = (user) => post(user, '/notifications/device-token', { token: `device-token-${user.id}`, platform: 'android' });
const report1 = async (p) => (await get(admin, `/analytics/${p}`)).body.data;
const podUpload = (job) =>
  request(app).post(`${API}/driver/trips/${job.trip.id}/proof-of-delivery`).set(auth(job.driver.token)).field('note', 'Delivered').attach('podImages', PNG, 'pod.png');

/** From publication to completion through the API, each answer checked, with live tracking on the way. */
async function wholeJob(tag, { beforePod = async () => {} } = {}) {
  const owner = await register('CARGO_OWNER', tag);
  const driver = await verifiedDriver(`${tag}d`);
  await phone(owner);
  await phone(driver);
  const start = Date.now();
  const shipmentId = await newShipment(owner);
  const b = await bid(driver, shipmentId);
  expect(b.status).toBe(201);
  expect((await accept(owner, shipmentId, b.body.data)).status).toBe(200);
  const trip = await prisma.trip.findUnique({ where: { shipmentId } });
  const job = { owner, driver, shipmentId, trip };
  for (const s of ['REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION']) {
    expect((await setStatus(driver, trip.id, s)).status).toBe(200);
    if (s === 'IN_TRANSIT') await report(socket(), driver, trip.id);
  }
  expect(await prisma.tripPosition.count({ where: { tripId: trip.id } })).toBe(1);
  await beforePod(job);
  expect((await podUpload(job)).status).toBeLessThan(300);
  expect((await setStatus(driver, trip.id, 'DELIVERED')).status).toBe(200);
  expect((await confirm(owner, shipmentId)).status).toBe(200);
  expect((await shipmentRow(shipmentId)).status).toBe('COMPLETED');
  return { ...job, ms: Date.now() - start };
}

test('FT-29: filters, the delayed, cancelled and disputed lists, the detail view, and a message thread that opens only with a complaint', async () => {
  const [late, disputed, fine] = [await bookedJob(), await bookedJob(), await bookedJob()];
  const owner = await register('CARGO_OWNER', 'f29');
  const cancelled = await newShipment(owner);
  await put(owner, `/shipments/${cancelled}/cancel`, { reason: 'Order withdrawn' });
  await prisma.shipment.update({ where: { id: late.shipmentId }, data: { expectedDeliveryDate: new Date(Date.now() - 3 * 86400000) } });

  const thread = async () => (await get(admin, `/messages/shipment/${disputed.shipmentId}`)).status;
  expect((await post(disputed.owner, `/messages/shipment/${disputed.shipmentId}`, { content: 'Is the truck near?' })).status).toBeLessThan(300);
  expect(await thread()).toBe(403);
  const dispute = await post(disputed.owner, '/complaints', { shipmentId: disputed.shipmentId, category: 'PAYMENT_DISPUTE', description: 'The amount recorded is wrong' });
  expect(dispute.status).toBe(201);
  expect(await thread()).toBe(200);

  const rows = (await get(admin, '/admin/shipments/exceptional')).body.data;
  const reasons = (id) => rows.find((r) => r.id === id)?.exceptionReasons;
  expect(reasons(late.shipmentId)).toEqual(['DELAYED']);
  expect(reasons(cancelled)).toEqual(['CANCELLED']);
  expect(reasons(disputed.shipmentId)).toEqual(['PAYMENT_DISPUTE']);
  expect(reasons(fine.shipmentId)).toBeUndefined();

  for (const [status, id] of [['CANCELLED', cancelled], ['BOOKED', fine.shipmentId]]) {
    const list = (await get(admin, `/admin/shipments?status=${status}&limit=100`)).body.data;
    expect(new Set(list.map((s) => s.status))).toEqual(new Set([status]));
    expect(list.map((s) => s.id)).toContain(id);
  }
  const number = (await shipmentRow(fine.shipmentId)).shipmentNumber;
  expect((await get(admin, `/admin/shipments?search=${number}`)).body.data.map((s) => s.id)).toEqual([fine.shipmentId]);

  const detail = (await get(admin, `/shipments/${disputed.shipmentId}`)).body.data;
  expect(detail).toMatchObject({
    cargoOwner: { id: disputed.owner.id }, trip: { driver: { id: disputed.driver.id } }, paymentRecord: { isFrozen: true }, complaints: [{ category: 'PAYMENT_DISPUTE' }],
  });
  expect(detail.bids).toHaveLength(1);

  const complaint = await prisma.complaint.findFirst({ where: { shipmentId: disputed.shipmentId } });
  expect((await put(disputed.owner, `/complaints/${complaint.id}/withdraw`)).status).toBe(200);
  expect(await thread()).toBe(403);
});

test('FT-31: a driver who has just finished a trip near a new pickup gets it labelled Return load and ranked above an equivalent', async () => {
  await park();
  const job = await bookedJob(); // Lahore to Islamabad
  await deliver(job);
  expect((await confirm(job.owner, job.shipmentId)).status).toBe(200);
  const equivalent = await verifiedDriver('f31'); // same vehicle, standing where the first driver finished
  const { dropoffLat, dropoffLng } = shipmentBody();
  await prisma.user.update({ where: { id: equivalent.id }, data: { lastLat: dropoffLat, lastLng: dropoffLng, lastLocationAt: new Date(), completedTripsCount: 1 } });

  const id = await newShipment(job.owner, { pickupAddress: 'Rawalpindi', pickupLat: 33.6, pickupLng: 73.05, dropoffAddress: 'Lahore', dropoffLat: 31.5, dropoffLng: 74.3 });
  const list = (await get(admin, `/admin/shipments/${id}/recommendations`)).body.data.recommendations;
  expect(list.map((r) => [r.candidate.id, r.matchType])).toEqual([[job.driver.id, 'RETURN_LOAD'], [equivalent.id, 'ELIGIBLE']]);
  expect(list[0].score - list[1].score).toBe(20);
  const labelled = async (d) => (await matched(d)).find((s) => s.id === id).recommendation.isReturnLoad;
  expect(await labelled(job.driver)).toBe(true);
  expect(await labelled(equivalent)).toBe(false);
});

test('FT-35: with push blocked every notice is in the application, newest first with the unread count, and the read state is kept', async () => {
  mockSend.mockImplementation(refused);
  const owner = await register('CARGO_OWNER', 'f35');
  await phone(owner);
  const [d1, d2] = [await verifiedDriver('f35a'), await verifiedDriver('f35b')];
  const id = await newShipment(owner);
  await bid(d1, id);
  await bid(d2, id, 41000);
  expect(mockSend).toHaveBeenCalled();
  const inbox = async () => (await get(owner, '/notifications')).body.data;
  const first = await inbox();
  expect(first.notifications.length).toBeGreaterThanOrEqual(2);
  expect(first.unreadCount).toBe(first.notifications.length);
  const times = first.notifications.map((n) => new Date(n.createdAt).getTime());
  expect(times).toEqual([...times].sort((a, b) => b - a));
  expect((await put(owner, `/notifications/${first.notifications[0].id}/read`)).status).toBe(200);
  const second = await inbox();
  expect(second.unreadCount).toBe(first.unreadCount - 1);
  expect(second.notifications.find((n) => n.id === first.notifications[0].id).isRead).toBe(true);
  await put(owner, '/notifications/read-all');
  expect((await inbox()).unreadCount).toBe(0);
  expect(await prisma.notification.count({ where: { recipientId: owner.id, isPushDelivered: true } })).toBe(0);
});

test('IT-07: push refused or giving no answer; each notice of a booking is in the application and no request waits for push', async () => {
  for (const behaviour of [refused, silent]) {
    mockSend.mockReset().mockImplementation(behaviour);
    const job = await wholeJob('i07');
    expect(mockSend).toHaveBeenCalled();
    expect(job.ms).toBeLessThan(10000); // Firebase itself gives up only after 15 seconds
    expect((await told(job.owner, job.shipmentId)).length).toBeGreaterThanOrEqual(6); // the bid and five trip updates
    expect((await told(job.driver, job.shipmentId)).some((n) => /accepted/i.test(n.title))).toBe(true);
  }
  mockSend.mockReset().mockImplementation(delivered);
  const job = await wholeJob('i07ok');
  expect(await prisma.notification.count({ where: { recipientId: job.owner.id, isPushDelivered: true } })).toBeGreaterThan(0);
});

test('FT-37: a payment update appears in the report within 60 seconds and the totals equal the payment records', async () => {
  const check = async () => {
    const r = await report1('payments');
    const all = await prisma.paymentRecord.findMany();
    const sum = (k) => all.reduce((n, p) => n + p[k], 0);
    expect(r).toMatchObject({ recordCount: all.length, agreedFarePKR: sum('agreedFare'), recordedReceivedPKR: sum('amountReceived') });
    for (const s of ['PENDING', 'PARTIAL', 'PAID']) expect([s, r.byStatus[s]]).toEqual([s, all.filter((p) => p.status === s).length]);
    return r;
  };
  const before = await check();
  const job = await bookedJob();
  const pay = (status, amountReceived) => post(job.driver, `/payments/${job.payment.id}/status`, { status, amountReceived });
  const start = Date.now();
  expect((await pay('PARTIAL', 15000)).status).toBe(200);
  const partial = await check();
  expect(partial.recordedReceivedPKR - before.recordedReceivedPKR).toBe(15000);
  expect((await pay('PAID', 40000)).status).toBe(200);
  const paid = await check();
  expect(paid.recordedReceivedPKR - before.recordedReceivedPKR).toBe(40000);
  expect(paid.byStatus.PAID - before.byStatus.PAID).toBe(1);
  expect(Date.now() - start).toBeLessThan(60000);
});

test('IT-10: a completed trip with a partial payment appears in the reports with its distance and amount', async () => {
  const before = { pay: await report1('payments'), run: await report1('empty-running'), sum: await report1('platform-summary') };
  const job = await wholeJob('i10');
  const record = await prisma.paymentRecord.findUnique({ where: { shipmentId: job.shipmentId } });
  expect((await post(job.driver, `/payments/${record.id}/status`, { status: 'PARTIAL', amountReceived: 12500 })).status).toBe(200);
  const { shipmentNumber, distanceKm } = await shipmentRow(job.shipmentId);
  const after = { pay: await report1('payments'), run: await report1('empty-running'), sum: await report1('platform-summary') };
  expect(after.pay.agreedFarePKR - before.pay.agreedFarePKR).toBe(40000);
  expect(after.pay.recordedReceivedPKR - before.pay.recordedReceivedPKR).toBe(12500);
  expect(after.run.totalCompletedTrips - before.run.totalCompletedTrips).toBe(1);
  expect(after.sum.shipments.completedDeliveries - before.sum.shipments.completedDeliveries).toBe(1);
  const mine = after.run.byVehicle.find((v) => v.vehicleId === job.driver.vehicle.id);
  expect(mine).toMatchObject({ completedTrips: 1, loadedDistanceKm: Math.round(distanceKm) });
  const csv = (await get(admin, '/analytics/export?reportType=shipments')).text;
  expect(csv.split('\n').find((l) => l.includes(shipmentNumber))).toContain(`"COMPLETED"`);
  expect(csv.split('\n').find((l) => l.includes(shipmentNumber))).toContain(`"${distanceKm}"`);
});

test('FT-39: one week of trips; loaded plus empty equals the total in every report, and the fleet and platform reports agree', async () => {
  const { fleet, driver } = await fleetWithDriver('f39');
  const owner = await register('CARGO_OWNER', 'f39o');
  const [LHR, ISB, MUX] = [[31.5, 74.3], [33.6, 73.05], [30.2, 71.47]];
  // day, from, to, loaded km: day 2 starts where day 1 ended (0 km empty); day 4 starts elsewhere (an empty leg)
  const week = [[1, LHR, ISB, 380], [2, ISB, LHR, 380], [3, LHR, MUX, 340], [4, LHR, ISB, 380], [5, ISB, MUX, 540], [6, MUX, LHR, 340], [7, LHR, ISB, 380]];
  for (const [day, from, to, km] of week) {
    const start = new Date(Date.now() - (9 - day) * 86400000);
    const end = new Date(start.getTime() + 8 * 3600000);
    const s = await prisma.shipment.create({
      data: {
        ...shipmentBody({ pickupLat: from[0], pickupLng: from[1], dropoffLat: to[0], dropoffLng: to[1] }), expectedDeliveryDate: end, cargoOwnerId: owner.id,
        shipmentNumber: `SH-WEEK-${rnd()}`, distanceKm: km, durationMinutes: 400, status: 'COMPLETED', completedAt: end,
      },
    });
    await prisma.trip.create({
      data: { shipmentId: s.id, driverId: driver.id, vehicleId: fleet.vehicle.id, fleetOwnerId: fleet.id, agreedFare: 1, startedAt: start, completedAt: end, loadedDistanceKm: km },
    });
  }
  const rad = (d) => (d * Math.PI) / 180;
  const line = ([a, b], [c, d]) => 2 * 6371 * Math.asin(Math.sqrt(Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2));
  const empty = 1.3 * line(MUX, LHR); // the only empty leg of the week, worked out here and not taken from the code
  const mine = (await get(fleet, '/analytics/empty-running')).body.data;
  expect(mine).toMatchObject({ totalCompletedTrips: 7, totalLoadedDistanceKm: 2740, measuredLegs: 6 });
  expect(Math.abs(mine.estimatedEmptyDistanceKm - empty)).toBeLessThan(3);
  const platform = await report1('empty-running');
  const [use] = (await get(fleet, '/fleet/reports/vehicle-utilization')).body.data;
  expect(use).toMatchObject({ completedTripsCount: 7, loadedDistanceKm: 2740, estimatedTotalDistanceKm: mine.estimatedTotalDistanceKm });
  for (const r of [mine.byVehicle[0], mine.byFleet[0], platform.byVehicle.find((v) => v.vehicleId === fleet.vehicle.id)]) {
    expect(r).toMatchObject({ completedTrips: 7, loadedDistanceKm: 2740, totalDistanceKm: mine.estimatedTotalDistanceKm });
    expect(Math.abs(r.loadedDistanceKm + r.emptyDistanceKm - r.totalDistanceKm)).toBeLessThanOrEqual(1);
    expect(r.emptyRunningPercentage).toBeCloseTo((100 * r.emptyDistanceKm) / r.totalDistanceKm, 0);
  }
  expect((await get(fleet, '/fleet/reports/driver-performance')).body.data).toMatchObject([{ driverId: driver.id }]);
});

test('BRT-12: a position is accepted at Reached Pickup, Cargo Loaded and In Transit and refused at every other status', async () => {
  const job = await bookedJob();
  const seen = {};
  const tryAt = async (status) => {
    const before = await prisma.tripPosition.count({ where: { tripId: job.trip.id } });
    await report(socket(), job.driver, job.trip.id);
    seen[status] = (await prisma.tripPosition.count({ where: { tripId: job.trip.id } })) - before;
  };
  await tryAt('BOOKED');
  for (const s of ['REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION']) {
    expect((await setStatus(job.driver, job.trip.id, s)).status).toBe(200);
    await tryAt(s);
  }
  expect((await podUpload(job)).status).toBeLessThan(300);
  await setStatus(job.driver, job.trip.id, 'DELIVERED');
  await tryAt('DELIVERED');
  await confirm(job.owner, job.shipmentId);
  await tryAt('COMPLETED');
  expect(seen).toEqual({ BOOKED: 0, REACHED_PICKUP: 1, CARGO_LOADED: 1, IN_TRANSIT: 1, REACHED_DESTINATION: 0, DELIVERED: 0, COMPLETED: 0 });
});

describe('NF-05 Outside services blocked in turn', () => {
  test('NF-05 (REL-7): the whole job works with the routing service blocked, and the distance is marked approximate', async () => {
    await osrm.stop();
    try {
      const job = await wholeJob('n05r');
      expect((await shipmentRow(job.shipmentId)).isDistanceApproximate).toBe(true);
    } finally {
      await osrm.start();
    }
  });

  test('NF-05 (REL-8): the whole job works with the push service blocked, and every notice is in the application', async () => {
    mockSend.mockImplementation(refused);
    const job = await wholeJob('n05p');
    const [stored, shown] = [await prisma.notification.count({ where: { recipientId: job.owner.id } }), (await get(job.owner, '/notifications')).body.data.notifications.length];
    expect(shown).toBe(stored);
    expect(stored).toBeGreaterThanOrEqual(6);
  });

  test('NF-05 (REL-9): publishing, bidding, booking and tracking work with file storage blocked, and the photo is accepted once it is back', async () => {
    const real = fs.promises.writeFile;
    const job = await wholeJob('n05s', {
      beforePod: async (j) => {
        fs.promises.writeFile = async () => { throw Object.assign(new Error('EIO: i/o error, write C:\\uploads\\pod'), { code: 'EIO' }); };
        try {
          const failed = await podUpload(j);
          expect(failed.status).toBe(500);
          expect(failed.text).not.toMatch(/EIO|uploads/);
          expect(await prisma.proofOfDelivery.count({ where: { shipmentId: j.shipmentId } })).toBe(0);
          const other = await newShipment(j.owner);
          const b = await bid(verifiedDriverWithoutFiles, other);
          expect(b.status).toBe(201);
          expect((await accept(j.owner, other, b.body.data)).status).toBe(200);
          const trip = await prisma.trip.findUnique({ where: { shipmentId: other } });
          const spare = verifiedDriverWithoutFiles;
          expect((await setStatus(spare, trip.id, 'REACHED_PICKUP')).status).toBe(200);
          await report(socket(), spare, trip.id);
          expect(await prisma.tripPosition.count({ where: { tripId: trip.id } })).toBe(1);
        } finally {
          fs.promises.writeFile = real;
        }
      },
    });
    expect(await prisma.proofOfDelivery.count({ where: { shipmentId: job.shipmentId } })).toBe(1);
  });
  let verifiedDriverWithoutFiles;
  beforeAll(async () => {
    verifiedDriverWithoutFiles = await verifiedDriver('n05x'); // registered before storage is blocked
  });
});

test('NF-13 (PER-7): every report is produced within 10 seconds at 10,000 records', async () => {
  const [owner, driver] = [await register('CARGO_OWNER', 'n13'), await verifiedDriver('n13d')];
  const N = 10000;
  const id = (kind, i) => `${kind}-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const at = (i) => new Date(Date.now() - i * 3600000);
  const list = (fn) => Array.from({ length: N }, (_, i) => fn(i));
  const base = { ...shipmentBody(), expectedDeliveryDate: new Date(), cargoOwnerId: owner.id, distanceKm: 380, durationMinutes: 400, status: 'COMPLETED' };
  const chunks = async (model, rows) => { for (let i = 0; i < N; i += 2000) await model.createMany({ data: rows.slice(i, i + 2000) }); };
  try {
    await chunks(prisma.shipment, list((i) => ({ ...base, id: id('10000000', i), shipmentNumber: `SH-N13-${i}`, completedAt: at(i) })));
    await chunks(prisma.trip, list((i) => ({ id: id('20000000', i), shipmentId: id('10000000', i), driverId: driver.id, vehicleId: driver.vehicle.id, agreedFare: 40000, startedAt: at(i + 1), completedAt: at(i), loadedDistanceKm: 380 })));
    await chunks(prisma.paymentRecord, list((i) => ({ shipmentId: id('10000000', i), cargoOwnerId: owner.id, driverId: driver.id, payeeId: driver.id, agreedFare: 40000, amountReceived: 40000, status: 'PAID' })));
    const slow = [];
    for (const p of ['platform-summary', 'verifications', 'route-demand', 'empty-running', 'payments', 'export?reportType=shipments']) {
      const start = Date.now();
      const res = await get(admin, `/analytics/${p}`);
      const ms = Date.now() - start;
      process.stderr.write(`NF-13 ${p}: ${ms} ms\n`);
      expect(res.status).toBe(200);
      if (ms > 10000) slow.push([p, ms]);
      if (p.startsWith('export')) expect(res.text.split('\n').filter((l) => l.startsWith('"SH-')).length).toBe(N);
      if (p === 'empty-running') expect(res.body.data.totalCompletedTrips).toBeGreaterThanOrEqual(N);
    }
    expect(slow).toEqual([]);
  } finally {
    const mine = { shipmentId: { startsWith: '10000000-0000-4000' } };
    await prisma.paymentRecord.deleteMany({ where: mine });
    await prisma.trip.deleteMany({ where: mine });
    await prisma.shipment.deleteMany({ where: { id: { startsWith: '10000000-0000-4000' } } });
  }
});

test('FR-CO-5: after shipments with later numbers are imported, the next publications still get unique, higher numbers', async () => {
  const owner = await register('CARGO_OWNER', 'num');
  const first = await shipmentRow(await newShipment(owner));
  const [year, last] = [first.shipmentNumber.slice(0, 8), Number(first.shipmentNumber.slice(8))];
  await prisma.shipment.update({ where: { id: first.id }, data: { shipmentNumber: `${year}${last + 1}` } });
  const next = await shipmentRow(await newShipment(owner));
  const after = await shipmentRow(await newShipment(owner));
  expect([next.shipmentNumber, after.shipmentNumber]).toEqual([`${year}${last + 2}`, `${year}${last + 3}`]);
});

// Parts of planned tests that earlier suites left unasserted
const pay = (user, job, body) => post(user, `/payments/${job.payment.id}/status`, body);
const audit = (targetId, action) => prisma.adminAuditLog.findMany({ where: { targetId, ...(action ? { action } : {}) }, orderBy: { timestamp: 'asc' } });

test('UT-09: a partial payment of 0 or of the fare plus 1 is refused and half the fare is accepted (BR-24)', async () => {
  const job = await bookedJob();
  for (const amountReceived of [0, 40001, 40000]) expect((await pay(job.driver, job, { status: 'PARTIAL', amountReceived })).status).toBe(400);
  expect((await pay(job.driver, job, { status: 'PARTIAL', amountReceived: 20000 })).status).toBe(200);
  expect(await prisma.paymentRecord.findUnique({ where: { id: job.payment.id } })).toMatchObject({ status: 'PARTIAL', amountReceived: 20000 });
});

test('UT-13: ratings of 5 and 4 give the driver an average of 4.5 and a count of 2', async () => {
  const first = await bookedJob();
  const rate = async (job, score) => {
    await deliver(job);
    expect((await confirm(job.owner, job.shipmentId)).status).toBe(200);
    expect((await post(job.owner, '/ratings', { shipmentId: job.shipmentId, score })).status).toBeLessThan(300);
  };
  await rate(first, 5);
  const shipmentId = await newShipment(first.owner);
  expect((await accept(first.owner, shipmentId, (await bid(first.driver, shipmentId)).body.data)).status).toBe(200);
  await rate({ ...first, shipmentId, trip: await prisma.trip.findUnique({ where: { shipmentId } }) }, 4);
  expect(await prisma.user.findUnique({ where: { id: first.driver.id } })).toMatchObject({ avgRating: 4.5, totalRatings: 2 });
});

test('FT-03: five wrong passwords lock the account for 30 minutes, and the right password works afterwards', async () => {
  const user = await register('CARGO_OWNER', 'ft03');
  const login = (password) => request(app).post(`${API}/auth/login`).send({ identifier: user.body.email, password, role: 'CARGO_OWNER' });
  for (let i = 0; i < 5; i += 1) await login('Wrong@Pass2026');
  const { lockoutUntil } = await prisma.user.findUnique({ where: { id: user.id } });
  expect(Math.abs(lockoutUntil - Date.now() - 30 * 60000)).toBeLessThan(10000);
  const minutesLater = (m) => prisma.user.update({ where: { id: user.id }, data: { lockoutUntil: new Date(lockoutUntil - m * 60000) } });
  await minutesLater(29);
  expect((await login(user.body.password)).status).not.toBe(200);
  await minutesLater(31);
  expect((await login(user.body.password)).status).toBe(200);
});

test('FT-23: Partial then Paid is kept in the history with who and how much, and the cargo owner is told each time', async () => {
  const job = await bookedJob();
  expect((await pay(job.driver, job, { status: 'PARTIAL', amountReceived: 10000 })).status).toBe(200);
  expect((await pay(job.driver, job, { status: 'PAID' })).status).toBe(200);
  const logs = await prisma.paymentStatusLog.findMany({ where: { paymentRecordId: job.payment.id, previousStatus: { not: 'PAID' }, amountReceived: { gt: 0 } }, orderBy: { timestamp: 'asc' } });
  expect(logs.map((l) => [l.previousStatus, l.newStatus, l.amountReceived, l.changedById])).toEqual([
    ['PENDING', 'PARTIAL', 10000, job.driver.id], ['PARTIAL', 'PAID', 40000, job.driver.id],
  ]);
  expect(await told(job.owner, job.shipmentId, 'PAYMENT_STATUS_CHANGED')).toHaveLength(2);
});

test('FT-24, IT-09: a corrected fare is audited with the administrator, both states and the reason, and the record is released', async () => {
  const job = await bookedJob();
  expect((await post(job.owner, `/payments/${job.payment.id}/dispute`, { description: 'The agreed fare was lower' })).status).toBeLessThan(300);
  expect((await pay(job.driver, job, { status: 'PAID' })).status).toBe(423);
  const complaint = await prisma.complaint.findFirst({ where: { shipmentId: job.shipmentId } });
  const adminRemarks = 'Both parties confirmed the lower fare';
  expect((await post(admin, `/admin/complaints/${complaint.id}/resolve`, { decision: 'RESOLVED', adminRemarks, adjustedFare: 38000 })).status).toBe(200);
  const entries = await audit(job.payment.id, 'RESOLVE_PAYMENT_DISPUTE');
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ adminId: admin.id, reason: adminRemarks });
  expect(JSON.stringify(entries[0])).toMatch(/40000.*38000|38000.*40000/);
  expect((await pay(job.driver, job, { status: 'PAID' })).status).toBe(200);
  expect(await prisma.paymentRecord.findUnique({ where: { id: job.payment.id } })).toMatchObject({ isFrozen: false, status: 'PAID', amountReceived: 38000 });
});

test('FT-28: Under Review and Resolved each reach both parties and each leave an audit entry', async () => {
  const job = await bookedJob();
  await deliver(job);
  const { id } = (await post(job.owner, '/complaints', { shipmentId: job.shipmentId, category: 'DELAY', description: 'Cargo arrived late' })).body.data;
  const decide = (body) => post(admin, `/admin/complaints/${id}/resolve`, body);
  const count = async () => [(await told(job.owner, job.shipmentId, 'COMPLAINT_STATUS_CHANGED')).length, (await told(job.driver, job.shipmentId, 'COMPLAINT_STATUS_CHANGED')).length];
  const before = await count();
  expect((await decide({ decision: 'UNDER_REVIEW' })).status).toBe(200);
  expect(await count()).toEqual(before.map((n) => n + 1));
  expect((await decide({ decision: 'RESOLVED' })).status).toBe(422);
  expect((await decide({ decision: 'RESOLVED', adminRemarks: 'The driver explained the delay' })).status).toBe(200);
  expect(await count()).toEqual(before.map((n) => n + 2));
  expect((await audit(id)).map((a) => [a.action, a.adminId])).toEqual([['COMPLAINT_UNDER_REVIEW', admin.id], ['COMPLAINT_RESOLVED', admin.id]]);
});

test('BRT-11 (rule R8): a cargo owner who gives no reason cannot cancel a Pending or a Booked shipment', async () => {
  const job = await bookedJob();
  for (const [id, status] of [[await newShipment(job.owner), 'PENDING'], [job.shipmentId, 'BOOKED']]) {
    for (const body of [{}, { reason: '' }]) expect((await put(job.owner, `/shipments/${id}/cancel`, body)).status).toBe(422);
    expect((await shipmentRow(id)).status).toBe(status);
  }
});

test('FR-DR-3: a load published a moment ago is in the matched list even when more than 100 equal loads are open', async () => {
  const owner = await register('CARGO_OWNER', 'many');
  const driver = await verifiedDriver('manyd');
  const loads = Array.from({ length: 130 }, (_, i) => ({
    ...shipmentBody(), expectedDeliveryDate: new Date(Date.now() + 48 * 3600000), id: `30000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    distanceKm: 380, durationMinutes: 400, shipmentNumber: `SH-MANY-${i}`, cargoOwnerId: owner.id, status: 'PENDING', createdAt: new Date(Date.now() - (i + 1) * 60000),
  }));
  try {
    await prisma.shipment.createMany({ data: loads });
    const id = await newShipment(owner);
    const { matchScore, deadheadKm } = await prisma.recommendationLog.findFirst({ where: { candidateId: driver.id, shipmentId: id } });
    await prisma.recommendationLog.createMany({ data: loads.map((l) => ({ shipmentId: l.id, candidateId: driver.id, matchScore, deadheadKm, matchReasons: [], isReturnLoad: false })) });
    const list = await matched(driver);
    expect(list).toHaveLength(100);
    expect(list.map((s) => s.id)).toContain(id);
  } finally {
    await prisma.shipment.deleteMany({ where: { shipmentNumber: { startsWith: 'SH-MANY-' } } });
  }
});
