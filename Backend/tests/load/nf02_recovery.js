/**
 * NF-02 (REL-3, REL-4): the server process is killed at different moments during bid acceptance, a status change, a proof of
 * delivery and a payment change; then a fault is injected between the steps of a bid acceptance. After each kill the server
 * starts again and the stored records are inspected: an answered change must be there, and no change may be there in part.
 *   node tests/load/nf02_recovery.js smarthaul_qa_x [rounds]
 */
const { randomUUID } = require('crypto');
const { prisma, generateToken, startServer, call, sleep, userRow, vehicleRow, finish } = require('./lib');

const ROUNDS = Number(process.argv[3] || 8);
const PORT = 5611;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('image')]);
let n = Math.floor(Date.now() / 10) % 1e9;

async function booking(status) {
  const people = [];
  for (const role of ['CARGO_OWNER', 'DRIVER', 'DRIVER', 'DRIVER']) people.push(await prisma.user.create({ data: userRow(randomUUID(), role, (n += 1)) }));
  const [owner, ...drivers] = people;
  const vehicles = [];
  for (const d of drivers) vehicles.push(await prisma.vehicle.create({ data: vehicleRow(randomUUID(), d.id) }));
  const shipment = await prisma.shipment.create({
    data: {
      shipmentNumber: `SH-NF02-${(n += 1)}`, cargoOwnerId: owner.id, pickupAddress: 'Lahore', pickupLat: 31.47, pickupLng: 74.24, dropoffAddress: 'Islamabad',
      dropoffLat: 33.66, dropoffLng: 73.06, cargoType: 'CONSTRUCTION_MATERIAL', cargoWeight: 2, requiredVehicleType: 'OPEN_BODY',
      expectedDeliveryDate: new Date(Date.now() + 3 * 86400000), distanceKm: 380, durationMinutes: 400,
    },
  });
  const bids = [];
  for (let i = 0; i < 3; i += 1) {
    bids.push(await prisma.bid.create({
      data: { shipmentId: shipment.id, bidderId: drivers[i].id, vehicleId: vehicles[i].id, offeredVehicleType: 'OPEN_BODY', proposedFare: 40000 + i, estimatedDeliveryTime: new Date(Date.now() + 86400000) },
    }));
  }
  const job = { owner, driver: drivers[0], shipment, bids, vehicle: vehicles[0], ownerToken: generateToken(owner), driverToken: generateToken(drivers[0]) };
  if (status) {
    const r = await accept(job);
    if (r.status !== 200) throw new Error(`Set-up booking failed: ${r.status} ${JSON.stringify(r.json)}`);
    job.trip = await prisma.trip.findUnique({ where: { shipmentId: shipment.id } });
    const order = ['REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'];
    for (const s of order.slice(0, order.indexOf(status) + 1)) await call(PORT, 'POST', `/driver/trips/${job.trip.id}/status`, { token: job.driverToken, body: { status: s } });
  }
  return job;
}

const accept = (job, o) => call(PORT, 'POST', `/shipments/${job.shipment.id}/accept-bid`, { token: job.ownerToken, body: { bidId: job.bids[0].id, expectedFare: job.bids[0].proposedFare }, ...o });

/** all: every part of the change is stored; none: nothing is; anything else is a partial record. */
async function acceptance({ shipment, bids, vehicle }) {
  const s = await prisma.shipment.findUnique({ where: { id: shipment.id }, include: { trip: true, paymentRecord: true, bids: true } });
  const v = await prisma.vehicle.findUnique({ where: { id: vehicle.id } });
  const state = [s.status, Boolean(s.trip), Boolean(s.paymentRecord), v.availabilityStatus, ...bids.map((b) => s.bids.find((x) => x.id === b.id).status)].join(' ');
  return { state, result: state === 'BOOKED true true ASSIGNED ACCEPTED REJECTED REJECTED' ? 'all' : state === 'PENDING false false AVAILABLE ACTIVE ACTIVE ACTIVE' ? 'none' : 'PARTIAL' };
}

const operations = {
  'bid acceptance': { prepare: () => booking(), send: accept, inspect: acceptance },
  'status change': {
    prepare: () => booking('REACHED_PICKUP'),
    send: (j, o) => call(PORT, 'POST', `/driver/trips/${j.trip.id}/status`, { token: j.driverToken, body: { status: 'CARGO_LOADED' }, ...o }),
    inspect: async (j) => {
      const s = await prisma.shipment.findUnique({ where: { id: j.shipment.id } });
      const log = await prisma.tripStatusLog.count({ where: { tripId: j.trip.id, status: 'CARGO_LOADED' } });
      const state = `${s.status} log=${log}`;
      return { state, result: state === 'CARGO_LOADED log=1' ? 'all' : state === 'REACHED_PICKUP log=0' ? 'none' : 'PARTIAL' };
    },
  },
  'proof of delivery': {
    prepare: () => booking('REACHED_DESTINATION'),
    send: (j, o) => {
      const b = 'nf02boundary';
      const body = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="podImages"; filename="p.png"\r\nContent-Type: image/png\r\n\r\n`), PNG, Buffer.from(`\r\n--${b}--\r\n`)]);
      return call(PORT, 'POST', `/driver/trips/${j.trip.id}/proof-of-delivery`, { token: j.driverToken, body, headers: { 'Content-Type': `multipart/form-data; boundary=${b}` }, ...o });
    },
    inspect: async (j) => {
      const p = await prisma.proofOfDelivery.findUnique({ where: { shipmentId: j.shipment.id } });
      return { state: p ? `images=${p.imageKeys.length}` : 'no record', result: !p ? 'none' : p.imageKeys.length === 1 ? 'all' : 'PARTIAL' };
    },
  },
  'payment change': {
    prepare: async () => {
      const j = await booking('REACHED_PICKUP');
      j.payment = await prisma.paymentRecord.findUnique({ where: { shipmentId: j.shipment.id } });
      return j;
    },
    send: (j, o) => call(PORT, 'POST', `/payments/${j.payment.id}/status`, { token: j.driverToken, body: { status: 'PARTIAL', amountReceived: 15000 }, ...o }),
    inspect: async (j) => {
      const p = await prisma.paymentRecord.findUnique({ where: { id: j.payment.id }, include: { statusLogs: true } });
      const state = `${p.status} ${p.amountReceived} log=${p.statusLogs.length}`;
      return { state, result: state === 'PARTIAL 15000 log=1' ? 'all' : state === 'PENDING 0 log=0' ? 'none' : 'PARTIAL' };
    },
  },
};

async function main() {
  let failures = 0;
  let server = await startServer(PORT);
  for (const [name, op] of Object.entries(operations)) {
    const probe = await op.prepare();
    const normal = await op.send(probe);
    if (normal.status >= 300) throw new Error(`${name} fails without a fault: ${normal.status} ${JSON.stringify(normal.json)}`);
    const seen = { all: 0, none: 0, PARTIAL: 0, answered: 0, lost: 0 };
    for (let i = 0; i < ROUNDS; i += 1) {
      const job = await op.prepare();
      // kills from the moment of sending to just after a normal answer, closer together at the start, where the writes are
      const wait = normal.ms * 1.3 * (i / (ROUNDS - 1)) ** 2;
      const child = server;
      const answer = op.send(job, { onSent: () => setTimeout(() => child.kill('SIGKILL'), wait) }).catch(() => null);
      const gone = new Promise((resolve) => child.once('exit', resolve));
      const reply = await answer;
      await gone;
      await sleep(100); // PostgreSQL rolls back what the dead connection left open
      const { result, state } = await op.inspect(job);
      seen[result] += 1;
      if (reply && reply.status < 300) {
        seen.answered += 1;
        if (result !== 'all') seen.lost += 1;
      }
      if (result === 'PARTIAL') console.log(`  partial record after a kill at ${wait.toFixed(0)} ms: ${state}`);
      server = await startServer(PORT);
      if (result === 'none') { // the user repeats what was not stored
        const again = await op.send(job);
        if (again.status >= 300 || (await op.inspect(job)).result !== 'all') { failures += 1; console.log(`  repeat after restart failed: ${again.status}`); }
      }
    }
    failures += seen.PARTIAL + seen.lost;
    console.log(`${name}: ${ROUNDS} kills, stored in full ${seen.all}, not stored ${seen.none}, partial ${seen.PARTIAL}; answered ${seen.answered}, of these lost ${seen.lost} (normal ${normal.ms.toFixed(0)} ms)`);
  }

  // REL-4: a fault at each write of the booking, made by a trigger in this throwaway database
  const faults = { 'rejecting the other bids': ['Bid', 'UPDATE', `NEW.status = 'REJECTED'`], 'creating the trip': ['Trip', 'INSERT', 'true'], 'creating the payment record': ['PaymentRecord', 'INSERT', 'true'], 'reserving the vehicle': ['Vehicle', 'UPDATE', 'true'] };
  await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION nf02_fault() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'injected fault'; END $$ LANGUAGE plpgsql`);
  for (const [where, [table, action, when]] of Object.entries(faults)) {
    const job = await booking();
    await prisma.$executeRawUnsafe(`CREATE TRIGGER nf02 BEFORE ${action} ON "${table}" FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION nf02_fault()`);
    const r = await accept(job);
    await prisma.$executeRawUnsafe(`DROP TRIGGER nf02 ON "${table}"`);
    const { result, state } = await acceptance(job);
    const ok = r.status >= 500 && result === 'none' && !JSON.stringify(r.json).includes('injected');
    if (!ok) failures += 1;
    console.log(`fault while ${where}: answer ${r.status}, ${ok ? 'nothing stored' : `WRONG: ${state}`}`);
  }
  await prisma.$executeRawUnsafe('DROP FUNCTION nf02_fault()');
  server.kill('SIGKILL');
  console.log(failures ? `NF-02 FAILED: ${failures}` : 'NF-02 PASSED');
  return finish(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); return finish(1); });
