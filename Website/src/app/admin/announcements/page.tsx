'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { api } from '@/services/api';
import DataTable, { Column } from '@/components/ui/DataTable';
import { friendlyError, humanise } from '../../../utils/messages';
import { ErrorBanner, SuccessBanner } from '../../../components/ui/States';
import { Megaphone, Send } from 'lucide-react';

interface AnnouncementLog {
  id: string;
  adminId: string;
  admin?: {
    name: string;
    email: string;
  };
  action: string;
  targetType: string;
  newState?: {
    title?: string;
    targetRole?: string;
    recipientCount?: number;
  };
  reason?: string;
  timestamp: string;
}

export default function AdminAnnouncementsPage() {
  const { t, isRTL } = useLanguage();
  const [title, setTitle] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [targetRole, setTargetRole] = useState<'ALL' | 'CARGO_OWNER' | 'DRIVER' | 'FLEET_OWNER'>('ALL');

  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [pastAnnouncements, setPastAnnouncements] = useState<AnnouncementLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchHistory = async () => {
    setLoadError(null);
    try {
      setHistoryLoading(true);
      const auditRes = await api.get<AnnouncementLog[]>('/admin/audit-logs');
      // Filter for announcement broadcasts
      const announcements = (auditRes || []).filter((l) => l.action === 'BROADCAST_ANNOUNCEMENT');
      setPastAnnouncements(announcements);
    } catch (err) {
      setLoadError(friendlyError(err, 'We couldn’t load this page. Please try again.'));
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);

      const res = await api.post<{ recipientCount: number }>('/admin/announcements', {
        title,
        message,
        targetRole,
      });

      setSuccessMsg(t(res.recipientCount === 1 ? 'Announcement sent to {0} person.' : 'Announcement sent to {0} people.', [res.recipientCount]));
      setTitle('');
      setMessage('');
      await fetchHistory();
    } catch (err) {
      setError(friendlyError(err, 'We couldn’t send the announcement. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const columns: Column<AnnouncementLog>[] = [
    {
      header: 'Announcement',
      accessor: (log) => log.newState?.title || '',
      render: (log) => (
        <div>
          <div className="cell-main">
            {log.newState?.title || t('Announcement')}
          </div>
          <div className="cell-sub">
            {log.reason || t('Platform announcement')}
          </div>
        </div>
      ),
      sortable: true,
    },
    {
      header: 'Audience',
      accessor: (log) => {
        const role = log.newState?.targetRole || 'ALL';
        return (
          <span className="tag tag-saffron">
            {role === 'ALL' ? t('Everyone') : t(`${humanise(role)}s`)}
          </span>
        );
      },
    },
    {
      header: 'Sent to',
      accessor: (log) => (
        <span className="num cell-main">
          {log.newState?.recipientCount || 0}{' '}{t('users')}
        </span>
      ),
    },
    {
      header: 'Sent by',
      accessor: (log) => (
        <div>
          <div className="cell-main">{log.admin?.name || t('Administrator')}</div>
          <div className="cell-sub">{log.admin?.email}</div>
        </div>
      ),
    },
    {
      header: 'Sent',
      accessor: (log) => log.timestamp,
      render: (log) => (
        <div className="num">
          {new Date(log.timestamp).toLocaleString()}
        </div>
      ),
      sortable: true,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {loadError && <ErrorBanner message={loadError} onRetry={() => { void fetchHistory(); }} />}
      {/* Header */}
      <div>
        <h1 className="page-title">
          {isRTL ? 'پلیٹ فارم اعلانات اور نشریات' : 'Announcements'}
        </h1>
        <p className="page-sub">
          {isRTL
            ? 'پلیٹ فارم کے تمام صارفین یا مخصوص کرداروں کو فوری اعلانات اور نوٹیفیکیشنز ارسال کریں'
            : 'Send a notice to everyone, or to one group. It arrives as a push notification and in the in-app inbox.'}
        </p>
      </div>

      {successMsg && <SuccessBanner message={successMsg} />}

      {/* Compose */}
      <section className="card panel">
        <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Megaphone size={22} aria-hidden="true" />
          {isRTL ? 'نیا اعلان تیار کریں' : 'Write an announcement'}
        </h2>

        <form onSubmit={handleBroadcast} className="form-stack">
          <div className="form-grid">
            <div>
              <label className="form-label" htmlFor="announcement-title">{isRTL ? 'اعلان کا عنوان' : 'Title'}</label>
              <input
                id="announcement-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('e.g. M-2 closed tonight because of fog')}
                className="form-input"
                required
              />
            </div>

            <div>
              <label className="form-label" htmlFor="target-role-audience">{isRTL ? 'مطلوبہ سامعین / کردار' : 'Who should get it?'}</label>
              <select
                id="target-role-audience"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value as any)}
                className="form-select"
              >
                <option value="ALL">{t('Everyone')}</option>
                <option value="CARGO_OWNER">{t('Cargo owners only')}</option>
                <option value="DRIVER">{t('Drivers only')}</option>
                <option value="FLEET_OWNER">{t('Fleet owners only')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="announcement-message-body">{isRTL ? 'اعلان کا پیغام / تفصیل' : 'Message'}</label>
            <textarea
              id="announcement-message-body"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('Say what is happening, when, and what people should do.')}
              className="form-textarea"
              required
            />
          </div>

          {error && <p className="field-error" role="alert">{t(error)}</p>}

          <div className="modal-actions">
            <button
              type="submit"
              disabled={loading} aria-busy={loading}
              className="btn btn-primary"
            >
              {!loading && <Send size={18} aria-hidden="true" />}
              {loading ? t('Sending…') : t('Send announcement')}
            </button>
          </div>
        </form>
      </section>

      {/* Broadcast Audit History */}
      <DataTable
        title={isRTL ? 'ماضی کے اعلانات کا ریکارڈ' : 'Sent announcements'}
        data={pastAnnouncements}
        columns={columns}
        keyExtractor={(l) => l.id}
        loading={historyLoading}
        searchable={true}
        searchPlaceholder={t('Search past announcements')}
        emptyMessage={t('No announcements sent yet.')}
        emptyImage="/images/empty-notifications.png"
      />
    </div>
  );
}
