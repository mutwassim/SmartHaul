// Isolate delivery only. The real database challenge, expiry and consumption still run.
const mail = require('../src/services/email.service');
const request = require('supertest');
const messages = new Map();
Object.assign(process.env, {
  MAIL_FROM: 'test@example.org', GMAIL_CLIENT_ID: 'test', GMAIL_CLIENT_SECRET: 'test',
  GMAIL_REFRESH_TOKEN: 'test', EMAIL_CHALLENGE_SECRET: require('crypto').randomBytes(32).toString('hex'),
});
jest.spyOn(mail, 'send').mockImplementation(async (address, subject, text) => {
  messages.set(address + subject, text.match(/code is (\d+)/)?.[1]);
});

async function codeFor(email, purpose) {
  for (let i = 0; i < 50; i++) {
    const code = messages.get(email + purpose);
    if (code) return code;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('No simulated delivery for ' + purpose);
}

async function register(app, body) {
  const { email, role } = body;
  await mail.issue('Registration', { email, role });
  const emailCode = await codeFor(email, 'Registration');
  return request(app).post('/api/v1/auth/register').send({ ...body, emailCode });
}
module.exports = { register, codeFor };
