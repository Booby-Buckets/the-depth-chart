"""school_names.py — ESPN's name for a school -> the name this site files it under.

ESPN renamed a few programs after the ratings were built. The games table, team_dna.json, conf_members_<y>.json, the past
seasons' box_scores and every team page keep the older name, so a school name read from ESPN (scoreboard, game summary)
goes through site_name() before it is stored or used as a key. Until Dec 27 2026 this season's box rows skipped that step,
and everything looked up by box name came back empty for these three (lineups, On/Off, Scouting Report, luck, real stats).
tdc-liveplayer.js and tdc-live.js have the same list for the games they read straight from ESPN: keep the three in step."""

NAME_FIX = {"St. Thomas Tommies": "St. Thomas-Minnesota Tommies", "LSU New Orleans Privateers": "New Orleans Privateers",
            "West Florida Argonauts": "West Florida"}


def site_name(name):
    return NAME_FIX.get(name, name)
