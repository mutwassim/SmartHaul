'use client';

import React, { useEffect, useState } from 'react';
import { api } from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { VerificationDocument } from '../../../types';

// Fleet profile and verification documents (FR-FO-2, FR-SV-8, FR-SV-10)
const DOCUMENT_TYPES = [
  { value: 'CNIC_FRONT', label: 'CNIC (front)' },
  { value: 'CNIC_BACK', label: 'CNIC (back)' },
  { value: 'BUSINESS_REGISTRATION', label: 'Business registration' },
];

export default function FleetProfilePage() {
  const { user, refreshProfile } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [businessName, setBusinessName] = useState(user?.businessName || '');
  const [businessAddress, setBusinessAddress] = useState(user?.businessAddress || '');
  const [serviceArea, setServiceArea] = useState((user?.serviceArea || []).join(', '));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [documents, setDocuments] = useState<VerificationDocument[]>([]);
  const [documentType, setDocumentType] = useState(DOCUMENT_TYPES[0].value);
  const [expiryDate, setExpiryDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const loadDocuments = async () => {
    try {
      setDocuments((await api.get<VerificationDocument[]>('/users/me/documents')) || []);
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || 'Could not load documents' });
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      await api.put('/users/me', {
        name,
        phone,
        businessName,
        businessAddress,
        serviceArea: serviceArea
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      });
      await refreshProfile();
      setMessage({ ok: true, text: 'Profile saved.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || 'Could not save profile' });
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
      setExpiryDate('');
      await loadDocuments();
      setMessage({ ok: true, text: 'Document uploaded for verification.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || 'Upload failed' });
    } finally {
      setIsUploading(false);
    }
  };

  const label = { display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '760px' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.02em' }}>Fleet Profile (FR-FO-2)</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          Account status: {user && <StatusBadge status={user.accountStatus} size="sm" />}
        </p>
        {user && user.accountStatus === 'PENDING' && (
          <p style={{ color: 'var(--accent-amber)', fontSize: '0.85rem', marginTop: '8px' }}>
            Upload your documents below. You can register vehicles and bid once an administrator verifies the account (FR-FO-1).
          </p>
        )}
      </div>

      {message && (
        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.85rem',
            backgroundColor: message.ok ? 'var(--accent-emerald-bg)' : 'var(--accent-rose-bg)',
            color: message.ok ? 'var(--accent-emerald)' : 'var(--accent-rose)',
          }}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSave} className="glass-card" style={{ padding: '24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <div>
          <label style={label}>Name</label>
          <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label style={label}>Contact Number</label>
          <input className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </div>
        <div>
          <label style={label}>Fleet / Business Name</label>
          <input className="form-input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        </div>
        <div>
          <label style={label}>Business Address</label>
          <input className="form-input" value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <label style={label}>Service Area (cities, comma separated)</label>
          <input className="form-input" value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} />
        </div>
        <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>
            Save Profile
          </button>
        </div>
      </form>

      <div className="glass-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Verification Documents (FR-SV-8)</h2>

        {documents.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No documents uploaded yet.</p>
        ) : (
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {documents.map((d) => (
              <li key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span>{d.documentType.replace(/_/g, ' ')}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {d.verificationStatus === 'REJECTED' && d.rejectionReason && (
                    <span style={{ color: 'var(--accent-rose)' }}>{d.rejectionReason}</span>
                  )}
                  <StatusBadge status={d.verificationStatus} size="sm" />
                </span>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleUpload} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
          <div>
            <label style={label}>Document Type</label>
            <select className="form-select" value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
              {DOCUMENT_TYPES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={label}>Expiry Date (if any)</label>
            <input className="form-input" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={label}>File (JPG or PNG, up to the size limit)</label>
            <input type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={!file || isUploading}>
              Upload Document
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
