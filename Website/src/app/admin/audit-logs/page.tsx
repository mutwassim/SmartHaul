'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { AdminAuditLog } from '../../../types';
import { friendlyError, humanise } from '../../../utils/messages';
import { ErrorBanner } from '../../../components/ui/States';

// One authentication record (FR-SV-13)
interface AuthLogEntry {
  id: string;
  identifier: string;
  action: string;
  ipAddress: string;
  userAgent?: string | null;
  timestamp: string;
  user?: { id: string; name: string; role: string } | null;
}

const AUTH_ACTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'ACCOUNT_LOCKED',
  'LOGOUT',
  'REGISTERED',
  'PROFILE_UPDATED',
  'DOCUMENT_UPLOADED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_SUCCESS',
];

export default function AuditLogsPage() {
  const { t } = useLanguage();
  const [action, setAction] = useState('');
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [view, setView] = useState<'admin' | 'auth'>('admin');
  const [authLogs, setAuthLogs] = useState<AuthLogEntry[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAction, setAuthAction] = useState('');
  const [authRole, setAuthRole] = useState('');
  const [authFrom, setAuthFrom] = useState('');
  const [authTo, setAuthTo] = useState('');

  const fetchAuthLogs = React.useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const query = new URLSearchParams({ limit: '100' });
      if (authAction) query.set('action', authAction);
      if (authRole) query.set('role', authRole);
      if (authFrom) query.set('from', authFrom);
      if (authTo) query.set('to', authTo);
      const data = await api.get<AuthLogEntry[]>(`/admin/auth-logs?${query.toString()}`);
      setAuthLogs(data || []);
    } catch (err) {
      setAuthError(friendlyError(err, 'Could not load login records'));
    } finally {
      setAuthLoading(false);
    }
  }, [authAction, authRole, authFrom, authTo]);

  const authColumns: Column<AuthLogEntry>[] = [
    {
      header: 'Event',
      accessor: 'action',
      sortable: true,
      render: (item) => (
        <span
          className={`tag${
            item.action === 'LOGIN_SUCCESS'
              ? ' tag-green'
              : item.action === 'LOGIN_FAILED' || item.action === 'ACCOUNT_LOCKED'
                ? ' tag-red'
                : ''
          }`}
        >
          {t(humanise(item.action))}
        </span>
      ),
    },
    {
      header: 'Account',
      render: (item) => (
        <div>
          <strong>{item.user?.name || t('Unknown account')}</strong>
          <span className="cell-sub">
            {item.identifier}
            {item.user?.role ? ` · ${t(humanise(item.user.role))}` : ''}
          </span>
        </div>
      ),
    },
    {
      header: 'Network address',
      accessor: 'ipAddress',
      render: (item) => <code className="num">{item.ipAddress}</code>,
    },
    {
      header: 'Timestamp',
      accessor: 'timestamp',
      sortable: true,
      render: (item) => (
        <div className="num">{new Date(item.timestamp).toLocaleString()}</div>
      ),
    },
  ];

  const fetchLogs = async () => {
    setLoadError(null);
    try {
      const data = await api.get<AdminAuditLog[]>('/admin/audit-logs');
      setLogs(data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initial = window.setTimeout(() => {
      fetchLogs();
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      if (view === 'auth') fetchAuthLogs();
    }, 0);
    return () => window.clearTimeout(initial);
  }, [view, fetchAuthLogs]);

  const columns: Column<AdminAuditLog>[] = [
    {
      header: 'Action performed',
      accessor: 'action',
      sortable: true,
      render: (item) => (
        <span className="tag tag-saffron">
          {t(humanise(item.action))}
        </span>
      ),
    },
    {
      header: 'Administrator',
      render: (item) => (
        <div>
          <strong>{item.admin?.name || t('Admin')}</strong>
          <span className="cell-sub">
            {item.admin?.email}
          </span>
        </div>
      ),
    },
    {
      header: 'Target record',
      render: (item) => (
        <div>
          <span>{t(humanise(item.targetType))}</span>
          <code className="cell-sub">{item.targetId.substring(0, 12)}...</code>
        </div>
      ),
    },
    {
      header: 'Recorded reason',
      accessor: 'reason',
      render: (item) => (
        <span>
          {item.reason || '—'}
        </span>
      ),
    },
    {
      header: 'Timestamp',
      accessor: 'timestamp',
      sortable: true,
      render: (item) => (
        <div className="num">
          {new Date(item.timestamp).toLocaleString()}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchLogs(); }} />}
      <div>
        <h1 className="page-title">
          {t('Administrative audit log')}
        </h1>
        <p className="page-sub">
          {t('A permanent record of every administrator decision and every sign-in. Entries cannot be edited or removed.')}
        </p>
      </div>

      <div className="segmented" role="group" aria-label={t('Choose a log')} style={{ alignSelf: 'flex-start' }}>
        <button type="button" aria-pressed={view === 'admin'} onClick={() => setView('admin')}>
          {t('Administrator actions')}
        </button>
        <button type="button" aria-pressed={view === 'auth'} onClick={() => setView('auth')}>
          {t('Login records')}
        </button>
      </div>

      {view === 'admin' ? (
        <>
        <label className="field">{t('Action')}
          <select className="form-select" value={action} onChange={e => setAction(e.target.value)}>
            <option value="">{t('All')}</option>
            {[...new Set(logs.map(row => row.action))].sort().map(value =>
              <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        <DataTable key={action}
          columns={columns}
          data={action ? logs.filter(row => row.action === action) : logs}
          keyExtractor={(item) => item.id}
          searchPlaceholder={t('Search by action or administrator')}
          isLoading={isLoading}
          emptyMessage={t('No administrator actions recorded yet.')}
          emptyImage="/images/empty-history.png"
        />
        </>
      ) : (
        <>
          <div className="toolbar">
            <label className="field">
              <span className="form-label">{t('Event')}</span>
              <select className="form-select" value={authAction} onChange={(e) => setAuthAction(e.target.value)}>
                <option value="">{t('All events')}</option>
                {AUTH_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {t(humanise(a))}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="form-label">{t('Role')}</span>
              <select className="form-select" value={authRole} onChange={(e) => setAuthRole(e.target.value)}>
                <option value="">{t('All roles')}</option>
                <option value="ADMIN">{t('Administrator')}</option>
                <option value="CARGO_OWNER">{t('Cargo owner')}</option>
                <option value="DRIVER">{t('Driver')}</option>
                <option value="FLEET_OWNER">{t('Fleet owner')}</option>
              </select>
            </label>
            <label className="field">
              <span className="form-label">{t('From')}</span>
              <input className="form-input" type="date" value={authFrom} onChange={(e) => setAuthFrom(e.target.value)} />
            </label>
            <label className="field">
              <span className="form-label">{t('To')}</span>
              <input className="form-input" type="date" value={authTo} onChange={(e) => setAuthTo(e.target.value)} />
            </label>
          </div>
          {authError && <ErrorBanner message={authError} onRetry={() => { void fetchAuthLogs(); }} />}
          <DataTable
            columns={authColumns}
            data={authLogs}
            keyExtractor={(item) => item.id}
            searchPlaceholder={t('Search by email, phone or address')}
            isLoading={authLoading}
            emptyMessage={t('No login records match these filters.')}
            emptyImage="/images/empty-history.png"
          />
        </>
      )}
    </div>
  );
}
