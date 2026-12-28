-- Isolated, optional new style storage; leaves existing saved books, profiles and pets unchanged.
create table if not exists public.blk_reader_shelf_styles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object' and pg_column_size(style) <= 1000000),
 updated_at timestamptz not null default now()
);
alter table public.blk_reader_shelf_styles enable row level security;
revoke all on public.blk_reader_shelf_styles from public, anon;
grant select, insert, update on public.blk_reader_shelf_styles to authenticated;
drop policy if exists "Read own shelf style" on public.blk_reader_shelf_styles;
create policy "Read own shelf style" on public.blk_reader_shelf_styles for select to authenticated using (auth.uid()=user_id);
drop policy if exists "Insert own shelf style" on public.blk_reader_shelf_styles;
create policy "Insert own shelf style" on public.blk_reader_shelf_styles for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "Update own shelf style" on public.blk_reader_shelf_styles;
create policy "Update own shelf style" on public.blk_reader_shelf_styles for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
