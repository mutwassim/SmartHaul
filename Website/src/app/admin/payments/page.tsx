'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { PaymentRecord } from '../../../types';
import { Lock, History } from 'lucide-react';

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
  const [records, setRecords] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'PAID' | 'FROZEN'>('ALL');
  const [historyRecord, setHistoryRecord] = useState<PaymentRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const status = filter !== 'ALL' && filter !== 'FROZEN' ? `&status=${filter}` : '';
        const data = await api.get<PaymentRecord[]>(`/payments?limit=100${status}`);
        setRecords(filter === 'FROZEN' ? (data || []).filter((r) => r.isFrozen) : data || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load payment records');
      } finally {
        setLoading(false);
      }
    })();
  }, [filter]);

  const openHistory = async (r: PaymentRecord) => {
    setHistoryRecord(r);
    setHistoryLoading(true);
    try {
      setHistoryRecord(await api.get<PaymentRecord>(`/payments/${r.id}`));
    } catch (err: any) {
      setError(err.message || 'Failed to load the payment history');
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
          <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {r.shipment?.pickupAddress} &rarr; {r.shipment?.dropoffAddress}
          </span>
        </div>
      ),
    },
    { header: 'Agreed Fare', accessor: 'agreedFare', sortable: true, render: (r) => rs(r.agreedFare) },
    { header: 'Recorded Received', accessor: 'amountReceived', sortable: true, render: (r) => rs(r.amountReceived) },
    {
      header: 'Status',
      render: (r) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <StatusBadge status={r.status} size="sm" />
            {r.isFrozen && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', color: 'var(--accent-rose)', fontWeight: 600 }}>
                <Lock size={11} /> Frozen
              </span>
            )}
          </div>
          {r.dispute && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Dispute {r.dispute.referenceCode}: {DISPUTE_LABEL[r.dispute.status] || r.dispute.status}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (r) => (
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => openHistory(r)}>
            <History size={14} />
            <span>History</span>
          </button>
          {r.dispute && (r.dispute.status === 'PENDING' || r.dispute.status === 'UNDER_REVIEW') && (
            <Link href="/admin/complaints" className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem' }}>
              Decide Dispute
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.02em' }}>Payment Records (FR-AD-11, FR-PM-5)</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '4px' }}>
          Every payment record and its status. SmartHaul records payments made outside the platform; a dispute freezes the
          record until it is decided on the complaints page, where the fare or status can be corrected.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['ALL', 'PENDING', 'PARTIAL', 'PAID', 'FROZEN'] as const).map((f) => (
          <button key={f} className={`btn ${filter === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(f)}>
            {f === 'ALL' ? 'All' : f === 'FROZEN' ? 'Frozen by dispute' : f.charAt(0) + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {error && <p style={{ color: 'var(--accent-rose)', fontSize: '0.875rem' }}>{error}</p>}

      <DataTable
        columns={columns}
        data={records}
        keyExtractor={(r) => r.id}
        searchPlaceholder="Search payment records..."
        isLoading={loading}
        emptyMessage="No payment records match this filter."
      />

      <Modal isOpen={!!historyRecord} onClose={() => setHistoryRecord(null)} title={`Payment History: ${historyRecord?.shipment?.shipmentNumber || ''}`}>
        {historyRecord && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.875rem' }}>
            <div>
              {rs(historyRecord.amountReceived)} of {rs(historyRecord.agreedFare)} recorded &middot; {historyRecord.status}
              {historyRecord.isFrozen ? ' · frozen by a dispute' : ''}
            </div>
            <div>
              Completed:{' '}
              {historyRecord.shipment?.completedAt ? new Date(historyRecord.shipment.completedAt).toLocaleDateString() : 'not yet'}
            </div>
            {historyRecord.dispute && (
              <div>
                Dispute {historyRecord.dispute.referenceCode}: {DISPUTE_LABEL[historyRecord.dispute.status] || historyRecord.dispute.status}
                {historyRecord.dispute.adminRemarks ? ` (${historyRecord.dispute.adminRemarks})` : ''}
              </div>
            )}
            {historyLoading ? (
              <p style={{ color: 'var(--text-muted)' }}>Loading history...</p>
            ) : !historyRecord.statusLogs || historyRecord.statusLogs.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No payment has been recorded yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1rem' }}>
                {historyRecord.statusLogs.map((l) => (
                  <li key={l.id}>
                    {new Date(l.timestamp).toLocaleString()} &middot; {l.previousStatus} &rarr; {l.newStatus} &middot; {rs(l.amountReceived)}
                    {l.changedBy?.name ? ` · ${l.changedBy.name}` : ''}
                    {l.note ? ` · ${l.note}` : ''}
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
