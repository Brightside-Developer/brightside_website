-- 6. Course progress (curriculum on /courses)
-- One row per user: which lessons are complete and where they left off.
CREATE TABLE IF NOT EXISTS public.course_progress (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    completed JSONB NOT NULL DEFAULT '{}'::jsonb,   -- { "<programId>": ["<lessonSlug>", ...] }
    last_program TEXT,                              -- e.g. 'smart-start'
    last_lesson TEXT,                               -- lesson slug within last_program
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.course_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own course progress" ON public.course_progress FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own course progress" ON public.course_progress FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own course progress" ON public.course_progress FOR UPDATE USING (auth.uid() = user_id);
