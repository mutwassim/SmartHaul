import type { Metadata } from 'next';
import { Outfit, Noto_Nastaliq_Urdu } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { Navbar } from '../components/layout/Navbar';
import { ToastProvider } from '../components/ui/Toast';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-outfit',
  display: 'swap',
});

const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-nastaliq',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SmartHaul - Digital Heavy Freight Logistics Platform',
  description:
    'SmartHaul connects cargo owners, drivers, and fleet operators directly across Pakistan for efficient, broker-free heavy road freight transportation.',
  metadataBase: new URL('https://smarthaul.softezm.com'),
  openGraph: {
    type: 'website',
    siteName: 'SmartHaul',
    title: 'SmartHaul — Fair fares for heavy freight',
    description: 'Verified drivers and fleets bid on your load across Pakistan. No broker in between.',
    images: [{ url: '/images/og-image.jpg', width: 1200, height: 630, alt: 'SmartHaul: fair fares for heavy freight' }],
  },
  twitter: { card: 'summary_large_image', images: ['/images/og-image.jpg'] },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${outfit.variable} ${nastaliq.variable}`}>
      <body>
        <LanguageProvider>
          <AuthProvider>
            <ToastProvider>
              <Navbar />
              <main>{children}</main>
            </ToastProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
