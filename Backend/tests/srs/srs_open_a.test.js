/**
 * SRS Chapter 6 plan, tests that were still open, part A: access and matching (FT-05, FT-10), routing (FT-19, IT-06),
 * document links (IT-08), sessions (NF-11) and hostile input (NF-12). The plan ID comes first in every title.
 * Real Express app, real PostgreSQL database; the routing service is a local server that the test stops and starts.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const fs = require('fs');
const path = require('path');
const {
  app, prisma, request, API, auth, rnd, hoursAhead, register, uploadDoc, verifiedDriver, shipmentBody, newShipment, bid, accept,
  bookedJob, setStatus, deliver, confirm, admin, get, post, put, del, setup, teardown, park, sees, told, shipmentRow, setAccount,
  fleetWithDriver, osrm,
} = require('./highHelpers');
const { generateToken, verifyToken } = require('../../src/utils/token');
const { codeFor } = require('../mailFixture');

jest.setTimeout(180000);
beforeAll(setup);
afterAll(teardown);

const NONE = '00000000-0000-4000-8000-000000000000';

/** Every route the server answers, read from the routers themselves. */
function servedRoutes() {
  const source = fs.readFileSync(path.join(__dirname, '../../src/app.js'), 'utf8');
  const files = Object.fromEntries([...source.matchAll(/const (\w+) = require\('(\.\/modules\/[^']+)'\)/g)].map((m) => [m[1], m[2]]));
  const routes = [];
  for (const [, mount, name] of source.matchAll(/app\.use\(`\$\{API_PREFIX\}(\/\w+)`, (\w+)\)/g)) {
    const router = require(path.join(__dirname, '../../src', files[name]));
    for (const { route } of router.stack.filter((layer) => layer.route)) {
      for (const method of Object.keys(route.methods)) routes.push([method, mount + (route.path === '/' ? '' : route.path)]);
    }
  }
  return routes;
}

/** Who may call a route, written from the SRS (FR-SV-6 and the actor of each requirement), not read from the code. */
function allowedRoles(method, url) {
  const [C, D, F, A] = ['CARGO_OWNER', 'DRIVER', 'FLEET_OWNER', 'ADMIN'];
  const everyone = [C, D, F, A];
  if (url === '/storage/file') return 'SIGNED';
  if (url.startsWith('/auth')) return ['/auth/logout', '/auth/refresh'].includes(url) ? everyone : 'PUBLIC';
  if (url.startsWith('/admin')) return [A];
  if (url.startsWith('/fleet')) return [F];
  if (/^\/driver\/(matched-shipments|bids|penalties)/.test(url)) return [D, F];
  if (url.startsWith('/driver')) return [D];
  if (/^\/analytics\/(route-demand|empty-running)$/.test(url)) return [F, A];
  if (url.startsWith('/analytics')) return [A];
  if (url === '/shipments/preview-route' || (method === 'get' && url === '/shipments/:id')) return everyone; // the record itself is checked in the next test
  if (url.startsWith('/shipments')) return [C];
  return everyone;
}

describe('FT-05 Role-based access', () => {
  test('FT-05: every endpoint called without a session and from each of the four roles; only the permitted calls succeed', async () => {
    const users = {
      CARGO_OWNER: await register('CARGO_OWNER', 'f5c'),
      DRIVER: await verifiedDriver('f5d'),
      FLEET_OWNER: (await fleetWithDriver('f5f')).fleet,
      ADMIN: admin,
    };
    // fixture vehicles carry a placeholder instead of an encrypted number, so the lists that decrypt it get none here
    await prisma.vehicle.deleteMany({ where: { ownerId: { in: [users.DRIVER.id, users.FLEET_OWNER.id] } } });
    const rows = Object.fromEntries(await Promise.all(Object.entries(users).map(async ([role, u]) => [role, await prisma.user.findUnique({ where: { id: u.id } })])));
    const routes = servedRoutes();
    expect(routes.length).toBe(96);
    const wrong = [];
    let calls = 0;
    for (const [method, url] of routes) {
      const allowed = allowedRoles(method, url);
      const target = API + url.replace(/:\w+/g, NONE);
      const plain = await request(app)[method](target).send({});
      calls += 1;
      const code = plain.body?.error?.code;
      if (allowed === 'PUBLIC' ? code === 'AUTH_TOKEN_MISSING' : allowed === 'SIGNED' ? plain.status !== 403 : plain.status !== 401) {
        wrong.push(['no session', method, url, plain.status]);
      }
      if (!Array.isArray(allowed)) continue;
      for (const role of Object.keys(users)) {
        // its own session, because one of the calls signs the user out
        const token = generateToken(rows[role], { issuedAt: Math.floor(Date.now() / 1000) - (calls % 1000) });
        const res = await request(app)[method](target).set(auth(token)).send({});
        calls += 1;
        const refused = res.status === 401 || res.body?.error?.code === 'FORBIDDEN_ROLE';
        if (refused === allowed.includes(role) || (!allowed.includes(role) && res.status !== 403) || res.status >= 500) {
          wrong.push([role, method, url, res.status, res.body?.error?.code]);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(calls).toBeGreaterThan(440);
  });

  test('FT-05: another user\'s identifier gives nothing, for every kind of record', async () => {
    const job = await bookedJob();
    const { fleet } = await fleetWithDriver('f5s');
    const [owner, driver] = [await register('CARGO_OWNER', 'f5so'), await verifiedDriver('f5sd')];
    const place = (await post(job.owner, '/users/me/saved-locations', { label: 'Mill', address: 'Mill Road, Lahore', latitude: 31.5, longitude: 74.3 })).body.data;
    const complaint = (await post(job.owner, '/complaints', { shipmentId: job.shipmentId, category: 'DAMAGED_GOODS', description: 'Boxes are wet' })).body.data
      || (await prisma.complaint.findFirst({ where: { shipmentId: job.shipmentId } }));
    const note = (await prisma.notification.findFirst({ where: { recipientId: job.driver.id } }));
    const id = job.shipmentId;
    const attempts = [
      get(owner, `/shipments/${id}`), put(owner, `/shipments/${id}/cancel`, { reason: 'Not mine' }), post(owner, `/shipments/${id}/publish`), post(owner, `/shipments/${id}/repeat`),
      post(owner, `/shipments/${id}/confirm-delivery`), post(owner, `/shipments/${id}/no-show`, {}), accept(owner, id, job.bid),
      put(driver, `/driver/bids/${job.bid.id}`, { proposedFare: 1 }), del(driver, `/driver/bids/${job.bid.id}`),
      get(owner, `/payments/${job.payment.id}`), post(driver, `/payments/${job.payment.id}/status`, { status: 'PAID', amountReceived: 40000 }),
      post(owner, `/payments/${job.payment.id}/dispute`, { reason: 'Not mine', description: 'Not mine at all' }),
      get(owner, `/tracking/shipment/${id}`), get(driver, `/tracking/trip/${job.trip.id}/history`),
      get(owner, `/messages/shipment/${id}`), post(owner, `/messages/shipment/${id}`, { content: 'hello' }),
      setStatus(driver, job.trip.id, 'REACHED_PICKUP'), post(driver, `/driver/trips/${job.trip.id}/positions/batch-sync`, { positions: [{ latitude: 1, longitude: 1, accuracy: 1, timestamp: new Date().toISOString() }] }),
      post(driver, `/driver/trips/${job.trip.id}/status/batch-sync`, { statusUpdates: [{ status: 'REACHED_PICKUP', timestamp: new Date().toISOString() }] }),
      put(driver, `/driver/vehicles/${job.driver.vehicle.id}`, { model: 'Stolen' }), del(driver, `/driver/vehicles/${job.driver.vehicle.id}`),
      put(fleet, `/fleet/vehicles/${job.driver.vehicle.id}`, { model: 'Stolen' }), del(fleet, `/fleet/drivers/${job.driver.id}`),
      post(fleet, '/fleet/assign', { shipmentId: id, vehicleId: fleet.vehicle.id, driverId: driver.id }),
      post(owner, '/ratings', { shipmentId: id, score: 1 }), post(owner, '/complaints', { shipmentId: id, category: 'DAMAGED_GOODS', description: 'Not my load' }),
      ...(complaint ? [put(owner, `/complaints/${complaint.id}/withdraw`)] : []),
    ];
    const got = await Promise.all(attempts);
    expect(got.map((r, i) => [i, r.status]).filter(([, s]) => s < 400 || s >= 500)).toEqual([]);
    // these two answer 200 or 404 but must leave the other user's record alone
    await del(owner, `/users/me/saved-locations/${place.id}`);
    await put(owner, `/notifications/${note.id}/read`);
    expect(await prisma.savedLocation.count({ where: { id: place.id } })).toBe(1);
    expect((await prisma.notification.findUnique({ where: { id: note.id } })).isRead).toBe(note.isRead);
    expect((await shipmentRow(id)).status).toBe('BOOKED');
    expect(await prisma.paymentRecord.findUnique({ where: { id: job.payment.id } })).toMatchObject({ status: 'PENDING', amountReceived: 0 });
    expect((await prisma.vehicle.findUnique({ where: { id: job.driver.vehicle.id } })).model).toBe(job.driver.vehicle.model);
  });
});

test('FT-10: of mixed vehicles only the eligible ones see the load and are notified within 10 seconds, in ranked order', async () => {
  await park();
  const people = {};
  for (const k of ['near', 'rated', 'plain', 'suspended', 'maintenance', 'small', 'wrongBody', 'region']) people[k] = await verifiedDriver(`f10${k}`);
  const { fleet } = await fleetWithDriver('f10f');
  const user = (k, data) => prisma.user.update({ where: { id: people[k].id }, data });
  const vehicle = (k, data) => prisma.vehicle.update({ where: { id: people[k].vehicle.id }, data });
  await user('near', { lastLat: 31.47, lastLng: 74.24, lastLocationAt: new Date(), avgRating: 3 });
  await user('rated', { avgRating: 5 });
  await user('region', { serviceArea: ['Quetta', 'Gwadar'] });
  await prisma.user.update({ where: { id: fleet.id }, data: { completedTripsCount: 20 } });
  await setAccount(people.suspended, 'SUSPENDED');
  await vehicle('maintenance', { availabilityStatus: 'UNDER_MAINTENANCE' });
  await vehicle('small', { ratedCapacity: 1 });
  await vehicle('wrongBody', { vehicleType: 'DUMPER' });

  const start = Date.now();
  const id = await newShipment(await register('CARGO_OWNER', 'f10o'));
  const eligible = [people.near, people.rated, fleet, people.plain];
  for (const u of eligible) {
    expect(await sees(u, id)).toBe(true);
    expect(await told(u, id, 'NEW_MATCHING_SHIPMENT')).toHaveLength(1);
  }
  expect(Date.now() - start).toBeLessThan(10000);
  for (const k of ['maintenance', 'small', 'wrongBody', 'region']) {
    expect([k, await sees(people[k], id)]).toEqual([k, false]);
    expect([k, (await told(people[k], id)).length]).toEqual([k, 0]);
  }
  expect((await get(people.suspended, '/driver/matched-shipments')).status).toBe(401);
  expect(await told(people.suspended, id)).toHaveLength(0);
  // a vehicle booked by an earlier test may be suggested as an experimental shared load; it is not one of this test's
  const mine = [...Object.values(people), fleet].map((u) => u.id);
  const order = (await get(admin, `/admin/shipments/${id}/recommendations`)).body.data.recommendations.filter((r) => mine.includes(r.candidate.id));
  expect(order.map((r) => r.candidate.id)).toEqual(eligible.map((u) => u.id));
  expect(order.map((r) => r.score)).toEqual([...order.map((r) => r.score)].sort((a, b) => b - a));
});

describe('Routing service blocked and restored', () => {
  const ends = (({ pickupLat, pickupLng, dropoffLat, dropoffLng }) => ({ pickupLat, pickupLng, dropoffLat, dropoffLng }))(shipmentBody());

  test('FT-19: the preview gives route, distance and time; with routing blocked the values are approximate and the whole job still works', async () => {
    const owner = await register('CARGO_OWNER', 'f19');
    const driver = await verifiedDriver('f19d');
    const open = (await post(owner, '/shipments/preview-route', ends)).body.data;
    expect(open).toMatchObject({ isDistanceApproximate: false, distanceKm: expect.any(Number), durationMinutes: expect.any(Number), polyline: expect.any(String) });
    await osrm.stop();
    try {
      const blocked = (await post(owner, '/shipments/preview-route', ends)).body.data;
      expect(blocked).toMatchObject({ isDistanceApproximate: true, distanceKm: expect.any(Number), durationMinutes: expect.any(Number) });
      const shipmentId = await newShipment(owner);
      expect((await shipmentRow(shipmentId)).isDistanceApproximate).toBe(true);
      const b = (await bid(driver, shipmentId)).body.data;
      expect((await accept(owner, shipmentId, b)).status).toBe(200);
      const trip = await prisma.trip.findUnique({ where: { shipmentId } });
      await deliver({ driver, trip });
      expect((await confirm(owner, shipmentId)).status).toBe(200);
      expect((await shipmentRow(shipmentId)).status).toBe('COMPLETED');
    } finally {
      await osrm.start();
    }
  });

  test('IT-06: published while routing is blocked, the shipment has an approximate distance; after restore it has the road distance', async () => {
    const owner = await register('CARGO_OWNER', 'i06');
    await osrm.stop();
    const id = await newShipment(owner);
    const before = (await shipmentRow(id));
    await osrm.start();
    expect(before.isDistanceApproximate).toBe(true);
    const after = (await get(owner, `/shipments/${id}`)).body.data;
    expect(after.isDistanceApproximate).toBe(false);
    expect(after.distanceKm).not.toBe(before.distanceKm);
    expect(await shipmentRow(id)).toMatchObject({ isDistanceApproximate: false, distanceKm: after.distanceKm, routePolyline: 'stub_polyline' });
  });
});

test('IT-08: a document link opens at once and until 15 minutes have passed, then it is refused', async () => {
  const driver = await register('DRIVER', 'i08');
  await uploadDoc(driver.token);
  const link = (await get(admin, `/admin/verification/${driver.id}/documents`)).body.data.documents[0].signedUrl;
  const real = Date.now();
  const openAfter = async (seconds) => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(real + seconds * 1000);
    try {
      return await request(app).get(link);
    } finally {
      clock.mockRestore();
    }
  };
  expect((await openAfter(0)).status).toBe(200);
  expect((await openAfter(14 * 60 + 50)).status).toBe(200);
  const late = await openAfter(15 * 60 + 5);
  expect([late.status, late.body.error.code]).toEqual([403, 'SIGNED_URL_EXPIRED_OR_INVALID']);
});

describe('NF-11 Sessions', () => {
  const alive = async (token) => (await request(app).get(`${API}/users/me`).set(auth(token))).status;

  test('NF-11 (SEC-4): a token used again after logout, password change or suspension, or once it has expired, is refused', async () => {
    const signedOut = await register('CARGO_OWNER', 'n11a');
    expect(await alive(signedOut.token)).toBe(200);
    await post(signedOut, '/auth/logout');
    expect(await alive(signedOut.token)).toBe(401);

    const changed = await register('CARGO_OWNER', 'n11b');
    await request(app).post(`${API}/auth/password-recovery/request`).send({ identifier: changed.body.email, role: 'CARGO_OWNER' });
    const row = await prisma.user.findUnique({ where: { id: changed.id } });
    let token;
    for (const purpose of ['Password reset', 'Password recovery', 'Reset password']) token = token || (await codeFor(row.email, purpose).catch(() => null));
    expect(token).toBeTruthy();
    const reset = await request(app).post(`${API}/auth/password-recovery/reset`).send({ identifier: changed.body.email, role: 'CARGO_OWNER', token, newPassword: 'NewPass@2026!' });
    expect(reset.status).toBe(200);
    expect(await alive(changed.token)).toBe(401);

    const suspended = await register('CARGO_OWNER', 'n11c');
    await setAccount(suspended, 'SUSPENDED');
    expect(await alive(suspended.token)).toBe(401);

    const forged = suspended.token.replace(/\.[^.]+$/, '.AAAA');
    expect(await alive(forged)).toBe(401);
  });

  test('NF-11 (SEC-3): 30 idle minutes end an administrator session, 12 hours any other, and 30 days end an active one', async () => {
    const user = await prisma.user.findUnique({ where: { id: (await register('CARGO_OWNER', 'n11d')).id } });
    const boss = await prisma.user.findUnique({ where: { id: admin.id } });
    const now = Date.now();
    const at = (ms, fn) => {
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now + ms);
      try {
        return fn();
      } finally {
        clock.mockRestore();
      }
    };
    const MIN = 60 * 1000;
    const refusedAfter = (token, ms) => at(ms, () => { try { verifyToken(token); return false; } catch { return true; } });
    const [a, u] = [at(0, () => generateToken(boss)), at(0, () => generateToken(user))];
    expect([refusedAfter(a, 29 * MIN), refusedAfter(a, 31 * MIN)]).toEqual([false, true]);
    expect([refusedAfter(u, 11.9 * 60 * MIN), refusedAfter(u, 12.1 * 60 * MIN)]).toEqual([false, true]);
    const old = at(0, () => generateToken(user, { issuedAt: Math.floor(now / 1000) - 31 * 24 * 3600 }));
    expect(refusedAfter(old, 0)).toBe(true);
    expect(await alive(old)).toBe(401);
  });
});

describe('NF-12 Hostile input', () => {
  const STRINGS = ["' OR '1'='1", "'; DROP TABLE \"User\"; --", '1 UNION SELECT "tokenVersion" FROM "User"', '<script>alert(1)</script>', '${7*7}{{7*7}}', '../../../../etc/passwd', '\u0000', 'x\ud800', 'A'.repeat(20000)];
  const ODD = [{ $gt: '' }, ['x'], -1, 1e308, true, null];

  test('NF-12 (SEC-11, SEC-15): injection strings and wrong types in every field of every write route and filter never cause a server error or a leak', async () => {
    const job = await bookedJob();
    const { fleet } = await fleetWithDriver('n12');
    const o = job.owner;
    const d = job.driver;
    const writes = [
      [null, 'post', '/auth/login', { identifier: 'a@haul.pk', password: 'x', role: 'DRIVER' }],
      [null, 'post', '/auth/password-recovery/reset', { identifier: 'a@haul.pk', role: 'DRIVER', token: '123456', newPassword: 'NewPass@2026!' }],
      [null, 'post', '/auth/register', { role: 'CARGO_OWNER', name: 'Test Name', phone: `+92302${rnd()}`, email: 'n12@haul.pk', password: 'SrsPass@2026!', emailCode: '000000', businessName: 'x', cnicNumber: '37405-1234567-1' }],
      [o, 'put', '/users/me', { name: 'Fine Name', businessName: 'x', businessAddress: 'x', serviceArea: ['Lahore'], preferredLanguage: 'EN' }],
      [o, 'post', '/users/me/saved-locations', { label: 'x', address: 'Somewhere', latitude: 31, longitude: 74 }],
      [o, 'post', '/shipments', { ...shipmentBody({ isDraft: true }), pickupContactName: 'x', dropoffContactPhone: 'x', cargoDimensions: 'x' }],
      [o, 'post', '/shipments/preview-route', { pickupLat: 31, pickupLng: 74, dropoffLat: 33, dropoffLng: 73 }],
      [o, 'post', `/shipments/${job.shipmentId}/accept-bid`, { bidId: NONE, expectedFare: 1 }],
      [o, 'post', '/ratings', { shipmentId: job.shipmentId, score: 5, review: 'x' }],
      [o, 'post', '/complaints', { shipmentId: job.shipmentId, category: 'x', description: 'Long enough text' }],
      [o, 'post', `/messages/shipment/${job.shipmentId}`, { content: 'x' }],
      [o, 'post', '/notifications/device-token', { token: 'a'.repeat(30), platform: 'android' }],
      [d, 'post', '/driver/bids', { shipmentId: NONE, proposedFare: 1, estimatedDeliveryTime: hoursAhead(10), vehicleId: NONE }],
      [d, 'post', '/driver/location', { latitude: 1, longitude: 1 }],
      [d, 'post', '/driver/vehicles', { registrationNumber: 'x', vehicleType: 'DUMPER', ratedCapacity: 11, model: 'x', year: 2000 }],
      [d, 'post', `/driver/trips/${job.trip.id}/status`, { status: 'IN_TRANSIT', note: 'x', timestamp: new Date().toISOString() }],
      [d, 'post', `/payments/${job.payment.id}/status`, { status: 'PARTIAL', amountReceived: 1, note: 'x' }],
      [fleet, 'post', '/fleet/drivers', { driverId: NONE, phone: 'x' }],
      [fleet, 'post', '/fleet/assign', { shipmentId: NONE, vehicleId: NONE, driverId: NONE }],
      [admin, 'post', `/admin/users/${NONE}/status`, { status: 'SUSPENDED', reason: 'x' }],
      [admin, 'post', `/admin/verification/${NONE}/decision`, { decision: 'REJECTED', rejectionReason: 'x' }],
      [admin, 'post', `/admin/complaints/${NONE}/resolve`, { decision: 'RESOLVED', adminRemarks: 'x', adjustedFare: 1 }],
      [admin, 'post', '/admin/provision-account', { name: 'x', email: 'x', phone: 'x', password: 'x' }],
      [admin, 'post', '/admin/announcements', { title: 'x', message: 'x', targetRole: 'NOBODY' }],
    ];
    const filters = [
      [o, '/shipments', ['status', 'page', 'limit', 'search', 'from', 'to']], [admin, '/admin/users', ['role', 'status', 'search', 'page', 'limit']],
      [admin, '/admin/shipments', ['status', 'search', 'pickup', 'dropoff', 'party', 'from', 'to']], [admin, '/admin/auth-logs', ['action', 'role', 'search', 'from', 'to']],
      [admin, '/admin/audit-logs', ['action', 'search', 'page', 'from', 'to']], [admin, '/admin/complaints', ['status', 'category', 'page']],
      [admin, '/admin/shipments/exceptional', ['cancelledWithin', 'unit']], [admin, '/analytics/payments', ['from', 'to']], [admin, '/analytics/export', ['reportType']],
      [o, '/payments', ['status', 'page']], [d, '/driver/earnings', ['from', 'to', 'period']],
    ];
    const bad = [];
    let sent = 0;
    const check = (res, what) => {
      sent += 1;
      const text = res.text || '';
      if (res.status >= 500 || /passwordHash|prisma|PostgreSQL|node_modules|at \w+ \(|[A-Z]:\\/i.test(text)) bad.push([what, res.status, text.slice(0, 120)]);
    };
    const users = await prisma.user.count();
    const call = (u, method, url) => { const r = request(app)[method](API + url); return u ? r.set(auth(u.token)) : r; };
    for (const [user, method, url, body] of writes) {
      for (const field of Object.keys(body)) {
        await Promise.all([...STRINGS, ...ODD].map(async (v) => check(await call(user, method, url).send({ ...body, [field]: v }), `${method} ${url} ${field}=${JSON.stringify(v).slice(0, 20)}`)));
      }
    }
    for (const [user, url, names] of filters) {
      for (const n of names) {
        await Promise.all(STRINGS.map(async (v) => check(await call(user, 'get', url).query({ [n]: v.slice(0, 2000) }), `get ${url} ${n}=${JSON.stringify(v).slice(0, 20)}`)));
        check(await call(user, 'get', `${url}?${n}[a]=1&${n}[b]=2`), `get ${url} ${n}[]`);
      }
    }
    for (const id of STRINGS.slice(0, 6)) check(await call(o, 'get', `/shipments/${encodeURIComponent(id)}`), `get id ${id}`);
    expect(bad).toEqual([]);
    expect(sent).toBeGreaterThan(1000);
    expect(await prisma.user.count()).toBeGreaterThanOrEqual(users); // the tables are all still there
  });

  test('NF-12 (SEC-15): an unexpected fault shows a plain message and keeps the details in the server log only', async () => {
    const owner = await register('CARGO_OWNER', 'n12e');
    const broken = jest.spyOn(prisma.shipment, 'findMany').mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432 at C:\\app\\db.js'));
    const res = await get(owner, '/shipments');
    broken.mockRestore();
    expect(res.status).toBe(500);
    expect(res.text).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|db\.js|stack/);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(await prisma.errorLog.count({ where: { message: { contains: 'ECONNREFUSED 10.0.0.5' } } })).toBeGreaterThan(0);
  });
});

test('NF-12 (SEC-11): a list far longer than allowed is refused at once with a short answer, and a full batch is still checked', async () => {
  const job = await bookedJob();
  const send = (positions) => post(job.driver, `/driver/trips/${job.trip.id}/positions/batch-sync`, { positions });
  for (const list of [Array(100000).fill(0), Array(500).fill({})]) {
    const res = await send(list);
    expect(res.status).toBe(422);
    expect(res.text.length).toBeLessThan(10000);
  }
});
