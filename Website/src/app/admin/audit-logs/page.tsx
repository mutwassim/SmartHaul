'use client';

import React, { useState, useEffect } from 'react';
import { api } from '../../../services/api';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { AdminAuditLog } from '../../../types';
import { ScrollText, ShieldAlert, Clock, Terminal } from 'lucide-react';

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
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [view, setView] = useState<'admin' | 'auth'>('admin');
  const [authLogs, setAuthLogs] = useState<AuthLogEntry[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAction, setAuthAction] = useState('');
  const [authRole, setAuthRole] = useState('');
  const [authFrom, setAuthFrom] = useState('');
  const [authTo, setAuthTo] = useState('');

  useEffect(() => {
    fetchLogs();
  }, []);

  useEffect(() => {
    if (view === 'auth') fetchAuthLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, authAction, authRole, authFrom, authTo]);

  const fetchAuthLogs = async () => {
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
    } catch (err: any) {
      setAuthError(err.message || 'Could not load login records');
    } finally {
      setAuthLoading(false);
    }
  };

  const authColumns: Column<AuthLogEntry>[] = [
    {
      header: 'Event',
      accessor: 'action',
      sortable: true,
      render: (item) => (
        <span
          className="badge"
          style={{
            backgroundColor: item.action === 'LOGIN_SUCCESS' ? 'var(--accent-emerald-bg)' : item.action === 'LOGIN_FAILED' || item.action === 'ACCOUNT_LOCKED' ? 'var(--accent-rose-bg)' : 'var(--primary-glow)',
            color: item.action === 'LOGIN_SUCCESS' ? 'var(--accent-emerald)' : item.action === 'LOGIN_FAILED' || item.action === 'ACCOUNT_LOCKED' ? 'var(--accent-rose)' : 'var(--primary)',
          }}
        >
          {item.action.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'Account',
      render: (item) => (
        <div>
          <strong>{item.user?.name || 'Unknown account'}</strong>
          <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {item.identifier}
            {item.user?.role ? ` · ${item.user.role.replace(/_/g, ' ')}` : ''}
          </span>
        </div>
      ),
    },
    {
      header: 'Network Address',
      accessor: 'ipAddress',
      render: (item) => <code style={{ fontSize: '0.8rem' }}>{item.ipAddress}</code>,
    },
    {
      header: 'Timestamp',
      accessor: 'timestamp',
      sortable: true,
      render: (item) => (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{new Date(item.timestamp).toLocaleString()}</div>
      ),
    },
  ];

  const fetchLogs = async () => {
    try {
      const data = await api.get<AdminAuditLog[]>('/admin/audit-logs');
      setLogs(data || []);
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const columns: Column<AdminAuditLog>[] = [
    {
      header: 'Action Performed',
      accessor: 'action',
      sortable: true,
      render: (item) => (
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--primary-glow)',
            color: 'var(--primary)',
            border: '1px solid rgba(59, 130, 246, 0.4)',
          }}
        >
          {item.action}
        </span>
      ),
    },
    {
      header: 'Administrator',
      render: (item) => (
        <div>
          <strong>{item.admin?.name || 'Admin'}</strong>
          <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {item.admin?.email}
          </span>
        </div>
      ),
    },
    {
      header: 'Target Record',
      render: (item) => (
        <div style={{ fontSize: '0.8rem' }}>
          <span style={{ color: 'var(--text-muted)' }}>{item.targetType}: </span>
          <code>{item.targetId.substring(0, 12)}...</code>
        </div>
      ),
    },
    {
      header: 'Recorded Reason',
      accessor: 'reason',
      render: (item) => (
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {item.reason || '—'}
        </span>
      ),
    },
    {
      header: 'Timestamp',
      accessor: 'timestamp',
      sortable: true,
      render: (item) => (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {new Date(item.timestamp).toLocaleString()}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
          Administrative Audit Log (FR-AD-13, BR-28, SEC-15)
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '4px' }}>
          Append-only, immutable record of every administrator action affecting verifications, accounts, complaints, and payment dispute settlements
        </p>
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button className={`btn ${view === 'admin' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('admin')}>
          Administrator Actions
        </button>
        <button className={`btn ${view === 'auth' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('auth')}>
          Login Records (FR-SV-13)
        </button>
      </div>

      {view === 'admin' ? (
        <DataTable
          columns={columns}
          data={logs}
          keyExtractor={(item) => item.id}
          searchPlaceholder="Search audit log by action or admin..."
          isLoading={isLoading}
          emptyMessage="No administrative audit records logged."
        />
      ) : (
        <>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
              Event
              <select className="form-select" value={authAction} onChange={(e) => setAuthAction(e.target.value)}>
                <option value="">All events</option>
                {AUTH_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
              Role
              <select className="form-select" value={authRole} onChange={(e) => setAuthRole(e.target.value)}>
                <option value="">All roles</option>
                <option value="ADMIN">Administrator</option>
                <option value="CARGO_OWNER">Cargo owner</option>
                <option value="DRIVER">Driver</option>
                <option value="FLEET_OWNER">Fleet owner</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
              From
              <input className="form-input" type="date" value={authFrom} onChange={(e) => setAuthFrom(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
              To
              <input className="form-input" type="date" value={authTo} onChange={(e) => setAuthTo(e.target.value)} />
            </label>
          </div>
          {authError && <p style={{ color: 'var(--accent-rose)', fontSize: '0.85rem' }}>{authError}</p>}
          <DataTable
            columns={authColumns}
            data={authLogs}
            keyExtractor={(item) => item.id}
            searchPlaceholder="Search by email, phone or address..."
            isLoading={authLoading}
            emptyMessage="No login records match these filters."
          />
        </>
      )}
    </div>
  );
}
