'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api } from '@/services/api';
import StatusBadge from '@/components/ui/StatusBadge';
import { decodePolyline } from '@/components/ui/RouteMap';
import { ErrorBanner, EmptyState } from '../../../components/ui/States';
import { friendlyError, humanise } from '../../../utils/messages';
import { Truck, User, AlertTriangle, RefreshCw, Clock, Navigation, Pause, Play } from 'lucide-react';

interface LiveTripData {
  tripId: string;
  shipment: {
    id: string;
    shipmentNumber: string;
    status: string;
    pickupAddress: string;
    dropoffAddress: string;
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    routePolyline: string | null;
    isDistanceApproximate: boolean;
  };
  driver: {
    id: string;
    name: string;
    phone: string;
  };
  vehicle: {
    id: string;
    model: string;
    type: string;
  };
  lastKnownPosition: {
    latitude: number;
    longitude: number;
    accuracy: number;
    recordedAt: string;
  } | null;
  isInterrupted: boolean;
}

/** Names come from user accounts, so they are escaped before going into the map popup. */
const esc = (text: string) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function FleetLiveMapPage() {
  const { t, isRTL } = useLanguage();
  const [trips, setTrips] = useState<LiveTripData[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<any>(null);
  const markersRef = useRef<Record<string, any>>({});

  const fetchLiveMapData = async () => {
    setLoadError(null);
    try {
      setLoading(true);
      const data = await api.get<LiveTripData[]>('/fleet/live-map');
      setTrips(data || []);
      setLoadedOnce(true);
      setLastRefreshed(new Date());
      if (data && data.length > 0 && !selectedTripId) {
        setSelectedTripId(data[0].tripId);
      }
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveMapData();
  }, []);

  // Polling interval
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchLiveMapData();
    }, 15000); // 15s refresh
    return () => clearInterval(interval);
  }, [autoRefresh]);

  // Initialize Leaflet Map
  useEffect(() => {
    let isMounted = true;

    async function initLeaflet() {
      if (typeof window === 'undefined' || !mapRef.current) return;

      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');

      if (!leafletMapRef.current && mapRef.current) {
        const map = L.map(mapRef.current).setView([30.3753, 69.3451], 6); // Centered on Pakistan

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 18,
        }).addTo(map);

        leafletMapRef.current = map;
      }

      if (!leafletMapRef.current) return;
      const map = leafletMapRef.current;

      // Clear existing markers
      Object.values(markersRef.current).forEach((m: any) => map.removeLayer(m));
      markersRef.current = {};

      const bounds: any[] = [];

      trips.forEach((trip) => {
        // Planned route with pickup and drop-off under each truck (FR-RT-3)
        const s = trip.shipment;
        if (s.pickupLat != null && s.dropoffLat != null) {
          const road = s.routePolyline ? decodePolyline(s.routePolyline) : [];
          const line: [number, number][] = road.length > 1 ? road : [[s.pickupLat, s.pickupLng], [s.dropoffLat, s.dropoffLng]];
          markersRef.current[`route-${trip.tripId}`] = L.polyline(line, {
            color: '#6a685f',
            weight: 3,
            opacity: 0.8,
            ...(road.length > 1 ? {} : { dashArray: '8 8' }),
          }).addTo(map);
          const end = (color: string) =>
            L.divIcon({
              className: '',
              html: `<div style="background:${color};width:12px;height:12px;border-radius:50%;border:2px solid white"></div>`,
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            });
          markersRef.current[`pickup-${trip.tripId}`] = L.marker([s.pickupLat, s.pickupLng], { icon: end('#146b2e'), title: t('Pickup') }).addTo(map);
          markersRef.current[`dropoff-${trip.tripId}`] = L.marker([s.dropoffLat, s.dropoffLng], { icon: end('#a61b1b'), title: t('Drop-off') }).addTo(map);
          bounds.push([s.pickupLat, s.pickupLng], [s.dropoffLat, s.dropoffLng]);
        }

        if (!trip.lastKnownPosition) return;

        const { latitude, longitude } = trip.lastKnownPosition;
        bounds.push([latitude, longitude]);

        const markerColor = trip.isInterrupted ? '#a61b1b' : '#111311';

        const customIcon = L.divIcon({
          className: 'custom-truck-marker',
          html: `
            <div style="
              background: ${markerColor};
              width: 36px;
              height: 36px;
              border-radius: 50%;
              border: 3px solid white;
              box-shadow: 0 4px 10px rgba(0,0,0,0.3);
              display: flex;
              align-items: center;
              justify-content: center;
              color: white;
              cursor: pointer;
            ">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="1" y="3" width="15" height="13"></rect>
                <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                <circle cx="5.5" cy="18.5" r="2.5"></circle>
                <circle cx="18.5" cy="18.5" r="2.5"></circle>
              </svg>
            </div>
          `,
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });

        const marker = L.marker([latitude, longitude], { icon: customIcon }).addTo(map);

        marker.bindPopup(`
          <div style="font-family: inherit; min-width: 190px; font-size: 14px; line-height: 1.5; color: #4b4a43;">
            <div style="font-weight: 800; font-size: 16px; color: #111311;">${esc(trip.shipment.shipmentNumber)}</div>
            <div>${esc(trip.driver.name)}, ${esc(trip.vehicle.model)}</div>
            <div>${esc(t(humanise(trip.shipment.status)))}</div>
            <div style="color: ${trip.isInterrupted ? '#a61b1b' : '#146b2e'}; font-weight: 700;">
              ${trip.isInterrupted ? 'No signal for over 2 minutes' : 'Live position'}
            </div>
          </div>
        `);

        marker.on('click', () => {
          setSelectedTripId(trip.tripId);
        });

        markersRef.current[trip.tripId] = marker;
      });

      if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
    }

    initLeaflet();

    return () => {
      isMounted = false;
    };
    // t() only changes with the language, which isRTL already tracks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trips, isRTL]);

  // Pan to selected trip
  const handleSelectTrip = (trip: LiveTripData) => {
    setSelectedTripId(trip.tripId);
    if (leafletMapRef.current && trip.lastKnownPosition) {
      leafletMapRef.current.flyTo([trip.lastKnownPosition.latitude, trip.lastKnownPosition.longitude], 12, {
        animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        duration: 0.8,
      });
      const marker = markersRef.current[trip.tripId];
      if (marker) {
        marker.openPopup();
      }
    }
  };

  const selectedTrip = trips.find((trip) => trip.tripId === selectedTripId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div>
        <div>
          <h1 className="page-title">{isRTL ? 'بیڑے کا لائیو ٹریکنگ نقشہ' : 'Live map'}</h1>
          <p className="page-sub">
            {isRTL
              ? `${trips.length} فعال گاڑیاں لائیو جی پی ایس پر موجود ہیں`
              : !loadedOnce
                ? 'Where your trucks are right now.'
                : `${trips.length} ${trips.length === 1 ? 'truck is' : 'trucks are'} on a trip right now.`}
          </p>
        </div>

        <div className="row-actions" style={{ alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className="btn btn-secondary"
            aria-label={autoRefresh ? t('Pause automatic updates') : t('Resume automatic updates')}
          >
            {autoRefresh ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {autoRefresh ? t('Updating every 15 s') : t('Paused')}
          </button>

          <button type="button" onClick={fetchLiveMapData} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={18} className={loading ? 'spin' : ''} aria-hidden="true" />
            {isRTL ? 'تازہ کریں' : 'Refresh'}
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchLiveMapData(); }} />}

      {/* Trip list beside the map */}
      <div className="live-layout">
        <section className="card live-list" aria-label={isRTL ? 'فعال ٹرپس' : 'Active trips'}>
          <div className="live-list-head">
            <h2 className="section-title">
              {isRTL ? 'فعال ٹرپس' : 'Active trips'}
            </h2>
            <span className="quiet num" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={14} aria-hidden="true" />
              {lastRefreshed.toLocaleTimeString()}
            </span>
          </div>

          <div className="live-list-body">
            {!loadedOnce && loading ? (
              [0, 1, 2].map((n) => (
                <div key={n} className="skeleton" aria-hidden="true" style={{ height: '112px', flex: 'none', borderRadius: '18px' }} />
              ))
            ) : trips.length === 0 ? (
              !loadError && (
                <EmptyState
                  icon={Truck}
                  title={t('No trucks on a trip')}
                  message={t('A truck appears here as soon as its driver starts a trip.')}
                />
              )
            ) : (
              trips.map((trip) => (
                <button
                  key={trip.tripId}
                  type="button"
                  className="live-trip"
                  aria-pressed={trip.tripId === selectedTripId}
                  onClick={() => handleSelectTrip(trip)}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="cell-main num">{trip.shipment.shipmentNumber}</span>
                    <StatusBadge status={trip.shipment.status} size="sm" />
                  </span>
                  <span className="live-trip-line">
                    <User size={16} aria-hidden="true" />
                    <span>{trip.driver.name}, <span className="num">{trip.driver.phone}</span></span>
                  </span>
                  <span className="live-trip-line">
                    <Truck size={16} aria-hidden="true" />
                    <span>{trip.vehicle.model}</span>
                  </span>
                  {trip.isInterrupted ? (
                    <span className="tag tag-red" style={{ alignSelf: 'flex-start' }}>
                      <AlertTriangle size={14} aria-hidden="true" />
                      {t('No signal for over 2 minutes')}
                    </span>
                  ) : (
                    <span className="tag tag-green" style={{ alignSelf: 'flex-start' }}>
                      <Navigation size={14} aria-hidden="true" />
                      {trip.lastKnownPosition ? t('Live position') : t('Waiting for the first position')}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </section>

        <div className="live-map-wrap">
          <div className="live-map">
            <div ref={mapRef} className="live-canvas" />
          </div>

          {/* Selected trip */}
          {selectedTrip && (
            <div className="live-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <strong className="num" style={{ fontSize: '1.0625rem', color: 'var(--saffron)' }}>{selectedTrip.shipment.shipmentNumber}</strong>
                <StatusBadge status={selectedTrip.shipment.status} size="sm" />
              </div>
              <dl>
                <dt>{t('From')}</dt>
                <dd>{selectedTrip.shipment.pickupAddress}</dd>
                <dt>{t('To')}</dt>
                <dd>{selectedTrip.shipment.dropoffAddress}</dd>
                <dt>{t('Vehicle')}</dt>
                <dd>{selectedTrip.vehicle.model} ({t(humanise(selectedTrip.vehicle.type))})</dd>
                {selectedTrip.lastKnownPosition && (
                  <>
                    <dt>{t('Last seen')}</dt>
                    <dd className="num">
                      {new Date(selectedTrip.lastKnownPosition.recordedAt).toLocaleTimeString()}{' '}{t('at')}{' '}
                      {selectedTrip.lastKnownPosition.latitude.toFixed(4)}, {selectedTrip.lastKnownPosition.longitude.toFixed(4)}
                    </dd>
                  </>
                )}
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
