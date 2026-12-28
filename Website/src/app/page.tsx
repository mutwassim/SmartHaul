'use client';

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Image from 'next/image';
import Link from 'next/link';
import { useLanguage } from '../context/LanguageContext';
import { Logo } from '../components/ui/Logo';
import styles from './home.module.css';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  FileLock2,
  Gavel,
  HandCoins,
  Languages,
  MapPin,
  Package,
  Plus,
  Route,
  ShieldCheck,
  Smartphone,
  Truck,
  Scale,
} from 'lucide-react';
import { HOME_COPY } from '../locales/home';

/* Copy for the public home page, in English and Urdu. Facts only: no statistics or testimonials. */
const TRUST_ICONS = [BadgeCheck, HandCoins, Languages];
const STEP_ICONS = [Package, Gavel, MapPin];
const CHECK_ICONS = [ShieldCheck, FileLock2, Route, Scale];
const ROLE_IMAGES = [
  { src: '/images/role-cargo-owner.jpg', alt: 'A business owner checking a tablet while his goods are loaded onto a truck' },
  { src: '/images/role-driver.jpg', alt: 'A driver at the wheel with his phone in a dashboard holder' },
  { src: '/images/cta-depot-dusk.jpg', alt: 'Rows of trucks parked at a depot at dusk' },
];
const ROLE_LINKS = ['#app', '#app', '/register'];

export default function HomePage() {
  const { language } = useLanguage();
  const c = HOME_COPY[language === 'UR' ? 'UR' : 'EN'];
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  // Keep the hero video running. Some browsers pause a muted video while it is off screen or the tab is hidden;
  // resume it whenever it is visible again.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const resume = () => {
      if (document.visibilityState === 'visible' && el.paused && getComputedStyle(el).display !== 'none') {
        el.play().catch(() => {});
      }
    };
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && resume()));
    io.observe(el);
    document.addEventListener('visibilitychange', resume);
    el.addEventListener('pause', resume);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', resume);
      el.removeEventListener('pause', resume);
    };
  }, []);

  // Scroll motion (GSAP). Runs only in the browser, only when the visitor has not asked for reduced motion,
  // and everything is reverted on unmount or language change. Without JavaScript the page is fully visible.
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(root);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ease = 'power3.out';

      // Hero photo: slow settle, then a gentle parallax as the page scrolls.
      gsap.fromTo('[data-hero-media]', { scale: 1.12 }, { scale: 1, duration: 1.6, ease: 'power2.out' });
      gsap.to('[data-hero-media]', {
        yPercent: 14,
        ease: 'none',
        scrollTrigger: { trigger: '[data-hero-media]', start: 'top top', end: 'bottom top', scrub: true },
      });

      // Example bid: the fare counts up once the card has arrived.
      gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
        const target = Number(el.dataset.count);
        const counter = { v: Math.round(target * 0.8) };
        gsap.to(counter, {
          v: target,
          duration: 1.1,
          delay: 0.6,
          ease: 'power2.out',
          onUpdate: () => { el.textContent = Math.round(counter.v).toLocaleString('en-PK'); },
        });
      });

      // Section headings, cards and list items rise in as they enter the screen.
      gsap.set('[data-reveal]', { autoAlpha: 0, y: 36 });
      ScrollTrigger.batch('[data-reveal]', {
        start: 'top 88%',
        once: true,
        onEnter: (els) => gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.7, ease, stagger: 0.08, overwrite: true }),
      });

      // Route picture opens top to bottom, like a road being drawn.
      gsap.fromTo(
        '[data-reveal-clip]',
        { clipPath: 'inset(0% 0% 100% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.1, ease: 'power3.inOut',
          scrollTrigger: { trigger: '[data-reveal-clip]', start: 'top 80%', once: true } },
      );

      // Role photos drift slightly inside their frames.
      gsap.utils.toArray<HTMLElement>('[data-drift]').forEach((el) => {
        gsap.fromTo(el, { yPercent: -6 }, {
          yPercent: 6,
          ease: 'none',
          scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true },
        });
      });

      // Phone cards slide in one after another.
      gsap.from('[data-phone-card]', {
        x: 40, autoAlpha: 0, duration: 0.6, ease, stagger: 0.15,
        scrollTrigger: { trigger: '[data-phone-card]', start: 'top 85%', once: true },
      });
    });
    return () => mm.revert();
  }, [language]);

  return (
    <div className={styles.page} ref={root}>
      {/* Hero */}
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroMedia} data-hero-media>
          <Image
            src="/images/hero-highway.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className={`${styles.heroImage} ${styles.heroWide}`}
          />
          <Image
            src="/images/hero-highway-mobile.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className={`${styles.heroImage} ${styles.heroTall}`}
          />
          {/* Loops seamlessly over the photo on larger screens; hidden on phones and for reduced motion. */}
          <video
            ref={video}
            className={styles.heroVideo}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            poster="/images/hero-loop-start.jpg"
            aria-hidden="true"
            tabIndex={-1}
          >
            <source src="/images/hero-loop.webm" type="video/webm" />
            <source src="/images/hero-loop.mp4" type="video/mp4" />
          </video>
        </div>
        <div className={styles.heroShade} aria-hidden="true" />

        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <span className={`${styles.eyebrow} ${styles.heroIn}`}>
              <span className={styles.dot} aria-hidden="true" />
              {c.eyebrow}
            </span>
            <h1 id="hero-title" className={styles.heroTitle}>
              <span className={styles.titleLine}>
                <span className={styles.titleInner}>
                  <span className={styles.mark}>{c.titleMark}</span>
                </span>
              </span>
              <span className={styles.titleLine}>
                <span className={styles.titleInner}>{c.titleRest}</span>
              </span>
            </h1>
            <p className={`${styles.lead} ${styles.heroIn}`}>{c.lead}</p>
            <div className={`${styles.actions} ${styles.heroIn}`}>
              <Link href="/register" className={`btn btn-primary ${styles.bigBtn}`}>
                {c.register}
                <ArrowRight size={20} aria-hidden="true" />
              </Link>
              <Link href="/login" className={`btn btn-secondary ${styles.bigBtn} ${styles.ghostBtn}`}>
                {c.signIn}
              </Link>
            </div>
          </div>

          <div
            className={`${styles.offer} ${styles.heroIn}`}
            role="img"
            aria-label={`${c.offerExample}: ${c.offerLabel}, ${c.offerRoute}, Rs 92,000`}
          >
            <div className={styles.offerTop}>
              <span>{c.offerLabel}</span>
              <span>{c.offerExample}</span>
            </div>
            <div className={styles.offerWho}>
              <span className={styles.avatar}>AK</span>
              <span>
                <span className={styles.offerName} style={{ display: 'block' }}>{c.offerVehicle}</span>
                <span className={styles.offerSub}>{c.offerDriver}</span>
              </span>
            </div>
            <div className={styles.offerRow}>
              <span style={{ color: 'var(--text-body)' }}>{c.offerRoute}</span>
              <span className={styles.price}>
                Rs <span data-count="92000">92,000</span>
              </span>
            </div>
          </div>
        </div>

        <span className={styles.scrollHint} aria-hidden="true">
          <span className={styles.scrollDot} />
        </span>
      </section>

      <div className={styles.wrap}>
        <ul className={styles.trust} style={{ listStyle: 'none' }}>
          {c.trust.map((item, i) => {
            const Icon = TRUST_ICONS[i];
            return (
              <li key={item.title} className={styles.trustItem} data-reveal>
                <span className={styles.trustIcon}>
                  <Icon size={22} aria-hidden="true" />
                </span>
                <span>
                  {item.title}
                  <span className={styles.trustSub}>{item.text}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* How it works */}
      <section id="how" className={`${styles.wrap} ${styles.section}`} aria-labelledby="how-title">
        <div className={styles.sectionHead} data-reveal>
          <h2 id="how-title" className={styles.h2}>{c.howTitle}</h2>
          <p className={styles.sub}>{c.howSub}</p>
        </div>
        <div className={styles.how}>
          <ol className={styles.steps} style={{ listStyle: 'none' }}>
            {c.steps.map((step, i) => {
              const Icon = STEP_ICONS[i];
              return (
                <li key={step.title} className={`${styles.step} ${i === 2 ? styles.stepDark : ''}`} data-reveal>
                  <span className={styles.stepIcon}>
                    <Icon size={26} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className={styles.stepTitle}>{step.title}</h3>
                    <p className={styles.stepText}>{step.text}</p>
                  </div>
                  <span className={styles.stepNum} aria-hidden="true">0{i + 1}</span>
                </li>
              );
            })}
          </ol>
          <div className={styles.howVisual} data-reveal-clip>
            <Image
              src="/images/empty-route.jpg"
              alt="A saffron road in the shape of an S running from a start pin to a destination"
              fill
              sizes="(max-width: 1024px) 100vw, 520px"
              style={{ objectFit: 'cover' }}
            />
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className={`${styles.wrap} ${styles.section}`} aria-labelledby="roles-title">
        <div className={styles.sectionHead} data-reveal>
          <h2 id="roles-title" className={styles.h2}>{c.rolesTitle}</h2>
        </div>
        <div className={styles.roles}>
          {c.roles.map((role, i) => (
            <Link key={role.title} href={ROLE_LINKS[i]} className={styles.role} data-reveal>
              <div className={styles.roleImage}>
                <div data-drift style={{ position: 'absolute', inset: '-8% 0' }}>
                <Image
                  src={ROLE_IMAGES[i].src}
                  alt={ROLE_IMAGES[i].alt}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
                  style={{ objectFit: 'cover' }}
                />
                </div>
              </div>
              <div className={styles.roleBody}>
                <h3 className={styles.roleTitle}>{role.title}</h3>
                <p className={styles.roleText}>{role.text}</p>
                <ul className={styles.roleList}>
                  {role.points.map((p) => (
                    <li key={p}>
                      <Check size={20} aria-hidden="true" style={{ flex: 'none', marginTop: 2 }} />
                      {p}
                    </li>
                  ))}
                </ul>
                <span className={styles.roleLink}>
                  {role.link}
                  <ArrowRight size={18} aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Safety */}
      <section id="safety" className={`${styles.wrap} ${styles.section}`} aria-labelledby="safety-title">
        <div className={styles.band} data-reveal>
          <div>
            <h2 id="safety-title" className={styles.h2}>{c.safetyTitle}</h2>
            <p className={styles.bandText}>{c.safetyText}</p>
            <div className={styles.bandImage}>
              <Image
                src="/images/safety-documents.jpg"
                alt="Hands holding two identity cards beside a tablet"
                fill
                sizes="(max-width: 1024px) 100vw, 560px"
                style={{ objectFit: 'cover' }}
              />
            </div>
          </div>
          <ul className={styles.checks} style={{ listStyle: 'none' }}>
            {c.checks.map((check, i) => {
              const Icon = CHECK_ICONS[i];
              return (
                <li key={check.title} className={styles.check} data-reveal>
                  <Icon size={26} aria-hidden="true" />
                  <span className={styles.checkTitle}>{check.title}</span>
                  <span className={styles.checkText}>{check.text}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Driver app */}
      <section id="app" className={`${styles.wrap} ${styles.section}`} aria-labelledby="app-title">
        <div className={styles.app}>
          <div className={styles.appCopy} data-reveal>
            <h2 id="app-title" className={styles.h2}>{c.appTitle}</h2>
            <p className={styles.appText}>{c.appText}</p>
            <p lang="ur" dir="rtl" className={styles.urduLine} style={{ textAlign: 'start' }}>{c.urdu}</p>
            <span className={styles.soon}>
              <Smartphone size={20} aria-hidden="true" />
              {c.soon}
            </span>
          </div>
          <div className={styles.phone} role="img" aria-label={`${c.phoneTitle}: ${c.sampleRouteOne}, ${c.placeBid}`}>
            <span className={styles.phoneTitle}>{c.phoneTitle}</span>
            <div className={styles.phoneCard} data-phone-card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={styles.phoneMeta}>SH-3012</span>
                <span className={styles.chip} style={{ background: 'var(--tone-sky-bg)', color: 'var(--tone-sky-fg)' }}>{c.pending}</span>
              </div>
              <strong>{c.sampleRouteOne}</strong>
              <span className={styles.phoneMeta}>{c.sampleLoadOne}</span>
              <span className={styles.phoneBtn}>{c.placeBid}</span>
            </div>
            <div className={styles.phoneCard} data-phone-card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={styles.phoneMeta}>SH-3019</span>
                <span className={styles.chip} style={{ background: 'var(--saffron-tint)', color: 'var(--tone-amber-fg)' }}>{c.returnLoad}</span>
              </div>
              <strong>{c.sampleRouteTwo}</strong>
              <span className={styles.phoneMeta}>{c.sampleLoadTwo}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Questions */}
      <section id="faq" className={`${styles.wrap} ${styles.section}`} aria-labelledby="faq-title">
        <div className={styles.faq}>
          <div>
            <h2 id="faq-title" className={styles.h2}>{c.faqTitle}</h2>
            <p className={styles.sub} style={{ marginTop: 14 }}>{c.faqSub}</p>
          </div>
          <div className={styles.faqList}>
            {c.faqs.map((item) => (
              <details key={item.q} className={styles.faqItem} data-reveal>
                <summary>
                  {item.q}
                  <Plus size={22} aria-hidden="true" />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>

        <div className={styles.cta} data-reveal>
          <Image
            src="/images/auth-side.jpg"
            alt=""
            fill
            sizes="(max-width: 1240px) 100vw, 1240px"
            className={styles.ctaImage}
          />
          <div className={styles.ctaShade} aria-hidden="true" />
          <div className={styles.ctaCopy}>
            <h2 className={styles.h2}>{c.ctaTitle}</h2>
            <p className={styles.ctaText}>{c.ctaText}</p>
          </div>
          <div className={styles.actions}>
            <Link href="/register" className={`btn btn-primary ${styles.bigBtn}`}>
              <Truck size={20} aria-hidden="true" />
              {c.register}
            </Link>
            <Link href="/login" className={`btn btn-secondary ${styles.bigBtn} ${styles.ghostBtn}`}>{c.signIn}</Link>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <Logo size={36} />
              <p style={{ color: '#c9c7be', lineHeight: 1.6 }}>{c.footerAbout}</p>
            </div>
            <div className={styles.footerCols}>
              <nav className={styles.footerCol} aria-label={c.footerProduct}>
                <strong>{c.footerProduct}</strong>
                <a href="#how">{c.how}</a>
                <a href="#safety">{c.safety}</a>
                <a href="#faq">{c.faq}</a>
              </nav>
              <nav className={styles.footerCol} aria-label={c.footerPortals}>
                <strong>{c.footerPortals}</strong>
                <Link href="/login">{c.fleetSignIn}</Link>
                <Link href="/register">{c.register}</Link>
                <Link href="/login">{c.adminSignIn}</Link>
              </nav>
            </div>
          </div>
          <div className={styles.footerBottom}>
            <span>© {new Date().getFullYear()} SmartHaul</span>
            <span>{c.country}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
