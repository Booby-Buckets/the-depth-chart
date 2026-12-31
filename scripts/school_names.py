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


# The NCAA feed's short name -> the school's plain name, where the two share no word (or, for New Orleans, where the feed's
# team list says "LSU New Orleans" but its substitution lines say "New Orleans"). Matching an NCAA game to ours, and a
# substitution line to its team, goes by shared words: without this list these eight had no 2025-26 On/Off, WOWY or Stat
# Line Shift (found Dec 28 2026), and a game between two of them (FIU - FGCU) is still missed by the exact-score fallback.
NCAA_NAME = {"FDU": "Fairleigh Dickinson", "FGCU": "Florida Gulf Coast", "FIU": "Florida International", "UIW": "Incarnate Word",
             "UMES": "Maryland Eastern Shore", "Penn": "Pennsylvania", "UTRGV": "UT Rio Grande Valley", "LSU New Orleans": "New Orleans"}


def ncaa_names(*names):
    """the NCAA name variants given, plus the plain name of any that is on the list above"""
    have = [n for n in names if n]
    return have + [NCAA_NAME[n.strip()] for n in have if n.strip() in NCAA_NAME]
