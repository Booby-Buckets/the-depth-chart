/* tdc-glossary.js — plain-English descriptors for stats.
   Each entry says what the NUMBER MEANS, not how it's derived, for hover tooltips.
   Keyed by a short stat id. Use statTip(id) to fetch, or tipAttr(id) for a ready
   title="..." attribute. Shared by team.html, index.html, conference.html, etc. */
(function (g) {
  var TIP = {
    // ── Power Rating (formerly "Net Rating" / SRS) — the headline team number ──
    sos: "Strength of schedule: the average current Power Rating of the Division I teams played so far. Higher = tougher games. It ignores the results.",
    sor: "Strength of record: how good the win-loss record is for the games played. An average top-25 team is given this exact schedule; the more likely it would have done worse, the better the rank. Only wins and losses count, not margin.",
    power: "How many points better than an average Division I team this team is, on a " +
           "neutral court and adjusted for who they played. A +18 team would beat an " +
           "average team by about 18. The gap between two teams' Power Ratings is the " +
           "projected point spread between them.",
    projrating: "The coming season's projected Power Rating: points better than an " +
           "average D1 team, built from the roster's talent and the coach, before any " +
           "games are played.",

    // ── record / ranking ──
    record:   "Wins and losses this season.",
    projseed: "The NCAA tournament seed (1 = best, 16 = worst) this team gets in our projected bracket " +
              "(the Bracketology page): conference champions get the automatic bids, the best résumés the " +
              "at-large spots. Bubble = just outside the field or close to it.",
    projrank: "Projected national rank among all Division I teams for the coming season.",
    natrank:  "National rank among all Division I teams, ordered by Power Rating.",
    ncaaseed: "The seed this team was given in the NCAA tournament that season.",

    // ── per-game box score ──
    ppg:    "Points scored per game.",
    oppg:   "Points allowed per game. Lower is better.",
    fg_pct: "Percentage of field goals (2s and 3s together) that go in.",
    tp_pct: "Percentage of three-point shots that go in.",
    ft_pct: "Percentage of free throws that go in.",
    rpg:    "Rebounds pulled down per game (offensive and defensive).",
    apg:    "Assists per game — passes that led directly to a made basket.",
    topg:   "Turnovers given away per game. Lower is better.",
    spg:    "Steals per game.",
    bpg:    "Shots blocked per game.",
    oreb:   "Offensive rebounds per game — missed shots the team grabbed for another chance.",
    dreb:   "Defensive rebounds per game — opponent misses the team secured to end the possession.",
    ato:    "Assist-to-turnover ratio — how many assists the team records for every turnover. Higher means cleaner, more efficient ball movement.",
    winpct: "Percentage of games won.",

    // ── efficiency / tempo (Team DNA) ──
    ortg:   "Points scored per 100 possessions — scoring efficiency, independent of how " +
            "fast the team plays.",
    drtg:   "Points allowed per 100 possessions — defensive efficiency, independent of " +
            "pace. Lower is better.",
    neteff: "Scoring efficiency minus defensive efficiency, per 100 possessions: how much " +
            "a team outscores opponents once pace is stripped out. (Different scale from " +
            "Power Rating, which is on the point-margin scale.)",
    tempo:  "Possessions per game — how fast the team plays. Higher means a faster style.",
    efg:    "Shooting percentage that gives extra credit for threes being worth more (a " +
            "made 3 counts like 1.5 made 2s). A better read on shooting than raw FG%.",
    ts:     "Overall shooting efficiency, counting 2s, 3s and free throws all together.",

    // ── grades shown on the team hero ──
    coach:   "This coach's career grade (0–99) — how much he has helped his teams win " +
             "beyond what their talent alone would predict.",
    depth:   "How strong the team is beyond its starters — the quality of the bench.",
    recruit: "The strength of the incoming recruiting class.",
    nilteam: "This program's overall NIL spending power tier.",
    expwins: "How many games the team would be expected to win given how well it scored " +
             "and defended. Compare to actual wins to see over- or under-performance.",
    luck:    "Points a game that came from things that don't hold up: opponents' 3-point and " +
             "free-throw shooting, forced turnovers, the team's own 3-point and free-throw shooting " +
             "and a little 2-point shooting, compared with what these opponents usually do. Each " +
             "piece is shrunk by how much of it has proven real over four seasons of games. " +
             "Positive = things went the team's way. Close games: wins minus the wins its scoring " +
             "margin predicts. D-I games only.",

    // ── the past-season letter-grade tiles on the team hero (A–F vs all of D1) ──
    gradeoverall: "This team's overall quality that season as a letter grade, based on " +
             "where its Power Rating ranked among all Division I teams.",
    gradepower: "A letter grade for the team's Power Rating — how it ranked nationally in " +
             "points better than an average D1 team.",
    gradeoff: "A letter grade for the offense, based on how its points-per-game ranked " +
             "among all Division I teams that season.",
    gradedef: "A letter grade for the defense, based on how few points it allowed relative " +
             "to the rest of Division I that season.",

    // ── projection: shot-luck de-luck ──
    shotluck: "How far this team's returning players shot ABOVE (or below) the quality of " +
             "their looks last season, in eFG points. Shooting over your shot quality is " +
             "only partly repeatable, so the projection regresses a hot number back down " +
             "(and bumps a cold one up) — a positive value is a regression caution.",
    shotmaking: "This season: points per game the team scores above (or below) what its shots are worth for an " +
             "average D-I shooter, from every located shot's spot and type plus free-throw trips. Positive = making more than " +
             "the looks deserve. Early in the season it rests on a few games, so it swings a lot.",
    coachprog: "Coaching change and program pull, from our 20-season preseason backtest. A first-year " +
             "head coach has historically cost about 1 point of Power Rating (slightly less if he has " +
             "run a D-I program before). Outside the top 100, programs that are usually better than " +
             "last season — and teams in strong leagues — tend to bounce back, so they get a lift " +
             "(and chronic low-majors a dock).",
    continuity: "The share of last season's minutes that return on this year's roster. " +
             "High-continuity teams tend to over-perform their raw talent (chemistry and " +
             "system familiarity), so the projection gives them a small bump; heavily " +
             "rebuilt rosters get a small dock.",

    // ── Shot Genome (from shot location + type + who assisted, 2025-26) ──
    lookq: "The quality of the shots taken — the eFG% a league-average shooter would post on " +
             "this shot diet, before anyone even shoots. High = lots of layups and open threes; " +
             "low = a diet of tough, contested looks.",
    shotmaking: "Points added over an average shooter given the difficulty of the shots, per " +
             "100 shots, adjusted for competition. Pure finishing skill — how much better the " +
             "ball actually went in than the looks would predict.",
    creation: "Expected points a player's passing creates for teammates — each assist valued by " +
             "the quality of the look it set up (a corner-3 dime is worth more than a long-two).",
    selfcreation: "The share of a player's made baskets that came UNASSISTED — how much of his " +
             "own offense he generates off the dribble versus off setups from teammates.",
    consistency: "How steady a scorer is game to game. Low = a metronome who gives you the same " +
             "line every night; high = a boom-or-bust scorer with a low floor and a high ceiling. " +
             "Measured as the swing in his game-by-game points, ranked nationally.",

    // ── rankings-page rail panels ──
    contenders: "The teams projected to be strongest in the country this season, by Power Rating.",
    sleepers: "Teams with a strong projected roster that are still ranked outside the top 25 — " +
             "undervalued clubs to keep an eye on."
  };
  TIP.srs = TIP.power;         // legacy alias
  TIP.netrating = TIP.power;
  TIP.mpg = "Minutes played per game.";
  // Coach's-Tier player "signal" bars (roles / predictive-profile): each is a national
  // percentile of an advanced rate, phrased as a role trait.
  TIP.usage = "Usage — the share of the team's possessions this player uses (shots, free throws, turnovers) while on the floor. How central he is to the offense.";
  TIP.playmaking = "Playmaking — how much this player creates for teammates (assist rate). A high bar means a primary distributor.";
  TIP.spacing = "Spacing — how much this player stretches the floor, measured by the share of his shots that come from three.";
  TIP.rebounding = "Rebounding — the share of available rebounds (offensive + defensive) this player grabs while on the floor.";
  TIP.rimprotection = "Rim protection — shot-blocking rate; how much this player deters and blocks shots at the basket.";
  TIP.disruption = "Disruption — steal rate; how often this player forces turnovers and jumps passing lanes.";
  // Coach's-Tier defensive four-factor "phrase" bars (scout / self-scout), each a national
  // percentile (higher = better at that job, except foul rate).
  TIP.contestingshots = "How well this defense contests shots — the effective FG% it allows, as a national percentile (higher = tougher shot defense).";
  TIP.forcingturnovers = "How often this defense forces turnovers, as a national percentile (higher = more havoc).";
  TIP.defrebounding = "How well this defense secures the defensive glass to end possessions, as a national percentile.";
  TIP.ftallowed = "How often this defense fouls and sends opponents to the line — a national percentile (higher = more foul-prone).";
  TIP.ftdrawn = "How often this team gets to the free-throw line itself, as a national percentile.";
  // scout / self-scout "Statistical Identity" four-factor bars (national percentiles).
  TIP.shootingefg = "Team shooting — effective FG% (threes count extra), as a national percentile.";
  TIP.ballsecurity = "Ball security — how well the team avoids turnovers, as a national percentile (higher = fewer giveaways).";
  TIP.offrebounding = "Offensive rebounding — how well the team rebounds its own misses for extra chances, as a national percentile.";
  TIP.offenseoverall = "Overall offense — points scored per 100 possessions, as a national percentile.";
  TIP.defendingshots = "Defending shots — how well the team contests shots (opponent eFG% allowed), as a national percentile.";
  TIP.defenseoverall = "Overall defense — points allowed per 100 possessions, as a national percentile (higher = better).";

  // label → key lookup, so a surface can be decorated by its visible stat label
  // (PPG, FG%, A/TO…) instead of a hand-maintained per-column id map.
  var LBL = { ppg: 'ppg', pts: 'ppg', rpg: 'rpg', reb: 'rpg', trb: 'rpg', apg: 'apg', ast: 'apg',
    mpg: 'mpg', min: 'mpg', mins: 'mpg', fg: 'fg_pct', '3p': 'tp_pct', tp: 'tp_pct', ft: 'ft_pct',
    stl: 'spg', spg: 'spg', blk: 'bpg', bpg: 'bpg', to: 'topg', tov: 'topg', topg: 'topg',
    oreb: 'oreb', orb: 'oreb', dreb: 'dreb', drb: 'dreb', ortg: 'ortg', drtg: 'drtg',
    net: 'neteff', neteff: 'neteff', efg: 'efg', ts: 'ts', tempo: 'tempo', poss: 'tempo',
    pace: 'tempo', ato: 'ato', winpct: 'winpct', oppg: 'oppg', opp: 'oppg',
    usage: 'usage', playmaking: 'playmaking', spacing: 'spacing', rebounding: 'rebounding',
    rimprotection: 'rimprotection', disruption: 'disruption',
    contestingshots: 'contestingshots', forcingturnovers: 'forcingturnovers',
    defensiverebounding: 'defrebounding', defrebounding: 'defrebounding',
    putopponentsontheline: 'ftallowed', gettothelinethemselves: 'ftdrawn',
    shootingefg: 'shootingefg', ballsecurity: 'ballsecurity', offrebounding: 'offrebounding',
    offenseoverall: 'offenseoverall', defendingshots: 'defendingshots', defenseoverall: 'defenseoverall' };
  function norm(s) { return ('' + s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function statTip(id) { return (id && TIP[id]) || ''; }
  function tipByLabel(label) { return TIP[LBL[norm(label)]] || ''; }
  function tipAttr(id) {
    var t = statTip(id);
    return t ? ' title="' + t.replace(/"/g, '&quot;') + '"' : '';
  }
  // apply tooltips to every element matching sel whose visible text is a known stat label
  function decorate(root, sel) {
    (root || document).querySelectorAll(sel).forEach(function (el) {
      if (el.getAttribute('title')) return;
      var t = tipByLabel(el.textContent); if (!t) return;
      el.setAttribute('title', t); el.style.cursor = 'help';
      // table headers keep the hover explanation but no underline: every table uses the plain
      // sheet header (tdc-sheets.css), like the CFB site
      if (el.tagName !== 'TH' && !(el.classList && el.classList.contains('th'))) { el.style.textDecoration = 'underline dotted'; el.style.textUnderlineOffset = '2px'; }
    });
  }
  // advanced per-player RATE stats shown in the Coach's-Tier "footprint" spans
  // (defense/foul-ft/offense/newcomers/shot-genome), each written as "<value> <token>".
  function tipFoot(text) {
    var t = ('' + text).toLowerCase();
    if (/dreb/.test(t)) return "Defensive-rebound rate — the share of available defensive boards this player grabbed while on the floor.";
    if (/oreb/.test(t)) return "Offensive-rebound rate — the share of available offensive boards this player grabbed while on the floor.";
    if (/blk/.test(t)) return "Block rate — the share of opponent two-point shots this player blocked while on the floor. A rim-protection signal.";
    if (/stl/.test(t)) return "Steal rate — the share of opponent possessions this player ended with a steal. A ball-pressure / disruption signal.";
    if (/usg/.test(t)) return "Usage rate — the share of the team's possessions this player used (shots, free throws, turnovers) while on the floor. How central he is to the offense.";
    if (/fta\s*\/?\s*40/.test(t)) return "Free-throw attempts per 40 minutes — how often this player gets to the line.";
    if (/pf\s*\/?\s*40/.test(t)) return "Personal fouls per 40 minutes — how foul-prone this player is.";
    if (/ft\s*rate|ftr/.test(t)) return TIP.ftr;
    if (/\bast\b|ast$/.test(t)) return "Assist rate — the share of teammate baskets this player set up while on the floor. A playmaking / creation signal.";
    if (/\bts\b|true.?shoot/.test(t)) return TIP.ts;
    return "";
  }
  // decorate the common stat-label surfaces across a page. Only elements whose visible
  // text is a KNOWN stat label get a tooltip, and anything with an existing title is left
  // alone — so a broad selector is safe (non-stat headers simply don't match).
  function autoDecorate() {
    try { decorate(document, '.stat-card-label,.s-label,.stat-lbl,.stat-label,[data-stat],th,.th,.sig .st span,.dfl,.bl span:first-child'); } catch (e) {}
    try {
      document.querySelectorAll('.foot span').forEach(function (s) {
        if (s.getAttribute('title')) return; var t = tipFoot(s.textContent); if (!t) return;
        s.setAttribute('title', t); s.style.cursor = 'help'; s.style.textDecoration = 'underline dotted'; s.style.textUnderlineOffset = '2px';
      });
    } catch (e) {}
  }
  g.TDC_TIP = TIP;
  g.statTip = statTip;
  g.tipAttr = tipAttr;
  g.tipByLabel = tipByLabel;
  g.tdcDecorateTips = decorate;
  g.tdcAutoTips = autoDecorate;
  // Auto-run on any page that includes this script: on load + a debounced observer so
  // async/late-rendered stats get tipped whenever they appear. Safe from loops — the
  // observer watches childList only, while decorate sets title/style (attributes).
  if (typeof document !== 'undefined') {
    var _t; function schedule() { clearTimeout(_t); _t = setTimeout(autoDecorate, 200); }
    if (document.readyState !== 'loading') autoDecorate(); else document.addEventListener('DOMContentLoaded', autoDecorate);
    try { new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
  }
})(typeof window !== 'undefined' ? window : this);
