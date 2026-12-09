export type ProgramId = 'money-sprouts' | 'smart-start' | 'financial-foundations';

export interface Resource {
  label: string;
  /** Internal path (e.g. "/medical") or an https:// URL from the approved list. */
  href: string;
}

export interface QuickCheck {
  question: string;
  options: string[];
  /** Index into options of the correct answer. */
  answer: number;
  /** One or two sentences shown after the learner answers. */
  explain: string;
}

export interface Lesson {
  /** URL slug, unique within the program, kebab-case. */
  slug: string;
  title: string;
  /** Estimated reading/activity time in minutes. */
  minutes: number;
  /** Lesson body: 3–5 short paragraphs of plain text (no markdown, no HTML). */
  body: string[];
  /** 3 short takeaways. */
  keyPoints: string[];
  /** Optional hands-on activity or worksheet prompt, plain text. */
  activity?: string;
  check: QuickCheck;
  resources?: Resource[];
}

export interface Module {
  slug: string;
  title: string;
  desc: string;
  /** Format label shown on the card, e.g. "Story + Activity". */
  type: string;
  lessons: Lesson[];
}

export interface Program {
  id: ProgramId;
  name: string;
  tag: string;
  media: string;
  summary: string;
  modules: Module[];
}
