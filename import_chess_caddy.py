#!/usr/bin/env python3
"""Convert Chess Caddy-like tournament exports to a minimal public snapshot.
Run locally; review the generated JSON before committing it.
Unsupported export shapes fail instead of publishing guessed match data.
"""
import argparse, datetime, json, pathlib, sys
def pick(o,*keys,default=None):
    return next((o[k] for k in keys if k in o),default)
def convert(data, rooms):
    if isinstance(data.get("tournament"),dict): data=data["tournament"]
    players=pick(data,"players","participants")
    rounds=pick(data,"rounds")
    if not isinstance(players,list) or not isinstance(rounds,list):
        raise ValueError("Expected players and rounds arrays; need an example of this export format.")
    names={}
    for p in players:
        ident=pick(p,"id","playerId","player_id")
        if ident is None or not isinstance(p.get("name"),str): raise ValueError("Unrecognized player record")
        names[str(ident)]=p["name"]
    def name(v):
        if v is None: return None
        if isinstance(v,dict): v=pick(v,"id","playerId","player_id",default=v.get("name"))
        if str(v) in names: return names[str(v)]
        if v in names.values(): return v
        raise ValueError("Unrecognized player reference: "+str(v))
    out=[]
    for i,r in enumerate(rounds):
        games=r if isinstance(r,list) else pick(r,"games","pairings","matches")
        if not isinstance(games,list): raise ValueError("Unrecognized round structure")
        n=i+1 if isinstance(r,list) else pick(r,"number","roundNumber","round",default=i+1)
        if not isinstance(n,int) or not 1<=n<=6: raise ValueError("Invalid round number")
        parsed=[]
        for j,g in enumerate(games):
            white=name(pick(g,"white","whiteId","whitePlayerId","white_id"))
            black=name(pick(g,"black","blackId","blackPlayerId","black_id"))
            if white is None and black is None: raise ValueError("Unrecognized pairing")
            board=pick(g,"board","boardNumber",default=j+1) if white and black else None
            result=pick(g,"result","outcome")
            if result is not None and not isinstance(result,str): raise ValueError("Unrecognized result type; inspect export")
            parsed.append(dict(board=board,white=white,black=black,result=result))
        out.append(dict(number=n,games=parsed))
    # For standings, use authoritative exported values, never infer tie-breaks
    # from forfeits/byes where the scoring convention may differ.
    ranking=pick(data,"standings","leaderboard",default=[])
    standings=[]
    for i,p in enumerate(ranking):
        nm=name(pick(p,"playerId","id","player","name"))
        pts=pick(p,"points","score")
        bh=pick(p,"buchholz","bh")
        sb=pick(p,"sonnebornBerger","sonneborn","sb")
        cut=pick(p,"buchholzCut1","bhCut1","cut1")
        if nm is None or not all(isinstance(v,(int,float)) for v in (pts,bh,sb,cut)):
            raise ValueError("Standings do not contain all required numerical tiebreakers. Supply a verified standings JSON instead.")
        standings.append(dict(name=nm,points=pts,buchholz=bh,sonnebornBerger=sb,buchholzCut1=cut))
    standings.sort(key=lambda x:(-x["points"],-x["buchholz"],-x["sonnebornBerger"],-x["buchholzCut1"]))
    previous=None
    for i,p in enumerate(standings):
        key=tuple(p[k] for k in ("points","buchholz","sonnebornBerger","buchholzCut1"))
        if key!=previous: rank=i+1
        p["rank"]=rank;previous=key
    return dict(schemaVersion=1,updatedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),rounds=out,standings=standings,rooms=rooms)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("export");ap.add_argument("--rooms");ap.add_argument("--output",default="tournament.json");ap.add_argument("--standings",help="Optional verified standings array in the public schema")
    args=ap.parse_args();data=json.loads(pathlib.Path(args.export).read_text());rooms=json.loads(pathlib.Path(args.rooms).read_text()) if args.rooms else {}
    if args.standings:
        supplied=json.loads(pathlib.Path(args.standings).read_text()); target=data.get("tournament",data);target["standings"]=supplied
    result=convert(data,rooms)
    if not result["standings"]: print("Warning: export contains no standings; pairings only. Supply --standings to publish verified standings.",file=sys.stderr)
    pathlib.Path(args.output).write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n")
    print("Wrote "+args.output+"; review before committing. No automatic push.")
if __name__=="__main__": main()
