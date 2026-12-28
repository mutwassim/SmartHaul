'use client';

import React, { useEffect, useState } from 'react';
import { KeyRound, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { TextField } from './AuthShell';
import { EMAIL_CODE_COPY } from '../../locales/emailCode';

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
