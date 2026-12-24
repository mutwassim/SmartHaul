'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, Lock, Mail, ShieldQuestion } from 'lucide-react';
import { api } from '../../services/api';
import { UserRole } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { AuthShell, PasswordField, TextField, authStyles as s } from '../../components/auth/AuthShell';
import { ErrorBanner, SuccessBanner } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';

// Administrator-assisted recovery: the user asks, an administrator checks identity and issues a token,
// the user sets a new password with it. Nothing is emailed or texted.
const COPY = {
  EN: {
    panelTitle: 'Locked out? We’ll help you back in',
    panelPoints: ['Ask for a reset here', 'Our team confirms it’s really you', 'Set a new password with your token'],
    title: 'Recover password',
    step1: 'Request',
    step2: 'New password',
    requestLead: 'Tell us which account it is. An administrator will check your identity and give you a reset token.',
    resetLead: 'Enter the reset token from the administrator and choose a new password.',
    note: 'Nothing is sent by email or text. The token comes from SmartHaul support after they confirm who you are.',
    identifier: 'Email or contact number',
    accountType: 'Account type',
    fleetOwner: 'Fleet owner',
    request: 'Request recovery',
    haveToken: 'I already have a token',
    token: 'Reset token',
    newPassword: 'New password',
    passwordHint: 'At least 8 characters with upper case, lower case, a number and a symbol',
    show: 'Show password',
    hide: 'Hide password',
    reset: 'Set new password',
    busy: 'Please wait…',
    back: 'Back to sign in',
    required: 'Please fill this in.',
    requested: 'Request recorded. An administrator will verify your identity and give you a reset token.',
    done: 'Password changed. You can now sign in.',
    errorTitle: 'That didn’t work',
    failed: 'Request failed. Please try again.',
  },
  UR: {
    panelTitle: 'لاگ اِن نہیں ہو رہا؟ ہم مدد کریں گے',
    panelPoints: ['یہاں ری سیٹ کی درخواست دیں', 'ہماری ٹیم آپ کی شناخت کی تصدیق کرتی ہے', 'ٹوکن سے نیا پاس ورڈ بنائیں'],
    title: 'پاس ورڈ کی بحالی',
    step1: 'درخواست',
    step2: 'نیا پاس ورڈ',
    requestLead: 'بتائیں کون سا اکاؤنٹ ہے۔ ایڈمنسٹریٹر آپ کی شناخت چیک کر کے ری سیٹ ٹوکن دے گا۔',
    resetLead: 'ایڈمنسٹریٹر کا دیا ہوا ٹوکن درج کریں اور نیا پاس ورڈ منتخب کریں۔',
    note: 'ای میل یا ایس ایم ایس سے کچھ نہیں بھیجا جاتا۔ شناخت کی تصدیق کے بعد ٹوکن اسمارٹ ہال سپورٹ دیتا ہے۔',
    identifier: 'ای میل یا رابطہ نمبر',
    accountType: 'اکاؤنٹ کی قسم',
    fleetOwner: 'فلیٹ مالک',
    request: 'بحالی کی درخواست',
    haveToken: 'میرے پاس ٹوکن ہے',
    token: 'ری سیٹ ٹوکن',
    newPassword: 'نیا پاس ورڈ',
    passwordHint: 'کم از کم 8 حروف، بڑا اور چھوٹا حرف، ایک ہندسہ اور ایک علامت',
    show: 'پاس ورڈ دکھائیں',
    hide: 'پاس ورڈ چھپائیں',
    reset: 'نیا پاس ورڈ محفوظ کریں',
    busy: 'براہ کرم انتظار کریں…',
    back: 'سائن اِن پر واپس',
    required: 'براہ کرم یہ پُر کریں۔',
    requested: 'درخواست درج ہو گئی۔ ایڈمنسٹریٹر شناخت کی تصدیق کر کے آپ کو ری سیٹ ٹوکن دے گا۔',
    done: 'پاس ورڈ تبدیل ہو گیا۔ اب آپ سائن اِن کر سکتے ہیں۔',
    errorTitle: 'یہ کام نہیں ہوا',
    failed: 'درخواست ناکام۔ دوبارہ کوشش کریں۔',
  },
} as const;

export default function ForgotPasswordPage() {
  const { language } = useLanguage();
  const c = COPY[language === 'UR' ? 'UR' : 'EN'];
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<UserRole>('FLEET_OWNER');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (action: () => Promise<void>) => {
    setError(null);
    setMessage(null);
    setIsLoading(true);
    try {
      await action();
    } catch (err) {
      setError(friendlyError(err, c.failed));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) { setMissing({ identifier: true }); return; }
    return submit(async () => {
      await api.post('/auth/password-recovery/request', { identifier, role });
      setMessage(c.requested);
      setStep('reset');
    });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    const gaps = { token: !token.trim(), newPassword: !newPassword };
    setMissing(gaps);
    if (gaps.token || gaps.newPassword) return;
    return submit(async () => {
      await api.post('/auth/password-recovery/reset', { token, newPassword });
      setMessage(c.done);
      setToken('');
      setNewPassword('');
    });
  };

  const onRequest = step === 'request';

  return (
    <AuthShell panelTitle={c.panelTitle} panelPoints={[...c.panelPoints]}>
      <div className={s.head}>
        <div className={s.steps} aria-label={`${onRequest ? 1 : 2} / 2`}>
          <span className={`${s.stepDot} ${s.stepOn}`}>1</span>
          <span>{c.step1}</span>
          <span className={s.stepLine} aria-hidden="true" />
          <span className={`${s.stepDot} ${onRequest ? '' : s.stepOn}`}>2</span>
          <span>{c.step2}</span>
        </div>
        <h1 className={s.title}>{c.title}</h1>
        <p className={s.lead}>{onRequest ? c.requestLead : c.resetLead}</p>
      </div>

      {error && <ErrorBanner title={c.errorTitle} message={error} />}
      {message && <SuccessBanner message={message} />}

      {onRequest ? (
        <form className={s.form} onSubmit={handleRequest} noValidate>
          <TextField
            label={c.identifier}
            icon={Mail}
            value={identifier}
            onChange={(v) => { setIdentifier(v); setMissing({}); }}
            autoComplete="username"
            dir="ltr"
            error={missing.identifier ? c.required : undefined}
          />
          <div>
            <label htmlFor="account-type" className="form-label">{c.accountType}</label>
            <select id="account-type" className="form-select" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              <option value="FLEET_OWNER">{c.fleetOwner}</option>
            </select>
          </div>
          <div className={s.note}>
            <ShieldQuestion size={22} aria-hidden="true" style={{ flex: 'none' }} />
            <span>{c.note}</span>
          </div>
          <button type="submit" className={`btn btn-primary ${s.submit}`} disabled={isLoading} aria-busy={isLoading}>
            {isLoading && <span className="spinner" aria-hidden="true" />}
            {isLoading ? c.busy : c.request}
          </button>
          <button type="button" className="btn btn-secondary" style={{ minHeight: 52 }} onClick={() => { setStep('reset'); setError(null); setMessage(null); setMissing({}); }}>
            <KeyRound size={18} aria-hidden="true" />
            {c.haveToken}
          </button>
        </form>
      ) : (
        <form className={s.form} onSubmit={handleReset} noValidate>
          <TextField
            label={c.token}
            icon={KeyRound}
            value={token}
            onChange={(v) => { setToken(v); setMissing((m) => ({ ...m, token: false })); }}
            autoComplete="one-time-code"
            dir="ltr"
            error={missing.token ? c.required : undefined}
          />
          <PasswordField
            label={c.newPassword}
            icon={Lock}
            value={newPassword}
            onChange={(v) => { setNewPassword(v); setMissing((m) => ({ ...m, newPassword: false })); }}
            autoComplete="new-password"
            hint={c.passwordHint}
            showLabel={c.show}
            hideLabel={c.hide}
            error={missing.newPassword ? c.required : undefined}
          />
          <button type="submit" className={`btn btn-primary ${s.submit}`} disabled={isLoading} aria-busy={isLoading}>
            {isLoading && <span className="spinner" aria-hidden="true" />}
            {isLoading ? c.busy : c.reset}
          </button>
        </form>
      )}

      <Link href="/login" className={s.link}>{c.back}</Link>
    </AuthShell>
  );
}
