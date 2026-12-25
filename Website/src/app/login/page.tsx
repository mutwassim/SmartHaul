'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Briefcase, Lock, Mail, Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserRole } from '../../types';
import { AuthShell, PasswordField, TextField, authStyles as s } from '../../components/auth/AuthShell';
import { ErrorBanner } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';

const COPY = {
  EN: {
    panelTitle: 'Run your fleet from one screen',
    panelPoints: ['Bid on loads that match your trucks', 'Assign drivers and vehicles', 'See every truck on the map'],
    title: 'Sign in',
    lead: 'Choose your portal, then enter your account details.',
    portal: 'Portal',
    fleet: 'Fleet owner',
    admin: 'Administrator',
    identifier: 'Email or contact number',
    password: 'Password',
    show: 'Show password',
    hide: 'Hide password',
    submit: 'Sign in',
    busy: 'Signing in…',
    forgot: 'Forgot password?',
    register: 'Register a fleet',
    required: 'Please fill this in.',
    errorTitle: 'We couldn’t sign you in',
    failed: 'Sign in failed. Check your details and the portal you chose.',
  },
  UR: {
    panelTitle: 'اپنا فلیٹ ایک اسکرین سے چلائیں',
    panelPoints: ['اپنے ٹرکوں کے مطابق لوڈز پر بولی', 'ڈرائیور اور گاڑیاں تفویض کریں', 'ہر ٹرک نقشے پر دیکھیں'],
    title: 'سائن اِن',
    lead: 'اپنا پورٹل منتخب کریں، پھر اپنے اکاؤنٹ کی تفصیلات درج کریں۔',
    portal: 'پورٹل',
    fleet: 'فلیٹ مالک',
    admin: 'ایڈمنسٹریٹر',
    identifier: 'ای میل یا رابطہ نمبر',
    password: 'پاس ورڈ',
    show: 'پاس ورڈ دکھائیں',
    hide: 'پاس ورڈ چھپائیں',
    submit: 'سائن اِن',
    busy: 'سائن اِن ہو رہا ہے…',
    forgot: 'پاس ورڈ بھول گئے؟',
    register: 'فلیٹ رجسٹر کریں',
    required: 'براہ کرم یہ پُر کریں۔',
    errorTitle: 'سائن اِن نہیں ہو سکا',
    failed: 'سائن اِن ناکام۔ اپنی تفصیلات اور منتخب پورٹل چیک کریں۔',
  },
} as const;

export default function LoginPage() {
  const { login } = useAuth();
  const { language } = useLanguage();
  const c = COPY[language === 'UR' ? 'UR' : 'EN'];
  const router = useRouter();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('ADMIN');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<{ identifier?: boolean; password?: boolean }>({});
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const gaps = { identifier: !identifier.trim(), password: !password };
    setMissing(gaps);
    if (gaps.identifier || gaps.password) return;
    setError(null);
    setIsLoading(true);

    try {
      await login(identifier, password, role);
      if (role === 'ADMIN') {
        router.push('/admin/verifications');
      } else if (role === 'FLEET_OWNER') {
        router.push('/fleet/profile');
      } else {
        router.push('/');
      }
    } catch (err) {
      setError(friendlyError(err, c.failed));
    } finally {
      setIsLoading(false);
    }
  };

  const selectRole = (selectedRole: UserRole) => {
    setRole(selectedRole);
    setError(null);
  };

  const portals: { value: UserRole; label: string; icon: React.ElementType }[] = [
    { value: 'FLEET_OWNER', label: c.fleet, icon: Briefcase },
    { value: 'ADMIN', label: c.admin, icon: Shield },
  ];

  return (
    <AuthShell panelTitle={c.panelTitle} panelPoints={[...c.panelPoints]}>
      <div className={s.head}>
        <h1 className={s.title}>{c.title}</h1>
        <p className={s.lead}>{c.lead}</p>
      </div>

      <form className={s.form} onSubmit={handleSubmit} noValidate>
        <div>
          <span className="form-label" id="portal-label">{c.portal}</span>
          <div className={s.segment} role="radiogroup" aria-labelledby="portal-label">
            {portals.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={role === value}
                className={s.segBtn}
                onClick={() => selectRole(value)}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorBanner title={c.errorTitle} message={error} />}

        <TextField
          label={c.identifier}
          icon={Mail}
          value={identifier}
          onChange={(v) => { setIdentifier(v); setMissing((m) => ({ ...m, identifier: false })); }}
          autoComplete="username"
          dir="ltr"
          error={missing.identifier ? c.required : undefined}
        />
        <PasswordField
          label={c.password}
          icon={Lock}
          value={password}
          onChange={(v) => { setPassword(v); setMissing((m) => ({ ...m, password: false })); }}
          autoComplete="current-password"
          showLabel={c.show}
          hideLabel={c.hide}
          error={missing.password ? c.required : undefined}
        />

        <button type="submit" className={`btn btn-primary ${s.submit}`} disabled={isLoading} aria-busy={isLoading}>
          {isLoading ? <span className="spinner" aria-hidden="true" /> : null}
          <span>{isLoading ? c.busy : c.submit}</span>
          {!isLoading && <ArrowRight size={20} aria-hidden="true" />}
        </button>
      </form>

      <div className={s.links}>
        <Link href="/forgot-password" className={s.link}>{c.forgot}</Link>
        <Link href="/register" className={s.link}>{c.register}</Link>
      </div>
    </AuthShell>
  );
}
