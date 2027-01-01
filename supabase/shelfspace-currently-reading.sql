-- Keep a featured currently-reading book in sync with its owner's reading shelf.
-- Preserve an intentionally empty selection and all existing visibility rules.
create or replace function public.blk_space_shared(p_handle text, p_token uuid)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select jsonb_build_object('handle',s.handle,'card',
    jsonb_set(s.card, '{now}', to_jsonb(case
      when coalesce(s.card->>'now','') = '' then ''
      else coalesce((
        select r.book_id::text
        from public.blk_shelf_reader_shelves r
        where r.user_id=s.user_id and r.status='Reading'
        order by (r.book_id::text = s.card->>'now') desc, r.updated_at desc, r.book_id
        limit 1
      ),'')
    end), true))
  from public.blk_shelf_spaces s
  where (p_token is null and s.handle=p_handle and (
    s.visibility='public' or (s.visibility='private' and (s.user_id=auth.uid() or exists(
      select 1 from public.blk_shelf_cousins c where c.reader_id=auth.uid() and c.cousin_id=s.user_id and c.accepted
    )))
  )) or (s.visibility='link' and s.token=p_token and p_handle is null)
  limit 1;
$function$;
