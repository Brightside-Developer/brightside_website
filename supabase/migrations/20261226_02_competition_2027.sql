-- The 2027 competition. Its id is fixed, so the Google Form stays connected when the data is copied from Supabase again.
INSERT INTO public.competitions (id, name, admin_user_id, starting_cash, start_date, end_date, status, visibility)
SELECT '20270201-0000-4000-8000-000000000001', 'Brightside Finance Stock Market Competition', (SELECT user_id FROM public.admin_users ORDER BY user_id LIMIT 1),
  100000, '2027-02-01', '2027-03-15', 'upcoming', 'public'
ON CONFLICT (id) DO NOTHING;
