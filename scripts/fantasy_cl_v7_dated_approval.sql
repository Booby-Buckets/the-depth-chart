-- fantasy_cl_v7_dated_approval.sql — run AFTER v6. Owner, Dec 15 2026: approve a request as of the day it was sent.
-- cl_decide gets p_date, the day of the move (same meaning as the commissioner panel: a dropped player's games through
-- it count, an added player's count from the next day). Left out = as before, the approval takes effect tomorrow.
drop function if exists cl_decide(text,int,boolean,text);
create or replace function cl_decide(p_code text, p_req int, p_approve boolean, p_note text default null, p_date date default null)
returns json language plpgsql security definer set search_path=public,extensions as $$
declare t cl_teams := cl_team_of(p_code); r cl_requests; e date := coalesce(p_date+1, cl_eff()); err text;
begin
  if not t.is_commish then raise exception 'Only the commissioner can do that.'; end if;
  perform pg_advisory_xact_lock(4242);
  select * into r from cl_requests where id=p_req for update;
  if r.id is null or r.status<>'commish' then raise exception 'That request is not waiting on the commissioner.'; end if;
  if not p_approve then
    update cl_requests set status='declined', note=coalesce(nullif(p_note,''),'Declined by the commissioner'), decided_at=now() where id=r.id;
    return json_build_object('ok',true,'status','declined');
  end if;
  begin
    -- backdated: nobody else may have had the added player after that day
    if exists(select 1 from cl_stints where player_id=(r.payload->>'add')::int and (end_date is null or end_date>e)) then
      raise exception 'That player was on a roster after that date.'; end if;
    perform _cl_exec(r,e);
  exception when others then
    err := sqlerrm;   -- the roster changes are rolled back; the request records why
  end;
  if err is not null then
    update cl_requests set status='failed', note=err, decided_at=now() where id=r.id;
    return json_build_object('ok',false,'status','failed','note',err);
  end if;
  update cl_requests set status='approved', note=nullif(p_note,''), eff=e, decided_at=now() where id=r.id;
  return json_build_object('ok',true,'status','approved','eff',e);
end $$;
revoke execute on function cl_decide(text,int,boolean,text,date) from public;
grant execute on function cl_decide(text,int,boolean,text,date) to anon, authenticated;
