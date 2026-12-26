const crypto = require('node:crypto');
const db = require('../config/db');

function settings() {
  const e = process.env;
  const number = (key, fallback, max) => {
    const value = Number(e[key] || fallback);
    if (!Number.isInteger(value) || value < 1 || value > max) throw new Error('Invalid email settings');
    return value;
  };
  if (!e.GMAIL_CLIENT_ID || !e.GMAIL_CLIENT_SECRET || !e.GMAIL_REFRESH_TOKEN ||
      !/^[^\s<>@]+@[^\s<>@]+$/.test(e.MAIL_FROM || '') || !(e.EMAIL_CHALLENGE_SECRET?.length >= 32)) {
    throw new Error('Email delivery is not configured');
  }
  return {
    ttl: number('EMAIL_CODE_TTL_MINUTES', 10, 15),
    cooldown: number('EMAIL_RESEND_SECONDS', 60, 600),
    attempts: number('EMAIL_MAX_ATTEMPTS', 5, 10),
  };
}

async function send(to, subject, body) {
  settings();
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(to)) throw new Error('Invalid recipient');
  const e = process.env;
  const oauth = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      client_id: e.GMAIL_CLIENT_ID, client_secret: e.GMAIL_CLIENT_SECRET,
      refresh_token: e.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
    }),
  });
  if (!oauth.ok) throw new Error('Mail authorization failed');
  const { access_token } = await oauth.json();
  const message = [`From: ${e.MAIL_FROM}`, `To: ${to}`, `Subject: SmartHaul - ${subject}`,
    'Content-Type: text/plain; charset=UTF-8', '', body].join('\r\n');
  const result = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(message).toString('base64url') }),
  });
  if (!result.ok) throw new Error('Delivery failed');
}

function keyFor(purpose, user) {
  return JSON.stringify([purpose, user.id, user.role, user.email.toLowerCase(), user.tokenVersion]);
}

function digest(key, code) {
  return crypto.createHmac('sha256', process.env.EMAIL_CHALLENGE_SECRET).update(key + ':' + code).digest('hex');
}

// Sends a new code unless one went out within the cooldown. Tells the caller which, and how long to wait.
async function issue(purpose, user) {
  const { ttl, cooldown, attempts } = settings();
  const key = keyFor(purpose, user);
  const code = String(crypto.randomInt(100000, 1000000));
  const now = new Date();
  const expires = new Date(+now + ttl * 60000);
  const retryAt = new Date(+now + cooldown * 1000);
  const hash = digest(key, code);
  const changed = await db.$executeRaw`
    INSERT INTO "EmailChallenge" ("key", digest, expires, "retryAt", remaining)
    VALUES (${key}, ${hash}, ${expires}, ${retryAt}, ${attempts})
    ON CONFLICT ("key") DO UPDATE SET digest = EXCLUDED.digest, expires = EXCLUDED.expires,
      "retryAt" = EXCLUDED."retryAt", remaining = EXCLUDED.remaining
    WHERE "EmailChallenge"."retryAt" <= ${now}`;
  if (!changed) {
    const current = await db.emailChallenge.findUnique({ where: { key }, select: { retryAt: true } });
    const wait = current ? Math.ceil((current.retryAt - now) / 1000) : 1;
    return { sent: false, retryAfterSeconds: Math.max(1, wait) };
  }
  try {
    await module.exports.send(user.email, purpose, `Your ${user.role} code is ${code}. It expires in ${ttl} minutes. Never share it. If you did not request this, ignore this email.`);
  } catch (err) {
    await db.emailChallenge.deleteMany({ where: { key, digest: hash } });
    throw err;
  }
  return { sent: true, retryAfterSeconds: cooldown };
}

// Return false on failure so the transaction commits the failed attempt.
async function consume(tx, purpose, user, code) {
  if (!/^\d{6}$/.test(code || '')) return false;
  settings();
  const key = keyFor(purpose, user);
  const where = { key, expires: { gt: new Date() }, remaining: { gt: 0 } };
  const attempt = await tx.emailChallenge.updateMany({ where, data: { remaining: { decrement: 1 } } });
  if (!attempt.count) return false;
  const used = await tx.emailChallenge.updateMany({
    where: { key, digest: digest(key, code) }, data: { remaining: 0 },
  });
  return used.count === 1;
}

module.exports = { issue, consume, send, settings };
