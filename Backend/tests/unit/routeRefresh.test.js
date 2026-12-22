/**
 * FR-RT-5: an approximate distance is replaced once the routing service answers again,
 * and a road-based route is never requested again.
 */
jest.mock('../../src/config/db', () => ({ shipment: { update: jest.fn() } }));
jest.mock('../../src/services/osrm.service', () => ({ getRoute: jest.fn() }));

const prisma = require('../../src/config/db');
const { getRoute } = require('../../src/services/osrm.service');
const { refreshApproximateRoute } = require('../../src/services/routeRefresh.service');

const base = { pickupLat: 31.5, pickupLng: 74.3, dropoffLat: 33.7, dropoffLng: 73.1, distanceKm: 390, durationMinutes: 300 };

beforeEach(() => jest.clearAllMocks());

test('a road-based route uses the cache and makes no routing request', async () => {
  const s = { ...base, id: 'road', isDistanceApproximate: false, routePolyline: 'abc' };
  expect(await refreshApproximateRoute(s)).toBe(s);
  expect(getRoute).not.toHaveBeenCalled();
});

test('an approximate route is replaced and stored when routing answers', async () => {
  getRoute.mockResolvedValue({ distanceKm: 377.4, durationMinutes: 290, polyline: 'enc', isDistanceApproximate: false });
  const s = { ...base, id: 'approx1', isDistanceApproximate: true, routePolyline: null };
  const out = await refreshApproximateRoute(s);
  expect(out).toMatchObject({ distanceKm: 377.4, durationMinutes: 290, routePolyline: 'enc', isDistanceApproximate: false });
  expect(prisma.shipment.update).toHaveBeenCalledWith({
    where: { id: 'approx1' },
    data: { distanceKm: 377.4, durationMinutes: 290, routePolyline: 'enc', isDistanceApproximate: false },
  });
});

test('while routing is still down the shipment stays approximate and is not retried at once', async () => {
  getRoute.mockResolvedValue({ distanceKm: 400, durationMinutes: 320, polyline: null, isDistanceApproximate: true });
  const s = { ...base, id: 'approx2', isDistanceApproximate: true, routePolyline: null };
  expect(await refreshApproximateRoute(s)).toBe(s);
  expect(await refreshApproximateRoute(s)).toBe(s);
  expect(getRoute).toHaveBeenCalledTimes(1);
  expect(prisma.shipment.update).not.toHaveBeenCalled();
});

test('a routing error leaves the shipment unchanged', async () => {
  getRoute.mockRejectedValue(new Error('timeout'));
  const s = { ...base, id: 'approx3', isDistanceApproximate: true };
  expect(await refreshApproximateRoute(s)).toBe(s);
});
