import Link from 'next/link';
import Image from 'next/image';

export default function NotFound() {
  return (
    <div className="status-page">
      <Image src="/images/error-general.png" alt="" width={320} height={240} priority />
      <h1 className="page-title">We can’t find that page</h1>
      <p className="page-sub">The link may be old or mistyped. Head back home or sign in to your portal.</p>
      <div className="status-actions">
        <Link href="/" className="btn btn-primary">Go to home</Link>
        <Link href="/login" className="btn btn-secondary">Sign in</Link>
      </div>
    </div>
  );
}
