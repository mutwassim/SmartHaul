'use client';

import React, { useCallback, useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { StatsCard } from '../../../components/ui/StatsCard';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { BarChart3, Download, TrendingDown, FileCheck, Users, Truck, UserCheck, Building2, Navigation, PackageCheck, ShieldAlert } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { ErrorBanner } from '../../../components/ui/States';
import { useToast } from '../../../components/ui/Toast';

interface Utilisation {
  completedTrips: number;
  loadedDistanceKm: number;
  emptyDistanceKm: number;
  totalDistanceKm: number;
  emptyRunningPercentage: number;
  measuredLegs: number;
}

interface Summary {
  users: { cargoOwners: number; drivers: number; fleetOwners: number; pendingVerifications: number };
  vehicles: { total: number };
  shipments: { activeTrips: number; completedDeliveries: number };
  complaints: { open: number };
}

interface Throughput {
  pending: number;
  approved: number;
  rejected: number;
  total: number;
}

interface EmptyRunning {
  totalCompletedTrips: number;
  totalLoadedDistanceKm: number;
  estimatedTotalDistanceKm: number;
  estimatedEmptyDistanceKm: number;
  emptyRunningPercentage: number;
  basis: string;
  byVehicle: VehicleUtilisation[];
  byFleet: FleetUtilisation[];
}

interface PaymentSummary {
  recordCount: number;
  agreedFarePKR: number;
  recordedReceivedPKR: number;
  outstandingPKR: number;
  byStatus: Record<string, number>;
  frozenByDispute: number;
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
  { header: 'Total distance', accessor: 'totalDistanceKm', sortable: true, render: (r) => km(r.totalDistanceKm) },
  { header: 'Loaded', accessor: 'loadedDistanceKm', sortable: true, render: (r) => km(r.loadedDistanceKm) },
  { header: 'Empty (estimated minimum)', accessor: 'emptyDistanceKm', sortable: true, render: (r) => km(r.emptyDistanceKm) },
  { header: 'Empty share', accessor: 'emptyRunningPercentage', sortable: true, render: (r) => `${r.emptyRunningPercentage}%` },
];

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const notify = useToast();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [throughput, setThroughput] = useState<Throughput | null>(null);
  const [routeDemand, setRouteDemand] = useState<{ corridor: string; shipmentCount: number }[]>([]);
  const [emptyRunning, setEmptyRunning] = useState<EmptyRunning | null>(null);
  const [payments, setPayments] = useState<PaymentSummary | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchAnalyticsData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // The period applies to route demand (creation date) and utilisation (completion date) (FR-AR-3, FR-AR-6)
      const period = new URLSearchParams();
      if (from) period.set('from', from);
      if (to) period.set('to', to);
      const qs = period.toString() ? `?${period.toString()}` : '';
      const [sm, tp, rd, er, pm] = await Promise.all([
        api.get<Summary>('/analytics/platform-summary'),
        api.get<Throughput>('/analytics/verifications'),
        api.get<{ corridor: string; shipmentCount: number }[]>(`/analytics/route-demand${qs}`),
        api.get<EmptyRunning>(`/analytics/empty-running${qs}`),
        api.get<PaymentSummary>(`/analytics/payments${qs}`),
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
  }, [from, to]);

  useEffect(() => {
    const initial = window.setTimeout(fetchAnalyticsData, 0);
    return () => window.clearTimeout(initial);
  }, [fetchAnalyticsData]);

  const handleExportCSV = async () => {
    try {
      // Sent with the session token; the export route is for administrators only (FR-AR-5)
      await api.download('/analytics/export?reportType=shipments', 'shipments_report.csv');
    } catch {
      notify('We couldn’t export the shipment report. Please try again.', 'error');
    }
  };

  const vehicleColumns: Column<VehicleUtilisation>[] = [
    {
      header: 'Vehicle',
      render: (v) => (
        <div>
          <strong>{v.model || t('Vehicle')}</strong>
          <span className="cell-sub">
            {t(humanise(v.vehicleType))}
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
          <strong>{f.ownerName || t('Fleet')}</strong>
          <span className="cell-sub">
            {f.ownerRole === 'DRIVER' ? t('Owner-driver') : t('Fleet owner')} · {f.vehicleCount}{' '}{t(f.vehicleCount === 1 ? 'vehicle' : 'vehicles')}
          </span>
        </div>
      ),
    },
    ...utilisationColumns<FleetUtilisation>(),
  ];

  const users = summary?.users;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">
            {t('Platform analytics & reporting')}
          </h1>
          <p className="page-sub">
            {t('Users and verification, corridor demand and vehicle utilisation. Reports are read-only.')}
          </p>
        </div>

        <button className="btn btn-primary" onClick={handleExportCSV}>
          <Download size={18} aria-hidden="true" />
          <span>{t('Export shipments (CSV)')}</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => { void fetchAnalyticsData(); }} />}

      {/* Users, vehicles and verification (FR-AR-1) */}
      <div className="stat-grid stat-grid-3">
        <StatsCard loading={isLoading && !summary} title={t('Cargo owners')} value={users?.cargoOwners ?? 0} icon={Users} color="blue" href="/admin/users" />
        <StatsCard loading={isLoading && !summary} title={t('Drivers')} value={users?.drivers ?? 0} icon={UserCheck} color="cyan" href="/admin/users" />
        <StatsCard loading={isLoading && !summary} title={t('Fleet owners')} value={users?.fleetOwners ?? 0} icon={Building2} color="purple" href="/admin/users" />
        <StatsCard loading={isLoading && !summary} title={t('Vehicles')} value={summary?.vehicles?.total ?? 0} icon={Truck} color="emerald" />
        <StatsCard loading={isLoading && !summary}
          title={t('Accounts awaiting verification')}
          value={users?.pendingVerifications ?? 0}
          icon={FileCheck}
          color="amber"
          href="/admin/verifications"
        />
        <StatsCard loading={isLoading && !summary}
          title={t('Verification documents')}
          value={throughput?.total ?? 0}
          subtitle={t('{0} pending · {1} approved · {2} rejected', [throughput?.pending ?? 0, throughput?.approved ?? 0, throughput?.rejected ?? 0])}
          icon={FileCheck}
          color="rose"
        />
        {/* The rest of the platform summary (FR-AR-4) */}
        <StatsCard loading={isLoading && !summary} title={t('Active trips')} value={summary?.shipments.activeTrips ?? 0} icon={Navigation} color="amber" />
        <StatsCard loading={isLoading && !summary} title={t('Completed deliveries')} value={summary?.shipments.completedDeliveries ?? 0} icon={PackageCheck} color="emerald" href="/admin/shipments?status=COMPLETED" />
        <StatsCard loading={isLoading && !summary} title={t('Open complaints')} value={summary?.complaints.open ?? 0} icon={ShieldAlert} color="rose" href="/admin/shipments?exceptions=1" />
      </div>

      {/* Reporting period (FR-AR-3, FR-AR-6) */}
      <div className="toolbar">
        <div className="toolbar-text">
          <h2 className="section-title">{t('Reporting period')}</h2>
          <p className="panel-sub">
            {t('Applies to corridor demand, vehicle utilisation and payment records. Leave empty for all time.')}
          </p>
        </div>
        <label className="field">
          <span className="form-label">{t('From')}</span>
          <input className="form-input" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span className="form-label">{t('To')}</span>
          <input className="form-input" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        {(from || to) && (
          <button className="btn btn-secondary" onClick={() => { setFrom(''); setTo(''); }}>
            {t('Clear')}
          </button>
        )}
      </div>

      {/* Payment records and settled amounts, as recorded by the parties (FR-PM-8) */}
      <div className="stat-grid">
        <StatsCard loading={isLoading && !summary}
          title={t('Agreed fares')}
          value={`Rs. ${(payments?.agreedFarePKR ?? 0).toLocaleString()}`}
          subtitle={t('{0} payment records in period', [payments?.recordCount ?? 0])}
          icon={BarChart3}
          color="blue"
        />
        <StatsCard loading={isLoading && !summary}
          title={t('Recorded as received')}
          value={`Rs. ${(payments?.recordedReceivedPKR ?? 0).toLocaleString()}`}
          subtitle={t('Outstanding Rs. {0}', [(payments?.outstandingPKR ?? 0).toLocaleString()])}
          icon={TrendingDown}
          color="emerald"
        />
        <StatsCard loading={isLoading && !summary}
          title={t('Payment status')}
          value={t('{0} paid', [payments?.byStatus?.PAID ?? 0])}
          subtitle={t('{0} partial · {1} pending · {2} frozen by dispute', [payments?.byStatus?.PARTIAL ?? 0, payments?.byStatus?.PENDING ?? 0, payments?.frozenByDispute ?? 0])}
          icon={FileCheck}
          color="amber"
        />
      </div>

      {/* Utilisation totals (FR-AR-6) */}
      <div className="stat-grid">
        <StatsCard loading={isLoading && !summary}
          title={t('Empty running share')}
          value={`${emptyRunning?.emptyRunningPercentage ?? 0}%`}
          subtitle={t('{0} empty of {1}', [km(emptyRunning?.estimatedEmptyDistanceKm), km(emptyRunning?.estimatedTotalDistanceKm)])}
          icon={TrendingDown}
          color="emerald"
        />
        <StatsCard loading={isLoading && !summary}
          title={t('Completed trips in period')}
          value={emptyRunning?.totalCompletedTrips ?? 0}
          subtitle={t('Loaded distance: {0}', [km(emptyRunning?.totalLoadedDistanceKm)])}
          icon={BarChart3}
          color="blue"
        />
      </div>
      {emptyRunning?.basis && (
        <p className="quiet" style={{ marginTop: '-14px' }}>{t(emptyRunning.basis)}</p>
      )}

      <DataTable
        title={t('Utilisation by fleet')}
        columns={fleetColumns}
        data={emptyRunning?.byFleet || []}
        keyExtractor={(f) => f.ownerId}
        searchable={false}
        isLoading={isLoading}
        emptyMessage={t('No completed trips in this period.')}
        emptyImage="/images/empty-history.png"
      />

      <DataTable
        title={t('Utilisation by vehicle')}
        columns={vehicleColumns}
        data={emptyRunning?.byVehicle || []}
        keyExtractor={(v) => v.vehicleId}
        searchable={false}
        isLoading={isLoading}
        emptyMessage={t('No completed trips in this period.')}
        emptyImage="/images/empty-history.png"
      />

      {/* Corridor demand (FR-AR-3) */}
      <section className="card panel">
        <h2 className="section-title">{t('Busiest freight corridors')}</h2>

        {isLoading ? (
          <div className="skeleton" aria-hidden="true" style={{ height: '120px' }} />
        ) : routeDemand.length === 0 ? (
          <p className="quiet">{t('No shipments in this period.')}</p>
        ) : (
          <ol className="row-list">
            {routeDemand.slice(0, 15).map((route, idx) => (
              <li key={route.corridor} className="row-item" style={{ display: 'block' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
                  <strong>
                    <span className="num" style={{ color: 'var(--text-meta)', marginInlineEnd: '10px' }}>{idx + 1}</span>
                    {String(route.corridor).replace(' -> ', ' → ')}
                  </strong>
                  <span className="num">
                    <strong>{route.shipmentCount}</strong> {t(route.shipmentCount === 1 ? 'shipment' : 'shipments')}
                  </span>
                </div>
                <div className="meter" aria-hidden="true" style={{ marginTop: '10px', background: 'var(--line)' }}>
                  <span
                    style={{
                      width: `${Math.round((route.shipmentCount / Math.max(1, routeDemand[0].shipmentCount)) * 100)}%`,
                      background: 'var(--saffron)',
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
