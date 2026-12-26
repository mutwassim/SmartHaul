/**
 * SRS completion suite: the requirements finished to bring MOD-4, MOD-5, MOD-6, MOD-9 and MOD-10 to 100%.
 * Real Express app, real PostgreSQL database (same set-up as the other SRS suites).
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const { ctx, app, prisma, request, API, auth, register, newShipment, bookedJob, deliver, confirm, verify, giveVehicle, verifiedDriver } = require('./srsHelpers');

const today = () => new Date().toISOString().slice(0, 10);
const { PNG } = require('./srsHelpers');
const { encrypt } = require('../../src/services/encryption.service');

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

describe('MOD-4 Admin Web Application', () => {
  const adminGet = (path) => request(app).get(`${API}${path}`).set(auth(ctx.adminToken));
  const decide = (id, body) => request(app).post(`${API}/admin/complaints/${id}/resolve`).set(auth(ctx.adminToken)).send(body);
  const complain = (job) =>
    request(app).post(`${API}/complaints`).set(auth(job.owner.token))
      .field('shipmentId', job.shipmentId).field('category', 'DELAY').field('description', 'Truck arrived a day late')
      .attach('attachments', PNG, 'evidence.png');

  test('FR-AD-10: Pending to Under Review without remarks, then Resolved with remarks; a closed complaint is final', async () => {
    const job = await bookedJob();
    const id = (await complain(job)).body.data.id;
    const review = await decide(id, { decision: 'UNDER_REVIEW' });
    expect(review.status).toBe(200);
    expect((await prisma.complaint.findUnique({ where: { id } })).status).toBe('UNDER_REVIEW');
    expect(await prisma.notification.count({ where: { recipientId: job.owner.id, type: 'COMPLAINT_STATUS_CHANGED' } })).toBeGreaterThanOrEqual(1);
    expect((await decide(id, { decision: 'UNDER_REVIEW' })).status).toBe(409);
    expect((await decide(id, { decision: 'RESOLVED' })).status).toBe(422);
    expect((await decide(id, { decision: 'RESOLVED', adminRemarks: 'Delay confirmed with the driver' })).status).toBe(200);
    expect((await decide(id, { decision: 'REJECTED', adminRemarks: 'Second decision' })).status).toBe(409);
  });

  test('FR-AD-9: administrators see complaint attachments through signed links', async () => {
    const job = await bookedJob();
    const made = await complain(job);
    const list = await adminGet('/admin/complaints?limit=100');
    const mine = list.body.data.find((c) => c.id === made.body.data.id);
    expect(mine.signedAttachmentUrls).toHaveLength(1);
    const file = await request(app).get(mine.signedAttachmentUrls[0]);
    expect(file.status).toBe(200);
  });

  test('FR-AD-8: exceptions show delayed and cancelled shipments with their reasons, over a chosen window', async () => {
    const delayed = await bookedJob();
    await prisma.shipment.update({ where: { id: delayed.shipmentId }, data: { expectedDeliveryDate: new Date(Date.now() - 86400000) } });
    const owner = await register('CARGO_OWNER', 'ad8o');
    const cancelled = await newShipment(owner);
    expect((await request(app).put(`${API}/shipments/${cancelled}/cancel`).set(auth(owner.token)).send({ reason: 'No longer needed' })).status).toBe(200);
    // Cancelled about three months ago
    await prisma.$executeRaw`UPDATE "Shipment" SET "updatedAt" = NOW() - INTERVAL '90 days' WHERE id = ${cancelled}`;

    const recent = await adminGet('/admin/shipments/exceptional');
    expect(recent.status).toBe(200);
    expect(recent.body.data.find((s) => s.id === delayed.shipmentId).exceptionReasons).toContain('DELAYED');
    expect(recent.body.data.find((s) => s.id === cancelled)).toBeUndefined(); // default window is 30 days

    const longer = await adminGet('/admin/shipments/exceptional?cancelledWithin=6&unit=months');
    expect(longer.body.data.find((s) => s.id === cancelled).exceptionReasons).toEqual(['CANCELLED']);
    expect((await adminGet('/admin/shipments/exceptional?cancelledWithin=1&unit=years')).body.data.some((s) => s.id === cancelled)).toBe(true);
    expect((await adminGet('/admin/shipments/exceptional?cancelledWithin=1&unit=weeks')).status).toBe(400);
  });

  test('FR-AD-6: shipments filtered by date range, regions and parties', async () => {
    const job = await bookedJob();
    const name = encodeURIComponent(job.owner.body.name);
    const hit = await adminGet(`/admin/shipments?limit=100&from=${today()}&pickup=Thokar&dropoff=Islamabad&party=${name}`);
    expect(hit.status).toBe(200);
    expect(hit.body.data.map((s) => s.id)).toContain(job.shipmentId);
    const byDriver = await adminGet(`/admin/shipments?limit=100&party=${encodeURIComponent(job.driver.body.phone)}`);
    expect(byDriver.body.data.map((s) => s.id)).toContain(job.shipmentId);
    expect((await adminGet(`/admin/shipments?limit=100&to=2000-01-01`)).body.data).toEqual([]);
    expect((await adminGet(`/admin/shipments?dropoff=Karachi&party=${name}`)).body.data).toEqual([]);
  });

  test('FR-AD-7: the shipment record shows complaints, and the message thread opens to administrators only during a complaint', async () => {
    const job = await bookedJob();
    await request(app).post(`${API}/messages/shipment/${job.shipmentId}`).set(auth(job.owner.token)).send({ content: 'Please call before pickup' });
    expect((await adminGet(`/messages/shipment/${job.shipmentId}`)).status).toBe(403);
    await complain(job);
    const detail = await adminGet(`/shipments/${job.shipmentId}`);
    expect(detail.body.data.complaints).toHaveLength(1);
    expect(detail.body.data.paymentRecord).toBeTruthy();
    const thread = await adminGet(`/messages/shipment/${job.shipmentId}`);
    expect(thread.status).toBe(200);
    expect(thread.body.data[0].content).toBe('Please call before pickup');
  });

  test('FR-AD-5: the user list shows a trip in progress before suspension', async () => {
    const job = await bookedJob();
    const res = await adminGet(`/admin/users?limit=100&search=${encodeURIComponent(job.driver.body.email)}`);
    expect(res.body.data[0].activeTripShipment).toMatch(/^SH-/);
  });

  test('FR-AD-11: administrators see every payment record with its dispute status', async () => {
    const job = await bookedJob();
    await request(app).post(`${API}/payments/${job.payment.id}/dispute`).set(auth(job.owner.token)).send({ description: 'Disagree on fare' });
    const res = await adminGet('/payments?limit=100');
    const rec = res.body.data.find((r) => r.id === job.payment.id);
    expect(rec.isFrozen).toBe(true);
    expect(rec.dispute.status).toBe('PENDING');
  });

  test('FR-AD-12: the summary counts users by role and status and shipments by status, matching the database', async () => {
    const res = await adminGet('/analytics/platform-summary');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.users.byRoleAndStatus.DRIVER.VERIFIED).toBe(await prisma.user.count({ where: { role: 'DRIVER', accountStatus: 'VERIFIED' } }));
    expect(d.shipments.byStatus.PENDING).toBe(await prisma.shipment.count({ where: { status: 'PENDING', isDraft: false } }));
  });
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

describe('MOD-5 Recommendation and Matching', () => {
  const rowFor = (shipmentId, userId) => prisma.recommendationLog.findFirst({ where: { shipmentId, candidateId: userId } });
  const setAccepting = (d, accepting) => request(app).put(`${API}/driver/availability`).set(auth(d.token)).send({ accepting });

  test('FR-RM-11: switching Accepting bids on and off re-evaluates open shipments without re-publishing them', async () => {
    const owner = await register('CARGO_OWNER', 'rm11o');
    const driver = await verifiedDriver('rm11d');
    expect((await setAccepting(driver, false)).status).toBe(200);
    const id = await newShipment(owner);
    expect(await rowFor(id, driver.id)).toBeNull();

    expect((await setAccepting(driver, true)).status).toBe(200);
    expect(await rowFor(id, driver.id)).not.toBeNull();
    const notes = await prisma.notification.count({ where: { recipientId: driver.id, relatedShipmentId: id, type: 'NEW_MATCHING_SHIPMENT' } });
    expect(notes).toBe(0); // the driver flipped the switch while looking at the list, so no message

    expect((await setAccepting(driver, false)).status).toBe(200);
    expect(await rowFor(id, driver.id)).toBeNull();
  });

  test('FR-RM-11: an account verified after publication is matched to the open shipment', async () => {
    const owner = await register('CARGO_OWNER', 'rm11vo');
    const driver = await register('DRIVER', 'rm11vd');
    await giveVehicle(driver.id);
    await prisma.user.update({ where: { id: driver.id }, data: { isAcceptingBids: true } });
    const id = await newShipment(owner);
    expect(await rowFor(id, driver.id)).toBeNull(); // still Pending verification

    await verify(driver);
    expect(await rowFor(id, driver.id)).not.toBeNull();
  });

  test('FR-RM-3: an owner-driver already committed to a booking is not recommended with another vehicle', async () => {
    const job = await bookedJob();
    await giveVehicle(job.driver.id); // a second, Available vehicle
    const owner = await register('CARGO_OWNER', 'rm3o');
    // Far from the booked route, so it cannot be offered as a shared load either
    const id = await newShipment(owner, {
      pickupAddress: 'Saddar, Karachi', pickupLat: 24.86, pickupLng: 67.01,
      dropoffAddress: 'Jinnah Road, Quetta', dropoffLat: 30.19, dropoffLng: 67.0,
    });
    expect(await rowFor(id, job.driver.id)).toBeNull();
  });

  test('FR-RM-8: the matched list carries the empty distance to the pickup used to break ties', async () => {
    const owner = await register('CARGO_OWNER', 'rm8o');
    const driver = await verifiedDriver('rm8d');
    expect((await request(app).post(`${API}/driver/location`).set(auth(driver.token)).send({ latitude: 31.5, longitude: 74.3 })).status).toBe(200);
    const id = await newShipment(owner);
    const stored = await rowFor(id, driver.id);
    expect(typeof stored.deadheadKm).toBe('number');
    const feed = await request(app).get(`${API}/driver/matched-shipments`).set(auth(driver.token));
    const mine = feed.body.data.find((s) => s.id === id);
    expect(mine.recommendation.deadheadKm).toBe(stored.deadheadKm);
  });

  test('FR-RM-9: a vehicle on an active shipment shows its remaining load capacity', async () => {
    const job = await bookedJob();
    // The shared helper stores a placeholder registration; the vehicle list decrypts it, so give this one a real value
    const enc = encrypt(`LEA-${Date.now() % 100000}`);
    await prisma.vehicle.update({
      where: { id: job.trip.vehicleId },
      data: { registrationNumberEncrypted: enc.encryptedData, registrationNumberIv: enc.iv, registrationNumberTag: enc.authTag },
    });
    const res = await request(app).get(`${API}/driver/vehicles`).set(auth(job.driver.token));
    expect(res.status).toBe(200);
    const v = res.body.data.find((x) => x.id === job.trip.vehicleId);
    expect(v.remainingCapacity).toBe(v.ratedCapacity - 2.5);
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

describe('M1 and M2 completion', () => {
  test('FR-CO-1: the cargo owner updates their email; a duplicate in the role or a bad format is refused', async () => {
    const owner = await register('CARGO_OWNER', 'co1');
    const other = await register('CARGO_OWNER', 'co1b');
    const email = `srs_co1_new_${Date.now()}@haul.pk`;
    const currentPassword = owner.body.password;
    const { codeFor } = require('../mailFixture');
    await request(app).put(`${API}/users/me`).set(auth(owner.token)).send({ email, currentPassword }).expect(403);
    const emailCode = await codeFor(email, 'Change email');
    const ok = await request(app).put(`${API}/users/me`).set(auth(owner.token)).send({ currentPassword, emailCode, email: email.toUpperCase(), businessAddress: 'Plot 4, Sundar Estate, Lahore' });
    expect(ok.status).toBe(200);
    const me = await request(app).get(`${API}/users/me`).set(auth(owner.token));
    expect(me.body.data.email).toBe(email);
    expect(me.body.data.businessAddress).toBe('Plot 4, Sundar Estate, Lahore');
    const dup = await request(app).put(`${API}/users/me`).set(auth(owner.token)).send({ currentPassword, email: other.body.email });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    expect((await request(app).put(`${API}/users/me`).set(auth(owner.token)).send({ email: 'not-an-email' })).status).toBe(422);
  });

  test('FR-CO-18: history filters by Active (Booked to Delivered) and shows the selected carrier', async () => {
    const job = await bookedJob();
    const pending = await newShipment(job.owner);
    const active = await request(app).get(`${API}/shipments?status=ACTIVE&limit=50`).set(auth(job.owner.token));
    expect(active.status).toBe(200);
    const ids = active.body.data.map((s) => s.id);
    expect(ids).toContain(job.shipmentId);
    expect(ids).not.toContain(pending);
    const booked = active.body.data.find((s) => s.id === job.shipmentId);
    expect(booked.carrier).toEqual({ type: 'DRIVER', name: job.driver.body.name });
    expect(booked.paymentRecord.status).toBe('PENDING');
    const onlyPending = await request(app).get(`${API}/shipments?status=PENDING&limit=50`).set(auth(job.owner.token));
    expect(onlyPending.body.data.map((s) => s.id)).toEqual([pending]);
    expect((await request(app).get(`${API}/shipments?status=SOMETHING`).set(auth(job.owner.token))).status).toBe(400);
  });

  test('FR-DR-5, FR-RT-3: a matched driver opens the load with all eight details; others cannot', async () => {
    const owner = await register('CARGO_OWNER', 'dr5');
    const driver = await verifiedDriver('dr5d');
    const id = await newShipment(owner, { cargoDimensions: '4 x 2 x 2 m' });
    const res = await request(app).get(`${API}/driver/matched-shipments/${id}`).set(auth(driver.token));
    expect(res.status).toBe(200);
    const d = res.body.data;
    for (const key of ['pickupAddress', 'dropoffAddress', 'cargoType', 'cargoWeight', 'cargoDimensions', 'requiredVehicleType', 'expectedDeliveryDate', 'distanceKm']) {
      expect(d[key]).toBeDefined();
    }
    expect(d.cargoDimensions).toBe('4 x 2 x 2 m');
    expect(typeof d.isDistanceApproximate).toBe('boolean');
    expect('routePolyline' in d).toBe(true);

    // A driver whose truck cannot carry the load is not matched and cannot open it
    const small = await register('DRIVER', 'dr5s');
    await verify(small);
    await giveVehicle(small.id, { ratedCapacity: 1 });
    await prisma.user.update({ where: { id: small.id }, data: { isAcceptingBids: true } });
    expect((await request(app).get(`${API}/driver/matched-shipments/${id}`).set(auth(small.token))).status).toBe(404);

    // With Accepting bids off the load is not shown (FR-DR-19)
    await prisma.user.update({ where: { id: driver.id }, data: { isAcceptingBids: false } });
    expect((await request(app).get(`${API}/driver/matched-shipments/${id}`).set(auth(driver.token))).status).toBe(403);
  });

  test('FR-DR-16: earnings are the amounts recorded as received for trips completed in the period', async () => {
    const job = await bookedJob();
    await deliver(job);
    expect((await confirm(job.owner, job.shipmentId)).status).toBe(200);
    const paid = await request(app).post(`${API}/payments/${job.payment.id}/status`).set(auth(job.driver.token)).send({ status: 'PARTIAL', amountReceived: 15000 });
    expect(paid.status).toBe(200);

    const all = await request(app).get(`${API}/driver/earnings`).set(auth(job.driver.token));
    expect(all.status).toBe(200);
    expect(all.body.data.totalCompletedTrips).toBe(1);
    expect(all.body.data.totalEarningsPKR).toBe(15000);
    expect(all.body.data.pendingSettlementPKR).toBe(job.bid.proposedFare - 15000);

    const future = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const none = await request(app).get(`${API}/driver/earnings?from=${future}`).set(auth(job.driver.token));
    expect(none.body.data.totalCompletedTrips).toBe(0);
    expect(none.body.data.totalEarningsPKR).toBe(0);
    expect((await request(app).get(`${API}/driver/earnings?from=yesterday`).set(auth(job.driver.token))).status).toBe(400);
  });

  test('FR-NC-1: the welcome notification names the role and the remaining verification steps', async () => {
    const driver = await register('DRIVER', 'nc1');
    const note = await prisma.notification.findFirst({ where: { recipientId: driver.id, type: 'REGISTRATION_CONFIRMED' } });
    expect(note.message).toMatch(/driver account/);
    expect(note.message).toMatch(/upload/);
    expect(note.message).toMatch(/administrator/);
    const owner = await register('CARGO_OWNER', 'nc1o');
    const ownerNote = await prisma.notification.findFirst({ where: { recipientId: owner.id, type: 'REGISTRATION_CONFIRMED' } });
    expect(ownerNote.message).toMatch(/cargo owner account/);
  });
});
