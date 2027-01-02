#!/usr/bin/env python3
"""Static integrity checks for the public Karhutla Guardian portal."""
from html.parser import HTMLParser
from pathlib import Path
import argparse
import sys

ROOT = Path(__file__).resolve().parents[1]
PORTAL = ROOT / "portal" / "index.html"
REQUIRED_IDS = {
    "map", "mapLarge", "kgGeoFile", "kgBasemap", "kgLocate",
    "kgClearGeo", "kgGeoStatus", "kgLayerSummary", "kgDiagnosticGrid",
    "kgRunDiagnostics", "reportForm", "quality",
}

class PortalParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.sections = set()
        self.nav_targets = set()
        self.scripts = []
        self.current_script = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
            if tag == "section":
                self.sections.add(attrs["id"])
        if tag == "button" and attrs.get("data-page"):
            self.nav_targets.add(attrs["data-page"])
        if tag == "script":
            self.current_script = {"src": attrs.get("src"), "content": ""}
            self.scripts.append(self.current_script)

    def handle_endtag(self, tag):
        if tag == "script":
            self.current_script = None

    def handle_data(self, data):
        if self.current_script is not None:
            self.current_script["content"] += data

def fail(message):
    print(f"PORTAL CHECK: FAIL — {message}")
    sys.exit(1)

if not PORTAL.exists():
    fail("portal/index.html is missing")

SW = ROOT / "portal" / "sw.js"
if not SW.exists():
    fail("portal service worker is missing")
sw = SW.read_text(encoding="utf-8")
if 'const CACHE = "kg-portal-shell-v6"' not in sw:
    fail("service worker cache version is stale")
if 'request.mode === "navigate"' not in sw or 'fetch(request)' not in sw:
    fail("service worker must prefer network for page navigation")
if 'caches.match("./index.html")' not in sw:
    fail("service worker offline navigation fallback is missing")
if "refresh.catch(() => {})" not in sw:
    fail("service worker background refresh must handle offline failures")
if 'updateViaCache:"none"' not in PORTAL.read_text(encoding="utf-8"):
    fail("portal must request a fresh service worker script")

html = PORTAL.read_text(encoding="utf-8")
parser = PortalParser()
parser.feed(html)
parser.close()

missing = sorted(REQUIRED_IDS - parser.ids)
if missing:
    fail("missing required portal elements: " + ", ".join(missing))
if "quality" not in parser.nav_targets or "quality" not in parser.sections:
    fail("quality and evidence intelligence page must be reachable from navigation")
if "riverwatch" not in parser.nav_targets or "riverwatch" not in parser.sections:
    fail("River Watch page must be reachable from navigation")

NETWORK = ROOT / "portal" / "river-watch-network.html"
if not NETWORK.exists():
    fail("River Watch network dashboard is missing")
network_html = NETWORK.read_text(encoding="utf-8")
for marker in ("river_watch_network_registry_public", "river_watch_public_status", "stationCount", "verifiedCount"):
    if marker not in network_html:
        fail("River Watch network dashboard missing integration marker: " + marker)

if "Build 0.14.0" not in html:
    fail("portal build version is stale; expected Build 0.14.0")
for marker in ['MAX_LOCAL_REPORTS=500', 'Number(lat)<-90', 'Number(lon)>180', 'Penyimpanan browser penuh atau diblokir', 'Bukan laporan server', 'clearReportsBtn', 'localStorage.removeItem(KEY)', 'Ekspor cadangan sebelum menghapus']:
    if marker not in html:
        fail("local report safeguards missing: " + marker)
for marker in ['PWA controller aktif', 'Koneksi jaringan browser', 'Backend operasional']:
    if marker not in html:
        fail("portal diagnostics missing required state: " + marker)
unknown_targets = sorted(parser.nav_targets - parser.sections)
if unknown_targets:
    fail("navigation targets without matching sections: " + ", ".join(unknown_targets))
for index, script in enumerate(parser.scripts, 1):
    if script["src"] and script["content"].strip():
        fail(f"external script #{index} contains inline code; browsers ignore that code")

if 'window.mapLarge=makeMap("mapLarge")' not in html:
    fail("large map initialization marker not found")
if html.find('window.mapLarge=makeMap("mapLarge")') > html.find("/* Local-only GeoJSON GIS workspace */"):
    fail("GeoJSON workspace is initialized before the Leaflet map")
if html.count("<script") != html.count("</script>"):
    fail("script opening/closing tag counts do not match")

parser_args = argparse.ArgumentParser()
parser_args.add_argument("--extract-dir")
args = parser_args.parse_args()
if args.extract_dir:
    out = Path(args.extract_dir)
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    script_sources = [(f"portal-inline-{i}", script) for i, script in enumerate(parser.scripts, 1)]
    network_parser = PortalParser()
    network_parser.feed(network_html)
    network_parser.close()
    script_sources.extend((f"river-watch-inline-{i}", script) for i, script in enumerate(network_parser.scripts, 1))
    for prefix, script in script_sources:
        if not script["src"] and script["content"].strip():
            count += 1
            (out / f"{prefix}.js").write_text(script["content"], encoding="utf-8")
    if count == 0:
        fail("no inline application scripts found")
    print(f"Extracted {count} inline JavaScript files from portal and River Watch for syntax checking")

print(f"PORTAL CHECK: PASS — {len(parser.scripts)} script tags, {len(parser.sections)} sections, {len(parser.nav_targets)} navigation targets")
