'use client';

import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Modal } from './Modal';
import { ZoomIn, ZoomOut, RotateCw, ExternalLink } from 'lucide-react';
import { VerificationDocument } from '../../types';
import { assetUrl } from '../../services/api';
import { humanise } from '../../utils/messages';
import { StatusBadge } from './StatusBadge';

interface DocumentViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: VerificationDocument | null;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  isOpen,
  onClose,
  document,
}) => {
  const { t } = useLanguage();
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  if (!document) return null;

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.25, 3));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.25, 0.5));
  const handleRotate = () => setRotation((r) => (r + 90) % 360);

  const signedPath = document.signedUrl || document.viewUrl || '';
  // Signed links are paths on the backend; resolve them against the configured API address (FR-AD-3)
  const fileUrl = signedPath ? assetUrl(signedPath) : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t(humanise(document.documentType))}
      maxWidth="800px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Controls Toolbar (UI-23) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary btn-sm btn-icon" aria-label={t('Zoom out')} onClick={handleZoomOut}>
              <ZoomOut size={18} aria-hidden="true" />
            </button>
            <span style={{ display: 'flex', alignItems: 'center', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button type="button" className="btn btn-secondary btn-sm btn-icon" aria-label={t('Zoom in')} onClick={handleZoomIn}>
              <ZoomIn size={18} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-secondary btn-sm btn-icon" aria-label={t('Rotate')} onClick={handleRotate}>
              <RotateCw size={18} aria-hidden="true" />
            </button>
          </div>

          {fileUrl && (
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <ExternalLink size={14} />
              <span>{t('Open in new tab')}</span>
            </a>
          )}
        </div>

        {/* Document Preview Pane with Zoom & Rotation */}
        <div
          style={{
            minHeight: '400px',
            maxHeight: '500px',
            background: 'var(--ink)',
            borderRadius: '18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
            padding: '16px',
          }}
        >
          {fileUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={fileUrl}
              alt={t(humanise(document.documentType))}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 0.2s ease',
                maxWidth: '100%',
                maxHeight: '450px',
                objectFit: 'contain',
              }}
              onError={(e) => {
                // Fallback placeholder if image not found
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div style={{ color: '#ffffff' }}>{t('No preview available')}</div>
          )}
        </div>

        {/* Document details */}
        <dl className="facts">
          <div>
            <dt>{t('Status')}</dt>
            <dd><StatusBadge status={document.verificationStatus} size="sm" /></dd>
          </div>
          <div>
            <dt>{t('Expiry date')}</dt>
            <dd>{document.expiryDate ? new Date(document.expiryDate).toLocaleDateString() : t('Not given')}</dd>
          </div>
          <div>
            <dt>{t('Uploaded')}</dt>
            <dd>{new Date((document as typeof document & { uploadedAt?: string }).uploadedAt ?? document.createdAt).toLocaleDateString()}</dd>
          </div>
        </dl>
      </div>
    </Modal>
  );
};

export default DocumentViewerModal;
