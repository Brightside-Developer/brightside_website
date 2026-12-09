'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import RevealOnScroll from '@/components/RevealOnScroll';

/*
 * Editorial page building blocks.
 *
 * Every section follows the same rhythm: a small eyebrow label, a large serif
 * headline, then a short block of body text. Sections are separated by
 * full-width bands (dark hero, textured quote band, closing CTA band) rather
 * than cards, with generous whitespace in between.
 */

const EASE = [0.16, 1, 0.3, 1] as const;

/** Subtle paper-grain texture, used on quote and CTA bands. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

const isExternal = (href: string) => /^https?:\/\//.test(href);

/* ─── Eyebrow ──────────────────────────────────────────────────────── */
export function Eyebrow({ children, light = false, className = '' }: { children: React.ReactNode; light?: boolean; className?: string }) {
  return (
    <span
      className={`block font-mono text-[11px] tracking-[0.2em] uppercase mb-5 ${
        light ? 'text-mint' : 'text-primary-light dark:text-mint'
      } ${className}`}
    >
      {children}
    </span>
  );
}

/* ─── Text link (uppercase, underlined) ────────────────────────────── */
export function TextLink({ href, children, light = false }: { href: string; children: React.ReactNode; light?: boolean }) {
  const cls = `group inline-flex items-center gap-3 font-sans text-[12px] font-bold tracking-[0.18em] uppercase pb-1.5 border-b-2 transition-colors duration-200 ${
    light
      ? 'text-cream border-mint/60 hover:border-cream'
      : 'text-primary dark:text-[#e8f0e0] border-primary/25 dark:border-mint/40 hover:border-primary dark:hover:border-mint'
  }`;
  const inner = (
    <>
      {children}
      <span className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden>→</span>
    </>
  );
  return isExternal(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
  ) : (
    <Link href={href} className={cls}>{inner}</Link>
  );
}

/* ─── Solid button ─────────────────────────────────────────────────── */
export function Button({ href, children, variant = 'dark' }: { href: string; children: React.ReactNode; variant?: 'dark' | 'light' }) {
  const cls = `inline-flex items-center gap-2.5 font-bold text-sm px-8 py-4 rounded-full transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] ${
    variant === 'light'
      ? 'bg-cream text-primary hover:bg-white hover:shadow-[0_12px_30px_rgba(0,0,0,0.25)]'
      : 'bg-primary dark:bg-primary-light text-cream hover:bg-primary-light hover:shadow-[0_12px_30px_rgba(30,74,36,0.3)]'
  }`;
  return isExternal(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{children}</a>
  ) : (
    <Link href={href} className={cls}>{children}</Link>
  );
}

/* ─── Hero ─────────────────────────────────────────────────────────── */
/**
 * Full-bleed dark hero. Copy sits low and left, over a deep forest field
 * with a soft light bloom, the way a photo hero would read.
 */
export function EditorialHero({
  eyebrow,
  title,
  subtitle,
  actions,
  tall = false,
  image,
}: {
  eyebrow: string;
  title: React.ReactNode;
  subtitle: React.ReactNode;
  actions?: React.ReactNode;
  tall?: boolean;
  /** Optional background photo (path under /public); a forest overlay keeps copy legible. */
  image?: { src: string; alt: string };
}) {
  return (
    <section
      className={`relative overflow-hidden bg-primary dark:bg-[#0f150e] text-cream flex items-end px-6 md:px-16 pb-20 md:pb-24 ${
        tall ? 'min-h-[92vh] pt-40' : 'min-h-[72vh] pt-40'
      }`}
    >
      {image && (
        <>
          <Image src={image.src} alt={image.alt} fill priority sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0f2a14] via-[#0f2a14]/75 to-[#0f2a14]/35" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0f2a14]/80 via-[#0f2a14]/30 to-transparent" />
        </>
      )}
      {/* light bloom + vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_78%_20%,rgba(82,184,122,0.28)_0%,transparent_60%),radial-gradient(ellipse_60%_60%_at_0%_100%,rgba(0,0,0,0.35)_0%,transparent_70%)] pointer-events-none" />
      <div className="absolute inset-0 opacity-[0.18] mix-blend-overlay pointer-events-none" style={{ backgroundImage: GRAIN }} />
      <div className="absolute left-6 md:left-16 right-6 md:right-16 bottom-0 h-px bg-cream/12" />

      <motion.div
        initial="hidden"
        animate="visible"
        variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.1 } } }}
        className="relative z-10 w-full max-w-[1200px] mx-auto"
      >
        <motion.div variants={{ hidden: { opacity: 0, y: 14 }, visible: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } } }}>
          <Eyebrow light>{eyebrow}</Eyebrow>
        </motion.div>
        <motion.h1
          variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE } } }}
          className="font-serif font-black text-[clamp(2.9rem,7vw,6.5rem)] leading-[0.98] tracking-[-0.03em] max-w-[14ch] mb-8"
        >
          {title}
        </motion.h1>
        <motion.div
          variants={{ hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } } }}
          className="flex flex-col md:flex-row md:items-end md:justify-between gap-8"
        >
          <p className="text-lg md:text-xl leading-relaxed text-cream/75 max-w-[560px]">{subtitle}</p>
          {actions && <div className="flex flex-wrap items-center gap-6 shrink-0">{actions}</div>}
        </motion.div>
      </motion.div>
    </section>
  );
}

/* ─── Intro block ──────────────────────────────────────────────────── */
/** Long-form editorial opening: headline on the left, paragraphs on the right. */
export function IntroBlock({
  eyebrow,
  title,
  children,
  action,
  tone = 'warm',
}: {
  eyebrow: string;
  title: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
  tone?: 'warm' | 'cream';
}) {
  return (
    <section
      className={`px-6 md:px-16 py-28 md:py-36 transition-colors duration-200 ${
        tone === 'cream' ? 'bg-cream dark:bg-[#151a14]' : 'bg-warm-white dark:bg-[#1a1f1a]'
      }`}
    >
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-12 lg:gap-24">
        <RevealOnScroll>
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 className="font-serif font-black text-[clamp(2.2rem,4.2vw,3.8rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0]">
            {title}
          </h2>
        </RevealOnScroll>
        <RevealOnScroll delay={0.1}>
          <div className="lg:pt-10 space-y-6 text-[17px] leading-[1.8] text-[#4a5647] dark:text-[#9db396] max-w-[540px]">
            {children}
          </div>
          {action && <div className="mt-10">{action}</div>}
        </RevealOnScroll>
      </div>
    </section>
  );
}

/* ─── Quote band ───────────────────────────────────────────────────── */
export function QuoteBand({ quote, attribution }: { quote: React.ReactNode; attribution?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-secondary-light dark:bg-[#232a21] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
      <div className="absolute inset-0 opacity-[0.35] dark:opacity-[0.25] mix-blend-multiply dark:mix-blend-overlay pointer-events-none" style={{ backgroundImage: GRAIN }} />
      <RevealOnScroll>
        <figure className="relative z-10 max-w-[980px] mx-auto text-center">
          <span className="block font-serif text-[6rem] leading-[0.6] text-primary/20 dark:text-mint/25 select-none mb-6" aria-hidden>“</span>
          <blockquote className="font-serif font-bold text-[clamp(1.6rem,3.4vw,2.9rem)] leading-[1.3] tracking-[-0.01em] text-primary dark:text-[#e8f0e0]">
            {quote}
          </blockquote>
          {attribution && (
            <figcaption className="mt-10 font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint">
              {attribution}
            </figcaption>
          )}
        </figure>
      </RevealOnScroll>
    </section>
  );
}

/* ─── Numbered list ("what we do") ─────────────────────────────────── */
export interface ListItem {
  title: string;
  desc: React.ReactNode;
  href?: string;
  onClick?: () => void;
}

export function NumberedList({
  eyebrow,
  title,
  lead,
  items,
  footnote,
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  lead?: React.ReactNode;
  items: ListItem[];
  footnote?: React.ReactNode;
}) {
  return (
    <section className="bg-warm-white dark:bg-[#1a1f1a] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[0.85fr_1.15fr] gap-12 lg:gap-24">
        <RevealOnScroll>
          <div className="lg:sticky lg:top-32">
            <Eyebrow>{eyebrow}</Eyebrow>
            <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-6">
              {title}
            </h2>
            {lead && <p className="text-[17px] leading-[1.8] text-[#4a5647] dark:text-[#9db396] max-w-[440px]">{lead}</p>}
          </div>
        </RevealOnScroll>

        <div>
          <ol className="border-t border-primary/15 dark:border-mint/15">
            {items.map((item, i) => {
              const body = (
                <div className="group grid grid-cols-[3.25rem_1fr_auto] gap-4 items-baseline py-8 border-b border-primary/15 dark:border-mint/15">
                  <span className="font-mono text-[12px] tracking-[0.12em] text-primary-light/70 dark:text-mint/70">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <h3 className="font-serif font-bold text-[1.45rem] md:text-[1.65rem] leading-tight text-primary dark:text-[#e8f0e0] mb-2 group-hover:text-primary-light dark:group-hover:text-mint transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-[15px] leading-relaxed text-[#5b6658] dark:text-[#8fa887] max-w-[520px]">{item.desc}</p>
                  </div>
                  {(item.href || item.onClick) && (
                    <span className="text-primary/40 dark:text-mint/50 text-lg transition-transform duration-200 group-hover:translate-x-1" aria-hidden>→</span>
                  )}
                </div>
              );
              return (
                <RevealOnScroll key={item.title} delay={i * 0.05}>
                  <li>
                    {item.onClick ? (
                      <button type="button" onClick={item.onClick} className="w-full text-left cursor-pointer">{body}</button>
                    ) : item.href ? (
                      isExternal(item.href) ? (
                        <a href={item.href} target="_blank" rel="noopener noreferrer">{body}</a>
                      ) : (
                        <Link href={item.href}>{body}</Link>
                      )
                    ) : (
                      body
                    )}
                  </li>
                </RevealOnScroll>
              );
            })}
          </ol>
          {footnote && <p className="mt-6 text-xs leading-relaxed text-[#8a9387] dark:text-[#6b7d65] max-w-[560px]">{footnote}</p>}
        </div>
      </div>
    </section>
  );
}

/* ─── Three-up ("what this feels like") ───────────────────────────── */
export function ThreeUp({
  eyebrow,
  title,
  items,
  tone = 'cream',
}: {
  eyebrow?: string;
  title: React.ReactNode;
  items: { title: string; desc: React.ReactNode }[];
  tone?: 'warm' | 'cream';
}) {
  return (
    <section
      className={`px-6 md:px-16 py-28 md:py-32 transition-colors duration-200 ${
        tone === 'cream' ? 'bg-cream dark:bg-[#151a14]' : 'bg-warm-white dark:bg-[#1a1f1a]'
      }`}
    >
      <div className="max-w-[1200px] mx-auto">
        <RevealOnScroll>
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-16 max-w-[18ch]">
            {title}
          </h2>
        </RevealOnScroll>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-10">
          {items.map((item, i) => (
            <RevealOnScroll key={item.title} delay={i * 0.08}>
              <div className="border-t-2 border-primary dark:border-mint pt-7">
                <h3 className="font-serif font-bold text-[1.5rem] leading-tight text-primary dark:text-[#e8f0e0] mb-4">{item.title}</h3>
                <p className="text-[15px] leading-[1.8] text-[#5b6658] dark:text-[#8fa887]">{item.desc}</p>
              </div>
            </RevealOnScroll>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─── Split (visual + text) ────────────────────────────────────────── */
export function Split({
  eyebrow,
  title,
  children,
  action,
  visual,
  reverse = false,
}: {
  eyebrow: string;
  title: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
  visual: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <section className="bg-warm-white dark:bg-[#1a1f1a] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-14 lg:gap-24 items-center">
        <RevealOnScroll className={reverse ? 'lg:order-2' : ''}>{visual}</RevealOnScroll>
        <RevealOnScroll delay={0.1}>
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-7">
            {title}
          </h2>
          <div className="space-y-5 text-[17px] leading-[1.8] text-[#4a5647] dark:text-[#9db396] max-w-[520px]">{children}</div>
          {action && <div className="mt-10">{action}</div>}
        </RevealOnScroll>
      </div>
    </section>
  );
}

/* ─── FAQ accordion ────────────────────────────────────────────────── */
export function FAQ({
  eyebrow = 'Frequently asked questions',
  title,
  items,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  items: { q: string; a: React.ReactNode }[];
}) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="bg-cream dark:bg-[#151a14] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-12 lg:gap-24">
        <RevealOnScroll>
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0]">
            {title}
          </h2>
        </RevealOnScroll>
        <RevealOnScroll delay={0.1}>
          <div className="border-t border-primary/15 dark:border-mint/15">
            {items.map((item, i) => {
              const isOpen = open === i;
              return (
                <div key={item.q} className="border-b border-primary/15 dark:border-mint/15">
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-6 py-6 text-left cursor-pointer group"
                  >
                    <span className="font-serif font-bold text-lg md:text-xl text-primary dark:text-[#e8f0e0] group-hover:text-primary-light dark:group-hover:text-mint transition-colors">
                      {item.q}
                    </span>
                    <span
                      className={`shrink-0 w-8 h-8 rounded-full border border-primary/25 dark:border-mint/30 flex items-center justify-center text-primary dark:text-mint transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`}
                      aria-hidden
                    >
                      +
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease: EASE }}
                        className="overflow-hidden"
                      >
                        <div className="pb-7 pr-14 text-[15px] leading-[1.8] text-[#5b6658] dark:text-[#8fa887]">{item.a}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}

/* ─── Closing CTA band ─────────────────────────────────────────────── */
export function CTABand({
  eyebrow,
  title,
  text,
  actions,
  image,
}: {
  eyebrow: string;
  title: React.ReactNode;
  text: React.ReactNode;
  actions: React.ReactNode;
  image?: { src: string; alt: string };
}) {
  return (
    <section className="relative overflow-hidden bg-primary dark:bg-[#0f150e] text-cream px-6 md:px-16 py-28 md:py-36">
      {image && (
        <>
          <Image src={image.src} alt={image.alt} fill sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 bg-[#0f2a14]/80" />
        </>
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_90%_at_50%_120%,rgba(82,184,122,0.3)_0%,transparent_65%)] pointer-events-none" />
      <div className="absolute inset-0 opacity-[0.18] mix-blend-overlay pointer-events-none" style={{ backgroundImage: GRAIN }} />
      <RevealOnScroll>
        <div className="relative z-10 max-w-[760px] mx-auto text-center">
          <Eyebrow light>{eyebrow}</Eyebrow>
          <h2 className="font-serif font-black text-[clamp(2.4rem,5vw,4.4rem)] leading-[1.02] tracking-[-0.025em] mb-6">{title}</h2>
          <p className="text-lg leading-relaxed text-cream/70 mb-11 max-w-[560px] mx-auto">{text}</p>
          <div className="flex flex-wrap items-center justify-center gap-6">{actions}</div>
        </div>
      </RevealOnScroll>
    </section>
  );
}

/* ─── Photo ────────────────────────────────────────────────────────── */
export function Photo({ src, alt, ratio = 'aspect-[4/3]', caption }: { src: string; alt: string; ratio?: string; caption?: React.ReactNode }) {
  return (
    <figure>
      <div className={`relative ${ratio} overflow-hidden rounded-[4px] bg-primary/10`}>
        <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
      </div>
      {caption && (
        <figcaption className="mt-4 font-mono text-[11px] tracking-[0.14em] uppercase text-[#7a8577] dark:text-[#7d9276]">{caption}</figcaption>
      )}
    </figure>
  );
}

/* ─── Full-width photo band ────────────────────────────────────────── */
export function PhotoBand({ src, alt, caption }: { src: string; alt: string; caption?: React.ReactNode }) {
  return (
    <section className="bg-warm-white dark:bg-[#1a1f1a] px-6 md:px-16 pb-28 md:pb-36 transition-colors duration-200">
      <RevealOnScroll>
        <figure className="max-w-[1200px] mx-auto">
          <div className="relative aspect-[16/9] md:aspect-[21/9] overflow-hidden rounded-[4px] bg-primary/10">
            <Image src={src} alt={alt} fill sizes="(min-width: 1280px) 1200px, 100vw" className="object-cover" />
          </div>
          {caption && (
            <figcaption className="mt-4 font-mono text-[11px] tracking-[0.14em] uppercase text-[#7a8577] dark:text-[#7d9276]">{caption}</figcaption>
          )}
        </figure>
      </RevealOnScroll>
    </section>
  );
}
