'use client';

import React, { useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = '560px',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const { t } = useLanguage();
  const titleId = React.useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // Move keyboard focus into the dialog, stop the page behind it scrolling, and hand focus back on close
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            padding: '20px 20px 12px 24px',
          }}
        >
          <h2 id={titleId} style={{ fontSize: '1.375rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            style={{
              width: '44px',
              height: '44px',
              flex: 'none',
              borderRadius: '50%',
              background: 'var(--soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div style={{ padding: '8px 24px 24px', overflowY: 'auto' }}>{children}</div>
      </div>
    </div>
  );
};

export default Modal;
