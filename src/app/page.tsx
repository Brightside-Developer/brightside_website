'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useInView, animate } from 'framer-motion';
import {
  EditorialHero,
  IntroBlock,
  QuoteBand,
  NumberedList,
  Split,
  ThreeUp,
  Photo,
  PhotoBand,
  FAQ,
  CTABand,
  Button,
  TextLink,
} from '@/components/Editorial';
import { SIMULATOR_URL } from '@/lib/site';

const DONATE_URL = 'https://hcb.hackclub.com/donations/start/brightside-finance-foundation';
const PARTNER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSen2UFMA_gdGVF7kvPtPgfNxZbdHvsN_FzYKXegj16Tz1ITDA/viewform?usp=publish-editor';
const CHAPTER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSe_3yaltwL4w-Gu_6H5LtnL9EASQ1pzO48w6ZcTtn8820-UgA/viewform?usp=header';

/* ─── Animated counter ─────────────────────────────────────────────── */
function Counter({ target, suffix = '' }: { target: number; suffix?: string }) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px' });
  useEffect(() => {
    if (!inView) return;
    const ctrl = animate(0, target, {
      duration: 2.2,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setCount(Math.round(v)),
    });
    return () => ctrl.stop();
  }, [inView, target]);
  return <span ref={ref}>{count.toLocaleString()}{suffix}</span>;
}

/* ─── Data ─────────────────────────────────────────────────────────── */
const programs = [
  {
    title: 'Money Sprouts',
    desc: 'Ages 5–10. Story-driven lessons on saving, earning, needs vs. wants, and giving, taught through games and hands-on activities.',
    href: '/courses',
  },
  {
    title: 'Smart Start',
    desc: 'Ages 11–18. Reading your first paycheck, budgeting, building credit, and planning for college.',
    href: '/courses',
  },
  {
    title: 'Financial Foundations',
    desc: 'Adults 18+. Paying down debt, growing an emergency fund, investing, and planning for retirement.',
    href: '/courses',
  },
  {
    title: 'Medical Finances',
    desc: 'How health insurance works, how to dispute a bill, and how to use HSAs and FSAs.',
    href: '/medical',
  },
  {
    title: 'Market Simulator',
    desc: 'Practice investing with $100,000 in virtual cash and live market prices, with no real money at risk.',
    href: SIMULATOR_URL,
  },
];

const feelings = [
  {
    title: 'Free, always',
    desc: 'No fees, no paywalls, no upsells. Every lesson, worksheet, and tool is free, because cost should never be the barrier to learning about money.',
  },
  {
    title: 'Hands-on, not abstract',
    desc: 'You practice with real numbers: a paycheck, a budget, a medical bill, a portfolio. Then you use the same skills on your own finances.',
  },
  {
    title: 'Built for your stage of life',
    desc: 'A seven-year-old and a new graduate need different lessons. Each program is written for its age group and the decisions that come with it.',
  },
];

const faqs = [
  {
    q: 'Is Brightside really free?',
    a: 'Yes. Brightside is a nonprofit and all of our programs, resources, and tools are free to use. We are funded by donations and partnerships.',
  },
  {
    q: 'Who are your programs for?',
    a: 'Everyone from elementary-school kids to adults. Money Sprouts covers ages 5–10, Smart Start covers ages 11–18, and Financial Foundations is for adults.',
  },
  {
    q: 'How does the market simulator work?',
    a: 'Create a free account and you start with $100,000 in virtual cash. Buy and sell real NYSE and NASDAQ stocks at live prices, track your portfolio, and learn how markets move with no real money at risk.',
  },
  {
    q: 'Can Brightside come to my school or organization?',
    a: (
      <>
        Yes. We run workshops and programs with schools, employers, and community groups.{' '}
        <a href={PARTNER_FORM_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 text-primary dark:text-mint">
          Fill out our partnership form
        </a>{' '}
        and we&apos;ll be in touch.
      </>
    ),
  },
  {
    q: 'How do I start a Brightside chapter?',
    a: (
      <>
        Students can bring Brightside to their own community.{' '}
        <a href={CHAPTER_FORM_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 text-primary dark:text-mint">
          Apply to start a chapter
        </a>
        , or explore existing chapters on our chapters page.
      </>
    ),
  },
  {
    q: 'How can I support Brightside?',
    a: 'Donations fund free workshops, curriculum development, and access for underserved communities. You can also volunteer, partner with us, or start a chapter.',
  },
];

/* ─── Page ─────────────────────────────────────────────────────────── */
export default function Home() {
  return (
    <div className="flex flex-col">
      <EditorialHero
        tall
        image={{ src: '/images/home/workshop-hands-up.jpg', alt: 'Elementary students raising their hands during a Brightside financial literacy workshop' }}
        eyebrow="Free · Nonprofit · Est. 2024"
        title={<>Money skills for every chapter of life.</>}
        subtitle="Brightside is a nonprofit teaching practical financial education, from kids saving their first dollar to adults planning for retirement. 100% free."
        actions={
          <>
            <Button href="/courses" variant="light">Explore programs →</Button>
            <TextLink href={SIMULATOR_URL} light>Try the simulator</TextLink>
          </>
        }
      />

      <IntroBlock
        eyebrow="Welcome to Brightside"
        title={<>Financial confidence shouldn&apos;t depend on where you start.</>}
        action={<TextLink href="/about">About us</TextLink>}
      >
        <p>
          Most of us were never taught how money really works: how to budget a paycheck, what credit is,
          or why investing early matters. We learn it the hard way, if at all.
        </p>
        <p>
          Brightside started in Frisco, Texas, in 2024 to change that. Through interactive workshops, practical
          tools, and lessons written for every age, we help students and adults build real confidence with money.
        </p>
      </IntroBlock>

      <PhotoBand
        src="/images/site/spend-or-save-gift.jpg"
        alt="A Brightside volunteer asks students whether to spend or save, as hands go up"
        caption="Spend or save? · Basics of Finance · Corbell Elementary · March 2026"
      />

      <QuoteBand
        quote={<>Financial literacy is the foundation of economic freedom. Every lesson we teach is an investment in someone&apos;s future.</>}
        attribution="Brightside Finance Foundation"
      />

      <NumberedList
        eyebrow={<><span className="font-bold">WHAT</span> we teach</>}
        title="Programs for every age."
        lead="Five ways to learn, from first lessons on saving to managing medical bills and practicing in a live market."
        items={programs}
      />

      <Split
        reverse
        eyebrow="In the classroom"
        title="Lessons kids actually remember."
        action={<TextLink href="/courses">See the curriculum</TextLink>}
        visual={
          <Photo
            src="/images/home/team-basics-of-finance.jpg"
            alt="Brightside volunteers posing in front of the Basics of Finance presentation"
            caption="The Brightside team at Corbell Elementary"
          />
        }
      >
        <p>
          Our workshops are built to be interactive. Students vote on real choices, like whether to spend on candy
          now or save for something bigger, or how to pay for a friend&apos;s birthday gift.
        </p>
        <p>
          We wrap up with a review game, so the ideas stick long after the lesson ends.
        </p>
      </Split>

      <Split
        eyebrow="Our impact"
        title="Real change, measurable results."
        action={<TextLink href="/chapters">Find a chapter near you</TextLink>}
        visual={
          <div className="bg-primary dark:bg-[#0f150e] rounded-[4px] p-10 md:p-14 text-cream">
            <div className="divide-y divide-cream/12">
              {[
                { target: 1900, suffix: '+', label: 'People reached', sub: 'across Texas and beyond' },
                { target: 83, suffix: '%', label: 'Retention rate', sub: 'return for continued learning' },
                { target: 100, suffix: '%', label: 'Free access', sub: 'no fees, no barriers, ever' },
              ].map((s) => (
                <div key={s.label} className="flex items-baseline justify-between gap-6 py-7 first:pt-0 last:pb-0">
                  <span className="font-serif font-black text-[clamp(2.8rem,5vw,4.2rem)] leading-none">
                    <Counter target={s.target} suffix={s.suffix} />
                  </span>
                  <span className="text-right">
                    <span className="block text-mint font-bold text-sm">{s.label}</span>
                    <span className="block font-mono text-[10px] tracking-wide text-cream/45 mt-1">{s.sub}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        }
      >
        <p>
          Since 2024, Brightside chapters and volunteers have taught over 1,900 people how to budget, save, and invest.
        </p>
        <p>
          Most of the people who come to one session come back for more. That&apos;s how we know the lessons are working.
        </p>
      </Split>

      <ThreeUp eyebrow="The Brightside approach" title="What learning with us feels like." items={feelings} />

      <FAQ title="Questions, answered." items={faqs} />

      <CTABand
        image={{ src: '/images/home/workshop-game.jpg', alt: 'Students playing a review game at a Brightside workshop' }}
        eyebrow="Get involved"
        title="Be part of the change."
        text="Your gift funds free workshops, curriculum, and access for underserved communities. Or bring Brightside to your school or organization."
        actions={
          <>
            <Button href={DONATE_URL} variant="light">Give today →</Button>
            <TextLink href={PARTNER_FORM_URL} light>Become a partner</TextLink>
          </>
        }
      />
    </div>
  );
}
