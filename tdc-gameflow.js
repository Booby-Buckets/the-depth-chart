/* tdc-gameflow.js — Game Flow + Rotation for one game, built from ESPN play-by-play.
   TDC_GAMEFLOW.mount(el, gameId)   fetches the ESPN summary and draws both sections.
   - Game flow: the scoring margin over the whole game as a step chart (the winner above the
     line in its colour, the other team below), largest leads called out, then a mirrored
     panel: shooting, efficiency, lead, box, fouls, points.
   - Rotation: every player's stints on a 40-minute timeline coloured by stint +/-, minutes
     and +/-, then the five-man lineups with minutes, score, +/-, FG, 3PT, REB, AST, TOV.
   Who's on the floor is rebuilt from ESPN's substitution plays: starters open the game, each
   later period opens with the players whose first event in it isn't a sub-in, and a player
   who shows up in a play without a logged sub-in is put on (dropping whoever has been idle
   longest) so lineups stay at five. */
(function(){
  var HOSTS=['https://site.api.espn.com','https://site.web.api.espn.com'], SUM='/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=';   // second one if the first refuses (as tdc-live.js)
  function espn(gid){ return HOSTS.reduce(function(p,h){ return p.then(function(d){ return d||fetch(h+SUM+encodeURIComponent(gid)).then(function(r){ return r.ok?r.json():null; }).catch(function(){ return null; }); }); },Promise.resolve(null)); }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function clockSec(c){ var t=(c&&c.displayValue)||'0:00'; if(t.indexOf(':')<0) return parseFloat(t)||0; var a=t.split(':'); return (+a[0])*60+(parseFloat(a[1])||0); }
  function perStart(n){ return n<=2?(n-1)*1200:2400+(n-3)*300; }
  function perLen(n){ return n<=2?1200:300; }
  function elapsed(p){ var n=(p.period&&p.period.number)||1; return perStart(n)+perLen(n)-clockSec(p.clock); }
  function mmss(s){ s=Math.round(s); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
  function lastName(n){ n=String(n||'').replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/i,''); var w=n.split(' '); return w.length>1?w.slice(1).join(' '):n; }
  // player page link: ESPN athlete ids by default; a game built elsewhere (scrimmages) passes G.href(id) → url or null
  function pHref(G,id){ return G.href?G.href(id):'player.html?espn='+id; }
  function pLink(G,id,txt){ var h=pHref(G,id); return h?'<a href="'+esc(h)+'">'+txt+'</a>':txt; }
  function shortName(n){ var w=String(n||'').split(' '); return w.length>1?w[0].charAt(0)+'. '+w.slice(1).join(' '):n; }
  function dark(){ var t=document.documentElement.getAttribute('data-theme'); if(t) return t==='dark'; return !!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches); }
  function rgbOf(h){ h=String(h||'').replace('#',''); if(!/^[0-9a-f]{6}$/i.test(h)) return null; return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]; }
  function lum(c){ return (0.2126*c[0]+0.7152*c[1]+0.0722*c[2])/255; }
  function dist(a,b){ return Math.sqrt(Math.pow(a[0]-b[0],2)+Math.pow(a[1]-b[1],2)+Math.pow(a[2]-b[2],2)); }
  function readable(c){ c=c.slice(); var L=lum(c);
    if(dark()&&L<0.28){ var f=0.45; c=c.map(function(v){return v+(255-v)*f|0;}); }
    if(!dark()&&L>0.78){ c=c.map(function(v){return v*0.55|0;}); }
    return c; }
  function css(c){ return 'rgb('+c.join(',')+')'; }

  // ── parse an ESPN summary into everything both charts need ──
  function parse(d){
    var comp=d.header&&d.header.competitions&&d.header.competitions[0]; if(!comp) return null;
    var T={}, order=[];
    comp.competitors.forEach(function(c){ var t=c.team||{};
      T[t.id]={id:t.id,ha:c.homeAway,name:t.location||t.displayName,abbr:t.abbreviation,logo:(t.logos&&t.logos[0]&&t.logos[0].href)||t.logo,
        color:rgbOf(t.color)||[60,90,140],alt:rgbOf(t.alternateColor),score:+c.score||0,lines:(c.linescores||[]).map(function(l){return l.displayValue;})}; });
    var home=Object.keys(T).filter(function(k){return T[k].ha==='home';})[0], away=Object.keys(T).filter(function(k){return T[k].ha==='away';})[0];
    if(!home||!away) return null;
    // players, starters, team box stats
    var P={};
    ((d.boxscore&&d.boxscore.players)||[]).forEach(function(tp){ var tid=tp.team.id, st=tp.statistics&&tp.statistics[0]; if(!st) return;
      var keys=st.keys||[];
      (st.athletes||[]).forEach(function(a){ if(!a.athlete) return; var s={}; keys.forEach(function(k,i){ s[k]=(a.stats||[])[i]; });
        P[a.athlete.id]={id:a.athlete.id,name:a.athlete.displayName,team:tid,starter:!!a.starter,dnp:!!a.didNotPlay,pts:+s.points||0,min:+s.minutes||0}; }); });
    ((d.boxscore&&d.boxscore.teams)||[]).forEach(function(bt){ var t=T[bt.team.id]; if(!t) return; t.box={};
      (bt.statistics||[]).forEach(function(s){ t.box[s.name]=s.displayValue; }); });
    var plays=(d.plays||[]).slice(); if(plays.length<20) return null;
    var lastPer=Math.max.apply(null,plays.map(function(p){return (p.period&&p.period.number)||1;}));
    var total=perStart(lastPer)+perLen(lastPer);
    return {T:T,home:home,away:away,P:P,plays:plays,lastPer:lastPer,total:total,
      venue:d.gameInfo&&d.gameInfo.venue&&d.gameInfo.venue.fullName, date:comp.date, note:(comp.notes&&comp.notes[0]&&comp.notes[0].headline)||''};
  }

  // ── walk the plays once: margin, on-floor sets, stints, lineups, team counters ──
  function crunch(G){
    // the hover readout's play line, with the scorer's name when the feed's text leaves it out (Sidearm scrimmages)
    function playLabel(p){ var t=String(p.text||''), a=p.participants&&p.participants[0]&&p.participants[0].athlete, nm=a&&G.P[a.id]&&G.P[a.id].name;
      return nm&&t.toLowerCase().indexOf(lastName(nm).toLowerCase())<0?nm+': '+t:t; }
    var T=G.T, P=G.P, H=G.home, A=G.away, plays=G.plays;
    var teamOf=function(id){ return P[id]&&P[id].team; };
    var on={}; on[H]={}; on[A]={};
    var lastSeen={}, stints={}, open={};
    var LU={}; LU[H]={}; LU[A]={};
    var flow=[[0,0]], prevH=0, prevA=0;
    var C={}; [H,A].forEach(function(t){ C[t]={fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0,oreb:0,dreb:0,ast:0,tov:0,stl:0,blk:0,pf:0,trips:0,and1:0,and1m:0,and1a:0,second:0,run:0,lead:0,led:0,bench:0}; });
    function luKey(t){ return Object.keys(on[t]).sort().join(','); }
    function lu(t){ var k=luKey(t), L=LU[t][k]||(LU[t][k]={ids:Object.keys(on[t]),sec:0,pf:0,pa:0,fgm:0,fga:0,tpm:0,tpa:0,reb:0,ast:0,tov:0}); return L; }
    function enter(id,e){ var t=teamOf(id); if(!t||on[t][id]) return; on[t][id]=1; open[id]={s:e,pf:0,pa:0,pts:0,reb:0,ast:0}; }
    function leave(id,e){ var t=teamOf(id); if(!t||!on[t][id]) return; delete on[t][id]; var o=open[id]; if(o){ (stints[id]=stints[id]||[]).push({s:o.s,e:e,pm:o.pf-o.pa,pf:o.pf,pa:o.pa,pts:o.pts,reb:o.reb,ast:o.ast}); delete open[id]; } }
    // period-opening fives
    var byPer={}; plays.forEach(function(p){ var n=(p.period&&p.period.number)||1; (byPer[n]=byPer[n]||[]).push(p); });
    function opening(n, prevOn){
      var first={}; (byPer[n]||[]).forEach(function(p){
        var isSub=p.type&&p.type.text==='Substitution', inn=isSub&&/subbing in/i.test(p.text||'');
        (p.participants||[]).forEach(function(x,i){ var id=x.athlete&&x.athlete.id; if(!id||!P[id]||first[id]) return; if(isSub&&i>0) return; first[id]=isSub?(inn?'in':'out'):'act'; }); });
      var res={}; [H,A].forEach(function(t){
        var s=Object.keys(first).filter(function(id){ return teamOf(id)===t&&first[id]!=='in'; });
        if(s.length<5) Object.keys(prevOn[t]||{}).forEach(function(id){ if(s.length<5&&s.indexOf(id)<0&&first[id]!=='in') s.push(id); });
        res[t]=s.slice(0,5); });
      return res; }
    var startFive={}; [H,A].forEach(function(t){ startFive[t]=Object.keys(P).filter(function(id){ return P[id].team===t&&P[id].starter; }); });
    var curPer=0, lastE=0, runT=null, runN=0, offFlag={}, lastFG={};
    function advance(e){ var dt=e-lastE; if(dt>0){ [H,A].forEach(function(t){ if(Object.keys(on[t]).length) lu(t).sec+=dt; });
      var m=prevH-prevA; if(m>0) C[H].led+=dt; else if(m<0) C[A].led+=dt; } lastE=Math.max(lastE,e); }
    plays.forEach(function(p){
      var n=(p.period&&p.period.number)||1, e=elapsed(p);
      if(n!==curPer){
        var prevOn={}; [H,A].forEach(function(t){ prevOn[t]=Object.assign({},on[t]); });
        if(curPer){ advance(perStart(curPer)+perLen(curPer)); [H,A].forEach(function(t){ Object.keys(on[t]).forEach(function(id){ leave(id,perStart(curPer)+perLen(curPer)); }); }); }
        curPer=n; lastE=perStart(n);
        var five=n===1?{}:opening(n,prevOn);
        if(n===1){ var op=opening(1,{}); [H,A].forEach(function(t){ five[t]=startFive[t].length===5?startFive[t]:op[t]; }); }
        [H,A].forEach(function(t){ five[t].forEach(function(id){ enter(id,perStart(n)); lastSeen[id]=perStart(n); }); });
      }
      advance(e);
      var tt=p.type&&p.type.text||'', tid=p.team&&p.team.id, opp=tid===H?A:H;
      if(tt==='Substitution'){
        var sid=p.participants&&p.participants[0]&&p.participants[0].athlete&&p.participants[0].athlete.id;
        if(sid){ if(/subbing in/i.test(p.text||'')){ var st=teamOf(sid); enter(sid,e); lastSeen[sid]=e;
            if(st&&Object.keys(on[st]).length>5){ var idle=Object.keys(on[st]).filter(function(x){return x!==sid;}).sort(function(a,b){return (lastSeen[a]||0)-(lastSeen[b]||0);})[0]; leave(idle,e); } }
          else leave(sid,e); }
        return; }
      // a player acting without a logged sub-in goes on the floor
      (p.participants||[]).forEach(function(x){ var id=x.athlete&&x.athlete.id, t=teamOf(id); if(!t) return; lastSeen[id]=e;
        if(!on[t][id]){ enter(id,e); if(Object.keys(on[t]).length>5){ var idle=Object.keys(on[t]).filter(function(y){return y!==id;}).sort(function(a,b){return (lastSeen[a]||0)-(lastSeen[b]||0);})[0]; leave(idle,e); } } });
      // optional per-play hook (build scripts): the play, who's on the floor, the score BEFORE it
      if(G.onPlay) G.onPlay(p,on,e,prevH,prevA);
      // scoring
      var hs=+p.homeScore||0, as=+p.awayScore||0, dh=hs-prevH, da=as-prevA;
      if(dh||da){
        [[H,dh,da],[A,da,dh]].forEach(function(r){ var t=r[0];
          Object.keys(on[t]).forEach(function(id){ if(open[id]){ open[id].pf+=r[1]; open[id].pa+=r[2]; } });
          if(Object.keys(on[t]).length){ var L=lu(t); L.pf+=r[1]; L.pa+=r[2]; } });
        var st2=dh>0?H:A, pts=dh>0?dh:da;
        if(runT===st2) runN+=pts; else { runT=st2; runN=pts; }
        if(runN>C[st2].run) C[st2].run=runN;
        if(offFlag[st2]) C[st2].second+=pts;
        prevH=hs; prevA=as; flow.push([e,hs-as,hs,as,playLabel(p),tid]);   // score + play kept for the hover readout
        var mg=hs-as; if(mg>C[H].lead) C[H].lead=mg; if(-mg>C[A].lead) C[A].lead=-mg;
      }
      var pid0=p.participants&&p.participants[0]&&p.participants[0].athlete&&p.participants[0].athlete.id;
      var pid1=p.participants&&p.participants[1]&&p.participants[1].athlete&&p.participants[1].athlete.id;
      if(p.scoringPlay&&pid0&&open[pid0]) open[pid0].pts+=(+p.scoreValue||0);
      if(/Rebound/.test(tt)&&!/Dead Ball/i.test(tt)&&pid0&&open[pid0]) open[pid0].reb++;
      if(p.scoringPlay&&p.shootingPlay&&!/FreeThrow/i.test(tt)&&/assist/i.test(p.text||'')&&pid1&&open[pid1]) open[pid1].ast++;
      if(!tid||!C[tid]) return;
      var c=C[tid], L=Object.keys(on[tid]).length?lu(tid):null;
      if(p.shootingPlay){
        if(/FreeThrow/i.test(tt)){ c.fta++; if(p.scoringPlay) c.ftm++;
          var sh=p.participants&&p.participants[0]&&p.participants[0].athlete&&p.participants[0].athlete.id, key=tid+'|'+sh+'|'+e;
          if(!c._ft||c._ft!==key){ c.trips++; c._ft=key; c._ftn=0;
            if(lastFG[tid]&&lastFG[tid].k===sh+'|'+e){ c.and1++; c._and=true; } else c._and=false; }
          if(c._and){ c.and1a++; if(p.scoringPlay) c.and1m++; } }
        else { var three=p.pointsAttempted===3||/three point/i.test(p.text||''); c.fga++; if(L) L.fga++; if(three){ c.tpa++; if(L) L.tpa++; }
          if(p.scoringPlay){ c.fgm++; if(L) L.fgm++; if(three){ c.tpm++; if(L) L.tpm++; }
            if(/assist/i.test(p.text||'')){ c.ast++; if(L) L.ast++; }
            var shooter=p.participants&&p.participants[0]&&p.participants[0].athlete&&p.participants[0].athlete.id; lastFG[tid]={k:shooter+'|'+e};
            offFlag[tid]=false; } }
      }
      if(tt==='Offensive Rebound'){ c.oreb++; if(L) L.reb++; offFlag[tid]=true; }
      else if(tt==='Defensive Rebound'){ c.dreb++; if(L) L.reb++; offFlag[opp]=false; }
      else if(/Turnover/i.test(tt)){ c.tov++; if(L) L.tov++; offFlag[tid]=false; }
      else if(tt==='Steal') c.stl++;
      else if(tt==='Block Shot') c.blk++;
      else if(/Foul/i.test(tt)) c.pf++;
    });
    advance(G.total); [H,A].forEach(function(t){ Object.keys(on[t]).forEach(function(id){ leave(id,G.total); }); });
    // bench points from the box
    Object.keys(P).forEach(function(id){ var q=P[id]; if(!q.starter&&C[q.team]) C[q.team].bench+=q.pts; });
    flow.push([G.total,prevH-prevA,prevH,prevA,'',null]);
    return {C:C,flow:flow,stints:stints,LU:LU};
  }

  // ── colours: winner up, loser down; separate them if they're close ──
  function colors(G){
    var H=G.home, A=G.away, up=G.T[H].score>=G.T[A].score?H:A, dn=up===H?A:H;
    var cu=readable(G.T[up].color), cd=readable(G.T[dn].color);
    if(dist(cu,cd)<110){ var alt=G.T[dn].alt&&readable(G.T[dn].alt); if(alt&&dist(cu,alt)>dist(cu,cd)) cd=alt; if(dist(cu,cd)<110) cd=dark()?[240,110,110]:[200,40,60]; }
    return {up:up,dn:dn,cu:cu,cd:cd};
  }
  function logo(t,sz){ return t.logo?'<img class="gf-logo" src="'+esc(t.logo)+'" alt="" width="'+sz+'" height="'+sz+'" loading="lazy">':''; }

  // ── GAME FLOW ──
  function flowSvg(G,R,K,cw,geo){
    var W=Math.max(520,Math.min(1000,cw||1000)), Hh=W<700?300:360, padL=46, padR=14, top=G.ours?40:22, bot=34, ih=Hh-top-bot, iw=W-padL-padR;
    var sgn=K.up===G.home?1:-1;
    var maxAbs=10; R.flow.forEach(function(f){ maxAbs=Math.max(maxAbs,Math.abs(f[1])); });
    var Y=Math.ceil(maxAbs/10)*10;
    var x=function(e){ return padL+iw*e/G.total; }, y=function(m){ return top+ih/2-(m*sgn)/Y*(ih/2); };
    var g='<svg class="gf-svg" viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="Scoring margin through the game">';
    for(var v=-Y; v<=Y; v+=10){ if(!v) continue; g+='<line class="gf-grid" x1="'+padL+'" x2="'+(W-padR)+'" y1="'+y(v*sgn)+'" y2="'+y(v*sgn)+'"/><text class="gf-ax" x="'+(padL-8)+'" y="'+(y(v*sgn)+4)+'" text-anchor="end">'+Math.abs(v)+'</text>'; }
    // step path
    var d='M '+x(0)+' '+y(0), pm=0;
    R.flow.forEach(function(f){ d+=' H '+x(f[0]).toFixed(1)+' V '+y(f[1]).toFixed(1); pm=f[1]; });
    d+=' H '+x(G.total)+' V '+y(0)+' Z';
    var id='gf'+Math.random().toString(36).slice(2,7), z0=y(0);
    // fills fade toward the zero line; a crisp team-coloured edge sits on top of the step
    var edge='M '+x(0)+' '+y(0); R.flow.forEach(function(f){ edge+=' H '+x(f[0]).toFixed(1)+' V '+y(f[1]).toFixed(1); }); edge+=' H '+x(G.total).toFixed(1);
    g+='<defs><clipPath id="'+id+'u"><rect x="0" y="0" width="'+W+'" height="'+z0+'"/></clipPath><clipPath id="'+id+'d"><rect x="0" y="'+z0+'" width="'+W+'" height="'+(Hh-z0)+'"/></clipPath>'+
      '<linearGradient id="'+id+'gu" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="'+top+'" y2="'+z0+'"><stop offset="0" stop-color="'+css(K.cu)+'" stop-opacity=".95"/><stop offset="1" stop-color="'+css(K.cu)+'" stop-opacity=".28"/></linearGradient>'+
      '<linearGradient id="'+id+'gd" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="'+z0+'" y2="'+(Hh-bot)+'"><stop offset="0" stop-color="'+css(K.cd)+'" stop-opacity=".28"/><stop offset="1" stop-color="'+css(K.cd)+'" stop-opacity=".95"/></linearGradient></defs>';
    g+='<path d="'+d+'" fill="url(#'+id+'gu)" clip-path="url(#'+id+'u)"/><path d="'+d+'" fill="url(#'+id+'gd)" clip-path="url(#'+id+'d)"/>';
    g+='<path d="'+edge+'" fill="none" stroke="'+css(K.cu)+'" stroke-width="2" stroke-linejoin="round" clip-path="url(#'+id+'u)"/><path d="'+edge+'" fill="none" stroke="'+css(K.cd)+'" stroke-width="2" stroke-linejoin="round" clip-path="url(#'+id+'d)"/>';
    g+='<line class="gf-zero" x1="'+padL+'" x2="'+(W-padR)+'" y1="'+y(0)+'" y2="'+y(0)+'"/>';
    // period dividers + labels
    for(var n=1;n<=G.lastPer;n++){ var s=perStart(n), e=s+perLen(n);
      if(n>1) g+='<line class="gf-div" x1="'+x(s)+'" x2="'+x(s)+'" y1="'+(top-8)+'" y2="'+(Hh-bot+4)+'"/>';
      g+='<text class="gf-per" x="'+((x(s)+x(e))/2)+'" y="'+(Hh-8)+'" text-anchor="middle">'+(n===1?'1ST HALF':n===2?'2ND HALF':(n===3?'OT':(n-2)+'OT'))+'</text>'; }
    // largest leads
    var callout=function(t,col,sign){ var best=null; R.flow.forEach(function(f){ var m=f[1]*(t===G.home?1:-1); if(m>0&&(!best||m>best[1])) best=[f[0],m]; });
      if(!best) return ''; var bx=x(best[0]), by=y(best[1]*(t===G.home?1:-1)), anchor=bx>W*0.7?'end':'start', tx=bx+(anchor==='end'?-8:8);
      var ty=sign>0?Math.max(top+4,by-10):Math.min(Hh-bot-4,by+20);
      return '<circle cx="'+bx.toFixed(1)+'" cy="'+by.toFixed(1)+'" r="5" fill="'+css(col)+'" stroke="var(--bg,#fff)" stroke-width="1.5"/>'+
        '<text class="gf-call" x="'+tx.toFixed(1)+'" y="'+ty.toFixed(1)+'" text-anchor="'+anchor+'" fill="'+css(col)+'">'+esc(G.T[t].name)+' by '+best[1]+'</text>'; };
    g+=callout(K.up,K.cu,1)+callout(K.dn,K.cd,-1);
    // G.ours: runs of 8+ unanswered points, bracketed and labelled along the top
    if(G.ours){ var RU=[], cur=null, F=R.flow;
      for(var i=1;i<F.length;i++){ var dd=F[i][1]-F[i-1][1]; if(!dd) continue; var tm=dd>0?G.home:G.away;
        if(cur&&cur.t===tm){ cur.p+=Math.abs(dd); cur.e=F[i][0]; } else { if(cur&&cur.p>=8) RU.push(cur); cur={t:tm,p:Math.abs(dd),s:F[i-1][0],e:F[i][0]}; } }
      if(cur&&cur.p>=8) RU.push(cur);
      var placed=[];
      RU.sort(function(a,b){ return b.p-a.p; }).forEach(function(r){ var a=x(r.s), b=Math.max(x(r.e),a+6), mid=(a+b)/2;
        if(placed.some(function(q){ return Math.abs(q-mid)<74; })) return; placed.push(mid);
        var col=css(r.t===K.up?K.cu:K.cd);
        g+='<path d="M '+a.toFixed(1)+' 30 V 26 H '+b.toFixed(1)+' V 30" fill="none" stroke="'+col+'" stroke-width="1.5"/>'+
          '<text class="gf-run" x="'+mid.toFixed(1)+'" y="20" text-anchor="middle" fill="'+col+'">'+r.p+'–0 '+esc(G.T[r.t].abbr||'')+'</text>'; }); }
    // team marks on the axis
    // between two gridlines so they never sit on a tick label
    var tmM=Math.floor(Y/20)*10+5;
    g+='<text class="gf-tm" x="4" y="'+(y(tmM*sgn)+4)+'" fill="'+css(K.cu)+'">'+esc(G.T[K.up].abbr||'')+'</text><text class="gf-tm" x="4" y="'+(y(-tmM*sgn)+4)+'" fill="'+css(K.cd)+'">'+esc(G.T[K.dn].abbr||'')+'</text>';
    // scrubber: a guide line + dot moved by renderFlow's pointer handler
    g+='<g class="gf-hov" style="display:none"><line class="gf-guide" x1="0" x2="0" y1="'+(top-6)+'" y2="'+(Hh-bot)+'"/><circle class="gf-dot" r="5.5" cx="0" cy="'+z0+'"/></g>'+
      '<rect class="gf-hit" x="'+padL+'" y="0" width="'+iw+'" height="'+Hh+'" fill="transparent"/>';
    if(geo){ geo.W=W; geo.H=Hh; geo.padL=padL; geo.iw=iw; geo.x=x; geo.y=y; }
    return g+'</svg>';
  }
  function cmpPanel(G,R,K){
    var a=K.up, b=K.dn, ca=R.C[a], cb=R.C[b], ta=G.T[a], tb=G.T[b];
    var pct=function(m,n){ return n?Math.round(m/n*100)+'%':'—'; };
    var poss=function(c,o){ return c.fga-c.oreb+c.tov+0.44*c.fta; };
    var pa=poss(ca,cb), pb=poss(cb,ca), P_=Math.round((pa+pb)/2)||1;
    var efg=function(c){ return c.fga?(c.fgm+0.5*c.tpm)/c.fga:0; };
    var bx=function(t,k){ return t.box?(+t.box[k]||0):0; };
    // [label, left value, right value, numeric left, numeric right, higherIsBetter, left sub, right sub]
    var row=function(lab,va,vb,na,nb,hib,sa,sb){ var aw=na!=null&&nb!=null&&na!==nb?((na>nb)===hib):null;
      return '<div class="gf-r"><span class="gf-s">'+(sa||'')+'</span><b'+(aw===true?' style="color:'+css(K.cu)+'"':'')+'>'+va+'</b><span class="gf-l">'+lab+'</span><b'+(aw===false?' style="color:'+css(K.cd)+'"':'')+'>'+vb+'</b><span class="gf-s">'+(sb||'')+'</span></div>'; };
    var head=function(t){ return '<div class="gf-h"><span></span><span>'+logo(ta,22)+'</span><span>'+t+'</span><span>'+logo(tb,22)+'</span><span></span></div>'; };
    var two=function(c){ return [c.fgm-c.tpm,c.fga-c.tpa]; };
    var a2=two(ca), b2=two(cb);
    if(G.panel==='lead'){
      return '<div class="gf-cmp"><div>'+head('Lead')+
        row('Largest lead',ca.lead,cb.lead,ca.lead,cb.lead,true)+row('Largest run',ca.run+'–0',cb.run+'–0',ca.run,cb.run,true)+row('Time leading',mmss(ca.led),mmss(cb.led),ca.led,cb.led,true)+
        '</div><div>'+head('Points')+
        row('In the paint',bx(ta,'pointsInPaint'),bx(tb,'pointsInPaint'),bx(ta,'pointsInPaint'),bx(tb,'pointsInPaint'),true)+
        row('Second chance',ca.second,cb.second,ca.second,cb.second,true)+
        row('Off turnovers',bx(ta,'turnoverPoints'),bx(tb,'turnoverPoints'),bx(ta,'turnoverPoints'),bx(tb,'turnoverPoints'),true)+
        row('Fast break',bx(ta,'fastBreakPoints'),bx(tb,'fastBreakPoints'),bx(ta,'fastBreakPoints'),bx(tb,'fastBreakPoints'),true)+
        row('Bench',ca.bench,cb.bench,ca.bench,cb.bench,true)+'</div></div>';
    }
    var left=head('Shooting')+
      row('Field goals',pct(ca.fgm,ca.fga),pct(cb.fgm,cb.fga),ca.fgm/(ca.fga||1),cb.fgm/(cb.fga||1),true,ca.fgm+'-'+ca.fga,cb.fgm+'-'+cb.fga)+
      row('2-pointers',pct(a2[0],a2[1]),pct(b2[0],b2[1]),a2[0]/(a2[1]||1),b2[0]/(b2[1]||1),true,a2.join('-'),b2.join('-'))+
      row('3-pointers',pct(ca.tpm,ca.tpa),pct(cb.tpm,cb.tpa),ca.tpm/(ca.tpa||1),cb.tpm/(cb.tpa||1),true,ca.tpm+'-'+ca.tpa,cb.tpm+'-'+cb.tpa)+
      row('Free throws',pct(ca.ftm,ca.fta),pct(cb.ftm,cb.fta),ca.ftm/(ca.fta||1),cb.ftm/(cb.fta||1),true,ca.ftm+'-'+ca.fta,cb.ftm+'-'+cb.fta)+
      row('Effective FG%',Math.round(efg(ca)*100)+'%',Math.round(efg(cb)*100)+'%',efg(ca),efg(cb),true)+
      row('FT rate',(ca.fta/(ca.fga||1)).toFixed(2),(cb.fta/(cb.fga||1)).toFixed(2),ca.fta/(ca.fga||1),cb.fta/(cb.fga||1),true)+
      head('Efficiency')+
      row('Possessions',P_,P_,null,null,true)+
      row('Points per possession',(ta.score/P_).toFixed(2),(tb.score/P_).toFixed(2),ta.score,tb.score,true)+
      row('Turnover rate',Math.round(ca.tov/P_*100)+'%',Math.round(cb.tov/P_*100)+'%',ca.tov,cb.tov,false)+
      row('Off. rebound rate',pct(ca.oreb,ca.oreb+cb.dreb),pct(cb.oreb,cb.oreb+ca.dreb),ca.oreb/((ca.oreb+cb.dreb)||1),cb.oreb/((cb.oreb+ca.dreb)||1),true)+
      head('Lead')+
      row('Largest lead',ca.lead,cb.lead,ca.lead,cb.lead,true)+
      row('Largest run',ca.run+'–0',cb.run+'–0',ca.run,cb.run,true)+
      row('Time leading',mmss(ca.led),mmss(cb.led),ca.led,cb.led,true);
    // full-game counts: ESPN's official team box when present (the play text misses some assists)
    var ob=function(c,t){ var o=Object.assign({},c), m={ast:'assists',stl:'steals',blk:'blocks',tov:'totalTurnovers',pf:'fouls',oreb:'offensiveRebounds',dreb:'defensiveRebounds'};
      Object.keys(m).forEach(function(k){ if(t.box&&t.box[m[k]]!=null&&t.box[m[k]]!=='') o[k]=+t.box[m[k]]; }); return o; };
    ca=ob(ca,ta); cb=ob(cb,tb);
    var ra=ca.oreb+ca.dreb, rb=cb.oreb+cb.dreb;
    var right=head('Box')+
      row('Rebounds',ra,rb,ra,rb,true)+row('Offensive',ca.oreb,cb.oreb,ca.oreb,cb.oreb,true)+row('Defensive',ca.dreb,cb.dreb,ca.dreb,cb.dreb,true)+
      row('Assists',ca.ast,cb.ast,ca.ast,cb.ast,true)+row('Turnovers',ca.tov,cb.tov,ca.tov,cb.tov,false)+
      row('Steals',ca.stl,cb.stl,ca.stl,cb.stl,true)+row('Blocks',ca.blk,cb.blk,ca.blk,cb.blk,true)+
      head('Fouls')+
      row('Fouls',ca.pf,cb.pf,ca.pf,cb.pf,false)+row('Free throw trips',ca.trips,cb.trips,ca.trips,cb.trips,true)+
      row('And-ones',ca.and1,cb.and1,ca.and1,cb.and1,true,ca.and1?ca.and1m+'-'+ca.and1a+' FT':'',cb.and1?cb.and1m+'-'+cb.and1a+' FT':'')+
      head('Points')+
      row('In the paint',bx(ta,'pointsInPaint'),bx(tb,'pointsInPaint'),bx(ta,'pointsInPaint'),bx(tb,'pointsInPaint'),true)+
      row('Second chance',ca.second,cb.second,ca.second,cb.second,true)+
      row('Off turnovers',bx(ta,'turnoverPoints'),bx(tb,'turnoverPoints'),bx(ta,'turnoverPoints'),bx(tb,'turnoverPoints'),true)+
      row('Fast break',bx(ta,'fastBreakPoints'),bx(tb,'fastBreakPoints'),bx(ta,'fastBreakPoints'),bx(tb,'fastBreakPoints'),true)+
      row('Bench',ca.bench,cb.bench,ca.bench,cb.bench,true);
    return '<div class="gf-cmp"><div>'+left+'</div><div>'+right+'</div></div>';
  }
  function scoreHead(G,K,title){
    if(G.noHead) return '';   // the page carries its own header (scrimmage.html)
    var a=G.T[K.up], b=G.T[K.dn], half=function(i){ return (a.lines[i]!=null&&b.lines[i]!=null)?'<span><i>'+(i===0?'1st':i===1?'2nd':(i===2?'OT':(i-1)+'OT'))+'</i> '+a.lines[i]+'–'+b.lines[i]+'</span>':''; };
    var meta=[G.note,G.venue,G.date?new Date(G.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):''].filter(Boolean).map(esc).join(' / ');
    return '<div class="gf-top"><div><div class="gf-meta">'+meta+'</div><div class="gf-title">'+title+'</div></div>'+
      '<div class="gf-score"><div class="gf-sc">'+logo(a,30)+'<b>'+a.score+'</b><em>–</em><b class="lo">'+b.score+'</b>'+logo(b,30)+'</div><div class="gf-halves">'+a.lines.map(function(_,i){return half(i);}).join('')+'</div></div></div>';
  }
  function renderFlow(el,G,R){
    var K=colors(G), geo={};
    el.innerHTML=scoreHead(G,K,'Game flow')+'<div class="gf-chart">'+flowSvg(G,R,K,el.clientWidth,geo)+
      '<div class="gf-tip" hidden></div><div class="gf-hint">Hover or drag across the chart for the score at any moment</div></div>'+cmpPanel(G,R,K);
    scrub(el.querySelector('.gf-chart'),G,R,K,geo);
  }
  // the chart alone, for a dashboard panel (game.html): no score head, no comparison panel
  function renderChart(el,G,R){
    var K=colors(G), geo={};
    el.innerHTML='<div class="gf-chart" style="margin:0;">'+flowSvg(G,R,K,el.clientWidth,geo)+'<div class="gf-tip" hidden></div></div>';
    scrub(el.querySelector('.gf-chart'),G,R,K,geo);
  }
  // each team's most-used five-man lineups: one compact sheet per team
  function renderLineups(el,G,R,n){
    var K=colors(G), P=G.P;
    var one=function(t){ var L=Object.keys(R.LU[t]||{}).map(function(k){ return R.LU[t][k]; }).filter(function(x){ return x.ids.length===5&&x.sec>=30; }).sort(function(a,b){ return b.sec-a.sec; }).slice(0,n||3);
      if(!L.length) return '';
      return '<div class="sheet-wrap" style="max-height:none;" data-fit-keep><table class="sheet dense gr-lu gr-lumini"><thead><tr><th class="l">'+esc(G.T[t].name)+'</th><th>Min</th><th>+/−</th></tr></thead><tbody>'+
        L.map(function(x){ var d=x.pf-x.pa; return '<tr><td class="l gr-unit">'+x.ids.map(function(id){ return esc(P[id]?lastName(P[id].name):id); }).join(' · ')+'</td><td>'+mmss(x.sec)+'</td><td class="strong'+(d>=6?' c4':d>=2?' c3':d<=-6?' c0':d<=-2?' c1':'')+'">'+signed(d)+'</td></tr>'; }).join('')+'</tbody></table></div>'; };
    var h=one(K.up)+one(K.dn); el.innerHTML=h; return !!h;
  }
  // ── hover / drag readout: game clock, exact score, margin, and the basket that made it ──
  function scrub(box,G,R,K,geo){
    var svg=box&&box.querySelector('.gf-svg'); if(!svg||!geo.x) return;
    var hov=svg.querySelector('.gf-hov'), guide=hov.querySelector('.gf-guide'), dot=hov.querySelector('.gf-dot'), tip=box.querySelector('.gf-tip'), F=R.flow;
    var H=G.T[G.home], A=G.T[G.away], up=K.up;
    function at(e){ var lo=0, hi=F.length-1; while(lo<hi){ var m=(lo+hi+1)>>1; if(F[m][0]<=e) lo=m; else hi=m-1; } return lo; }
    function perLabel(n){ return n===1?'1st half':n===2?'2nd half':n===3?'OT':(n-2)+'OT'; }
    function show(clientX){
      var r=svg.getBoundingClientRect(); if(!r.width) return;
      var vx=(clientX-r.left)*geo.W/r.width, e=Math.max(0,Math.min(G.total,(vx-geo.padL)/geo.iw*G.total));
      var i=at(e), f=F[i], hs=f[2]||0, as=f[3]||0, mg=hs-as, gx=geo.x(e);
      // the last basket at or before this moment (the final sentinel carries no play)
      var j=i; while(j>0&&!F[j][4]) j--; var last=j>0?F[j]:null;
      hov.style.display=''; guide.setAttribute('x1',gx); guide.setAttribute('x2',gx);
      dot.setAttribute('cx',gx); dot.setAttribute('cy',geo.y(mg)); dot.setAttribute('fill',css(mg===0?[150,150,160]:((mg>0)===(up===G.home)?K.cu:K.cd)));
      var n=perOf(Math.min(e,G.total-0.01)), lead=mg===0?'Tied':esc((mg>0?H:A).name)+' by '+Math.abs(mg);
      var row=function(t,sc,o){ return '<div class="gf-tr'+(sc>o?' lead':'')+'">'+(t.logo?'<img src="'+esc(t.logo)+'" alt="" width="16" height="16">':'')+'<span>'+esc(t.abbr||t.name)+'</span><b>'+sc+'</b></div>'; };
      tip.innerHTML='<div class="gf-tc">'+perLabel(n)+' · '+clockIn(e,n)+'</div>'+row(A,as,hs)+row(H,hs,as)+'<div class="gf-tl">'+lead+'</div>'+
        (last&&last[4]?'<div class="gf-tp">'+esc(String(last[4]).slice(0,110))+'</div>':'');
      tip.hidden=false;
      var bw=box.getBoundingClientRect(), px=clientX-bw.left, tw=tip.offsetWidth;
      tip.style.left=Math.max(0,Math.min(bw.width-tw,px+(px>bw.width*0.6?-tw-14:14)))+'px';
      // keep the card off the dot: below the chart's middle when the line is high, above when it's low
      var dy=geo.y(mg)*r.height/geo.H, sh=r.height;
      tip.style.top=(dy<sh/2?Math.max(8,sh-tip.offsetHeight-40):8)+'px';
    }
    function hide(){ hov.style.display='none'; tip.hidden=true; }
    svg.addEventListener('pointermove',function(ev){ show(ev.clientX); });
    svg.addEventListener('pointerdown',function(ev){ show(ev.clientX); });
    svg.addEventListener('pointerleave',function(ev){ if(ev.pointerType==='mouse') hide(); });
    document.addEventListener('pointerdown',function(ev){ if(!box.contains(ev.target)) hide(); });
  }

  // ── ROTATION ──
  var PM=['#a8123e','#d81b50','#ec6f8c','#f6bccb','#e6e7ea','#c8daf0','#8db6e3','#4a86c8','#0f56a3'];
  // G.ours (scrimmage.html): the site's own orange → grey → blue +/- scale
  var PM_OURS=['#b8430f','#eb6834','#f39a72','#f8c9b3','#e6e7ea','#bcd5f3','#86b6ef','#3987e5','#1c5cab'];
  var PAL=PM;
  function pmColor(v){ var i=Math.round(Math.max(-10,Math.min(10,v))/2.5)+4; i=Math.max(0,Math.min(8,i)); return PAL[i]; }
  function pmText(v){ var i=Math.round(Math.max(-10,Math.min(10,v))/2.5)+4; return (i<=1||i>=7)?'#fff':'#1d1d22'; }
  function signed(v){ return v>0?'+'+v:v<0?'−'+Math.abs(v):'0'; }
  function rotationHtml(G,R,tid){
    PAL=G.ours?PM_OURS:PM;
    var P=G.P, ids=Object.keys(R.stints).filter(function(id){ return P[id]&&P[id].team===tid; });
    var sec=function(id){ return R.stints[id].reduce(function(s,x){return s+(x.e-x.s);},0); };
    var pm=function(id){ return R.stints[id].reduce(function(s,x){return s+x.pm;},0); };
    ids.sort(function(a,b){ return (P[b].starter-P[a].starter)||(sec(b)-sec(a)); });
    var pers=[]; for(var n=1;n<=G.lastPer;n++) pers.push(n);
    var colsTpl=pers.map(function(n){ return perLen(n)+'fr'; }).join(' ');
    var head='<div class="gr-row gr-head"><div class="gr-nm">Player</div><div class="gr-tl" style="grid-template-columns:'+colsTpl+'">'+
      pers.map(function(n){ return '<div class="gr-per"><span>'+(n===1?'1st half':n===2?'2nd half':(n===3?'OT':(n-2)+'OT'))+'</span>'+(n<=2?'<span class="gr-mid">10:00</span>':'')+'</div>'; }).join('')+
      '</div><div class="gr-n">Min</div><div class="gr-n">+/−</div></div>';
    var body=ids.map(function(id,ri){
      var segs=pers.map(function(n){ var s0=perStart(n), L=perLen(n);
        return '<div class="gr-cell">'+R.stints[id].filter(function(x){ return x.s>=s0&&x.s<s0+L; }).map(function(x){
          var l=(x.s-s0)/L*100, w=Math.max(0.6,(x.e-x.s)/L*100), mins=(x.e-x.s)/60;
          return '<i class="gr-bar" style="left:'+l.toFixed(2)+'%;width:'+w.toFixed(2)+'%;background:'+pmColor(x.pm)+';color:'+pmText(x.pm)+'" title="'+esc(P[id].name)+' · '+mmss(x.e-x.s)+' · '+signed(x.pm)+'">'+(mins>=3.2?signed(x.pm):'')+'</i>'; }).join('')+'</div>'; }).join('');
      var p=pm(id), sep=(ri>0&&P[ids[ri-1]].starter&&!P[id].starter)?' gr-sep':'';
      return '<div class="gr-row'+sep+'"><div class="gr-nm">'+pLink(G,id,esc(shortName(P[id].name)))+'</div><div class="gr-tl" style="grid-template-columns:'+colsTpl+'">'+segs+'</div>'+
        '<div class="gr-n">'+Math.round(sec(id)/60)+'</div><div class="gr-n b" style="color:'+(p>0?'var(--gf-pos)':p<0?'var(--gf-neg)':'inherit')+'">'+signed(p)+'</div></div>'; }).join('');
    var legend='<div class="gr-leg"><b>Stint +/−</b><span>−10</span>'+PAL.map(function(c){return '<i style="background:'+c+'"></i>';}).join('')+'<span>+10</span></div>';
    // five-man lineups
    var L=Object.keys(R.LU[tid]).map(function(k){ return R.LU[tid][k]; }).filter(function(x){ return x.ids.length===5&&x.sec>=30; })
      .sort(function(a,b){ return b.sec-a.sec; }).slice(0,12);
    var lut='';
    if(L.length&&G.ours){
      lut='<div class="gf-cap">Five-man lineups</div><div class="sheet-wrap"><table class="sheet dense gr-lu"><thead><tr><th class="l">Lineup</th><th>Min</th><th>Score</th><th>+/−</th><th title="Margin per 40 minutes (lineups with 5+ minutes together)">Per 40</th><th>FG</th><th>3PT</th><th>Reb</th><th>Ast</th><th>Tov</th></tr></thead><tbody>'+
        L.map(function(x){ var ord=x.ids.slice().sort(function(a,b){ return ids.indexOf(a)-ids.indexOf(b); }), d=x.pf-x.pa, p40=Math.round(d/(x.sec/2400));
          return '<tr><td class="l gr-unit">'+ord.map(function(id){ return esc(P[id]?lastName(P[id].name):id); }).join(' · ')+'</td><td>'+mmss(x.sec)+'</td><td>'+x.pf+'–'+x.pa+'</td><td class="strong'+(d>=6?' c4':d>=2?' c3':d<=-6?' c0':d<=-2?' c1':'')+'">'+signed(d)+'</td><td class="dim">'+(x.sec>=300?signed(p40):'—')+'</td><td>'+x.fgm+'-'+x.fga+'</td><td>'+x.tpm+'-'+x.tpa+'</td><td>'+x.reb+'</td><td>'+x.ast+'</td><td>'+x.tov+'</td></tr>'; }).join('')+
        '</tbody></table></div>';
    }
    else if(L.length){
      var nm=function(id){ return esc(P[id]?lastName(P[id].name):id); };
      lut='<div class="gf-cap">Five-man lineups</div><div class="sheet-wrap"><table class="sheet dense gr-lu"><thead><tr><th class="l" colspan="5">Lineup</th><th>Min</th><th>Score</th><th>+/−</th><th>FG</th><th>3PT</th><th>Reb</th><th>Ast</th><th>Tov</th></tr></thead><tbody>'+
        L.map(function(x){ var ord=x.ids.slice().sort(function(a,b){ return ids.indexOf(a)-ids.indexOf(b); });
          var d=x.pf-x.pa;
          return '<tr>'+ord.map(function(id){ return '<td class="l">'+nm(id)+'</td>'; }).join('')+'<td>'+mmss(x.sec)+'</td><td>'+x.pf+'–'+x.pa+'</td><td class="strong'+(d>=6?' c4':d>=2?' c3':d<=-6?' c0':d<=-2?' c1':'')+'">'+signed(d)+'</td><td>'+x.fgm+'-'+x.fga+'</td><td>'+x.tpm+'-'+x.tpa+'</td><td>'+x.reb+'</td><td>'+x.ast+'</td><td>'+x.tov+'</td></tr>'; }).join('')+
        '</tbody></table></div>';
    }
    return legend+'<div class="gr-grid">'+head+body+'</div>'+lut;
  }
  // ── STINTS: every trip to the floor (in/out on the game clock, minutes, score, +/-, his box) ──
  function perOf(e){ for(var n=1;n<12;n++) if(e<perStart(n)+perLen(n)) return n; return 1; }
  function clockIn(e,n){ return mmss(perStart(n)+perLen(n)-e); }
  function stintsHtml(G,R,tid,ids){
    var P=G.P, pers=[]; for(var n=1;n<=G.lastPer;n++) pers.push(n);
    var mini=function(x){ var W=64, gap=4, tot=G.total, avail=W-gap*(pers.length-1), off=0, g='<svg class="gs-mini" viewBox="0 0 '+W+' 10" width="'+W+'" height="10">';
      pers.forEach(function(n){ var sw=avail*perLen(n)/tot; g+='<line x1="'+off+'" x2="'+(off+sw)+'" y1="5" y2="5"/>';
        if(x.s>=perStart(n)&&x.s<perStart(n)+perLen(n)){ var a=off+(x.s-perStart(n))/perLen(n)*sw, b=off+(x.e-perStart(n))/perLen(n)*sw; g+='<rect x="'+a.toFixed(1)+'" y="1" width="'+Math.max(1.5,b-a).toFixed(1)+'" height="8"/>'; }
        off+=sw+gap; });
      return g+'</svg>'; };
    var sh=function(d){ return d>=6?' c4':d>=2?' c3':d<=-6?' c0':d<=-2?' c1':''; };
    var tbl=function(list){
      return '<div class="sheet-wrap gs-wrap"><table class="sheet dense gs-t"><thead><tr><th class="l">'+(pers.length>2?'Halves \u00b7 OT':'1st \u00b7 2nd')+'</th><th>In</th><th>Out</th><th>Min</th><th>Score</th><th>+/\u2212</th><th>Pts</th><th>Reb</th><th>Ast</th></tr></thead><tbody>'+
        list.map(function(id){ var S=R.stints[id], sec=0, pf=0, pa=0, pts=0, reb=0, ast=0;
          S.forEach(function(x){ sec+=x.e-x.s; pf+=x.pf; pa+=x.pa; pts+=x.pts; reb+=x.reb; ast+=x.ast; });
          return '<tr class="gs-p"><td class="l nm">'+pLink(G,id,esc(shortName(P[id].name)))+'</td><td></td><td></td><td class="strong">'+mmss(sec)+'</td><td>'+pf+'\u2013'+pa+'</td><td class="strong'+sh(pf-pa)+'">'+signed(pf-pa)+'</td><td class="strong">'+pts+'</td><td class="strong">'+reb+'</td><td class="strong">'+ast+'</td></tr>'+
            S.map(function(x){ var n=perOf(x.s); return '<tr><td class="l">'+mini(x)+'</td><td>'+clockIn(x.s,n)+'</td><td>'+clockIn(Math.min(x.e,perStart(n)+perLen(n)),n)+'</td><td>'+mmss(x.e-x.s)+'</td><td>'+x.pf+'\u2013'+x.pa+'</td><td'+(sh(x.pm)?' class="'+sh(x.pm).trim()+'"':'')+'>'+signed(x.pm)+'</td><td'+(x.pts?'':' class="dim"')+'>'+x.pts+'</td><td'+(x.reb?'':' class="dim"')+'>'+x.reb+'</td><td'+(x.ast?'':' class="dim"')+'>'+x.ast+'</td></tr>'; }).join(''); }).join('')+
        '</tbody></table></div>'; };
    var half=Math.ceil(ids.length/2);
    return '<div class="gf-cap">Stints</div><div class="gs-grid">'+tbl(ids.slice(0,half))+tbl(ids.slice(half))+'</div>';
  }
  function renderRotation(el,G,R,tid){
    var K=colors(G); tid=tid||K.up;
    var teams=[K.up,K.dn].filter(function(t){ return !G.rotTeams||G.rotTeams.indexOf(t)>=0; });
    if(teams.indexOf(tid)<0) tid=teams[0];
    var tabs='<div class="gr-tabs">'+teams.map(function(t){ return '<button class="'+(t===tid?'on':'')+'" data-t="'+t+'">'+logo(G.T[t],16)+esc(G.T[t].name)+'</button>'; }).join('')+'</div>';
    var P=G.P, ids=Object.keys(R.stints).filter(function(id){ return P[id]&&P[id].team===tid; });
    var sec=function(id){ return R.stints[id].reduce(function(s,x){return s+(x.e-x.s);},0); };
    ids.sort(function(a,b){ return (P[b].starter-P[a].starter)||(sec(b)-sec(a)); });
    el.innerHTML=scoreHead(G,K,esc(G.T[tid].name)+'’s rotation')+tabs+rotationHtml(G,R,tid)+stintsHtml(G,R,tid,ids)+
      '<div class="gf-foot">Who was on the floor is rebuilt from '+(G.srcLabel||'ESPN’s')+' substitution log; bars are each stint, coloured by the score margin while he was in.</div>';
    var gg=el.querySelector('.gs-grid'); if(gg&&el.clientWidth<1100) gg.style.gridTemplateColumns='1fr';
    el.querySelectorAll('.gr-tabs button').forEach(function(b){ b.onclick=function(){ renderRotation(el,G,R,b.getAttribute('data-t')); }; });
  }

  // ── SHOT CHART: both teams' located shots from the same play-by-play ──
  function gameShots(G){
    var out={}; out[G.home]=[]; out[G.away]=[];
    G.plays.forEach(function(p){
      if(!p.shootingPlay||/FreeThrow/i.test((p.type&&p.type.text)||'')) return;
      var c=p.coordinate, t=p.team&&p.team.id; if(!c||!out[t]) return;
      var x=+c.x, y=+c.y; if(!isFinite(x)||!isFinite(y)||x<-5||x>55||y<-6||y>60) return;   // ESPN's 'no location' sentinels
      var sv=+p.scoreValue||+p.pointsAttempted||(/three point/i.test(p.text||'')?3:2); if(sv!==3) sv=2;
      var a=p.participants&&p.participants[0]&&p.participants[0].athlete;
      out[t].push({x:x,y:y,made:!!p.scoringPlay,sv:sv,dist:null,espn_id:a&&a.id,season_year:null}); });
    return out;
  }
  function shotSplit(G,R,K,S){
    var Z=window.TDC_SHOTCHART, a=K.up, b=K.dn;
    var tally=function(sh){ var t={rim:[0,0],paint:[0,0],mid:[0,0],c3:[0,0],ab3:[0,0]};
      sh.forEach(function(s){ var k=Z.zone10(s), g=k==='rim'?'rim':k==='paint'?'paint':k.charAt(0)==='m'?'mid':(k==='c3l'||k==='c3r')?'c3':'ab3'; t[g][1]++; if(s.made) t[g][0]++; });
      t.two=[t.rim[0]+t.paint[0]+t.mid[0],t.rim[1]+t.paint[1]+t.mid[1]]; t.three=[t.c3[0]+t.ab3[0],t.c3[1]+t.ab3[1]]; return t; };
    var A=tally(S[a]), B=tally(S[b]);
    var pc=function(v){ return v[1]?Math.round(v[0]/v[1]*100)+'%':'—'; }, f=function(v){ return v[1]?v[0]/v[1]:-1; };
    var row=function(lab,k,tot){ var va=A[k], vb=B[k], aw=(va[1]&&vb[1]&&f(va)!==f(vb))?f(va)>f(vb):null;
      return '<div class="gf-r'+(tot?' gf-tot':'')+'"><span class="gf-s">'+va[0]+'-'+va[1]+'</span><b'+(aw===true?' style="color:'+css(K.cu)+'"':'')+'>'+pc(va)+'</b><span class="gf-l">'+lab+'</span><b'+(aw===false?' style="color:'+css(K.cd)+'"':'')+'>'+pc(vb)+'</b><span class="gf-s">'+vb[0]+'-'+vb[1]+'</span></div>'; };
    var head=function(t){ return '<div class="gf-h"><span></span><span>'+logo(G.T[a],22)+'</span><span>'+t+'</span><span>'+logo(G.T[b],22)+'</span><span></span></div>'; };
    return '<div class="gf-cmp" style="margin-top:18px;"><div>'+head('2-pointers')+row('Restricted area','rim')+row('Paint','paint')+row('Midrange','mid')+row('All 2s','two',1)+'</div>'+
      '<div>'+head('3-pointers')+row('Corner','c3')+row('Above the break','ab3')+row('All 3s','three',1)+'</div></div>';
  }
  function renderShots(el,G,R){
    var S=gameShots(G), K=colors(G);
    if(!window.TDC_SHOTCHART||S[G.home].length<15||S[G.away].length<15){ el.style.display='none'; return; }
    var names={}; Object.keys(G.P).forEach(function(id){ names[id]=G.P[id].name; });
    el.innerHTML=scoreHead(G,K,'Shot chart')+'<div class="gsc-grid"><div class="gsc" data-t="'+K.up+'"></div><div class="gsc" data-t="'+K.dn+'"></div></div>'+
      '<div class="gsc-grid gsc-tbls"><div>'+TDC_SHOTCHART.playerZoneTable(S[K.up],names)+'</div><div>'+TDC_SHOTCHART.playerZoneTable(S[K.dn],names)+'</div></div>'+
      shotSplit(G,R,K,S)+'<div class="gf-foot">Every located field-goal attempt from ESPN\u2019s play-by-play (free throws excluded). Zones are shaded by how many of the team\u2019s shots came from there; switch to <b>All shots</b> to see each make and miss.</div>';
    [K.up,K.dn].forEach(function(t,i){ var h=el.querySelector('.gsc[data-t="'+t+'"]');
      TDC_SHOTCHART.render(h,S[t],{subtitle:G.T[t].name,kind:'team',compact:true,color:css(i?K.cd:K.cu)}); });
    // label each by-player sheet with its team
    el.querySelectorAll('.gsc-tbls > div').forEach(function(d,i){ var c=d.querySelector('.scz-cap'); if(c) c.textContent=G.T[i?K.dn:K.up].name+' \u00b7 by player'; });
  }
  // both courts only, for a dashboard panel (the by-player sheets stay on the Shot chart tab)
  function renderCourts(el,G){
    var S=gameShots(G), K=colors(G);
    if(!window.TDC_SHOTCHART||S[G.home].length<15||S[G.away].length<15) return false;
    el.innerHTML='<div class="gsc-grid"><div class="gsc" data-t="'+K.up+'"></div><div class="gsc" data-t="'+K.dn+'"></div></div>';
    [K.up,K.dn].forEach(function(t,i){ TDC_SHOTCHART.render(el.querySelector('.gsc[data-t="'+t+'"]'),S[t],{subtitle:G.T[t].name,kind:'team',compact:true,color:css(i?K.cd:K.cu)}); });
    return true;
  }
  var cache={};
  async function load(gid){
    if(cache[gid]) return cache[gid];
    var d=await espn(gid);
    var G=d&&parse(d); if(!G) return null;
    var out={G:G,R:crunch(G)}; cache[gid]=out; return out;
  }
  async function mount(el, gid, opts){
    if(!el||!gid) return false;
    var res=null; try{ res=await load(gid); }catch(e){}
    if(!res){ el.innerHTML=''; el.style.display='none'; return false; }
    el.style.display='';
    el.innerHTML='<section class="gf-card" id="gfFlow"></section><section class="gf-card" id="gfShots"></section><section class="gf-card" id="gfRot"></section>';
    renderFlow(el.querySelector('#gfFlow'),res.G,res.R);
    try{ renderShots(el.querySelector('#gfShots'),res.G,res.R); }catch(e){ el.querySelector('#gfShots').style.display='none'; }
    renderRotation(el.querySelector('#gfRot'),res.G,res.R,opts&&opts.team);
    return true;
  }

  if(!document.getElementById('gf-styles')){
    var st=document.createElement('style'); st.id='gf-styles';
    st.textContent=
      ':root{--gf-pos:#0f56a3;--gf-neg:#c8174a;--gf-rule:#1d1d22;} :root[data-theme="dark"]{--gf-pos:#6ea8ec;--gf-neg:#f2678c;--gf-rule:#e8eaf0;}'+
      '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--gf-pos:#6ea8ec;--gf-neg:#f2678c;--gf-rule:#e8eaf0;}}'+
      '.gf-card{margin:28px 0 8px;font-family:Inter,system-ui,sans-serif;color:var(--text);}'+
      '.gf-top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid var(--gf-rule);padding-bottom:10px;margin-bottom:14px;flex-wrap:wrap;}'+
      '.gf-meta{font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--text3);margin-bottom:4px;}'+
      '.gf-title{font-family:"Oswald","Bebas Neue",Impact,"Arial Narrow",sans-serif;font-size:40px;font-weight:800;line-height:1;text-transform:uppercase;letter-spacing:-.01em;font-stretch:condensed;}'+
      '.gf-score{text-align:right;} .gf-sc{display:flex;align-items:center;gap:8px;justify-content:flex-end;} .gf-sc b{font-size:38px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;} .gf-sc b.lo{color:var(--text2);} .gf-sc em{font-style:normal;font-size:26px;color:var(--text3);}'+
      '.gf-halves{display:flex;gap:14px;justify-content:flex-end;font-size:13px;color:var(--text2);margin-top:4px;font-variant-numeric:tabular-nums;} .gf-halves i{font-style:normal;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--text3);}'+
      '.gf-logo{object-fit:contain;vertical-align:middle;}'+
      '.gf-chart{margin:4px 0 18px;position:relative;} .gf-svg{width:100%;height:auto;display:block;touch-action:pan-y;cursor:crosshair;}'+
      '.gf-guide{stroke:var(--text);stroke-width:1;stroke-dasharray:3 3;opacity:.7;} .gf-dot{stroke:var(--bg,#fff);stroke-width:2;}'+
      '.gf-tip{position:absolute;top:8px;min-width:170px;max-width:240px;background:var(--bg);border:1px solid var(--border2);border-radius:10px;padding:9px 11px;box-shadow:0 8px 24px rgba(0,0,0,.28);pointer-events:none;font-size:13px;z-index:3;color:var(--text);}'+
      '@media(max-width:600px){.gf-tip{min-width:138px;max-width:180px;padding:7px 9px;font-size:12px;} .gf-tr b{font-size:15px;} .gf-tp{display:none;}}'+
      '.gf-tc{font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--text3);margin-bottom:6px;font-variant-numeric:tabular-nums;}'+
      '.gf-tr{display:flex;align-items:center;gap:7px;padding:2px 0;color:var(--text2);} .gf-tr img{object-fit:contain;} .gf-tr span{flex:1;font-weight:700;} .gf-tr b{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums;} .gf-tr.lead{color:var(--text);}'+
      '.gf-tl{font-size:12px;font-weight:800;margin-top:5px;padding-top:5px;border-top:1px solid var(--border);} .gf-tp{font-size:11.5px;color:var(--text3);margin-top:4px;line-height:1.35;}'+
      '.gf-hint{font-size:11.5px;color:var(--text3);text-align:center;margin-top:2px;} @media(hover:none){.gf-hint{font-size:11px;}}'+
      '.gf-grid{stroke:var(--text3);stroke-opacity:.45;stroke-dasharray:2 4;} .gf-zero{stroke:var(--gf-rule);stroke-width:1.5;} .gf-div{stroke:var(--gf-rule);stroke-width:1.2;}'+
      '.gf-ax{font-size:13px;fill:var(--text3);font-variant-numeric:tabular-nums;} .gf-per{font-size:13px;font-weight:800;letter-spacing:.06em;fill:var(--text);} .gf-call{font-size:17px;font-weight:800;paint-order:stroke;stroke:var(--bg,#fff);stroke-width:4px;} .gf-tm{font-size:12px;font-weight:900;letter-spacing:.04em;}'+
      '.gf-cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px 40px;} @media(max-width:720px){.gf-cmp{grid-template-columns:1fr;}}'+
      '.gf-h,.gf-r{display:grid;grid-template-columns:62px 64px 1fr 64px 62px;align-items:center;gap:6px;}'+
      '.gf-h{border-bottom:1.5px solid var(--gf-rule);padding:12px 0 5px;margin-bottom:3px;font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;text-align:center;}'+
      '.gf-r{padding:3px 0;font-size:14px;font-variant-numeric:tabular-nums;} .gf-r b{text-align:center;font-weight:700;} .gf-r .gf-l{text-align:center;color:var(--text2);} .gf-r .gf-s{font-size:12px;color:var(--text3);} .gf-r .gf-s:first-child{text-align:left;} .gf-r .gf-s:last-child{text-align:right;}'+
      '@media(max-width:480px){.gf-h,.gf-r{grid-template-columns:44px 46px 1fr 46px 44px;} .gf-r{font-size:12.5px;} .gf-r .gf-s{font-size:10.5px;} .gf-title{font-size:30px;} .gf-sc b{font-size:28px;}}'+
      '.gf-cap{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;margin:22px 0 7px;}'+
      '.gf-foot{font-size:11.5px;color:var(--text3);margin-top:10px;line-height:1.5;}'+
      '.gr-tabs{display:inline-flex;gap:4px;background:var(--bg2);border:1px solid var(--border2);border-radius:8px;padding:3px;margin-bottom:12px;} .gr-tabs button{display:inline-flex;align-items:center;gap:6px;border:0;background:none;color:var(--text3);font:700 12px Inter,system-ui,sans-serif;padding:5px 12px;border-radius:5px;cursor:pointer;} .gr-tabs button.on{background:var(--bg);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.15);}'+
      '.gr-leg{display:flex;align-items:center;gap:2px;font-size:12px;color:var(--text2);margin-bottom:10px;flex-wrap:wrap;} .gr-leg b{font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:11px;margin-right:10px;color:var(--text);} .gr-leg span{margin:0 6px;} .gr-leg i{width:26px;height:14px;display:inline-block;}'+
      '.gr-grid{display:flex;flex-direction:column;}'+
      '.gr-row{display:grid;grid-template-columns:150px 1fr 44px 48px;align-items:center;gap:10px;border-bottom:1px solid var(--border);min-height:38px;}'+
      '.gr-row.gr-sep{border-top:1.5px solid var(--gf-rule);} .gr-head{border-bottom:1.5px solid var(--gf-rule);min-height:30px;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;}'+
      '.gr-nm{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;} .gr-nm a{color:inherit;text-decoration:none;}'+
      '.gr-n{text-align:right;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;} .gr-n.b{font-weight:800;}'+
      '.gr-tl{display:grid;height:100%;} .gr-cell{position:relative;height:100%;border-left:1.5px solid var(--gf-rule);} .gr-cell:first-child{border-left:0;}'+
      '.gr-per{position:relative;display:flex;justify-content:space-between;padding:0 8px;color:var(--text);border-left:1.5px solid var(--gf-rule);} .gr-per:first-child{border-left:0;} .gr-mid{position:absolute;left:50%;transform:translateX(-50%);color:var(--text3);font-weight:600;}'+
      '.gr-bar{position:absolute;top:7px;bottom:7px;font-style:normal;font-size:11.5px;font-weight:800;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;font-variant-numeric:tabular-nums;}'+
      '@media(max-width:600px){.gr-row{grid-template-columns:86px 1fr 26px 30px;gap:5px;} .gr-nm{font-size:12px;} .gr-n{font-size:12px;} .gr-bar{font-size:0;} .gr-mid{display:none;} .gr-per{padding:0 3px;font-size:9px;}}'+
      '.gr-lumini{width:100%;} .gr-lumini td.gr-unit{min-width:0!important;} .gr-lumini th:nth-child(2),.gr-lumini td:nth-child(2){width:48px;} .gr-lumini th:nth-child(3),.gr-lumini td:nth-child(3){width:48px;}'+
      '.gr-lu td.l{font-weight:600;} .gr-lu td.gr-unit{white-space:normal;min-width:230px;} .gf-run{font-size:12px;font-weight:800;}'+
      '.gsc-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px;align-items:start;} .gsc-grid > *{min-width:0;} @media(max-width:760px){.gsc-grid{grid-template-columns:minmax(0,1fr);}}'+
      '.gsc .scz-name{font-size:18px;} .gsc .scz-tot{font-size:15px;} .gsc .sc-court-wrap{max-width:none;} .gsc .sc-legend{margin-bottom:6px;}'+
      '.gsc-tbls .scz-cap{margin-top:14px;} .gf-r.gf-tot{border-top:1px solid var(--border2);font-weight:800;}'+
      '.gs-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start;} @media(max-width:1180px){.gs-grid{grid-template-columns:1fr;}}'+
      '.gs-wrap{max-height:none;} .gs-t tr.gs-p td{border-top:1.5px solid var(--text3);padding-top:9px;} .gs-t tr.gs-p td.nm{font-weight:800;}'+
      '.gs-mini{display:block;} .gs-mini line{stroke:var(--text3);stroke-opacity:.6;stroke-width:1.2;} .gs-mini rect{fill:var(--gf-pos);}';
    document.head.appendChild(st);
  }
  // a game that isn't on ESPN (scrimmages: tdc-scrimflow.js builds an ESPN-shaped summary from Sidearm PBP)
  function fromSummary(d,extra){ var G=parse(d); if(!G) return null; if(extra) Object.keys(extra).forEach(function(k){ G[k]=extra[k]; }); return {G:G,R:crunch(G)}; }
  window.TDC_GAMEFLOW={mount:mount,load:load,parse:parse,crunch:crunch,fromSummary:fromSummary,renderFlow:renderFlow,renderRotation:renderRotation,renderShots:renderShots,renderChart:renderChart,renderLineups:renderLineups,renderCourts:renderCourts};
})();
