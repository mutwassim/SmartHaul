'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { api } from '../../services/api';
import { StatsCard } from '../../components/ui/StatsCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorBanner, EmptyState } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';
import { useAuth } from '../../context/AuthContext';
import {
  Truck,
  ClipboardCheck,
  Navigation,
  Wallet,
  Gauge,
  ArrowRight,
  Plus,
  Search,
  MapPin,
} from 'lucide-react';

export default function FleetDashboardPage() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [liveMap, setLiveMap] = useState<any[]>([]);
  const [utilization, setUtilization] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { user } = useAuth();

  useEffect(() => {
    fetchFleetData();
  }, []);

  const fetchFleetData = async () => {
    setLoadError(null);
    try {
      const [vData, lmData, utData] = await Promise.all([
        api.get<any[]>('/fleet/vehicles'),
        api.get<any[]>('/fleet/live-map'),
        api.get<any[]>('/fleet/reports/vehicle-utilization'),
      ]);
      setVehicles(vData || []);
      setLiveMap(lmData || []);
      setUtilization(utData || []);
    } catch (err) {
      console.error('Error fetching fleet dashboard data:', err);
      setLoadError(friendlyError(err, 'We couldn’t load your fleet dashboard. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const totalVehicles = vehicles.length;
  const assignedVehicles = vehicles.filter((v) => v.availabilityStatus === 'ASSIGNED').length;
  const activeDeliveries = liveMap.length;

  const avgUtilization =
    utilization.length > 0
      ? Math.round(utilization.reduce((acc, u) => acc + (u.emptyRunningPercentage || 0), 0) / utilization.length)
      : 0;

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const firstName = user?.name?.split(' ')[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '1280px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <p style={{ color: 'var(--text-meta)', fontSize: '0.9375rem' }}>
            {today}
            {firstName ? ` · Hello, ${firstName}` : ''}
          </p>
          <h1 style={{ fontSize: 'clamp(2rem, 4vw, 2.5rem)', fontWeight: 800, letterSpacing: '-0.035em', marginTop: '2px' }}>
            Fleet dashboard
          </h1>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/fleet/vehicles" className="btn btn-secondary" style={{ background: 'var(--card)' }}>
            <Plus size={18} aria-hidden="true" />
            <span>Add vehicle</span>
          </Link>
          <Link href="/fleet/bids" className="btn btn-primary">
            <Search size={18} aria-hidden="true" />
            <span>Find loads</span>
          </Link>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => { setIsLoading(true); fetchFleetData(); }} />}

      {/* Headline figures (UI-20) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
        {isLoading ? (
          [0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="card" aria-hidden="true" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="skeleton" style={{ width: '44px', height: '44px', borderRadius: '14px' }} />
              <div className="skeleton" style={{ width: '50%', height: '30px' }} />
              <div className="skeleton" style={{ width: '70%', height: '14px' }} />
            </div>
          ))
        ) : (
          <>
            <StatsCard title="Total vehicles" value={totalVehicles} subtitle="Registered to your fleet" icon={Truck} color="amber" href="/fleet/vehicles" />
            <StatsCard title="Assigned" value={assignedVehicles} subtitle="Committed to bookings" icon={ClipboardCheck} color="blue" href="/fleet/assignments" />
            <StatsCard title="In transit now" value={activeDeliveries} subtitle="Tracked live on the map" icon={Navigation} color="rose" href="/fleet/live-map" />
            <StatsCard title="Loaded distance" value={`${100 - avgUtilization}%`} subtitle="Share of kilometres driven with cargo" icon={Gauge} color="emerald" href="/fleet/reports" />
            <StatsCard title="Payments" value="—" subtitle="Open payments to see recorded amounts" icon={Wallet} color="cyan" href="/fleet/payments" />
          </>
        )}
      </div>

      {/* Active fleet trips (FR-FO-12) */}
      <section className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }} aria-labelledby="on-the-road">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h2 id="on-the-road" style={{ fontSize: '1.375rem', fontWeight: 800 }}>On the road</h2>
            <p style={{ color: 'var(--text-body)', fontSize: '0.9375rem', marginTop: '2px' }}>Trips your vehicles are running right now</p>
          </div>
          <Link href="/fleet/live-map" className="btn btn-secondary">
            <MapPin size={18} aria-hidden="true" />
            <span>Open live map</span>
          </Link>
        </div>

        {isLoading ? (
          <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {[0, 1].map((i) => (
              <div key={i} className="skeleton" style={{ height: '76px', borderRadius: '20px' }} />
            ))}
          </div>
        ) : liveMap.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No trucks on the road right now"
            message={
              totalVehicles > assignedVehicles
                ? `${totalVehicles - assignedVehicles} of your vehicles are free. Find a load to keep them earning.`
                : 'Trips appear here as soon as a driver starts one.'
            }
            action={
              <Link href="/fleet/bids" className="btn btn-dark">
                <span>Find loads</span>
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            }
          />
        ) : (
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {liveMap.map((t) => (
              <li
                key={t.tripId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '16px 18px',
                  background: 'var(--page)',
                  borderRadius: '20px',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1.0625rem', fontVariantNumeric: 'tabular-nums' }}>{t.shipment.shipmentNumber}</strong>
                    <StatusBadge status={t.shipment.status} size="sm" />
                  </div>
                  <p style={{ fontSize: '0.9375rem', color: 'var(--text-body)' }}>
                    {t.driver.name} · {t.vehicle.model} ({t.vehicle.type})
                  </p>
                </div>

                <Link href="/fleet/live-map" className="btn btn-dark" style={{ minHeight: '44px' }}>
                  Track live
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
