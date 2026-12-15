'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { api } from '../../services/api';
import { UserRole } from '../../types';
import { AlertCircle, CheckCircle } from 'lucide-react';

// Administrator-assisted recovery (FR-SV-4): the user asks, an administrator checks identity and issues a token,
// the user sets a new password with it. Nothing is emailed or texted.
export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<UserRole>('FLEET_OWNER');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (action: () => Promise<void>) => {
    setError(null);
    setMessage(null);
    setIsLoading(true);
    try {
      await action();
    } catch (err: any) {
      setError(err.message || 'Request failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequest = (e: React.FormEvent) => {
    e.preventDefault();
    return submit(async () => {
      await api.post('/auth/password-recovery/request', { identifier, role });
      setMessage('Request recorded. An administrator will verify your identity and give you a reset token.');
      setStep('reset');
    });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    return submit(async () => {
      await api.post('/auth/password-recovery/reset', { token, newPassword });
      setMessage('Password changed. You can now sign in.');
      setToken('');
      setNewPassword('');
    });
  };

  return (
    <div style={{ minHeight: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="glass-card" style={{ width: '100%', maxWidth: '440px', padding: '36px', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '20px' }}>Recover Password</h2>

        {error && (
          <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--accent-rose-bg)', color: 'var(--accent-rose)', fontSize: '0.85rem', display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--accent-emerald-bg)', color: 'var(--accent-emerald)', fontSize: '0.85rem', display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <CheckCircle size={16} />
            <span>{message}</span>
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequest} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Email or Contact Number</label>
              <input className="form-input" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Account Type</label>
              <select className="form-select" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                <option value="FLEET_OWNER">Fleet Owner</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary" style={{ padding: '12px' }} disabled={isLoading}>
              Request Recovery
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setStep('reset')}>
              I already have a token
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Reset Token</label>
              <input className="form-input" required value={token} onChange={(e) => setToken(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>New Password</label>
              <input className="form-input" type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ padding: '12px' }} disabled={isLoading}>
              Set New Password
            </button>
          </form>
        )}

        <p style={{ textAlign: 'center', marginTop: '20px', fontSize: '0.85rem' }}>
          <Link href="/login" style={{ color: 'var(--primary)' }}>
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
