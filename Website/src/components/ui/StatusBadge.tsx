'use client';

import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  Clock,
  Check,
  CheckCircle2,
  XCircle,
  Truck,
  Package,
  PackageCheck,
  MapPin,
  Flag,
  ShieldCheck,
  PauseCircle,
  Undo2,
  TimerOff,
  Gavel,
  Link2,
  Wrench,
  CircleDashed,
  Search,
  User,
  type LucideIcon,
} from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

type Tone = 'sky' | 'blue' | 'teal' | 'orange' | 'green' | 'red' | 'amber' | 'neutral';

// One colour, icon and label per status (DESIGN.md). Colour is never the only signal.
const STATUS: Record<string, { tone: Tone; icon: LucideIcon }> = {
  PENDING: { tone: 'sky', icon: Clock },
  BOOKED: { tone: 'blue', icon: Check },
  REACHED_PICKUP: { tone: 'teal', icon: MapPin },
  CARGO_LOADED: { tone: 'teal', icon: Package },
  IN_TRANSIT: { tone: 'orange', icon: Truck },
  REACHED_DESTINATION: { tone: 'teal', icon: Flag },
  DELIVERED: { tone: 'green', icon: PackageCheck },
  COMPLETED: { tone: 'green', icon: CheckCircle2 },
  CANCELLED: { tone: 'red', icon: XCircle },
  ACCEPTED: { tone: 'green', icon: CheckCircle2 },
  REJECTED: { tone: 'red', icon: XCircle },
  WITHDRAWN: { tone: 'neutral', icon: Undo2 },
  EXPIRED: { tone: 'neutral', icon: TimerOff },
  PARTIAL: { tone: 'blue', icon: CircleDashed },
  PAID: { tone: 'green', icon: CheckCircle2 },
  VERIFIED: { tone: 'green', icon: ShieldCheck },
  APPROVED: { tone: 'green', icon: ShieldCheck },
  ACTIVE: { tone: 'green', icon: CheckCircle2 },
  SUSPENDED: { tone: 'red', icon: PauseCircle },
  AVAILABLE: { tone: 'green', icon: CheckCircle2 },
  ASSIGNED: { tone: 'blue', icon: Link2 },
  INACTIVE: { tone: 'neutral', icon: PauseCircle },
  UNDER_MAINTENANCE: { tone: 'amber', icon: Wrench },
  UNDER_REVIEW: { tone: 'blue', icon: Search },
  RESOLVED: { tone: 'green', icon: CheckCircle2 },
  ADMIN: { tone: 'neutral', icon: User },
  CARGO_OWNER: { tone: 'neutral', icon: Package },
  DRIVER: { tone: 'neutral', icon: Truck },
  FLEET_OWNER: { tone: 'neutral', icon: Gavel },
};

// "UNDER_MAINTENANCE" -> "Under maintenance" when no translation exists.
const humanise = (code: string) =>
  code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  const { t } = useLanguage();
  const config = STATUS[status] ?? { tone: 'neutral' as Tone, icon: CircleDashed };
  const Icon = config.icon;
  const translated = t(status);
  const label = translated === status ? humanise(status) : translated;

  return (
    <span
      className="badge"
      style={{
        backgroundColor: `var(--tone-${config.tone}-bg)`,
        color: `var(--tone-${config.tone}-fg)`,
        height: size === 'sm' ? '26px' : '30px',
        padding: size === 'sm' ? '0 10px' : '0 12px',
        fontSize: size === 'sm' ? '0.8125rem' : '0.875rem',
      }}
    >
      <Icon size={size === 'sm' ? 13 : 15} strokeWidth={2.4} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export default StatusBadge;
