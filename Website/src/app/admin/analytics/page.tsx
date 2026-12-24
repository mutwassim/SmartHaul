'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { StatsCard } from '../../../components/ui/StatsCard';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { BarChart3, Download, TrendingDown, FileCheck, Users, Truck, UserCheck, Building2 } from 'lucide-react';
import { friendlyError } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';

interface Utilisation {
  completedTrips: number;
  loadedDistanceKm: number;
  emptyDistanceKm: number;
  totalDistanceKm: number;
  emptyRunningPercentage: number;
  measuredLegs: number;
}

interface VehicleUtilisation extends Utilisation {
  vehicleId: string;
  model: string | null;
  vehicleType: string | null;
  ownerName: string | null;
}

interface FleetUtilisation extends Utilisation {
  ownerId: string;
  ownerName: string | null;
  ownerRole: string | null;
  vehicleCount: number;
}

const km = (n: number | undefined) => `${(n ?? 0).toLocaleString()} km`;

const utilisationColumns = <T extends Utilisation>(): Column<T>[] => [
  { header: 'Trips', accessor: 'completedTrips', sortable: true },
  { header: 'Total Distance', accessor: 'totalDistanceKm', sortable: true, render: (r) => km(r.totalDistanceKm) },
  { header: 'Loaded', accessor: 'loadedDistanceKm', sortable: true, render: (r) => km(r.loadedDistanceKm) },
  { header: 'Empty (estimated minimum)', accessor: 'emptyDistanceKm', sortable: true, render: (r) => km(r.emptyDistanceKm) },
  { header: 'Empty Share', accessor: 'emptyRunningPercentage', sortable: true, render: (r) => `${r.emptyRunningPercentage}%` },
];

export default function AnalyticsPage() {
  const notify = useToast();
  const [summary, setSummary] = useState<any>(null);
  const [throughput, setThroughput] = useState<any>(null);
  const [routeDemand, setRouteDemand] = useState<any[]>([]);
  const [emptyRunning, setEmptyRunning] = useState<any>(null);
  const [payments, setPayments] = useState<any>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchAnalyticsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const fetchAnalyticsData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // The period applies to route demand (creation date) and utilisation (completion date) (FR-AR-3, FR-AR-6)
      const period = new URLSearchParams();
      if (from) period.set('from', from);
      if (to) period.set('to', to);
      const qs = period.toString() ? `?${period.toString()}` : '';
      const [sm, tp, rd, er, pm] = await Promise.all([
        api.get<any>('/analytics/platform-summary'),
        api.get<any>('/analytics/verifications'),
        api.get<any[]>(`/analytics/route-demand${qs}`),
        api.get<any>(`/analytics/empty-running${qs}`),
        api.get<any>(`/analytics/payments${qs}`),
      ]);
      setPayments(pm);
      setSummary(sm);
      setThroughput(tp);
      setRouteDemand(rd || []);
      setEmptyRunning(er);
    } catch (err) {
      setError(friendlyError(err, 'Could not load the reports'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      // Sent with the session token; the export route is for administrators only (FR-AR-5)
      await api.download('/analytics/export?reportType=shipments', 'shipments_report.csv');
    } catch (err) {
      notify('We couldn’t export the shipment report. Please try again.', 'error');
    }
  };

  const vehicleColumns: Column<VehicleUtilisation>[] = [
    {
      header: 'Vehicle',
      render: (v) => (
        <div>
          <strong>{v.model || 'Vehicle'}</strong>
          <span style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            {(v.vehicleType || '').replace(/_/g, ' ')}
            {v.ownerName ? ` · ${v.ownerName}` : ''}
          </span>
        </div>
      ),
    },
    ...utilisationColumns<VehicleUtilisation>(),
  ];

  const fleetColumns: Column<FleetUtilisation>[] = [
    {
      header: 'Fleet',
      render: (f) => (
        <div>
          <strong>{f.ownerName || 'Fleet'}</strong>
          <span style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            {f.ownerRole === 'DRIVER' ? 'Owner-driver' : 'Fleet owner'} · {f.vehicleCount} vehicle{f.vehicleCount === 1 ? '' : 's'}
          </span>
        </div>
      ),
    },
    ...utilisationColumns<FleetUtilisation>(),
  ];

  const users = summary?.users || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">
            Platform Analytics & Reporting (MOD-9, FR-AR-1 to FR-AR-6)
          </h1>
          <p className="page-sub">
            Users and verification, corridor demand and vehicle utilisation. Reports are read-only.
          </p>
        </div>

        <button className="btn btn-primary" style={{ gap: '8px', padding: '10px 18px' }} onClick={handleExportCSV}>
          <Download size={16} />
          <span>Export Shipment Report CSV</span>
        </button>
      </div>

      {error && <p style={{ color: 'var(--accent-rose)', fontSize: '0.875rem' }}>{error}</p>}

      {/* Users, vehicles and verification (FR-AR-1) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
        <StatsCard title="Cargo Owners" value={users.cargoOwners ?? 0} icon={Users} color="blue" href="/admin/users" />
        <StatsCard title="Drivers" value={users.drivers ?? 0} icon={UserCheck} color="cyan" href="/admin/users" />
        <StatsCard title="Fleet Owners" value={users.fleetOwners ?? 0} icon={Building2} color="purple" href="/admin/users" />
        <StatsCard title="Vehicles" value={summary?.vehicles?.total ?? 0} icon={Truck} color="emerald" />
        <StatsCard
          title="Accounts Awaiting Verification"
          value={users.pendingVerifications ?? 0}
          icon={FileCheck}
          color="amber"
          href="/admin/verifications"
        />
        <StatsCard
          title="Verification Documents"
          value={throughput?.total ?? 0}
          subtitle={`${throughput?.pending ?? 0} pending · ${throughput?.approved ?? 0} approved · ${throughput?.rejected ?? 0} rejected`}
          icon={FileCheck}
          color="rose"
        />
      </div>

      {/* Reporting period (FR-AR-3, FR-AR-6) */}
      <div className="glass-card" style={{ padding: '16px 24px', display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>Reporting Period</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            Applies to corridor demand, vehicle utilisation and payment records. Leave empty for all time.
          </p>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.875rem' }}>
          From
          <input className="form-input" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.875rem' }}>
          To
          <input className="form-input" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        {(from || to) && (
          <button className="btn btn-secondary" onClick={() => { setFrom(''); setTo(''); }}>
            Clear
          </button>
        )}
      </div>

      {/* Payment records and settled amounts, as recorded by the parties (FR-PM-8) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <StatsCard
          title="Agreed Fares (Booked)"
          value={`Rs. ${(payments?.agreedFarePKR ?? 0).toLocaleString()}`}
          subtitle={`${payments?.recordCount ?? 0} payment records in period`}
          icon={BarChart3}
          color="blue"
        />
        <StatsCard
          title="Recorded as Received"
          value={`Rs. ${(payments?.recordedReceivedPKR ?? 0).toLocaleString()}`}
          subtitle={`Outstanding Rs. ${(payments?.outstandingPKR ?? 0).toLocaleString()}`}
          icon={TrendingDown}
          color="emerald"
        />
        <StatsCard
          title="Payment Status"
          value={`${payments?.byStatus?.PAID ?? 0} paid`}
          subtitle={`${payments?.byStatus?.PARTIAL ?? 0} partial · ${payments?.byStatus?.PENDING ?? 0} pending · ${payments?.frozenByDispute ?? 0} frozen by dispute`}
          icon={FileCheck}
          color="amber"
        />
      </div>

      {/* Utilisation totals (FR-AR-6) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
        <StatsCard
          title="Empty Running Share"
          value={`${emptyRunning?.emptyRunningPercentage ?? 0}%`}
          subtitle={`${km(emptyRunning?.estimatedEmptyDistanceKm)} empty of ${km(emptyRunning?.estimatedTotalDistanceKm)}`}
          icon={TrendingDown}
          color="emerald"
        />
        <StatsCard
          title="Completed Trips in Period"
          value={emptyRunning?.totalCompletedTrips ?? 0}
          subtitle={`Loaded distance: ${km(emptyRunning?.totalLoadedDistanceKm)}`}
          icon={BarChart3}
          color="blue"
        />
      </div>
      {emptyRunning?.basis && (
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: '-16px' }}>{emptyRunning.basis}</p>
      )}

      <DataTable
        title="Utilisation by Fleet"
        columns={fleetColumns}
        data={emptyRunning?.byFleet || []}
        keyExtractor={(f) => f.ownerId}
        searchable={false}
        isLoading={isLoading}
        emptyMessage="No completed trips in this period."
        emptyImage="/images/empty-history.png"
      />

      <DataTable
        title="Utilisation by Vehicle"
        columns={vehicleColumns}
        data={emptyRunning?.byVehicle || []}
        keyExtractor={(v) => v.vehicleId}
        searchable={false}
        isLoading={isLoading}
        emptyMessage="No completed trips in this period."
        emptyImage="/images/empty-history.png"
      />

      {/* Corridor demand (FR-AR-3) */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '16px' }}>
          Freight Corridor Demand
        </h3>

        {routeDemand.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No shipments in this period.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {routeDemand.slice(0, 15).map((route, idx) => (
              <div
                key={route.corridor}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 16px',
                  backgroundColor: 'var(--bg-secondary)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--bg-tertiary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8125rem',
                      fontWeight: 700,
                    }}
                  >
                    #{idx + 1}
                  </span>
                  <strong style={{ fontSize: '0.9rem' }}>{route.corridor}</strong>
                </div>

                <span className="badge" style={{ backgroundColor: 'var(--primary-glow)', color: 'var(--primary)' }}>
                  {route.shipmentCount} shipments
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
