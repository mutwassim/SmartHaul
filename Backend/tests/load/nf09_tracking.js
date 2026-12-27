/**
 * NF-09 (PER-4, PER-5): 100 trips at once, one position every 30 seconds each, for one hour; the time from sending a position
 * to its arrival at the cargo owner's connection is measured for every report.
 *   node tests/load/nf09_tracking.js smarthaul_qa_x [minutes] [trips]
 */
const WebSocket = require('ws');
const { randomUUID } = require('crypto');
const { prisma, generateToken, startServer, sleep, percentile, userRow, vehicleRow, finish } = require('./lib');

const MINUTES = Number(process.argv[3] || 60);
const TRIPS = Number(process.argv[4] || 100);
const EVERY = 30000;
const PORT = 5640;

function connect(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/tracking`, { headers: { Authorization: `Bearer ${token}` } });
    ws.on('error', reject);
    ws.on('message', (m) => { if (JSON.parse(m).event === 'CONNECTED') resolve(ws); });
  });
}

async function main() {
  const server = await startServer(PORT);
  const base = Math.floor(Math.random() * 1e8);
  const latencies = [];
  let sent = 0;
  let closed = 0;
  const trips = [];
  for (let i = 0; i < TRIPS; i += 1) {
    const owner = await prisma.user.create({ data: userRow(randomUUID(), 'CARGO_OWNER', base + 2 * i) });
    const driver = await prisma.user.create({ data: userRow(randomUUID(), 'DRIVER', base + 2 * i + 1) });
    const vehicle = await prisma.vehicle.create({ data: vehicleRow(randomUUID(), driver.id, { availabilityStatus: 'ASSIGNED' }) });
    const s = await prisma.shipment.create({
      data: {
        shipmentNumber: `SH-NF09-${base}-${i}`, cargoOwnerId: owner.id, pickupAddress: 'Lahore', pickupLat: 31.5, pickupLng: 74.3, dropoffAddress: 'Islamabad', dropoffLat: 33.7, dropoffLng: 73, cargoType: 'CONSTRUCTION_MATERIAL',
        cargoWeight: 2, requiredVehicleType: 'OPEN_BODY', expectedDeliveryDate: new Date(Date.now() + 86400000), distanceKm: 380, durationMinutes: 400, status: 'IN_TRANSIT',
      },
    });
    const trip = await prisma.trip.create({ data: { shipmentId: s.id, driverId: driver.id, vehicleId: vehicle.id, agreedFare: 1, startedAt: new Date(), isTrackingActive: true } });
    trips.push({ id: trip.id, driver: await connect(generateToken(driver)), owner: await connect(generateToken(owner)), sentAt: new Map() });
  }
  for (const t of trips) {
    t.owner.on('message', (m) => {
      const data = JSON.parse(m);
      if (data.event !== 'POSITION_UPDATE') return;
      latencies.push(performance.now() - t.sentAt.get(data.position.latitude));
      t.sentAt.delete(data.position.latitude);
    });
    for (const ws of [t.driver, t.owner]) ws.on('close', () => { closed += 1; });
    t.owner.send(JSON.stringify({ action: 'JOIN_TRIP', tripId: t.id }));
  }
  await sleep(1000);
  console.log(`${TRIPS} trips, one report every ${EVERY / 1000} s each, ${MINUTES} min; started ${new Date().toISOString()}`);
  const rounds = Math.round((MINUTES * 60000) / EVERY);
  await Promise.all(trips.map(async (t, i) => {
    await sleep((EVERY * i) / TRIPS); // the phones do not all report in the same second
    for (let r = 0; r < rounds; r += 1) {
      const next = performance.now() + EVERY;
      const latitude = 31.5 + r * 0.001;
      t.sentAt.set(latitude, performance.now());
      sent += 1;
      t.driver.send(JSON.stringify({ action: 'LOCATION_UPDATE', tripId: t.id, latitude, longitude: 74, accuracy: 10, timestamp: new Date().toISOString() }));
      if (r < rounds - 1) await sleep(Math.max(0, next - performance.now()));
    }
  }));
  await sleep(5000);
  const stored = await prisma.tripPosition.count({ where: { tripId: { in: trips.map((t) => t.id) } } });
  const within = latencies.filter((l) => l <= 5000).length;
  const dropped = closed;
  const p95 = percentile(latencies, 95);
  console.log(`sent ${sent}, stored ${stored}, received by the owners ${latencies.length}, connections dropped ${dropped}`);
  console.log(`median ${percentile(latencies, 50).toFixed(1)} ms, 95% ${p95.toFixed(1)} ms, longest ${Math.max(...latencies).toFixed(0)} ms; within 5 s: ${((100 * within) / sent).toFixed(2)}%`);
  const ok = within / sent >= 0.95 && sent >= 500 && stored === sent && dropped === 0;
  console.log(ok ? 'NF-09 PASSED' : 'NF-09 FAILED');
  server.kill('SIGKILL');
  return finish(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); return finish(1); });
