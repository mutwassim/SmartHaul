'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api, assetUrl } from '@/services/api';
import { Shipment, ShipmentStatus } from '@/types';
import StatusBadge from '@/components/ui/StatusBadge';
import StatsCard from '@/components/ui/StatsCard';
import DataTable, { Column } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import RouteMap from '@/components/ui/RouteMap';
import {
  Package,
  Truck,
  MapPin,
  Clock,
  AlertTriangle,
  Eye,
  CheckCircle2,
  Calendar,
  DollarSign,
  User,
  ShieldAlert,
  Search,
  RefreshCw,
} from 'lucide-react';

export default function AdminShipmentsPage() {
  const { t, isRTL } = useLanguage();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [onlyExceptions, setOnlyExceptions] = useState<boolean>(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // Directory filters (FR-AD-6); applied with the Apply button
  const [filters, setFilters] = useState({ from: '', to: '', pickup: '', dropoff: '', party: '' });
  const [applied, setApplied] = useState(filters);
  // Window for cancelled shipments in the exceptions view (FR-AD-8)
  const [windowAmount, setWindowAmount] = useState(30);
  const [windowUnit, setWindowUnit] = useState<'days' | 'months' | 'years'>('days');
  const [ready, setReady] = useState(false);

  // The dashboard links here with ?status= or ?exceptions=1 (FR-AD-12)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    if (status) setSelectedStatus(status);
    if (params.get('exceptions') === '1') setOnlyExceptions(true);
    setReady(true);
  }, []);

  const fetchShipments = async () => {
    try {
      setLoading(true);
      setListError(null);
      if (onlyExceptions) {
        const excData = await api.get<Shipment[]>(
          `/admin/shipments/exceptional?cancelledWithin=${windowAmount}&unit=${windowUnit}`
        );
        setShipments(excData || []);
      } else {
        const query = new URLSearchParams({ limit: '100' });
        if (selectedStatus !== 'ALL') query.set('status', selectedStatus);
        (Object.keys(applied) as (keyof typeof applied)[]).forEach((k) => {
          if (applied[k].trim()) query.set(k, applied[k].trim());
        });
        const allData = await api.get<Shipment[]>(`/admin/shipments?${query.toString()}`);
        setShipments(allData || []);
      }
    } catch (err: any) {
      setListError(err.message || 'Failed to load shipments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ready) fetchShipments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedStatus, onlyExceptions, applied, windowAmount, windowUnit]);

  // Full record of the shipment under inspection (FR-AD-7)
  const [detail, setDetail] = useState<any>(null);
  const [tracking, setTracking] = useState<any>(null);
  const [messages, setMessages] = useState<any[] | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    setDetail(null);
    setTracking(null);
    setMessages(null);
    setDetailError(null);
    if (!selectedShipment) return;
    const id = selectedShipment.id;
    (async () => {
      try {
        const d = await api.get<any>(`/shipments/${id}`);
        setDetail(d);
        if (d.trip) {
          api.get<any>(`/tracking/shipment/${id}`).then(setTracking).catch(() => setTracking(null));
        }
        const complaintOpen = (d.complaints || []).some((c: any) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW');
        if (complaintOpen) {
          api.get<any[]>(`/messages/shipment/${id}`).then(setMessages).catch(() => setMessages(null));
        }
      } catch (err: any) {
        setDetailError(err.message || 'Could not load the shipment record');
      }
    })();
  }, [selectedShipment]);

  // Aggregate stats
  const totalCount = shipments.length;
  const inTransitCount = shipments.filter((s) => s.status === 'IN_TRANSIT').length;
  const bookedCount = shipments.filter((s) => s.status === 'BOOKED').length;
  const completedCount = shipments.filter((s) => s.status === 'COMPLETED' || s.status === 'DELIVERED').length;

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment #',
      accessor: (s) => (
        <div>
          <div style={{ fontWeight: 700, color: 'var(--primary)' }}>{s.shipmentNumber}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Created: {new Date(s.createdAt).toLocaleDateString()}
          </div>
        </div>
      ),
      sortable: true,
    },
    {
      header: 'Cargo Details',
      accessor: (s) => (
        <div>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.cargoType}</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {s.cargoWeight} tonnes • {s.requiredVehicleType}
          </div>
        </div>
      ),
    },
    {
      header: 'Route Corridor',
      accessor: (s) => (
        <div style={{ fontSize: '0.85rem' }}>
          <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            {s.pickupAddress} &rarr; {s.dropoffAddress}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            {s.distanceKm} km (~{Math.round(s.durationMinutes / 60)} hrs)
          </div>
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: (s) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <StatusBadge status={s.status} />
          {(s as any).exceptionReasons?.map((r: string) => (
            <span key={r} className="badge" style={{ backgroundColor: 'var(--accent-amber-bg)', color: 'var(--accent-amber)', fontSize: '0.7rem' }}>
              {r.replace(/_/g, ' ')}
            </span>
          ))}
          {!(s as any).exceptionReasons && s.complaints && s.complaints.length > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                fontSize: '0.75rem',
                color: 'var(--error)',
                background: 'var(--tone-red-bg)',
                padding: '2px 6px',
                borderRadius: '4px',
                fontWeight: 600,
              }}
            >
              <ShieldAlert size={12} />
              Disputed
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Cargo Owner',
      accessor: (s) => (
        <div style={{ fontSize: '0.85rem' }}>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.cargoOwner?.name || 'N/A'}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{s.cargoOwner?.phone || ''}</div>
        </div>
      ),
    },
    {
      header: 'Actions',
      accessor: (s) => (
        <button
          onClick={() => setSelectedShipment(s)}
          style={{
            padding: '0.4rem 0.8rem',
            borderRadius: '6px',
            border: '1px solid var(--border-color)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.8rem',
            fontWeight: 500,
          }}
        >
          <Eye size={13} />
          Inspect
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            {isRTL ? 'پلیٹ فارم ترسیلات ڈائریکٹری' : 'Platform Shipments & Exception Monitoring'}
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.25rem 0 0 0', fontSize: '0.9rem' }}>
            {isRTL
              ? 'پلیٹ فارم پر موجود تمام ترسیلات کی مکمل نگرانی، تلاش اور استثنائی حالات کا معائنہ (FR-AD-6, FR-AD-8)'
              : 'Search, filter, inspect and monitor all platform freight operations and exceptions (FR-AD-6, FR-AD-8).'}
          </p>
        </div>

        <button
          onClick={fetchShipments}
          disabled={loading}
          style={{
            padding: '0.65rem 1.25rem',
            borderRadius: '8px',
            background: 'var(--primary)',
            color: 'white',
            border: 'none',
            fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          {isRTL ? 'تازہ کریں' : 'Refresh'}
        </button>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        <StatsCard
          title={isRTL ? 'کل ترسیلات' : 'Total Shipments'}
          value={totalCount}
          icon={<Package size={22} />}
          description={isRTL ? 'پلیٹ فارم لسٹنگز' : 'All recorded shipments'}
        />
        <StatsCard
          title={isRTL ? 'راستے میں' : 'In Transit'}
          value={inTransitCount}
          icon={<Truck size={22} />}
          description={isRTL ? 'فعال سفر' : 'Live tracking active'}
        />
        <StatsCard
          title={isRTL ? 'بک شدہ' : 'Booked / Dispatch'}
          value={bookedCount}
          icon={<Clock size={22} />}
          description={isRTL ? 'ڈرائیور تعیناتی کا انتظار' : 'Awaiting transit start'}
        />
        <StatsCard
          title={isRTL ? 'مکمل ترسیلات' : 'Completed Deliveries'}
          value={completedCount}
          icon={<CheckCircle2 size={22} />}
          description={isRTL ? 'کامیاب ترسیلات' : 'Confirmed POD'}
        />
      </div>

      {/* Filters & Exception Toggle */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '0.4rem',
            background: 'var(--bg-card)',
            padding: '6px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            flexWrap: 'wrap',
          }}
        >
          {[
            { id: 'ALL', label: 'All Statuses' },
            { id: 'PENDING', label: 'Pending Bids' },
            { id: 'BOOKED', label: 'Booked' },
            { id: 'IN_TRANSIT', label: 'In Transit' },
            { id: 'DELIVERED', label: 'Delivered' },
            { id: 'COMPLETED', label: 'Completed' },
            { id: 'CANCELLED', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setOnlyExceptions(false);
                setSelectedStatus(tab.id);
              }}
              style={{
                padding: '0.45rem 0.9rem',
                borderRadius: '6px',
                border: 'none',
                background: !onlyExceptions && selectedStatus === tab.id ? 'var(--primary)' : 'transparent',
                color: !onlyExceptions && selectedStatus === tab.id ? 'white' : 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setOnlyExceptions(!onlyExceptions)}
          style={{
            padding: '0.55rem 1.1rem',
            borderRadius: '8px',
            border: onlyExceptions ? '2px solid var(--error)' : '1px solid var(--border-color)',
            background: onlyExceptions ? 'var(--tone-red-bg)' : 'var(--bg-card)',
            color: onlyExceptions ? 'var(--error)' : 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            transition: 'all 0.2s ease',
          }}
        >
          <AlertTriangle size={16} />
          {isRTL ? 'صرف استثنائی و تاخیر شدہ دکھائیں (FR-AD-8)' : 'Exceptions Queue Only (FR-AD-8)'}
        </button>
      </div>

      {/* Directory filters (FR-AD-6) or cancelled window (FR-AD-8) */}
      {onlyExceptions ? (
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', fontSize: '0.8rem' }}>
          <span style={{ color: 'var(--text-muted)' }}>
            Delayed and disputed shipments, and shipments cancelled in the last
          </span>
          <input
            className="form-input"
            type="number"
            min={1}
            max={3650}
            style={{ width: '90px' }}
            value={windowAmount}
            onChange={(e) => setWindowAmount(Math.max(1, Math.min(3650, Math.round(Number(e.target.value) || 1))))}
          />
          <select className="form-select" style={{ width: '120px' }} value={windowUnit} onChange={(e) => setWindowUnit(e.target.value as any)}>
            <option value="days">days</option>
            <option value="months">months</option>
            <option value="years">years</option>
          </select>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(filters);
          }}
          style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap', fontSize: '0.8rem' }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            Created from
            <input className="form-input" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            to
            <input className="form-input" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            Pickup region
            <input className="form-input" placeholder="e.g. Lahore" value={filters.pickup} onChange={(e) => setFilters({ ...filters, pickup: e.target.value })} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            Drop-off region
            <input className="form-input" placeholder="e.g. Karachi" value={filters.dropoff} onChange={(e) => setFilters({ ...filters, dropoff: e.target.value })} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            Party (name or phone)
            <input className="form-input" placeholder="Owner, driver or fleet" value={filters.party} onChange={(e) => setFilters({ ...filters, party: e.target.value })} />
          </label>
          <button type="submit" className="btn btn-primary">Apply</button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const empty = { from: '', to: '', pickup: '', dropoff: '', party: '' };
              setFilters(empty);
              setApplied(empty);
            }}
          >
            Clear
          </button>
        </form>
      )}
      {listError && <p style={{ color: 'var(--error)', fontSize: '0.85rem' }}>{listError}</p>}

      {/* Shipment Directory Table */}
      <DataTable
        title={onlyExceptions ? 'Exceptional Shipments (Delayed / Disputed / Unassigned)' : 'Platform Shipment Directory'}
        data={shipments}
        columns={columns}
        keyExtractor={(s) => s.id}
        loading={loading}
        searchable={true}
        searchPlaceholder="Search by shipment #, cargo, or address..."
        emptyMessage={onlyExceptions ? 'No exceptional shipments detected. All operations normal.' : 'No shipments found.'}
      />

      {/* Shipment Inspection Modal */}
      <Modal
        isOpen={!!selectedShipment}
        onClose={() => setSelectedShipment(null)}
        title={selectedShipment ? `Shipment Inspection: ${selectedShipment.shipmentNumber}` : 'Shipment Inspection'}
      >
        {selectedShipment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusBadge status={selectedShipment.status} />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                UUID: {selectedShipment.id}
              </span>
            </div>

            {/* Cargo & Route Info */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '1rem',
                background: 'var(--bg-card-hover)',
                padding: '1rem',
                borderRadius: '8px',
              }}
            >
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Cargo Type</span>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{selectedShipment.cargoType}</div>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Weight & Body</span>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {selectedShipment.cargoWeight} tonnes ({selectedShipment.requiredVehicleType})
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Distance & Duration</span>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {selectedShipment.distanceKm} km (~{Math.round(selectedShipment.durationMinutes / 60)} hrs)
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Expected Delivery</span>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {new Date(selectedShipment.expectedDeliveryDate).toLocaleDateString()}
                </div>
              </div>
            </div>

            {/* Origin & Destination */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <MapPin size={16} style={{ color: 'var(--tone-green-fg)', marginTop: '2px', flexShrink: 0 }} />
                <div>
                  <strong>Pickup Origin:</strong> {selectedShipment.pickupAddress}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <MapPin size={16} style={{ color: 'var(--error)', marginTop: '2px', flexShrink: 0 }} />
                <div>
                  <strong>Dropoff Destination:</strong> {selectedShipment.dropoffAddress}
                </div>
              </div>
            </div>

            {/* Stakeholders & Resources */}
            <div
              style={{
                borderTop: '1px solid var(--border-color)',
                paddingTop: '1rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '1rem',
              }}
            >
              <div>
                <strong style={{ display: 'block', marginBottom: '0.25rem', color: 'var(--primary)' }}>
                  Cargo Owner
                </strong>
                <div>{selectedShipment.cargoOwner?.name || 'N/A'}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  {selectedShipment.cargoOwner?.phone || selectedShipment.cargoOwner?.email}
                </div>
              </div>

              <div>
                <strong style={{ display: 'block', marginBottom: '0.25rem', color: 'var(--secondary)' }}>
                  Assigned Driver & Vehicle
                </strong>
                {selectedShipment.trip?.driver ? (
                  <div>
                    <div>{selectedShipment.trip.driver.name} ({selectedShipment.trip.driver.phone})</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      Vehicle: {selectedShipment.trip.vehicle?.model || 'Assigned'}
                    </div>
                  </div>
                ) : (
                  <div style={{ color: 'var(--text-muted)' }}>No driver assigned yet</div>
                )}
              </div>
            </div>

            {/* Agreed Fare & Payment */}
            {selectedShipment.paymentRecord && (
              <div
                style={{
                  borderTop: '1px solid var(--border-color)',
                  paddingTop: '1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Agreed Fare</span>
                  <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                    Rs. {selectedShipment.paymentRecord.agreedFare.toLocaleString()}
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Payment Status</span>
                  <div>
                    <StatusBadge status={selectedShipment.paymentRecord.status} />
                  </div>
                </div>
              </div>
            )}

            {/* Full record: status history, trip log, proof of delivery, payment, tracking, messages (FR-AD-7) */}
            {detailError && <p style={{ color: 'var(--error)' }}>{detailError}</p>}
            {!detail && !detailError && <p style={{ color: 'var(--text-muted)' }}>Loading full record...</p>}
            {detail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                {/* Planned road route with pickup and drop-off (FR-RT-3) */}
                {detail.pickupLat != null && detail.dropoffLat != null && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Route</strong>
                    <p style={{ fontSize: '0.82rem', margin: '0.2rem 0 0.4rem' }}>
                      {detail.distanceKm != null ? `${Math.round(detail.distanceKm)} km` : ''}
                      {detail.isDistanceApproximate ? ' (approximate)' : ''}
                    </p>
                    <RouteMap
                      pickup={[detail.pickupLat, detail.pickupLng]}
                      dropoff={[detail.dropoffLat, detail.dropoffLng]}
                      polyline={detail.routePolyline}
                      height={220}
                    />
                  </section>
                )}

                <section>
                  <strong style={{ color: 'var(--primary)' }}>Status History &amp; Trip Log</strong>
                  {detail.trip?.statusLogs?.length ? (
                    <ul style={{ margin: '0.4rem 0 0 1rem', fontSize: '0.82rem' }}>
                      {detail.trip.statusLogs.map((l: any) => (
                        <li key={l.id}>
                          {new Date(l.timestamp).toLocaleString()} &middot; <strong>{l.status.replace(/_/g, ' ')}</strong>
                          {l.note ? ` · ${l.note}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No trip yet.</p>
                  )}
                </section>

                {detail.proofOfDelivery && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Proof of Delivery</strong>
                    {detail.proofOfDelivery.note && <p style={{ fontSize: '0.82rem' }}>{detail.proofOfDelivery.note}</p>}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                      {(detail.proofOfDelivery.signedUrls || []).map((u: string, i: number) => (
                        <a key={u} href={assetUrl(u)} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={assetUrl(u)} alt={`Proof of delivery ${i + 1}`} style={{ width: '96px', height: '96px', objectFit: 'cover', borderRadius: '6px' }} />
                        </a>
                      ))}
                    </div>
                  </section>
                )}

                {detail.paymentRecord && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Payment Record</strong>
                    <p style={{ fontSize: '0.82rem' }}>
                      Rs. {detail.paymentRecord.amountReceived.toLocaleString()} of Rs. {detail.paymentRecord.agreedFare.toLocaleString()} recorded
                      &middot; {detail.paymentRecord.status}
                      {detail.paymentRecord.isFrozen ? ' · frozen by a dispute' : ''}
                    </p>
                    {detail.paymentRecord.statusLogs?.length > 0 && (
                      <ul style={{ margin: '0.2rem 0 0 1rem', fontSize: '0.82rem' }}>
                        {detail.paymentRecord.statusLogs.map((l: any) => (
                          <li key={l.id}>
                            {new Date(l.timestamp).toLocaleString()} &middot; {l.previousStatus} &rarr; {l.newStatus} (Rs. {l.amountReceived.toLocaleString()})
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                {tracking && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Live Tracking</strong>
                    <p style={{ fontSize: '0.82rem' }}>
                      {tracking.latestPosition
                        ? `Last position ${tracking.latestPosition.latitude.toFixed(5)}, ${tracking.latestPosition.longitude.toFixed(5)} at ${new Date(tracking.latestPosition.recordedAt).toLocaleString()}`
                        : 'No position received yet.'}
                      {tracking.isInterrupted ? ' · tracking unavailable' : ''}
                      {tracking.latestPosition ? ` · about ${Math.round(tracking.remainingDistanceKm)} km to go` : ''}
                    </p>
                  </section>
                )}

                {detail.complaints?.length > 0 && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Complaints</strong>
                    <ul style={{ margin: '0.2rem 0 0 1rem', fontSize: '0.82rem' }}>
                      {detail.complaints.map((c: any) => (
                        <li key={c.id}>
                          {c.referenceCode} &middot; {c.category.replace(/_/g, ' ')} &middot; {c.status.replace(/_/g, ' ')}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {messages && (
                  <section>
                    <strong style={{ color: 'var(--primary)' }}>Message Thread (open complaint)</strong>
                    {messages.length === 0 ? (
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No messages.</p>
                    ) : (
                      <ul style={{ margin: '0.2rem 0 0 1rem', fontSize: '0.82rem' }}>
                        {messages.map((m: any) => (
                          <li key={m.id}>
                            {new Date(m.sentAt).toLocaleString()} &middot; <strong>{m.sender?.name}</strong>: {m.content}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setSelectedShipment(null)}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: '6px',
                  background: 'var(--primary)',
                  color: 'white',
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
