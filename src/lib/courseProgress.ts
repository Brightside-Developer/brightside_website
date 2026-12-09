'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { flattenLessons, getProgram, isProgramId, type ProgramId } from '@/data/curriculum';

/**
 * Curriculum progress: which lessons are complete and where the learner left off.
 *
 * Always kept in localStorage so guests keep their place. When signed in it is
 * also synced to the Supabase `course_progress` table (see supabase_schema.sql)
 * so progress follows the user across devices. If that table does not exist yet
 * the sync is skipped and localStorage keeps working.
 */
export interface CourseProgress {
  completed: Partial<Record<ProgramId, string[]>>;
  lastProgram: ProgramId | null;
  lastLesson: string | null;
  /** ms epoch of the last change; decides which copy's "last" position wins. */
  updatedAt: number;
}

const STORAGE_KEY = 'brightside:courseProgress';
const EMPTY: CourseProgress = { completed: {}, lastProgram: null, lastLesson: null, updatedAt: 0 };

function readLocal(): CourseProgress {
  if (typeof window === 'undefined') return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<CourseProgress>;
    return {
      completed: parsed.completed ?? {},
      lastProgram: isProgramId(parsed.lastProgram) ? parsed.lastProgram : null,
      lastLesson: parsed.lastLesson ?? null,
      updatedAt: parsed.updatedAt ?? 0,
    };
  } catch {
    return EMPTY;
  }
}

function writeLocal(p: CourseProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked; progress just won't persist locally */
  }
}

/** Union of completed lessons; "last position" from whichever copy changed most recently. */
function merge(a: CourseProgress, b: CourseProgress): CourseProgress {
  const completed: CourseProgress['completed'] = {};
  const ids = new Set([...Object.keys(a.completed), ...Object.keys(b.completed)]);
  ids.forEach((id) => {
    if (!isProgramId(id)) return;
    completed[id] = Array.from(new Set([...(a.completed[id] ?? []), ...(b.completed[id] ?? [])]));
  });
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  return {
    completed,
    lastProgram: newer.lastProgram ?? (newer === a ? b : a).lastProgram,
    lastLesson: newer.lastLesson ?? (newer === a ? b : a).lastLesson,
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

async function pushRemote(userId: string, p: CourseProgress) {
  const { error } = await supabase.from('course_progress').upsert(
    {
      user_id: userId,
      completed: p.completed,
      last_program: p.lastProgram,
      last_lesson: p.lastLesson,
      updated_at: new Date(p.updatedAt || Date.now()).toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) console.warn('course_progress sync skipped:', error.message);
}

export function useCourseProgress() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [progress, setProgress] = useState<CourseProgress>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  // Latest progress for callbacks; updated synchronously in update() and after each render.
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  // Load local copy, then merge in the signed-in user's remote copy.
  useEffect(() => {
    let cancelled = false;
    const local = readLocal();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProgress(local);
    setLoaded(true);
    if (!userId) return;

    (async () => {
      const { data, error } = await supabase
        .from('course_progress')
        .select('completed, last_program, last_lesson, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        console.warn('course_progress load skipped:', error.message);
        return;
      }
      const remote: CourseProgress = data
        ? {
            completed: (data.completed as CourseProgress['completed']) ?? {},
            lastProgram: isProgramId(data.last_program) ? data.last_program : null,
            lastLesson: data.last_lesson ?? null,
            updatedAt: data.updated_at ? Date.parse(data.updated_at) : 0,
          }
        : EMPTY;
      const merged = merge(readLocal(), remote);
      setProgress(merged);
      writeLocal(merged);
      // Upload anything done as a guest (or on another device's local copy).
      if (JSON.stringify(merged) !== JSON.stringify(remote)) pushRemote(userId, merged);
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const update = useCallback(
    (fn: (p: CourseProgress) => CourseProgress) => {
      const next = { ...fn(progressRef.current), updatedAt: Date.now() };
      progressRef.current = next;
      setProgress(next);
      writeLocal(next);
      if (userId) pushRemote(userId, next);
    },
    [userId],
  );

  /** Record that the learner opened a lesson (drives "continue where you left off"). */
  const visit = useCallback(
    (programId: ProgramId, lessonSlug: string) => {
      const p = progressRef.current;
      if (p.lastProgram === programId && p.lastLesson === lessonSlug) return;
      update((cur) => ({ ...cur, lastProgram: programId, lastLesson: lessonSlug }));
    },
    [update],
  );

  const setComplete = useCallback(
    (programId: ProgramId, lessonSlug: string, done = true) => {
      update((cur) => {
        const list = new Set(cur.completed[programId] ?? []);
        if (done) list.add(lessonSlug);
        else list.delete(lessonSlug);
        return { ...cur, completed: { ...cur.completed, [programId]: Array.from(list) } };
      });
    },
    [update],
  );

  const isComplete = useCallback(
    (programId: ProgramId, lessonSlug: string) => (progress.completed[programId] ?? []).includes(lessonSlug),
    [progress],
  );

  /** Completed lesson count and percent for a program (ignores slugs no longer in the curriculum). */
  const programStats = useCallback(
    (programId: ProgramId) => {
      const program = getProgram(programId);
      if (!program) return { done: 0, total: 0, percent: 0 };
      const lessons = flattenLessons(program);
      const done = new Set(progress.completed[programId] ?? []);
      const count = lessons.filter((l) => done.has(l.lesson.slug)).length;
      return { done: count, total: lessons.length, percent: lessons.length ? Math.round((count / lessons.length) * 100) : 0 };
    },
    [progress],
  );

  /** First incomplete lesson in a program (or the first lesson if all are done). */
  const nextLesson = useCallback(
    (programId: ProgramId) => {
      const program = getProgram(programId);
      if (!program) return undefined;
      const lessons = flattenLessons(program);
      const done = new Set(progress.completed[programId] ?? []);
      return lessons.find((l) => !done.has(l.lesson.slug)) ?? lessons[0];
    },
    [progress],
  );

  return { progress, loaded, visit, setComplete, isComplete, programStats, nextLesson };
}
