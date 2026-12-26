'use client';

import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import { useLanguage } from '../../context/LanguageContext';
import type { Shipment } from '../../types';

// OSRM's polyline format stores successive latitude and longitude deltas at 1e-5 degrees.
function decode(encoded: string): [number, number][] {
  let i = 0, lat = 0, lng = 0;
  const points: [number, number][] = [];
  function delta() {
    let bits = 0;
    for (let shift = 0; shift <= 30 && i < encoded.length; shift += 5) {
      const byte = encoded.charCodeAt(i++) - 63;
      if (byte < 0 || byte > 63) break;
      bits |= (byte & 31) << shift;
      if (byte < 32) return (bits & 1) ? ~(bits >>> 1) : bits >>> 1;
    }
    throw new Error('Incomplete route');
  }
  while (i < encoded.length) {
    lat += delta();
    lng += delta();
    points.push([lat / 100000, lng / 100000]);
  }
  return points;
}

export function ShipmentRoute({ shipment }: { shipment: Shipment }) {
  const { t, language } = useLanguage();
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = element.current;
    if (!host) return;
    let cancelled = false;
    let map: import('leaflet').Map | undefined;
    void import('leaflet').then(L => {
      if (cancelled) return;
      const start: [number, number] = [shipment.pickupLat, shipment.pickupLng];
      const end: [number, number] = [shipment.dropoffLat, shipment.dropoffLng];
      map = L.map(host, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const line = decode(shipment.routePolyline || '');
      if (line.length) L.polyline(line, { color: '#205b95' }).addTo(map);
      L.circleMarker(start, { color: '#15764a', fillOpacity: 1 }).addTo(map).bindTooltip(t('Pickup'));
      L.circleMarker(end, { color: '#ad4320', fillOpacity: 1 }).addTo(map).bindTooltip(t('Drop-off'));
      map.fitBounds([start, ...line, end], { padding: [20, 20], maxZoom: 15 });
    }).catch(() => {
      if (!cancelled) {
        map?.remove();
        map = undefined;
        host.textContent = t('Route unavailable');
      }
    });
    return () => { cancelled = true; map?.remove(); };
    // t is a new function on every render; the language is what changes its text
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shipment, language]);
  return <div ref={element} aria-label={t('Shipment route')} style={{ height: 240, borderRadius: 12, isolation: 'isolate' }} />;
}
