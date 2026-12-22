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

describe('MOD-6 Payment Record Management', () => {
  const record = (user, id, body) => request(app).post(`${API}/payments/${id}/status`).set(auth(user.token)).send(body);
  const detail = (token, id) => request(app).get(`${API}/payments/${id}`).set(auth(token));

  test('FR-PM-2, FR-PM-3: partial instalments grow a running total; the dated history is shown with the record', async () => {
    const job = await bookedJob();
    const id = job.payment.id;
    expect((await record(job.driver, id, { status: 'PARTIAL', amountReceived: 10000 })).status).toBe(200);
    expect((await record(job.driver, id, { status: 'PARTIAL', amountReceived: 25000 })).status).toBe(200);
    expect((await record(job.driver, id, { status: 'PAID' })).status).toBe(200);
    expect((await record(job.owner, id, { status: 'PAID' })).status).toBe(403);

    const res = await detail(job.owner.token, id);
    expect(res.status).toBe(200);
    expect(res.body.data.statusLogs.map((l) => [l.newStatus, l.amountReceived])).toEqual([
      ['PARTIAL', 10000],
      ['PARTIAL', 25000],
      ['PAID', job.bid.proposedFare],
    ]);
    expect(res.body.data.shipment.pickupAddress).toBeTruthy();
    expect('completedAt' in res.body.data.shipment).toBe(true);
    expect(res.body.data.dispute).toBeNull();
  });

  test('FR-PM-7: both parties see the dispute status as it moves from Pending to Resolved', async () => {
    const job = await bookedJob();
    const id = job.payment.id;
    const raised = await request(app).post(`${API}/payments/${id}/dispute`).set(auth(job.owner.token)).send({ description: 'Fare recorded wrongly' });
    expect(raised.status).toBe(201);

    const list = await request(app).get(`${API}/payments`).set(auth(job.driver.token));
    const mine = list.body.data.find((r) => r.id === id);
    expect(mine.dispute.status).toBe('PENDING');
    expect(mine.dispute.referenceCode).toBe(raised.body.data.referenceCode);

    const resolved = await request(app)
      .post(`${API}/admin/complaints/${mine.dispute.id}/resolve`)
      .set(auth(ctx.adminToken))
      .send({ decision: 'RESOLVED', adminRemarks: 'Fare confirmed as agreed' });
    expect(resolved.status).toBe(200);
    const after = await detail(job.owner.token, id);
    expect(after.body.data.dispute.status).toBe('RESOLVED');
    expect(after.body.data.dispute.adminRemarks).toBe('Fare confirmed as agreed');
    expect(after.body.data.isFrozen).toBe(false);
  });

  test('FR-PM-8: payment records and settled amounts are reported to administrators only', async () => {
    const job = await bookedJob();
    const res = await request(app).get(`${API}/analytics/payments?from=${today()}`).set(auth(ctx.adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.recordCount).toBeGreaterThanOrEqual(1);
    expect(res.body.data.agreedFarePKR).toBeGreaterThanOrEqual(job.bid.proposedFare);
    expect(Object.keys(res.body.data.byStatus)).toEqual(['PENDING', 'PARTIAL', 'PAID']);
    expect((await request(app).get(`${API}/analytics/payments`).set(auth(job.owner.token))).status).toBe(403);
  });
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
