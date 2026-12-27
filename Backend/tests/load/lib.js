/**
 * Shared by the load and recovery scripts (NF-02, NF-08, NF-09). They run outside Jest:
 *   node tests/load/<script>.js <throwaway database name>
 * The name must start with smarthaul_qa_ and the database must already hold the migrations, so real data is never touched.
 */
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

const database = process.argv[2] || '';
if (!/^smarthaul_qa_\w+$/.test(database)) {
  console.error('Give the name of a throwaway database that starts with smarthaul_qa_');
  process.exit(1);
}
const url = new URL(process.env.DATABASE_URL);
url.pathname = `/${database}`;
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test'; // the scheduled jobs stay off
delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH; // no push leaves this computer

require('../../src/utils/logger').silent = true;
// the same client as the application, with an event for each query so its time can be read
const { PrismaClient } = require('@prisma/client');
globalThis.prisma = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
const prisma = require('../../src/config/db');
const { generateToken } = require('../../src/utils/token');

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'smarthaul-load-'));
const agent = new http.Agent({ keepAlive: true, maxSockets: 400 });

/** Starts the real server as its own process and resolves once it answers. */
async function startServer(port, osrmUrl = 'http://127.0.0.1:9') {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: path.join(__dirname, '../..'),
    env: { ...process.env, PORT: String(port), TRUST_PROXY: '1', OSRM_BASE_URL: osrmUrl, UPLOAD_DIR: uploads },
    stdio: 'ignore',
  });
  for (let i = 0; i < 200; i += 1) {
    const ok = await call(port, 'GET', '/health', { raw: true }).then((r) => r.status === 200, () => false);
    if (ok) return child;
    await sleep(50);
  }
  child.kill('SIGKILL');
  throw new Error('The server did not start');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One request. Each simulated user has an address of its own, because the rate limit counts per address (SI-1.6). */
function call(port, method, route, { token, body, ip, raw, headers = {}, onSent } = {}) {
  return new Promise((resolve, reject) => {
    const data = Buffer.isBuffer(body) ? body : body ? Buffer.from(JSON.stringify(body)) : null;
    const start = process.hrtime.bigint();
    const req = http.request(
      {
        host: '127.0.0.1', port, method, path: raw ? route : `/api/v1${route}`, agent,
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}), ...headers,
        },
      },
      (res) => {
        const parts = [];
        res.on('data', (d) => parts.push(d));
        res.on('error', reject);
        res.on('end', () => {
          const text = Buffer.concat(parts).toString();
          let json = null;
          try { json = JSON.parse(text); } catch { /* not JSON */ }
          resolve({ status: res.statusCode, json, ms: Number(process.hrtime.bigint() - start) / 1e6 });
        });
      }
    );
    req.on('error', reject);
    req.end(data, () => onSent && onSent());
  });
}

const percentile = (list, p) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : NaN;
};

/** Users in bulk; the password hash is a placeholder because the scripts sign tokens themselves. */
const userRow = (id, role, i, over = {}) => ({
  id, role, name: `Load ${role} ${i}`, email: `load_${id}@haul.pk`, phone: `+92${String(3000000000 + i)}`, passwordHash: 'x',
  accountStatus: role === 'CARGO_OWNER' ? 'ACTIVE' : 'VERIFIED', isAcceptingBids: role === 'DRIVER', emailVerifiedAt: new Date(), ...over,
});
const vehicleRow = (id, ownerId, over = {}) => ({
  id, ownerId, registrationNumberEncrypted: 'x', registrationNumberIv: 'x', registrationNumberTag: 'x', registrationNumberHash: `load-${id}`,
  vehicleType: 'OPEN_BODY', ratedCapacity: 3, model: 'Hino', year: 2020, ...over,
});

async function finish(code) {
  await prisma.$disconnect();
  fs.rmSync(uploads, { recursive: true, force: true });
  process.exit(code);
}

module.exports = { prisma, generateToken, startServer, call, sleep, percentile, userRow, vehicleRow, finish };
