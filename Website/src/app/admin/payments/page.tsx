'use client';

import { ShipmentRoute } from '../../../components/ui/ShipmentRoute';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { ErrorBanner } from '../../../components/ui/States';
import { PaymentRecord } from '../../../types';
import { Lock, History } from 'lucide-react';
import { friendlyError, humanise } from '../../../utils/messages';

const DISPUTE_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  UNDER_REVIEW: 'Under review',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

const rs = (n: number | undefined) => `Rs. ${(n ?? 0).toLocaleString()}`;

/**
 * Every payment record on the platform with its status, freeze and dispute, and the dated history.
 * Disputes are decided, and records corrected or released, from the complaints page (FR-AD-11, FR-PM-5).
 */
export default function AdminPaymentsPage() {
  const { t } = useLanguage();
  const [records, setRecords] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'PAID' | 'FROZEN'>('ALL');
  const [historyRecord, setHistoryRecord] = useState<PaymentRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const status = filter !== 'ALL' && filter !== 'FROZEN' ? `&status=${filter}` : '';
        const data = await api.get<PaymentRecord[]>(`/payments?limit=100${status}`);
        setRecords(filter === 'FROZEN' ? (data || []).filter((r) => r.isFrozen) : data || []);
      } catch (err) {
        setError(friendlyError(err, 'Failed to load payment records'));
      } finally {
        setLoading(false);
      }
    })();
  }, [filter, attempt]);

  const openHistory = async (r: PaymentRecord) => {
    setHistoryRecord(r);
    setHistoryLoading(true);
    try {
      setHistoryRecord(await api.get<PaymentRecord>(`/payments/${r.id}`));
    } catch (err) {
      setError(friendlyError(err, 'Failed to load the payment history'));
    } finally {
      setHistoryLoading(false);
    }
  };

  const columns: Column<PaymentRecord>[] = [
    {
      header: 'Shipment',
      render: (r) => (
        <div>
          <strong>{r.shipment?.shipmentNumber}</strong>
          <span className="cell-sub">
            {r.shipment?.pickupAddress} &rarr; {r.shipment?.dropoffAddress}
          </span>
        </div>
      ),
    },
    { header: 'Agreed fare', accessor: 'agreedFare', sortable: true, render: (r) => <span className="num cell-main">{rs(r.agreedFare)}</span> },
    { header: 'Recorded received', accessor: 'amountReceived', sortable: true, render: (r) => <span className="num cell-main">{rs(r.amountReceived)}</span> },
    {
      header: 'Status',
      render: (r) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div className="tags">
            <StatusBadge status={r.status} size="sm" />
            {r.isFrozen && (
              <span className="tag tag-red">
                <Lock size={13} aria-hidden="true" />{' '}{t('Frozen')}
              </span>
            )}
          </div>
          {r.dispute && (
            <span className="cell-sub">
              {t('Dispute')}{' '}{r.dispute.referenceCode}: {t(DISPUTE_LABEL[r.dispute.status] || r.dispute.status)}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (r) => (
        <div className="row-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => openHistory(r)}>
            <History size={16} aria-hidden="true" />
            <span>{t('History')}</span>
          </button>
          {r.dispute && (r.dispute.status === 'PENDING' || r.dispute.status === 'UNDER_REVIEW') && (
            <Link href="/admin/complaints" className="btn btn-primary btn-sm">
              {t('Decide dispute')}
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">{t('Payment records')}</h1>
        <p className="page-sub">
          {t('SmartHaul records payments made outside the platform. A dispute freezes a record until it is decided on the complaints page.')}
        </p>
      </div>

      <div className="segmented" role="group" aria-label={t('Filter by payment status')} style={{ alignSelf: 'flex-start' }}>
        {(['ALL', 'PENDING', 'PARTIAL', 'PAID', 'FROZEN'] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'ALL' ? t('All') : f === 'FROZEN' ? t('Frozen by dispute') : t(humanise(f))}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => setAttempt((n) => n + 1)} />}

      <DataTable
        columns={columns}
        data={records}
        keyExtractor={(r) => r.id}
        searchPlaceholder={t('Search payment records')}
        isLoading={loading}
        emptyMessage={t('No payment records match this filter.')}
        emptyImage="/images/empty-history.png"
      />

      <Modal isOpen={!!historyRecord} onClose={() => setHistoryRecord(null)} title={t('Payment history: {0}', [historyRecord?.shipment?.shipmentNumber || ''])}>
        {historyRecord && (
          <div className="form-stack">
            <dl className="facts">
              <div className="span-all">
                <dt>{t('Route')}</dt>
                <dd>{historyRecord.shipment && Number.isFinite(historyRecord.shipment.pickupLat) && <ShipmentRoute shipment={historyRecord.shipment} />}</dd>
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
