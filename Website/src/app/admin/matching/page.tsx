'use client';

import React, { useEffect, useState } from 'react';
import { ListOrdered } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Modal } from '../../../components/ui/Modal';
import { ErrorBanner } from '../../../components/ui/States';
import { MatchResult, Shipment } from '../../../types';
import { friendlyError, humanise, matchReason } from '../../../utils/messages';

/** Why each carrier was recommended for a shipment, with its score (FR-RM-10). */
export default function AdminMatchingPage() {
  const { t } = useLanguage();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Shipment | null>(null);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.get<Shipment[]>('/admin/shipments?limit=100');
        setShipments((data || []).filter((s) => !s.isDraft)); // a draft is never matched
      } catch (err) {
        setError(friendlyError(err, 'Failed to load shipments'));
      } finally {
        setLoading(false);
      }
    })();
  }, [attempt]);

  useEffect(() => {
    if (!selected) return;
    let current = true; // a slow answer must not appear under another shipment
    api
      .get<{ recommendations: MatchResult[] }>(`/admin/shipments/${selected.id}/recommendations`)
      .then((data) => current && setResults(data.recommendations))
      .catch((err) => current && setResultsError(friendlyError(err, 'Failed to load the matching results')));
    return () => {
      current = false;
    };
  }, [selected]);

  const open = (shipment: Shipment) => {
    setResults(null);
    setResultsError(null);
    setSelected(shipment);
  };

  const columns: Column<Shipment>[] = [
    {
      header: 'Shipment',
      render: (s) => (
        <div>
          <strong>{s.shipmentNumber}</strong>
          <span className="cell-sub">
            {s.pickupAddress} &rarr; {s.dropoffAddress}
          </span>
        </div>
      ),
    },
    {
      header: 'Cargo',
      render: (s) => (
        <div>
          <span className="cell-main">{t(humanise(s.cargoType))}</span>
          <span className="cell-sub num">{t('{0} tonnes', [s.cargoWeight])}</span>
        </div>
      ),
    },
    { header: 'Status', render: (s) => <StatusBadge status={s.status} size="sm" /> },
    {
      header: 'Actions',
      render: (s) => (
        <button className="btn btn-secondary btn-sm" onClick={() => open(s)}>
          <ListOrdered size={16} aria-hidden="true" />
          <span>{t('View matches')}</span>
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">{t('Matching results')}</h1>
        <p className="page-sub">{t('The carriers recommended for each shipment, with their score out of 100 and the reasons.')}</p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => setAttempt((n) => n + 1)} />}

      <DataTable
        columns={columns}
        data={shipments}
        keyExtractor={(s) => s.id}
        searchPlaceholder={t('Search shipments')}
        isLoading={loading}
        emptyMessage={t('No shipments have been published yet.')}
        emptyImage="/images/empty-history.png"
      />

      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={t('Matches for {0}', [selected?.shipmentNumber || ''])}>
        {resultsError ? (
          <ErrorBanner message={resultsError} onRetry={() => selected && open({ ...selected })} />
        ) : !results ? (
          <div role="status">
            <span className="sr-only">{t('Loading matches')}</span>
            <div className="skeleton" aria-hidden="true" style={{ height: '72px' }} />
          </div>
        ) : results.length === 0 ? (
          <p className="quiet">{t('No carrier matched this shipment.')}</p>
        ) : (
          <ul className="log">
            {results.map((r) => (
              <li key={r.id}>
                <strong>{r.candidate ? r.candidate.businessName || r.candidate.name : t('Deleted account')}</strong>{' '}
                {r.candidate && <span className="tag">{t(humanise(r.candidate.role))}</span>}{' '}
                <span className="tag">{t(humanise(r.matchType))}</span>{' '}
                <strong className="num">{t('Score {0}', [r.score])}</strong>
                {r.reasons.map((reason, i) => (
                  <span key={i} className="cell-sub">{matchReason(reason, t)}</span>
                ))}
                <time dateTime={r.computedAt}>{new Date(r.computedAt).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
