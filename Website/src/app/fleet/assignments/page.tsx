'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { Shipment, Vehicle, User } from '../../../types';
import { UserCheck, Truck, ClipboardList, CheckCircle } from 'lucide-react';
import { friendlyError } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

export default function FleetAssignmentsPage() {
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

      if (vData && vData.length > 0) setSelectedVehicleId(vData[0].id);
      if (dData && dData.length > 0) setSelectedDriverId(dData[0].id);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenAssignModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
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

  const availableVehicles = vehicles.filter((v) => v.availabilityStatus === 'AVAILABLE');
  const verifiedDrivers = drivers.filter((d) => d.accountStatus === 'VERIFIED');

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment #',
      accessor: 'shipmentNumber',
      sortable: true,
      render: (item) => <strong>{item.shipmentNumber}</strong>,
    },
    {
      header: 'Route',
      render: (item) => (
        <span style={{ fontSize: '0.875rem' }}>
          {item.pickupAddress} → {item.dropoffAddress}
        </span>
      ),
    },
    {
      header: 'Cargo Load',
      render: (item) => <strong>{item.cargoWeight} tonnes ({item.cargoType})</strong>,
    },
    {
      header: 'Required Type',
      accessor: 'requiredVehicleType',
      render: (item) => (
        <span className="badge" style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}>
          {item.requiredVehicleType.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'Action',
      render: (item) => (
        <button
          className="btn btn-primary"
          style={{ padding: '6px 14px', fontSize: '0.875rem' }}
          onClick={() => handleOpenAssignModal(item)}
        >
          <ClipboardList size={14} />
          <span>Assign Resources</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchData(); }} />}
      <div>
        <h1 className="page-title">
          Resource Assignment
        </h1>
        <p className="page-sub">
          Nominate specific verified drivers and available fleet vehicles to won shipment bookings
        </p>
      </div>

      <DataTable
        columns={columns}
        data={shipments}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Search won bookings..."
        isLoading={isLoading}
        emptyMessage="No won bookings awaiting resource assignment."
        emptyImage="/images/empty-bids.png"
      />

      {/* Resource Assignment Modal (FR-FO-11) */}
      <Modal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        title={`Assign Resources: ${selectedShipment?.shipmentNumber || ''}`}
        maxWidth="500px"
      >
        <form onSubmit={handleAssign} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              backgroundColor: 'var(--bg-primary)',
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.875rem',
            }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Required Vehicle: </span>
              <strong>{selectedShipment?.requiredVehicleType.replace(/_/g, ' ')}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Cargo Weight: </span>
              <strong>{selectedShipment?.cargoWeight} tonnes</strong>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Select Fleet Vehicle (Must be Available & Capacity ≥ {selectedShipment?.cargoWeight}t, BR-4, BR-12)
            </label>
            <select
              className="form-select"
              required
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
            >
              {availableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.model} ({v.registrationNumber}) — {v.ratedCapacity}t ({v.vehicleType})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Select Driver (Must be Verified, BR-13)
            </label>
            <select
              className="form-select"
              required
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
            >
              {verifiedDrivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.phone}) — {d.completedTripsCount} trips
                </option>
              ))}
            </select>
          </div>

          {formError && (
            <div style={{ padding: '10px', backgroundColor: 'var(--accent-rose-bg)', color: 'var(--accent-rose)', borderRadius: 'var(--radius-sm)', fontSize: '0.875rem' }}>
              {formError}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsAssignModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing}>
              Confirm Assignment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
