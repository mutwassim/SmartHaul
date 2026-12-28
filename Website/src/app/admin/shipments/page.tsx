'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api, assetUrl } from '@/services/api';
import { Bid, Shipment, ShipmentStatus } from '@/types';
import StatusBadge from '@/components/ui/StatusBadge';
import StatsCard from '@/components/ui/StatsCard';
import DataTable, { Column } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { ShipmentRoute } from '@/components/ui/ShipmentRoute';
import { ErrorBanner } from '@/components/ui/States';
import { friendlyError, humanise } from '../../../utils/messages';
import { Package, Truck, Clock, AlertTriangle, Eye, CheckCircle2, ShieldAlert, RefreshCw } from 'lucide-react';

interface StatusLog {
  id: string;
  status: ShipmentStatus;
  note?: string | null;
  timestamp: string;
}

/** The full record behind one row (FR-AD-7) */
type ShipmentDetail = Omit<Shipment, 'trip'> & {
  trip?: (NonNullable<Shipment['trip']> & { statusLogs?: StatusLog[] }) | null;
  proofOfDelivery?: { note?: string | null; signedUrls?: string[] } | null;
};

interface Tracking {
  latestPosition: { latitude: number; longitude: number; recordedAt: string } | null;
  remainingDistanceKm: number;
  isInterrupted: boolean;
}

interface ThreadMessage {
  id: string;
  content: string;
  sentAt: string;
  sender?: { name: string };
}

const NO_FILTERS = { from: '', to: '', pickup: '', dropoff: '', party: '' };
const TRACKING_REFRESH_MS = 15000;

export default function AdminShipmentsPage() {
  const { t, isRTL } = useLanguage();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [onlyExceptions, setOnlyExceptions] = useState<boolean>(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // Directory filters (FR-AD-6); applied with the Apply button
  const [filters, setFilters] = useState(NO_FILTERS);
  const [applied, setApplied] = useState(filters);
  // Window for cancelled shipments in the exceptions view (FR-AD-8)
  const [windowAmount, setWindowAmount] = useState(30);
  const [windowUnit, setWindowUnit] = useState<'days' | 'months' | 'years'>('days');
  const [ready, setReady] = useState(false);

  // A link can open the list with ?status= or ?exceptions=1 already chosen
  useEffect(() => {
    const initial = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('status');
      if (status) setSelectedStatus(status);
      if (params.get('exceptions') === '1') setOnlyExceptions(true);
      setReady(true);
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  const fetchShipments = useCallback(async () => {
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
    } catch (err) {
      setListError(friendlyError(err, 'Failed to load shipments'));
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, onlyExceptions, applied, windowAmount, windowUnit]);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      if (ready) fetchShipments();
    }, 0);
    return () => window.clearTimeout(initial);
  }, [ready, fetchShipments]);

  // Full record of the shipment under inspection (FR-AD-7)
  const [detail, setDetail] = useState<ShipmentDetail | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const inspect = (shipment: Shipment | null) => {
    setDetail(null);
    setTracking(null);
    setMessages(null);
    setDetailError(null);
    setSelectedShipment(shipment);
  };

  useEffect(() => {
    if (!selectedShipment) return;
    const id = selectedShipment.id;
    let closed = false;
    let refresh: number | undefined;
    const fail = (err: unknown) => {
      if (!closed) setDetailError(friendlyError(err, 'Could not load the shipment record'));
    };
    (async () => {
      try {
        const d = await api.get<ShipmentDetail>(`/shipments/${id}`);
        if (closed) return;
        setDetail(d);
        // Positions are followed only while the trip is active
        if (d.trip?.isTrackingActive) {
          const follow = () => api.get<Tracking>(`/tracking/shipment/${id}`).then((r) => { if (!closed) setTracking(r); }).catch(fail);
          follow();
          refresh = window.setInterval(follow, TRACKING_REFRESH_MS);
        }
        const complaintOpen = (d.complaints || []).some((c) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW');
        if (complaintOpen) {
          api.get<ThreadMessage[]>(`/messages/shipment/${id}`).then((r) => { if (!closed) setMessages(r); }).catch(fail);
        }
      } catch (err) {
        fail(err);
      }
    })();
    return () => {
      closed = true;
      window.clearInterval(refresh);
    };
  }, [selectedShipment]);

  const winner: Bid | undefined = detail?.bids?.find((b) => b.status === 'ACCEPTED');
  const fleetOwner = winner?.bidder?.role === 'FLEET_OWNER' ? winner.bidder : null;

  // Aggregate stats
  const totalCount = shipments.length;
  const inTransitCount = shipments.filter((s) => s.status === 'IN_TRANSIT').length;
  const bookedCount = shipments.filter((s) => s.status === 'BOOKED').length;
  const completedCount = shipments.filter((s) => s.status === 'COMPLETED' || s.status === 'DELIVERED').length;

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment',
      accessor: 'shipmentNumber',
      sortable: true,
      render: (s) => (
        <div>
          <div className="cell-main num">{s.shipmentNumber}</div>
          <div className="cell-sub">{t('Created')}{' '}{new Date(s.createdAt).toLocaleDateString()}</div>
        </div>
      ),
    },
    {
      header: 'Route',
      render: (s) => (
        <div>
          <div className="route-line">
            <span className="route-dot" aria-hidden="true" />
            <span><span className="sr-only">{t('Pickup:')}{' '}</span>{s.pickupAddress}</span>
          </div>
          <div className="route-line">
            <span className="route-dot is-end" aria-hidden="true" />
            <span><span className="sr-only">{t('Drop-off:')}{' '}</span>{s.dropoffAddress}</span>
          </div>
          <div className="cell-sub">
            {t('{0} km, about {1} h', [s.distanceKm, Math.round(s.durationMinutes / 60)])}
          </div>
        </div>
      ),
    },
    {
      header: 'Cargo',
      render: (s) => (
        <div>
          <div className="cell-main">{t(humanise(s.cargoType))}</div>
          <div className="cell-sub">
            {s.cargoWeight}{' '}{t('tonnes,')}{' '}{t(humanise(s.requiredVehicleType)).toLowerCase()}
          </div>
        </div>
      ),
    },
    {
      header: 'Cargo owner',
      render: (s) => (
        <div>
          <div className="cell-main">{s.cargoOwner?.name || t('Not recorded')}</div>
          <div className="cell-sub num">{s.cargoOwner?.phone || ''}</div>
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: 'status',
      sortable: true,
      render: (s) => (
        <div className="tags">
          <StatusBadge status={s.status} size="sm" />
          {s.exceptionReasons?.map((r) => (
            <span key={r} className="tag tag-red">
              <AlertTriangle size={14} aria-hidden="true" />
              {t(humanise(r))}
            </span>
          ))}
          {!s.exceptionReasons && s.complaints?.some((c) => c.status === 'PENDING' || c.status === 'UNDER_REVIEW') && (
            <span className="tag tag-red">
              <ShieldAlert size={14} aria-hidden="true" />
              {t('Disputed')}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (s) => (
        <button type="button" onClick={() => inspect(s)} className="btn btn-secondary btn-sm">
          <Eye size={16} aria-hidden="true" />
          {t('Inspect')}
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">{isRTL ? 'پلیٹ فارم ترسیلات ڈائریکٹری' : 'Shipments'}</h1>
          <p className="page-sub">
            {isRTL
              ? 'پلیٹ فارم پر موجود تمام ترسیلات کی مکمل نگرانی، تلاش اور استثنائی حالات کا معائنہ'
              : 'Find any shipment, open its full record, and see the ones that need attention.'}
          </p>
        </div>

        <button type="button" onClick={fetchShipments} disabled={loading} className="btn btn-secondary">
          <RefreshCw size={18} className={loading ? 'spin' : ''} aria-hidden="true" />
          {isRTL ? 'تازہ کریں' : 'Refresh'}
        </button>
      </div>

      {listError && <ErrorBanner message={listError} onRetry={() => { void fetchShipments(); }} />}

      {/* Counts for the list below, so they follow the filters */}
      <div className="stat-grid">
        <StatsCard
          title={isRTL ? 'کل ترسیلات' : 'Shipments'}
          value={totalCount}
          icon={Package}
          loading={loading}
          description={isRTL ? 'نیچے کی فہرست میں' : 'In the list below'}
        />
        <StatsCard
          title={isRTL ? 'بک شدہ' : 'Booked'}
          value={bookedCount}
          icon={Clock}
          color="cyan"
          loading={loading}
          description={isRTL ? 'سفر شروع ہونے کا انتظار' : 'Waiting for the trip to start'}
        />
        <StatsCard
          title={isRTL ? 'راستے میں' : 'In transit'}
          value={inTransitCount}
          icon={Truck}
          color="amber"
          loading={loading}
          description={isRTL ? 'فعال سفر' : 'On the road now'}
        />
        <StatsCard
          title={isRTL ? 'مکمل ترسیلات' : 'Delivered or completed'}
          value={completedCount}
          icon={CheckCircle2}
          color="emerald"
          loading={loading}
          description={isRTL ? 'کامیاب ترسیلات' : 'Cargo handed over'}
        />
      </div>

      {/* Status filter and exceptions switch */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div className="segmented" role="group" aria-label={t('Filter by status')}>
          {[
            { id: 'ALL', label: t('All') },
            { id: 'PENDING', label: t('Pending') },
            { id: 'BOOKED', label: t('Booked') },
            { id: 'IN_TRANSIT', label: t('In transit') },
            { id: 'DELIVERED', label: t('Delivered') },
            { id: 'COMPLETED', label: t('Completed') },
            { id: 'CANCELLED', label: t('Cancelled') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={!onlyExceptions && selectedStatus === tab.id}
              onClick={() => {
                setOnlyExceptions(false);
                setSelectedStatus(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={onlyExceptions}
          onClick={() => setOnlyExceptions(!onlyExceptions)}
          className={`btn ${onlyExceptions ? 'btn-toggle-on' : 'btn-secondary'}`}
        >
          <AlertTriangle size={18} aria-hidden="true" />
          {isRTL ? 'صرف استثنائی و تاخیر شدہ دکھائیں' : 'Exceptions only'}
        </button>
      </div>

      {/* Directory filters (FR-AD-6) or cancelled window (FR-AD-8) */}
      {onlyExceptions ? (
        <div className="toolbar" style={{ alignItems: 'center' }}>
          <span>{t('Delayed and disputed shipments, and shipments cancelled in the last')}</span>
          <input
            className="form-input"
            type="number"
            aria-label={t('Length of the cancelled window')}
            min={1}
            max={3650}
            style={{ width: '96px' }}
            value={windowAmount}
            onChange={(e) => setWindowAmount(Math.max(1, Math.min(3650, Math.round(Number(e.target.value) || 1))))}
          />
          <select
            className="form-select"
            aria-label={t('Unit of the cancelled window')}
            style={{ width: '130px' }}
            value={windowUnit}
            onChange={(e) => setWindowUnit(e.target.value as 'days' | 'months' | 'years')}
          >
            <option value="days">{t('days')}</option>
            <option value="months">{t('months')}</option>
            <option value="years">{t('years')}</option>
          </select>
        </div>
      ) : (
        <form
          className="toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(filters);
          }}
        >
          <label className="field">
            <span className="form-label">{t('Created from')}</span>
            <input className="form-input" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          </label>
          <label className="field">
            <span className="form-label">{t('Created to')}</span>
            <input className="form-input" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          </label>
          <label className="field">
            <span className="form-label">{t('Pickup region')}</span>
            <input className="form-input" placeholder={t('e.g. Lahore')} value={filters.pickup} onChange={(e) => setFilters({ ...filters, pickup: e.target.value })} />
          </label>
          <label className="field">
            <span className="form-label">{t('Drop-off region')}</span>
            <input className="form-input" placeholder={t('e.g. Karachi')} value={filters.dropoff} onChange={(e) => setFilters({ ...filters, dropoff: e.target.value })} />
          </label>
          <label className="field">
            <span className="form-label">{t('Name or phone')}</span>
            <input className="form-input" placeholder={t('Owner, driver or fleet')} value={filters.party} onChange={(e) => setFilters({ ...filters, party: e.target.value })} />
          </label>
          <div className="row-actions">
            <button type="submit" className="btn btn-primary">{t('Apply')}</button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFilters(NO_FILTERS);
                setApplied(NO_FILTERS);
              }}
            >
              {t('Clear')}
            </button>
          </div>
        </form>
      )}

      {/* Shipment Directory Table */}
      <DataTable
        title={onlyExceptions ? t('Shipments that need attention') : t('All shipments')}
        data={shipments}
        columns={columns}
        keyExtractor={(s) => s.id}
        loading={loading}
        searchable={true}
        searchPlaceholder={t('Search by number, cargo or address')}
        emptyMessage={onlyExceptions ? t('Nothing needs attention right now.') : t('No shipments match these filters.')}
        emptyImage="/images/empty-loads.png"
      />

      {/* Shipment Inspection Modal */}
      <Modal
        isOpen={!!selectedShipment}
        onClose={() => inspect(null)}
        title={selectedShipment ? t('Shipment {0}', [selectedShipment.shipmentNumber]) : t('Shipment')}
        maxWidth="760px"
      >
        {selectedShipment && (
          <div className="form-stack">
            <div className="panel-head">
              <StatusBadge status={selectedShipment.status} />
              <span className="cell-sub" style={{ marginTop: 0 }}>{t('Record ID:')}{' '}{selectedShipment.id}</span>
            </div>

            <dl className="facts">
              <div className="span-all">
                <dt>{t('Pickup')}</dt>
                <dd>{selectedShipment.pickupAddress}</dd>
              </div>
              <div className="span-all">
                <dt>{t('Drop-off')}</dt>
                <dd>{selectedShipment.dropoffAddress}</dd>
              </div>
              <div>
                <dt>{t('Cargo')}</dt>
                <dd>{t(humanise(selectedShipment.cargoType))}, {selectedShipment.cargoWeight}{' '}{t('tonnes')}</dd>
              </div>
              <div>
                <dt>{t('Vehicle needed')}</dt>
                <dd>{t(humanise(selectedShipment.requiredVehicleType))}</dd>
              </div>
              <div>
                <dt>{t('Distance and time')}</dt>
                <dd>{t('{0} km, about {1} h', [selectedShipment.distanceKm, Math.round(selectedShipment.durationMinutes / 60)])}</dd>
              </div>
              <div>
                <dt>{t('Expected delivery')}</dt>
                <dd>{new Date(selectedShipment.expectedDeliveryDate).toLocaleDateString()}</dd>
              </div>
              <div>
                <dt>{t('Cargo owner')}</dt>
                <dd>
                  {selectedShipment.cargoOwner?.name || t('Not recorded')}
                  <span className="cell-sub num" style={{ fontWeight: 500 }}>
                    {selectedShipment.cargoOwner?.phone || selectedShipment.cargoOwner?.email}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('Driver and vehicle')}</dt>
                {selectedShipment.trip?.driver ? (
                  <dd>
                    {selectedShipment.trip.driver.name}
                    <span className="cell-sub" style={{ fontWeight: 500 }}>
                      {selectedShipment.trip.driver.phone} · {selectedShipment.trip.vehicle?.model || t('Vehicle assigned')}
                    </span>
                  </dd>
                ) : (
                  <dd>{t('No driver assigned yet')}</dd>
                )}
              </div>
              {fleetOwner && (
                <div>
                  <dt>{t('Fleet owner')}</dt>
                  <dd>{fleetOwner.name}</dd>
                </div>
              )}
              {selectedShipment.paymentRecord && (
                <div>
                  <dt>{t('Agreed fare')}</dt>
                  <dd className="tags" style={{ alignItems: 'center' }}>
                    <span className="num">Rs. {selectedShipment.paymentRecord.agreedFare.toLocaleString()}</span>
                    <StatusBadge status={selectedShipment.paymentRecord.status} size="sm" />
                  </dd>
                </div>
              )}
            </dl>

            {/* Full record: status history, trip log, proof of delivery, payment, tracking, messages (FR-AD-7) */}
            {detailError && <ErrorBanner message={detailError} />}
            {!detail && !detailError && (
              <div role="status">
                <span className="sr-only">{t('Loading the full record')}</span>
                <div className="skeleton" aria-hidden="true" style={{ height: '160px', borderRadius: '18px' }} />
              </div>
            )}
            {detail && (
              <>
                {/* Planned road route with pickup and drop-off (FR-RT-3) */}
                {detail.pickupLat != null && detail.dropoffLat != null && (
                  <section className="section-block">
                    <h3>
                      {t('Route')}
                      {detail.distanceKm != null ? `, ${Math.round(detail.distanceKm)} km` : ''}
                      {detail.isDistanceApproximate ? ` ${t('(approximate)')}` : ''}
                    </h3>
                    <ShipmentRoute shipment={selectedShipment.id === detail.id ? (detail as Shipment) : selectedShipment} />
                  </section>
                )}

                {tracking && (
                  <section className="section-block">
                    <h3>{t('Live tracking')}</h3>
                    <p>
                      {tracking.latestPosition
                        ? t('Last seen at {0}, {1}, {2}. About {3} km to go.', [tracking.latestPosition.latitude.toFixed(5), tracking.latestPosition.longitude.toFixed(5), new Date(tracking.latestPosition.recordedAt).toLocaleString(), Math.round(tracking.remainingDistanceKm)])
                        : t('No position received yet.')}
                    </p>
                    {tracking.isInterrupted && (
                      <p className="tag tag-red" style={{ marginTop: '8px' }}>
                        <AlertTriangle size={14} aria-hidden="true" />{' '}
                        {tracking.latestPosition
                          ? t('Tracking interrupted: nothing received since {0}', [new Date(tracking.latestPosition.recordedAt).toLocaleString()])
                          : t('Tracking interrupted: no position received yet')}
                      </p>
                    )}
                  </section>
                )}

                <section className="section-block">
                  <h3>{t('Status history and trip log')}</h3>
                  {detail.trip?.statusLogs?.length ? (
                    <ul className="log">
                      {detail.trip.statusLogs.map((l) => (
                        <li key={l.id}>
                          <strong>{t(humanise(l.status))}</strong>
                          {l.note ? `: ${l.note}` : ''}
                          <time dateTime={l.timestamp}>{new Date(l.timestamp).toLocaleString()}</time>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="quiet">{t('No trip yet.')}</p>
                  )}
                </section>

                {detail.proofOfDelivery && (
                  <section className="section-block">
                    <h3>{t('Proof of delivery')}</h3>
                    {detail.proofOfDelivery.note && <p style={{ marginBottom: '10px' }}>{detail.proofOfDelivery.note}</p>}
                    <div className="thumbs">
                      {(detail.proofOfDelivery.signedUrls || []).map((u, i) => (
                        <a key={u} href={assetUrl(u)} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={assetUrl(u)} alt={t('Proof of delivery {0}, opens in a new tab', [i + 1])} />
                        </a>
                      ))}
                    </div>
                  </section>
                )}

                {detail.paymentRecord && (
                  <section className="section-block">
                    <h3>{t('Payment record')}</h3>
                    <p>
                      {t('Rs. {0} of Rs. {1} recorded as received.', [
                        detail.paymentRecord.amountReceived.toLocaleString(),
                        detail.paymentRecord.agreedFare.toLocaleString(),
                      ])}{' '}
                      {detail.paymentRecord.isFrozen ? t('Frozen by a dispute.') : t(humanise(detail.paymentRecord.status))}
                    </p>
                    {!!detail.paymentRecord.statusLogs?.length && (
                      <ul className="log" style={{ marginTop: '12px' }}>
                        {detail.paymentRecord.statusLogs.map((l) => (
                          <li key={l.id}>
                            <strong className="num">Rs. {l.amountReceived.toLocaleString()}</strong> · {t(humanise(l.previousStatus))} → {t(humanise(l.newStatus))}
                            <time dateTime={l.timestamp}>{new Date(l.timestamp).toLocaleString()}</time>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                {!!detail.complaints?.length && (
                  <section className="section-block">
                    <h3>{t('Complaints')}</h3>
                    <ul className="row-list">
                      {detail.complaints.map((c) => (
                        <li key={c.id} className="row-item">
                          <span>
                            <strong>{c.referenceCode}</strong> · {t(humanise(c.category))}
                          </span>
                          <StatusBadge status={c.status} size="sm" />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {messages && (
                  <section className="section-block">
                    <h3>{t('Messages (open complaint)')}</h3>
                    {messages.length === 0 ? (
                      <p className="quiet">{t('No messages.')}</p>
                    ) : (
                      <ul className="log">
                        {messages.map((m) => (
                          <li key={m.id}>
                            <strong>{m.sender?.name}</strong>: {m.content}
                            <time dateTime={m.sentAt}>{new Date(m.sentAt).toLocaleString()}</time>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => inspect(null)}>
                {t('Close')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
