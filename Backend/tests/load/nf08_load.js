/**
 * NF-08 (PER-2, PER-3, PER-8, PER-9, SCA-1): 200 users at the reference volume of Table 3.6 (demonstration profile for positions).
 *   node tests/load/nf08_load.js smarthaul_qa_x [volume 1|2] [seconds] [users]
 * Half of the users are drivers who also send positions. Every user waits 1 to 3 seconds between actions, as a person does.
 * They mostly read; in one run each owner publishes one load and accepts one bid, and each driver submits one bid and reports
 * up to three statuses. That is still over a hundred times the 500 trips a day of Table 3.6.
 */
const http = require('http');
const WebSocket = require('ws');
const { prisma, generateToken, startServer, call, sleep, percentile, userRow, vehicleRow, finish } = require('./lib');

const VOLUME = Number(process.argv[3] || 1);
const SECONDS = Number(process.argv[4] || 45);
const USERS = Number(process.argv[5] || 200);
const PORT = 5620 + VOLUME;
const OSRM_PORT = 5630 + VOLUME;
const T = { shipments: 100000 * VOLUME, bids: 300000 * VOLUME, owners: 12000 * VOLUME, drivers: 8000 * VOLUME, positions: 1100000 * VOLUME, open: 2000 * VOLUME, vehicles: 2000 * VOLUME };
const uid = (kind) => `('${kind}0000000-0000-4000-8000-' || lpad((%)::text, 12, '0'))`;
const id = (kind, expr) => uid(kind).replace('%', expr);
const js = (kind, i) => `${kind}0000000-0000-4000-8000-${String(i).padStart(12, '0')}`;

/** Bulk load on one connection: checks per row are skipped and the position indexes are built at the end, as a restore does. */
const seed = () => prisma.$transaction(async (tx) => {
  const q = (sql) => tx.$executeRawUnsafe(sql);
  await q('SET LOCAL session_replication_role = replica');
  await q("SET LOCAL maintenance_work_mem = '256MB'");
  const indexes = await tx.$queryRaw`SELECT indexname::text AS name, indexdef AS def FROM pg_indexes WHERE tablename = 'TripPosition' AND indexname NOT LIKE '%pkey'`;
  for (const { name } of indexes) await q(`DROP INDEX "${name}"`);
  const now = 'now()';
  const place = (k) => `(ARRAY['Lahore','Karachi','Multan','Faisalabad','Islamabad','Peshawar'])[1 + (${k}) % 6]`;
  const lat = (k) => `(ARRAY[31.5,24.9,30.2,31.4,33.7,34.0])[1 + (${k}) % 6] + (i % 100) * 0.001`;
  const lng = (k) => `(ARRAY[74.3,67.0,71.5,73.1,73.0,71.5])[1 + (${k}) % 6] + (i % 100) * 0.001`;
  await q(`INSERT INTO "User"(id,role,name,email,phone,"passwordHash","accountStatus","isAcceptingBids","avgRating","completedTripsCount","lastLat","lastLng","lastLocationAt","emailVerifiedAt","updatedAt")
    SELECT ${id(1, 'i')},'CARGO_OWNER','Owner '||i,'o'||i||'@load.pk','+9231'||lpad(i::text,8,'0'),'x','ACTIVE',false,0,0,null,null,null,${now},${now} FROM generate_series(1,${T.owners}) i`);
  await q(`INSERT INTO "User"(id,role,name,email,phone,"passwordHash","accountStatus","isAcceptingBids","avgRating","completedTripsCount","lastLat","lastLng","lastLocationAt","emailVerifiedAt","updatedAt")
    SELECT ${id(2, 'i')},'DRIVER','Driver '||i,'d'||i||'@load.pk','+9232'||lpad(i::text,8,'0'),'x','VERIFIED',true,(i%50)/10.0,i%40,${lat('i')},${lng('i')},${now},${now},${now} FROM generate_series(1,${T.drivers}) i`);
  await q(`INSERT INTO "Vehicle"(id,"ownerId","registrationNumberEncrypted","registrationNumberIv","registrationNumberTag","registrationNumberHash","vehicleType","ratedCapacity",model,year,"availabilityStatus","updatedAt")
    SELECT ${id(3, 'i')},${id(2, 'i')},'x','x','x','load'||i,(ARRAY['OPEN_BODY','MAZDA_MGV','HEAVY_SIX_WHEELER'])[1+i%3]::"VehicleType",(ARRAY[3,8,16])[1+i%3],'Hino',2020,
    (CASE WHEN i <= ${T.vehicles} THEN 'AVAILABLE' ELSE 'INACTIVE' END)::"VehicleAvailability",${now} FROM generate_series(1,${T.drivers}) i`);
  // the newest shipments are open; the rest are finished work of the past year
  await q(`INSERT INTO "Shipment"(id,"shipmentNumber","cargoOwnerId","pickupAddress","pickupLat","pickupLng","dropoffAddress","dropoffLat","dropoffLng","cargoType","cargoWeight","requiredVehicleType","expectedDeliveryDate","distanceKm","durationMinutes","routePolyline",status,"completedAt","createdAt","updatedAt")
    SELECT ${id(4, 'i')},'SH-LOAD-'||i,${id(1, `1 + i % ${T.owners}`)},${place('i')},${lat('i')},${lng('i')},${place('i+1+i%5')},${lat('i+1+i%5')},${lng('i+1+i%5')},'CONSTRUCTION_MATERIAL',1+(i%20)/10.0,
    'OPEN_BODY',(CASE WHEN i <= ${T.open} THEN ${now} + interval '5 days' ELSE ${now} - interval '1 day' END),400,420,repeat('p',2000),(CASE WHEN i <= ${T.open} THEN 'PENDING' WHEN i % 10 = 0 THEN 'CANCELLED' ELSE 'COMPLETED' END)::"ShipmentStatus",
    (CASE WHEN i > ${T.open} AND i % 10 <> 0 THEN ${now} - (i % 360) * interval '1 day' END),${now} - (CASE WHEN i <= ${T.open} THEN (i % 48) * interval '1 hour' ELSE (3 + i % 360) * interval '1 day' END),${now} - (i % 360) * interval '1 day'
    FROM generate_series(1,${T.shipments}) i`);
  await q(`INSERT INTO "Bid"(id,"shipmentId","bidderId","vehicleId","offeredVehicleType","proposedFare","estimatedDeliveryTime",status,"createdAt","updatedAt")
    SELECT ${id(5, 'i')},${id(4, `1 + i % ${T.shipments}`)},${id(2, `1 + (i * 7 + 1013 * (i / ${T.shipments})) % ${T.drivers}`)},${id(3, `1 + (i * 7 + 1013 * (i / ${T.shipments})) % ${T.drivers}`)},'OPEN_BODY',40000 + i % 9000,${now} + interval '2 days',
    (CASE WHEN 1 + i % ${T.shipments} <= ${T.open} THEN 'ACTIVE' WHEN i <= ${T.shipments} THEN 'ACCEPTED' ELSE 'REJECTED' END)::"BidStatus",${now},${now} FROM generate_series(1,${T.bids}) i`);
  const done = `i > ${T.open} AND i % 10 <> 0`;
  await q(`INSERT INTO "Trip"(id,"shipmentId","driverId","vehicleId","agreedFare","startedAt","completedAt","loadedDistanceKm","createdAt","updatedAt")
    SELECT ${id(6, 'i')},${id(4, 'i')},${id(2, `1 + i % ${T.drivers}`)},${id(3, `1 + i % ${T.drivers}`)},40000,${now} - (1 + i % 360) * interval '1 day',${now} - (i % 360) * interval '1 day',400,${now} - (1 + i % 360) * interval '1 day',${now} - (i % 360) * interval '1 day' FROM generate_series(1,${T.shipments}) i WHERE ${done}`);
  await q(`INSERT INTO "PaymentRecord"(id,"shipmentId","cargoOwnerId","driverId","payeeId","agreedFare","amountReceived",status,"updatedAt")
    SELECT ${id(7, 'i')},${id(4, 'i')},${id(1, `1 + i % ${T.owners}`)},${id(2, `1 + i % ${T.drivers}`)},${id(2, `1 + i % ${T.drivers}`)},40000,40000,'PAID',${now} FROM generate_series(1,${T.shipments}) i WHERE ${done}`);
  // the stored matching results: ten candidates for every shipment ever published
  await q(`INSERT INTO "RecommendationLog"(id,"shipmentId","candidateId","matchScore","matchReasons")
    SELECT 'r' || i || '-' || k,${id(4, 'i')},${id(2, `1 + (i * 13 + k * 101) % ${T.vehicles}`)},20 + (i + k * 7) % 60,ARRAY['Rated capacity satisfies cargo weight','Proximity'] FROM generate_series(1,${T.shipments}) i, generate_series(1,10) k`);
  // 900 finished trips of the last 90 days hold the detailed positions
  const step = Math.ceil(T.positions / 900);
  await q(`INSERT INTO "TripPosition"(id,"tripId","driverId",latitude,longitude,accuracy,"recordedAt")
    SELECT 'p' || t.n || '-' || p,t.id,t."driverId",31+p*0.001,74,10,${now} - interval '20 days' + p * interval '30 seconds' FROM (SELECT id,"driverId",row_number() OVER () n FROM "Trip" ORDER BY id LIMIT 900) t, generate_series(1,${step}) p`);
  for (const { def } of indexes) await q(def);
  for (const t of ['User', 'Vehicle', 'Shipment', 'Bid', 'Trip', 'PaymentRecord', 'RecommendationLog', 'TripPosition']) await q(`ANALYZE "${t}"`);
}, { timeout: 900000, maxWait: 10000 });

/** Users of the test: owners with an open load, drivers on the road with a second free driver identity for bidding. */
async function people() {
  const owners = [];
  const drivers = [];
  const count = Math.floor(USERS / 2);
  const wanted = Array.from({ length: count - 10 }, (_, i) => js(1, i + 2));
  owners.push(...(await prisma.user.findMany({ where: { id: { in: wanted } } })));
  for (let i = 0; i < count; i += 1) {
    const d = await prisma.user.create({ data: userRow(js(8, i), 'DRIVER', 900000000 + i) });
    const vehicle = await prisma.vehicle.create({ data: vehicleRow(js(9, i), d.id, { availabilityStatus: 'ASSIGNED' }) });
    const s = await prisma.shipment.create({
      data: {
        id: js('a', i), shipmentNumber: `SH-ROAD-${i}`, cargoOwnerId: owners[i % owners.length].id, pickupAddress: 'Lahore', pickupLat: 31.5, pickupLng: 74.3, dropoffAddress: 'Islamabad', dropoffLat: 33.7, dropoffLng: 73,
        cargoType: 'CONSTRUCTION_MATERIAL', cargoWeight: 3, requiredVehicleType: 'OPEN_BODY', expectedDeliveryDate: new Date(Date.now() + 86400000 * 3), distanceKm: 380, durationMinutes: 400, status: 'REACHED_PICKUP',
      },
    });
    await prisma.bid.create({ data: { shipmentId: s.id, bidderId: d.id, vehicleId: vehicle.id, offeredVehicleType: 'OPEN_BODY', proposedFare: 1, estimatedDeliveryTime: new Date(), status: 'ACCEPTED' } });
    const trip = await prisma.trip.create({ data: { shipmentId: s.id, driverId: d.id, vehicleId: vehicle.id, agreedFare: 1, startedAt: new Date(), isTrackingActive: true } });
    drivers.push({ token: generateToken(d), tripId: trip.id });
  }
  const free = await prisma.user.findMany({ where: { id: { in: Array.from({ length: count }, (_, i) => js(2, (i + 1) * 3)) } } });
  drivers.forEach((d, i) => { d.free = generateToken(free[i]); });
  const boss = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  return { owners: owners.map((u) => ({ token: generateToken(u) })), drivers, admin: generateToken(boss) };
}

const load = (over = {}) => ({
  pickupAddress: 'Kot Lakhpat, Lahore', pickupLat: 31.47, pickupLng: 74.33, dropoffAddress: 'I-9, Islamabad', dropoffLat: 33.66, dropoffLng: 73.06, cargoType: 'CONSTRUCTION_MATERIAL', cargoWeight: 2.5,
  requiredVehicleType: 'OPEN_BODY', expectedDeliveryDate: new Date(Date.now() + 5 * 86400000).toISOString(), ...over,
});

async function main() {
  const t0 = Date.now();
  if (await prisma.shipment.count({ where: { id: js(4, 1) } })) console.log('already seeded');
  else await seed();
  if (process.argv.includes('--seed-only')) return finish(0);
  console.log(`volume x${VOLUME}: ${T.shipments} shipments, ${T.bids} bids, ${T.owners + T.drivers} users, ${T.positions} positions, ${10 * T.shipments} recommendations, ${T.open} open loads, ${T.vehicles} available vehicles; loaded in ${Math.round((Date.now() - t0) / 1000)} s`);
  const osrm = http.createServer((q, r) => r.end(JSON.stringify({ code: 'Ok', routes: [{ distance: 380000, duration: 24000, geometry: 'p'.repeat(2000) }] }))).listen(OSRM_PORT);
  const server = await startServer(PORT, `http://127.0.0.1:${OSRM_PORT}`);
  const { owners, drivers, admin } = await people();

  const times = {};
  const errors = {};
  let until = 0;
  const run = async (kind, name, promise) => {
    const r = await promise.catch((e) => ({ status: e.code || 'ERR', ms: 0 }));
    if (r.status >= 200 && r.status < 300) (times[`${kind} ${name}`] = times[`${kind} ${name}`] || []).push(r.ms);
    else { const k = `${name} ${r.status} ${r.json?.error?.code || ''}`; errors[k] = (errors[k] || 0) + 1; }
    return r;
  };
  const think = () => sleep(1000 + Math.random() * 2000);
  const user = async (i, actions) => {
    const ip = `10.${i >> 8}.${i & 255}.1`;
    await sleep(Math.random() * 3000);
    for (let k = i; Date.now() < until; k += 1) { await actions[k % actions.length](ip); await think(); }
  };
  const get = (name, route, token, ip) => run('read', name, call(PORT, 'GET', route, { token, ip }));
  const send = (name, route, token, ip, body) => run('write', name, call(PORT, 'POST', route, { token, ip, body }));

  until = Date.now() + 5000; // warm-up, not measured
  await Promise.all(owners.slice(0, 20).map((o, i) => user(i, [(ip) => get('shipment list', '/shipments', o.token, ip)])));
  for (const k of Object.keys(times)) delete times[k];

  until = Date.now() + SECONDS * 1000;
  const jobs = [];
  owners.forEach((o, i) => {
    let mine;
    let accepted = false;
    jobs.push(user(i, [
      (ip) => get('shipment list', '/shipments', o.token, ip),
      async (ip) => { if (mine) return; const r = await send('publication', '/shipments', o.token, ip, load()); mine = r.json?.data?.id; },
      (ip) => get('shipment with bids', `/shipments/${mine || js(4, i + 1)}`, o.token, ip),
      async (ip) => {
        if (accepted) return;
        accepted = true;
        // accept a waiting bid of this owner's own open load, one never used before
        const s = await prisma.shipment.findFirst({ where: { cargoOwner: { id: js(1, i + 2) }, status: 'PENDING', bids: { some: { status: 'ACTIVE' } } }, include: { bids: { where: { status: 'ACTIVE' } } } });
        if (s) await send('bid acceptance', `/shipments/${s.id}/accept-bid`, o.token, ip, { bidId: s.bids[0].id, expectedFare: s.bids[0].proposedFare });
      },
      (ip) => get('payment records', '/payments', o.token, ip),
      (ip) => get('notifications', '/notifications', o.token, ip),
    ]));
  });
  const sockets = drivers.map((d) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/tracking`, { headers: { Authorization: `Bearer ${d.token}` } });
    ws.on('error', (e) => { errors[`socket ${e.message}`] = 1; });
    ws.on('open', () => { d.timer = setInterval(() => ws.send(JSON.stringify({ action: 'LOCATION_UPDATE', tripId: d.tripId, latitude: 32, longitude: 74, accuracy: 10 })), 30000 * (0.5 + Math.random() / 2)); });
    return ws;
  });
  drivers.forEach((d, i) => {
    let open = [];
    let step = 0;
    let bidden = false;
    jobs.push(user(1000 + i, [
      async (ip) => { const r = await get('matched loads', '/driver/matched-shipments', d.free, ip); open = r.json?.data || []; },
      async (ip) => { const s = open.find((x) => !x.myBid); if (!s || bidden) return; bidden = true; await send('bid submission', '/driver/bids', d.free, ip, { shipmentId: s.id, proposedFare: 41000, estimatedDeliveryTime: new Date(Date.now() + 86400000).toISOString() }); },
      (ip) => get('active trip', '/driver/active-trip', d.token, ip),
      async (ip) => { const s = ['CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'][step]; step += 1; if (s) await send('status change', `/driver/trips/${d.tripId}/status`, d.token, ip, { status: s }); },
      (ip) => get('notifications', '/notifications', d.token, ip),
    ]));
  });
  for (let i = 0; i < 10; i += 1) {
    jobs.push(user(2000 + i, [
      (ip) => get('admin shipment list', '/admin/shipments', admin, ip), (ip) => get('admin user list', '/admin/users', admin, ip),
      (ip) => get('platform summary', '/analytics/platform-summary', admin, ip), (ip) => get('exceptional shipments', '/admin/shipments/exceptional', admin, ip),
    ]));
  }
  await Promise.all(jobs);
  drivers.forEach((d) => clearInterval(d.timer));
  sockets.forEach((s) => s.close());

  let failed = 0;
  for (const kind of ['read', 'write']) {
    const limit = kind === 'read' ? 2000 : 3000;
    const all = [];
    for (const [name, list] of Object.entries(times).filter(([k]) => k.startsWith(kind)).sort()) {
      all.push(...list);
      const p95 = percentile(list, 95);
      if (p95 > limit) failed += 1;
      console.log(`${name.padEnd(30)} n=${String(list.length).padStart(5)}  median ${percentile(list, 50).toFixed(0).padStart(5)} ms  95% ${p95.toFixed(0).padStart(5)} ms${p95 > limit ? '  TOO SLOW' : ''}`);
    }
    console.log(`${kind.toUpperCase()}S together: n=${all.length}, 95% ${percentile(all, 95).toFixed(0)} ms (limit ${limit} ms)`);
  }
  console.log('errors:', JSON.stringify(errors));

  // PER-9: the queries behind the shipment list, the bid list and matching, each run alone at this volume
  const { computeRecommendationsForShipment } = require('../../src/modules/matching/matching.service');
  const timed = async (name, fn, limit = 500) => {
    const list = [];
    for (let i = 0; i < 20; i += 1) { const s = performance.now(); await fn(i); list.push(performance.now() - s); }
    const p95 = percentile(list, 95);
    if (p95 > limit) failed += 1;
    console.log(`query ${name}: median ${percentile(list, 50).toFixed(0)} ms, 95% ${p95.toFixed(0)} ms (limit ${limit} ms)${p95 > limit ? '  TOO SLOW' : ''}`);
  };
  await timed('shipment list', (i) => prisma.shipment.findMany({ where: { cargoOwnerId: js(1, i + 5) }, orderBy: { createdAt: 'desc' }, take: 20, omit: { routePolyline: true }, include: { bids: { where: { status: 'ACTIVE' } }, paymentRecord: true, trip: true } }));
  await timed('bid list', (i) => prisma.bid.findMany({ where: { shipmentId: js(4, i + 5) }, include: { bidder: true }, orderBy: { proposedFare: 'asc' } }));
  // matching runs several queries; the limit is for each of them, and the whole run has the 10 seconds of PER-6
  const statements = [];
  prisma.$on('query', (e) => statements.push(e.duration));
  await timed('matching, whole run', (i) => computeRecommendationsForShipment(js(4, 1500 + i)), 10000);
  await sleep(200);
  const slowest = Math.max(...statements);
  if (slowest > 500) failed += 1;
  console.log(`query matching, slowest of its ${statements.length} statements: ${slowest} ms (limit 500 ms)${slowest > 500 ? '  TOO SLOW' : ''}`);
  server.kill('SIGKILL');
  osrm.close();
  // a load or vehicle that another user took first is a correct refusal (409), not a fault
  const faults = Object.keys(errors).filter((k) => !k.includes(' 409 '));
  console.log(failed || faults.length || !times['write bid acceptance'] ? 'NF-08 server part: CHECK THE LINES ABOVE' : 'NF-08 server part PASSED');
  return finish(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); return finish(1); });
