'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { Complaint } from '../../../types';
import { assetUrl } from '../../../services/api';
import { CheckCircle, XCircle, Scale, MessageSquare } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { ErrorBanner } from '../../../components/ui/States';

export default function ComplaintsPage() {
  const { t } = useLanguage();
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
      setErrorMessage('Write your remarks before deciding. Both sides will read them.');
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
        <span className={`tag ${item.category === 'PAYMENT_DISPUTE' ? 'tag-amber' : ''}`}>
          {t(humanise(item.category))}
        </span>
      ),
    },
    {
      header: 'Shipment',
      render: (item) => (
        <div>
          <span>{item.shipment?.shipmentNumber}</span>
          <span className="cell-sub">
            {t(humanise(item.shipment?.status))}
          </span>
        </div>
      ),
    },
    {
      header: 'Raised by',
      render: (item) => (
        <div>
          <strong>{item.submitter?.name}</strong>
          <span className="cell-sub">
            {t(humanise(item.submitter?.role))}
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
          className={`btn btn-sm ${isOpen(item) ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => handleOpenArbitration(item)}
        >
          <Scale size={16} aria-hidden="true" />
          <span>{isOpen(item) ? t('Review') : t('View decision')}</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchComplaints(); }} />}
      <div>
        <h1 className="page-title">
          {t('Complaints and disputes')}
        </h1>
        <p className="page-sub">
          {t('Look at the evidence, decide, and release frozen payment records. Decisions are final and both sides see them.')}
        </p>
      </div>

      <DataTable
        columns={columns}
        data={complaints}
        keyExtractor={(item) => item.id}
        searchPlaceholder={t('Search by reference or shipment')}
        isLoading={isLoading}
        emptyMessage={t('No complaints or payment disputes.')}
        emptyImage="/images/empty-notifications.png"
      />

      {/* Arbitration Modal (FR-AD-10, FR-AD-10, FR-AD-11) */}
      <Modal
        isOpen={isResolveModalOpen}
        onClose={() => setIsResolveModalOpen(false)}
        title={t('Complaint {0}', [selectedComplaint?.referenceCode || ''])}
        maxWidth="700px"
      >
        {selectedComplaint && (
          <div className="form-stack">
            {/* What was reported */}
            <dl className="facts">
              <div>
                <dt>{t('Category')}</dt>
                <dd>{t(humanise(selectedComplaint.category))}</dd>
              </div>
              <div>
                <dt>{t('Status')}</dt>
                <dd><StatusBadge status={selectedComplaint.status} size="sm" /></dd>
              </div>
              <div>
                <dt>{t('Raised by')}</dt>
                <dd>
                  {selectedComplaint.submitter?.name}
                  {selectedComplaint.submitter?.role ? ` (${t(humanise(selectedComplaint.submitter.role)).toLowerCase()})` : ''}
                </dd>
              </div>
              <div>
                <dt>{t('Other party')}</dt>
                <dd>{selectedComplaint.counterparty?.name || t('Not recorded')}</dd>
              </div>
              {selectedComplaint.adminRemarks && (
                <div className="span-all">
                  <dt>{t('Decision remarks')}</dt>
                  <dd>{selectedComplaint.adminRemarks}</dd>
                </div>
              )}
            </dl>

            <section>
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 800, marginBottom: '6px' }}>{t('What they said')}</h3>
              <p style={{ color: 'var(--text-body)', whiteSpace: 'pre-line' }}>{selectedComplaint.description}</p>
            </section>

            {/* Attachments, opened through signed links (FR-AD-9) */}
            {selectedComplaint.signedAttachmentUrls && selectedComplaint.signedAttachmentUrls.length > 0 && (
              <section>
                <h3 style={{ fontSize: '1.0625rem', fontWeight: 800, marginBottom: '8px' }}>{t('Attachments')}</h3>
                <div className="thumbs">
                  {selectedComplaint.signedAttachmentUrls.map((url, i) => (
                    <a key={url} href={assetUrl(url)} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={assetUrl(url)} alt={t('Attachment {0}, opens in a new tab', [i + 1])} />
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* If Payment Dispute, Show Fare Adjustment Control (FR-AD-11, BR-23) */}
            {selectedComplaint.category === 'PAYMENT_DISPUTE' && isOpen(selectedComplaint) && (
              <div style={{ padding: '14px 18px', borderRadius: '18px', background: 'var(--saffron-tint)' }}>
                <h3 style={{ fontSize: '1.0625rem', fontWeight: 800 }}>{t('Correct the payment record')}</h3>
                <label className="check-row">
                  <input type="checkbox" checked={adjustPayment} onChange={(e) => setAdjustPayment(e.target.checked)} />
                  <span>{t('Change the fare or status when resolving. Leave unticked to only lift the freeze.')}</span>
                </label>
                {adjustPayment && (
                <div className="form-grid" style={{ paddingBottom: '6px' }}>
                  <div>
                    <label className="form-label" htmlFor="corrected-fare">{t('Corrected fare (PKR, optional)')}</label>
                    <input
                      id="corrected-fare"
                      type="number"
                      className="form-input"
                      placeholder="e.g. 40000"
                      value={adjustedFare}
                      onChange={(e) => setAdjustedFare(e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="settlement-status">{t('Settlement status')}</label>
                    <select
                      id="settlement-status"
                      className="form-select"
                      value={adjustedPaymentStatus}
                      onChange={(e) => setAdjustedPaymentStatus(e.target.value as any)}
                    >
                      <option value="PENDING">{t('Pending')}</option>
                      <option value="PARTIAL">{t('Partial')}</option>
                      <option value="PAID">{t('Paid')}</option>
                    </select>
                  </div>
                </div>
                )}
              </div>
            )}

            {/* Written Remarks (FR-AD-10) */}
            {isOpen(selectedComplaint) && (
            <div>
              <label className="form-label" htmlFor="administrator-resolution-remarks">{t('Decision remarks (both sides will see this)')}</label>
              <textarea
                id="administrator-resolution-remarks"
                className="form-textarea"
                rows={3}
                placeholder={t('What did you find, and why did you decide this?')}
                aria-invalid={!!errorMessage}
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
              />
              {errorMessage && <p className="field-error" role="alert">{t(errorMessage)}</p>}
            </div>
            )}

            {/* Action Buttons: a closed complaint cannot be decided again (FR-AD-10) */}
            {isOpen(selectedComplaint) && (
            <div className="modal-actions">
              {selectedComplaint.status === 'PENDING' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isProcessing}
                  onClick={() => handleResolve('UNDER_REVIEW')}
                >
                  <MessageSquare size={16} />
                  <span>{t('Mark under review')}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                disabled={isProcessing}
                onClick={() => handleResolve('REJECTED')}
              >
                <XCircle size={16} />
                <span>{t('Reject complaint')}</span>
              </button>

              <button
                type="button"
                className="btn btn-success"
                disabled={isProcessing}
                onClick={() => handleResolve('RESOLVED')}
              >
                <CheckCircle size={16} />
                <span>{selectedComplaint.category === 'PAYMENT_DISPUTE' ? t('Resolve and unfreeze payment') : t('Resolve complaint')}</span>
              </button>
            </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
