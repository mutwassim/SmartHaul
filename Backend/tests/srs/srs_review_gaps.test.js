/**
 * Gaps found in the FYP 2 review: sessions, email codes, licence renewal, bidding switch, phone numbers,
 * account lock and no-show. Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const {
  ctx, app, prisma, request, API, auth, register, uploadDoc, verifiedDriver, shipmentBody, newShipment, bid, accept, bookedJob,
} = require('./srsHelpers');
const mail = require('../../src/services/email.service');
const { codeFor } = require('../mailFixture');
const { runDocumentExpiryCheck } = require('../../src/jobs/documentExpiry.job');

jest.setTimeout(120000);

const WEB = { 'X-Requested-With': 'SmartHaul' };
const decide = (user, body) => request(app).post(`${API}/admin/verification/${user.id}/decision`).set(auth(ctx.adminToken)).send(body);
const statusOf = async (user) => (await prisma.user.findUnique({ where: { id: user.id } })).accountStatus;
const inQueue = async (user) => {
  const res = await request(app).get(`${API}/admin/verification-queue?limit=100`).set(auth(ctx.adminToken));
  return res.body.data.some((u) => u.id === user.id);
};
const licences = (user) => prisma.verificationDocument.findMany({
  where: { userId: user.id, documentType: 'DRIVING_LICENCE' }, orderBy: { createdAt: 'asc' },
});

beforeAll(async () => {
  const res = await request(app).post(`${API}/auth/login`).send({ identifier: 'admin@smarthaul.pk', password: 'SmartHaul@Admin2026!', role: 'ADMIN' });
  ctx.adminToken = res.body.data.token;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Registration and sessions', () => {
  test('a browser registration sets the HttpOnly cookie and shows no token; the app still gets one', async () => {
    const mobile = await register('CARGO_OWNER', 'appreg');
    expect(mobile.token).toBeTruthy();

    const email = `srs_webreg_${Date.now()}@haul.pk`;
    await mail.issue('Registration', { email, role: 'CARGO_OWNER' });
    const browser = request.agent(app);
    const res = await browser.post(`${API}/auth/register`).set(WEB).send({
      ...mobile.body, email, phone: `+92301${Math.floor(1000000 + Math.random() * 8999999)}`, emailCode: await codeFor(email, 'Registration'),
    });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/^sh_session=.*HttpOnly/);
    expect((await browser.get(`${API}/users/me`).set(WEB)).body.data.email).toBe(email);
  });

  test('registration codes are refused for the administrator role', async () => {
    const res = await request(app).post(`${API}/auth/email-code`).send({ email: 'someone@example.org', role: 'ADMIN' });
    expect(res.status).toBe(422);
  });

  test('a refreshed token works for requests in progress, then stops; logout ends it at once', async () => {
    const user = await register('CARGO_OWNER', 'refresh');
    const me = (token) => request(app).get(`${API}/users/me`).set(auth(token)).then((r) => r.status);
    const fresh = (await request(app).post(`${API}/auth/refresh`).set(auth(user.token))).body.data.token;
    expect(await me(fresh)).toBe(200);
    expect(await me(user.token)).toBe(200);
    const { hashToken } = require('../../src/utils/token');
    if (fresh !== user.token) {
      await prisma.revokedToken.update({ where: { tokenHash: hashToken(user.token) }, data: { revokedAt: new Date(Date.now() - 1000) } });
      expect(await me(user.token)).toBe(401);
      expect(await me(fresh)).toBe(200);
    }
    await request(app).post(`${API}/auth/logout`).set(auth(fresh)).expect(200);
    expect(await me(fresh)).toBe(401);
  });

  test('a suspended user cannot extend a session', async () => {
    const user = await register('CARGO_OWNER', 'susp');
    await prisma.user.update({ where: { id: user.id }, data: { accountStatus: 'SUSPENDED' } });
    const res = await request(app).post(`${API}/auth/refresh`).set(auth(user.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  test('a locked account answers the same for a right and a wrong password (SEC-5)', async () => {
    const user = await register('CARGO_OWNER', 'lock');
    await prisma.user.update({ where: { id: user.id }, data: { lockoutUntil: new Date(Date.now() + 20 * 60 * 1000) } });
    const login = (password) => request(app).post(`${API}/auth/login`).send({ identifier: user.body.email, role: 'CARGO_OWNER', password });
    const right = await login(user.body.password);
    const wrong = await login('Wrong@12345');
    expect(right.status).toBe(423);
    expect(wrong.status).toBe(423);
    expect(wrong.body.error).toEqual(right.body.error);
  });
});

describe('Licence renewal (FR-SV-12)', () => {
  test('a licence needs its expiry date', async () => {
    const driver = await register('DRIVER', 'noexp');
    expect((await uploadDoc(driver.token, 'DRIVING_LICENCE', null)).status).toBe(422);
    expect((await uploadDoc(driver.token, 'DRIVING_LICENCE')).status).toBe(201);
  });

  test('renewing before expiry keeps the driver verified, and approval retires the old licence', async () => {
    const driver = await verifiedDriver('renew');
    expect((await uploadDoc(driver.token, 'DRIVING_LICENCE', '2098-01-01')).status).toBe(201);
    expect(await statusOf(driver)).toBe('VERIFIED');
    expect(await inQueue(driver)).toBe(true);

    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(200);
    expect((await licences(driver)).map((d) => d.verificationStatus)).toEqual(['REJECTED', 'APPROVED']);
    expect(await inQueue(driver)).toBe(false);
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(409);
  });

  test('a rejected renewal leaves the driver verified on the earlier licence', async () => {
    const driver = await verifiedDriver('badrenew');
    await uploadDoc(driver.token, 'DRIVING_LICENCE', '2098-01-01');
    expect((await decide(driver, { decision: 'REJECTED', rejectionReason: 'Blurry photo' })).status).toBe(200);
    expect(await statusOf(driver)).toBe('VERIFIED');
    expect((await licences(driver)).map((d) => d.verificationStatus)).toEqual(['APPROVED', 'REJECTED']);
  });

  test('after an expired licence is replaced, the daily check does not send the account back to Pending', async () => {
    const driver = await verifiedDriver('expired');
    const [old] = await licences(driver);
    await prisma.verificationDocument.update({ where: { id: old.id }, data: { expiryDate: new Date('2020-01-01') } });
    await runDocumentExpiryCheck();
    expect(await statusOf(driver)).toBe('PENDING');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(409); // nothing valid to approve yet

    await uploadDoc(driver.token, 'DRIVING_LICENCE');
    expect((await decide(driver, { decision: 'APPROVED' })).status).toBe(200);
    await runDocumentExpiryCheck();
    expect(await statusOf(driver)).toBe('VERIFIED');
  });

  test('a new kind of document from a verified driver still needs a review first', async () => {
    const driver = await verifiedDriver('newkind');
    await uploadDoc(driver.token, 'BUSINESS_REGISTRATION');
    expect(await statusOf(driver)).toBe('PENDING');
  });
});

describe('Bidding', () => {
  test('a driver with Accepting bids off cannot bid (FR-DR-19)', async () => {
    const owner = await register('CARGO_OWNER', 'offo');
    const driver = await verifiedDriver('offd');
    const id = await newShipment(owner);
    await prisma.user.update({ where: { id: driver.id }, data: { isAcceptingBids: false } });
    const refused = await bid(driver, id);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('NOT_ACCEPTING_BIDS');
    await prisma.user.update({ where: { id: driver.id }, data: { isAcceptingBids: true } });
    expect((await bid(driver, id)).status).toBe(201);
  });

  test('a driver under review can withdraw a bid but not place one', async () => {
    const owner = await register('CARGO_OWNER', 'wdo');
    const driver = await verifiedDriver('wdd');
    const b = (await bid(driver, await newShipment(owner))).body.data;
    await prisma.user.update({ where: { id: driver.id }, data: { accountStatus: 'PENDING' } });
    expect((await bid(driver, await newShipment(owner))).status).toBe(403);
    expect((await request(app).delete(`${API}/driver/bids/${b.id}`).set(auth(driver.token))).status).toBe(200);
  });

  test('phone numbers are shared only after booking', async () => {
    const owner = await register('CARGO_OWNER', 'pho');
    const driver = await verifiedDriver('phd');
    const id = await newShipment(owner, { pickupContactName: 'Gate Clerk', pickupContactPhone: '+923119998877' });
    const feed = await request(app).get(`${API}/driver/matched-shipments`).set(auth(driver.token));
    expect(JSON.stringify(feed.body)).toContain(id);
    expect(JSON.stringify(feed.body)).not.toMatch(/Gate Clerk|3119998877/);

    const b = (await bid(driver, id)).body.data;
    const view = () => request(app).get(`${API}/shipments/${id}`).set(auth(owner.token));
    expect(JSON.stringify((await view()).body)).not.toContain(driver.body.phone);
    expect((await accept(owner, id, b)).status).toBe(200);
    expect((await view()).body.data.trip.driver.phone).toBe(driver.body.phone);
  });

  test('pickup and drop-off must be different places', async () => {
    const owner = await register('CARGO_OWNER', 'same');
    const res = await request(app).post(`${API}/shipments`).set(auth(owner.token)).send(shipmentBody({ dropoffLat: 31.47, dropoffLng: 74.24 }));
    expect(res.status).toBe(422);
  });

  test('a second no-show by the same driver releases the shipment without a second penalty', async () => {
    const { owner, driver, shipmentId } = await bookedJob();
    const flag = () => request(app).post(`${API}/shipments/${shipmentId}/no-show`).set(auth(owner.token)).send({});
    expect((await flag()).status).toBe(200);
    const again = (await bid(driver, shipmentId)).body.data;
    expect((await accept(owner, shipmentId, again)).status).toBe(200);
    expect((await flag()).status).toBe(200);
    expect((await prisma.shipment.findUnique({ where: { id: shipmentId } })).status).toBe('PENDING');
    expect(await prisma.driverPenalty.count({ where: { userId: driver.id, shipmentId } })).toBe(1);
  });
});
