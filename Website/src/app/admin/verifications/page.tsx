'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { DocumentViewerModal } from '../../../components/ui/DocumentViewerModal';
import { VerificationDocument } from '../../../types';
import { CheckCircle, XCircle, Eye, Clock } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';
import { useToast } from '../../../components/ui/Toast';
import { ErrorBanner } from '../../../components/ui/States';

interface VerificationQueueItem {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  submittedAt: string;
  accountStatus: string;
  elapsedWaitingHours: number;
  documentsCount: number;
  hasVehicles: boolean;
}

type ReviewUser = Pick<VerificationQueueItem, "id" | "name" | "role" | "email" | "phone" | "accountStatus"> & { cnicNumber?: string; businessName?: string };

export default function VerificationsPage() {
  const { t } = useLanguage();
  const notify = useToast();
  const [queue, setQueue] = useState<VerificationQueueItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<ReviewUser | null>(null);
  const [userDocs, setUserDocs] = useState<VerificationDocument[]>([]);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [inspectingDoc, setInspectingDoc] = useState<VerificationDocument | null>(null);

  const [rejectionReason, setRejectionReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchQueue = async () => {
    setLoadError(null);
    try {
      const data = await api.get<VerificationQueueItem[]>('/admin/verification-queue?limit=100');
      setQueue(data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initial = window.setTimeout(() => {
      fetchQueue();
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  const handleOpenReview = async (item: VerificationQueueItem) => {
    try {
      setActionError(null);
      setRejectionReason('');
      const data = await api.get<{ user: ReviewUser; documents: VerificationDocument[] }>(
        `/admin/verification/${item.id}/documents`
      );
      setSelectedUser(data.user);
      setUserDocs(data.documents || []);
      setIsReviewModalOpen(true);
    } catch (err) {
      notify(friendlyError(err, 'We couldn’t load this person’s documents.'), 'error');
    }
  };

  const handleDecision = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!selectedUser) return;
    if (decision === 'REJECTED' && !rejectionReason.trim()) {
      setActionError('Write a rejection reason so the applicant knows what to fix.');
      return;
    }

    setIsProcessing(true);
    setActionError(null);

    try {
      await api.post(`/admin/verification/${selectedUser.id}/decision`, {
        decision,
        rejectionReason: decision === 'REJECTED' ? rejectionReason : undefined,
      });

      setIsReviewModalOpen(false);
      fetchQueue();
    } catch (err) {
      setActionError(friendlyError(err, 'Failed to process decision'));
    } finally {
      setIsProcessing(false);
    }
  };

  const columns: Column<VerificationQueueItem>[] = [
    {
      header: 'Applicant name',
      accessor: 'name',
      sortable: true,
      render: (item) => (
        <div>
          <strong style={{ display: 'block' }}>{item.name}</strong>
          <span className="cell-sub">{item.email}</span>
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
      accessor: 'phone',
    },
    {
      header: 'Waiting since',
      accessor: 'submittedAt',
      sortable: true,
      render: (item) => (
        <div className="num" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Clock size={16} aria-hidden="true" />
          <span>{item.elapsedWaitingHours}{' '}{t('h ago')}</span>
        </div>
      ),
    },
    {
      header: 'Documents',
      accessor: 'documentsCount',
      render: (item) => (
        <span className="tag">
          {item.documentsCount}{' '}{t('uploaded')}
        </span>
      ),
    },
    {
      header: 'Actions',
      render: (item) => (
        <button
          className="btn btn-primary btn-sm"
          onClick={() => handleOpenReview(item)}
        >
          <Eye size={16} aria-hidden="true" />
          <span>{t('Review documents')}</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchQueue(); }} />}
      <div>
        <h1 className="page-title">
          {t('Verification queue')}
        </h1>
        <p className="page-sub">
          {t('Check each person’s CNIC, licence and vehicle documents before they can bid.')}
        </p>
      </div>

      <DataTable
        columns={columns}
        data={queue}
        keyExtractor={(item) => item.id}
        searchPlaceholder={t('Search applicant by name or email')}
        isLoading={isLoading}
        emptyMessage={t('No one is waiting for verification.')}
        emptyImage="/images/verification-pending.png"
      />

      {/* Verification Review Modal (FR-AD-3, UI-23) */}
      <Modal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        title={t('Verify account: {0}', [selectedUser?.name || ''])}
        maxWidth="720px"
      >
        {selectedUser && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Applicant */}
            <dl className="facts">
              <div>
                <dt>{t('Role')}</dt>
                <dd>{t(humanise(selectedUser.role))}</dd>
              </div>
              <div>
                <dt>{t('Phone')}</dt>
                <dd className="num">{selectedUser.phone}</dd>
              </div>
              <div>
                <dt>{t('Email')}</dt>
                <dd>{selectedUser.email}</dd>
              </div>
              <div>
                <dt>{t('CNIC')}</dt>
                <dd className="num">{selectedUser.cnicNumber || t('Not provided')}</dd>
              </div>
              <div>
                <dt>{t('Business name')}</dt>
                <dd>{selectedUser.businessName || t('Individual owner')}</dd>
              </div>
            </dl>

            {selectedUser.accountStatus === 'VERIFIED' && (
              <p className="form-hint">{t('This account is already verified. Your decision covers only the new document.')}</p>
            )}

            {/* Document Gallery (UI-23) */}
            <section>
              <h3 style={{ fontSize: '1.0625rem', fontWeight: 800 }}>{t('Uploaded documents')}</h3>
              <p className="form-hint" style={{ marginTop: '2px', marginBottom: '12px' }}>{t('Document links expire after 15 minutes.')}</p>

              {userDocs.length === 0 ? (
                <p className="quiet">{t('No documents uploaded yet.')}</p>
              ) : (
                <ul className="row-list">
                  {userDocs.map((doc) => (
                    <li key={doc.id} className="row-item">
                      <div className="tags" style={{ alignItems: 'center' }}>
                        <strong>{t(humanise(doc.documentType))}</strong>
                        <StatusBadge status={doc.verificationStatus} size="sm" />
                      </div>
                      <button type="button" className="btn btn-dark btn-sm" onClick={() => setInspectingDoc(doc)}>
                        <Eye size={16} aria-hidden="true" />
                        <span>{t('Inspect image')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Rejection Remarks Form */}
            <div>
              <label className="form-label" htmlFor="rejection-reason">{t('Rejection reason (required to reject)')}</label>
              <textarea
                id="rejection-reason"
                className="form-textarea"
                rows={3}
                placeholder={t('Say exactly what to fix, e.g. CNIC photo is blurry or the licence has expired')}
                aria-invalid={!!actionError}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
              />
              {actionError && <p className="field-error" role="alert">{t(actionError)}</p>}
            </div>

            {/* Actions */}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-danger"
                disabled={isProcessing}
                onClick={() => handleDecision('REJECTED')}
              >
                <XCircle size={16} />
                <span>{t(selectedUser.accountStatus === 'VERIFIED' ? 'Reject document' : 'Reject application')}</span>
              </button>

              <button
                type="button"
                className="btn btn-success"
                disabled={isProcessing}
                onClick={() => handleDecision('APPROVED')}
              >
                <CheckCircle size={16} />
                <span>{t(selectedUser.accountStatus === 'VERIFIED' ? 'Approve document' : 'Approve account')}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Zoomable Image Inspector Modal (UI-23) */}
      <DocumentViewerModal
        isOpen={!!inspectingDoc}
        onClose={() => setInspectingDoc(null)}
        document={inspectingDoc}
      />
    </div>
  );
}
