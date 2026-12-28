'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useLanguage } from '../context/LanguageContext';

export default function NotFound() {
  const { t } = useLanguage();
  return (
    <div className="status-page">
      <Image src="/images/error-general.png" alt="" width={320} height={240} priority />
      <h1 className="page-title">{t('We can’t find that page')}</h1>
      <p className="page-sub">{t('The link may be old or mistyped. Head back home or sign in to your portal.')}</p>
      <div className="status-actions">
        <Link href="/" className="btn btn-primary">{t('Go to home')}</Link>
        <Link href="/login" className="btn btn-secondary">{t('Sign in')}</Link>
      </div>
    </div>
  );
}
