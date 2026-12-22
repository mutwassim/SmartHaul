import React from 'react';
import { Clock } from 'lucide-react';

/** Stands in for a page that is scheduled for FYP 3. */
export default function Fyp3Placeholder({ feature }: { feature: string }) {
  return (
    <div
      className="glass-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        padding: '64px 24px',
        textAlign: 'center',
      }}
    >
      <Clock size={40} style={{ color: 'var(--text-muted)' }} />
      <h1 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{feature}</h1>
      <p style={{ color: 'var(--text-secondary)' }}>Will be covered in FYP 3</p>
    </div>
  );
}
