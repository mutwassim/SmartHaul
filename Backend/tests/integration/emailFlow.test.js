const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/db');
const crypto = require('node:crypto');

test('mailbox proof, single-use reset and session invalidation', async () => {
  const mailbox = [];
  const original = global.fetch;
  Object.assign(process.env, {
    MAIL_FROM: 'test@example.org', GMAIL_CLIENT_ID: 'test', GMAIL_CLIENT_SECRET: 'test',
    GMAIL_REFRESH_TOKEN: 'test', EMAIL_CHALLENGE_SECRET: crypto.randomBytes(32).toString('hex'),
  });
  global.fetch = jest.fn(async (url, options) => {
    if (url.includes('oauth2.googleapis.com')) return { ok: true, json: async () => ({ access_token: 'fake' }) };
    if (!url.includes('gmail.googleapis.com')) throw new Error('Unexpected endpoint');
    mailbox.push(Buffer.from(JSON.parse(options.body).raw, 'base64url').toString());
    return { ok: true };
  });
  const role = 'CARGO_OWNER';
  const email = crypto.randomUUID() + '@example.org';
  const phone = '+92300' + crypto.randomInt(1000000, 9999999);
  const password = 'SamplePass#578';
  const profile = { name: 'Mail test', businessName: 'Testing', email, role, password, phone };
  const post = (path, data) => request(app).post('/api/v1/auth/' + path).send(data);
  try {
    await post('register', profile).expect(400);
    await post('email-code', { email, role }).expect(200);
    const emailCode = mailbox[0].match(/code is (\d+)/)[1];
    const registered = await post('register', { ...profile, emailCode }).expect(201);
    await post('register', { ...profile, emailCode }).expect(400);

    // A refused registration gives the code back, so correcting the detail is enough.
    const second = { ...profile, email: crypto.randomUUID() + '@example.org' };
    const first = await post('email-code', { email: second.email, role }).expect(200);
    expect(first.body.data).toEqual({ sent: true, retryAfterSeconds: 60 });
    const secondCode = mailbox[1].match(/code is (\d+)/)[1];
    // Without a valid code nothing is said about the taken number.
    const hidden = await post('register', { ...second, emailCode: '000000' }).expect(400);
    expect(hidden.body.error.code).toBe('INVALID_CODE');
    const taken = await post('register', { ...second, emailCode: secondCode }).expect(409);
    expect(taken.body.error.code).toBe('PHONE_ALREADY_REGISTERED');
    // Asking again inside the wait sends nothing and says how long to wait.
    const again = await post('email-code', { email: second.email, role }).expect(200);
    expect(again.body.data.sent).toBe(false);
    expect(again.body.data.retryAfterSeconds).toBeGreaterThan(0);
    expect(mailbox).toHaveLength(2);
    second.phone = '+92301' + crypto.randomInt(1000000, 9999999);
    await post('register', { ...second, emailCode: secondCode }).expect(201);
    mailbox.splice(1, 1);

    const login = { identifier: phone, role, password };
    await post('login', login).expect(200);
    const browser = request.agent(app);
    const web = await browser.post('/api/v1/auth/login').set('X-Requested-With', 'SmartHaul').send(login).expect(200);
    expect(web.body.data.token).toBeUndefined();
    expect(web.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    await browser.get('/api/v1/users/me').expect(401);
    await browser.get('/api/v1/users/me').set('X-Requested-With', 'SmartHaul').expect(200);
    await browser.post('/api/v1/auth/refresh').set('X-Requested-With', 'SmartHaul').expect(200);
    await post('password-recovery/request', login).expect(200);
    for (let i = 0; i < 50 && mailbox.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const token = mailbox[1].match(/code is (\d+)/)[1];
    const reset = { ...login, token, newPassword: 'Changed#123' };
    const responses = await Promise.all([post('password-recovery/reset', reset), post('password-recovery/reset', reset)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 400]);
    await request(app).get('/api/v1/users/me').set('Authorization', 'Bearer ' + registered.body.data.token).expect(401);
    await post('login', login).expect(401);
    const credentials = { ...login, password: reset.newPassword };
    await post('login', credentials).expect(200);
    // Simulate an account created before the mailbox migration.
    await db.user.update({ where: { id: registered.body.data.user.id }, data: { emailVerifiedAt: null } });
    const legacy = await post('login', credentials).expect(403);
    expect(legacy.body.error.code).toBe('EMAIL_CODE_REQUIRED');
    const signInCode = mailbox.find(m => m.includes('Verify sign-in')).match(/code is (\d+)/)[1];
    await post('login', { ...credentials, emailCode: signInCode }).expect(200);

    // An account whose address was never verified can still recover, and the code verifies it.
    const never = await db.user.findFirst({ where: { email: second.email } });
    await db.user.update({ where: { id: never.id }, data: { emailVerifiedAt: null } });
    const lost = { identifier: second.email, role };
    const known = await post('password-recovery/request', lost).expect(200);
    const unknown = await post('password-recovery/request', { ...lost, identifier: 'nobody@example.org' }).expect(200);
    expect(unknown.body).toEqual(known.body);
    const isReset = m => m.includes('To: ' + second.email) && m.includes('Password reset');
    for (let i = 0; i < 50 && !mailbox.some(isReset); i++) await new Promise(resolve => setTimeout(resolve, 20));
    const recovery = mailbox.find(isReset).match(/code is (\d+)/)[1];
    await post('password-recovery/reset', { ...lost, token: recovery, newPassword: 'Recovered#123' }).expect(200);
    expect((await db.user.findUnique({ where: { id: never.id } })).emailVerifiedAt).not.toBeNull();
    await post('login', { ...lost, password: 'Recovered#123' }).expect(200);
  } finally {
    global.fetch = original;
  }
}, 30000);

afterAll(() => db.$disconnect());
