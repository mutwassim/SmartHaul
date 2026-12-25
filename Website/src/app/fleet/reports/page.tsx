'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api } from '@/services/api';
import StatsCard from '@/components/ui/StatsCard';
import DataTable, { Column } from '@/components/ui/DataTable';
import { ErrorBanner } from '../../../components/ui/States';
import { friendlyError, humanise } from '../../../utils/messages';
import { Truck, Users, Star, ShieldAlert, Download, Percent, CheckCircle2 } from 'lucide-react';

interface VehicleUtilization {
  vehicleId: string;
  model: string;
  vehicleType: string;
  completedTripsCount: number;
  loadedDistanceKm: number;
  estimatedTotalDistanceKm: number;
  emptyRunningPercentage: number;
}

interface DriverPerformance {
  driverId: string;
  name: string;
  completedTrips: number;
  avgRating: number;
  totalRatings: number;
  complaintsCount: number;
}

export default function FleetReportsPage() {
  const { t, isRTL } = useLanguage();
  const [utilizationData, setUtilizationData] = useState<VehicleUtilization[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [driverData, setDriverData] = useState<DriverPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'VEHICLES' | 'DRIVERS'>('VEHICLES');

  useEffect(() => {
    async function loadReports() {
      setLoadError(null);
      // One report can still show when the other fails, but say so instead of showing an empty table
      const noteFailure = (err: unknown) => {
        setLoadError(friendlyError(err, 'We couldn’t load part of this report. Please try again.'));
        return [];
      };
      try {
        setLoading(true);
        const [utilRes, driverRes] = await Promise.all([
          api.get<VehicleUtilization[]>('/fleet/reports/vehicle-utilization').catch(noteFailure),
          api.get<DriverPerformance[]>('/fleet/reports/driver-performance').catch(noteFailure),
        ]);
        setUtilizationData(utilRes || []);
        setDriverData(driverRes || []);
      } catch (err) {
        setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
      } finally {
        setLoading(false);
      }
    }
    loadReports();
  }, []);

  // Aggregated KPIs
  const totalLoadedKm = utilizationData.reduce((acc, v) => acc + v.loadedDistanceKm, 0);
  const totalEstimatedKm = utilizationData.reduce((acc, v) => acc + v.estimatedTotalDistanceKm, 0);
  const avgEmptyRunning =
    totalEstimatedKm > 0 ? Math.round(((totalEstimatedKm - totalLoadedKm) / totalEstimatedKm) * 100) : 0;
  const topDriver = driverData.length > 0 ? [...driverData].sort((a, b) => b.avgRating - a.avgRating)[0] : null;

  const vehicleColumns: Column<VehicleUtilization>[] = [
    {
      header: 'Vehicle',
      accessor: 'model',
      sortable: true,
      render: (v) => (
        <div>
          <div className="cell-main">{v.model}</div>
          <div className="cell-sub">{t(humanise(v.vehicleType))}</div>
        </div>
      ),
    },
    {
      header: 'Completed trips',
      accessor: 'completedTripsCount',
      sortable: true,
      render: (v) => <span className="num">{v.completedTripsCount}</span>,
    },
    {
      header: 'Loaded distance',
      accessor: 'loadedDistanceKm',
      sortable: true,
      render: (v) => <span className="cell-main num">{v.loadedDistanceKm.toLocaleString()} km</span>,
    },
    {
      header: 'Empty running',
      accessor: 'emptyRunningPercentage',
      sortable: true,
      render: (v) => {
        const emptyKm = Math.max(0, v.estimatedTotalDistanceKm - v.loadedDistanceKm);
        const pct = v.emptyRunningPercentage;
        const color = pct <= 25 ? 'var(--tone-green-fg)' : pct <= 35 ? 'var(--tone-amber-fg)' : 'var(--error)';

        return (
          <div style={{ minWidth: '160px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
              <span className="cell-main num">{pct}%</span>
              <span className="num" style={{ color: 'var(--text-meta)' }}>{emptyKm.toLocaleString()} km</span>
            </div>
            <div className="meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, pct)}%`, background: color }} />
            </div>
          </div>
        );
      },
    },
  ];

  const driverColumns: Column<DriverPerformance>[] = [
    {
      header: 'Driver',
      accessor: 'name',
      sortable: true,
      render: (d) => (
        <div className="with-avatar">
          <span className="avatar" aria-hidden="true">{d.name.charAt(0)}</span>
          <span className="cell-main">{d.name}</span>
        </div>
      ),
    },
    {
      header: 'Completed trips',
      accessor: 'completedTrips',
      sortable: true,
      render: (d) => <span className="num">{d.completedTrips}</span>,
    },
    {
      header: 'Rating',
      accessor: 'avgRating',
      sortable: true,
      render: (d) =>
        d.totalRatings > 0 ? (
          <div>
            <span className="cell-main num" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Star size={16} fill="var(--saffron)" aria-hidden="true" />
              {d.avgRating?.toFixed(1) || '–'}
            </span>
            <span className="cell-sub">{d.totalRatings} {t(d.totalRatings === 1 ? 'rating' : 'ratings')}</span>
          </div>
        ) : (
          <span className="quiet">{t('No ratings yet')}</span>
        ),
    },
    {
      header: 'Complaints',
      accessor: 'complaintsCount',
      sortable: true,
      render: (d) => (
        <span className={`tag ${d.complaintsCount > 0 ? 'tag-red' : 'tag-green'}`}>
          {d.complaintsCount > 0 ? <ShieldAlert size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
          {d.complaintsCount > 0 ? d.complaintsCount : t('None')}
        </span>
      ),
    },
  ];

  const handleExportCSV = () => {
    let csv = '';
    if (activeTab === 'VEHICLES') {
      csv = 'Model,Type,Completed Trips,Loaded Distance (KM),Estimated Total (KM),Empty Running %\n';
      utilizationData.forEach((v) => {
        csv += `"${v.model}","${v.vehicleType}",${v.completedTripsCount},${v.loadedDistanceKm},${v.estimatedTotalDistanceKm},${v.emptyRunningPercentage}%\n`;
      });
    } else {
      csv = 'Driver Name,Completed Trips,Average Rating,Total Reviews,Complaints Count\n';
      driverData.forEach((d) => {
        csv += `"${d.name}",${d.completedTrips},${d.avgRating},${d.totalRatings},${d.complaintsCount}\n`;
      });
    }

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarthaul_fleet_${activeTab.toLowerCase()}_report.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => window.location.reload()} />}
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title">
            {isRTL ? 'بیڑے کی کارکردگی اور خالی مائلیج رپورٹس' : 'Reports'}
          </h1>
          <p className="page-sub">
            {isRTL
              ? 'گاڑیوں کی خالی چلنے کی شرح اور ڈرائیوروں کی کارکردگی کا تفصیلی جائزہ'
              : 'How much of your driving is loaded, and how your drivers are doing.'}
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="btn btn-secondary"
        >
          <Download size={18} aria-hidden="true" />
          {isRTL ? 'رپورٹ برآمد کریں (CSV)' : 'Export CSV'}
        </button>
      </div>

      {/* KPI Cards */}
      <div
        className="stat-grid"
      >
        <StatsCard
          loading={loading}
          title={isRTL ? 'کل آمدنی مائلیج' : 'Loaded distance'}
          value={`${totalLoadedKm.toLocaleString()} km`}
          icon={Truck}
          description={isRTL ? 'مال برداری کا کل فاصلہ' : 'Driven with cargo on board'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'اوسط خالی چلنے کی شرح' : 'Empty running'}
          value={`${avgEmptyRunning}%`}
          icon={Percent}
          description={isRTL ? 'واپسی پر خالی مائلیج' : 'Share of distance driven empty'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'نمایاں ڈرائیور' : 'Highest-rated driver'}
          value={topDriver ? topDriver.name : '—'}
          icon={Star}
          description={topDriver ? t('{0} / 5 ({1} trips)', [topDriver.avgRating?.toFixed(1), topDriver.completedTrips]) : t('No drivers yet')}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'ٹریک کردہ گاڑیاں' : 'Vehicles in this report'}
          value={utilizationData.length}
          icon={Users}
          description={isRTL ? 'رپورٹ میں شامل گاڑیاں' : 'With trip history'}
        />
      </div>

      {/* Tabs */}
      <div className="segmented" role="group" aria-label={t('Choose a report')} style={{ alignSelf: 'flex-start' }}>
        <button type="button" aria-pressed={activeTab === 'VEHICLES'} onClick={() => setActiveTab('VEHICLES')}>
          <Truck size={18} aria-hidden="true" />
          {isRTL ? 'گاڑیوں کا استعمال اور خالی مائلیج' : 'Vehicles'}
        </button>
        <button type="button" aria-pressed={activeTab === 'DRIVERS'} onClick={() => setActiveTab('DRIVERS')}>
          <Users size={18} aria-hidden="true" />
          {isRTL ? 'ڈرائیور کارکردگی اسکور کارڈز' : 'Drivers'}
        </button>
      </div>

      {/* Tab Contents */}
      {activeTab === 'VEHICLES' ? (
        <DataTable
          title={isRTL ? 'گاڑیوں کی تفصیلی مائلیج رپورٹ' : 'Distance by vehicle'}
          data={utilizationData}
          columns={vehicleColumns}
          keyExtractor={(v) => v.vehicleId}
          loading={loading}
          searchable={true}
          searchPlaceholder={t('Search by model or type')}
          emptyMessage={t('No completed trips yet.')}
          emptyImage="/images/empty-history.png"
        />
      ) : (
        <DataTable
          title={isRTL ? 'ڈرائیور اسکور کارڈز' : 'Driver performance'}
          data={driverData}
          columns={driverColumns}
          keyExtractor={(d) => d.driverId}
          loading={loading}
          searchable={true}
          searchPlaceholder={t('Search by name')}
          emptyMessage={t('No driver results yet.')}
          emptyImage="/images/empty-history.png"
        />
      )}
    </div>
  );
}
