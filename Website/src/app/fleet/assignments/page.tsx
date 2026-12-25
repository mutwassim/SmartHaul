'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { Shipment, Vehicle, User } from '../../../types';
import { ClipboardList } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

export default function FleetAssignmentsPage() {
  const { t } = useLanguage();
  const notify = useToast();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Assignment Modal
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoadError(null);
    try {
      const [vData, dData, sData] = await Promise.all([
        api.get<Vehicle[]>('/fleet/vehicles'),
        api.get<User[]>('/fleet/drivers'),
        api.get<Shipment[]>('/fleet/bookings'),
      ]);
      setVehicles(vData || []);
      setDrivers(dData || []);
      setShipments(sData || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const availableVehicles = vehicles.filter((v) => v.availabilityStatus === 'AVAILABLE');
  // Someone who has only been invited cannot be assigned until they accept
  const verifiedDrivers = drivers.filter((d) => d.accountStatus === 'VERIFIED' && d.linkStatus !== 'INVITED');

  const handleOpenAssignModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    // Preselect only what the lists offer, so the form always sends what it shows:
    // the right body type first, then any available vehicle that can carry the weight
    const able = availableVehicles.filter((v) => v.ratedCapacity >= shipment.cargoWeight);
    const fit = able.find((v) => v.vehicleType === shipment.requiredVehicleType) ?? able[0];
    setSelectedVehicleId(fit?.id ?? '');
    setSelectedDriverId(verifiedDrivers[0]?.id ?? '');
    setFormError(null);
    setIsAssignModalOpen(true);
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    setFormError(null);

    try {
      await api.post('/fleet/assign', {
        shipmentId: selectedShipment?.id,
        vehicleId: selectedVehicleId,
        driverId: selectedDriverId,
      });

      setIsAssignModalOpen(false);
      notify('Driver and vehicle assigned to the shipment.');
      fetchData();
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to assign resources'));
    } finally {
      setIsProcessing(false);
    }
  };

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment',
      accessor: 'shipmentNumber',
      sortable: true,
      render: (item) => <strong className="num">{item.shipmentNumber}</strong>,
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
        </div>
      ),
    },
    {
      header: 'Cargo',
      render: (item) => (
        <div>
          <strong>{item.cargoWeight}{' '}{t('tonnes')}</strong>
          <span className="cell-sub">{t(humanise(item.cargoType))}</span>
        </div>
      ),
    },
    {
      header: 'Vehicle needed',
      accessor: 'requiredVehicleType',
      render: (item) => (
        <span className="tag">
          {t(humanise(item.requiredVehicleType))}
        </span>
      ),
    },
    {
      header: 'Actions',
      render: (item) => (
        <button
          className="btn btn-primary btn-sm"
          onClick={() => handleOpenAssignModal(item)}
        >
          <ClipboardList size={16} aria-hidden="true" />
          <span>{t('Assign driver and vehicle')}</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchData(); }} />}
      <div>
        <h1 className="page-title">
          {t('Assignments')}
        </h1>
        <p className="page-sub">
          {t('Choose the driver and vehicle for each load you have won.')}
        </p>
      </div>

      <DataTable
        columns={columns}
        data={shipments}
        keyExtractor={(item) => item.id}
        searchPlaceholder={t('Search won bookings')}
        isLoading={isLoading}
        emptyMessage={t('No won bookings are waiting for a driver.')}
        emptyImage="/images/empty-bids.png"
      />

      {/* Resource Assignment Modal (FR-FO-11) */}
      <Modal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        title={t('Assign to {0}', [selectedShipment?.shipmentNumber || ''])}
        maxWidth="500px"
      >
        <form onSubmit={handleAssign} className="form-stack">
          <dl className="facts">
            <div>
              <dt>{t('Vehicle needed')}</dt>
              <dd>{t(humanise(selectedShipment?.requiredVehicleType))}</dd>
            </div>
            <div>
              <dt>{t('Cargo weight')}</dt>
              <dd>{selectedShipment?.cargoWeight}{' '}{t('tonnes')}</dd>
            </div>
          </dl>

          <div>
            <label className="form-label" htmlFor="select-fleet-vehicle">{t('Vehicle')}</label>
            <select
              id="select-fleet-vehicle"
              className="form-select"
              required
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
            >
              <option value="">{t('Choose a vehicle')}</option>
              {availableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNumber}, {v.model} ({t(humanise(v.vehicleType))}, {v.ratedCapacity} t)
                </option>
              ))}
            </select>
            <p className="form-hint">
              {availableVehicles.length === 0
                ? t('None of your vehicles is available right now.')
                : t('Available vehicles only. It must carry at least {0} tonnes.', [selectedShipment?.cargoWeight ?? 0])}
            </p>
          </div>

          <div>
            <label className="form-label" htmlFor="select-driver">{t('Driver')}</label>
            <select
              id="select-driver"
              className="form-select"
              required
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
            >
              <option value="">{t('Choose a driver')}</option>
              {verifiedDrivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}, {d.phone} ({d.completedTripsCount}{' '}{t('trips)')}
                </option>
              ))}
            </select>
            <p className="form-hint">
              {verifiedDrivers.length === 0 ? t('No verified driver has joined your fleet yet.') : t('Verified drivers who have joined your fleet.')}
            </p>
          </div>

          {formError && (
            <p className="field-error" role="alert">{t(formError)}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsAssignModalOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing} aria-busy={isProcessing}>
              {t('Confirm assignment')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
