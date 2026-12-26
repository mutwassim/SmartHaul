'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  LayoutDashboard,
  FileCheck,
  Package,
  AlertTriangle,
  Users,
  ScrollText,
  Megaphone,
  BarChart3,
  Truck,
  UserCheck,
  TrendingUp,
  MapPin,
  CreditCard,
  ClipboardList,
  ListOrdered,
} from 'lucide-react';

export const Sidebar: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const pathname = usePathname();
  const listRef = useRef<HTMLElement>(null);

  // On phones the menu is a sideways strip: bring the current page's tab into view
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const offset = active.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollLeft += offset - (list.clientWidth - active.offsetWidth) / 2;
  }, [pathname, user]);

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';

  const adminNavItems = [
    { label: t('dashboard'), href: '/admin', icon: LayoutDashboard },
    { label: t('verifications'), href: '/admin/verifications', icon: FileCheck },
    { label: t('shipments'), href: '/admin/shipments', icon: Package },
    { label: t('matching'), href: '/admin/matching', icon: ListOrdered },
    { label: t('complaints'), href: '/admin/complaints', icon: AlertTriangle },
    { label: t('users'), href: '/admin/users', icon: Users },
    { label: t('audit_logs'), href: '/admin/audit-logs', icon: ScrollText },
    { label: t('announcements'), href: '/admin/announcements', icon: Megaphone },
    { label: t('payments'), href: '/admin/payments', icon: CreditCard },
    { label: t('analytics'), href: '/admin/analytics', icon: BarChart3 },
  ];

  const fleetNavItems = [
    { label: t('dashboard'), href: '/fleet', icon: LayoutDashboard },
    { label: t('vehicles'), href: '/fleet/vehicles', icon: Truck },
    { label: t('drivers'), href: '/fleet/drivers', icon: UserCheck },
    { label: t('bids'), href: '/fleet/bids', icon: TrendingUp },
    { label: t('assignments'), href: '/fleet/assignments', icon: ClipboardList },
    { label: t('live_map'), href: '/fleet/live-map', icon: MapPin },
    { label: t('payments'), href: '/fleet/payments', icon: CreditCard },
    { label: t('reports'), href: '/fleet/reports', icon: BarChart3 },
    { label: t('profile'), href: '/fleet/profile', icon: UserCheck },
  ];

  const navItems = isAdmin ? adminNavItems : fleetNavItems;

  return (
    <aside className="portal-nav" aria-label={isAdmin ? t('Administration') : t('Fleet')}>
      <p className="portal-nav-heading">{isAdmin ? t('Administration') : t('Fleet operations')}</p>

      <nav ref={listRef} className="portal-nav-list">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== '/admin' && item.href !== '/fleet' && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`portal-nav-link${isActive ? ' is-active' : ''}`}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
};
