'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Inbox, RotateCw } from 'lucide-react';

/** Shimmering placeholder blocks shown while data loads. */
export const LoadingState: React.FC<{ rows?: number; label?: string }> = ({ rows = 3, label = 'Loading…' }) => (
  <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
    <span className="sr-only">{label}</span>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="card" aria-hidden="true" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="skeleton" style={{ height: '18px', width: '40%' }} />
        <div className="skeleton" style={{ height: '14px', width: '75%' }} />
      </div>
    ))}
  </div>
);

/** Friendly empty state with an optional next step. */
export const EmptyState: React.FC<{
  title: string;
  message?: string;
  icon?: React.ElementType;
  action?: React.ReactNode;
}> = ({ title, message, icon: Icon = Inbox, action }) => (
  <div
    className="card"
    style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', textAlign: 'center' }}
  >
    <span
      style={{
        width: '56px',
        height: '56px',
        borderRadius: '18px',
        background: 'var(--saffron-tint)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={26} aria-hidden="true" />
    </span>
    <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{title}</h3>
    {message && <p style={{ color: 'var(--text-body)', maxWidth: '420px' }}>{message}</p>}
    {action && <div style={{ marginTop: '6px' }}>{action}</div>}
  </div>
);

/** Inline banner for a page-level error, with an optional retry. */
export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void; title?: string }> = ({
  message,
  onRetry,
  title = 'Something needs your attention',
}) => (
  <div
    role="alert"
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      gap: '12px',
      padding: '14px 16px',
      borderRadius: '18px',
      background: 'var(--error-tint)',
      color: 'var(--error)',
    }}
  >
    <AlertCircle size={22} aria-hidden="true" style={{ flex: 'none', marginTop: '1px' }} />
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <strong style={{ fontSize: '1rem' }}>{title}</strong>
      <span style={{ fontSize: '0.9375rem', color: '#5c1010' }}>{message}</span>
    </div>
    {onRetry && (
      <button type="button" className="btn btn-secondary" onClick={onRetry} style={{ minHeight: '40px', background: 'var(--card)' }}>
        <RotateCw size={16} aria-hidden="true" />
        Try again
      </button>
    )}
  </div>
);

/** Inline banner confirming something worked. */
export const SuccessBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '14px 16px',
      borderRadius: '18px',
      background: 'var(--tone-green-bg)',
      color: 'var(--tone-green-fg)',
      fontWeight: 600,
    }}
  >
    <CheckCircle2 size={22} aria-hidden="true" style={{ flex: 'none' }} />
    <span>{message}</span>
  </div>
);

/** Error text shown directly under a form field. Pair with aria-invalid and aria-describedby on the input. */
export const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? (
    <p id={id} className="field-error" role="alert">
      <AlertCircle size={16} aria-hidden="true" style={{ flex: 'none', marginTop: '2px' }} />
      <span>{message}</span>
    </p>
  ) : null;
