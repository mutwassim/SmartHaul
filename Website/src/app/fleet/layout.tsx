'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { Sidebar } from '../../components/layout/Sidebar';

export default function FleetLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'FLEET_OWNER')) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading) {
    return (
      <div style={{ minHeight: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p role="status" style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-body)' }}>
          <span className="spinner" aria-hidden="true" />
          {t('Signing you in…')}
        </p>
      </div>
    );
  }

  if (!user || user.role !== 'FLEET_OWNER') return null;

  return (
    <div className="portal-shell">
      <Sidebar />
      <div className="portal-content">{children}</div>
    </div>
  );
}
