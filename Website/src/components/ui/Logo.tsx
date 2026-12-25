import React from 'react';

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  /** "saffron" = ink S on saffron (default); "ink" = saffron S on ink. */
  variant?: 'saffron' | 'ink';
}

/** SmartHaul mark: an S drawn as one road from pickup to drop-off. */
export const LogoMark: React.FC<{ size?: number; variant?: 'saffron' | 'ink' }> = ({ size = 36, variant = 'saffron' }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <rect width="64" height="64" rx="18" fill={variant === 'saffron' ? '#FFC21A' : '#111311'} />
    <path
      d="M44 18H27a8 8 0 0 0 0 16h10a8 8 0 0 1 0 16H20"
      stroke={variant === 'saffron' ? '#111311' : '#FFC21A'}
      strokeWidth="7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const Logo: React.FC<LogoProps> = ({ size = 36, showWordmark = true, variant = 'saffron' }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
    <LogoMark size={size} variant={variant} />
    {showWordmark && (
      <span style={{ fontSize: `${Math.round(size * 0.66)}px`, fontWeight: 800, letterSpacing: '-0.03em', color: 'inherit' }}>
        SmartHaul
      </span>
    )}
  </span>
);

export default Logo;
