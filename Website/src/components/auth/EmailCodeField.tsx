'use client';

import React, { useEffect, useState } from 'react';
import { KeyRound, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { TextField } from './AuthShell';

export const EMAIL_CODE_COPY = {
  EN: {
    code: 'Six-digit email code',
    send: 'Send email code',
    resend: 'Send a new code',
    resendIn: 'Send a new code in {0} s',
    sent: 'We sent a six-digit code to your email. Enter it below.',
    alreadySent: 'A code was sent moments ago. Enter that code, or ask for a new one when the timer ends.',
    invalid: 'This code is wrong or has expired. Check the latest email, or ask for a new code.',
  },
  UR: {
    code: 'چھ ہندسوں کا ای میل کوڈ',
    send: 'ای میل کوڈ بھیجیں',
    resend: 'نیا کوڈ بھیجیں',
    resendIn: 'نیا کوڈ {0} سیکنڈ بعد بھیجیں',
    sent: 'ہم نے آپ کی ای میل پر چھ ہندسوں کا کوڈ بھیج دیا ہے۔ اسے نیچے درج کریں۔',
    alreadySent: 'کوڈ ابھی بھیجا جا چکا ہے۔ وہی کوڈ درج کریں، یا وقت ختم ہونے پر نیا کوڈ منگوائیں۔',
    invalid: 'یہ کوڈ غلط ہے یا اس کی میعاد ختم ہو چکی ہے۔ تازہ ترین ای میل دیکھیں یا نیا کوڈ منگوائیں۔',
  },
} as const;

/** What the server says about a requested code. */
export type CodeRequest = { sent?: boolean; retryAfterSeconds?: number } | null | undefined;

/** Seconds left until another code can be requested. */
export function useCooldown(): [number, (seconds: number) => void] {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, setLeft];
}

/** Asks for another code; stays disabled until the server will send one. */
export const ResendCodeButton: React.FC<{ secondsLeft: number; busy: boolean; onResend: () => void }> = ({ secondsLeft, busy, onResend }) => {
  const { language } = useLanguage();
  const c = EMAIL_CODE_COPY[language === 'UR' ? 'UR' : 'EN'];
  return (
    <button type="button" className="btn btn-secondary" disabled={busy || secondsLeft > 0} onClick={onResend}>
      <RefreshCw size={18} aria-hidden="true" />
      {secondsLeft > 0 ? c.resendIn.replace('{0}', String(secondsLeft)) : c.resend}
    </button>
  );
};

/** The emailed code with its resend button, shared by registration and sign in. */
export const EmailCodeField: React.FC<{
  value: string;
  onChange: (value: string) => void;
  error?: string;
  secondsLeft: number;
  busy: boolean;
  onResend: () => void;
}> = ({ value, onChange, error, ...resend }) => {
  const { language } = useLanguage();
  const c = EMAIL_CODE_COPY[language === 'UR' ? 'UR' : 'EN'];
  return (
    <div style={{ display: 'grid', gap: 12, justifyItems: 'start' }}>
      <div style={{ width: '100%' }}>
        <TextField
          label={c.code}
          icon={KeyRound}
          value={value}
          onChange={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          inputMode="numeric"
          dir="ltr"
          error={error}
        />
      </div>
      <ResendCodeButton {...resend} />
    </div>
  );
};
