'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { Vehicle, VehicleType } from '../../../types';
import { PlusCircle, Trash2, Wrench, CheckCircle2 } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

export default function FleetVehiclesPage() {
  const { t } = useLanguage();
  const notify = useToast();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Vehicle waiting for the owner to confirm removal
  const [vehicleToRemove, setVehicleToRemove] = useState<Vehicle | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('OPEN_BODY');
  const [ratedCapacity, setRatedCapacity] = useState<number>(3);
  const [model, setModel] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [isProcessing, setIsProcessing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    fetchVehicles();
  }, []);

  const fetchVehicles = async () => {
    setLoadError(null);
    try {
      const data = await api.get<Vehicle[]>('/fleet/vehicles');
      setVehicles(data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    setFormError(null);

    try {
      await api.post('/fleet/vehicles', {
        registrationNumber,
        vehicleType,
        ratedCapacity: Number(ratedCapacity),
        model,
        year: Number(year),
      });

      setIsAddModalOpen(false);
      setRegistrationNumber('');
      setModel('');
      fetchVehicles();
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to register vehicle'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleToggleMaintenance = async (vehicle: Vehicle) => {
    const newStatus = vehicle.availabilityStatus === 'UNDER_MAINTENANCE' ? 'AVAILABLE' : 'UNDER_MAINTENANCE';
    try {
      await api.put(`/fleet/vehicles/${vehicle.id}`, {
        availabilityStatus: newStatus,
      });
      fetchVehicles();
    } catch (err) {
      notify(friendlyError(err, 'We couldn’t update the vehicle status.'), 'error');
    }
  };

  const handleDeleteVehicle = async (vehicleId: string) => {
    setIsRemoving(true);
    try {
      await api.delete(`/fleet/vehicles/${vehicleId}`);
      fetchVehicles();
    } catch (err) {
      notify(friendlyError(err, 'This vehicle can’t be removed while it is assigned to an active shipment.'), 'error');
    } finally {
      setIsRemoving(false);
      setVehicleToRemove(null);
    }
  };

  const columns: Column<Vehicle>[] = [
    {
      header: 'Vehicle',
      accessor: 'model',
      sortable: true,
      render: (item) => (
        <div>
          <strong>{item.model}</strong>
          <span className="cell-sub">
            {item.year}
          </span>
        </div>
      ),
    },
    {
      header: 'Registration',
      accessor: 'registrationNumber',
      sortable: true,
      render: (item) => <code className="plate">{item.registrationNumber}</code>,
    },
    {
      header: 'Body type',
      accessor: 'vehicleType',
      sortable: true,
      render: (item) => (
        <span className="tag">
          {t(humanise(item.vehicleType))}
        </span>
      ),
    },
    {
      header: 'Capacity',
      accessor: 'ratedCapacity',
      sortable: true,
      render: (item) => <strong>{item.ratedCapacity}{' '}{t('tonnes')}</strong>,
    },
    {
      header: 'Space left',
      accessor: 'remainingCapacity',
      sortable: true,
      render: (item) => (
        <span title={t('{0} t on active shipments', [item.assignedCargoTonnes ?? 0])}>
          {(item.remainingCapacity ?? item.ratedCapacity).toLocaleString()}{' '}{t('tonnes')}
        </span>
      ),
    },
    {
      header: 'Availability',
      accessor: 'availabilityStatus',
      sortable: true,
      render: (item) => <StatusBadge status={item.availabilityStatus} size="sm" />,
    },
    {
      header: 'Actions',
      render: (item) => (
        <div className="row-actions">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => handleToggleMaintenance(item)}
          >
            {item.availabilityStatus === 'UNDER_MAINTENANCE' ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : (
              <Wrench size={16} aria-hidden="true" />
            )}
            <span>{item.availabilityStatus === 'UNDER_MAINTENANCE' ? t('Set available') : t('Maintenance')}</span>
          </button>
          <button
            type="button"
            className="btn btn-danger-soft btn-sm btn-icon"
            onClick={() => setVehicleToRemove(item)}
            aria-label={t('Remove {0}', [item.registrationNumber])}
            title={t('Remove vehicle')}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchVehicles(); }} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="page-title">
            {t('Vehicles')}
          </h1>
          <p className="page-sub">
            {t('Your fleet’s trucks. Loads are matched by body type, capacity and availability.')}
          </p>
        </div>

        <button
          className="btn btn-primary"
          onClick={() => {
            setFormError(null);
            setIsAddModalOpen(true);
          }}
        >
          <PlusCircle size={18} aria-hidden="true" />
          <span>{t('Register vehicle')}</span>
        </button>
      </div>

      <DataTable
        columns={columns}
        data={vehicles}
        keyExtractor={(item) => item.id}
        searchPlaceholder={t('Search by model or registration')}
        isLoading={isLoading}
        emptyMessage={t('No vehicles yet. Register your first one to start seeing loads.')}
        emptyImage="/images/empty-loads.png"
      />

      {/* Register Vehicle Modal (FR-FO-3) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('Register a vehicle')}
        maxWidth="540px"
      >
        <form onSubmit={handleAddVehicle} className="form-stack">
          <div>
            <label className="form-label" htmlFor="vehicle-registration-number">{t('Registration number')}</label>
            <input
              id="vehicle-registration-number"
              type="text"
              required
              placeholder={t('e.g. LES-2024-9988')}
              className="form-input"
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
            />
          </div>

          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="vehicle-make-model">{t('Make and model')}</label>
              <input
                id="vehicle-make-model"
                type="text"
                required
                placeholder={t('e.g. Hino 500 Super Dolphin')}
                className="form-input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="manufacturing-year">{t('Year')}</label>
              <input
                id="manufacturing-year"
                type="number"
                required
                className="form-input"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="vehicle-body-type">{t('Body type')}</label>
              <select
                id="vehicle-body-type"
                className="form-select"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
              >
                <option value="OPEN_BODY">{t('Open-body truck (1–3t)')}</option>
                <option value="MAZDA_MGV">{t('Mazda / medium goods (3–8t)')}</option>
                <option value="HEAVY_SIX_WHEELER">{t('Heavy six wheeler (8–16t)')}</option>
                <option value="HEAVY_TEN_TWELVE_WHEELER">{t('Heavy ten/twelve wheeler (16–30t)')}</option>
                <option value="TRAILER_FLATBED">{t('Trailer, flatbed (20–40t)')}</option>
                <option value="CONTAINER_MOUNTED">{t('Container-mounted trailer (20–30t)')}</option>
                <option value="REFRIGERATED">{t('Refrigerated vehicle (1–15t)')}</option>
                <option value="TANKER">{t('Tanker (10–30t)')}</option>
                <option value="DUMPER">{t('Dumper (10–25t)')}</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="rated-load-capacity">{t('Capacity (tonnes)')}</label>
              <input
                id="rated-load-capacity"
                type="number"
                step="0.5"
                min="0.5"
                required
                className="form-input"
                value={ratedCapacity}
                onChange={(e) => setRatedCapacity(Number(e.target.value))}
              />
            </div>
          </div>

          {formError && (
            <p className="field-error" role="alert">{t(formError)}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsAddModalOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing} aria-busy={isProcessing}>
              {t('Register vehicle')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm removal */}
      <Modal isOpen={!!vehicleToRemove} onClose={() => setVehicleToRemove(null)} title={t('Remove this vehicle?')} maxWidth="460px">
        {vehicleToRemove && (
          <div className="form-stack">
            <p>
              <strong>{vehicleToRemove.model}</strong> <code className="plate">{vehicleToRemove.registrationNumber}</code>{' '}{t('will leave your fleet. You can add it again later.')}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setVehicleToRemove(null)}>
                {t('Keep vehicle')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isRemoving}
                aria-busy={isRemoving}
                onClick={() => handleDeleteVehicle(vehicleToRemove.id)}
              >
                {t('Remove vehicle')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
