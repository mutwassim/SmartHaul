'use client';

import React, { useId, useState } from 'react';
import Image from 'next/image';
import { Check, Eye, EyeOff } from 'lucide-react';
import { Logo } from '../ui/Logo';
import { FieldError } from '../ui/States';
import styles from './auth.module.css';

export { styles as authStyles };

/** Two-column layout shared by sign in, registration and recovery: photo panel + form. */
export const AuthShell: React.FC<{
  panelTitle: string;
  panelPoints: string[];
  children: React.ReactNode;
}> = ({ panelTitle, panelPoints, children }) => (
  <div className={styles.shell}>
    <aside className={styles.panel}>
      <Image src="/images/auth-side.jpg" alt="" fill priority sizes="(max-width: 960px) 100vw, 60vw" className={styles.panelImage} />
      <div className={styles.panelShade} aria-hidden="true" />
      <div className={styles.panelTop}>
        <span style={{ color: '#fff' }}>
          <Logo size={40} />
        </span>
      </div>
      <div className={styles.panelBottom}>
        <p className={styles.panelTitle}>{panelTitle}</p>
        <ul className={styles.panelList}>
          {panelPoints.map((p) => (
            <li key={p}>
              <span className={styles.tick}>
                <Check size={16} aria-hidden="true" />
              </span>
              {p}
            </li>
          ))}
        </ul>
      </div>
    </aside>
    <div className={styles.formCol}>
      <div className={styles.card}>{children}</div>
    </div>
  </div>
);

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  icon?: React.ElementType;
  type?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  dir?: 'ltr' | 'rtl' | 'auto';
};

/** Labelled input with hint and the error shown right under it. */
export const TextField: React.FC<FieldProps> = ({ label, value, onChange, error, hint, icon: Icon, type = 'text', autoComplete, inputMode, dir }) => {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="form-label">{label}</label>
      <div className={styles.inputWrap}>
        {Icon && <Icon size={20} className={styles.inputIcon} aria-hidden="true" />}
        <input
          id={id}
          className={`form-input ${Icon ? styles.withIcon : ''}`}
          type={type}
          value={value}
          autoComplete={autoComplete}
          inputMode={inputMode}
          dir={dir}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {hint && !error && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
};

/** Password input with a show/hide button. */
export const PasswordField: React.FC<FieldProps & { showLabel: string; hideLabel: string }> = ({
  label, value, onChange, error, hint, icon: Icon, autoComplete, showLabel, hideLabel,
}) => {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="form-label">{label}</label>
      <div className={styles.inputWrap}>
        {Icon && <Icon size={20} className={styles.inputIcon} aria-hidden="true" />}
        <input
          id={id}
          className={`form-input ${Icon ? styles.withIcon : ''} ${styles.withToggle}`}
          type={visible ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          dir="ltr"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className={styles.toggle}
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {hint && !error && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
};

/** Maps a validation error's per-field reasons ({ field, message }[]) onto form keys. */
export function fieldErrorsFrom(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(details)) return out;
  for (const d of details) {
    if (d && typeof d === 'object' && 'field' in d && 'message' in d) {
      const key = String((d as { field: string }).field).split('.').pop() || '';
      if (key && !out[key]) out[key] = String((d as { message: string }).message);
    }
  }
  return out;
}
