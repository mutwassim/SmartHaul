'use client';

import React from 'react';
import { Clock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/** Stands in for a page that is scheduled for FYP 3. */
export default function Fyp3Placeholder({ feature }: { feature: string }) {
  const { t } = useLanguage();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 className="page-title">{t(feature)}</h1>
        <p className="page-sub">{t('Will be covered in FYP 3')}</p>
      </div>

      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          padding: '64px 24px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '18px',
            background: 'var(--saffron-tint)',
            border: '1px solid var(--saffron)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--ink)',
          }}
        >
          <Clock size={32} aria-hidden="true" />
        </div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)' }}>{t(feature)}</h2>
        <p style={{ color: 'var(--text-body)', maxWidth: '420px' }}>{t('Will be covered in FYP 3')}</p>
      </div>
    </div>
  );
}
