-- fix_school_names_2027.sql — run once in the Supabase SQL editor, right after scripts/school_names.py is live on main.
-- This season's box rows carry ESPN's name for three schools, and the rest of the site uses another. Changes only the two
-- name columns, only in 2026-27, only in those schools' games: 974 player rows in 45 games as of Dec 27 2026.
-- Safe to run again (the second run changes 0 rows). To undo: swap the two names in each pair and run it once more.
with f(espn, site) as (values
  ('St. Thomas Tommies', 'St. Thomas-Minnesota Tommies'),
  ('LSU New Orleans Privateers', 'New Orleans Privateers'),
  ('West Florida Argonauts', 'West Florida'))
update box_scores as b
set team = coalesce((select site from f where espn = b.team), b.team),
    opp  = coalesce((select site from f where espn = b.opp), b.opp)
where b.season_year = 2027
  and b.game_id in (select id from games where season_year = 2027 and (home in (select site from f) or away in (select site from f)))
  and (b.team in (select espn from f) or b.opp in (select espn from f));

-- check: expect 0
select count(*) as rows_with_an_old_name from box_scores
where season_year = 2027
  and game_id in (select id from games where season_year = 2027 and (home in ('St. Thomas-Minnesota Tommies', 'New Orleans Privateers', 'West Florida')
                                                                  or away in ('St. Thomas-Minnesota Tommies', 'New Orleans Privateers', 'West Florida')))
  and (team in ('St. Thomas Tommies', 'LSU New Orleans Privateers', 'West Florida Argonauts')
    or opp in ('St. Thomas Tommies', 'LSU New Orleans Privateers', 'West Florida Argonauts'));
