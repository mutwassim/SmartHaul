'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api } from '@/services/api';
import { PaymentRecord, PaymentStatus } from '@/types';
import StatusBadge from '@/components/ui/StatusBadge';
import StatsCard from '@/components/ui/StatsCard';
import DataTable, { Column } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { ErrorBanner, SuccessBanner } from '@/components/ui/States';
import { friendlyError, humanise } from '../../../utils/messages';
import { Banknote, CheckCircle2, ShieldAlert, Clock, Lock, Edit3, History } from 'lucide-react';

const DISPUTE_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  UNDER_REVIEW: 'Under review',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

const rs = (n: number | undefined) => `Rs. ${(n ?? 0).toLocaleString()}`;

export default function FleetPaymentsPage() {
  const { t, isRTL } = useLanguage();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Status Filter Tab
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Update Payment Status Modal
  const [activePayment, setActivePayment] = useState<PaymentRecord | null>(null);
  const [newStatus, setNewStatus] = useState<PaymentStatus>('PAID');
  const [newAmountReceived, setNewAmountReceived] = useState<number>(0);

  // Payment history and dispute status (FR-PM-3, FR-PM-7)
  const [historyRecord, setHistoryRecord] = useState<PaymentRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const openHistory = async (p: PaymentRecord) => {
    setHistoryRecord(p);
    setHistoryLoading(true);
    try {
      const detail = await api.get<PaymentRecord>(`/payments/${p.id}`);
      setHistoryRecord(detail);
    } catch (err) {
      setError(friendlyError(err, 'Failed to load payment history'));
    } finally {
      setHistoryLoading(false);
    }
  };

  // Raise Dispute / Freeze Modal
  const [disputePayment, setDisputePayment] = useState<PaymentRecord | null>(null);
  const [disputeReason, setDisputeReason] = useState<string>('');

  const fetchPayments = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get<PaymentRecord[]>('/payments');
      setPayments(data || []);
    } catch (err) {
      setError(friendlyError(err, 'Failed to load payment records'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePayment) return;
    try {
      setActionLoading(true);
      setError(null);
      setSuccessMsg(null);

      await api.post(`/payments/${activePayment.id}/status`, {
        status: newStatus,
        amountReceived: Number(newAmountReceived),
      });

      setSuccessMsg(t('Payment for shipment {0} updated.', [activePayment.shipment?.shipmentNumber || activePayment.id]));
      setActivePayment(null);
      await fetchPayments();
    } catch (err) {
      setError(friendlyError(err, 'Failed to update payment status'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRaiseDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputePayment) return;
    try {
      setActionLoading(true);
      setError(null);
      setSuccessMsg(null);

      await api.post(`/payments/${disputePayment.id}/dispute`, {
        description: disputeReason,
      });

      setSuccessMsg('Dispute sent. The payment record is frozen until an administrator decides.');
      setDisputePayment(null);
      setDisputeReason('');
      await fetchPayments();
    } catch (err) {
      setError(friendlyError(err, 'Failed to raise payment dispute'));
    } finally {
      setActionLoading(false);
    }
  };

  // KPIs
  const totalAgreed = payments.reduce((acc, p) => acc + (p.agreedFare || 0), 0);
  const totalReceived = payments.reduce((acc, p) => acc + (p.amountReceived || 0), 0);
  const totalOutstanding = Math.max(0, totalAgreed - totalReceived);
  const frozenCount = payments.filter((p) => p.isFrozen).length;

  // Filtered List
  const filteredPayments = payments.filter((p) => {
    if (selectedStatus === 'ALL') return true;
    if (selectedStatus === 'FROZEN') return p.isFrozen;
    return p.status === selectedStatus;
  });

  const columns: Column<PaymentRecord>[] = [
    {
      header: 'Shipment',
      accessor: (p) => p.shipment?.shipmentNumber || p.shipmentId,
      sortable: true,
      render: (p) => (
        <div>
          <div className="cell-main num">{p.shipment?.shipmentNumber || p.shipmentId.slice(0, 8)}</div>
          {p.shipment?.cargoType && <div className="cell-sub">{t(humanise(p.shipment.cargoType))}</div>}
        </div>
      ),
    },
    {
      header: 'Agreed fare',
      accessor: 'agreedFare',
      sortable: true,
      render: (p) => <span className="cell-main num">{rs(p.agreedFare)}</span>,
    },
    {
      header: 'Received',
      accessor: 'amountReceived',
      sortable: true,
      render: (p) => <span className="num">{rs(p.amountReceived)}</span>,
    },
    {
      header: 'Balance',
      accessor: (p) => Math.max(0, (p.agreedFare || 0) - (p.amountReceived || 0)),
      sortable: true,
      render: (p) => (
        <span className="cell-main num">{rs(Math.max(0, (p.agreedFare || 0) - (p.amountReceived || 0)))}</span>
      ),
    },
    {
      header: 'Status',
      render: (p) => (
        <div>
          <div className="tags">
            <StatusBadge status={p.status} size="sm" />
            {p.isFrozen && (
              <span className="tag tag-red">
                <Lock size={13} aria-hidden="true" />{' '}{t('Frozen')}
              </span>
            )}
          </div>
          {p.dispute && (
            <span className="cell-sub">
              {t('Dispute')}{' '}{p.dispute.referenceCode}: {t(DISPUTE_LABEL[p.dispute.status] || p.dispute.status)}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (p) => (
        <div className="row-actions">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setActivePayment(p);
              setNewStatus(p.status === 'PENDING' ? 'PARTIAL' : p.status);
              setNewAmountReceived(p.amountReceived || 0);
            }}
            disabled={p.isFrozen}
            className="btn btn-primary btn-sm"
          >
            <Edit3 size={16} aria-hidden="true" />
            {t('Update')}
          </button>
          <button type="button" onClick={() => openHistory(p)} className="btn btn-secondary btn-sm">
            <History size={16} aria-hidden="true" />
            {t('History')}
          </button>
          {!p.isFrozen && p.status !== 'PAID' && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setDisputePayment(p);
                setDisputeReason('');
              }}
              className="btn btn-danger-soft btn-sm"
            >
              <ShieldAlert size={16} aria-hidden="true" />
              {t('Dispute')}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div>
        <h1 className="page-title">{isRTL ? 'وصولیات اور ادائیگی لیجر' : 'Payments'}</h1>
        <p className="page-sub">
          {isRTL
            ? 'آف لائن ادائیگیوں، جزوی وصولیوں اور متنازعہ واجبات کا مکمل حساب کتاب'
            : 'Cargo owners pay you directly. Record what you received here, and raise a dispute if a payment is wrong.'}
        </p>
      </div>

      {successMsg && <SuccessBanner message={successMsg} />}
      {error && !activePayment && !disputePayment && (
        <ErrorBanner message={error} onRetry={() => { void fetchPayments(); }} />
      )}

      {/* KPI Cards */}
      <div className="stat-grid">
        <StatsCard
          loading={loading}
          title={isRTL ? 'کل متفقہ کرایہ' : 'Agreed fares'}
          value={rs(totalAgreed)}
          icon={Banknote}
          description={isRTL ? 'تمام بکنگز کا کل کرایہ' : 'Across all your bookings'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'وصول شدہ رقم' : 'Received'}
          value={rs(totalReceived)}
          icon={CheckCircle2}
          color="emerald"
          description={isRTL ? 'موصولہ نقد / بینک ٹرانسفر' : 'Recorded by you'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'بقیہ واجبات' : 'Still owed'}
          value={rs(totalOutstanding)}
          icon={Clock}
          color="amber"
          description={isRTL ? 'زیر التواء رقم' : 'Agreed but not received'}
        />
        <StatsCard
          loading={loading}
          title={isRTL ? 'منجمد / متنازعہ' : 'Frozen by dispute'}
          value={frozenCount}
          icon={ShieldAlert}
          color="rose"
          description={isRTL ? 'انتظامیہ کے زیر جائزہ' : 'Being reviewed by SmartHaul'}
        />
      </div>

      {/* Filter Tabs */}
      <div className="segmented" role="group" aria-label={t('Filter by payment status')} style={{ alignSelf: 'flex-start' }}>
        {[
          { id: 'ALL', label: t('All') },
          { id: 'PENDING', label: t('Pending') },
          { id: 'PARTIAL', label: t('Partial') },
          { id: 'PAID', label: t('Paid') },
          { id: 'FROZEN', label: t('Frozen by dispute') },
        ].map((tab) => (
          <button key={tab.id} type="button" aria-pressed={selectedStatus === tab.id} onClick={() => setSelectedStatus(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Payment Records Table */}
      <DataTable
        title={isRTL ? 'ادائیگیوں کا لیجر' : 'Payment records'}
        data={filteredPayments}
        columns={columns}
        keyExtractor={(p) => p.id}
        loading={loading}
        searchable={true}
        searchPlaceholder={isRTL ? 'شپمنٹ نمبر سے تلاش کریں...' : 'Search by shipment or cargo'}
        emptyMessage={t('No payment records match this filter.')}
        emptyImage="/images/empty-history.png"
      />

      {/* Update Settlement Modal */}
      <Modal
        isOpen={!!activePayment}
        onClose={() => setActivePayment(null)}
        title={isRTL ? 'ادائیگی کی صورتحال تبدیل کریں' : 'Record a payment'}
      >
        <form onSubmit={handleUpdatePayment} className="form-stack">
          <dl className="facts">
            <div>
              <dt>{t('Shipment')}</dt>
              <dd className="num">{activePayment?.shipment?.shipmentNumber}</dd>
            </div>
            <div>
              <dt>{t('Agreed fare')}</dt>
              <dd className="num">{rs(activePayment?.agreedFare)}</dd>
            </div>
          </dl>

          <div>
            <label className="form-label" htmlFor="settlement-status">{t('Status')}</label>
            <select
              id="settlement-status"
              value={newStatus}
              onChange={(e) => {
                const s = e.target.value as PaymentStatus;
                setNewStatus(s);
                if (s === 'PAID' && activePayment) {
                  setNewAmountReceived(activePayment.agreedFare);
                }
              }}
              className="form-select"
              required
            >
              <option value="PARTIAL">{t('Partial: some of the fare received')}</option>
              <option value="PAID">{t('Paid: the full fare received')}</option>
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="amount-collected-to-date">{t('Total received so far (PKR)')}</label>
            <input
              id="amount-collected-to-date"
              type="number"
              min="0"
              max={activePayment?.agreedFare}
              value={newAmountReceived}
              onChange={(e) => setNewAmountReceived(Number(e.target.value))}
              className="form-input"
              required
            />
          </div>

          {error && <p className="field-error" role="alert">{t(error)}</p>}

          <div className="modal-actions">
            <button
              type="button"
              onClick={() => setActivePayment(null)}
              className="btn btn-secondary"
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={actionLoading} aria-busy={actionLoading}
              className="btn btn-primary"
            >
              {actionLoading ? t('Saving…') : t('Save payment')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Raise Dispute Modal */}
      <Modal
        isOpen={!!disputePayment}
        onClose={() => setDisputePayment(null)}
        title={isRTL ? 'ادائیگی منجمد کریں اور شکایت درج کریں' : 'Raise a payment dispute'}
      >
        <form onSubmit={handleRaiseDispute} className="form-stack">
          <p className="note note-amber">
            <Lock size={20} aria-hidden="true" />
            <span>{t('This freezes the payment record straight away. A SmartHaul administrator will review it and tell both sides the decision.')}</span>
          </p>

          <div>
            <label className="form-label" htmlFor="reason-for-non-payment-dispute-d">{t('What is wrong with this payment?')}</label>
            <textarea
              id="reason-for-non-payment-dispute-d"
              rows={4}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder={t('e.g. The cargo was delivered on Monday but the balance has not been paid')}
              className="form-textarea"
              required
            />
          </div>

          {error && <p className="field-error" role="alert">{t(error)}</p>}

          <div className="modal-actions">
            <button
              type="button"
              onClick={() => setDisputePayment(null)}
              className="btn btn-secondary"
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={actionLoading} aria-busy={actionLoading}
              className="btn btn-danger"
            >
              {actionLoading ? t('Sending…') : t('Freeze and send dispute')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment History & Dispute Status (FR-PM-3, FR-PM-7) */}
      <Modal
        isOpen={!!historyRecord}
        onClose={() => setHistoryRecord(null)}
        title={t('Payment history: {0}', [historyRecord?.shipment?.shipmentNumber || ''])}
      >
        {historyRecord && (
          <div className="form-stack">
            <dl className="facts">
              <div className="span-all">
                <dt>{t('Route')}</dt>
                <dd>{historyRecord.shipment?.pickupAddress} → {historyRecord.shipment?.dropoffAddress}</dd>
              </div>
              <div>
                <dt>{t('Agreed fare')}</dt>
                <dd className="num">{rs(historyRecord.agreedFare)}</dd>
              </div>
              <div>
                <dt>{t('Received so far')}</dt>
                <dd className="num">{rs(historyRecord.amountReceived)}</dd>
              </div>
              <div>
                <dt>{t('Status')}</dt>
                <dd className="tags">
                  <StatusBadge status={historyRecord.status} size="sm" />
                  {historyRecord.isFrozen && (
                    <span className="tag tag-red"><Lock size={13} aria-hidden="true" />{' '}{t('Frozen')}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{t('Completed')}</dt>
                <dd>
                  {historyRecord.shipment?.completedAt ? new Date(historyRecord.shipment.completedAt).toLocaleDateString() : t('Not completed yet')}
                </dd>
              </div>
              {historyRecord.dispute && (
                <div className="span-all">
                  <dt>{t('Dispute')}{' '}{historyRecord.dispute.referenceCode}</dt>
                  <dd>
                    {t(DISPUTE_LABEL[historyRecord.dispute.status] || historyRecord.dispute.status)}
                    {historyRecord.dispute.adminRemarks ? `: ${historyRecord.dispute.adminRemarks}` : ''}
                  </dd>
                </div>
              )}
            </dl>

            {historyLoading ? (
              <div role="status">
                <span className="sr-only">{t('Loading history')}</span>
                <div className="skeleton" aria-hidden="true" style={{ height: '72px' }} />
              </div>
            ) : !historyRecord.statusLogs || historyRecord.statusLogs.length === 0 ? (
              <p className="quiet">{t('No payment has been recorded yet.')}</p>
            ) : (
              <ul className="log">
                {historyRecord.statusLogs.map((log) => (
                  <li key={log.id}>
                    <strong className="num">{rs(log.amountReceived)}</strong>{' '}{t('received to date ·')}{' '}{t(humanise(log.previousStatus))} → {t(humanise(log.newStatus))}
                    {log.note && <span className="cell-sub">{log.note}</span>}
                    <time dateTime={log.timestamp}>
                      {new Date(log.timestamp).toLocaleString()}
                      {log.changedBy?.name ? ` · ${log.changedBy.name}` : ''}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
