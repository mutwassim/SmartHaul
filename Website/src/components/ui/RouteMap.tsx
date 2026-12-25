'use client';

import React, { useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';

/** Decodes an OSRM route (Google encoded polyline, precision 5) into [lat, lng] points. */
export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let result = 0;
      let shift = 0;
      let byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export interface RouteMapProps {
  pickup: [number, number];
  dropoff: [number, number];
  /** Encoded OSRM route; without one a dashed straight line is drawn and labelled approximate. */
  polyline?: string | null;
  height?: number;
}

/**
 * Road route between pickup and drop-off on OpenStreetMap tiles, with both markers
 * and the tile attribution (FR-RT-3, CON-5).
 */
export function RouteMap({ pickup, dropoff, polyline, height = 260 }: RouteMapProps) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: { remove: () => void } | null = null;
    let cancelled = false;
    (async () => {
      if (!ref.current) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !ref.current) return;
      const m = L.map(ref.current, { scrollWheelZoom: false });
      map = m;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(m);
      const road = polyline ? decodePolyline(polyline) : [];
      const line = road.length > 1 ? road : [pickup, dropoff];
      const route = L.polyline(line, {
        color: '#111311',
        weight: 4,
        ...(road.length > 1 ? {} : { dashArray: '8 8' }),
      }).addTo(m);
      const dot = (color: string) =>
        L.divIcon({
          className: '',
          html: `<div style="background:${color};width:14px;height:14px;border-radius:50%;border:3px solid #111311;box-shadow:0 2px 6px rgba(60,48,10,.3)"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
      L.marker(pickup, { icon: dot('#FFFFFF'), title: 'Pickup' }).addTo(m);
      L.marker(dropoff, { icon: dot('#FFC21A'), title: 'Drop-off' }).addTo(m);
      m.fitBounds(route.getBounds(), { padding: [24, 24] });
    })();
    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [pickup[0], pickup[1], dropoff[0], dropoff[1], polyline]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div ref={ref} style={{ height, width: '100%', borderRadius: 8, overflow: 'hidden', zIndex: 0 }} />
      {!polyline && (
        <p style={{ fontSize: '0.875rem', color: 'var(--text-meta)', marginTop: 6 }}>
          {t('Road route unavailable: the dashed line is a straight-line approximation.')}
        </p>
      )}
    </div>
  );
}

export default RouteMap;
