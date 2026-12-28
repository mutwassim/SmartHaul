'use client';

import React, { useCallback, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { api } from '../../services/api';
import { Notification } from '../../types';
import { Globe, Bell, LogOut, Check, BellOff } from 'lucide-react';
import { Logo } from '../ui/Logo';

const NOTICES_PER_PAGE = 20;
const MAX_NOTICES = 100; // the server's largest page

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const router = useRouter();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [noticeLimit, setNoticeLimit] = useState(NOTICES_PER_PAGE);

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await api.get<{ unreadCount: number; notifications: Notification[] }>(`/notifications?limit=${noticeLimit}`);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore in background
    }
  }, [noticeLimit]);

  useEffect(() => {
    if (user) {
      const initial = setTimeout(fetchNotifications, 0);
      const interval = setInterval(fetchNotifications, 30000);
      return () => { clearTimeout(initial); clearInterval(interval); };
    }
  }, [user, fetchNotifications]);

  // Opening a notice marks it read (FR-NC-13)
  const handleOpenNotice = async (notice: Notification) => {
    if (notice.isRead) return;
    try {
      await api.put(`/notifications/${notice.id}/read`);
      setUnreadCount((count) => Math.max(0, count - 1));
      setNotifications((prev) => prev.map((n) => (n.id === notice.id ? { ...n, isRead: true } : n)));
    } catch {
      // stays unread; the next click tries again
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part.charAt(0))
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '';

  const roleLabel = user ? ({ ADMIN: 'Admin', FLEET_OWNER: 'Fleet owner', DRIVER: 'Driver', CARGO_OWNER: 'Cargo owner' } as Record<string, string>)[user.role] ?? '' : '';

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" aria-label={t('SmartHaul home')} style={{ color: 'var(--ink)' }}>
          <Logo size={36} />
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Language switch (OE-10, UI-7) */}
          <button
            type="button"
            className="btn btn-secondary lang-switch"
            style={{ minHeight: '44px', padding: '0 14px', background: 'var(--card)' }}
            onClick={() => setLanguage(language === 'EN' ? 'UR' : 'EN')}
            aria-label={language === 'EN' ? 'Switch to Urdu' : 'Switch to English'}
          >
            <Globe size={18} aria-hidden="true" />
            <span>{language === 'EN' ? 'اردو' : 'English'}</span>
          </button>

          {user ? (
            <>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  aria-label={unreadCount > 0 ? t('Notifications, {0} unread', [unreadCount]) : t('Notifications')}
                  aria-expanded={showNotifications}
                  onClick={() => setShowNotifications(!showNotifications)}
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    background: 'var(--card)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                  }}
                >
                  <Bell size={20} aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: '4px',
                        right: '2px',
                        minWidth: '20px',
                        height: '20px',
                        padding: '0 5px',
                        borderRadius: '999px',
                        background: 'var(--tone-red-fg)',
                        color: '#ffffff',
                        fontSize: '0.8125rem',
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '2px solid var(--page)',
                      }}
                    >
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="popover" role="dialog" aria-label={t('Notifications')}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '10px',
                      }}
                    >
                      <span style={{ fontWeight: 800, fontSize: '1.0625rem' }}>{t('Notifications')}</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.875rem', fontWeight: 700, minHeight: '36px' }}
                        >
                          <Check size={16} aria-hidden="true" />
                          {t('Mark all read')}
                        </button>
                      )}
                    </div>

                    {notifications.length === 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '24px 0', color: 'var(--text-body)' }}>
                        <BellOff size={24} aria-hidden="true" />
                        <p style={{ fontSize: '0.9375rem' }}>{t('You have no notifications yet.')}</p>
                      </div>
                    ) : (
                      <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {notifications.map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => { void handleOpenNotice(n); }}
                              style={{
                                display: 'block',
                                width: '100%',
                                textAlign: 'start',
                                padding: '12px',
                                border: 0,
                                borderRadius: '14px',
                                color: 'inherit',
                                cursor: n.isRead ? 'default' : 'pointer',
                                background: n.isRead ? 'transparent' : 'var(--saffron-tint)',
                                fontFamily: 'inherit',
                                fontSize: '0.9375rem',
                              }}
                            >
                              <strong style={{ display: 'block', marginBottom: '2px' }}>{n.title}</strong>
                              {!n.isRead && <span className="sr-only">{t('Unread')}</span>}
                              <span style={{ display: 'block', color: 'var(--text-body)' }}>{n.message}</span>
                              <span style={{ fontSize: '0.8125rem', color: 'var(--text-meta)', marginTop: '4px', display: 'block' }}>
                                {new Date(n.createdAt).toLocaleString()}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {notifications.length >= noticeLimit && noticeLimit < MAX_NOTICES && (
                      <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }}
                        onClick={() => setNoticeLimit(Math.min(MAX_NOTICES, noticeLimit + NOTICES_PER_PAGE))}>
                        {t('Show older')}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  aria-hidden="true"
                  className="hide-on-phone"
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: 'var(--saffron)',
                    color: 'var(--ink)',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {initials}
                </span>
                <span className="hide-on-phone" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{user.name}</span>
                  <span style={{ fontSize: '0.8125rem', color: 'var(--text-meta)' }}>{t(roleLabel)}</span>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '44px', width: '44px', padding: 0, background: 'var(--card)' }}
                  onClick={handleLogout}
                  aria-label={t('Sign out')}
                >
                  <LogOut size={18} aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <Link href="/login" className="btn btn-dark" style={{ minHeight: '44px', borderRadius: '999px' }}>
              {t('login')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};
