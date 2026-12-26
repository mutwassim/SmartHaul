'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, Lock, Mail, ShieldQuestion } from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { UserRole } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { AuthShell, PasswordField, TextField, authStyles as s } from '../../components/auth/AuthShell';
import { CodeRequest, EMAIL_CODE_COPY, ResendCodeButton, useCooldown } from '../../components/auth/EmailCodeField';
import { ErrorBanner, SuccessBanner } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';

const COPY = {
  EN: {
    panelTitle: 'Locked out? We’ll help you back in',
    panelPoints: ["Send email code",'We email a six-digit code to the address on the account.',"Enter your email code and choose a new password."],
    title: 'Recover password',
    step1: 'Request',
    step2: 'New password',
    requestLead: 'We email a six-digit code to the address on the account.',
    resetLead: "Enter your email code and choose a new password.",
    note: 'We email a six-digit code to the address on the account.',
    identifier: 'Email or contact number',
    accountType: 'Account type',
    admin: 'Administrator',
    fleetOwner: 'Fleet owner',
    request: "Send email code",
    haveToken: "I have a code",
    changeAccount: 'Use a different email or account type',
    token: "Email code",
    newPassword: 'New password',
    passwordHint: 'At least 8 characters with upper case, lower case, a number and a symbol',
    show: 'Show password',
    hide: 'Hide password',
    reset: 'Set new password',
    busy: 'Please wait…',
    back: 'Back to sign in',
    required: 'Please fill this in.',
    requested: 'If an account matches these details, a six-digit code is on its way. Check your spam folder too.',
    done: 'Password changed. You can now sign in.',
    errorTitle: 'That didn’t work',
    failed: 'Request failed. Please try again.',
  },
  UR: {
    panelTitle: 'لاگ اِن نہیں ہو رہا؟ ہم مدد کریں گے',
    panelPoints: ["ای میل کوڈ بھیجیں",'ہم اکاؤنٹ کی ای میل پر چھ ہندسوں کا کوڈ بھیجتے ہیں۔',"کوڈ اور نیا پاس ورڈ درج کریں۔"],
    title: 'پاس ورڈ کی بحالی',
    step1: 'درخواست',
    step2: 'نیا پاس ورڈ',
    requestLead: 'ہم اکاؤنٹ کی ای میل پر چھ ہندسوں کا کوڈ بھیجتے ہیں۔',
    resetLead: "کوڈ اور نیا پاس ورڈ درج کریں۔",
    note: 'ہم اکاؤنٹ کی ای میل پر چھ ہندسوں کا کوڈ بھیجتے ہیں۔',
    identifier: 'ای میل یا رابطہ نمبر',
    accountType: 'اکاؤنٹ کی قسم',
    admin: 'ایڈمنسٹریٹر',
    fleetOwner: 'فلیٹ مالک',
    request: "ای میل کوڈ بھیجیں",
    haveToken: "کوڈ موجود ہے",
    changeAccount: 'دوسری ای میل یا اکاؤنٹ کی قسم استعمال کریں',
    token: "ای میل کوڈ",
    newPassword: 'نیا پاس ورڈ',
    passwordHint: 'کم از کم 8 حروف، بڑا اور چھوٹا حرف، ایک ہندسہ اور ایک علامت',
    show: 'پاس ورڈ دکھائیں',
    hide: 'پاس ورڈ چھپائیں',
    reset: 'نیا پاس ورڈ محفوظ کریں',
    busy: 'براہ کرم انتظار کریں…',
    back: 'سائن اِن پر واپس',
    required: 'براہ کرم یہ پُر کریں۔',
    requested: 'اگر ان تفصیلات کا اکاؤنٹ موجود ہے تو چھ ہندسوں کا کوڈ بھیج دیا گیا ہے۔ اسپام فولڈر بھی دیکھیں۔',
    done: 'پاس ورڈ تبدیل ہو گیا۔ اب آپ سائن اِن کر سکتے ہیں۔',
    errorTitle: 'یہ کام نہیں ہوا',
    failed: 'درخواست ناکام۔ دوبارہ کوشش کریں۔',
  },
} as const;

export default function ForgotPasswordPage() {
  const { language } = useLanguage();
  const c = COPY[language === 'UR' ? 'UR' : 'EN'];
  const codeCopy = EMAIL_CODE_COPY[language === 'UR' ? 'UR' : 'EN'];
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<UserRole>('FLEET_OWNER');
  const [token, setToken] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [secondsLeft, startCooldown] = useCooldown();

  const submit = async (action: () => Promise<void>) => {
    setError(null);
    setMessage(null);
    setIsLoading(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'INVALID_CODE' ? codeCopy.invalid : friendlyError(err, c.failed));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) { setMissing({ identifier: true }); return; }
    return submit(requestCode);
  };

  // The reply is the same whether or not the account exists
  const requestCode = async () => {
    const issued = await api.post<CodeRequest>('/auth/password-recovery/request', { identifier, role });
    setToken('');
    setMessage(c.requested);
    setStep('reset');
    startCooldown(issued?.retryAfterSeconds ?? 60);
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    const gaps = { token: !token.trim(), newPassword: !newPassword };
    setMissing(gaps);
    if (gaps.token || gaps.newPassword) return;
    if (confirmation !== newPassword) {
      setError(language === 'UR' ? 'پاس ورڈ ایک جیسے نہیں ہیں' : 'Passwords do not match.');
      return;
    }
    return submit(async () => {
      await api.post('/auth/password-recovery/reset', { token: token.trim(), newPassword, identifier, role });
      setMessage(c.done);
      setToken('');
      setNewPassword('');
      setConfirmation('');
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
              <option value="ADMIN">{c.admin}</option>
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
          <button type="button" className="btn btn-secondary" style={{ minHeight: 52 }} onClick={() => { if (!identifier.trim()) { setMissing({identifier:true}); return; } setStep('reset'); setError(null); setMessage(null); setMissing({}); }}>
            <KeyRound size={18} aria-hidden="true" />
            {c.haveToken}
          </button>
        </form>
      ) : (
        <form className={s.form} onSubmit={handleReset} noValidate>
          <ResendCodeButton secondsLeft={secondsLeft} busy={isLoading} onResend={() => submit(requestCode)} />
          <button type="button" className={s.link} style={{ background: 'none', border: 0, justifySelf: 'start', alignSelf: 'flex-start', cursor: 'pointer' }} onClick={() => { setStep('request'); setToken(''); setError(null); setMessage(null); startCooldown(0); }}>{c.changeAccount}</button>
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
          <PasswordField
            label={language === 'UR' ? 'پاس ورڈ کی تصدیق کریں' : 'Confirm password'}
            icon={Lock} value={confirmation} onChange={setConfirmation}
            autoComplete="new-password" showLabel={c.show} hideLabel={c.hide}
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
