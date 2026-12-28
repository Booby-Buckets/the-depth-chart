"""lib_d1.py — the Division I teams of a season, for the Python builds (the .mjs builds use d1Teams in lib_shotfamily.mjs:
same rule, keep the two in step).

team_seasons only gains a season's rows after it ends, so a season in progress uses last season's teams plus the programs
new to D-I (West Florida, 2026-27), which have no row at all: they come from conf_members_<y>.json, with the ESPN id from
their own games."""
import json, os, urllib.parse
from collections import Counter

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")

# box_scores and ESPN's game summaries -> the name in the games table, which is the one team.html looks files up by
GAMES_NAME = {"West Florida Argonauts": "West Florida"}


def d1_rows(get, y):
    """get(query) = the caller's paged Supabase GET -> ([{team, team_id, conference}], True if the season is in progress)"""
    q = "team_seasons?season_year=eq.%d&team_id=not.is.null&select=team,team_id,conference&order=team_id.asc"
    rows = get(q % y)
    if rows: return rows, False
    rows = get(q % (y - 1))
    return rows + _new_programs(get, y, rows), True


def _new_programs(get, y, prev):
    fp = os.path.join(DATA, f"conf_members_{y}.json")
    if not os.path.exists(fp): return []
    M = json.load(open(fp)); names = {r["team"] for r in prev}; ids = {r["team_id"] for r in prev}; out = []
    for team, conf in M["teams"].items():
        if team in names: continue
        for side in ("home", "away"):
            g = get(f"games?season_year=eq.{y}&{side}=eq.{urllib.parse.quote(team, safe='')}&{side}_id=not.is.null&select={side}_id&order=id.asc")
            if g: break
        if not g or g[0][side + "_id"] in ids: continue   # no games yet, or a school that only changed its name
        # the league's name the way team_seasons spells it: what most of its members were filed under last season
        was = Counter(r["conference"] for r in prev if r.get("conference") and M["teams"].get(r["team"]) == conf)
        out.append({"team": team, "team_id": g[0][side + "_id"], "conference": was.most_common(1)[0][0] if was else M["conferences"].get(conf)})
    if out: print(f"  {y}: new to D-I: " + ", ".join(f"{r['team']} ({r['team_id']}, {r['conference']})" for r in out), flush=True)
    return out
