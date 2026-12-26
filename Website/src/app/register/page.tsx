'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BadgeCheck, Building2, IdCard, Lock, Mail, MapPin, Phone, User } from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { AuthShell, PasswordField, TextField, authStyles as s, fieldErrorsFrom } from '../../components/auth/AuthShell';
import { CodeRequest, EMAIL_CODE_COPY, EmailCodeField, useCooldown } from '../../components/auth/EmailCodeField';
import { ErrorBanner, SuccessBanner } from '../../components/ui/States';
import { friendlyError } from '../../utils/messages';
import type { User as SessionUser } from '../../types';

// Fleet owner self-registration. Administrators are provisioned, never registered.
type Form = {
  name: string;
  phone: string;
  email: string;
  password: string;
  cnicNumber: string;
  businessName: string;
  businessAddress: string;
};

const COPY = {
  EN: {
    panelTitle: 'Bring your fleet to SmartHaul',
    panelPoints: ['Register once', 'Our team checks your documents', 'Then bid on loads across Pakistan'],
    title: 'Register a fleet',
    lead: 'An administrator reviews your account before you can bid.',
    you: 'About you',
    business: 'Your business',
    signin: 'Sign-in details',
    name: 'Full name',
    phone: 'Contact number',
    phoneHint: 'For example 03001234567',
    cnic: 'CNIC number',
    cnicHint: 'Format XXXXX-XXXXXXX-X',
    businessName: 'Fleet or business name',
    businessAddress: 'Business address',
    email: 'Email',
    password: 'Password',
    passwordHint: 'At least 8 characters with upper case, lower case, a number and a symbol',
    show: 'Show password',
    hide: 'Hide password',
    submit: 'Create account',
    busy: 'Creating account…',
    have: 'Already registered?',
    signIn: 'Sign in',
    required: 'Please fill this in.',
    errorTitle: 'We couldn’t create your account',
    fixFields: 'Please correct the highlighted fields.',
    failed: 'Registration failed. Please try again.',
  },
  UR: {
    panelTitle: 'اپنا فلیٹ اسمارٹ ہال پر لائیں',
    panelPoints: ['ایک بار رجسٹر کریں', 'ہماری ٹیم آپ کے کاغذات چیک کرتی ہے', 'پھر پورے پاکستان میں لوڈز پر بولی لگائیں'],
    title: 'فلیٹ رجسٹر کریں',
    lead: 'بولی لگانے سے پہلے ایڈمنسٹریٹر آپ کے اکاؤنٹ کا جائزہ لیتا ہے۔',
    you: 'آپ کی معلومات',
    business: 'آپ کا کاروبار',
    signin: 'سائن اِن کی تفصیلات',
    name: 'پورا نام',
    phone: 'رابطہ نمبر',
    phoneHint: 'مثال کے طور پر 03001234567',
    cnic: 'شناختی کارڈ نمبر',
    cnicHint: 'فارمیٹ XXXXX-XXXXXXX-X',
    businessName: 'فلیٹ یا کاروبار کا نام',
    businessAddress: 'کاروبار کا پتہ',
    email: 'ای میل',
    password: 'پاس ورڈ',
    passwordHint: 'کم از کم 8 حروف، بڑا اور چھوٹا حرف، ایک ہندسہ اور ایک علامت',
    show: 'پاس ورڈ دکھائیں',
    hide: 'پاس ورڈ چھپائیں',
    submit: 'اکاؤنٹ بنائیں',
    busy: 'اکاؤنٹ بن رہا ہے…',
    have: 'پہلے سے رجسٹرڈ ہیں؟',
    signIn: 'سائن اِن',
    required: 'براہ کرم یہ پُر کریں۔',
    errorTitle: 'اکاؤنٹ نہیں بن سکا',
    fixFields: 'براہ کرم نشان زدہ خانے درست کریں۔',
    failed: 'رجسٹریشن ناکام۔ دوبارہ کوشش کریں۔',
  },
} as const;

export default function RegisterPage() {
  const { startSession } = useAuth();
  const { language } = useLanguage();
  const c = COPY[language === 'UR' ? 'UR' : 'EN'];
  const codeCopy = EMAIL_CODE_COPY[language === 'UR' ? 'UR' : 'EN'];
  const router = useRouter();

  const [form, setForm] = useState<Form>({
    name: '',
    phone: '',
    email: '',
    password: '',
    cnicNumber: '',
    businessName: '',
    businessAddress: '',
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [codeError, setCodeError] = useState<string>();
  const [notice, setNotice] = useState<string | null>(null);
  const [secondsLeft, startCooldown] = useCooldown();
  const [isLoading, setIsLoading] = useState(false);

  const set = (field: keyof Form) => (value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    // A code belongs to one address, so a changed address needs a new one
    if (field === 'email' && codeSent) {
      setCodeSent(false);
      setCode('');
      setCodeError(undefined);
      setNotice(null);
      startCooldown(0);
    }
  };

  const requestCode = async () => {
    const issued = await api.post<CodeRequest>('/auth/email-code', { email: form.email, role: 'FLEET_OWNER' });
    setCode('');
    setCodeSent(true);
    setNotice(issued?.sent === false ? codeCopy.alreadySent : codeCopy.sent);
    startCooldown(issued?.retryAfterSeconds ?? 60);
  };

  const submit = async (action: () => Promise<void>) => {
    setError(null);
    setCodeError(undefined);
    setNotice(null);
    setIsLoading(true);
    try {
      await action();
    } catch (err) {
      const perField = err instanceof ApiError ? fieldErrorsFrom(err.details) : {};
      if (err instanceof ApiError && (err.code === 'INVALID_CODE' || perField.emailCode)) {
        setCodeError(codeCopy.invalid);
      } else if (Object.keys(perField).length) {
        setFieldErrors(perField as Partial<Record<keyof Form, string>>);
        setError(c.fixFields);
      } else {
        setError(friendlyError(err, c.failed));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // All seven fields were already required; only empty ones are checked here, the server checks the rest.
    const empty: Partial<Record<keyof Form, string>> = {};
    (Object.keys(form) as (keyof Form)[]).forEach((k) => {
      if (!form[k].trim()) empty[k] = c.required;
    });
    if (Object.keys(empty).length) {
      setFieldErrors(empty);
      setError(c.fixFields);
      return;
    }

    if (codeSent && code.length !== 6) {
      setCodeError(codeCopy.invalid);
      return;
    }

    return submit(async () => {
      if (!codeSent) return requestCode();
      const { user } = await api.post<{ user: SessionUser }>('/auth/register', {
        emailCode: code,
        role: 'FLEET_OWNER',
        ...form,
        cnicNumber: form.cnicNumber || undefined,
        preferredLanguage: language,
      });
      startSession(user);
      router.push('/fleet/profile');
    });
  };

  const fe = fieldErrors;

  return (
    <AuthShell panelTitle={c.panelTitle} panelPoints={[...c.panelPoints]}>
      <div className={s.head}>
        <h1 className={s.title}>{c.title}</h1>
        <p className={s.lead}>{c.lead}</p>
      </div>

      <form className={s.form} onSubmit={handleSubmit} noValidate>
        <fieldset className={s.group} style={{ border: 0 }}>
          <legend className={s.groupTitle} style={{ marginBottom: 14 }}>{c.you}</legend>
          <TextField label={c.name} icon={User} value={form.name} onChange={set('name')} autoComplete="name" error={fe.name} />
          <div className={s.row2}>
            <TextField label={c.phone} icon={Phone} value={form.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" hint={c.phoneHint} error={fe.phone} />
            <TextField label={c.cnic} icon={IdCard} value={form.cnicNumber} onChange={set('cnicNumber')} inputMode="numeric" dir="ltr" hint={c.cnicHint} error={fe.cnicNumber} />
          </div>
        </fieldset>

        <fieldset className={s.group} style={{ border: 0 }}>
          <legend className={s.groupTitle} style={{ marginBottom: 14 }}>{c.business}</legend>
          <TextField label={c.businessName} icon={Building2} value={form.businessName} onChange={set('businessName')} autoComplete="organization" error={fe.businessName} />
          <TextField label={c.businessAddress} icon={MapPin} value={form.businessAddress} onChange={set('businessAddress')} autoComplete="street-address" error={fe.businessAddress} />
        </fieldset>

        <fieldset className={s.group} style={{ border: 0 }}>
          <legend className={s.groupTitle} style={{ marginBottom: 14 }}>{c.signin}</legend>
          <TextField label={c.email} icon={Mail} value={form.email} onChange={set('email')} type="email" inputMode="email" autoComplete="email" dir="ltr" error={fe.email} />
          <PasswordField label={c.password} icon={Lock} value={form.password} onChange={set('password')} autoComplete="new-password" hint={c.passwordHint} showLabel={c.show} hideLabel={c.hide} error={fe.password} />
        </fieldset>

        {/* Beside the button: the form is long, so a message at the top would be off screen */}
        {error && <ErrorBanner title={c.errorTitle} message={error} />}
        {notice && <SuccessBanner message={notice} />}
        {codeSent && (
          <EmailCodeField
            value={code}
            onChange={(v) => { setCode(v); setCodeError(undefined); }}
            error={codeError}
            secondsLeft={secondsLeft}
            busy={isLoading}
            onResend={() => submit(requestCode)}
          />
        )}
        <button type="submit" className={`btn btn-primary ${s.submit}`} disabled={isLoading} aria-busy={isLoading}>
          {isLoading ? <span className="spinner" aria-hidden="true" /> : <BadgeCheck size={20} aria-hidden="true" />}
          <span>{isLoading ? c.busy : codeSent ? c.submit : codeCopy.send}</span>
        </button>
      </form>

      <p className={s.muted}>
        {c.have}{' '}
        <Link href="/login" className={s.link}>{c.signIn}</Link>
      </p>
    </AuthShell>
  );
}
