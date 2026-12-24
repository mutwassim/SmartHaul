'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { Complaint } from '../../../types';
import { assetUrl } from '../../../services/api';
import { AlertTriangle, CheckCircle, XCircle, Scale, DollarSign, MessageSquare } from 'lucide-react';
import { friendlyError } from '../../../utils/messages';
import { ErrorBanner } from '../../../components/ui/States';

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);

  const [adminRemarks, setAdminRemarks] = useState('');
  const [adjustedFare, setAdjustedFare] = useState<number | ''>('');
  const [adjustedPaymentStatus, setAdjustedPaymentStatus] = useState<'PENDING' | 'PARTIAL' | 'PAID'>('PAID');
  // A payment record is changed only when the administrator asks for it (FR-AD-11)
  const [adjustPayment, setAdjustPayment] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchComplaints();
  }, []);

  const fetchComplaints = async () => {
    setLoadError(null);
    try {
      const data = await api.get<Complaint[]>('/admin/complaints');
      setComplaints(data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenArbitration = (complaint: Complaint) => {
    setSelectedComplaint(complaint);
    setAdminRemarks('');
    setAdjustedFare('');
    setAdjustPayment(false);
    setErrorMessage(null);
    setIsResolveModalOpen(true);
  };

  const isOpen = (c: Complaint | null) => !!c && (c.status === 'PENDING' || c.status === 'UNDER_REVIEW');

  const handleResolve = async (decision: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED') => {
    if (decision !== 'UNDER_REVIEW' && !adminRemarks.trim()) {
      setErrorMessage('Written remarks are mandatory for complaint decision.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);

    try {
      // Adjustments go only with a Resolved payment dispute, and only when ticked (FR-AD-10, FR-AD-11)
      const adjusting = decision === 'RESOLVED' && selectedComplaint?.category === 'PAYMENT_DISPUTE' && adjustPayment;
      await api.post(`/admin/complaints/${selectedComplaint?.id}/resolve`, {
        decision,
        adminRemarks: adminRemarks.trim() || undefined,
        adjustedFare: adjusting && adjustedFare !== '' ? Number(adjustedFare) : undefined,
        adjustedPaymentStatus: adjusting ? adjustedPaymentStatus : undefined,
      });

      setIsResolveModalOpen(false);
      fetchComplaints();
    } catch (err) {
      setErrorMessage(friendlyError(err, 'Failed to resolve complaint'));
    } finally {
      setIsProcessing(false);
    }
  };

  const columns: Column<Complaint>[] = [
    {
      header: 'Reference',
      accessor: 'referenceCode',
      sortable: true,
      render: (item) => <strong>{item.referenceCode}</strong>,
    },
    {
      header: 'Category',
      accessor: 'category',
      sortable: true,
      render: (item) => (
        <span
          className="badge"
          style={{
            backgroundColor: item.category === 'PAYMENT_DISPUTE' ? 'var(--accent-amber-bg)' : 'var(--accent-rose-bg)',
            color: item.category === 'PAYMENT_DISPUTE' ? 'var(--accent-amber)' : 'var(--accent-rose)',
          }}
        >
          {item.category.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'Shipment',
      render: (item) => (
        <div>
          <span>{item.shipment?.shipmentNumber}</span>
          <span style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            Status: {item.shipment?.status}
          </span>
        </div>
      ),
    },
    {
      header: 'Submitter',
      render: (item) => (
        <div>
          <strong>{item.submitter?.name}</strong>
          <span style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            {item.submitter?.role}
          </span>
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: 'status',
      sortable: true,
      render: (item) => <StatusBadge status={item.status} size="sm" />,
    },
    {
      header: 'Actions',
      render: (item) => (
        <button
          className="btn btn-primary"
          style={{ padding: '6px 12px', fontSize: '0.875rem' }}
          onClick={() => handleOpenArbitration(item)}
        >
          <Scale size={14} />
          <span>{isOpen(item) ? 'Arbitrate' : 'View Decision'}</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchComplaints(); }} />}
      <div>
        <h1 className="page-title">
          Dispute & Complaint Resolution
        </h1>
        <p className="page-sub">
          Examine submitted evidence, unfreeze disputed payment records, adjust fares, and record immutable decisions
        </p>
      </div>

      <DataTable
        columns={columns}
        data={complaints}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Search complaints by reference or shipment..."
        isLoading={isLoading}
        emptyMessage="No complaints or payment disputes registered."
        emptyImage="/images/empty-notifications.png"
      />

      {/* Arbitration Modal (FR-AD-10, FR-AD-10, FR-AD-11) */}
      <Modal
        isOpen={isResolveModalOpen}
        onClose={() => setIsResolveModalOpen(false)}
        title={`Arbitrate Complaint: ${selectedComplaint?.referenceCode || ''}`}
        maxWidth="700px"
      >
        {selectedComplaint && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Dispute Summary Details */}
            <div
              style={{
                backgroundColor: 'var(--bg-primary)',
                padding: '16px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.875rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Category: </span>
                <strong>{selectedComplaint.category.replace(/_/g, ' ')}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Submitter: </span>
                <strong>{selectedComplaint.submitter?.name}</strong> ({selectedComplaint.submitter?.role})
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Counterparty: </span>
                <strong>{selectedComplaint.counterparty?.name || 'N/A'}</strong>
              </div>
              <div style={{ marginTop: '8px' }}>
                <span style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Description / Evidence Stated:
                </span>
                <p style={{ backgroundColor: 'var(--bg-secondary)', padding: '10px', borderRadius: 'var(--radius-sm)' }}>
                  {selectedComplaint.description}
                </p>
              </div>
              {/* Attachments, opened through signed links (FR-AD-9) */}
              {selectedComplaint.signedAttachmentUrls && selectedComplaint.signedAttachmentUrls.length > 0 && (
                <div style={{ marginTop: '8px' }}>
                  <span style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Attachments:</span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {selectedComplaint.signedAttachmentUrls.map((url, i) => (
                      <a key={url} href={assetUrl(url)} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={assetUrl(url)}
                          alt={`Attachment ${i + 1}`}
                          style={{ width: '96px', height: '96px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Status: </span>
                <strong>{selectedComplaint.status.replace(/_/g, ' ')}</strong>
                {selectedComplaint.adminRemarks ? ` · ${selectedComplaint.adminRemarks}` : ''}
              </div>
            </div>

            {/* If Payment Dispute, Show Fare Adjustment Control (FR-AD-11, BR-23) */}
            {selectedComplaint.category === 'PAYMENT_DISPUTE' && isOpen(selectedComplaint) && (
              <div
                style={{
                  border: '1px solid var(--tone-amber-line)',
                  backgroundColor: 'var(--accent-amber-bg)',
                  padding: '14px',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                <h4 style={{ fontSize: '0.875rem', color: 'var(--accent-amber)', marginBottom: '8px' }}>
                  Payment Dispute Resolution & Fare Amendment
                </h4>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.875rem', marginBottom: '8px' }}>
                  <input type="checkbox" checked={adjustPayment} onChange={(e) => setAdjustPayment(e.target.checked)} />
                  Correct the payment record when resolving (leave unticked to only lift the freeze)
                </label>
                {adjustPayment && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Corrected Fare (PKR, Optional)
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      placeholder="e.g. 40000"
                      value={adjustedFare}
                      onChange={(e) => setAdjustedFare(e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Settlement Status
                    </label>
                    <select
                      className="form-select"
                      value={adjustedPaymentStatus}
                      onChange={(e) => setAdjustedPaymentStatus(e.target.value as any)}
                    >
                      <option value="PENDING">Pending</option>
                      <option value="PARTIAL">Partial</option>
                      <option value="PAID">Paid</option>
                    </select>
                  </div>
                </div>
                )}
              </div>
            )}

            {errorMessage && (
              <div style={{ padding: '10px', backgroundColor: 'var(--accent-rose-bg)', color: 'var(--accent-rose)', borderRadius: 'var(--radius-sm)', fontSize: '0.875rem' }}>
                {errorMessage}
              </div>
            )}

            {/* Written Remarks (FR-AD-10) */}
            {isOpen(selectedComplaint) && (
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Administrator Resolution Remarks (Visible to both parties, FR-AD-10)
              </label>
              <textarea
                className="form-textarea"
                rows={3}
                placeholder="State the arbitration findings and reason for decision..."
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
              />
            </div>
            )}

            {/* Action Buttons: a closed complaint cannot be decided again (FR-AD-10) */}
            {isOpen(selectedComplaint) && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
              {selectedComplaint.status === 'PENDING' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isProcessing}
                  onClick={() => handleResolve('UNDER_REVIEW')}
                >
                  <MessageSquare size={16} />
                  <span>Take Under Review</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                disabled={isProcessing}
                onClick={() => handleResolve('REJECTED')}
              >
                <XCircle size={16} />
                <span>Reject Complaint</span>
              </button>

              <button
                type="button"
                className="btn btn-success"
                disabled={isProcessing}
                onClick={() => handleResolve('RESOLVED')}
              >
                <CheckCircle size={16} />
                <span>{selectedComplaint.category === 'PAYMENT_DISPUTE' ? 'Resolve & Unfreeze Payment' : 'Resolve Complaint'}</span>
              </button>
            </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
