'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { api } from '../../services/api';
import { StatsCard } from '../../components/ui/StatsCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorBanner } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';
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

  const totalUsers =
    stats && stats.users
      ? (stats.users.cargoOwners || 0) + (stats.users.drivers || 0) + (stats.users.fleetOwners || 0)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchDashboardData(); }} />}
      {/* Header */}
      <div>
        <h1 className="page-title">
          Administrator Control Room
        </h1>
        <p className="page-sub">
          Platform monitoring, document verification, dispute arbitration, and audit oversight
        </p>
      </div>

      {/* KPI Cards Grid (UI-21, FR-AD-12) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
        }}
      >
        <StatsCard
          title="Pending Verifications"
          value={stats?.users?.pendingVerifications ?? 0}
          subtitle="Awaiting document review"
          icon={FileCheck}
          color="amber"
          href="/admin/verifications"
        />
        <StatsCard
          title="Open Complaints"
          value={stats?.complaints?.open ?? 0}
          subtitle="Requires admin arbitration"
          icon={AlertTriangle}
          color="rose"
          href="/admin/complaints"
        />
        <StatsCard
          title="Active Trips"
          value={stats?.shipments?.activeTrips ?? 0}
          subtitle="Vehicles currently in transit"
          icon={Truck}
          color="cyan"
          href="/admin/shipments"
        />
        <StatsCard
          title="Completed Deliveries"
          value={stats?.shipments?.completedDeliveries ?? 0}
          subtitle="Successful freight journeys"
          icon={CheckCircle}
          color="emerald"
          href="/admin/shipments?status=COMPLETED"
        />
        <StatsCard
          title="Registered Users"
          value={totalUsers}
          subtitle={`${stats?.users?.cargoOwners ?? 0} cargo owners, ${stats?.users?.drivers ?? 0} drivers, ${stats?.users?.fleetOwners ?? 0} fleet owners`}
          icon={Users}
          color="purple"
          href="/admin/users"
        />
        <StatsCard
          title="Registered Vehicles"
          value={stats?.vehicles?.total ?? 0}
          subtitle="Owner-driver and fleet vehicles"
          icon={Package}
          color="blue"
          href="/admin/analytics"
        />
      </div>

      {/* Counts by role and status, and by shipment status, each opening its list (FR-AD-12) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div className="glass-card" style={{ padding: '20px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '12px' }}>Users by Role and Status</h2>
          <table style={{ width: '100%', fontSize: '0.875rem', borderCollapse: 'collapse' }}>
            <tbody>
              {Object.entries((stats?.users?.byRoleAndStatus || {}) as Record<string, Record<string, number>>).map(([role, statuses]) => (
                <tr key={role} style={{ borderTop: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '6px 0', fontWeight: 600 }}>{role.replace(/_/g, ' ')}</td>
                  <td style={{ padding: '6px 0', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {Object.entries(statuses).map(([status, count]) => (
                      <Link key={status} href={`/admin/users?role=${role}&status=${status}`} className="badge" style={{ backgroundColor: 'var(--primary-glow)', color: 'var(--primary)' }}>
                        {status.toLowerCase()}: {count}
                      </Link>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="glass-card" style={{ padding: '20px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '12px' }}>Shipments by Status</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {Object.entries((stats?.shipments?.byStatus || {}) as Record<string, number>).map(([status, count]) => (
              <Link key={status} href={`/admin/shipments?status=${status}`} className="badge" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-color)' }}>
                {status.replace(/_/g, ' ').toLowerCase()}: {count}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Exceptional Shipments Attention Section (FR-AD-8) */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.125rem', fontWeight: 600 }}>
              Exceptional Shipments Attention Queue
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '2px' }}>
              Delayed deliveries, cancellations in the last 30 days, open complaints and payment disputes
            </p>
          </div>
          <Link href="/admin/shipments?exceptions=1" className="btn btn-secondary" style={{ fontSize: '0.875rem', padding: '6px 12px' }}>
            <span>Open Exceptions Queue</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        {exceptionalShipments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
            <ShieldCheck size={36} style={{ color: 'var(--accent-emerald)', margin: '0 auto 8px auto' }} />
            <p style={{ fontSize: '0.875rem' }}>All active shipments are operating normally within SLA.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {exceptionalShipments.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 16px',
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ fontSize: '0.9rem' }}>{s.shipmentNumber}</strong>
                    <StatusBadge status={s.status} size="sm" />
                    {(s.exceptionReasons || []).map((r: string) => (
                      <span key={r} className="badge" style={{ backgroundColor: 'var(--accent-rose-bg)', color: 'var(--accent-rose)' }}>
                        {r.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    {s.pickupAddress} → {s.dropoffAddress} • {s.cargoWeight}t ({s.requiredVehicleType})
                  </p>
                </div>

                <Link
                  href={(s.exceptionReasons || []).some((r: string) => r === 'OPEN_COMPLAINT' || r === 'PAYMENT_DISPUTE') ? '/admin/complaints' : '/admin/shipments?exceptions=1'}
                  className="btn btn-secondary"
                  style={{ padding: '6px 12px', fontSize: '0.8125rem' }}
                >
                  Investigate
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
