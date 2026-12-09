'use client';

import React from 'react';
import RevealOnScroll from '@/components/RevealOnScroll';
import {
  EditorialHero,
  IntroBlock,
  QuoteBand,
  NumberedList,
  ThreeUp,
  CTABand,
  Button,
  TextLink,
  Eyebrow,
  PhotoBand,
} from '@/components/Editorial';

const PARTNER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSen2UFMA_gdGVF7kvPtPgfNxZbdHvsN_FzYKXegj16Tz1ITDA/viewform?usp=publish-editor';

const partners = [
  {
    name: 'Financial Freedom Initiative',
    location: 'NY',
    image: '/financialfreedominitiative.jpg',
    desc: 'A nonprofit dedicated to providing financial coaching and mentorship programs for underserved youth across the southern United States.',
    linkLabel: 'View Instagram',
    href: 'https://www.instagram.com/financial.freedom.initiative/',
  },
];

const offerings = [
  {
    title: 'Workshops for schools',
    desc: 'Age-appropriate sessions on saving, budgeting, credit, and investing, taught in classrooms or after school.',
  },
  {
    title: 'Employer & community sessions',
    desc: 'Practical money workshops for employees, families, and community groups, tailored to the audience.',
  },
  {
    title: 'Co-created programs',
    desc: 'Combine your organization’s reach with our curriculum to build programs your community actually needs.',
  },
  {
    title: 'Speaking engagements',
    desc: 'Talks on financial literacy for events, conferences, and youth gatherings.',
  },
  {
    title: 'Shared resources',
    desc: 'Free access to our courses, worksheets, and market simulator for the people you serve.',
  },
];

const feelings = [
  {
    title: 'Aligned on mission',
    desc: 'We partner with organizations that share our goal of making financial literacy accessible to everyone, not as a marketing exercise.',
  },
  {
    title: 'Light lift for you',
    desc: 'We bring the curriculum, the materials, and the instructors. You bring the people and the space.',
  },
  {
    title: 'Impact you can see',
    desc: 'Every partnership extends free financial education to more people, and we share what we learn along the way.',
  },
];

export default function Partnerships() {
  return (
    <div className="flex flex-col">
      <EditorialHero
        image={{ src: '/images/site/volunteer-with-class.jpg', alt: 'Students raise their hands as a Brightside volunteer walks through the class' }}
        eyebrow="Partnerships"
        title={<>Together, we go further.</>}
        subtitle="We partner with organizations that share our mission of making financial literacy accessible to everyone."
        actions={<Button href={PARTNER_FORM_URL} variant="light">Partner with us →</Button>}
      />

      <IntroBlock
        eyebrow="Why we partner"
        title={<>Financial education reaches further when we build it together.</>}
        action={<TextLink href="/about">Learn about us</TextLink>}
      >
        <p>
          No single organization can close the financial literacy gap alone. Schools, nonprofits, and employers
          already have the trust of the communities they serve. We bring free, practical curriculum and people
          ready to teach it.
        </p>
        <p>
          Each partner brings its own expertise and community connections, and each one helps us reach people
          we couldn&apos;t reach on our own.
        </p>
      </IntroBlock>

      <PhotoBand
        src="/images/site/team-break.jpg"
        alt="Brightside volunteers preparing between workshop sessions"
        caption="Brightside volunteers between sessions · Corbell Elementary"
      />

      <QuoteBand
        quote={<>Every partnership is another community where money skills are taught, not left to chance.</>}
        attribution="Brightside Finance Foundation"
      />

      <NumberedList
        eyebrow={<><span className="font-bold">HOW</span> we work together</>}
        title="What partnership looks like."
        lead="Every partnership is shaped around the people you serve. Here are the most common ways we work together."
        items={offerings}
      />

      {/* Current partners */}
      <section className="bg-cream dark:bg-[#151a14] px-6 md:px-16 py-28 md:py-36 transition-colors duration-200">
        <div className="max-w-[1200px] mx-auto">
          <RevealOnScroll>
            <Eyebrow>Our partners</Eyebrow>
            <h2 className="font-serif font-black text-[clamp(2.2rem,4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-16">
              Organizations we work with.
            </h2>
          </RevealOnScroll>

          <div className="border-t border-primary/15 dark:border-mint/15">
            {partners.map((p, i) => (
              <RevealOnScroll key={p.name} delay={i * 0.06}>
                <div className="grid grid-cols-1 md:grid-cols-[120px_1fr_auto] gap-8 items-center py-10 border-b border-primary/15 dark:border-mint/15">
                  <div className="w-[96px] h-[96px] rounded-full overflow-hidden border border-primary/10 dark:border-mint/15 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <span className="block font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-2">{p.location}</span>
                    <h3 className="font-serif font-bold text-[1.8rem] leading-tight text-primary dark:text-[#e8f0e0] mb-3">{p.name}</h3>
                    <p className="text-[15px] leading-relaxed text-[#5b6658] dark:text-[#8fa887] max-w-[620px]">{p.desc}</p>
                  </div>
                  <TextLink href={p.href}>{p.linkLabel}</TextLink>
                </div>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      <ThreeUp tone="warm" eyebrow="Working with Brightside" title="What partnering feels like." items={feelings} />

      <CTABand
        eyebrow="Become a partner"
        title="Bring Brightside to your community."
        text="Bring Brightside to your school, employer, or organization with custom workshops, resources, and collaborative programs."
        actions={
          <>
            <Button href={PARTNER_FORM_URL} variant="light">Partner with us →</Button>
            <TextLink href="/about" light>Learn about us</TextLink>
          </>
        }
      />
    </div>
  );
}
