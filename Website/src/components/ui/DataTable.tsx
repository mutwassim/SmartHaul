'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpDown, Search, Inbox } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface Column<T> {
  header: string;
  accessor?: keyof T | ((item: T) => React.ReactNode);
  render?: (item: T) => React.ReactNode;
  sortable?: boolean;
}

export interface DataTableProps<T> {
  title?: string;
  columns: Column<T>[];
  data: T[];
  keyExtractor: (item: T) => string;
  searchPlaceholder?: string;
  searchField?: keyof T;
  searchable?: boolean;
  isLoading?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  /** Illustration from /public/images shown when there is nothing to list (not after a search). */
  emptyImage?: string;
}

export function DataTable<T extends object>({
  title,
  columns,
  data,
  keyExtractor,
  searchPlaceholder = 'Search records...',
  searchField,
  searchable = true,
  isLoading = false,
  loading = false,
  emptyMessage = 'No matching records found',
  emptyImage,
}: DataTableProps<T>) {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');
  const [sortIndex, setSortIndex] = useState<number | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const isDataLoading = isLoading || loading;

  // Search filtering
  const filteredData = data.filter((item) => {
    if (!searchTerm) return true;
    if (searchField && item[searchField]) {
      return String(item[searchField]).toLowerCase().includes(searchTerm.toLowerCase());
    }
    return Object.values(item).some((val) => {
      if (typeof val === 'object' && val !== null) {
        return Object.values(val).some((nested) =>
          String(nested).toLowerCase().includes(searchTerm.toLowerCase())
        );
      }
      return String(val).toLowerCase().includes(searchTerm.toLowerCase());
    });
  });

  // Sorting
  const sortedData = [...filteredData].sort((a, b) => {
    if (sortIndex === null) return 0;
    const col = columns[sortIndex];
    if (!col) return 0;

    let valA: unknown = null;
    let valB: unknown = null;

    if (typeof col.accessor === 'string') {
      valA = a[col.accessor];
      valB = b[col.accessor];
    } else if (typeof col.accessor === 'function') {
      valA = col.accessor(a);
      valB = col.accessor(b);
    }

    if (valA === valB) return 0;
    if (valA === null || valA === undefined) return 1;
    if (valB === null || valB === undefined) return -1;

    if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  // Pagination
  const totalPages = Math.ceil(sortedData.length / pageSize) || 1;
  const page = Math.min(currentPage, totalPages); // the list can shrink while a later page is open
  const paginatedData = sortedData.slice((page - 1) * pageSize, page * pageSize);

  const handleSort = (idx: number) => {
    if (sortIndex === idx) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortIndex(idx);
      setSortDirection('asc');
    }
  };

  const renderCell = (col: Column<T>, item: T) => {
    if (col.render) {
      return col.render(item);
    }
    if (typeof col.accessor === 'function') {
      return col.accessor(item);
    }
    if (typeof col.accessor === 'string' && item[col.accessor] !== undefined) {
      return String(item[col.accessor]);
    }
    return '—';
  };

  return (
    <div className="card" style={{ padding: '20px' }}>
      {title && (
        <h2 style={{ marginBottom: '14px', fontWeight: 800, fontSize: '1.25rem', color: 'var(--text)' }}>{t(title)}</h2>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '12px',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        {searchable ? (
          <label style={{ position: 'relative', flex: '1 1 260px', maxWidth: '360px' }}>
            <span className="sr-only">{t(searchPlaceholder)}</span>
            <Search
              size={18}
              aria-hidden="true"
              style={{
                position: 'absolute',
                insetInlineStart: '14px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-meta)',
              }}
            />
            <input
              type="search"
              className="form-input"
              style={{ paddingInlineStart: '42px', background: 'var(--page)', borderColor: 'transparent' }}
              placeholder={t(searchPlaceholder)}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </label>
        ) : (
          <div />
        )}

        <p aria-live="polite" style={{ fontSize: '0.875rem', color: 'var(--text-meta)' }}>
          {t('Showing')}{' '}<strong style={{ color: 'var(--text)' }}>{paginatedData.length}</strong>{' '}{t('of')}{' '}
          <strong style={{ color: 'var(--text)' }}>{sortedData.length}</strong>{' '}{t('records')}
        </p>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="dt" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'start' }}>
          <thead>
            <tr>
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  scope="col"
                  aria-sort={sortIndex === idx ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                  style={{
                    padding: '10px 14px',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    color: 'var(--text-meta)',
                    textAlign: 'start',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => handleSort(idx)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', font: 'inherit', color: 'inherit', minHeight: '32px' }}
                    >
                      {t(col.header)}
                      <ArrowUpDown size={14} aria-hidden="true" />
                    </button>
                  ) : (
                    t(col.header)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isDataLoading ? (
              [0, 1, 2, 3].map((row) => (
                <tr key={`loading-${row}`} aria-hidden="true" style={{ borderTop: '1px solid var(--soft)' }}>
                  {columns.map((_, idx) => (
                    <td key={idx} data-label="" style={{ padding: '16px 14px' }}>
                      <div className="skeleton" style={{ height: '16px', width: idx === 0 ? '70%' : '50%' }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="dt-full" style={{ textAlign: 'center', padding: '48px 24px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                    {emptyImage && !searchTerm ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={emptyImage} alt="" width={220} height={165} style={{ width: 220, height: 'auto' }} />
                    ) : (
                    <span
                      style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '18px',
                        background: 'var(--saffron-tint)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--ink)',
                      }}
                    >
                      <Inbox size={26} aria-hidden="true" />
                    </span>
                    )}
                    <p style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text)' }}>{t(emptyMessage)}</p>
                    {searchTerm && (
                      <button type="button" className="btn btn-secondary" onClick={() => setSearchTerm('')}>
                        {t('Clear search')}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              paginatedData.map((item) => (
                <tr key={keyExtractor(item)} className="dt-row" style={{ borderTop: '1px solid var(--soft)' }}>
                  {columns.map((col, idx) => (
                    <td key={idx} data-label={t(col.header)} className={col.header === 'Actions' ? 'dt-actions' : undefined} style={{ padding: '14px', fontSize: '0.9375rem' }}>
                      {renderCell(col, item)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav
          aria-label={t('Pages')}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginTop: '16px',
            paddingTop: '16px',
            borderTop: '1px solid var(--soft)',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            disabled={page === 1}
            onClick={() => setCurrentPage(Math.max(page - 1, 1))}
          >
            <ChevronLeft size={18} aria-hidden="true" className="flip-rtl" />
            <span>{t('Previous')}</span>
          </button>

          <span style={{ fontSize: '0.9375rem', color: 'var(--text-body)' }}>
            {t('Page')}{' '}{page}{' '}{t('of')}{' '}{totalPages}
          </span>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={page === totalPages}
            onClick={() => setCurrentPage(Math.min(page + 1, totalPages))}
          >
            <span>{t('Next')}</span>
            <ChevronRight className="flip-rtl" size={18} aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}

export default DataTable;
