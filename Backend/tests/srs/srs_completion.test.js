/**
 * SRS completion suite: the requirements finished to bring MOD-4, MOD-5, MOD-6, MOD-9 and MOD-10 to 100%.
 * Real Express app, real PostgreSQL database (same set-up as the other SRS suites).
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass };
});

const { ctx, app, prisma, request, API, auth, register, newShipment, bookedJob, deliver, confirm } = require('./srsHelpers');

const today = () => new Date().toISOString().slice(0, 10);

jest.setTimeout(120000);

const login = (user, role) =>
  request(app).post(`${API}/auth/login`).send({ identifier: user.body.email, password: user.body.password, role });

beforeAll(async () => {
  const res = await request(app).post(`${API}/auth/login`).send({ identifier: 'admin@smarthaul.pk', password: 'SmartHaul@Admin2026!', role: 'ADMIN' });
  ctx.adminToken = res.body.data.token;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('MOD-9 Analytics and Reporting', () => {
  test('FR-AR-3: corridor demand is counted over a selected period', async () => {
    const owner = await register('CARGO_OWNER', 'ar3o');
    await newShipment(owner);
    const corridor = 'Thokar Niaz Baig -> Islamabad';
    const now = await request(app).get(`${API}/analytics/route-demand?from=${today()}&to=${today()}`).set(auth(ctx.adminToken));
    expect(now.status).toBe(200);
    expect(now.body.data.find((r) => r.corridor === corridor).shipmentCount).toBeGreaterThanOrEqual(1);
    const past = await request(app).get(`${API}/analytics/route-demand?from=2000-01-01&to=2000-01-31`).set(auth(ctx.adminToken));
    expect(past.status).toBe(200);
    expect(past.body.data).toEqual([]);
    expect((await request(app).get(`${API}/analytics/route-demand?from=bad`).set(auth(ctx.adminToken))).status).toBe(400);
  });

  test('FR-AR-6: utilisation is reported for a period, per vehicle and per fleet', async () => {
    const job = await bookedJob();
    await deliver(job);
    expect((await confirm(job.owner, job.shipmentId)).status).toBe(200);

    const res = await request(app).get(`${API}/analytics/empty-running?from=${today()}`).set(auth(ctx.adminToken));
    expect(res.status).toBe(200);
    const vehicle = res.body.data.byVehicle.find((v) => v.vehicleId === job.trip.vehicleId);
    expect(vehicle.completedTrips).toBe(1);
    expect(vehicle.totalDistanceKm).toBeGreaterThanOrEqual(vehicle.loadedDistanceKm);
    const fleet = res.body.data.byFleet.find((f) => f.ownerId === job.driver.id);
    expect(fleet.vehicleCount).toBe(1);

    const past = await request(app).get(`${API}/analytics/empty-running?to=2000-01-31`).set(auth(ctx.adminToken));
    expect(past.body.data.totalCompletedTrips).toBe(0);
    expect(past.body.data.byVehicle).toEqual([]);
  });
});

describe('MOD-10 Security and Verification', () => {
  test('FR-SV-13: administrators can read login records, filtered; other roles cannot', async () => {
    const owner = await register('CARGO_OWNER', 'sv13o');
    expect((await login(owner, 'CARGO_OWNER')).status).toBe(200);

    const res = await request(app)
      .get(`${API}/admin/auth-logs?search=${encodeURIComponent(owner.body.email)}&action=LOGIN_SUCCESS`)
      .set(auth(ctx.adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.every((l) => l.action === 'LOGIN_SUCCESS' && l.identifier === owner.body.email)).toBe(true);
    expect(res.body.data[0].ipAddress).toBeTruthy();

    expect((await request(app).get(`${API}/admin/auth-logs?action=NOPE`).set(auth(ctx.adminToken))).status).toBe(400);
    expect((await request(app).get(`${API}/admin/auth-logs`).set(auth(owner.token))).status).toBe(403);
  });

  test('FR-SV-3: a weak password is refused and each unmet condition is named', async () => {
    const res = await request(app).post(`${API}/auth/register`).send({
      role: 'CARGO_OWNER', name: 'SRS sv3', email: `srs_sv3_${Date.now()}@haul.pk`, phone: '+923001112233', password: 'weakpass1',
    });
    expect(res.status).toBe(422);
    const messages = res.body.error.details.filter((d) => d.field === 'password').map((d) => d.message);
    expect(messages).toEqual(['Password must contain an uppercase letter', 'Password must contain a special character']);
  });

  test('FR-SV-7: a suspended user can view their own shipments, payments and complaints but cannot act', async () => {
    const owner = await register('CARGO_OWNER', 'sv7o');
    const shipmentId = await newShipment(owner);
    const susp = await request(app)
      .post(`${API}/admin/users/${owner.id}/status`)
      .set(auth(ctx.adminToken))
      .send({ status: 'SUSPENDED', reason: 'SRS completion suspension' });
    expect(susp.status).toBe(200);

    // Suspension ends every session (FR-AD-5); the user signs in again to see their history
    const again = await login(owner, 'CARGO_OWNER');
    expect(again.status).toBe(200);
    const token = again.body.data.token;

    const list = await request(app).get(`${API}/shipments`).set(auth(token));
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain(shipmentId);
    expect((await request(app).get(`${API}/shipments/${shipmentId}`).set(auth(token))).status).toBe(200);
    expect((await request(app).get(`${API}/payments`).set(auth(token))).status).toBe(200);
    expect((await request(app).get(`${API}/complaints`).set(auth(token))).status).toBe(200);

    const blocked = await request(app).put(`${API}/shipments/${shipmentId}/cancel`).set(auth(token)).send({ reason: 'Should be refused' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});
