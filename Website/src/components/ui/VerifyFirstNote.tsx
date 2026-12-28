'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/** Shown to a fleet owner whose account is not verified: vehicles, drivers and bids stay closed until then (FR-FO-1). */
export function VerifyFirstNote() {
  const { t } = useLanguage();
  return (
    <p className="note note-amber">
      <ShieldAlert size={20} aria-hidden="true" />
      <span>
        {t('Your account is not verified yet. You can register vehicles, invite drivers and bid once an administrator approves your documents.')}{' '}
        <Link href="/fleet/profile"><strong>{t('Open profile and documents')}</strong></Link>
      </span>
    </p>
  );
}
