'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { Shipment, Vehicle } from '../../../types';
import { Gavel, Undo2 } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

export default function FleetBidsPage() {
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

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoadError(null);
    try {
      const [vData, sData] = await Promise.all([
        api.get<Vehicle[]>('/fleet/vehicles'),
        api.get<Shipment[]>('/driver/matched-shipments'), // Reuse matching endpoint
      ]);
      setVehicles(vData || []);
      setShipments(sData || []);
      if (vData && vData.length > 0) {
        setVehicleId(vData[0].id);
      }
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenBidModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setProposedFare('');
    // Pre-select an available vehicle that can carry this shipment (BR-4, BR-5, BR-12)
    const fit = vehicles.find(
      (v) =>
        v.availabilityStatus === 'AVAILABLE' &&
        v.vehicleType === shipment.requiredVehicleType &&
        v.ratedCapacity >= shipment.cargoWeight
    );
    setVehicleId(fit?.id ?? vehicles[0]?.id ?? '');
    setEstimatedDeliveryTime(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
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
      await api.post('/driver/bids', {
        shipmentId: selectedShipment?.id,
        proposedFare: Number(proposedFare),
        estimatedDeliveryTime: new Date(estimatedDeliveryTime).toISOString(),
        vehicleId,
      });

      setIsBidModalOpen(false);
      notify('Your bid has been sent.');
      fetchData();
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to submit bid'));
    } finally {
      setIsProcessing(false);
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
              Return load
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
            <span><span className="sr-only">Pickup: </span>{item.pickupAddress}</span>
          </div>
          <div className="route-line">
            <span className="route-dot is-end" aria-hidden="true" />
            <span><span className="sr-only">Drop-off: </span>{item.dropoffAddress}</span>
          </div>
          <span className="cell-sub">
            {item.distanceKm} km, about {Math.round(item.durationMinutes / 60)} h
          </span>
        </div>
      ),
    },
    {
      header: 'Cargo',
      render: (item) => (
        <div>
          <strong>{item.cargoWeight} tonnes</strong>
          <span className="cell-sub">
            {humanise(item.cargoType)}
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
          {humanise(item.requiredVehicleType)}
        </span>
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
      render: (item) => (
        <button
          className="btn btn-primary btn-sm"
          onClick={() => handleOpenBidModal(item)}
        >
          <Gavel size={16} aria-hidden="true" />
          <span>Place bid</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchData(); }} />}
      <div>
        <h1 className="page-title">
          Matched loads
        </h1>
        <p className="page-sub">
          Open loads that fit your vehicles by body type and capacity. Send your fare and the cargo owner compares bids.
        </p>
      </div>

      <DataTable
        columns={columns}
        data={shipments}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Search by route, cargo or vehicle"
        isLoading={isLoading}
        emptyMessage="No open loads match your vehicles right now."
        emptyImage="/images/empty-loads.png"
      />

      {/* Submit Fleet Bid Modal (FR-FO-10) */}
      <Modal
        isOpen={isBidModalOpen}
        onClose={() => setIsBidModalOpen(false)}
        title={`Place bid: ${selectedShipment?.shipmentNumber || ''}`}
        maxWidth="500px"
      >
        <form onSubmit={handleSubmitBid} className="form-stack">
          <dl className="facts">
            <div className="span-all">
              <dt>Route</dt>
              <dd>{selectedShipment?.pickupAddress} → {selectedShipment?.dropoffAddress}</dd>
            </div>
            <div>
              <dt>Load</dt>
              <dd>{selectedShipment?.cargoWeight} tonnes, {humanise(selectedShipment?.cargoType).toLowerCase()}</dd>
            </div>
            <div>
              <dt>Distance</dt>
              <dd>{selectedShipment?.distanceKm} km</dd>
            </div>
          </dl>

          <div>
            <label className="form-label" htmlFor="proposed-fare">Your fare (PKR)</label>
            <input
              id="proposed-fare"
              type="number"
              required
              min="1000"
              placeholder="e.g. 55000"
              className="form-input"
              value={proposedFare}
              onChange={(e) => setProposedFare(e.target.value === '' ? '' : Number(e.target.value))}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="offered-vehicle">Vehicle</label>
            <select
              id="offered-vehicle"
              className="form-select"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNumber}, {v.model} ({humanise(v.vehicleType)}, {v.ratedCapacity} t)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="estimated-delivery-arrival">Estimated delivery time</label>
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
            <p className="field-error" role="alert">{formError}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsBidModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing} aria-busy={isProcessing}>
              Submit bid
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
