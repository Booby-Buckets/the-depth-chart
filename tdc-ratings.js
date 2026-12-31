/* Predictive team ratings + game lines, built from PROJECTED rosters.

   Rating pipeline (2026-27):
     1. Every rostered player gets a projected BPM: last season's bbref BPM
        through the measured lag model (0.635 + 0.785·bpm) with a class bump,
        or, with no D-I line (freshmen, newcomers), the first-year owned BPM of
        players of his 247 rank / conference level at his projected minutes
        (TDCProjGrade.frBpm). No overall enters the rating (owner rule, Oct 2026).
        Players marked out for the season are excluded.
     2. Projected minutes come from the SAME depth-chart-calibrated model as the
        team/player pages (TDCProjGrade.gradeRoster) — each player weighted by his
        projected ROLE (the coach's chart), not last season's MPG or a top-N-by-BPM
        re-sort, so a benched transfer stops counting as a starter.
     3. Roster rating = 11.75 + 2.355 × minutes-weighted projected BPM — the
        BPM→SRS mapping calibrated on 2024-25 AND 2025-26 actuals
        (r = 0.97, rmse ≈ 2.0 pts both years, scripts/calibrate_ratings.py),
        so ratings live on the SRS/point-spread scale.
     4. Final rating blends a program anchor: 0.90·roster + 0.10·(0.70·SRS'26)
        (coaching/system carryover, regressed). Teams without rosters carry
        0.70·SRS'26 and are flagged.
     5. All-Play % (Haslametrics-inspired): the chance of beating a random D1
        team, averaged over the whole field, Φ(margin/11).

   Lines: margin = ratingA − ratingB ± 3.2 home court; win prob = Φ(margin/11);
   projected score splits a projected total by the margin.

   Persistence like the awards engine: reads predictive_ratings when the table
   exists (single source of truth), else computes + caches in localStorage.
     create table if not exists predictive_ratings (
       season int primary key, data jsonb not null,
       updated_at timestamptz default now());
     alter table predictive_ratings enable row level security;
     create policy "public read"   on predictive_ratings for select using (true);
     create policy "public insert" on predictive_ratings for insert with check (true);
     create policy "public update" on predictive_ratings for update using (true);
*/
(function(g){
  const SB='https://izlqhnxowdhtdofkwrho.supabase.co';
  const KEY='sb_publishable_XQKr9A5ZP79pe0ac1RKYvA_-0dAx9Ye';
  const H={'apikey':KEY,'Authorization':'Bearer '+KEY};
  const SEASON=2027, LS_KEY='tdc_ratings_v27_'+SEASON, TTL=24*3600*1000;
  // IN-SEASON RATING (owner, Oct 12 2026 — backtest_fade.py, 69,014 games 2008-26, each week predicting the next):
  // once 2026-27 games are played, each team's rating is its opponent- and venue-adjusted margin over the games so far,
  // with our preseason rating counted as ADJ_K games of evidence that never fully fades. Next-week margin error:
  // old capped form (prior 20, cap ±2) 8.87 · KenPom-style fade to 0 by Jan 20 8.92 / Feb 15 8.88 · results only 9.30 ·
  // preseason = 8 games 8.75 (best in every month, 18 of 19 seasons; Feb 8.73 -> 8.54). Capping margins at ±20 hurt.
  const ADJ_K=8, MARGIN_CAP=40;
  const CAL_A=-0.3, CAL_B=4.16;            // BPM→SRS (recal 2026-08: was 11.75/2.355 — intercept too high + slope too shallow bunched 24 teams ≥20.3; now ~6, matching historical spread; avg-BPM roster → ~0)
  // OWNED BPM. Each returner enters the projection on the Box Plus/Minus scale.
  // A regression of bbref BPM onto OUR OWN box-derived rates (player_advanced) PLUS the
  // player's team quality — his 2026 team's owned Power Rating (team_seasons.srs). That
  // team term is the same "team adjustment" real BPM uses (a player's rating is tied to
  // how good his team actually was), and it's what lifts this fit from r~0.79 (box-only,
  // which left star-driven teams like UConn 26 spots low) to r~0.95 vs real BPM. Result is
  // de-attenuated to real-BPM spread so the CAL_A/CAL_B mapping stays valid. REPLACES the
  // old `ti40 -> BPM` shortcut (r~0.36) that compressed the star tier and scrambled ranks.
  // No Sports-Reference read: trained offline, only these static constants ship, and srs is
  // our own metric. Rebuild / re-derive: scripts/build_bpm_model.py (prints these verbatim).
  const BPM_B0=-5.17252, BPM_MU=-0.5627, BPM_K=1.0590, BPM_SRS=0.31069;
  const BPM_FEATS=['ts_pct','efg_pct','tp_pct','ft_pct','pts40','reb40','ast40','usg_pct','ast_pct','tov_pct','orb_pct','drb_pct','stl_pct','blk_pct','ti40'];
  const BPM_COEF=[0.32314,1.29670,2.03894,0.99409,0.21218,0.13564,-2.82989,-0.39381,0.64736,-0.07035,-0.13910,0.02546,0.42890,0.09517,0.47585];
  function estBpm(r, teamSrs){   // player_advanced row + his team's owned Power Rating -> owned BPM
    if(!r) return NaN;
    let s=BPM_B0 + BPM_SRS*(isFinite(teamSrs)?teamSrs:0);
    for(let i=0;i<BPM_FEATS.length;i++){
      const v=parseFloat(r[BPM_FEATS[i]]);
      if(!isFinite(v)) return NaN;
      s+=BPM_COEF[i]*v;
    }
    return BPM_MU+(s-BPM_MU)*BPM_K;
  }
  const BLEND_ROSTER=0.90, ANCHOR=0.70;    // (pre-Oct 2026 blend, kept for reference — superseded by PROG_W below)
  // PROGRAM HISTORY (Oct 2026, scripts/backtest_preseason.py). Replaying 2016-2026 preseasons out-of-sample, a
  // program's last 3 Power Ratings predicted its final rating better than a roster signal alone (RMSE 4.71 vs 5.90),
  // and the two together beat either (4.18). The fit gave program history ~2/3 of the weight against a box-score
  // roster proxy; our roster rating is richer than that proxy, so it keeps half. PROG_YRS = the relative weights of
  // seasons -1/-2/-3 (fit .34/.19/.14). The old 0.90·roster + 0.07·prior also squeezed the scale (Duke ~19 vs a
  // real top team's ~23); weights that sum to 1 put ratings back on the actual Power Rating spread.
  // OWNER (Oct 12 2026): "do 20%". Re-tested ON TOP of our own projection (which already carries the coach's last two
  // seasons): program weight 0 -> MAE 3.495, .10 3.421, .20 3.374, .30 3.356, .50 3.401 (net, 5,019 team-seasons
  // 2008-26, leave-one-season-out) — the .50 above came from a backtest against a crude roster proxy with no history in
  // it, so it double-counted history. With this week's offense terms, 20% scores 3.312 vs 3.365 at 50%.
  const PROG_W=0.20, PROG_YRS=[0.50,0.29,0.21];
  const CARRY_YRS=[0.59,0.17,0.15];        // rosterless teams: program-only fit on the same backtest
  // PROGRAM & COACH terms (build_program_prior.py → program_prior_2027.json .adj), corrections the same backtest found
  // on top of the blend: a first-year head coach costs ~1.0 (a little back if he's run a D-I program before), and below
  // the top-100 a program's long-run level (4-10 seasons back) and its league's strength pull it (fades out by +10).
  // Projected box/DNA efficiency blend: the roster rating (minute-weighted BPM) and the projected net
  // efficiency (team_eff.json, from the projected box) are two lenses on team strength (corr ~0.90).
  // Blend EFF_W of the box lens in so the projected stats explicitly move the ranking. net→SRS scale
  // (EFF_A + EFF_B·net) fit across teams. (Owner must republish for the cached rankings to update.)
  // EFF_B 1.12 -> 0.90 (Oct 2026): the projected DNA now regresses each player's fingerprint (dna_carry.py), the
  // calibration re-learns a wider net spread (sd 7.2 -> 8.9), so the net->rating slope is refit to keep the rating spread
  const EFF_W=0.85, EFF_A=1.69, EFF_B=0.90;   // near-pure projected adjusted-efficiency margin (KenPom/Barttorvik-style); roster-BPM is a light anchor
  const CARRY=0.70;                        // rosterless teams: regressed SRS'26 carryover
  // Coach effect. rosterRating is pure TALENT (a BPM→SRS mapping), so it cannot see
  // coaching at all, and the only coach signal in the blend was the program's own
  // last-season SRS — which carries the DEPARTED staff's results and knows nothing
  // about the hire. COACH_LIFT is the coach's career mean srs_lift (actual SRS minus
  // what his roster's talent predicted), shrunk by how many seasons back it and capped
  // so a 2-year sample can't swing a projection. Applied only to rostered teams:
  // carryover teams are rated off their own actual SRS, which already embeds coaching.
  // COACH_W 0.60 -> 0.15 (owner, Oct 12 2026): at 20% program history the coach-record term fits ~0.16 and adds ~nothing
  // (MAE 3.312 -> 3.310); the offense projection now carries the coach's value-added itself (calibrate_projected_dna.py).
  const COACH_W=0.15, COACH_K=5, COACH_CAP=3.0;
  // Shot-making de-luck (Shot Genome). A returner's BPM is partly propped up by
  // shooting ABOVE the quality of his looks (his eFG − his Look Quality). Shot-making
  // over-expectation is only ~half repeatable, so we shave the transient part off his
  // projected BPM before the lag model runs: a hot shooter regresses, a cold one who
  // generated good looks gets a bump. Bounded so it can never dominate real talent.
  const SHOT_K=0.10;        // each eFG-pt over shot quality ≈ 0.10 BPM of value
  const SHOT_REGRESS=0.55;  // fraction of shot-making-over-expectation that's transient
  const SHOT_CAP=1.2;       // max BPM shaved/added per player
  const SHOT_MINFGA=120;    // need a real shot sample
  // Continuity. A high share of returning minutes tends to over-perform raw talent
  // (chemistry/system familiarity) — a standard early-season signal. Small bounded
  // nudge on the final rating, centered on a typical returning-minutes share.
  const CONT_BASE=35, CONT_K=0, CONT_CAP=1.5;   // K=0 (Sept 29 2026): returning minutes now live in the calibrated projection (calibrate_projected_dna.py), so this bump would double-count
  // Scoring-engine scarcity. Owned BPM rewards efficient LOW-usage players (its usg
  // coefficient is negative), so a rotation of efficient role players with no primary
  // bucket-getter can over-rate (e.g. Saint Louis: everyone efficient, nobody >~18 pts/40).
  // Penalize teams whose best real-load scorer falls below a per-40 threshold — but WAIVE it
  // in proportion to elite PLAYMAKING (a distributor engine) or elite DEFENSE, so a pass-first
  // PG team (Michigan State, top ast% ~53) or a defense-led team (Arizona) isn't punished for
  // lacking a volume scorer. leadPts40 = best pts/40 among rotation regulars using ≥SCE_USG%;
  // carve = max(playmaking ramp on top ast%, defense ramp on minutes-weighted stl%+blk%).
  // All tunable; set SCE_K=0 to disable. Calibrated on 2026-27 rosters (see the ratings notes).
  // Calibrated on the 2026-27 field (projected-minutes rotations): TARGET=19 pts/40 only bites
  // teams with a genuinely weak lead scorer (SLU 18.4) and spares borderline ones (Arizona 19.1);
  // cap 2.0 keeps it a nudge, not a hammer. AST/DEF carve ramps set to the real distribution so
  // only elite distributors (MSU 53) / elite steal-block defenses (>~4.5) get waived.
  const SCE_TARGET=19.0, SCE_K=0.45, SCE_CAP=2.0;   // pen = K·max(0, TARGET − leadPts40), capped
  const SCE_MINMIN=18, SCE_USG=20;                  // "rotation regular" proj. minutes; real-load usage
  const SCE_AST_LO=25, SCE_AST_HI=42;               // playmaking carve-out ramp (top ast%)
  const SCE_DEF_LO=3.8, SCE_DEF_HI=6.0;             // defense carve-out ramp (mw stl%+blk%)
  // home court measured from our 20yr game history, controlled for opponent
  // strength (scripts/calibrate_hca.py): a baseline curve by opponent rating
  // (~+3.7 vs decent visitors, larger vs weak ones) + a shrunk per-venue
  // offset (r.hcaOff). HOME_ADV is only the no-data fallback.
  const HOME_ADV=3.7, SIGMA=11;
  // Gap → points. Re-backtested Oct 2026 (91k D-I v D-I games, 2010-26, last season's SRS as the
  // preseason rating): the best slope is ~0.95-1.0, and our ratings now track last season's SRS at
  // slope 0.96 (was 0.85 when this was 1.15) — so a rating point is worth one point of margin.
  // The old 1.15 plus the home-court scale bug (below) priced Duke-Army at -55.
  const GAP_STRETCH=1.0;
  // Blowout tail: past ~30 points real margins stop growing as fast (walk-ons, running clock).
  // Backtest: predicted 35-40 → actual 33.8, 45-50 → 39.2. Soft knee at TAIL_K, slope TAIL_S beyond.
  const TAIL_K=30, TAIL_S=0.5;
  function tame(m){ const a=Math.abs(m); return a<=TAIL_K?m:Math.sign(m)*(TAIL_K+TAIL_S*(a-TAIL_K)); }
  let _hcaCurve=null;                      // {base:[[opp,edge],...], capMin, centered, d1Mean}
  // The curve's x-axis is opponent strength CENTERED on the D-I average (calibrate_hca.py), i.e. our
  // rating scale. A legacy (raw-SRS) curve cached in an old published blob is read with the pooled
  // D-I offset until the fresh curve loads; raw SRS values go through baseHcaSrs().
  const LEGACY_D1=9.74;
  function baseHca(oppRating){
    if(!_hcaCurve||!_hcaCurve.base||!_hcaCurve.base.length) return HOME_ADV;
    const pts=_hcaCurve.base;
    const o=_hcaCurve.centered?oppRating:oppRating+LEGACY_D1;
    const x=Math.max(_hcaCurve.capMin!=null?_hcaCurve.capMin:-10, Math.min(pts[pts.length-1][0], o));
    if(x<=pts[0][0]) return pts[0][1];
    for(let i=1;i<pts.length;i++){
      if(x<=pts[i][0]){
        const [x0,y0]=pts[i-1],[x1,y1]=pts[i];
        return y0+(y1-y0)*(x-x0)/(x1-x0);
      }
    }
    return pts[pts.length-1][1];
  }  // raw SRS (team_seasons.srs, D-I average ≈ +12) → the same edge
  // game type (calibrate_hca.py, last 5 seasons D-I v D-I): non-conference hosts beat the curve by ~1 pt more than
  // league hosts, so the curve (an average of both) is split — non-conf ≈ +0.66, conf ≈ −0.32, season average unchanged.
  // Same non-empty conference = league game. Neutral games get no home edge at all, so this never applies to them.
  const TYPE_ADJ_FALLBACK={non:0.66, conf:-0.32};
  function typeAdj(a,b){ const t=(_hcaCurve&&_hcaCurve.typeAdj)||TYPE_ADJ_FALLBACK;
    const ca=a&&a.conf, cb=b&&b.conf; return (ca&&cb&&ca===cb)?(+t.conf||0):(+t.non||0); }
  function baseHcaSrs(srs){ const d=(_hcaCurve&&_hcaCurve.d1Mean!=null)?_hcaCurve.d1Mean:LEGACY_D1; return baseHca(srs-d); }
  let _hcaP=null;
  function loadHca(){ if(_hcaP) return _hcaP;
    _hcaP=fetch('scripts/data/team_hca.json?v=c2').then(r=>r.ok?r.json():null).then(d=>{
      if(d&&d.base&&d.centered) _hcaCurve={base:d.base,capMin:d.capMin,centered:true,d1Mean:d.d1Mean,typeAdj:d.typeAdj||null}; }).catch(()=>{});
    return _hcaP; }


  function phi(x){ const t=1/(1+0.2316419*Math.abs(x)), d=0.3989423*Math.exp(-x*x/2);
    const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
    return x>0?1-p:p; }
  function cls(yr){ yr=((yr||'')+'').toLowerCase();
    return yr.includes('fr')?'FR':yr.includes('so')?'SO':yr.includes('jr')?'JR':'SR'; }
  const CLS_BUMP={FR:0.5,SO:0.2,JR:0.1,SR:0};
  const REPL_BPM=-4.5;   // replacement level (GM Mode's empty rotation spots): a walk-on's BPM, not an overall

  async function fetchPaged(url,pageSize){
    const out=[]; let off=0; pageSize=pageSize||1000;
    while(true){
      const r=await fetch(url,{headers:{...H,'Range-Unit':'items','Range':off+'-'+(off+pageSize-1)}});
      if(!r.ok) break;
      const batch=await r.json();
      if(!Array.isArray(batch)||!batch.length) break;
      out.push(...batch);
      if(batch.length<pageSize) break;
      off+=pageSize;
    }
    return out;
  }
  // short roster name ("Duke") → full team_seasons name ("Duke Blue Devils").
  // Word-prefix candidates disambiguated by CONFERENCE first — "Illinois"
  // matches both the Fighting Illini and Illinois State, and only the league
  // tells them apart — then fewest words / shortest.
  const CONF_FRAG={'B10':'Big Ten','SEC':'Southeastern','ACC':'Atlantic Coast','BIG-12':'Big 12','Big-East':'Big East'};
  // roster-sheet abbreviations that don't prefix-match the team_seasons name — without
  // these the roster projection AND the carryover row both land in the field (ECU and
  // East Carolina Pirates were ranked as two teams)
  const SHORT_ALIAS={'ECU':'East Carolina','FAU':'Florida Atlantic','UMass':'Massachusetts','UMKC':'Kansas City',
    'Pitt':'Pittsburgh','Miami (FL)':'Miami','Hawaii':"Hawai'i",'UNC':'North Carolina','USF':'South Florida','FIU':'Florida International',
    // all-D1 rosters (Oct 2026): names that miss, or prefix-match the WRONG school
    // ("Penn" → Penn State, "North Dakota" → North Dakota State) — each was ranked twice
    'Penn':'Pennsylvania','North Dakota':'North Dakota Fighting Hawks','St. Thomas':'St. Thomas-Minnesota',
    'FDU':'Fairleigh Dickinson','IU Indy':'IU Indianapolis','Central Connecticut State':'Central Connecticut'};
  function matchFull(short, tsRows, confCode){
    if(SHORT_ALIAS[short]) short=SHORT_ALIAS[short];
    let cands=tsRows.filter(t=>t.team===short||t.team.indexOf(short+' ')===0);
    if(!cands.length&&short.indexOf('-')>=0){   // "NC-State" → "NC State Wolfpack"
      const sp=short.replace(/-/g,' ');
      cands=tsRows.filter(t=>t.team===sp||t.team.indexOf(sp+' ')===0);
    }
    if(!cands.length) return null;
    const frag=CONF_FRAG[confCode];
    if(frag){
      const inConf=cands.filter(t=>(t.conference||'').indexOf(frag)>=0);
      if(inConf.length) cands=inConf;
    }
    const nopar=cands.filter(t=>t.team.indexOf('(')<0);
    const pool=(short.indexOf('(')<0&&nopar.length)?nopar:cands;
    return pool.sort((a,b)=>(a.team.split(/\s+/).length-b.team.split(/\s+/).length)||(a.team.length-b.team.length))[0].team;
  }

  // in-season rating (see ADJ_K). games: [{home, away, home_score, away_score, neutral}] (finals only).
  // Solves  rating_i = (ADJ_K·preseason_i + Σ (opp rating + margin − venue edge)) / (ADJ_K + games_i)  for every team
  // at once (Gauss-Seidel; strictly diagonally dominant so it converges). The venue edge uses the PRESEASON ratings so
  // the system stays linear. Mutates rows: r.preRating, r.form (= rating − preRating), r.formGp, r.rating.
  function applyForm(rows, games){
    const idx={}; rows.forEach((r,i)=>{ idx[r.full]=i; });
    const P=rows.map(r=>+r.rating||0), R=P.slice(), adj=rows.map(()=>[]);
    (games||[]).forEach(g=>{
      const hi=idx[g.home], ai=idx[g.away];
      if(hi==null||ai==null||g.home_score==null||g.away_score==null) return;
      // BLOWOUT CAP (owner, Nov 22 2026: USC rising on 76- and 45-point wins over the worst teams): a final margin counts up
      // to ±MARGIN_CAP. Backtest 2008-26 (94,554 next-week games, prior K=8): cap 40 MAE 9.004 vs uncapped 9.020, first six
      // weeks 9.778 vs 9.796; tighter caps hurt (25: 9.079, 30: 9.032) — past ~40 points the margin is garbage time.
      const hc=g.neutral?0:baseHca(P[ai])+(rows[hi].hcaOff||0)+typeAdj(rows[hi],rows[ai]), raw=g.home_score-g.away_score,
        m=Math.max(-MARGIN_CAP,Math.min(MARGIN_CAP,raw))-hc;
      adj[hi].push([ai, m]); adj[ai].push([hi, -m]);
    });
    for(let it=0; it<200; it++){
      let mx=0;
      for(let i=0;i<R.length;i++){ const a=adj[i]; if(!a.length) continue;
        let num=ADJ_K*P[i]; for(let k=0;k<a.length;k++) num+=R[a[k][0]]+a[k][1];
        const v=num/(ADJ_K+a.length); mx=Math.max(mx, Math.abs(v-R[i])); R[i]=v; }
      if(mx<1e-4) break;
    }
    rows.forEach((r,i)=>{ r.preRating=+P[i].toFixed(2); r.formGp=adj[i].length; r.form=+(R[i]-P[i]).toFixed(2); r.rating=+R[i].toFixed(2); });
  }

  // Owner's freshman projection overrides {byEspn/byNameTeam: {bpm, min}}, applied
  // during a rebuild() so a freshman's PROJECTED STATS (not his OVR) move the
  // canonical projected rankings — same stat-derived currency as returners.
  let _ovr=null, _CTX=null;
  // scripts/data/minutes_overrides_2027.json: a null drops the freshman editor's typed minutes so the depth chart sets
  // them — the same rule the projection builds follow (owner, Oct 20 2026: UConn's Amosov kept 22.5 editor minutes
  // from 11th on the chart). Numeric overrides are already baked into the projected minutes this engine reads.
  let _MINOV=null;
  const _minOvReady=fetch('scripts/data/minutes_overrides_2027.json?v='+Math.floor(Date.now()/600000)).then(r=>r.ok?r.json():null).then(j=>{ _MINOV=j||{}; }).catch(()=>{ _MINOV={}; });
  function _minDropped(p){ const t=_MINOV&&_MINOV[(p.team||'').trim()]; if(!t||typeof t!=='object') return false;
    const n=(p.name||'').trim().toLowerCase(); return Object.keys(t).some(k=>k.trim().toLowerCase()===n&&t[k]===null); }
  // owner-entered injuries (tdc-injury.js, public-readable blob): "out" = off the season
  function _injOut(p){ try{ return !!(g.TDCInjury && g.TDCInjury.isOut(p)); }catch(e){ return false; } }
  async function compute(){
    if(g.TDCFresh && g.TDCFresh.load){ try{ await g.TDCFresh.load(); }catch(e){} }
    await _minOvReady;
    let [teams, players, bb, ts, hcaData, coachData, sgData, contData, levelData, effData, scrimData, progData, eraData]=await Promise.all([
      fetch(SB+'/rest/v1/teams?select=name,conf,conference,head_coach,coach&limit=500',{headers:H}).then(r=>r.json()),
      fetchPaged(SB+'/rest/v1/players?name=neq.%E2%80%94&select=name,team,espn_id,yr,class_year,tdc_grade,mpg,ppg,rpg,depth_order,is_injured,hometown&order=id.asc'),
      fetchPaged(SB+'/rest/v1/player_advanced?season_year=eq.2026&espn_id=not.is.null&select=espn_id,team,ts_pct,efg_pct,tp_pct,ft_pct,pts40,reb40,ast40,usg_pct,ast_pct,tov_pct,orb_pct,drb_pct,stl_pct,blk_pct,ti40&order=espn_id.asc'),
      // three seasons are 1,093 rows and one request returns 1,000 at most, which left 93 teams (South Carolina Upstate to
      // Youngstown State) without their 2023-24 rating: two requests, and a failed one throws like the single one did
      Promise.all(['in.(2025,2026)','eq.2024'].map(y=>fetch(SB+'/rest/v1/team_seasons?season_year='+y+'&select=season_year,team,conference,srs,tier&order=season_year.desc,team.asc',{headers:H}).then(r=>{ if(!r.ok) throw new Error('team_seasons HTTP '+r.status); return r.json(); }))).then(a=>a[0].concat(a[1])),
      fetch('scripts/data/team_hca.json?v=c2').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('data/coach-careers.json').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/shot_genome_players.json').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('data/continuity.json').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/level_adj.json').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/team_eff.json?v=15').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/scrim_trends_2027.json?v=6').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/program_prior_2027.json?v=1').then(r=>r.ok?r.json():null).catch(()=>null),
      fetch('scripts/data/program_era_2027.json?v=1').then(r=>r.ok?r.json():null).catch(()=>null),
    ]);
    const ppOf=(progData&&progData.teams)||{};
    // Long-run level + league terms only, REFIT at PROG_W 0.20 (owner, Oct 12 2026): on the 80/20 blend the first-year
    // coach terms add nothing (MAE +0.002 — the coach-following history already prices a new coach) and the level terms
    // are small: per point ABOVE the D-I average (raw Power Rating ~ 10.84 + 0.859·net), faded above the top-100 line
    // exactly as build_program_prior.py fades them. The old .adj applied them to RAW ratings (avg +10.8), which handed
    // every below-top-100 program a built-in lift (Oregon +1.90 -> ~+0.1 now). MAE 3.312 -> 3.303.
    const P10_K=0.053, CONFL_K=0.064, PR_MEAN=10.84;
    const progAdjOf=full=>{ const q=ppOf[full]; if(!q) return 0;
      const lw=(+q.p10>0)?(+q.p10L||0)/(+q.p10):((+q.conf>0)?(+q.confL||0)/(+q.conf):0);
      if(!(lw>0)) return 0;
      return +(lw*(P10_K*((+q.p10||PR_MEAN)-PR_MEAN)+CONFL_K*((+q.conf||PR_MEAN)-PR_MEAN))).toFixed(2); };
    // PRESEASON SCRIMMAGES (build_scrim_trends.py): each team's Reality-weighted result vs our line,
    // each game clipped to ±12 vs the line, shrunk toward 0 (20-game prior) and capped ±1.5 (owner, Oct 12: one scrimmage moves ~0.5 at most).
    const scrimOf=((scrimData&&scrimData.teams)||{});
    // Projected team efficiency (build_projected_dna.py → team_eff.json "2027"), keyed by FULL name:
    // {o,d,net}. Its NET is the box/DNA lens on team strength; blended into the roster rating so the
    // projected box explicitly moves the ranking (they correlate ~0.90; the blend mainly pulls the
    // teams where the two disagree, e.g. Kansas up / a hot-BPM roster down). net→SRS scale ~1.69+1.12·net.
    const _eff2027=(effData&&effData['2027'])||{};
    const hcaOf=(hcaData&&hcaData.teams)||{};
    const confOf={}; (teams||[]).forEach(t=>{ confOf[t.name]=t.conf||t.conference||''; });
    // LEVEL-OF-COMPETITION regression, applied at the SOURCE (per player, on projected BPM)
    // rather than as a flat team tax. A mid-major's production is earned against a weaker
    // schedule, so its top teams' projected rosters run too high (Saint Louis, Utah State kept
    // landing top-15). Discount each rotation player's positive projected BPM by how far his
    // LEAGUE sits below the HIGH-MAJOR line — so the tax targets the inflated top-of-conference
    // rosters (scaled by the value each player brings) and leaves modest mid-major teams alone.
    // Above the high-major line (top 7 leagues: Big 12…Pac-12) the gap is 0 → power teams untouched.
    const CONF_STR=(levelData&&levelData.conf_strength)||{}, TEAM_CONF=(levelData&&levelData.team_conf)||{};
    // LEAGUE STRENGTH (owner, Oct 12 2026: "try and build the league strength adjustment"). Our roster projections read
    // box scores at face value, so teams from strong leagues beat them (+1.0 pts/100, top 20% of leagues) and weak-league
    // teams fall short (−0.6). On the 80/20 blend, leave-one-season-out 2008-26 (5,019 team-seasons): net MAE 3.312 ->
    // 3.275, better in 16 of 19 seasons, with the league's 5-season average Power Rating (level_adj.json, the same file
    // the player projection's competition discount uses). It REPLACES the long-run level / faded league terms (with it
    // they add nothing: 3.277). Per point of league strength above the D-I average, applied to every projected team.
    const LEAGUE_K=0.0796;
    const _lgV=Object.keys(TEAM_CONF).map(t=>CONF_STR[TEAM_CONF[t]]).filter(v=>isFinite(v));
    const LEAGUE_MEAN=_lgV.length?_lgV.reduce((a,b)=>a+b,0)/_lgV.length:0;
    const leagueAdjOf=full=>{ const c=TEAM_CONF[full], v=(c!=null)?CONF_STR[c]:null; return (v!=null&&isFinite(v))?+(LEAGUE_K*(v-LEAGUE_MEAN)).toFixed(2):0; };
    const LEVEL_HM=19.5, LEVEL_BPM_K=0.05, LEVEL_BPM_MAX=0.45;   // high-major line; per-SRS-gap haircut; cap
    // proven-elite exception: a mid-major whose OWN schedule-adjusted prior clears this line has
    // earned its level (SRS already adjusts for schedule) — taper its discount toward FLOOR so an
    // outlier like Gonzaga isn't treated as a typical mid-major; the rest of its league keeps full.
    const LEVEL_PROVEN_HM=17.0, LEVEL_PROVEN_SPAN=5.0, LEVEL_PROVEN_FLOOR=0.3;
    // coach lift runs through the SAME strength-of-competition logic: a positive lift earned
    // against a weak schedule is tapered so a mid-major coach can't out-bonus a proven
    // high-major one (Dutcher/Jacobson were sitting above Izzo). Stronger coefficient than the
    // roster because the anomaly is starker; the proven-elite taper still spares Few.
    const COACH_LEVEL_K=0.20, COACH_LEVEL_MAX=0.55;
    // hand regression on a coach's lift when his career overachievement carries real
    // uncertainty into a NEW program (we have no reliable first-year-at-a-new-school signal):
    const COACH_LIFT_MULT={ 'ben jacobson': 0.55 };   // just moved Northern Iowa -> Utah State
    function levelGapFor(full){
      const cf=TEAM_CONF[full]; const str=(cf!=null)?CONF_STR[cf]:null;
      return (str==null)?0:Math.max(0, LEVEL_HM-str);
    }
    // teams.head_coach is maintained from the roster sheet, so it reflects offseason
    // hires the Sports-Reference scrape hasn't seen yet — that's the whole point here.
    const cn=s=>(''+(s||'')).toLowerCase().replace(/[.'`]/g,'').replace(/\s+/g,' ').trim();
    // first-initial+last key so a sheet hire's nickname (Mike) still matches the career
    // record (Michael) when the last name is unique — mirrors the projection/coach-panel bridge.
    const _NICK={mike:'michael',will:'william',bill:'william',charlie:'charles',matt:'matthew',nick:'nicholas',tony:'anthony',jimmy:'james',jim:'james',
      rob:'robert',bobby:'robert',tom:'thomas',tommy:'thomas',joe:'joseph',danny:'daniel',dave:'david',chris:'christopher',alex:'alexander',ben:'benjamin',
      sam:'samuel',zach:'zachary',jake:'jacob',josh:'joshua',andy:'andrew',steve:'steven',greg:'gregory',jon:'jonathan',johnny:'john',pat:'patrick',eddie:'edward'};
    const _first=s=>((''+(s||'')).toLowerCase().replace(/[^a-z ]/g,' ').split(/\s+/).filter(Boolean)[0]||'');
    const _firstOk=(a,b)=>{ const fa=_first(a), fb=_first(b); if(!fa||!fb) return false; const na=_NICK[fa]||fa, nb=_NICK[fb]||fb;
      return na===nb || (Math.min(fa.length,fb.length)>=3 && (fa.startsWith(fb)||fb.startsWith(fa))); };
    const _il=s=>{ const p=(''+(s||'')).toLowerCase().replace(/[^a-z ]/g,' ').split(/\s+/).filter(Boolean); return p.length>=2?(p[0][0]+'|'+p[p.length-1]):null; };
    const liftByCoach={}, liftByIL={};
    Object.keys(coachData||{}).forEach(k=>{ const c=coachData[k];
      if(c&&c.n&&c.lf!=null){ const rec={lf:+c.lf, n:+c.ln||0, nm:c.n}; liftByCoach[cn(c.n)]=rec;
        const il=_il(c.n); if(il){ (liftByIL[il]=liftByIL[il]||[]).push(rec); } } });
    const coachAdjOf={};
    (teams||[]).forEach(t=>{
      const _hc=({'mike byington':'mark byington'})[cn(t.head_coach||t.coach)]||(t.head_coach||t.coach);   // sheet misspellings
      let rec=liftByCoach[cn(_hc)];
      // the initial key only proposes; first names must agree (same, nickname, or prefix) — "Dustin Ford" isn't Dana Ford
      if(!rec){ const il=_il(_hc), a=il&&liftByIL[il]; if(a&&a.length===1&&_firstOk(_hc,a[0].nm)) rec=a[0]; }
      if(!rec||!rec.n) return;
      const shrunk=rec.lf*(rec.n/(rec.n+COACH_K));          // 3 seasons counts ~3/8
      let cadj=COACH_W*shrunk;
      const mult=COACH_LIFT_MULT[cn(t.head_coach||t.coach)]; if(mult!=null) cadj*=mult;   // new-program uncertainty
      coachAdjOf[t.name]=+Math.max(-COACH_CAP,Math.min(COACH_CAP,cadj)).toFixed(2);
    });
    // Shot Genome per-player: eFG over Look Quality = shot-making luck (in eFG pts)
    const sgByEspn={}; ((sgData&&sgData.players)||[]).forEach(p=>{
      if(p.espn_id!=null && p.lq!=null && p.efg!=null && (p.fga||0)>=SHOT_MINFGA)
        sgByEspn[p.espn_id]={luck:p.efg-p.lq, fga:p.fga}; });
    const tsAll=(ts||[]); ts=tsAll.filter(t=>+t.season_year===2026);
    const tsRows=ts;
    const srsOf={}, srs25={}, srs24={};
    tsAll.forEach(t=>{ if(t.srs==null) return; const v=parseFloat(t.srs), y=+t.season_year;
      (y===2026?srsOf:y===2025?srs25:srs24)[t.team]=v; });
    // program history composite (seasons -1/-2/-3; a missing year falls back to the newer one)
    // ERA (owner, Oct 12 2026, option D): a season coached by someone other than the current coach counts half
    // (program_era_2027.json from calibrate_projected_dna.py). The total weight is kept, only its split moves.
    const ERA=(eraData&&eraData.teams)||{};
    function programOf(full, W){ const p1=srsOf[full]; if(!isFinite(p1)) return null;
      const p2=isFinite(srs25[full])?srs25[full]:p1, p3=isFinite(srs24[full])?srs24[full]:p2;
      const e=ERA[full], m=e?e.map(x=>x?1:0.5):[1,1,1];
      const wt=W[0]+W[1]+W[2], we=W[0]*m[0]+W[1]*m[1]+W[2]*m[2];
      return (W[0]*m[0]*p1+W[1]*m[1]*p2+W[2]*m[2]*p3)*wt/we; }
    // Owned BPM per returner. Needs his 2026 team's owned Power Rating (srs) as the
    // team-adjustment term — player_advanced.team matches team_seasons.team exactly.
    // bpm  = owned BPM incl. his 2025-26 team's SRS context; bpm0 = context-neutral
    // (SRS=0) so a TRANSFER doesn't carry his old team's quality to his new school.
    const advById={}; (bb||[]).forEach(r=>{ if(r.espn_id!=null){ const b=estBpm(r, srsOf[r.team]); if(isFinite(b)) advById[r.espn_id]={bpm:b, bpm0:estBpm(r,0), team:r.team,
      usg:parseFloat(r.usg_pct), pts40:parseFloat(r.pts40), ast:parseFloat(r.ast_pct), stl:parseFloat(r.stl_pct), blk:parseFloat(r.blk_pct)}; } });

    // group rostered players by team
    const byTeam={};
    (players||[]).forEach(p=>{
      const hs=(p.hometown||'').trim().toLowerCase();
      if(!p.name||p.is_injured||hs==='injured'||hs==='out'||_injOut(p)) return;
      (byTeam[p.team]=byTeam[p.team]||[]).push(p);
    });

    const rows=[], _scratch=[];
    // ONE team's rating from ANY roster (players-table rows). The rankings run it over every
    // rostered program below; GM Mode (moneyball.html) calls it through TDC_RATINGS.rateRoster
    // on edited rosters so a signing / cut is scored by exactly this engine.
    //   opts.baseMw: the team's REAL roster minute-weighted BPM. team_eff's projected net is
    //   precomputed for the real roster only, so an edited roster moves that box/DNA term by the
    //   same BPM change (else 85% of the rating would ignore the move).
    //   opts.noProgram: a fantasy roster with no program (no prior / coach / continuity / level).
    //   opts.minutes: per-player minutes aligned with roster (overrides the projection's minutes).
    function rateTeam(short, roster, opts){
      opts=opts||{};
      // new team's own Power Rating (2025-26 SRS) — the level this roster projects INTO.
      // Used both for the program-anchor blend below and the transfer level-of-comp discount.
      const full=opts.noProgram?'':(matchFull(short, tsRows, confOf[short])||short);
      const prior=opts.noProgram?undefined:srsOf[full];
      const newSrs=isFinite(prior)?prior:0;
      // this team's strength-of-competition haircut on projected BPM (0 for high-major leagues),
      // tapered down for a proven-elite mid-major whose own prior clears the proven line (Gonzaga)
      let levelDisc=Math.min(LEVEL_BPM_MAX, LEVEL_BPM_K*levelGapFor(full));
      if(levelDisc>0 && isFinite(prior) && prior>LEVEL_PROVEN_HM)
        levelDisc*=Math.max(LEVEL_PROVEN_FLOOR, 1-(prior-LEVEL_PROVEN_HM)/LEVEL_PROVEN_SPAN);
      // PROJECTED minutes from the depth-chart-calibrated model (same one team/player
      // pages use), so the rating weights each player by his projected ROLE, not last
      // season's minutes — a benched transfer stops counting as a starter. Falls back to
      // last-season mpg if the module isn't loaded.
      let projMin=(opts.minutes&&opts.minutes.length===roster.length)?opts.minutes.slice():null;   // GM Mode: minutes from its own depth chart
      if(!projMin && window.TDCProjGrade && TDCProjGrade.gradeRoster){
        try{ const gr=TDCProjGrade.gradeRoster(roster); projMin=roster.map((p,i)=>(gr[i]&&isFinite(gr[i].min))?gr[i].min:null); }catch(e){}
      }
      let entries=roster.map((p,i)=>{
        // (Oct 2026: no overall enters the rating — a player with no D-I line is valued by the first-year model)
        const c=cls(p.yr||p.class_year);
        const adv=p.espn_id!=null?advById[p.espn_id]:null;
        // TRANSFER: his 2025-26 team differs from his 2026-27 program, so the team-defense/
        // quality credit baked into his BPM doesn't fully follow him — keep his own
        // production + only HALF the team-context boost (blend toward the context-neutral bpm0).
        const isXfer = !!(adv && adv.team && !String(adv.team).toLowerCase().startsWith(String(short).toLowerCase()));
        let bpm=adv?adv.bpm:NaN;   // OWNED BPM (regression on our box rates; see estBpm)
        if(isXfer && adv && isFinite(adv.bpm0)) bpm=0.5*bpm+0.5*adv.bpm0;
        // de-luck: shave the transient part of shooting-over-shot-quality off BPM
        // before the lag model. Follows the player, so only returners carry it.
        let luckEfg=0, deluck=0;
        const sg=p.espn_id!=null?sgByEspn[p.espn_id]:null;
        if(isFinite(bpm) && sg){
          luckEfg=sg.luck;
          deluck=Math.max(-SHOT_CAP, Math.min(SHOT_CAP, SHOT_REGRESS*SHOT_K*luckEfg));
          bpm=bpm-deluck;
        }
        let projBpm=isFinite(bpm)?(0.635+0.785*bpm+(CLS_BUMP[c]||0)):NaN;   // no D-I line → first-year model below, once his minutes are known
        // LEVEL-OF-COMPETITION discount: production earned against a weaker schedule doesn't
        // fully translate when a transfer steps UP a level. Regress projected BPM by the size
        // of the jump from his old team's Power Rating to his new team's (capped; no boost for
        // stepping down). Keeps mid-major transfers from projecting like high-major starters.
        if(isXfer && isFinite(projBpm) && projBpm>0){
          // Regress a transfer's PRODUCTION toward the mean by the size of the jump up a level
          // — multiplicative so it scales with how much value he's projected to bring (a
          // mid-major STAR sheds a lot, a modest role player barely moves and never goes
          // negative). Only positive projections; no penalty for stepping down.
          const oldSrs=(adv && adv.team && isFinite(srsOf[adv.team]))?srsOf[adv.team]:0;
          const srsJump=newSrs-oldSrs;
          // ALSO weigh the LEAGUE-level jump: a low-major star moving to a REBUILDING high-major
          // has a small team-SRS gap (e.g. Winthrop 1.2 -> Notre Dame 6.7 = +5.5, only 11%) that
          // badly understates the step up in competition (Big South -> ACC). Use whichever jump
          // is larger, on the same conf-strength scale as levelDisc, so the tax reflects the real
          // level change regardless of how good his new team happened to be last year.
          const _oc=(adv && adv.team)?TEAM_CONF[adv.team]:null, _nc=TEAM_CONF[full];
          const confJump=(_oc!=null && _nc!=null && CONF_STR[_oc]!=null && CONF_STR[_nc]!=null)
                         ? (CONF_STR[_nc]-CONF_STR[_oc]) : 0;
          const jump=Math.max(srsJump, confJump);
          if(jump>0) projBpm*=(1-Math.min(0.5, jump*0.02));
        }
        // STRENGTH-OF-COMPETITION regression (all rotation players on a sub-high-major team):
        // scale positive projected BPM down by the league's distance below the high-major line,
        // so a top mid-major's inflated roster regresses toward reality. Never flips a sign.
        if(isFinite(projBpm) && projBpm>0 && levelDisc>0) projBpm*=(1-levelDisc);
        const isTr=!!(p.hometown&&(''+p.hometown).trim());
        const hasStats=(parseFloat(p.ppg)||0)>0;
        let min=(projMin&&projMin[i]!=null)?projMin[i]
                 :(hasStats?Math.max(4,(parseFloat(p.mpg)||8)*(isTr?0.95:1))
                          :(()=>{ let bm=NaN; try{ bm=(window.TDCProjGrade&&TDCProjGrade.buildMin)?TDCProjGrade.buildMin(p):NaN; }catch(e){} return isFinite(bm)?bm:10; })());
        // a transfer's role at a new school is uncertain — cap his projected minutes bump
        if(!opts.minutes && isXfer && isFinite(min)){ const lm=parseFloat(p.mpg); if(isFinite(lm)) min=Math.min(min, lm+10); }
        // Owner's freshman projection: value him by his PROJECTED STATS (a BPM
        // computed from the projected box score) and projected minutes — the same
        // currency as returners — rather than the grade/OVR fallback.
        let frEdit=0;
        if(_ovr){ const ov=(p.espn_id!=null&&_ovr.byEspn&&_ovr.byEspn[p.espn_id])?_ovr.byEspn[p.espn_id]
                    :(_ovr.byNameTeam&&_ovr.byNameTeam[((p.team||'')+'|'+(p.name||'')).toLowerCase()]);
          if(ov){ if(ov.min!=null&&!isNaN(+ov.min)&&!_minDropped(p)) min=Math.max(4,+ov.min);
                  // a returner's real BPM stands; a newcomer gets the editor's play-style EDITS on top of
                  // the first-year model (bpm - bpm0, same estBPM scale) — never the editor's OVR
                  if(!isFinite(projBpm)&&ov.bpm!=null&&ov.bpm0!=null&&isFinite(+ov.bpm-ov.bpm0)) frEdit=+ov.bpm-ov.bpm0; } }
        // NEWCOMER (no D-I line): what first-year players of his rank / level produced, in owned BPM
        // at his projected minutes (TDCProjGrade.frBpm, build_freshman_model.py) — not his overall
        if(!isFinite(projBpm)){
          let fb=NaN; try{ fb=(window.TDCProjGrade&&TDCProjGrade.frBpm)?TDCProjGrade.frBpm(p, min):NaN; }catch(e){}
          projBpm=p._repl?REPL_BPM:((isFinite(fb)?fb:-1.5)+frEdit);   // GM Mode's empty rotation spot = a replacement-level body
          if(isFinite(projBpm)&&projBpm>0&&levelDisc>0) projBpm*=(1-levelDisc);
        }
        return {projBpm,min,luckEfg,hasSg:!!sg,
          usg:adv?adv.usg:NaN, pts40:adv?adv.pts40:NaN, ast:adv?adv.ast:NaN, stl:adv?adv.stl:NaN, blk:adv?adv.blk:NaN};
      });
      // Rotation is now defined by the PROJECTED minutes (the depth chart), not a
      // top-11-by-BPM re-sort — so a high-BPM player the coach benches is weighted by his
      // real projected role. Deep bench self-weights to ~0; keep the projected rotation.
      const rot=entries.filter(e=>e.min>=3);
      const minSum=rot.reduce((s,e)=>s+e.min,0)||1;
      const mw=rot.reduce((s,e)=>s+e.projBpm*(e.min/minSum),0);
      let rosterRating=CAL_A+CAL_B*mw;
      // Blend in the projected box/DNA efficiency (team_eff net → SRS) so the projected stats move the
      // ranking. Only when the team has a projected-efficiency row; otherwise the BPM roster stands.
      const _ef=opts.noProgram?null:_eff2027[full];
      if(_ef && isFinite(+_ef.net)){ const effTerm=EFF_A+EFF_B*(+_ef.net)+((opts.baseMw!=null&&isFinite(opts.baseMw))?CAL_B*(mw-opts.baseMw):0);
        rosterRating=(1-EFF_W)*rosterRating + EFF_W*effTerm; }
      rosterRating=+rosterRating.toFixed(2);
      // team shot luck: minutes-weighted eFG-over-quality of the rotation's returners
      const sgEnt=rot.filter(e=>e.hasSg); const sgMin=sgEnt.reduce((s,e)=>s+e.min,0);
      const shotLuck=sgMin?+(sgEnt.reduce((s,e)=>s+e.luckEfg*e.min,0)/sgMin).toFixed(1):null;
      let cAdj=opts.noProgram?0:(coachAdjOf[short]||0);
      // taper a POSITIVE coach lift by the program's strength-of-competition (same proven-elite
      // relief as the roster) — a mid-major coach's overachievement doesn't fully translate.
      if(cAdj>0){
        let cd=Math.min(COACH_LEVEL_MAX, COACH_LEVEL_K*levelGapFor(full));
        if(cd>0 && isFinite(prior) && prior>LEVEL_PROVEN_HM)
          cd*=Math.max(LEVEL_PROVEN_FLOOR, 1-(prior-LEVEL_PROVEN_HM)/LEVEL_PROVEN_SPAN);
        if(cd>0) cAdj=+(cAdj*(1-cd)).toFixed(2);
      }
      const cont=(!opts.noProgram&&contData&&contData[short])?contData[short].continuity:null;
      const contAdj=cont!=null?+Math.max(-CONT_CAP,Math.min(CONT_CAP,CONT_K*(cont-CONT_BASE))).toFixed(2):0;
      // Scoring-engine scarcity penalty (see constants). Uses the projected rotation regulars.
      let scePen=0;
      const reg=rot.filter(e=>e.min>=SCE_MINMIN);
      if(reg.length && SCE_K>0){
        const loads=reg.filter(e=>isFinite(e.usg)&&e.usg>=SCE_USG&&isFinite(e.pts40)).map(e=>e.pts40);
        if(loads.length){
          const lead=Math.max.apply(null,loads);
          const raw=Math.min(SCE_CAP, SCE_K*Math.max(0, SCE_TARGET-lead));
          if(raw>0){
            const cl=x=>Math.max(0,Math.min(1,x));
            const topAst=Math.max.apply(null, reg.map(e=>isFinite(e.ast)?e.ast:0));
            const dmin=reg.reduce((s,e)=>s+e.min,0)||1;
            const mwDef=reg.reduce((s,e)=>s+((isFinite(e.stl)?e.stl:0)+(isFinite(e.blk)?e.blk:0))*e.min,0)/dmin;
            const carve=Math.max(cl((topAst-SCE_AST_LO)/(SCE_AST_HI-SCE_AST_LO)), cl((mwDef-SCE_DEF_LO)/(SCE_DEF_HI-SCE_DEF_LO)));
            scePen=+(raw*(1-carve)).toFixed(2);
          }
        }
      }
      // (strength-of-competition now regresses the roster BPM per-player above, so no flat team tax)
      const scrimAdj=(!opts.noProgram&&scrimOf[full]&&isFinite(+scrimOf[full].adj))?+scrimOf[full].adj:0;
      const prog=(prior!=null)?programOf(full, PROG_YRS):null;
      const progAdj=0;                                         // long-run level terms retired: the league term replaces them
      const leagueAdj=opts.noProgram?0:leagueAdjOf(full);
      const rating=(((prog!=null)?((1-PROG_W)*rosterRating+PROG_W*prog)
                                 :rosterRating) + cAdj + contAdj + progAdj + leagueAdj) - scePen + scrimAdj;
      (opts.scratch?(_scratch.length=0,_scratch):rows).push({team:short, full, conf:confOf[short]||'', rating:+rating.toFixed(2), coachAdj:cAdj,
        contAdj:contAdj, continuity:cont, scrimAdj:scrimAdj||0,
        roster:+rosterRating.toFixed(2), prior:prior!=null?+prior.toFixed(1):null, program:prog!=null?+prog.toFixed(1):null, progAdj:progAdj, leagueAdj:leagueAdj, projected:true,
        scePen:scePen||0, levelDisc:+levelDisc.toFixed(3), shotLuck:shotLuck, hcaOff:hcaOf[full]!=null?hcaOf[full]:0,
        mw:+mw.toFixed(3), entries:opts.detail?roster.map((p,i)=>({name:p.name, min:entries[i].min, projBpm:entries[i].projBpm})):undefined});
      return opts.scratch?_scratch[0]:rows[rows.length-1];
    }
    Object.keys(byTeam).forEach(short=>{ rateTeam(short, byTeam[short]); });
    _CTX={rateTeam, byTeam, rows};
    // non-rostered D1 teams: regressed carryover of last season's SRS
    const covered=new Set(rows.map(r=>r.full));
    (ts||[]).forEach(t=>{
      // no conference = not a D1 program (e.g. Centenary, in team_seasons only
      // because a D1 opponent's result created a row) — keep them out of the field
      if(covered.has(t.team)||t.srs==null||!t.conference) return;
      rows.push({team:t.team, full:t.team, conf:t.conference||'', rating:+(programOf(t.team, CARRY_YRS)+progAdjOf(t.team)).toFixed(2), progAdj:progAdjOf(t.team),
        roster:null, prior:+parseFloat(t.srs).toFixed(1), projected:false,
        hcaOff:hcaOf[t.team]!=null?hcaOf[t.team]:0});
    });
    // in-season form adjustment from this season's played games (no-op until
    // 2026-27 results exist)
    const played=await fetchPaged(SB+'/rest/v1/games?season_year=eq.'+SEASON+'&status=eq.STATUS_FINAL&select=home,away,home_score,away_score,neutral&order=id.asc');
    // PRESEASON PRIOR (owner, Nov 11 2026: "fix the double counting"): the nightly publish first rates every roster off
    // projections built with NO real games (scripts/data/preseason/, REAL_OFF=1) and hands that in as window.TDC_PRIOR.
    // The results are then added to that number only, so a game isn't counted twice (in the results AND again through
    // the players' real-game-blended lines). rosterNow keeps the roster rating that includes real games, for reference.
    const PRI=(typeof window!=='undefined'&&window.TDC_PRIOR)||null;
    if(PRI && (played||[]).length) rows.forEach(r=>{ const v=PRI[r.full]; if(v!=null&&isFinite(+v)){ r.rosterNow=r.rating; r.rating=+(+v).toFixed(2); r.priorSrc='preseason'; } });
    // PASS 1 of the nightly publish (headless_publish.mjs, window.TDC_PRIOR_PASS) wants the RAW preseason roster rating.
    // It used to fall into the offset branch below, so each night's prior = preseason roster − (yesterday's real-blended
    // roster − yesterday's prior): the gap between the two projections was added to the prior EVERY night and compounded
    // (owner, Nov 21 2026: Kansas State 87th → 33rd in eight days, +0.7 a day whatever happened; New Hampshire +1.4/day).
    else if((played||[]).length && !(typeof window!=='undefined'&&window.TDC_PRIOR_PASS)){
      // a rebuild outside the nightly publish (the owner's editor Save) has no pass-1 prior: take out the same real-game
      // share the last publish measured per team (rosterNow − preseason prior), so editor changes still move the rating
      // but the results still count once
      try{ const prev=await readDb(), off={};
        ((prev&&prev.teams)||[]).forEach(t=>{ if(t.priorSrc&&isFinite(+t.rosterNow)&&isFinite(+t.preRating)) off[t.full]=(+t.rosterNow)-(+t.preRating); });
        rows.forEach(r=>{ const o=off[r.full]; if(o!=null){ r.rosterNow=r.rating; r.rating=+(r.rating-o).toFixed(2); r.priorSrc='offset'; } });
      }catch(e){}
    }
    applyForm(rows, played||[]);
    rows.sort((a,b)=>b.rating-a.rating);
    // All-Play %: average win probability against the whole field
    rows.forEach(r=>{ let s=0; rows.forEach(o=>{ if(o!==r) s+=phi((r.rating-o.rating)/SIGMA); });
      r.allPlay=+(s/(rows.length-1)*100).toFixed(1); });
    rows.forEach((r,i)=>r.rank=i+1);
    return {season:SEASON, generated:new Date().toISOString(),
      model:{calA:CAL_A,calB:CAL_B,progW:PROG_W,progYrs:PROG_YRS,homeAdv:HOME_ADV,sigma:SIGMA,
        coachW:COACH_W,coachK:COACH_K,coachCap:COACH_CAP,shotK:SHOT_K,shotRegress:SHOT_REGRESS,shotCap:SHOT_CAP,contBase:CONT_BASE,contK:CONT_K,contCap:CONT_CAP,
        hcaBase:hcaData?{base:hcaData.base,capMin:hcaData.capMin,centered:!!hcaData.centered,d1Mean:hcaData.d1Mean,typeAdj:hcaData.typeAdj||null}:null},
      teams:rows};
  }

  async function readDb(){
    try{
      const r=await fetch(SB+'/rest/v1/predictive_ratings?season=eq.'+SEASON+'&select=data&limit=1',{headers:H});
      if(!r.ok) return null;
      const rows=await r.json();
      return rows&&rows[0]&&rows[0].data||null;
    }catch(e){ return null; }
  }
  async function writeDb(data){
    try{
      // Only the OWNER publishes this shared cache (their JWT passes owner-only RLS).
      // Everyone else reads it — no anon writes. Pairs with the RLS lockdown.
      var tok = (typeof window!=='undefined' && window.tdcOwnerToken) ? window.tdcOwnerToken() : null;
      if(!tok) return;
      await fetch(SB+'/rest/v1/predictive_ratings?on_conflict=season',{
        method:'POST',
        headers:{...H,'Authorization':'Bearer '+tok,'Content-Type':'application/json','Prefer':'resolution=merge-duplicates,return=minimal'},
        body:JSON.stringify({season:SEASON,data,updated_at:new Date().toISOString()}),
      });
    }catch(e){}
  }

  // 2026-27 D-I membership (the same file the schedule sim uses): the published ratings were
  // built off last season's leagues, so they kept Saint Francis (PA, now D-III → 366 teams) and
  // the old leagues of realigned schools (Louisiana Tech → Sun Belt, Little Rock → UAC).
  // Applied to every load, cached or fresh. Drops only when nearly every name matches, so a
  // naming change can never empty the board.
  let _membersP=null;
  function members(){
    if(!_membersP) _membersP=fetch('scripts/data/conf_members_2027.json?v=1').then(r=>r.ok?r.json():null).catch(()=>null);
    return _membersP;
  }
  function applyMembership(data, m){
    if(!data||!data.teams||!m||!m.teams||SEASON!==2027) return data;
    const nk=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const mem={}; Object.keys(m.teams).forEach(n=>{ mem[nk(n)]=m.teams[n]; });
    const out=data.teams.filter(r=>nk(r.full) in mem);
    const keep=(data.teams.length-out.length)<=5?out:data.teams;
    const full=m.conferences||{};
    keep.forEach(r=>{ const c=mem[nk(r.full)]; if(c && r.conf!==c && r.conf!==full[c]) r.conf=c; });
    keep.sort((a,b)=>b.rating-a.rating); keep.forEach((r,i)=>r.rank=i+1);
    data.teams=keep;
    return data;
  }

  let _mem=null,_loading=null;
  function get(){
    if(_mem) return Promise.resolve(_mem);
    if(_loading) return _loading;
    const adopt=data=>{ if(data&&data.model&&data.model.hcaBase) _hcaCurve=data.model.hcaBase; _mem=data;
      if(!_hcaCurve||!_hcaCurve.centered) loadHca();   // published before the centered curve: fetch it
      return data; };
    _loading=(async()=>{
      const db=await readDb();
      if(db) return adopt(db);
      try{
        const c=JSON.parse(localStorage.getItem(LS_KEY)||'null');
        if(c&&c.t&&Date.now()-c.t<TTL&&c.data) return adopt(c.data);
      }catch(e){}
      const data=await compute();
      adopt(data);
      try{ localStorage.setItem(LS_KEY,JSON.stringify({t:Date.now(),data})); }catch(e){}
      writeDb(data);
      return data;
    })().then(d=>members().then(m=>applyMembership(d,m)))
      .then(d=>_hcaP?_hcaP.then(()=>d):d);   // lines need the fresh home-court curve before first use
    return _loading;
  }

  // Recompute the projected ratings with freshman projection overrides applied and
  // republish them as the shared source of truth (predictive_ratings). Called by
  // the freshman editor on save so a freshman's PROJECTED STATS move the rankings.
  // overrides = { byEspn:{[espn_id]:{bpm,min}}, byNameTeam:{['team|name']:{bpm,min}} }.
  async function rebuild(overrides){
    _ovr=overrides||null;
    let data;
    try{ data=await compute(); } finally { _ovr=null; }
    applyMembership(data, await members());
    _mem=data;
    try{ localStorage.setItem(LS_KEY,JSON.stringify({t:Date.now(),data})); }catch(e){}
    await writeDb(data);
    return data;
  }

  // game line between two rating rows. venue: 'neutral' | 'home' (A hosts) | 'away'
  // home edge = opponent-strength baseline (bigger vs weak visitors) + the
  // HOST venue's own measured offset
  function lineFor(a,b,venue,totals){
    const hc=venue==='home'?  baseHca(b.rating)+(a.hcaOff||0)+typeAdj(a,b)
            :venue==='away'?-(baseHca(a.rating)+(b.hcaOff||0)+typeAdj(a,b)):0;
    const margin=tame((a.rating-b.rating)*GAP_STRETCH+hc);
    const pA=phi(margin/SIGMA);
    const total=(totals&&isFinite(totals))?totals:145.5;   // league-ish default
    const _sn=window.tdcShortSchool||(x=>x);   // trim carry-team mascots when the map is loaded
    return { margin:+margin.toFixed(1), probA:+(pA*100).toFixed(1), probB:+((1-pA)*100).toFixed(1),
      scoreA:Math.round(total/2+margin/2), scoreB:Math.round(total/2-margin/2),
      spread:(margin>=0?`${_sn(a.team)} -${margin.toFixed(1)}`:`${_sn(b.team)} -${(-margin).toFixed(1)}`) };
  }

  // GM Mode: load the engine's context once (same fetches as a rebuild, no publish), then rate
  // edited rosters with rateRoster(short, rows, opts). opts as rateTeam's; scratch is forced on.
  let _prepP=null;
  function prepare(){ if(_CTX) return Promise.resolve(_CTX); if(_prepP) return _prepP;
    _prepP=compute().then(()=>_CTX).catch(e=>{ _prepP=null; throw e; }); return _prepP; }
  function rateRoster(short, roster, opts){ if(!_CTX) throw new Error('call TDC_RATINGS.prepare() first');
    return _CTX.rateTeam(short, roster, Object.assign({}, opts||{}, {scratch:true})); }
  function rosterTeams(){ return _CTX?Object.keys(_CTX.byTeam):[]; }
  function rosterOf(short){ return _CTX&&_CTX.byTeam[short]?_CTX.byTeam[short].slice():[]; }
  function winPctVsField(rating, field){ let s=0,n=0; (field||[]).forEach(o=>{ if(o.rating==null) return; s+=phi((rating-o.rating)/SIGMA); n++; }); return n?s/n:0.5; }
  g.TDC_RATINGS={get, rebuild, lineFor, phi, applyForm, baseHca, baseHcaSrs, tame, typeAdj, SEASON, HOME_ADV, SIGMA, GAP_STRETCH, prepare, rateRoster, rosterOf, rosterTeams, winPctVsField};
})(window);
