'use client';

import React, { useCallback, useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { Shipment, Vehicle } from '../../../types';
import { Gavel, Undo2, Pencil } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { VerifyFirstNote } from '../../../components/ui/VerifyFirstNote';
import { friendlyError, humanise } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

// The value of a datetime-local field is local time, not UTC
const localInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

const NO_FILTERS = { pickup: '', dropoff: '', cargoType: '', maxWeight: '', vehicleType: '' };

export default function FleetBidsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const canOperate = user?.accountStatus === 'VERIFIED';
  const [filters, setFilters] = useState(NO_FILTERS);
  const [loadToWithdraw, setLoadToWithdraw] = useState<Shipment | null>(null);
  const notify = useToast();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Bidding Modal State
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [isBidModalOpen, setIsBidModalOpen] = useState(false);
  const [proposedFare, setProposedFare] = useState<number | ''>('');
  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoadError(null);
    if (!canOperate) {
      setIsLoading(false);
      return;
    }
    try {
      const [vData, sData] = await Promise.all([
        api.get<Vehicle[]>('/fleet/vehicles'),
        api.get<Shipment[]>('/driver/matched-shipments'), // Reuse matching endpoint
      ]);
      setVehicles(vData || []);
      setShipments(sData || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  }, [canOperate]);

  useEffect(() => {
    const initial = window.setTimeout(fetchData, 0);
    return () => window.clearTimeout(initial);
  }, [fetchData]);

  // Available vehicles whose body and capacity suit the load, as the server decided (FR-FO-9)
  const suitable = (shipment: Shipment | null) => vehicles.filter((v) => shipment?.qualifyingVehicleIds?.includes(v.id));

  const cargoTypes = [...new Set(shipments.map((s) => s.cargoType))].sort();
  const vehicleTypes = [...new Set(shipments.map((s) => s.requiredVehicleType))].sort();
  const has = (text: string, part: string) => text.toLowerCase().includes(part.trim().toLowerCase());
  const visible = shipments.filter(
    (s) =>
      has(s.pickupAddress, filters.pickup) &&
      has(s.dropoffAddress, filters.dropoff) &&
      (!filters.cargoType || s.cargoType === filters.cargoType) &&
      (!filters.vehicleType || s.requiredVehicleType === filters.vehicleType) &&
      (!filters.maxWeight || s.cargoWeight <= Number(filters.maxWeight))
  );

  const handleOpenBidModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    const mine = shipment.myBid;
    setProposedFare(mine ? mine.proposedFare : '');
    // The exact body type asked for comes first, then any other vehicle that can carry it (BR-4, BR-5, BR-12)
    const fits = suitable(shipment);
    setVehicleId((fits.find((v) => v.vehicleType === shipment.requiredVehicleType) || fits[0])?.id ?? '');
    setEstimatedDeliveryTime(localInput(mine ? new Date(mine.estimatedDeliveryTime) : new Date(Date.now() + 24 * 60 * 60 * 1000)));
    setFormError(null);
    setIsBidModalOpen(true);
  };

  const handleSubmitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposedFare || Number(proposedFare) <= 0) {
      setFormError('Enter a fare above zero.');
      return;
    }

    setIsProcessing(true);
    setFormError(null);

    try {
      const offer = { proposedFare: Number(proposedFare), estimatedDeliveryTime: new Date(estimatedDeliveryTime).toISOString() };
      if (selectedShipment?.myBid) await api.put(`/driver/bids/${selectedShipment.myBid.id}`, offer);
      else await api.post('/driver/bids', { ...offer, shipmentId: selectedShipment?.id, vehicleId });

      setIsBidModalOpen(false);
      notify(selectedShipment?.myBid ? 'Your bid has been revised.' : 'Your bid has been sent.');
      fetchData();
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to submit bid'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWithdraw = async () => {
    if (!loadToWithdraw?.myBid) return;
    setIsProcessing(true);
    try {
      await api.delete(`/driver/bids/${loadToWithdraw.myBid.id}`);
      notify('Your bid has been withdrawn.');
      fetchData();
    } catch (err) {
      notify(friendlyError(err, 'We couldn’t withdraw this bid.'), 'error');
    } finally {
      setIsProcessing(false);
      setLoadToWithdraw(null);
    }
  };

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment',
      accessor: 'shipmentNumber',
      sortable: true,
      render: (item) => (
        <div>
          <strong className="num" style={{ display: 'block' }}>{item.shipmentNumber}</strong>
          {item.recommendation?.isReturnLoad && (
            <span className="tag tag-green" style={{ marginTop: '6px' }}>
              <Undo2 size={14} aria-hidden="true" />
              {t('Return load')}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Route',
      render: (item) => (
        <div>
          <div className="route-line">
            <span className="route-dot" aria-hidden="true" />
            <span><span className="sr-only">{t('Pickup:')}{' '}</span>{item.pickupAddress}</span>
          </div>
          <div className="route-line">
            <span className="route-dot is-end" aria-hidden="true" />
            <span><span className="sr-only">{t('Drop-off:')}{' '}</span>{item.dropoffAddress}</span>
          </div>
          <span className="cell-sub">
            {t('{0} km, about {1} h', [item.distanceKm, Math.round(item.durationMinutes / 60)])}
          </span>
        </div>
      ),
    },
    {
      header: 'Cargo',
      render: (item) => (
        <div>
          <strong>{item.cargoWeight}{' '}{t('tonnes')}</strong>
          <span className="cell-sub">
            {t(humanise(item.cargoType))}
          </span>
        </div>
      ),
    },
    {
      header: 'Vehicle needed',
      accessor: 'requiredVehicleType',
      sortable: true,
      render: (item) => (
        <span className="tag">
          {t(humanise(item.requiredVehicleType))}
        </span>
      ),
    },
    {
      header: 'Your vehicles that fit',
      render: (item) => (
        <div className="tags">
          {suitable(item).map((v) => (
            <code key={v.id} className="plate">{v.registrationNumber}</code>
          ))}
        </div>
      ),
    },
    {
      header: 'Deliver by',
      accessor: 'expectedDeliveryDate',
      sortable: true,
      render: (item) => (
        <div className="num">
          {new Date(item.expectedDeliveryDate).toLocaleDateString()}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (item) =>
        item.myBid ? (
          <div>
            <span className="cell-sub num" style={{ marginBottom: '6px' }}>{t('Your bid: Rs. {0}', [item.myBid.proposedFare.toLocaleString()])}</span>
            <div className="row-actions">
              <button className="btn btn-secondary btn-sm" onClick={() => handleOpenBidModal(item)}>
                <Pencil size={16} aria-hidden="true" />
                <span>{t('Revise')}</span>
              </button>
              <button className="btn btn-danger-soft btn-sm" onClick={() => setLoadToWithdraw(item)}>
                <Undo2 size={16} aria-hidden="true" />
                <span>{t('Withdraw')}</span>
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-primary btn-sm" disabled={suitable(item).length === 0} onClick={() => handleOpenBidModal(item)}>
            <Gavel size={16} aria-hidden="true" />
            <span>{t('Place bid')}</span>
          </button>
        ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchData(); }} />}
      <div>
        <h1 className="page-title">
          {t('Matched loads')}
        </h1>
        <p className="page-sub">
          {t('Open loads that fit your vehicles by body type and capacity. Send your fare and the cargo owner compares bids.')}
        </p>
      </div>

      {!canOperate && <VerifyFirstNote />}

      {/* Filters (FR-FO-9) */}
      <div className="toolbar">
        <label className="field">
          <span className="form-label">{t('Pickup location')}</span>
          <input className="form-input" placeholder={t('e.g. Lahore')} value={filters.pickup} onChange={(e) => setFilters({ ...filters, pickup: e.target.value })} />
        </label>
        <label className="field">
          <span className="form-label">{t('Drop-off location')}</span>
          <input className="form-input" placeholder={t('e.g. Karachi')} value={filters.dropoff} onChange={(e) => setFilters({ ...filters, dropoff: e.target.value })} />
        </label>
        <label className="field">
          <span className="form-label">{t('Cargo type')}</span>
          <select className="form-select" value={filters.cargoType} onChange={(e) => setFilters({ ...filters, cargoType: e.target.value })}>
            <option value="">{t('All')}</option>
            {cargoTypes.map((c) => <option key={c} value={c}>{t(humanise(c))}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="form-label">{t('Weight up to (tonnes)')}</span>
          <input className="form-input" type="number" min="0" step="0.5" value={filters.maxWeight} onChange={(e) => setFilters({ ...filters, maxWeight: e.target.value })} />
        </label>
        <label className="field">
          <span className="form-label">{t('Vehicle needed')}</span>
          <select className="form-select" value={filters.vehicleType} onChange={(e) => setFilters({ ...filters, vehicleType: e.target.value })}>
            <option value="">{t('All')}</option>
            {vehicleTypes.map((v) => <option key={v} value={v}>{t(humanise(v))}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" onClick={() => setFilters(NO_FILTERS)}>{t('Clear')}</button>
      </div>

      <DataTable
        columns={columns}
        data={visible}
        keyExtractor={(item) => item.id}
        searchPlaceholder={t('Search by route, cargo or vehicle')}
        isLoading={isLoading}
        emptyMessage={shipments.length > 0 ? t('No loads match these filters.') : t('No open loads match your vehicles right now.')}
        emptyImage="/images/empty-loads.png"
      />

      {/* Submit Fleet Bid Modal (FR-FO-10) */}
      <Modal
        isOpen={isBidModalOpen}
        onClose={() => setIsBidModalOpen(false)}
        title={t(selectedShipment?.myBid ? 'Revise bid: {0}' : 'Place bid: {0}', [selectedShipment?.shipmentNumber || ''])}
        maxWidth="500px"
      >
        <form onSubmit={handleSubmitBid} className="form-stack">
          <dl className="facts">
            <div className="span-all">
              <dt>{t('Route')}</dt>
              <dd>{selectedShipment?.pickupAddress} → {selectedShipment?.dropoffAddress}</dd>
            </div>
            <div>
              <dt>{t('Load')}</dt>
              <dd>{selectedShipment?.cargoWeight}{' '}{t('tonnes,')}{' '}{t(humanise(selectedShipment?.cargoType)).toLowerCase()}</dd>
            </div>
            <div>
              <dt>{t('Distance')}</dt>
              <dd>{selectedShipment?.distanceKm} km</dd>
            </div>
          </dl>

          <div>
            <label className="form-label" htmlFor="proposed-fare">{t('Your fare (PKR)')}</label>
            <input
              id="proposed-fare"
              type="number"
              required
              min="1"
              placeholder="e.g. 55000"
              className="form-input"
              value={proposedFare}
              onChange={(e) => setProposedFare(e.target.value === '' ? '' : Number(e.target.value))}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="offered-vehicle">{t('Vehicle')}</label>
            <select
              id="offered-vehicle"
              className="form-select"
              value={selectedShipment?.myBid?.vehicleId || vehicleId}
              disabled={!!selectedShipment?.myBid}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              {(selectedShipment?.myBid ? vehicles.filter((v) => v.id === selectedShipment.myBid?.vehicleId) : suitable(selectedShipment)).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNumber}, {v.model} ({t(humanise(v.vehicleType))}, {v.ratedCapacity} t)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="estimated-delivery-arrival">{t('Estimated delivery time')}</label>
            <input
              id="estimated-delivery-arrival"
              type="datetime-local"
              required
              className="form-input"
              value={estimatedDeliveryTime}
              onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
            />
          </div>

          {formError && (
            <p className="field-error" role="alert">{t(formError)}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsBidModalOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing} aria-busy={isProcessing}>
              {selectedShipment?.myBid ? t('Save bid') : t('Submit bid')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!loadToWithdraw} onClose={() => setLoadToWithdraw(null)} title={t('Withdraw this bid?')} maxWidth="460px">
        <div className="form-stack">
          <p>{t('The cargo owner will no longer see your bid on {0}. You can bid again while the load is open.', [loadToWithdraw?.shipmentNumber || ''])}</p>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setLoadToWithdraw(null)}>{t('Keep bid')}</button>
            <button type="button" className="btn btn-danger" disabled={isProcessing} onClick={handleWithdraw}>{t('Withdraw bid')}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
