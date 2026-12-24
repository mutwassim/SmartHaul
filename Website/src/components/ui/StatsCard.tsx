'use client';

import React from 'react';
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
}) => {
  const tone = TONE[color];
  const subText = subtitle || description;

  // Lucide icons are forwardRef objects, not plain functions, so render any element type.
  const icon = React.isValidElement(IconOrElement)
    ? IconOrElement
    : React.createElement(IconOrElement as React.ElementType, { size: 22, strokeWidth: 2, 'aria-hidden': true });

  const content = (
    <div
      className={`card${href ? ' card-link' : ''}`}
      style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', height: '100%' }}
    >
      <span
        style={{
          width: '44px',
          height: '44px',
          borderRadius: '14px',
          backgroundColor: `var(--tone-${tone}-bg)`,
          color: `var(--tone-${tone}-fg)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </span>
      <span
        style={{
          fontSize: '2rem',
          fontWeight: 800,
          letterSpacing: '-0.03em',
          lineHeight: 1.05,
          fontVariantNumeric: 'tabular-nums',
          color: 'var(--text)',
        }}
      >
        {value}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-body)' }}>{title}</span>
        {subText && <span style={{ fontSize: '0.875rem', color: 'var(--text-meta)' }}>{subText}</span>}
      </span>
      {href && (
        <span
          style={{
            marginTop: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.9375rem',
            fontWeight: 700,
            color: 'var(--text)',
          }}
        >
          View details <ArrowRight size={16} aria-hidden="true" />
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
