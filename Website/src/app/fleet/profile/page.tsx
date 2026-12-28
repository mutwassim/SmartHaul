'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { api, assetUrl } from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { ErrorBanner, SuccessBanner } from '../../../components/ui/States';
import { ShieldAlert } from 'lucide-react';
import { VerificationDocument } from '../../../types';
import { friendlyError, humanise } from '../../../utils/messages';

// Fleet profile and verification documents (FR-FO-2, FR-SV-8, FR-SV-10)
const DOCUMENT_TYPES = [
  { value: 'CNIC_FRONT', label: 'CNIC (front)' },
  { value: 'CNIC_BACK', label: 'CNIC (back)' },
  { value: 'BUSINESS_REGISTRATION', label: 'Business registration' },
  { value: 'VEHICLE_REGISTRATION', label: 'Vehicle registration' },
];

export default function FleetProfilePage() {
  const { t } = useLanguage();
  const { user, refreshProfile } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [businessName, setBusinessName] = useState(user?.businessName || '');
  const [businessAddress, setBusinessAddress] = useState(user?.businessAddress || '');
  const [serviceArea, setServiceArea] = useState((user?.serviceArea || []).join(', '));
  const [isFleetAvailable, setIsFleetAvailable] = useState(user?.isFleetAvailable !== false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [documents, setDocuments] = useState<(VerificationDocument & {viewUrl?: string})[]>([]);
  const [documentType, setDocumentType] = useState(DOCUMENT_TYPES[0].value);
  const [expiryDate, setExpiryDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const loadDocuments = async () => {
    try {
      setDocuments((await api.get<VerificationDocument[]>('/users/me/documents')) || []);
    } catch (err) {
      setMessage({ ok: false, text: friendlyError(err, 'Could not load documents') });
    }
  };

  useEffect(() => {
    const initial = window.setTimeout(() => {
      loadDocuments();
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      await api.put('/users/me', {
        name,
        phone, currentPassword,
        businessName,
        businessAddress,
        isFleetAvailable,
        serviceArea: serviceArea
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      });
      setCurrentPassword('');
      await refreshProfile();
      setMessage({ ok: true, text: 'Profile saved.' });
    } catch (err) {
      setMessage({ ok: false, text: friendlyError(err, 'Could not save profile') });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setIsUploading(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append('document', file);
      form.append('documentType', documentType);
      if (expiryDate) form.append('expiryDate', expiryDate);
      await api.upload('/users/me/documents', form);
      setFile(null);
      const picker = document.getElementById('file') as HTMLInputElement | null;
      if (picker) picker.value = '';
      setExpiryDate('');
      await loadDocuments();
      setMessage({ ok: true, text: 'Document uploaded for verification.' });
    } catch (err) {
      setMessage({ ok: false, text: friendlyError(err, 'Upload failed') });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '860px' }}>
      <div>
        <h1 className="page-title">{t('Fleet profile')}</h1>
        <p className="page-sub">
          {t('Your contact details and the documents we check before you can bid.')}
        </p>
        {user && <StatusBadge status={user.accountStatus} />}
      </div>

      {user && user.accountStatus === 'PENDING' && (
        <div className="note note-amber">
          <ShieldAlert size={22} aria-hidden="true" />
          <span>{t('Upload your documents below. You can register vehicles and bid once an administrator verifies the account.')}</span>
        </div>
      )}

      {message && (message.ok ? <SuccessBanner message={message.text} /> : <ErrorBanner message={message.text} />)}

      <form onSubmit={handleSave} className="card panel">
        <h2 className="section-title">{t('Contact and business details')}</h2>
        <div className="form-grid">
        <div>
          <label className="form-label" htmlFor="name">{t('Name')}</label>
          <input
            id="name" className="form-input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label className="form-label" htmlFor="contact-number">{t('Contact number')}</label>
          <input
            id="contact-number" className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          {phone !== user?.phone && <label>{t('Current password')}
            <input className="form-input" type="password" autoComplete="current-password" value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)} required />
          </label>}
        </div>
        <div>
          <label className="form-label" htmlFor="fleet-business-name">{t('Fleet or business name')}</label>
          <input
            id="fleet-business-name" className="form-input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        </div>
        <div>
          <label className="form-label" htmlFor="business-address">{t('Business address')}</label>
          <input
            id="business-address" className="form-input" value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} />
        </div>
        <div className="span-2">
          <label className="form-label" htmlFor="service-area">{t('Service area (cities, comma separated)')}</label>
          <input
            id="service-area" className="form-input" value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} />
        </div>
        <div className="span-2">
          <label className="form-label" htmlFor="fleet-availability">{t('Fleet availability')}</label>
          <select
            id="fleet-availability" className="form-select" value={isFleetAvailable ? 'yes' : 'no'}
            onChange={(e) => setIsFleetAvailable(e.target.value === 'yes')}>
            <option value="yes">{t('Available: all vehicles can be matched with loads')}</option>
            <option value="no">{t('Unavailable: no vehicle is matched with loads')}</option>
          </select>
        </div>
        </div>
        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={isSaving} aria-busy={isSaving}>
            {t('Save profile')}
          </button>
        </div>
      </form>

      <section className="card panel">
        <h2 className="section-title">{t('Verification documents')}</h2>

        {documents.length === 0 ? (
          <p className="quiet">{t('No documents uploaded yet.')}</p>
        ) : (
          <ul className="row-list">
            {documents.map((d) => (
              <li key={d.id} className="row-item">
                <span>
                  <strong>{t(humanise(d.documentType))}</strong>
                  {d.viewUrl && <a className="cell-sub" href={assetUrl(d.viewUrl)} target="_blank" rel="noreferrer">{t('View document')}</a>}
                  {d.verificationStatus === 'REJECTED' && d.rejectionReason && (
                    <span className="cell-sub" style={{ color: 'var(--error)' }}>{d.rejectionReason}</span>
                  )}
                </span>
                <StatusBadge status={d.verificationStatus} size="sm" />
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleUpload} className="form-grid section-block">
          <div>
            <label className="form-label" htmlFor="document-type">{t('Document type')}</label>
            <select
              id="document-type" className="form-select" value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
              {DOCUMENT_TYPES.map((d) => (
                <option key={d.value} value={d.value}>
                  {t(d.label)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="expiry-date">{t('Expiry date (if any)')}</label>
            <input
              id="expiry-date" className="form-input" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </div>
          <div className="span-2">
            <label className="form-label" htmlFor="file">{t('File (JPG or PNG, up to the size limit)')}</label>
            <input
              id="file" type="file" className="form-input" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <div className="span-2 modal-actions">
            <button type="submit" className="btn btn-primary" disabled={!file || isUploading} aria-busy={isUploading}>
              {t('Upload document')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
