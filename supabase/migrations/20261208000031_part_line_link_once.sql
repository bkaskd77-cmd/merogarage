-- Parts desk: a part without a line can be put on the bill (owner, 8 Dec 2026: a part the garage paid for must
-- never be missing from the final bill). When it arrives the app offers "Add to bill", adds the line and links the
-- part to it. The link can be set once (empty -> a line of the same job), never moved, and only the line's
-- deletion clears it. Replaces private.part_requests_line_check from 20261208000030.

grant update (line_id) on public.part_requests to authenticated;

create or replace function private.part_requests_line_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.line_id is not null and not exists (
         select 1 from public.job_lines l where l.id = new.line_id and l.job_id = new.job_id and l.org_id = new.org_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  elsif new.line_id is distinct from old.line_id then
    if new.line_id is null then
      -- Only the line's deletion (the foreign key) clears the link; the line is already gone then.
      if exists (select 1 from public.job_lines l where l.id = old.line_id) then new.line_id := old.line_id; end if;
    elsif old.line_id is null then
      if not exists (select 1 from public.job_lines l where l.id = new.line_id and l.job_id = old.job_id and l.org_id = old.org_id) then
        raise exception 'not_found' using errcode = 'P0002';
      end if;
    else
      new.line_id := old.line_id; -- never moves to another line
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.part_requests_line_check() from public, anon, authenticated;
