'use client';

import { ShipmentRoute } from '../../../components/ui/ShipmentRoute';
import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { ErrorBanner } from '../../../components/ui/States';
import { Complaint, PaymentRecord, PaymentStatus } from '../../../types';
import { Lock, History, Scale, Banknote } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { StatsCard } from '../../../components/ui/StatsCard';
import { assetUrl } from '../../../services/api';
import { useToast } from '../../../components/ui/Toast';
import { friendlyError, humanise } from '../../../utils/messages';

const DISPUTE_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  UNDER_REVIEW: 'Under review',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

const isOpenDispute = (r: PaymentRecord | null) => r?.dispute?.status === 'PENDING' || r?.dispute?.status === 'UNDER_REVIEW';

/** What was recorded as received between two dates: each entry holds the running total, so its step is what came in (FR-FO-14). */
function receivedInPeriod(records: PaymentRecord[], from: string, to: string): number {
  const start = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
  let total = 0;
  for (const record of records) {
    let before = 0;
    for (const log of record.statusLogs || []) {
      const at = new Date(log.timestamp).getTime();
      if (at >= start && at <= end) total += log.amountReceived - before;
      before = log.amountReceived;
    }
  }
  return total;
}

const rs = (n: number | undefined) => `Rs. ${(n ?? 0).toLocaleString()}`;

/**
 * Every payment record on the platform with its status, freeze and dispute, and the dated history.
 * Administrators see every record (FR-PM-5) and decide disputes here (FR-AD-11); a fleet owner sees the fleet's own records and earnings (FR-FO-14).
 * SmartHaul only records payments made outside the platform (FR-PM-9).
 */
export default function AdminPaymentsPage() {
  const { t } = useLanguage();
  const [allRecords, setAllRecords] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'PAID' | 'FROZEN'>('ALL');
  const [historyRecord, setHistoryRecord] = useState<PaymentRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { user } = useAuth();
  const notify = useToast();
  const isAdmin = user?.role === 'ADMIN';

  // Earnings period of the fleet owner
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // Dispute being decided by the administrator
  const [disputed, setDisputed] = useState<PaymentRecord | null>(null);
  const [evidence, setEvidence] = useState<Complaint | null>(null);
  const [remarks, setRemarks] = useState('');
  const [correct, setCorrect] = useState(false);
  const [fare, setFare] = useState('');
  const [settled, setSettled] = useState<PaymentStatus>('PENDING');
  const [isDeciding, setIsDeciding] = useState(false);
  const [decideError, setDecideError] = useState<string | null>(null);

  // The whole list is read once; the status buttons only choose what is shown
  const records = allRecords.filter((r) => filter === 'ALL' || (filter === 'FROZEN' ? r.isFrozen : r.status === filter));

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        setAllRecords((await api.get<PaymentRecord[]>('/payments?limit=100')) || []);
      } catch (err) {
        setError(friendlyError(err, 'Failed to load payment records'));
      } finally {
        setLoading(false);
      }
    })();
  }, [attempt]);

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

  const openDispute = async (r: PaymentRecord) => {
    setDisputed(r);
    setEvidence(null);
    setRemarks('');
    setCorrect(false);
    setFare(String(r.agreedFare));
    setSettled(r.status);
    setDecideError(null);
    try {
      const list = await api.get<Complaint[]>('/admin/complaints?category=PAYMENT_DISPUTE&limit=100');
      setEvidence((list || []).find((c) => c.id === r.dispute?.id) || null);
    } catch (err) {
      setDecideError(friendlyError(err, 'Could not load the evidence for this dispute'));
    }
  };

  const decide = async (decision: 'RESOLVED' | 'REJECTED') => {
    if (!disputed?.dispute) return;
    if (!remarks.trim()) {
      setDecideError('Write your remarks before deciding. Both sides will read them.');
      return;
    }
    setIsDeciding(true);
    setDecideError(null);
    try {
      const correcting = decision === 'RESOLVED' && correct;
      await api.post(`/admin/complaints/${disputed.dispute.id}/resolve`, {
        decision,
        adminRemarks: remarks.trim(),
        ...(correcting ? { adjustedFare: Number(fare), adjustedPaymentStatus: settled } : {}),
      });
      setDisputed(null);
      notify('Dispute decided. Both sides have been told and the record is released.');
      setAttempt((n) => n + 1);
    } catch (err) {
      setDecideError(friendlyError(err, 'Failed to decide the dispute'));
    } finally {
      setIsDeciding(false);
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
          {isAdmin && isOpenDispute(r) && (
            <button className="btn btn-primary btn-sm" onClick={() => openDispute(r)}>
              <Scale size={16} aria-hidden="true" />
              <span>{t('Decide dispute')}</span>
            </button>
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
          {t('Every payment record, its status and its dated history. SmartHaul records payments made outside the platform; it never holds or moves money.')}
        </p>
      </div>

      {user?.role === 'FLEET_OWNER' && (
        <>
          <div className="toolbar">
            <div className="toolbar-text">
              <h2 className="section-title">{t('Earnings period')}</h2>
              <p className="panel-sub">{t('By the date each payment was recorded. Leave empty for all time.')}</p>
            </div>
            <label className="field">
              <span className="form-label">{t('From')}</span>
              <input className="form-input" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="field">
              <span className="form-label">{t('To')}</span>
              <input className="form-input" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <div className="stat-grid">
            <StatsCard
              loading={loading}
              title={t('Earnings in this period')}
              value={rs(receivedInPeriod(allRecords, from, to))}
              icon={Banknote}
              color="emerald"
              description={t('Recorded as received by your fleet')}
            />
          </div>
        </>
      )}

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

      {/* Dispute review (FR-AD-11, BR-23): evidence, an optional correction, then the freeze is lifted */}
      <Modal isOpen={!!disputed} onClose={() => setDisputed(null)} title={t('Payment dispute {0}', [disputed?.dispute?.referenceCode || ''])} maxWidth="640px">
        {disputed && (
          <div className="form-stack">
            <dl className="facts">
              <div><dt>{t('Shipment')}</dt><dd>{disputed.shipment?.shipmentNumber}</dd></div>
              <div><dt>{t('Status')}</dt><dd><StatusBadge status={disputed.status} size="sm" /></dd></div>
              <div><dt>{t('Agreed fare')}</dt><dd className="num">{rs(disputed.agreedFare)}</dd></div>
              <div><dt>{t('Received so far')}</dt><dd className="num">{rs(disputed.amountReceived)}</dd></div>
              {evidence && (
                <>
                  <div><dt>{t('Raised by')}</dt><dd>{evidence.submitter?.name}</dd></div>
                  <div><dt>{t('Other party')}</dt><dd>{evidence.counterparty?.name || t('Not recorded')}</dd></div>
                  <div className="span-all"><dt>{t('What they said')}</dt><dd style={{ whiteSpace: 'pre-line' }}>{evidence.description}</dd></div>
                </>
              )}
            </dl>
            {!!evidence?.signedAttachmentUrls?.length && (
              <div className="thumbs">
                {evidence.signedAttachmentUrls.map((url, i) => (
                  <a key={url} href={assetUrl(url)} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(url)} alt={t('Attachment {0}, opens in a new tab', [i + 1])} />
                  </a>
                ))}
              </div>
            )}
            <label className="check-row">
              <input type="checkbox" checked={correct} onChange={(e) => setCorrect(e.target.checked)} />
              <span>{t('Change the fare or status when resolving. Leave unticked to only lift the freeze.')}</span>
            </label>
            {correct && (
              <div className="form-grid">
                <div>
                  <label className="form-label" htmlFor="corrected-fare">{t('Corrected fare (PKR)')}</label>
                  <input id="corrected-fare" type="number" min="1" className="form-input" value={fare} onChange={(e) => setFare(e.target.value)} />
                </div>
                <div>
                  <label className="form-label" htmlFor="settled-status">{t('Payment status')}</label>
                  <select id="settled-status" className="form-select" value={settled} onChange={(e) => setSettled(e.target.value as PaymentStatus)}>
                    <option value="PENDING">{t('Pending')}</option>
                    <option value="PARTIAL">{t('Partial')}</option>
                    <option value="PAID">{t('Paid')}</option>
                  </select>
                </div>
              </div>
            )}
            <div>
              <label className="form-label" htmlFor="dispute-remarks">{t('Decision remarks (both sides will see this)')}</label>
              <textarea id="dispute-remarks" className="form-textarea" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              {decideError && <p className="field-error" role="alert">{t(decideError)}</p>}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-danger" disabled={isDeciding} onClick={() => decide('REJECTED')}>{t('Reject dispute')}</button>
              <button type="button" className="btn btn-success" disabled={isDeciding || (correct && !(Number(fare) > 0))} onClick={() => decide('RESOLVED')}>{t('Resolve and unfreeze payment')}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
