'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PageHero from '@/components/PageHero';
import RevealOnScroll from '@/components/RevealOnScroll';
import { AnimatePresence, motion } from 'framer-motion';
import { FaCircleCheck, FaRegCircle, FaArrowRight } from 'react-icons/fa6';
import { programs, findLesson, isProgramId, lessonCount, lessonHref, type ProgramId } from '@/data/curriculum';
import { useCourseProgress } from '@/lib/courseProgress';

interface Theme {
  tagClass: string;
  headerBg: string;
  iconBg: string;
  dotBg: string;
  typeBg: string;
  typeText: string;
}

const THEMES: Record<ProgramId, Theme> = {
  'money-sprouts': {
    tagClass: 'tag-mint dark:bg-mint/20 dark:text-mint',
    headerBg: 'border-mint/20 dark:border-mint/10',
    iconBg: 'bg-mint/15 dark:bg-mint/25',
    dotBg: 'bg-mint dark:bg-mint',
    typeBg: 'bg-mint/12 dark:bg-mint/15',
    typeText: 'text-sage dark:text-mint',
  },
  'smart-start': {
    tagClass: 'tag-gold dark:bg-gold/20 dark:text-gold-light',
    headerBg: 'border-gold/20 dark:border-gold/10',
    iconBg: 'bg-gold/15 dark:bg-gold/25',
    dotBg: 'bg-gold dark:bg-gold',
    typeBg: 'bg-gold/12 dark:bg-gold/15',
    typeText: 'text-[#8a6a10] dark:text-gold-light',
  },
  'financial-foundations': {
    tagClass: 'tag-rust dark:bg-rust/20 dark:text-rust',
    headerBg: 'border-primary/20 dark:border-mint/10',
    iconBg: 'bg-primary/8 dark:bg-mint/15',
    dotBg: 'bg-sage dark:bg-mint',
    typeBg: 'bg-primary/5 dark:bg-mint/8',
    typeText: 'text-sage dark:text-mint',
  },
};

export default function Courses() {
  const [activeTab, setActiveTab] = useState<ProgramId>('money-sprouts');
  const [justFinished, setJustFinished] = useState<ProgramId | null>(null);
  const { progress, loaded, isComplete, programStats, nextLesson } = useCourseProgress();

  // Open the program from ?program=, otherwise the one the learner was last in.
  const [tabChosen, setTabChosen] = useState(false);
  useEffect(() => {
    if (!loaded || tabChosen) return;
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('program');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isProgramId(fromUrl)) setActiveTab(fromUrl);
    else if (progress.lastProgram) setActiveTab(progress.lastProgram);
    if (isProgramId(fromUrl) && params.get('done') === '1') setJustFinished(fromUrl);
    setTabChosen(true);
  }, [loaded, tabChosen, progress.lastProgram]);

  const resume = progress.lastProgram && progress.lastLesson ? findLesson(progress.lastProgram, progress.lastLesson) : undefined;
  const resumeStats = resume ? programStats(resume.program.id) : null;
  const resumeComplete = resume ? isComplete(resume.program.id, resume.lesson.slug) : false;
  // If they finished the lesson they were on, send them to their next unfinished one instead.
  const resumeTarget = resume && resumeComplete ? nextLesson(resume.program.id) ?? resume : resume;

  const outcomes = [
    'Build and stick to a monthly budget',
    'Understand your credit score and improve it',
    'Open and manage a savings account',
    'Start an emergency fund from scratch',
    'Understand investing and compound growth',
    'Navigate health insurance and medical bills',
    'Create a debt payoff strategy',
    'Plan confidently for retirement',
  ];

  const activeProgram = programs.find((p) => p.id === activeTab)!;
  const activeIdx = programs.findIndex((p) => p.id === activeTab);
  const theme = THEMES[activeProgram.id];
  const activeStats = programStats(activeProgram.id);
  const activeNext = nextLesson(activeProgram.id);
  const activeHref = activeNext ? lessonHref(activeProgram.id, activeNext.lesson.slug) : '/courses';
  const startLabel = activeStats.done === 0 ? 'Start this program' : activeStats.done === activeStats.total ? 'Review program' : 'Continue program';

  return (
    <div className="flex flex-col bg-warm-white dark:bg-[#1a1f1a]">
      {/* --- HERO --- */}
      <PageHero
        eyebrow="Full Curriculum"
        title={<>Three programs. <span className="text-rust dark:text-mint">One mission.</span></>}
        description="Every Brightside curriculum is built by certified educators and financial professionals, designed for the real money challenges people face at each stage of life."
        image={{ src: '/images/site/what-is-financial-literacy.jpg', alt: 'Brightside volunteers teaching a lesson on what financial literacy is' }}
      />

      {/* --- CONTINUE / FINISHED --- */}
      <div className="px-6 md:px-16 pt-10 pb-0">
        <div className="max-w-[1200px] mx-auto space-y-4">
          {justFinished && (
            <div className="p-5 bg-mint/12 border border-mint/40 rounded-2xl flex gap-3 items-center text-sm text-primary dark:text-[#e8f0e0]">
              <FaCircleCheck className="text-mint shrink-0" />
              <span>
                You finished <strong>{programs.find((p) => p.id === justFinished)?.name}</strong>. Nice work! Review any lesson below, or start another program.
              </span>
            </div>
          )}
          {loaded && resumeTarget && resumeStats && (
            <div className="bg-primary dark:bg-[#0f150e] text-cream rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center gap-6 justify-between relative overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_90%_at_90%_10%,rgba(82,184,122,0.25)_0%,transparent_60%)] pointer-events-none" />
              <div className="relative z-10 min-w-0">
                <span className="block font-mono text-[10px] tracking-[0.2em] uppercase text-mint mb-2">Continue where you left off</span>
                <h2 className="font-serif font-black text-2xl md:text-3xl leading-tight mb-1">{resumeTarget.lesson.title}</h2>
                <p className="text-sm text-cream/65">
                  {resumeTarget.program.name} · Module {String(resumeTarget.moduleIndex + 1).padStart(2, '0')}: {resumeTarget.module.title}
                </p>
                <div className="flex items-center gap-3 mt-4 max-w-[360px]">
                  <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                    <div className="h-full bg-mint rounded-full" style={{ width: `${resumeStats.percent}%` }} />
                  </div>
                  <span className="font-mono text-[11px] text-cream/60 shrink-0">{resumeStats.done}/{resumeStats.total} lessons</span>
                </div>
              </div>
              <Link
                href={lessonHref(resumeTarget.program.id, resumeTarget.lesson.slug)}
                className="relative z-10 shrink-0 inline-flex items-center justify-center gap-2.5 bg-cream text-primary font-bold text-sm px-7 py-3.5 rounded-full transition-all hover:-translate-y-0.5 hover:bg-white"
              >
                Resume lesson <FaArrowRight className="text-xs" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* --- MAIN LAYOUT --- */}
      <div className="px-6 md:px-16 py-12 pb-24">
        <div className="max-w-[1200px] mx-auto">

          {/* Mobile tab strip */}
          <div className="lg:hidden mb-8">
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1">
              {programs.map((prog, i) => (
                <button
                  key={prog.id}
                  onClick={() => setActiveTab(prog.id)}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer transition-all duration-200 shrink-0 ${
                    activeTab === prog.id
                      ? 'bg-primary dark:bg-primary-light text-cream shadow-sm'
                      : 'bg-white dark:bg-[#242924] text-primary dark:text-[#e8f0e0] border border-primary/10 dark:border-mint/10 hover:border-primary/25 dark:hover:border-mint/25'
                  }`}
                >
                  <span className={`font-mono text-[10px] font-bold ${activeTab === prog.id ? 'text-cream/60' : 'text-[#9ca3af] dark:text-[#6b7d65]'}`}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {prog.name}
                </button>
              ))}
            </div>
          </div>

          {/* Desktop: sidebar + content */}
          <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-10 lg:items-start">

            {/* Sidebar nav */}
            <aside className="hidden lg:block sticky top-[88px]">
              <div className="flex flex-col">
                <span className="font-mono text-[9px] tracking-[0.2em] uppercase text-[#9ca3af] dark:text-[#6b7d65] mb-3 px-4">Programs</span>
                {programs.map((prog, i) => {
                  const isActive = activeTab === prog.id;
                  return (
                    <button
                      key={prog.id}
                      onClick={() => setActiveTab(prog.id)}
                      className={`group relative flex items-start gap-3.5 px-4 py-4 rounded-xl text-left cursor-pointer transition-all duration-200 mb-1 ${
                        isActive
                          ? 'bg-primary dark:bg-[#1e2b1c] shadow-sm'
                          : 'hover:bg-primary/5 dark:hover:bg-mint/5'
                      }`}
                    >
                      {isActive && (
                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-8 bg-mint rounded-r-full" />
                      )}
                      <span className={`font-mono text-[11px] font-bold mt-0.5 shrink-0 transition-colors ${
                        isActive ? 'text-mint' : 'text-[#9ca3af] dark:text-[#6b7d65] group-hover:text-primary-light dark:group-hover:text-mint'
                      }`}>
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className={`font-bold text-sm mb-0.5 transition-colors leading-tight ${
                          isActive ? 'text-cream' : 'text-primary dark:text-[#e8f0e0]'
                        }`}>
                          {prog.name}
                        </div>
                        <div className={`text-[11px] leading-snug transition-colors ${
                          isActive ? 'text-cream/55' : 'text-[#9ca3af] dark:text-[#6b7d65]'
                        }`}>
                          {prog.tag}
                        </div>
                        <div className={`font-mono text-[10px] mt-1.5 transition-colors ${
                          isActive ? 'text-mint/80' : 'text-[#9ca3af] dark:text-[#6b7d65]'
                        }`}>
                          {prog.modules.length} modules · {lessonCount(prog)} lessons
                        </div>
                        {programStats(prog.id).done > 0 && (
                          <div className="flex items-center gap-2 mt-2">
                            <div className={`flex-1 h-1 rounded-full overflow-hidden ${isActive ? 'bg-white/15' : 'bg-primary/10 dark:bg-mint/10'}`}>
                              <div className="h-full bg-mint rounded-full" style={{ width: `${programStats(prog.id).percent}%` }} />
                            </div>
                            <span className={`font-mono text-[10px] ${isActive ? 'text-cream/60' : 'text-[#9ca3af] dark:text-[#6b7d65]'}`}>
                              {programStats(prog.id).percent}%
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}

                <div className="mt-5 px-4 pt-5 border-t border-primary/8 dark:border-mint/8">
                  <Link
                    href={activeHref}
                    className="w-full flex items-center justify-center gap-2 bg-primary dark:bg-primary-light hover:bg-primary-light dark:hover:bg-sage text-cream font-bold text-xs py-3 rounded-full transition-all hover:shadow-md"
                  >
                    {startLabel}
                  </Link>
                </div>
              </div>
            </aside>

            {/* Program content */}
            <div className="min-w-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeProgram.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                >
                  {/* Program header */}
                  <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-7 mb-8 border-b ${theme.headerBg}`}>
                    <div className="flex gap-4 items-center">
                      <div className={`w-[60px] h-[60px] rounded-[16px] flex items-center justify-center shrink-0 shadow-sm ${theme.iconBg}`}>
                        <span className="font-serif text-xl font-black text-primary-light dark:text-mint">
                          {String(activeIdx + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <div>
                        <h2 className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0] mb-1.5 leading-none">
                          {activeProgram.name}
                        </h2>
                        <div className="flex gap-2.5 flex-wrap items-center">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase bg-primary/5 ${theme.tagClass}`}>
                            {activeProgram.tag}
                          </span>
                          <span className="text-xs text-[#6b7280] dark:text-[#8fa887] font-medium">
                            {activeProgram.media}
                          </span>
                          <span className="font-mono text-[11px] text-[#6b7280] dark:text-[#8fa887]">
                            {activeStats.done}/{activeStats.total} done
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="sm:shrink-0">
                      <Link
                        href={activeHref}
                        className="bg-primary dark:bg-primary-light hover:bg-primary-light dark:hover:bg-sage text-cream font-bold text-xs px-6 py-3 rounded-full inline-block shadow-sm transition-all hover:-translate-y-0.5"
                      >
                        {startLabel} →
                      </Link>
                    </div>
                  </div>

                  {/* Modules grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {activeProgram.modules.map((mod, mi) => {
                      const modDone = mod.lessons.filter((l) => isComplete(activeProgram.id, l.slug)).length;
                      return (
                        <div
                          key={mod.slug}
                          className="bg-white dark:bg-[#242924] border border-primary/5 dark:border-mint/10 rounded-2xl p-6 flex flex-col justify-between transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5"
                        >
                          <div>
                            <span className="font-mono text-[9px] tracking-widest text-[#9ca3af] dark:text-[#6b7d65] uppercase block mb-2.5">
                              Module {String(mi + 1).padStart(2, '0')}
                            </span>
                            <h3 className="font-bold text-base text-primary dark:text-[#e8f0e0] mb-2">{mod.title}</h3>
                            <p className="text-xs leading-relaxed text-[#6b7280] dark:text-[#8fa887] mb-5">{mod.desc}</p>
                            <ul className="flex flex-col gap-1">
                              {mod.lessons.map((lesson) => {
                                const complete = isComplete(activeProgram.id, lesson.slug);
                                return (
                                  <li key={lesson.slug}>
                                    <Link
                                      href={lessonHref(activeProgram.id, lesson.slug)}
                                      className="group flex gap-2.5 items-start text-xs text-[#4a5568] dark:text-[#8fa887] hover:text-primary dark:hover:text-mint py-1 transition-colors"
                                    >
                                      <span className={`mt-[1px] shrink-0 ${complete ? 'text-mint' : 'text-[#c0c7bd] dark:text-[#4b5a48] group-hover:text-primary-light dark:group-hover:text-mint'}`}>
                                        {complete ? <FaCircleCheck /> : <FaRegCircle />}
                                      </span>
                                      <span className="flex-1 underline-offset-4 group-hover:underline">{lesson.title}</span>
                                      <span className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] shrink-0">{lesson.minutes}m</span>
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>

                          <div className="flex justify-between items-center border-t border-primary/5 dark:border-mint/5 pt-4 mt-6">
                            <span className="font-mono text-[10px] tracking-wider text-[#9ca3af] dark:text-[#6b7d65]">
                              {modDone}/{mod.lessons.length} LESSONS
                            </span>
                            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${theme.typeBg} ${theme.typeText}`}>
                              {mod.type}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Prev / Next navigation */}
                  <div className="flex justify-between items-center mt-10 pt-6 border-t border-primary/8 dark:border-mint/8">
                    <button
                      onClick={() => {
                        const prev = programs[activeIdx - 1];
                        if (prev) setActiveTab(prev.id);
                      }}
                      disabled={activeIdx === 0}
                      className="flex items-center gap-2 text-xs font-semibold text-primary dark:text-[#e8f0e0] disabled:opacity-30 disabled:cursor-not-allowed hover:text-primary-light dark:hover:text-mint transition-colors cursor-pointer"
                    >
                      ← {activeIdx > 0 ? programs[activeIdx - 1].name : 'Previous'}
                    </button>
                    <div className="flex gap-1.5">
                      {programs.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => setActiveTab(p.id)}
                          className={`w-1.5 h-1.5 rounded-full transition-all cursor-pointer ${
                            p.id === activeTab ? 'bg-primary dark:bg-mint w-5' : 'bg-primary/20 dark:bg-mint/20 hover:bg-primary/40 dark:hover:bg-mint/40'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        const next = programs[activeIdx + 1];
                        if (next) setActiveTab(next.id);
                      }}
                      disabled={activeIdx === programs.length - 1}
                      className="flex items-center gap-2 text-xs font-semibold text-primary dark:text-[#e8f0e0] disabled:opacity-30 disabled:cursor-not-allowed hover:text-primary-light dark:hover:text-mint transition-colors cursor-pointer"
                    >
                      {activeIdx < programs.length - 1 ? programs[activeIdx + 1].name : 'Next'} →
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* --- OUTCOMES SECTION --- */}
      <section className="bg-cream dark:bg-[#111511] py-24 px-6 md:px-16 transition-colors duration-200">
        <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[1.2fr_2fr] gap-16 items-start">
          <RevealOnScroll>
            <div>
              <span className="font-mono text-[11px] tracking-[0.15em] uppercase text-primary-light dark:text-[#6b9960] block mb-3">
                {'// What You\'ll Gain'}
              </span>
              <h2 className="font-serif text-[clamp(2rem,3.5vw,3rem)] font-black text-primary dark:text-[#e8f0e0] leading-[1.15] mb-5">
                Real skills, real results
              </h2>
              <p className="text-[#576455] dark:text-[#8fa887] text-base leading-relaxed mb-8 max-w-[420px]">
                Our curriculum is outcomes-driven. Every module is designed around a concrete skill you can use immediately.
              </p>
              <Link
                href={resumeTarget ? lessonHref(resumeTarget.program.id, resumeTarget.lesson.slug) : activeHref}
                className="bg-primary dark:bg-primary-light hover:bg-primary-light dark:hover:bg-sage text-cream font-semibold px-8 py-3.5 rounded-full text-sm inline-flex items-center gap-2 transition-all hover:-translate-y-0.5 shadow-md active:scale-98"
              >
                {resumeTarget ? 'Continue learning →' : 'Start learning free →'}
              </Link>
            </div>
          </RevealOnScroll>

          <RevealOnScroll delay={0.2}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {outcomes.map((item) => (
                <div
                  key={item}
                  className="bg-white dark:bg-[#242924] border border-primary/5 dark:border-mint/10 rounded-xl p-5 flex gap-3.5 items-start shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="w-[28px] h-[28px] bg-mint/15 dark:bg-mint/20 rounded-lg flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-mint dark:bg-mint" />
                  </div>
                  <span className="text-xs md:text-sm font-semibold text-primary dark:text-[#e8f0e0] leading-snug">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
