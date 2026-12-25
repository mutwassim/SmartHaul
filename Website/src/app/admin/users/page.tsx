'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { User } from '../../../types';
import { UserPlus, AlertTriangle } from 'lucide-react';
import { friendlyError } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

// Reinstatement restores the status held before suspension (FR-AD-5)
const reinstateStatus = (user: User | null) =>
  user?.statusBeforeSuspension || (user?.role === 'CARGO_OWNER' ? 'ACTIVE' : 'VERIFIED');

export default function UsersManagementPage() {
  const notify = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Suspend modal state
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<'SUSPENDED' | 'ACTIVE' | 'VERIFIED'>('SUSPENDED');
  const [statusReason, setStatusReason] = useState('');

  // Provision admin modal state (FR-AD-1)
  const [isProvisionModalOpen, setIsProvisionModalOpen] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  // Password reset token modal state (FR-SV-4)
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [resetReason, setResetReason] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Filters; the dashboard links here with ?role= and ?status= (FR-AD-12)
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [filtersReady, setFiltersReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRoleFilter(params.get('role') || '');
    setStatusFilter(params.get('status') || '');
    setFiltersReady(true);
  }, []);

  useEffect(() => {
    if (filtersReady) fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersReady, roleFilter, statusFilter]);

  const fetchUsers = async () => {
    setLoadError(null);
    setIsLoading(true);
    try {
      const query = new URLSearchParams({ limit: '100' });
      if (roleFilter) query.set('role', roleFilter);
      if (statusFilter) query.set('accountStatus', statusFilter);
      const data = await api.get<User[]>(`/admin/users?${query.toString()}`);
      setUsers(data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenStatusModal = (user: User) => {
    setSelectedUser(user);
    setNewStatus(user.accountStatus === 'SUSPENDED' ? 'VERIFIED' : 'SUSPENDED');
    setStatusReason('');
    setFormError(null);
    setIsStatusModalOpen(true);
  };

  const handleUpdateStatus = async () => {
    if (!statusReason.trim()) {
      setFormError('A recorded reason is mandatory when changing account status.');
      return;
    }

    setIsProcessing(true);
    setFormError(null);

    try {
      await api.post(`/admin/users/${selectedUser?.id}/status`, {
        status: newStatus === 'SUSPENDED' ? 'SUSPENDED' : reinstateStatus(selectedUser),
        reason: statusReason,
      });

      setIsStatusModalOpen(false);
      fetchUsers();
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to update account status'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleIssueResetToken = async () => {
    if (resetReason.trim().length < 3) {
      setFormError('Record how the identity of the account owner was checked.');
      return;
    }
    setIsProcessing(true);
    setFormError(null);
    try {
      const res = await api.post<{ resetToken: string }>(`/admin/users/${resetUser?.id}/reset-token`, {
        reason: resetReason,
      });
      setResetToken(res.resetToken);
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to issue reset token'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleProvisionAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    setFormError(null);

    try {
      await api.post('/admin/provision-account', {
        name: adminName,
        email: adminEmail,
        phone: adminPhone,
        password: adminPassword,
      });

      setIsProvisionModalOpen(false);
      setAdminName('');
      setAdminEmail('');
      setAdminPhone('');
      setAdminPassword('');
      notify('Administrator account created.');
    } catch (err) {
      setFormError(friendlyError(err, 'Failed to provision administrator'));
    } finally {
      setIsProcessing(false);
    }
  };

  const columns: Column<User>[] = [
    {
      header: 'Name',
      accessor: 'name',
      sortable: true,
      render: (item) => (
        <div>
          <strong>{item.name}</strong>
          <span className="cell-sub">
            {item.businessName || 'Individual'}
          </span>
        </div>
      ),
    },
    {
      header: 'Role',
      accessor: 'role',
      sortable: true,
      render: (item) => <StatusBadge status={item.role} size="sm" />,
    },
    {
      header: 'Contact',
      render: (item) => (
        <div>
          <div className="num">{item.phone}</div>
          <div className="cell-sub">{item.email}</div>
        </div>
      ),
    },
    {
      header: 'Account status',
      accessor: 'accountStatus',
      sortable: true,
      render: (item) => (
        <div>
          <StatusBadge status={item.accountStatus} size="sm" />
          {item.activeTripShipment && (
            <span className="cell-sub">
              On trip {item.activeTripShipment}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (item) =>
        item.role === 'ADMIN' ? null : (
          <div className="row-actions">
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => handleOpenStatusModal(item)}
            >
              {item.accountStatus === 'SUSPENDED' ? 'Reinstate' : 'Suspend'}
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setResetUser(item);
                setResetReason('');
                setResetToken(null);
                setFormError(null);
              }}
            >
              Reset password
            </button>
          </div>
        ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchUsers(); }} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="page-title">
            User account management
          </h1>
          <p className="page-sub">
            Suspend or reinstate accounts with a recorded reason, help people reset passwords, and add administrators.
          </p>
        </div>

        <button
          className="btn btn-primary"
          onClick={() => {
            setFormError(null);
            setIsProvisionModalOpen(true);
          }}
        >
          <UserPlus size={18} aria-hidden="true" />
          <span>Add administrator</span>
        </button>
      </div>

      <div className="toolbar">
        <label className="field">
          <span className="form-label">Role</span>
          <select className="form-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All roles</option>
            <option value="CARGO_OWNER">Cargo owner</option>
            <option value="DRIVER">Driver</option>
            <option value="FLEET_OWNER">Fleet owner</option>
            <option value="ADMIN">Administrator</option>
          </select>
        </label>
        <label className="field">
          <span className="form-label">Account status</span>
          <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
      </div>

      <DataTable
        columns={columns}
        data={users}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Search by name, phone or email"
        isLoading={isLoading}
        emptyMessage="No accounts match these filters."
        emptyImage="/images/empty-history.png"
      />

      {/* Account Status Modal (FR-AD-5) */}
      <Modal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        title={`Change status: ${selectedUser?.name || ''}`}
        maxWidth="500px"
      >
        <div className="form-stack">
          {/* Check for a trip in progress before suspending (FR-AD-5) */}
          {newStatus === 'SUSPENDED' && selectedUser?.activeTripShipment && (
            <div className="note note-amber">
              <AlertTriangle size={20} aria-hidden="true" />
              <span>
                <strong>Trip in progress:</strong> shipment {selectedUser.activeTripShipment}. Suspension signs this user out, so the
              trip cannot be updated until the account is reinstated.
            </span>
            </div>
          )}
          <div>
            <label className="form-label" htmlFor="target-status">New status</label>
            <select
              id="target-status"
              className="form-select"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as any)}
            >
              <option value="SUSPENDED">Suspended (blocks bidding and trips)</option>
              <option value="VERIFIED">Reinstated (verified or active)</option>
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="recorded-reason">Recorded reason (required, saved to the audit log)</label>
            <textarea
              id="recorded-reason"
              className="form-textarea"
              rows={3}
              placeholder="Why is this status changing?"
              aria-invalid={!!formError}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
            />
          </div>

          {formError && (
            <p className="field-error" role="alert">{formError}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsStatusModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={newStatus === 'SUSPENDED' ? 'btn btn-danger' : 'btn btn-success'}
              disabled={isProcessing}
              onClick={handleUpdateStatus}
            >
              Confirm status change
            </button>
          </div>
        </div>
      </Modal>

      {/* Password reset token (FR-SV-4) */}
      <Modal
        isOpen={resetUser !== null}
        onClose={() => setResetUser(null)}
        title={`Reset password: ${resetUser?.name || ''}`}
        maxWidth="500px"
      >
        <div className="form-stack">
          {resetToken ? (
            <>
              <p>
                Give this single-use token to the account owner. It expires in 15 minutes and is not shown again.
              </p>
              <code style={{ padding: '16px', wordBreak: 'break-all', backgroundColor: 'var(--saffron-tint)', borderRadius: '16px', fontSize: '1.0625rem', fontWeight: 700 }}>
                {resetToken}
              </code>
            </>
          ) : (
            <>
              <label className="form-label" htmlFor="how-was-the-identity-of-the-acco">How was the identity of the account owner checked? (recorded in the audit log)</label>
              <textarea
                id="how-was-the-identity-of-the-acco"
                className="form-textarea"
                rows={3}
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
              />
              {formError && (
                <p className="field-error" role="alert">{formError}</p>
              )}
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setResetUser(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" disabled={isProcessing} onClick={handleIssueResetToken}>
                  Issue token
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Provision Administrator Modal (FR-AD-1) */}
      <Modal
        isOpen={isProvisionModalOpen}
        onClose={() => setIsProvisionModalOpen(false)}
        title="Add an administrator"
        maxWidth="520px"
      >
        <form onSubmit={handleProvisionAdmin} className="form-stack">
          <div>
            <label className="form-label" htmlFor="full-name">Full name</label>
            <input
              id="full-name"
              type="text"
              required
              className="form-input"
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="official-email">Official email</label>
            <input
              id="official-email"
              type="email"
              required
              className="form-input"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="phone-number">Phone number</label>
            <input
              id="phone-number"
              type="text"
              required
              className="form-input"
              value={adminPhone}
              onChange={(e) => setAdminPhone(e.target.value)}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="temporary-password">Temporary password (at least 8 characters, 1 capital, 1 symbol)</label>
            <input
              id="temporary-password"
              type="password"
              required
              className="form-input"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
            />
          </div>

          {formError && (
            <p className="field-error" role="alert">{formError}</p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setIsProvisionModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isProcessing} aria-busy={isProcessing}>
              Create account
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
