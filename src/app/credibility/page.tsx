'use client';

import React from 'react';
import Image from 'next/image';
import RevealOnScroll from '@/components/RevealOnScroll';
import { Eyebrow, CTABand, Button, TextLink } from '@/components/Editorial';

interface Backer {
  name: string;
  /** Square headshot under /public. */
  photo: string;
  /** Titles and affiliations, one per line. */
  titles: string[];
  /** What they have done with or for Brightside, or relevant background. */
  note: string;
}

const backers: Backer[] = [
  {
    name: 'Dr. Anand R. Marri',
    photo: '/images/backers/anand-marri.jpg',
    titles: [
      'Former Vice President, Federal Reserve Bank of New York',
      'Professor of Economic Education, Teachers College, Columbia University',
    ],
    note: 'Helped shape our product ideas. He also headlined an FFI workshop, speaking directly to our students about why economic education matters.',
  },
  {
    name: 'Wayne Dominick',
    photo: '/images/backers/wayne-dominick.jpg',
    titles: ['Director, 3to1 Foundation'],
    note: 'Helped us with outreach and connected us with community events. He leads the 3to1 Foundation, a Frisco financial literacy nonprofit that runs free seminars for people of all ages.',
  },
  {
    name: 'Brendren Austin',
    photo: '/images/backers/brendren-austin.jpg',
    titles: ['CPA, Financial Planner, Cain, Watters & Associates', 'Board Member, 3to1 Foundation'],
    note: 'Helped us build our national chapters. He also volunteers with the 3to1 Foundation teaching students basic investment principles, and was nominated as Volunteer of the Year by D CEO Magazine for his work in financial education.',
  },
];

interface SchoolContact {
  name: string;
  /** e.g. "Principal" or "School Counselor". */
  role: string;
  /** Headshot under /public, e.g. /images/schools/corbell-principal.jpg. Initials are shown without one. */
  photo?: string;
}

interface School {
  name: string;
  location: string;
  date?: string;
  /** Photo of the school or of our workshop there, under /public. A placeholder is shown without one. */
  image?: string;
  /** CSS object-position for the photo crop, e.g. 'top'. Defaults to center. */
  imagePosition?: string;
  /** One or two sentences about the school and the workshop Brightside ran there. */
  description: string;
  /** The principal and/or counselor who hosted us. Leave empty until confirmed. */
  contacts: SchoolContact[];
}

/** Elementary schools where Brightside has run a workshop. */
const schools: School[] = [
  {
    name: 'Corbell Elementary',
    location: 'Frisco, TX',
    date: 'March 2026',
    image: '/images/schools/corbell.jpg',
    description:
      'A Frisco ISD elementary school where our volunteers taught Basics of Finance, covering needs and wants, reasons to save, and a round of spend-or-save questions.',
    contacts: [],
  },
  {
    name: 'Sparks Elementary',
    location: 'Frisco, TX',
    image: '/images/schools/sparks.jpg',
    description: 'A Frisco ISD elementary school where Brightside volunteers led a financial literacy workshop.',
    contacts: [],
  },
  {
    name: 'Nichols Elementary',
    location: 'Frisco, TX',
    image: '/images/schools/nichols.jpg',
    description: 'A Frisco ISD elementary school where Brightside volunteers led a financial literacy workshop.',
    contacts: [],
  },
  {
    name: 'Fisher Elementary',
    location: 'Frisco, TX',
    image: '/images/schools/fisher.jpg',
    description: 'A Frisco ISD elementary school that held a storytime with our picture book, Adventures in Savings City.',
    contacts: [],
  },
  {
    name: 'Bledsoe Elementary',
    location: 'Frisco, TX',
    image: '/images/schools/bledsoe.jpg',
    imagePosition: 'top',
    description: 'A Frisco ISD elementary school where Brightside volunteers led a financial literacy workshop.',
    contacts: [],
  },
];

function initials(name: string) {
  return name
    .replace(/^(Mr|Mrs|Ms|Dr)\.?\s+/i, '')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export default function Credibility() {
  return (
    <div className="flex flex-col">

      {/* Backers */}
      <section className="bg-cream dark:bg-[#151a14] px-6 md:px-16 pt-40 md:pt-48 pb-28 md:pb-36 transition-colors duration-200">
        <div className="max-w-[1200px] mx-auto">
          <RevealOnScroll>
            <Eyebrow>Credibility · Backed by</Eyebrow>
            <h1 className="font-serif font-black text-[clamp(2.6rem,5.5vw,4.8rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-16">
              The people behind our work.
            </h1>
          </RevealOnScroll>

          <div className="border-t border-primary/15 dark:border-mint/15">
            {backers.map((b, i) => (
              <RevealOnScroll key={b.name} delay={i * 0.06}>
                <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-8 items-center py-12 border-b border-primary/15 dark:border-mint/15">
                  <div className="relative w-[160px] h-[160px] md:w-[200px] md:h-[200px] rounded-full overflow-hidden border-2 border-primary/10 dark:border-mint/20 bg-primary">
                    <Image src={b.photo} alt={b.name} fill sizes="200px" className="object-cover" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-[1.9rem] leading-tight text-primary dark:text-[#e8f0e0] mb-3">{b.name}</h3>
                    <ul className="mb-5 space-y-1">
                      {b.titles.map((t) => (
                        <li key={t} className="font-mono text-[11px] tracking-[0.16em] uppercase text-primary-light dark:text-mint">
                          {t}
                        </li>
                      ))}
                    </ul>
                    <p className="text-[16px] leading-relaxed text-[#5b6658] dark:text-[#8fa887] max-w-[680px]">{b.note}</p>
                  </div>
                </div>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>



      {/* Schools */}
      <section className="bg-warm-white dark:bg-[#1a1f1a] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
        <div className="max-w-[1200px] mx-auto">
          <RevealOnScroll>
            <Eyebrow>In the classroom</Eyebrow>
            <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-6">
              Schools we&apos;ve taught at.
            </h2>
            <p className="text-lg leading-relaxed text-[#5b6658] dark:text-[#8fa887] max-w-[620px] mb-14">
              Elementary schools where Brightside volunteers have led financial literacy workshops.
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {schools.map((s, i) => (
              <RevealOnScroll key={s.name} delay={i * 0.05}>
                <article className="h-full flex flex-col bg-white dark:bg-[#242924] border border-primary/10 dark:border-mint/10 rounded-2xl overflow-hidden">
                  <div className="relative aspect-[3/2] bg-primary dark:bg-[#0f150e]">
                    {s.image ? (
                      <Image src={s.image} alt={`Brightside at ${s.name}`} fill sizes="(min-width:1024px) 380px, (min-width:640px) 50vw, 100vw" className="object-cover" style={{ objectPosition: s.imagePosition ?? 'center' }} />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-cream/80 font-black text-5xl tracking-tight">
                        {s.name.split(' ')[0]}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 flex flex-col p-7">
                  <span className="block font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-3">
                    {s.location}
                    {s.date ? ` · ${s.date}` : ''}
                  </span>
                  <h3 className="font-serif font-bold text-2xl text-primary dark:text-[#e8f0e0] mb-3">{s.name}</h3>
                  <p className="text-[15px] leading-relaxed text-[#5b6658] dark:text-[#8fa887] mb-6">{s.description}</p>
                  {s.contacts.length > 0 && (
                    <ul className="mt-auto pt-6 border-t border-primary/10 dark:border-mint/10 space-y-4">
                      {s.contacts.map((c) => (
                        <li key={c.name} className="flex items-center gap-4">
                          <div className="relative w-14 h-14 shrink-0 rounded-full overflow-hidden bg-primary dark:bg-mint/15 text-cream dark:text-mint flex items-center justify-center font-bold">
                            {c.photo ? (
                              <Image src={c.photo} alt={`${c.name}, ${c.role}`} fill sizes="56px" className="object-cover" />
                            ) : (
                              initials(c.name)
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-primary dark:text-[#e8f0e0] leading-tight">{c.name}</div>
                            <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-primary-light dark:text-mint mt-1">{c.role}</div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  </div>
                </article>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      <CTABand
        eyebrow="Work with us"
        title="Bring Brightside to your school."
        text="Invite our volunteers to lead a free financial literacy workshop for your students."
        actions={
          <>
            <Button href="/partnerships" variant="light">Partner with us →</Button>
            <TextLink href="/about" light>Meet the team</TextLink>
          </>
        }
      />
    </div>
  );
}
