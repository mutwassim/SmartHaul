/**
 * Defects found in the second FYP 2 review: rejected requests, email changes, delivery days,
 * simultaneous disputes and suspended drivers. Real Express app, real PostgreSQL database.
 */
jest.mock('../../src/middleware/rateLimiter.middleware', () => {
  const pass = (req, res, next) => next();
  return { apiLimiter: pass, authLimiter: pass, registerLimiter: pass, mailLimiter: pass, profileLimiter: pass };
});

const { ctx, app, prisma, request, PNG, API, auth, register, verifiedDriver, bookedJob } = require('./srsHelpers');
const mail = require('../../src/services/email.service');
const { codeFor } = require('../mailFixture');
const { today } = require('../../src/utils/deliveryDate');

jest.setTimeout(120000);

const saveProfile = (user, body) =>
  request(app).put(`${API}/users/me`).set(auth(user.token)).send({ currentPassword: user.body.password, ...body });

beforeAll(async () => {
  const res = await request(app).post(`${API}/auth/login`).send({ identifier: 'admin@smarthaul.pk', password: 'SmartHaul@Admin2026!', role: 'ADMIN' });
  ctx.adminToken = res.body.data.token;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('A rejected request is not a server fault (REL-12)', () => {
  test('malformed JSON, a large file and too many files give 400 and leave no error-log row', async () => {
    const user = await register('CARGO_OWNER', 'bad');
    const { shipmentId } = await bookedJob();
    const before = await prisma.errorLog.count();

    const json = await request(app).post(`${API}/auth/login`).set('Content-Type', 'application/json').send('{"identifier":');
    expect([json.status, json.body.error.code]).toEqual([400, 'INVALID_JSON_PAYLOAD']);

    const large = await request(app).post(`${API}/users/me/documents`).set(auth(user.token))
      .field('documentType', 'CNIC_FRONT').attach('document', Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]), 'big.png');
    expect([large.status, large.body.error.code]).toEqual([400, 'FILE_TOO_LARGE']);

    let many = request(app).post(`${API}/complaints`).set(auth(user.token)).field('shipmentId', shipmentId);
    for (let i = 0; i < 12; i += 1) many = many.attach('attachments', PNG, `${i}.png`);
    const res = await many;
    expect([res.status, res.body.error.code]).toEqual([400, 'UPLOAD_REJECTED']);

    expect(await prisma.errorLog.count()).toBe(before);
  });
});

describe('Changing the email address (FR-CO-1)', () => {
  test('the reply says how long to wait, and the code works afterwards', async () => {
    const user = await register('CARGO_OWNER', 'mailc');
    const email = `srs_new_${Date.now()}@haul.pk`;
    const first = await saveProfile(user, { email });
    expect(first.status).toBe(403);
    expect(first.body.error).toMatchObject({ code: 'EMAIL_CODE_REQUIRED', details: { sent: true, retryAfterSeconds: 60 } });
    expect((await saveProfile(user, { email })).body.error.details.sent).toBe(false);
    const saved = await saveProfile(user, { email, emailCode: await codeFor(email, 'Change email') });
    expect([saved.status, saved.body.data.email]).toEqual([200, email]);
  });

  test('two accounts taking one address at the same moment: one succeeds, the other is told it is taken', async () => {
    const pair = [await register('CARGO_OWNER', 'racea'), await register('CARGO_OWNER', 'raceb')];
    const email = `srs_race_${Date.now()}@haul.pk`;
    const codes = [];
    for (const user of pair) {
      expect((await saveProfile(user, { email })).status).toBe(403);
      codes.push(mail.send.mock.calls.at(-1)[2].match(/code is (\d+)/)[1]); // both codes go to one address
    }
    const results = await Promise.all(pair.map((user, i) => saveProfile(user, { email, emailCode: codes[i] })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });
});

describe('Sign-in returns the whole profile', () => {
  test('the service area comes back, so saving the profile form cannot clear it', async () => {
    const driver = await verifiedDriver('area');
    expect((await saveProfile(driver, { serviceArea: ['Lahore', 'Multan'] })).status).toBe(200);
    const res = await request(app).post(`${API}/auth/login`)
      .send({ identifier: driver.body.email, password: driver.body.password, role: 'DRIVER' });
    expect(res.body.data.user.serviceArea).toEqual(['Lahore', 'Multan']);
  });
});

describe('Delivery day (FR-AD-8)', () => {
  test('a shipment due today is not delayed; one due yesterday is', async () => {
    const { shipmentId } = await bookedJob();
    const reasons = async () => {
      const res = await request(app).get(`${API}/admin/shipments/exceptional`).set(auth(ctx.adminToken));
      return res.body.data.find((s) => s.id === shipmentId)?.exceptionReasons || [];
    };
    const due = (expectedDeliveryDate) => prisma.shipment.update({ where: { id: shipmentId }, data: { expectedDeliveryDate } });
    await due(today());
    expect(await reasons()).not.toContain('DELAYED');
    await due(new Date(today().getTime() - 24 * 60 * 60 * 1000));
    expect(await reasons()).toContain('DELAYED');
  });
});

describe('Disputes and invitations', () => {
  test('disputes raised at the same moment each get their own reference (FR-PM-6)', async () => {
    const jobs = [await bookedJob(), await bookedJob(), await bookedJob()];
    const results = await Promise.all(jobs.map((job) => request(app).post(`${API}/payments/${job.payment.id}/dispute`)
      .set(auth(job.owner.token)).send({ description: 'The recorded amount is wrong' })));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    const refs = await prisma.complaint.findMany({ where: { shipmentId: { in: jobs.map((j) => j.shipmentId) } }, select: { referenceCode: true } });
    expect(new Set(refs.map((r) => r.referenceCode)).size).toBe(3);
  });

  test('a suspended driver cannot answer a fleet invitation', async () => {
    const driver = await verifiedDriver('susp');
    await prisma.user.update({ where: { id: driver.id }, data: { accountStatus: 'SUSPENDED' } });
    const res = await request(app).post(`${API}/driver/fleet-invitations/none/decline`).set(auth(driver.token));
    expect(res.status).toBe(403);
  });
});
