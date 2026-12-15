'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { AlertCircle, Truck } from 'lucide-react';

// Fleet owner self-registration (FR-SV-1, FR-SV-9). Administrators are provisioned, never registered (FR-AD-1).
export default function RegisterPage() {
  const { login } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    cnicNumber: '',
    businessName: '',
    businessAddress: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const update = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      await api.post('/auth/register', {
        role: 'FLEET_OWNER',
        ...form,
        cnicNumber: form.cnicNumber || undefined,
        preferredLanguage: 'EN',
      });
      await login(form.email, form.password, 'FLEET_OWNER');
      router.push('/fleet/profile');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  const fields: { key: keyof typeof form; label: string; type?: string; required?: boolean; hint?: string }[] = [
    { key: 'name', label: 'Full Name', required: true },
    { key: 'businessName', label: 'Fleet / Business Name', required: true },
    { key: 'businessAddress', label: 'Business Address', required: true },
    { key: 'phone', label: 'Contact Number', required: true, hint: 'e.g. 03001234567' },
    { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'cnicNumber', label: 'CNIC Number', required: true, hint: 'XXXXX-XXXXXXX-X' },
    {
      key: 'password',
      label: 'Password',
      type: 'password',
      required: true,
      hint: 'At least 8 characters with upper case, lower case, a number and a symbol',
    },
  ];

  return (
    <div style={{ minHeight: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="glass-card" style={{ width: '100%', maxWidth: '480px', padding: '36px', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <Truck size={28} color="var(--primary)" />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '8px' }}>Register a Fleet</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '4px' }}>
            Your account is reviewed by an administrator before you can bid.
          </p>
        </div>

        {error && (
          <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--accent-rose-bg)', color: 'var(--accent-rose)', fontSize: '0.85rem', display: 'flex', gap: '8px', marginBottom: '20px' }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {fields.map((f) => (
            <div key={f.key}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>{f.label}</label>
              <input
                className="form-input"
                type={f.type || 'text'}
                required={f.required}
                placeholder={f.hint}
                value={form[f.key]}
                onChange={update(f.key)}
              />
            </div>
          ))}
          <button type="submit" className="btn btn-primary" style={{ padding: '12px', marginTop: '8px' }} disabled={isLoading}>
            {isLoading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '20px', fontSize: '0.85rem' }}>
          <Link href="/login" style={{ color: 'var(--primary)' }}>
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
