# temporary: old v new process_cbbd_game on the cached 2024-25 day files, against box minutes and final scores (side branch only)
import sys, os, collections, statistics as st, json
sys.path.insert(0, os.path.dirname(__file__))
from multiprocessing import Pool
import build_wowy as N, zz_old_wowy as O, build_onoff as B
DT = {}; G = {}; FIN = {}
def setup():
    global DT, G, FIN
    DT = N.game_dates(2025); G = dict(N.cbbd_games(2025)); off = 0
    while True:
        r = B.sb_get(f"games?select=id,home,away,home_score,away_score&season_year=eq.2025&order=id&limit=1000&offset={off}"); off += 1000
        for x in r: FIN[str(x["id"])] = {x["home"]: x["home_score"], x["away"]: x["away_score"]}
        if len(r) < 1000: break
def acc(r, gid):
    e = []; sec = collections.Counter(); pts = []
    for sd, own, t in (("H", "h", "teamH"), ("A", "a", "teamA")):
        for s in r["stints"]:
            for x in s[sd]: sec[x] += s["secs"]
        f = FIN.get(gid, {}).get(r[t])
        if f is not None: pts.append(abs(sum(s[own]["pts"] for s in r["stints"]) - f))
    for b in N.box_rows(gid):
        m = B._minf(b.get("min"))
        if m: e.append(abs(sec.get(str(b["espn_id"]), 0) / 60 - m))
    return e, pts
def one(gid):
    out = []
    for M in (O, N):
        try: r, w = M.process_cbbd_game(G[gid], gid)
        except Exception as x: r, w = None, "EXC " + type(x).__name__ + str(x)[:60]
        out.append((w, acc(r, gid) if r else None))
    return gid, out
if __name__ == "__main__":
    setup()
    late = [g for g in G if DT.get(g, "") >= "2025-02-12"]; early = [g for g in G if "" < DT.get(g, "") < "2025-02-12"]
    for lab, L in (("early", early), ("late", late)):
        print(lab, len(L), "first play names no team:", sum(not G[g][0].get("team") for g in L), "| share of plays without a team", round(sum(not p.get("team") for g in L for p in G[g]) / max(1, sum(len(G[g]) for g in L)), 3),
              "| isHomeTeam None", sum(p.get("isHomeTeam") is None for g in L[:300] for p in G[g]), "| floor size", collections.Counter(len(p.get("onFloor") or []) for g in L[:300] for p in G[g]).most_common(5))
    for g in late[:2] + early[:1]:
        for p in G[g][:3]: print("  ", g, {k: p.get(k) for k in ("period", "secondsRemaining", "playType", "team", "opponent", "isHomeTeam")}, [(x.get("team")) for x in (p.get("onFloor") or [])][:10])
    with Pool(4) as p: R = {lab: p.map(one, L, chunksize=10) for lab, L in (("early", early), ("late", late))}
    for lab in R:
        for i, nm in enumerate(("old", "new")):
            X = [o[i] for _, o in R[lab]]; ok = [a for _, a in X if a]; e = [v for a in ok for v in a[0]]; p_ = [v for a in ok for v in a[1]]
            print(f"{lab} {nm}: read {len(ok)} of {len(X)} | failures", collections.Counter(w for w, a in X if not a).most_common(6), "| points exact", round(100 * sum(v == 0 for v in p_) / max(1, len(p_)), 1), "% | minutes off median", round(st.median(e), 2), "mean", round(st.mean(e), 2), "over 4 min", round(100 * sum(v > 4 for v in e) / len(e), 2), "%", flush=True)
        both = [(o[0][1], o[1][1]) for _, o in R[lab] if o[0][1] and o[1][1]]; print(lab, "read by both", len(both), "identical minutes", sum(a == b for a, b in both), "| old only", sum(bool(o[0][1]) and not o[1][1] for _, o in R[lab]))
