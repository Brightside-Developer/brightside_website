import { notFound } from 'next/navigation';
import { programs, flattenLessons, findLesson } from '@/data/curriculum';
import LessonView from './LessonView';

// Every lesson is known at build time, so each one is prerendered as a static page.
export const dynamicParams = false;

export function generateStaticParams() {
  return programs.flatMap((program) =>
    flattenLessons(program).map(({ lesson }) => ({ program: program.id, lesson: lesson.slug })),
  );
}

export async function generateMetadata({ params }: { params: Promise<{ program: string; lesson: string }> }) {
  const { program, lesson } = await params;
  const ref = findLesson(program, lesson);
  if (!ref) return {};
  return { title: `${ref.lesson.title} · ${ref.program.name} · Brightside` };
}

export default async function LessonPage({ params }: { params: Promise<{ program: string; lesson: string }> }) {
  const { program, lesson } = await params;
  if (!findLesson(program, lesson)) notFound();
  return <LessonView programId={program} lessonSlug={lesson} />;
}
