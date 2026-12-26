'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { PORTAL_UR } from './portalUrdu';

type Language = 'EN' | 'UR';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  /** Text in the current language. {0}, {1}… in the text are filled from `values`. */
  t: (key: string, values?: (string | number)[]) => string;
  isRTL: boolean;
}

const translations: Record<Language, Record<string, string>> = {
  EN: {
    // Nav & Common
    app_title: 'SmartHaul',
    platform_tagline: 'Digital Heavy Freight Logistics Platform',
    dashboard: 'Dashboard',
    verifications: 'Verifications',
    shipments: 'Shipments',
    matching: 'Matching',
    complaints: 'Complaints',
    users: 'Users',
    audit_logs: 'Audit logs',
    announcements: 'Announcements',
    analytics: 'Analytics',
    fleet: 'Fleet',
    vehicles: 'Vehicles',
    drivers: 'Drivers',
    bids: 'Matched loads',
    assignments: 'Assignments',
    live_map: 'Live map',
    payments: 'Payments',
    reports: 'Reports',
    profile: 'Profile',
    login: 'Log In',
    logout: 'Log Out',
    save: 'Save',
    cancel: 'Cancel',
    approve: 'Approve',
    reject: 'Reject',
    status: 'Status',
    actions: 'Actions',
    search: 'Search...',
    all: 'All',

    // Statuses
    PENDING: 'Pending',
    VERIFIED: 'Verified',
    REJECTED: 'Rejected',
    ACTIVE: 'Active',
    SUSPENDED: 'Suspended',
    BOOKED: 'Booked',
    REACHED_PICKUP: 'Reached pickup',
    CARGO_LOADED: 'Cargo loaded',
    IN_TRANSIT: 'In transit',
    REACHED_DESTINATION: 'Reached destination',
    DELIVERED: 'Delivered',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
    PARTIAL: 'Partial',
    PAID: 'Paid',
  },
  UR: {
    // Nav & Common
    app_title: 'اسمارٹ ہال',
    platform_tagline: 'ہیوی فریٹ لاجسٹکس پلیٹ فارم',
    dashboard: 'ڈیش بورڈ',
    verifications: 'تصدیقی درخواستیں',
    shipments: 'کھیپ / ترسیلات',
    matching: 'مماثلت',
    complaints: 'شکایات و تنازعات',
    users: 'صارفین',
    audit_logs: 'آڈٹ لاگز',
    announcements: 'اعلانات',
    analytics: 'اعداد و شمار',
    fleet: 'فلیٹ مینجمنٹ',
    vehicles: 'گاڑیاں',
    drivers: 'ڈرائیورز',
    bids: 'موزوں لوڈز',
    assignments: 'گاڑی و ڈرائیور تعیناتی',
    live_map: 'لائیو نقشہ',
    payments: 'ادائیگیاں',
    reports: 'رپورٹس',
    profile: 'پروفائل',
    login: 'لاگ ان',
    logout: 'لاگ آؤٹ',
    save: 'محفوظ کریں',
    cancel: 'منسوخ کریں',
    approve: 'منظور کریں',
    reject: 'مسترد کریں',
    status: 'حالت',
    actions: 'کارروائی',
    search: 'تلاش کریں...',
    all: 'تمام',

    // Statuses
    PENDING: 'زیر التواء',
    VERIFIED: 'تصدیق شدہ',
    REJECTED: 'مسترد',
    ACTIVE: 'فعال',
    SUSPENDED: 'معطل',
    BOOKED: 'بک شدہ',
    REACHED_PICKUP: 'پک اپ پر پہنچ گیا',
    CARGO_LOADED: 'سامان لوڈ ہو گیا',
    IN_TRANSIT: 'راستے میں',
    REACHED_DESTINATION: 'منزل پر پہنچ گیا',
    DELIVERED: 'ڈیلیور ہو گیا',
    COMPLETED: 'مکمل',
    CANCELLED: 'منسوخ شدہ',
    PARTIAL: 'جزوی ادا شدہ',
    PAID: 'مکمل ادا شدہ',
  },
};

const LanguageContext = createContext<LanguageContextType>({
  language: 'EN',
  setLanguage: () => {},
  t: (key) => key,
  isRTL: false,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>('EN');

  useEffect(() => {
    const initial = window.setTimeout(() => {
      const saved = localStorage.getItem('smarthaul_lang') as Language;
      if (saved && (saved === 'EN' || saved === 'UR')) {
        setLanguageState(saved);
        document.documentElement.dir = saved === 'UR' ? 'rtl' : 'ltr';
        document.documentElement.lang = saved.toLowerCase();
      }
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('smarthaul_lang', lang);
    document.documentElement.dir = lang === 'UR' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang.toLowerCase();
  };

  const t = (key: string, values?: (string | number)[]): string => {
    const text = translations[language][key] || (language === 'UR' ? PORTAL_UR[key] : undefined) || key;
    return values ? text.replace(/\{(\d+)\}/g, (_, n) => String(values[Number(n)] ?? '')) : text;
  };

  const isRTL = language === 'UR';

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, isRTL }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
