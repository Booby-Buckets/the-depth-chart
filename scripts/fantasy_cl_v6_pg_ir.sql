-- fantasy_cl_v6_pg_ir.sql — run AFTER v5. Owner, Dec 1 2026: a player on IR doesn't count toward the 3-point-guard limit.
-- He counts again when he comes off IR, so a team can't activate him while that would make 4 (the roster check on
-- activation fails); it has to drop a point guard first. Same as v1's _cl_check otherwise.
create or replace function _cl_check(p_team int, e date) returns void language plpgsql as $$
declare st cl_settings; nm text; npg int; nir int; act int;
begin
  select * into st from cl_settings where id=1;
  select name into nm from cl_teams where id=p_team;
  act := cl_active_count(p_team,e);
  if act>st.roster then raise exception '% would have % active players (max %): add a drop.', nm, act, st.roster; end if;
  select count(*) into npg from cl_stints s join cl_pg g on g.player_id=s.player_id
    where s.team_id=p_team and s.start_date<=e and (s.end_date is null or s.end_date>e)
      and not exists(select 1 from cl_ir i where i.stint_id=s.id and i.start_date<=e and (i.end_date is null or i.end_date>e));
  if npg>st.max_pg then raise exception '% would have % point guards off IR (max %).', nm, npg, st.max_pg; end if;
  select count(*) into nir from cl_ir i join cl_stints s on s.id=i.stint_id where s.team_id=p_team and i.end_date is null;
  if nir>st.max_ir then raise exception '% would have % on IR (max %).', nm, nir, st.max_ir; end if;
end $$;
revoke execute on function _cl_check(int,date) from public, anon, authenticated;
