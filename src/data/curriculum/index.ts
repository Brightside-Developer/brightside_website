import type { Lesson, Module, Program, ProgramId } from './types';
import { moneySprouts } from './money-sprouts';
import { smartStart } from './smart-start';
import { financialFoundations } from './financial-foundations';

export type { Lesson, Module, Program, ProgramId, QuickCheck, Resource } from './types';

export const programs: Program[] = [moneySprouts, smartStart, financialFoundations];

export interface LessonRef {
  program: Program;
  module: Module;
  moduleIndex: number;
  lesson: Lesson;
  /** Position of the lesson within the whole program (0-based). */
  index: number;
}

export function getProgram(id: string): Program | undefined {
  return programs.find((p) => p.id === id);
}

export function isProgramId(id: string | null | undefined): id is ProgramId {
  return !!id && programs.some((p) => p.id === id);
}

/** Every lesson in a program, in order, with its module. */
export function flattenLessons(program: Program): LessonRef[] {
  const out: LessonRef[] = [];
  program.modules.forEach((module, moduleIndex) => {
    module.lessons.forEach((lesson) => {
      out.push({ program, module, moduleIndex, lesson, index: out.length });
    });
  });
  return out;
}

export function findLesson(programId: string, lessonSlug: string): LessonRef | undefined {
  const program = getProgram(programId);
  if (!program) return undefined;
  return flattenLessons(program).find((ref) => ref.lesson.slug === lessonSlug);
}

export function lessonHref(programId: string, lessonSlug: string): string {
  return `/courses/${programId}/${lessonSlug}`;
}

export function lessonCount(program: Program): number {
  return program.modules.reduce((n, m) => n + m.lessons.length, 0);
}
