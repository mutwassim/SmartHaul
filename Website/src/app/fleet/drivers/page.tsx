'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api } from '@/services/api';
import { User } from '@/types';
import StatusBadge from '@/components/ui/StatusBadge';
import StatsCard from '@/components/ui/StatsCard';
import DataTable, { Column } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { ErrorBanner, SuccessBanner } from '@/components/ui/States';
import { friendlyError } from '../../../utils/messages';
import { Users, UserPlus, Star, ShieldCheck, Truck, Unlink, AlertTriangle } from 'lucide-react';

interface AvailableDriver {
  id: string;
  name: string;
  phone: string;
  email: string;
  avgRating: number;
  completedTripsCount: number;
}

export default function FleetDriversPage() {
  const { isRTL } = useLanguage();
  const [drivers, setDrivers] = useState<User[]>([]);
  const [availableDrivers, setAvailableDrivers] = useState<AvailableDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Link Modal
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [manualPhone, setManualPhone] = useState<string>('');
  const [linkMode, setLinkMode] = useState<'SELECT' | 'PHONE'>('SELECT');

  // Unlink Modal
  const [driverToUnlink, setDriverToUnlink] = useState<User | null>(null);

  const fetchDrivers = async () => {
    try {
      setLoading(true);
      setError(null);
      const [linkedData, availData] = await Promise.all([
        api.get<User[]>('/fleet/drivers'),
        api.get<AvailableDriver[]>('/fleet/drivers/available').catch(() => []),
      ]);
      setDrivers(linkedData || []);
      setAvailableDrivers(availData || []);
    } catch (err) {
      setError(friendlyError(err, 'Failed to load drivers'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrivers();
  }, []);

  const handleLinkDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      setError(null);
      setSuccessMsg(null);

      const payload = linkMode === 'SELECT' ? { driverId: selectedDriverId } : { phone: manualPhone };

      if (linkMode === 'SELECT' && !selectedDriverId) {
        setError('Choose a driver from the list.');
        setActionLoading(false);
        return;
      }
      if (linkMode === 'PHONE' && !manualPhone.trim()) {
        setError('Enter the driver’s phone number.');
        setActionLoading(false);
        return;
      }

      await api.post('/fleet/drivers', payload);
      setSuccessMsg('Driver linked to your fleet.');
      setIsLinkModalOpen(false);
      setSelectedDriverId('');
      setManualPhone('');
      await fetchDrivers();
    } catch (err) {
      setError(friendlyError(err, 'Failed to link driver'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnlinkDriver = async () => {
    if (!driverToUnlink) return;
    try {
      setActionLoading(true);
      setError(null);
      await api.delete(`/fleet/drivers/${driverToUnlink.id}`);
      setSuccessMsg(`${driverToUnlink.name} has been unlinked.`);
      setDriverToUnlink(null);
      await fetchDrivers();
    } catch (err) {
      setError(friendlyError(err, 'Failed to unlink driver'));
    } finally {
      setActionLoading(false);
    }
  };

  // KPIs
  const totalDrivers = drivers.length;
  const verifiedDrivers = drivers.filter((d) => d.accountStatus === 'VERIFIED').length;
  const avgFleetRating =
    drivers.length > 0
      ? (drivers.reduce((acc, d) => acc + (d.avgRating || 0), 0) / drivers.length).toFixed(1)
      : '0.0';
  const totalTrips = drivers.reduce((acc, d) => acc + (d.completedTripsCount || 0), 0);

  const columns: Column<User>[] = [
    {
      header: 'Driver',
      accessor: 'name',
      sortable: true,
      render: (driver) => (
        <div className="with-avatar">
          <span className="avatar" aria-hidden="true">{driver.name.charAt(0)}</span>
          <span className="cell-main">{driver.name}</span>
        </div>
      ),
    },
    {
      header: 'Contact',
      render: (driver) => (
        <div>
          <div className="num">{driver.phone}</div>
          {driver.email && <div className="cell-sub">{driver.email}</div>}
        </div>
      ),
    },
    {
      header: 'Verification',
      accessor: 'accountStatus',
      sortable: true,
      render: (driver) => <StatusBadge status={driver.accountStatus} size="sm" />,
    },
    {
      header: 'Rating',
      accessor: 'avgRating',
      sortable: true,
      render: (driver) => (
        <div>
          {driver.avgRating ? (
            <span className="cell-main num" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Star size={16} fill="var(--saffron)" aria-hidden="true" />
              {driver.avgRating.toFixed(1)}
            </span>
          ) : (
            <span className="quiet">No ratings yet</span>
          )}
          <span className="cell-sub">{driver.completedTripsCount || 0} trips</span>
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (driver) => (
        <button type="button" onClick={() => {
            setError(null);
            setDriverToUnlink(driver);
          }} className="btn btn-danger-soft btn-sm">
          <Unlink size={16} aria-hidden="true" />
          Unlink
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title">
            {isRTL ? 'ڈرائیور روسٹر' : 'Drivers'}
          </h1>
          <p className="page-sub">
            {isRTL
              ? 'اپنے بیڑے کے تمام مصدقہ ڈرائیوروں کا انتظام کریں اور نئے ڈرائیور شامل کریں۔'
              : 'The drivers on your fleet, their ratings and their verification.'}
          </p>
        </div>

        <button
          onClick={() => {
            setIsLinkModalOpen(true);
            setError(null);
            setSuccessMsg(null);
          }}
          className="btn btn-primary"
        >
          <UserPlus size={18} aria-hidden="true" />
          {isRTL ? 'ڈرائیور لنک کریں' : 'Link a driver'}
        </button>
      </div>

      {successMsg && <SuccessBanner message={successMsg} />}
      {error && !isLinkModalOpen && !driverToUnlink && (
        <ErrorBanner message={error} onRetry={() => { void fetchDrivers(); }} />
      )}

      {/* KPI Cards */}
      <div
        className="stat-grid"
      >
        <StatsCard
          loading={loading}
          title={isRTL ? 'کل ڈرائیورز' : 'Drivers'}
          value={totalDrivers}
          icon={Users}
          description={isRTL ? 'بیڑے میں رجسٹرڈ' : 'Linked to your fleet'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'مصدقہ ڈرائیورز' : 'Verified'}
          value={`${verifiedDrivers} / ${totalDrivers}`}
          icon={ShieldCheck}
          description={isRTL ? 'کامیاب تصدیق شدہ' : 'Ready to take trips'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'اوسط درجہ بندی' : 'Average rating'}
          value={`${avgFleetRating} / 5`}
          icon={Star}
          description={isRTL ? 'تمام ڈرائیوروں کا اوسط' : 'Across your drivers'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'مکمل ٹرپس' : 'Completed trips'}
          value={totalTrips}
          icon={Truck}
          description={isRTL ? 'کامیاب ترسیلات' : 'By your drivers, all time'}
        />
      </div>

      {/* Drivers Data Table */}
      <DataTable
        title={isRTL ? 'ڈرائیور فہرست' : 'Your drivers'}
        data={drivers}
        columns={columns}
        keyExtractor={(d) => d.id}
        loading={loading}
        searchable={true}
        searchPlaceholder={isRTL ? 'نام یا فون نمبر سے تلاش کریں...' : 'Search by name or phone'}
        emptyMessage={isRTL ? 'کوئی ڈرائیور نہیں ملا۔' : 'No drivers linked to your fleet yet. Use “Link a driver” to add one.'}
        emptyImage="/images/empty-history.png"
      />

      {/* Link Driver Modal */}
      <Modal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        title={isRTL ? 'بیڑے میں ڈرائیور شامل کریں' : 'Link driver to fleet'}
      >
        <form onSubmit={handleLinkDriver} className="form-stack">
          <div className="segmented segmented-fill" role="group" aria-label="How to find the driver">
            <button type="button" aria-pressed={linkMode === 'SELECT'} onClick={() => setLinkMode('SELECT')}>
              {isRTL ? 'موجودہ مصدقہ ڈرائیور منتخب کریں' : 'Choose from list'}
            </button>
            <button type="button" aria-pressed={linkMode === 'PHONE'} onClick={() => setLinkMode('PHONE')}>
              {isRTL ? 'فون نمبر سے تلاش کریں' : 'Enter phone number'}
            </button>
          </div>

          {linkMode === 'SELECT' ? (
            <div>
              <label className="form-label" htmlFor="driver-select">{isRTL ? 'دستیاب غیر منسلک ڈرائیورز' : 'Verified drivers without a fleet'}</label>
              {availableDrivers.length > 0 ? (
                <select
                  id="driver-select"
                  value={selectedDriverId}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className="form-select"
                  required
                >
                  <option value="">Choose a driver</option>
                  {availableDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}, {d.phone} ({d.avgRating ? `rated ${d.avgRating.toFixed(1)}, ` : ''}{d.completedTripsCount || 0} trips)
                    </option>
                  ))}
                </select>
              ) : (
                <p className="note">
                  No verified drivers are free right now. You can still link someone by phone number.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className="form-label" htmlFor="driver-mobile-phone-number">{isRTL ? 'ڈرائیور کا فون نمبر' : 'Driver mobile phone number'}</label>
              <input
                id="driver-mobile-phone-number"
                type="text"
                placeholder="e.g. 03001234567"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                className="form-input"
                required
              />
              <p className="form-hint">
                The driver needs a SmartHaul driver account first.
              </p>
            </div>
          )}

          {error && <p className="field-error" role="alert">{error}</p>}

          <div className="modal-actions">
            <button
              type="button"
              onClick={() => setIsLinkModalOpen(false)}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading} aria-busy={actionLoading}
              className="btn btn-primary"
            >
              {actionLoading ? 'Linking…' : 'Link driver'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Unlink Confirmation Modal */}
      <Modal
        isOpen={!!driverToUnlink}
        onClose={() => setDriverToUnlink(null)}
        title={isRTL ? 'ڈرائیور کو غیر منسلک کریں' : 'Unlink this driver?'}
      >
        <div className="form-stack">
          <p>
            <strong>{driverToUnlink?.name}</strong> will leave your fleet and can no longer be assigned to your loads.
          </p>
          <p className="note note-amber">
            <AlertTriangle size={20} aria-hidden="true" />
            <span>A driver who is carrying one of your shipments cannot be unlinked until the trip ends.</span>
          </p>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button
              type="button"
              onClick={() => setDriverToUnlink(null)}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUnlinkDriver}
              disabled={actionLoading}
              className="btn btn-danger"
            >
              {actionLoading ? 'Unlinking…' : 'Unlink driver'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
