// A local routing server that speaks the OSRM route format, so a test can stop it, slow it and start it again.
// The application still makes a real HTTP request; only the address differs.
const http = require('http');
const env = require('../src/config/env');
const { calculateHaversineDistance } = require('../src/services/osrm.service');

const stub = { requests: 0, delayMs: 0 };
let server;
let port = 0;

function answer(req, res) {
  stub.requests += 1;
  const [from, to] = req.url.split('/driving/')[1].split('?')[0].split(';').map((p) => p.split(',').map(Number));
  const km = calculateHaversineDistance(from[1], from[0], to[1], to[0]).distanceKm * 1.2;
  const body = JSON.stringify({ code: 'Ok', routes: [{ distance: km * 1000, duration: (km / 60) * 3600, geometry: 'stub_polyline' }] });
  setTimeout(() => res.end(body), stub.delayMs);
}

stub.start = () =>
  new Promise((resolve) => {
    server = http.createServer(answer).listen(port, '127.0.0.1', () => {
      port = server.address().port;
      env.OSRM_BASE_URL = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

stub.stop = () =>
  new Promise((resolve) => {
    if (!server || !server.listening) return resolve();
    server.close(resolve);
    return server.closeAllConnections();
  });

module.exports = stub;
