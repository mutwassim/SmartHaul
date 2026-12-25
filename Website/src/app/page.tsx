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

/* Copy for the public home page, in English and Urdu. Facts only: no statistics or testimonials. */
const COPY = {
  EN: {
    eyebrow: 'Heavy freight across Pakistan',
    titleMark: 'Fair fares',
    titleRest: 'for heavy freight',
    lead: 'Post your load, get bids from verified drivers and fleets, and pick the offer that works for you. No broker in between.',
    register: 'Register your fleet',
    signIn: 'Sign in',
    offerLabel: 'New bid',
    offerExample: 'Example',
    offerVehicle: 'Hino 500 · 10-wheeler',
    offerDriver: 'Verified driver',
    offerRoute: 'Lahore → Islamabad',
    trust: [
      { title: 'Verified drivers only', text: 'Papers checked before anyone can bid' },
      { title: 'No broker commission', text: 'You agree the fare directly' },
      { title: 'English and اردو', text: 'Switch language with one tap' },
    ],
    howTitle: 'From posting to delivery, in three steps',
    howSub: 'Every stage is recorded, so both sides always know where the load is.',
    steps: [
      { title: 'Post the load', text: 'Pickup and drop-off on the map, cargo type, weight and the truck you need.' },
      { title: 'Compare bids', text: 'Drivers and fleets near the route bid. Sort by fare, delivery time or rating, then book.' },
      { title: 'Track to delivery', text: 'Reached pickup, loaded, in transit, delivered — each step shows up as it happens.' },
    ],
    rolesTitle: 'One platform for every side of the load',
    roles: [
      {
        title: 'Cargo owners',
        text: 'Ship goods without calling around for trucks.',
        points: ['Post a load in minutes', 'Compare bids side by side', 'Follow the trip live'],
        link: 'Get the app',
      },
      {
        title: 'Drivers',
        text: 'Find loads that match your truck and your route.',
        points: ['Loads matched to your vehicle', 'Return loads for the way home', 'Name your own fare'],
        link: 'Get the app',
      },
      {
        title: 'Fleet owners',
        text: 'Run every truck and driver from one screen.',
        points: ['Bid for your trucks', 'Assign drivers and vehicles', 'See every truck on the map'],
        link: 'Register your fleet',
      },
    ],
    safetyTitle: 'Every driver is checked first',
    safetyText: 'Our team reviews documents before an account can bid, and every trip leaves a record both sides can see.',
    checks: [
      { title: 'CNIC and licence', text: 'Approved by an administrator before bidding is allowed.' },
      { title: 'Documents kept safe', text: 'Stored encrypted and opened only through short-lived links.' },
      { title: 'Every stage logged', text: 'Pickup, loading, transit and delivery are time-stamped.' },
      { title: 'Problems are reviewed', text: 'Complaints go to an administrator who records a decision.' },
    ],
    appTitle: 'Made for the road, in English and Urdu',
    appText: 'Big buttons for one hand, routes and bids readable at a glance, and the whole app in Urdu with one tap.',
    urdu: 'منصفانہ کرایہ، بغیر بروکر کے',
    soon: 'Android app coming soon',
    phoneTitle: 'Available loads',
    placeBid: 'Place bid',
    returnLoad: 'Return load',
    pending: 'Pending',
    faqTitle: 'Questions people ask',
    faqSub: 'Still unsure? Sign in and look around — the portal explains each step.',
    faqs: [
      {
        q: 'How is the fare decided?',
        a: 'The cargo owner posts the load and drivers or fleets bid. The cargo owner chooses the bid that suits them; the fare is agreed between the two of you.',
      },
      {
        q: 'Who can bid on a load?',
        a: 'Only drivers and fleets whose CNIC, licence and vehicle documents have been approved by our team.',
      },
      {
        q: 'Does SmartHaul hold my money?',
        a: 'No. SmartHaul does not hold or move money. The cargo owner pays the driver directly, and the payment is recorded in the app.',
      },
      {
        q: 'What if something goes wrong on a trip?',
        a: 'Raise a complaint from the shipment. An administrator reviews it and records the decision for both sides.',
      },
      {
        q: 'Can I use SmartHaul in Urdu?',
        a: 'Yes. The app and the portals switch between English and Urdu with one tap.',
      },
    ],
    ctaTitle: 'Bring your fleet to SmartHaul',
    ctaText: 'Register once, get verified, and start bidding on loads that match your trucks.',
    footerAbout: 'Direct freight booking for cargo owners, drivers and fleets in Pakistan.',
    footerProduct: 'Product',
    footerPortals: 'Portals',
    fleetSignIn: 'Fleet sign in',
    adminSignIn: 'Admin sign in',
    how: 'How it works',
    safety: 'Safety',
    faq: 'Questions',
  },
  UR: {
    eyebrow: 'پاکستان بھر میں بھاری سامان کی ترسیل',
    titleMark: 'منصفانہ کرایہ',
    titleRest: 'بھاری سامان کے لیے',
    lead: 'اپنا لوڈ پوسٹ کریں، تصدیق شدہ ڈرائیوروں اور فلیٹس سے بولیاں لیں، اور جو پیشکش مناسب لگے وہ چنیں۔ درمیان میں کوئی بروکر نہیں۔',
    register: 'اپنا فلیٹ رجسٹر کریں',
    signIn: 'سائن اِن',
    offerLabel: 'نئی بولی',
    offerExample: 'مثال',
    offerVehicle: 'ہینو 500 · 10 پہیوں والا',
    offerDriver: 'تصدیق شدہ ڈرائیور',
    offerRoute: 'لاہور ← اسلام آباد',
    trust: [
      { title: 'صرف تصدیق شدہ ڈرائیور', text: 'بولی سے پہلے کاغذات چیک ہوتے ہیں' },
      { title: 'کوئی بروکر کمیشن نہیں', text: 'کرایہ آپ خود طے کرتے ہیں' },
      { title: 'انگریزی اور اردو', text: 'ایک ٹیپ سے زبان بدلیں' },
    ],
    howTitle: 'پوسٹ سے ڈیلیوری تک، تین مراحل میں',
    howSub: 'ہر مرحلہ ریکارڈ ہوتا ہے، اس لیے دونوں فریق جانتے ہیں کہ لوڈ کہاں ہے۔',
    steps: [
      { title: 'لوڈ پوسٹ کریں', text: 'نقشے پر پک اپ اور منزل، سامان کی قسم، وزن اور مطلوبہ ٹرک۔' },
      { title: 'بولیوں کا موازنہ کریں', text: 'راستے کے قریب ڈرائیور اور فلیٹس بولی لگاتے ہیں۔ کرایہ، وقت یا ریٹنگ سے ترتیب دیں اور بک کریں۔' },
      { title: 'ڈیلیوری تک ٹریک کریں', text: 'پک اپ، لوڈنگ، راستے میں، ڈیلیور — ہر مرحلہ فوراً نظر آتا ہے۔' },
    ],
    rolesTitle: 'لوڈ کے ہر فریق کے لیے ایک پلیٹ فارم',
    roles: [
      {
        title: 'سامان کے مالکان',
        text: 'ٹرک ڈھونڈنے کے لیے فون کیے بغیر سامان بھیجیں۔',
        points: ['منٹوں میں لوڈ پوسٹ کریں', 'بولیوں کا ساتھ ساتھ موازنہ', 'سفر کو براہِ راست دیکھیں'],
        link: 'ایپ حاصل کریں',
      },
      {
        title: 'ڈرائیور',
        text: 'اپنے ٹرک اور راستے کے مطابق لوڈ تلاش کریں۔',
        points: ['آپ کی گاڑی کے مطابق لوڈ', 'واپسی کے لیے لوڈ', 'اپنا کرایہ خود بتائیں'],
        link: 'ایپ حاصل کریں',
      },
      {
        title: 'فلیٹ مالکان',
        text: 'ہر ٹرک اور ڈرائیور کو ایک اسکرین سے چلائیں۔',
        points: ['اپنے ٹرکوں کے لیے بولی', 'ڈرائیور اور گاڑیاں تفویض کریں', 'ہر ٹرک نقشے پر دیکھیں'],
        link: 'اپنا فلیٹ رجسٹر کریں',
      },
    ],
    safetyTitle: 'ہر ڈرائیور کی پہلے تصدیق',
    safetyText: 'بولی لگانے سے پہلے ہماری ٹیم دستاویزات کا جائزہ لیتی ہے، اور ہر سفر کا ریکارڈ دونوں فریقوں کو نظر آتا ہے۔',
    checks: [
      { title: 'شناختی کارڈ اور لائسنس', text: 'بولی کی اجازت سے پہلے ایڈمن منظوری دیتا ہے۔' },
      { title: 'دستاویزات محفوظ', text: 'خفیہ شکل میں محفوظ اور صرف مختصر مدت کے لنک سے کھلتی ہیں۔' },
      { title: 'ہر مرحلہ ریکارڈ', text: 'پک اپ، لوڈنگ، راستہ اور ڈیلیوری وقت کے ساتھ درج ہوتے ہیں۔' },
      { title: 'مسائل کا جائزہ', text: 'شکایات ایڈمن تک جاتی ہیں جو فیصلہ درج کرتا ہے۔' },
    ],
    appTitle: 'سڑک کے لیے بنی، انگریزی اور اردو میں',
    appText: 'ایک ہاتھ کے لیے بڑے بٹن، ایک نظر میں راستے اور بولیاں، اور پوری ایپ ایک ٹیپ سے اردو میں۔',
    urdu: 'منصفانہ کرایہ، بغیر بروکر کے',
    soon: 'اینڈرائیڈ ایپ جلد آ رہی ہے',
    phoneTitle: 'دستیاب لوڈز',
    placeBid: 'بولی لگائیں',
    returnLoad: 'واپسی کا لوڈ',
    pending: 'زیر التوا',
    faqTitle: 'اکثر پوچھے جانے والے سوالات',
    faqSub: 'ابھی بھی سوال ہے؟ سائن اِن کر کے دیکھیں — پورٹل ہر مرحلہ سمجھاتا ہے۔',
    faqs: [
      { q: 'کرایہ کیسے طے ہوتا ہے؟', a: 'سامان کا مالک لوڈ پوسٹ کرتا ہے اور ڈرائیور یا فلیٹس بولی لگاتے ہیں۔ مالک اپنی پسند کی بولی چنتا ہے؛ کرایہ دونوں کے درمیان طے ہوتا ہے۔' },
      { q: 'لوڈ پر کون بولی لگا سکتا ہے؟', a: 'صرف وہ ڈرائیور اور فلیٹس جن کے شناختی کارڈ، لائسنس اور گاڑی کے کاغذات ہماری ٹیم نے منظور کیے ہوں۔' },
      { q: 'کیا اسمارٹ ہال میری رقم رکھتا ہے؟', a: 'نہیں۔ اسمارٹ ہال رقم نہ رکھتا ہے نہ منتقل کرتا ہے۔ سامان کا مالک ڈرائیور کو براہِ راست ادائیگی کرتا ہے، اور ادائیگی ایپ میں درج ہوتی ہے۔' },
      { q: 'اگر سفر میں کوئی مسئلہ ہو تو؟', a: 'شپمنٹ سے شکایت درج کریں۔ ایڈمن اس کا جائزہ لے کر دونوں فریقوں کے لیے فیصلہ درج کرتا ہے۔' },
      { q: 'کیا اسمارٹ ہال اردو میں دستیاب ہے؟', a: 'جی ہاں۔ ایپ اور پورٹل ایک ٹیپ سے انگریزی اور اردو میں بدلتے ہیں۔' },
    ],
    ctaTitle: 'اپنا فلیٹ اسمارٹ ہال پر لائیں',
    ctaText: 'ایک بار رجسٹر کریں، تصدیق کروائیں، اور اپنے ٹرکوں کے مطابق لوڈز پر بولی لگائیں۔',
    footerAbout: 'پاکستان میں سامان کے مالکان، ڈرائیوروں اور فلیٹس کے لیے براہِ راست ترسیل۔',
    footerProduct: 'پروڈکٹ',
    footerPortals: 'پورٹل',
    fleetSignIn: 'فلیٹ سائن اِن',
    adminSignIn: 'ایڈمن سائن اِن',
    how: 'طریقہ کار',
    safety: 'حفاظت',
    faq: 'سوالات',
  },
} as const;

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
  const c = COPY[language === 'UR' ? 'UR' : 'EN'];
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
          <div className={styles.phone} role="img" aria-label={`${c.phoneTitle}: Rawalpindi → Peshawar, ${c.placeBid}`}>
            <span className={styles.phoneTitle}>{c.phoneTitle}</span>
            <div className={styles.phoneCard} data-phone-card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={styles.phoneMeta}>SH-3012</span>
                <span className={styles.chip} style={{ background: 'var(--tone-sky-bg)', color: 'var(--tone-sky-fg)' }}>{c.pending}</span>
              </div>
              <strong>Rawalpindi → Peshawar</strong>
              <span className={styles.phoneMeta}>Cement bags · 16 MT · Flatbed</span>
              <span className={styles.phoneBtn}>{c.placeBid}</span>
            </div>
            <div className={styles.phoneCard} data-phone-card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={styles.phoneMeta}>SH-3019</span>
                <span className={styles.chip} style={{ background: 'var(--saffron-tint)', color: 'var(--tone-amber-fg)' }}>{c.returnLoad}</span>
              </div>
              <strong>Multan → Karachi Port</strong>
              <span className={styles.phoneMeta}>Cotton bales · 18 MT · Flatbed</span>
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
            <span>Pakistan</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
