"""Read an authorized, public Chess Caddy results page into the player site's snapshot."""
from __future__ import annotations

import datetime as dt
import html.parser
import json
import math
import os
import re
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / "chesscaddy-source.json"
OUTPUT = ROOT / "chesscaddy-live.json"
EVENT_DATE = "2026-12-05"
EVENT_NAME = "New England Pan-Orthodox Chess Tournament"
ROUND_RE = re.compile(r"\bRound\s+(\d+)\b", re.I)


class Node:
    def __init__(self, tag="", attrs=(), parent=None):
        self.tag = tag
        self.attrs = dict(attrs)
        self.parent = parent
        self.children = []

    def descendants(self):
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.descendants()

    @property
    def text(self):
        return "".join(c.text if isinstance(c, Node) else c for c in self.children)

    def has_class(self, cls):
        return cls in self.attrs.get("class", "").split()

    def find(self, *, cls=None, tag=None):
        return next((n for n in self.descendants() if (cls is None or n.has_class(cls)) and (tag is None or n.tag == tag)), None)


class DOM(html.parser.HTMLParser):
    def __init__(self, data):
        super().__init__(convert_charrefs=True)
        self.root = Node()
        self.current = self.root
        self.feed(data)

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs, self.current)
        self.current.children.append(node)
        if tag not in {"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}:
            self.current = node

    def handle_startendtag(self, tag, attrs):
        self.current.children.append(Node(tag, attrs, self.current))

    def handle_endtag(self, tag):
        n = self.current
        while n.parent and n.tag != tag:
            n = n.parent
        if n.tag == tag and n.parent:
            self.current = n.parent

    def handle_data(self, text):
        self.current.children.append(text)


def clean(s):
    return " ".join(s.split())


def player_name(node):
    # Status badges such as "withdrew" are part of the cell, not the player's name.
    def name_text(part):
        if isinstance(part, str):
            return part
        if part.has_class("badge"):
            return ""
        return "".join(name_text(child) for child in part.children)

    return clean(re.sub(r"^[🥇🥈🥉🏅\s]+", "", name_text(node)))


def number(s):
    s = clean(s).replace("½",".5").replace(",", ".")
    v = float(s)
    if not math.isfinite(v):
        raise ValueError("Non-finite score")
    return int(v) if v.is_integer() else v


def validate_url(raw):
    u = urllib.parse.urlsplit(raw.strip())
    if u.scheme != "https" or u.netloc.lower() != "chesscaddy.com" or not re.fullmatch(r"/t/[a-zA-Z0-9]+/?", u.path):
        raise ValueError("Use an HTTPS chesscaddy.com/t/... publication link.")
    return "https://chesscaddy.com" + u.path.rstrip("/")


def fetch_page(url):
    url = validate_url(url)
    req = urllib.request.Request(url, headers={"User-Agent":"NE-Orthodox-Chess public results sync/1.0", "Accept":"text/html", "Cache-Control":"no-cache", "Pragma":"no-cache"})
    with urllib.request.urlopen(req, timeout=15) as response:
        if validate_url(response.geturl()) != url:
            raise ValueError("Unexpected publication redirect")
        data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise ValueError("Publication too large")
        return data.decode(response.headers.get_content_charset() or "utf-8")


def score_label(value):
    cleaned = clean(value).replace("–","-").replace("—","-").replace("−","-")
    lower = cleaned.casefold()
    if not cleaned or lower in {"vs","v","pending","vs."}:
        return "Pending", None
    for pattern, score, label in [
        (r"(?<!\d)1\s*-\s*0(?!\d)",1,"1–0"),
        (r"(?<!\d)0\s*-\s*1(?!\d)",0,"0–1"),
        (r"(?:½|0[.]5|1/2)\s*-\s*(?:½|0[.]5|1/2)",.5,"½–½"),
        (r"(?<!\d)0\s*-\s*0(?!\d)",None,"0–0"),
    ]:
        if re.search(pattern, cleaned):
            if "forfeit" in lower or "no-show" in lower or label=="0–0":
                return label+" (forfeit)", None
            return label, score
    return cleaned, None


def parse_publication(data, source_url, *, expected_name=None):
    doc = DOM(data).root
    head = doc.find(tag="h1")
    if not head:
        raise ValueError("Missing tournament heading")
    title = clean(head.text)
    if expected_name and title != expected_name:
        raise ValueError("Publication is not the configured tournament")
    meta = next((node for node in doc.descendants() if node.attrs.get("id") == "t-head"), None) or doc.find(cls="t-head")
    meta_text = clean(meta.text) if meta else ""
    if expected_name and EVENT_DATE not in meta_text:
        raise ValueError("Publication date mismatch")
    count_match = re.search(r"(\d+)\s+rounds?\b", meta_text, re.I)
    expected_rounds = int(count_match.group(1)) if count_match else None
    standings = []
    for table in (n for n in doc.descendants() if n.tag=="table"):
        headers = [clean(n.text).casefold() for n in table.descendants() if n.tag=="th"]
        if not any("buch" in h for h in headers) or "player" not in headers or "pts" not in headers:
            continue
        for tr in (n for n in table.descendants() if n.tag=="tr"):
            cells = [n for n in tr.children if isinstance(n,Node) and n.tag=="td"]
            if not cells:
                continue
            if len(cells)<4:
                raise ValueError("Malformed standings row")
            rank, _, pts, bh = (clean(n.text) for n in cells[:4])
            standings.append({"rank":int(rank),"name":player_name(cells[1]),"points":number(pts),"buchholz":number(bh),"sonnebornBerger":None,"buchholzCut1":None})
        break
    if not standings:
        raise ValueError("No published standings found")
    points = {p["name"]:p["points"] for p in standings}
    if len(points)!=len(standings):
        raise ValueError("Duplicate published player names")
    rounds_by_number = {}
    for heading in (n for n in doc.descendants() if n.tag in {"h2","h3","summary"}):
        m = ROUND_RE.search(clean(heading.text))
        if not m:
            continue
        rno = int(m.group(1))
        section = heading.parent
        # A select heading or collapsed details can be one wrapper inside the round card.
        if not any(n.has_class("board") for n in section.descendants()) and section.parent and section.parent.has_class("card"):
            section = section.parent
        games = []
        played = set()
        for board in (n for n in section.descendants() if n.has_class("board")):
            bn,w,b = (board.find(cls=c) for c in ("bn","w","b"))
            if not (bn and w and b):
                continue
            board_num = clean(bn.text)
            if not board_num.isdigit():
                raise ValueError("Invalid published board number")
            white,black=player_name(w),player_name(b)
            if not white or not black or white==black or white in played or black in played:
                raise ValueError("Invalid or duplicate player in a round")
            if white not in points or black not in points:
                raise ValueError("Published pairing has a player missing from standings")
            played.update([white,black])
            result_node=board.find(cls="res") or board.find(cls="result") or board.find(cls="vs")
            result,score=score_label(result_node.text if result_node else "")
            games.append({"board":int(board_num),"white":white,"black":black,"result":result,"score":score})
        # Chess Caddy can show a bye as a separate row/card. Only accept explicit names.
        for bye in (n for n in section.descendants() if n.has_class("bye")):
            value=clean(bye.text)
            for name in points:
                if name not in played and re.search(r"(?<!\w)"+re.escape(name)+r"(?!\w)",value):
                    half=bool(re.search(r"½|half.point|0[.]5",value,re.I))
                    games.append({"board":None,"white":name,"black":"Bye","result":"½ point" if half else "1 point","score":None})
                    played.add(name)
        if not games:
            continue
        boards=[g["board"] for g in games if g["board"] is not None]
        if len(set(boards))!=len(boards):
            raise ValueError("Duplicate board numbers")
        if rno in rounds_by_number and rounds_by_number[rno]["games"]!=games:
            raise ValueError("Conflicting published round cards")
        rounds_by_number[rno]={"number":rno,"games":games}
    rounds=[rounds_by_number[k] for k in sorted(rounds_by_number)]
    if expected_rounds and (not rounds or rounds[-1]["number"]!=expected_rounds):
        raise ValueError("Latest published pairings missing")
    # Use Chess Caddy's own Buchholz values. Derived secondary tiebreaks are shown
    # only when every published round and every scored game can be accounted for.
    complete=expected_rounds is not None and [r["number"] for r in rounds]==list(range(1,expected_rounds+1))
    opponents={p:[] for p in points}
    for r in rounds:
        for g in r["games"]:
            score=g.pop("score")
            if g["board"] is None or g["result"]=="Pending" or "forfeit" in g["result"].lower():
                continue
            if score is None:
                complete=False
                continue
            opponents[g["white"]].append((g["black"],score))
            opponents[g["black"]].append((g["white"],1-score))
    if complete:
        for p in standings:
            ops=opponents[p["name"]]
            vals=[points[o] for o,_ in ops]
            if abs(sum(vals)-p["buchholz"])<1e-7:
                p["sonnebornBerger"]=sum(points[o]*s for o,s in ops)
                p["buchholzCut1"]=sum(vals)-min(vals,default=0)
    return {"schemaVersion":1,"source":"chess-caddy-published","sourceUrl":source_url,"tournamentName":title,"rounds":rounds,"standings":standings,"rooms":{}}


def read_config():
    data=json.loads(CONFIG.read_text())
    url=data.get("url")
    return validate_url(url) if isinstance(url,str) and url.strip() and data.get("enabled") else None


def write_if_changed(snapshot):
    old=json.loads(OUTPUT.read_text()) if OUTPUT.exists() else None
    if old and {k:v for k,v in old.items() if k!="updatedAt"}==snapshot:
        return False
    snapshot["updatedAt"]=dt.datetime.now(dt.timezone.utc).isoformat()
    OUTPUT.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+"\n")
    return True


def git_publish(changed):
    if changed:
        subprocess.run(["git","add",str(OUTPUT)],check=True)
        subprocess.run(["git","commit","-m","Refresh published Chess Caddy standings"],check=True)
    if changed or subprocess.check_output(["git","rev-list","--count","origin/main..HEAD"],text=True).strip()!="0":
        # Rebase only our own data-only commits if an unrelated site change raced us.
        subprocess.run(["git","pull","--rebase","origin","main"],check=True)
        subprocess.run(["git","push","origin","HEAD:main"],check=True)


def main():
    mode=os.environ.get("SYNC_MODE","probe")
    override=os.environ.get("SOURCE_URL","").strip()
    source=validate_url(override) if override else read_config()
    if not source:
        print("No active publication configured.")
        return
    if mode=="probe":
        html=fetch_page(source)
        snap=parse_publication(html,source)
        print(f"PASS: {len(snap['standings'])} standings rows, {len(snap['rounds'])} rounds, {sum(g['board'] is not None for r in snap['rounds'] for g in r['games'])} boards.")
        return
    if source!=read_config():
        raise ValueError("Live sync requires the configured publication link.")
    now=dt.datetime.now(dt.timezone.utc)
    if os.environ.get("GITHUB_EVENT_NAME")=="schedule" and not dt.date(2026,12,3)<=now.date()<=dt.date.fromisoformat(EVENT_DATE):
        print("Outside the tournament sync dates; scheduled run skipped.")
        return
    event_end=dt.datetime(2026,12,5,20,45,tzinfo=dt.timezone.utc)
    deadline=min(event_end,now+dt.timedelta(hours=5,minutes=50))
    loop=mode=="live" and now<event_end
    while True:
        try:
            snapshot=parse_publication(fetch_page(source),source,expected_name=EVENT_NAME)
            changed=write_if_changed(snapshot)
            git_publish(changed)
            if changed:
                print("Published updated snapshot.",flush=True)
        except Exception as error:
            print(f"Refresh failed ({type(error).__name__}): {error}",flush=True)
            if not loop:
                raise
        if not loop or dt.datetime.now(dt.timezone.utc)>=deadline:
            return
        time.sleep(10)


if __name__=="__main__":
    main()
