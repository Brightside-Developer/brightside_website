'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { FaCheck, FaArrowLeft, FaArrowRight, FaLightbulb, FaPencil, FaArrowUpRightFromSquare, FaRegCircle, FaCircleCheck } from 'react-icons/fa6';
import { findLesson, flattenLessons, lessonHref, type ProgramId } from '@/data/curriculum';
import { useCourseProgress } from '@/lib/courseProgress';
import { useAuth } from '@/contexts/AuthContext';
import { SIMULATOR_URL } from '@/lib/site';

const isExternal = (href: string) => /^https?:\/\//.test(href);
const resolveHref = (href: string) => (href === '/simulator' ? SIMULATOR_URL : href);

export default function LessonView({ programId, lessonSlug }: { programId: string; lessonSlug: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { visit, setComplete, isComplete, programStats, loaded } = useCourseProgress();
  const ref = findLesson(programId, lessonSlug)!;
  const { program, module, moduleIndex, lesson, index } = ref;
  const pid = program.id as ProgramId;
  const all = flattenLessons(program);
  const prev = all[index - 1];
  const next = all[index + 1];
  const done = isComplete(pid, lesson.slug);
  const stats = programStats(pid);

  const [picked, setPicked] = useState<number | null>(null);

  // Remember this as the place to resume, once stored progress has loaded.
  useEffect(() => {
    if (loaded) visit(pid, lesson.slug);
  }, [loaded, pid, lesson.slug, visit]);

  // Reset the quick check when moving between lessons.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(null);
  }, [lesson.slug]);

  const completeAndContinue = () => {
    setComplete(pid, lesson.slug, true);
    router.push(next ? lessonHref(pid, next.lesson.slug) : `/courses?program=${pid}&done=1`);
  };

  return (
    <div className="bg-warm-white dark:bg-[#1a1f1a] min-h-screen pt-32 pb-24 px-6 md:px-16 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.12em] uppercase text-[#7a8577] dark:text-[#7d9276] mb-10" aria-label="Breadcrumb">
          <Link href="/courses" className="hover:text-primary dark:hover:text-mint transition-colors">Courses</Link>
          <span aria-hidden>/</span>
          <Link href={`/courses?program=${pid}`} className="hover:text-primary dark:hover:text-mint transition-colors">{program.name}</Link>
          <span aria-hidden>/</span>
          <span className="text-primary-light dark:text-mint">Module {String(moduleIndex + 1).padStart(2, '0')}</span>
        </nav>

        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-14 items-start">
          {/* ── Outline ── */}
          <aside className="hidden lg:block sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto pr-2">
            <div className="mb-6">
              <div className="flex justify-between items-baseline mb-2">
                <span className="font-serif font-bold text-primary dark:text-[#e8f0e0]">{program.name}</span>
                <span className="font-mono text-[11px] text-[#7a8577] dark:text-[#7d9276]">{stats.done}/{stats.total}</span>
              </div>
              <div className="h-1.5 rounded-full bg-primary/10 dark:bg-mint/10 overflow-hidden">
                <div className="h-full bg-mint rounded-full transition-all duration-500" style={{ width: `${stats.percent}%` }} />
              </div>
            </div>
            <ol className="space-y-5">
              {program.modules.map((m, mi) => (
                <li key={m.slug}>
                  <span className="block font-mono text-[10px] tracking-[0.16em] uppercase text-[#9ca3af] dark:text-[#6b7d65] mb-2">
                    Module {String(mi + 1).padStart(2, '0')} · {m.title}
                  </span>
                  <ul className="space-y-0.5">
                    {m.lessons.map((l) => {
                      const current = l.slug === lesson.slug;
                      const complete = isComplete(pid, l.slug);
                      return (
                        <li key={l.slug}>
                          <Link
                            href={lessonHref(pid, l.slug)}
                            aria-current={current ? 'page' : undefined}
                            className={`flex items-start gap-2.5 px-3 py-2 rounded-lg text-[13px] leading-snug transition-colors ${
                              current
                                ? 'bg-primary text-cream dark:bg-[#1e2b1c]'
                                : 'text-[#4a5647] dark:text-[#9db396] hover:bg-primary/5 dark:hover:bg-mint/5'
                            }`}
                          >
                            <span className={`mt-[2px] shrink-0 ${complete ? 'text-mint' : current ? 'text-cream/50' : 'text-[#c0c7bd] dark:text-[#4b5a48]'}`}>
                              {complete ? <FaCircleCheck /> : <FaRegCircle />}
                            </span>
                            {l.title}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          </aside>

          {/* ── Lesson ── */}
          <motion.article
            key={lesson.slug}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="min-w-0 max-w-[720px]"
          >
            <span className="block font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-4">
              {module.title} · Lesson {module.lessons.findIndex((l) => l.slug === lesson.slug) + 1} of {module.lessons.length}
            </span>
            <h1 className="font-serif font-black text-[clamp(2.2rem,4.5vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-primary dark:text-[#e8f0e0] mb-5">
              {lesson.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 mb-10 text-xs text-[#6b7280] dark:text-[#8fa887]">
              <span className="font-mono">{lesson.minutes} min</span>
              <span aria-hidden>·</span>
              <span>{module.type}</span>
              {done && (
                <span className="inline-flex items-center gap-1.5 bg-mint/15 text-primary-light dark:text-mint font-bold px-2.5 py-1 rounded-full">
                  <FaCheck className="text-[10px]" /> Completed
                </span>
              )}
            </div>

            {!user && (
              <div className="mb-10 text-sm bg-white dark:bg-[#242924] border border-primary/10 dark:border-mint/10 rounded-xl px-5 py-4 text-[#4a5647] dark:text-[#9db396]">
                Your progress is saved on this device.{' '}
                <Link href="/auth" className="font-bold text-primary dark:text-mint underline underline-offset-4">Sign in</Link> to keep it across devices.
              </div>
            )}

            <div className="space-y-6 text-[17px] leading-[1.85] text-[#33402f] dark:text-[#c3d3bd]">
              {lesson.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>

            {/* Key takeaways */}
            <section className="mt-12 bg-primary dark:bg-[#0f150e] text-cream rounded-[4px] p-8">
              <h2 className="flex items-center gap-2.5 font-mono text-[11px] tracking-[0.2em] uppercase text-mint mb-5">
                <FaLightbulb /> Key takeaways
              </h2>
              <ul className="space-y-3">
                {lesson.keyPoints.map((pt) => (
                  <li key={pt} className="flex gap-3 text-[15px] leading-relaxed">
                    <FaCheck className="text-mint mt-1.5 shrink-0 text-xs" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Activity */}
            {lesson.activity && (
              <section className="mt-6 border border-primary/15 dark:border-mint/15 rounded-[4px] p-8 bg-white dark:bg-[#242924]">
                <h2 className="flex items-center gap-2.5 font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-4">
                  <FaPencil /> Try it
                </h2>
                <p className="text-[15px] leading-relaxed text-[#4a5647] dark:text-[#9db396]">{lesson.activity}</p>
              </section>
            )}

            {/* Quick check */}
            <section className="mt-6 border border-primary/15 dark:border-mint/15 rounded-[4px] p-8 bg-white dark:bg-[#242924]">
              <h2 className="font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-4">Quick check</h2>
              <p className="font-serif font-bold text-xl text-primary dark:text-[#e8f0e0] mb-5">{lesson.check.question}</p>
              <div className="space-y-2.5">
                {lesson.check.options.map((opt, i) => {
                  const answered = picked !== null;
                  const correct = i === lesson.check.answer;
                  const chosen = i === picked;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={answered}
                      onClick={() => setPicked(i)}
                      className={`w-full text-left px-5 py-3.5 rounded-xl border text-[15px] transition-all cursor-pointer disabled:cursor-default ${
                        !answered
                          ? 'border-primary/15 dark:border-mint/15 hover:border-primary dark:hover:border-mint text-[#33402f] dark:text-[#c3d3bd]'
                          : correct
                            ? 'border-mint bg-mint/15 text-primary dark:text-[#e8f0e0] font-semibold'
                            : chosen
                              ? 'border-[#e89a6a] bg-[#e89a6a]/10 text-[#8a4a24] dark:text-[#f0b48e]'
                              : 'border-primary/10 dark:border-mint/10 text-[#9ca3af] dark:text-[#6b7d65]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {picked !== null && (
                <p className="mt-5 text-[15px] leading-relaxed text-[#4a5647] dark:text-[#9db396]">
                  <strong className="text-primary dark:text-[#e8f0e0]">{picked === lesson.check.answer ? 'Correct. ' : 'Not quite. '}</strong>
                  {lesson.check.explain}
                </p>
              )}
            </section>

            {/* Resources */}
            {lesson.resources && lesson.resources.length > 0 && (
              <section className="mt-10">
                <h2 className="font-mono text-[11px] tracking-[0.2em] uppercase text-primary-light dark:text-mint mb-4">Go further</h2>
                <ul className="space-y-2">
                  {lesson.resources.map((r) => {
                    const href = resolveHref(r.href);
                    const cls = 'inline-flex items-center gap-2 text-[15px] font-semibold text-primary dark:text-[#e8f0e0] underline underline-offset-4 decoration-primary/25 hover:decoration-primary dark:hover:decoration-mint';
                    return (
                      <li key={r.href}>
                        {isExternal(href) ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
                            {r.label} <FaArrowUpRightFromSquare className="text-[11px] opacity-60" />
                          </a>
                        ) : (
                          <Link href={href} className={cls}>{r.label} <FaArrowRight className="text-[11px] opacity-60" /></Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Completion + navigation */}
            <div className="mt-14 pt-8 border-t border-primary/15 dark:border-mint/15">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-10">
                <button
                  type="button"
                  onClick={completeAndContinue}
                  className="inline-flex items-center justify-center gap-2.5 bg-primary dark:bg-primary-light hover:bg-primary-light text-cream font-bold text-sm px-8 py-4 rounded-full transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <FaCheck className="text-xs" />
                  {done ? (next ? 'Continue to next lesson' : 'Back to courses') : next ? 'Mark complete & continue' : 'Finish program'}
                </button>
                {done && (
                  <button
                    type="button"
                    onClick={() => setComplete(pid, lesson.slug, false)}
                    className="text-xs font-semibold text-[#7a8577] dark:text-[#7d9276] hover:text-primary dark:hover:text-mint underline underline-offset-4 cursor-pointer"
                  >
                    Mark as not done
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                {prev ? (
                  <Link href={lessonHref(pid, prev.lesson.slug)} className="group">
                    <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.16em] uppercase text-[#9ca3af] dark:text-[#6b7d65] mb-1">
                      <FaArrowLeft /> Previous
                    </span>
                    <span className="font-serif font-bold text-primary dark:text-[#e8f0e0] group-hover:text-primary-light dark:group-hover:text-mint transition-colors">
                      {prev.lesson.title}
                    </span>
                  </Link>
                ) : <span />}
                {next && (
                  <Link href={lessonHref(pid, next.lesson.slug)} className="group text-right">
                    <span className="flex items-center justify-end gap-2 font-mono text-[10px] tracking-[0.16em] uppercase text-[#9ca3af] dark:text-[#6b7d65] mb-1">
                      Next <FaArrowRight />
                    </span>
                    <span className="font-serif font-bold text-primary dark:text-[#e8f0e0] group-hover:text-primary-light dark:group-hover:text-mint transition-colors">
                      {next.lesson.title}
                    </span>
                  </Link>
                )}
              </div>
            </div>
          </motion.article>
        </div>
      </div>
    </div>
  );
}
