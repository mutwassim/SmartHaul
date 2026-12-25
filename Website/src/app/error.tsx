'use client';

import Image from 'next/image';
import Link from 'next/link';
import { RotateCw } from 'lucide-react';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="status-page" role="alert">
      <Image src="/images/offline.png" alt="" width={320} height={240} priority />
      <h1 className="page-title">Something went wrong</h1>
      <p className="page-sub">This page didn’t load properly. Check your connection and try again.</p>
      <div className="status-actions">
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          <RotateCw size={18} aria-hidden="true" />
          Try again
        </button>
        <Link href="/" className="btn btn-secondary">Go to home</Link>
      </div>
    </div>
  );
}
