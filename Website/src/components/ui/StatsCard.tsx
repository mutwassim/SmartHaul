'use client';

import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  description?: string;
  /** A Lucide icon component or a ready-made element. */
  icon: React.ElementType | React.ReactElement;
  color?: 'blue' | 'emerald' | 'amber' | 'rose' | 'purple' | 'cyan';
  href?: string;
  /** Shows a placeholder instead of a misleading zero while figures load. */
  loading?: boolean;
}

const TONE: Record<NonNullable<StatsCardProps['color']>, string> = {
  blue: 'blue',
  emerald: 'green',
  amber: 'amber',
  rose: 'red',
  purple: 'blue',
  cyan: 'sky',
};

export const StatsCard: React.FC<StatsCardProps> = ({
  title,
  value,
  subtitle,
  description,
  icon: IconOrElement,
  color = 'blue',
  href,
  loading = false,
}) => {
  const { t } = useLanguage();
  const tone = TONE[color];
  const subText = subtitle || description;

  // Lucide icons are forwardRef objects, not plain functions, so render any element type.
  const icon = React.isValidElement(IconOrElement)
    ? IconOrElement
    : React.createElement(IconOrElement as React.ElementType, { size: 22, strokeWidth: 2, 'aria-hidden': true });

  const content = (
    <div className={`card stat-card${href ? ' card-link' : ''}`} aria-busy={loading || undefined}>
      <span
        className="stat-icon"
        style={{ backgroundColor: `var(--tone-${tone}-bg)`, color: `var(--tone-${tone}-fg)` }}
      >
        {icon}
      </span>
      {loading ? (
        <span className="skeleton" aria-hidden="true" style={{ height: '34px', width: '55%' }} />
      ) : (
        <span className="stat-value">{value}</span>
      )}
      <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span className="stat-title">{title}</span>
        {subText && !loading && <span className="stat-sub">{subText}</span>}
      </span>
      {href && (
        <span className="stat-more">
          {t('View details')}{' '}<ArrowRight size={16} aria-hidden="true" />
        </span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} style={{ display: 'block', height: '100%' }}>
        {content}
      </Link>
    );
  }

  return content;
};

export default StatsCard;
