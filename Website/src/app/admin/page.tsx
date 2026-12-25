'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../context/LanguageContext';
import { api } from '../../services/api';
import { StatsCard } from '../../components/ui/StatsCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorBanner } from '../../components/ui/States';
import { friendlyError, humanise } from '../../utils/messages';
import {
  Users,
  FileCheck,
  AlertTriangle,
  Truck,
  CheckCircle,
  Package,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

export default function AdminDashboardPage() {
  const { t } = useLanguage();
  const [stats, setStats] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exceptionalShipments, setExceptionalShipments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoadError(null);
    try {
      const [platformStats, exceptions] = await Promise.all([
        api.get<any>('/analytics/platform-summary'),
        api.get<any[]>('/admin/shipments/exceptional'),
      ]);
      setStats(platformStats);
      setExceptionalShipments(exceptions || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  // A dash, never a zero, when the figures could not be loaded
  const figure = (n: number | undefined) => (stats ? (n ?? 0) : '—');

  const totalUsers =
    stats && stats.users
      ? (stats.users.cargoOwners || 0) + (stats.users.drivers || 0) + (stats.users.fleetOwners || 0)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { setIsLoading(true); void fetchDashboardData(); }} />}
      {/* Header */}
      <div>
        <h1 className="page-title">
          {t('Administrator control room')}
        </h1>
        <p className="page-sub">
          {t('What needs a decision today, and how the platform is running.')}
        </p>
      </div>

      {/* KPI Cards Grid (UI-21, FR-AD-12) */}
      <div
        className="stat-grid stat-grid-3"
      >
        <StatsCard
          title={t('Pending verifications')}
          value={figure(stats?.users?.pendingVerifications)}
          subtitle={t('Awaiting document review')}
          icon={FileCheck}
          color="amber"
          href="/admin/verifications"
          loading={isLoading}
        />
        <StatsCard
          title={t('Open complaints')}
          value={figure(stats?.complaints?.open)}
          subtitle={t('Waiting for a decision')}
          icon={AlertTriangle}
          color="rose"
          href="/admin/complaints"
          loading={isLoading}
        />
        <StatsCard
          title={t('Active trips')}
          value={figure(stats?.shipments?.activeTrips)}
          subtitle={t('Moving right now')}
          icon={Truck}
          color="cyan"
          href="/admin/shipments"
          loading={isLoading}
        />
        <StatsCard
          title={t('Completed deliveries')}
          value={figure(stats?.shipments?.completedDeliveries)}
          subtitle={t('Finished and confirmed')}
          icon={CheckCircle}
          color="emerald"
          href="/admin/shipments?status=COMPLETED"
          loading={isLoading}
        />
        <StatsCard
          title={t('Registered users')}
          value={figure(totalUsers)}
          subtitle={stats ? t('{0} cargo owners, {1} drivers, {2} fleet owners', [stats.users?.cargoOwners ?? 0, stats.users?.drivers ?? 0, stats.users?.fleetOwners ?? 0]) : undefined}
          icon={Users}
          color="purple"
          href="/admin/users"
          loading={isLoading}
        />
        <StatsCard
          title={t('Registered vehicles')}
          value={figure(stats?.vehicles?.total)}
          subtitle={t('Owner-driver and fleet vehicles')}
          icon={Package}
          color="blue"
          href="/admin/analytics"
          loading={isLoading}
        />
      </div>

      {/* Counts by role and status, and by shipment status, each opening its list (FR-AD-12) */}
      <div className="panel-grid">
        <section className="card panel">
          <h2 className="section-title">{t('Users by role and status')}</h2>
          {isLoading ? (
            <div className="skeleton" aria-hidden="true" style={{ height: '140px' }} />
          ) : !stats ? (
            <p className="quiet">{t('This could not be loaded.')}</p>
          ) : (
            Object.entries((stats?.users?.byRoleAndStatus || {}) as Record<string, Record<string, number>>).map(([role, statuses]) => (
              <div key={role}>
                <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '8px' }}>{t(humanise(role))}</h3>
                <div className="tags">
                  {Object.entries(statuses).map(([status, count]) => (
                    <Link key={status} href={`/admin/users?role=${role}&status=${status}`} className="tag">
                      {t(humanise(status))} <strong className="num">{count}</strong>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
        <section className="card panel">
          <h2 className="section-title">{t('Shipments by status')}</h2>
          {isLoading ? (
            <div className="skeleton" aria-hidden="true" style={{ height: '140px' }} />
          ) : !stats ? (
            <p className="quiet">{t('This could not be loaded.')}</p>
          ) : (
            <div className="tags">
              {Object.entries((stats?.shipments?.byStatus || {}) as Record<string, number>).map(([status, count]) => (
                <Link key={status} href={`/admin/shipments?status=${status}`} className="tag">
                  {t(humanise(status))} <strong className="num">{count}</strong>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Shipments that need attention (FR-AD-8) */}
      <section className="card panel">
        <div className="panel-head">
          <div>
            <h2 className="section-title">{t('Shipments that need attention')}</h2>
            <p className="panel-sub">
              {t('Delayed deliveries, cancellations in the last 30 days, open complaints and payment disputes')}
            </p>
          </div>
          <Link href="/admin/shipments?exceptions=1" className="btn btn-secondary btn-sm">
            <span>{t('Open exceptions queue')}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>

        {isLoading ? (
          <div className="skeleton" aria-hidden="true" style={{ height: '76px', borderRadius: '18px' }} />
        ) : !stats ? (
          <p className="quiet">{t('This list could not be loaded.')}</p>
        ) : exceptionalShipments.length === 0 ? (
          <div className="all-clear">
            <ShieldCheck size={26} aria-hidden="true" />
            <span>{t('Nothing needs attention right now.')}</span>
          </div>
        ) : (
          <ul className="row-list">
            {exceptionalShipments.map((s) => (
              <li key={s.id} className="row-item">
                <div>
                  <div className="tags" style={{ alignItems: 'center' }}>
                    <strong className="num">{s.shipmentNumber}</strong>
                    <StatusBadge status={s.status} size="sm" />
                    {(s.exceptionReasons || []).map((r: string) => (
                      <span key={r} className="tag tag-red">
                        <AlertTriangle size={14} aria-hidden="true" />
                        {t(humanise(r))}
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: '0.9375rem', color: 'var(--text-body)', marginTop: '6px' }}>
                    {s.pickupAddress} → {s.dropoffAddress} · {s.cargoWeight} t, {t(humanise(s.requiredVehicleType))}
                  </p>
                </div>

                <Link
                  href={(s.exceptionReasons || []).some((r: string) => r === 'OPEN_COMPLAINT' || r === 'PAYMENT_DISPUTE') ? '/admin/complaints' : '/admin/shipments?exceptions=1'}
                  className="btn btn-dark btn-sm"
                >
                  {t('Investigate')}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
