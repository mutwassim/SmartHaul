'use client';

import Image from 'next/image';
import Link from 'next/link';
import { RotateCw } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="status-page" role="alert">
      <Image src="/images/offline.png" alt="" width={320} height={240} priority />
      <h1 className="page-title">{t('Something went wrong')}</h1>
      <p className="page-sub">{t('This page didn’t load properly. Check your connection and try again.')}</p>
      <div className="status-actions">
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          <RotateCw size={18} aria-hidden="true" />
          {t('Try again')}
        </button>
        <Link href="/" className="btn btn-secondary">{t('Go to home')}</Link>
      </div>
    </div>
  );
}
