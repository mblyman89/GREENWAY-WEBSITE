#!/usr/bin/env python3
"""
Greenway label-printer agent (D289) - runs on the shop Raspberry Pi.

What it does, in plain English:
  * Every few seconds it asks the back office "is there a label job for me?"
    (POST {site}/api/label-printer with the secret token from Equipment ->
    Label Printer).
  * When there is one, it opens a network connection to the Brother
    QL-1110NWBC on the shop Wi-Fi (port 9100) and sends the job exactly as the
    back office built it. The label size, length, cut and quality commands are
    already inside the job, so nobody ever picks a paper size.
  * It reads the Brother's status (what roll is loaded, cover open, out of
    labels...) and shows it in the back office.
  * It never gives up: if the internet, the Wi-Fi or the printer drops, it
    waits and tries again.

Protocol source: Brother "QL-1100/1110NWB/1115NWB Raster Command Reference"
(https://download.brother.com/welcome/docp100366/cv_ql1100_eng_raster_100.pdf)
and pklaus/brother_ql (https://github.com/pklaus/brother_ql).

Needs Python 3.9+ and `requests` (sudo apt install python3-requests).
Commands:  run | status | find | test | selftest
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures
import ipaddress
import json
import os
import socket
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT_VERSION = "1.0.0"
DEFAULT_CONFIG_PATH = Path("/etc/greenway-label-printer/config.json")
STATE_DIR = Path(os.environ.get("GREENWAY_LABEL_STATE", "/var/lib/greenway-label-printer"))
DEFAULT_PORT = 9100
POLL_BACKOFF_SECONDS = [1, 2, 5, 10, 20, 30]
BUSY_POLL_SECONDS = 2      # right after a job, check again quickly
IDLE_POLL_SECONDS = 3      # label jobs should feel instant
HTTP_TIMEOUT_SECONDS = 25
PRINTER_CONNECT_TIMEOUT = 5
STATUS_READ_TIMEOUT = 3
PRINT_DONE_TIMEOUT = 120   # long continuous runs can take a while
MAX_JOB_BYTES = 40 * 1024 * 1024

INVALIDATE = b"\x00" * 350
STATUS_REQUEST = INVALIDATE + b"\x1b\x40" + b"\x1b\x69\x53"

ERR1 = [(0x01, "No labels loaded"), (0x04, "Cutter jam"), (0x20, "Printer turned off")]
ERR2 = [
    (0x01, "Wrong roll loaded for this job"),
    (0x02, "Printer memory full"),
    (0x04, "Communication error"),
    (0x10, "Roll cover is open"),
    (0x40, "Labels can't feed (roll ended or jammed)"),
    (0x80, "Printer system error"),
]
STATUS_TYPE = {0x00: "status reply", 0x01: "printing completed", 0x02: "error",
               0x04: "turned off", 0x05: "notification", 0x06: "phase change"}
MODELS = {0x43: "QL-1100", 0x44: "QL-1110NWB", 0x45: "QL-1115NWB"}


def log(msg: str) -> None:
    print(time.strftime("%Y-%m-%d %H:%M:%S"), msg, flush=True)


# ---------------------------------------------------------------- pure helpers

def backoff_for(failures: int) -> int:
    if failures <= 0:
        return IDLE_POLL_SECONDS
    return POLL_BACKOFF_SECONDS[min(failures - 1, len(POLL_BACKOFF_SECONDS) - 1)]


def normalize_site_url(raw: Any) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    s = raw.strip().rstrip("/")
    if not (s.startswith("https://") or s.startswith("http://localhost") or s.startswith("http://127.")):
        return None
    return s if len(s) > 10 else None


def decode_status(b: Optional[bytes]) -> Optional[Dict[str, Any]]:
    """Mirror of decodeStatus() in src/lib/printing/brother-raster-core.ts."""
    if not b or len(b) < 32 or b[0] != 0x80 or b[1] != 0x20:
        return None
    errors = [t for m, t in ERR1 if b[8] & m] + [t for m, t in ERR2 if b[9] & m]
    media_type = "continuous" if b[11] == 0x0A else "die-cut" if b[11] == 0x0B else "none"
    return {
        "ok": not errors and b[18] != 0x02,
        "model": MODELS.get(b[4], "model 0x%02x" % b[4]),
        "mediaWidthMm": b[10],
        "mediaLengthMm": b[17],
        "mediaType": media_type,
        "errors": errors,
        "statusType": STATUS_TYPE.get(b[18], "type 0x%02x" % b[18]),
    }


def status_text(s: Optional[Dict[str, Any]]) -> str:
    if not s:
        return "status unknown"
    if s["mediaType"] == "none":
        loaded = "no labels loaded"
    elif s["mediaType"] == "continuous":
        loaded = "%d mm continuous tape loaded" % s["mediaWidthMm"]
    else:
        loaded = "%d x %d mm die-cut labels loaded" % (s["mediaWidthMm"], s["mediaLengthMm"])
    return ("%s (%s)" % ("; ".join(s["errors"]), loaded)) if s["errors"] else "Ready, " + loaded


def loaded_matches(s: Optional[Dict[str, Any]], media: Optional[Dict[str, Any]]) -> Optional[bool]:
    """Mirror of loadedMatches(). None = can't tell (don't block the job)."""
    if not s or not media:
        return None
    if s["mediaType"] == "none":
        return False
    if s["mediaType"] != media.get("form"):
        return False
    if s["mediaWidthMm"] != media.get("widthMm"):
        return False
    return media.get("form") == "continuous" or abs(s["mediaLengthMm"] - int(media.get("lengthMm") or 0)) <= 1


def assemble_job(parts: Any, blobs: Any) -> bytes:
    """parts = list of base64 strings or ints (index into blobs). Raises ValueError."""
    if not isinstance(parts, list) or not isinstance(blobs, list):
        raise ValueError("job is missing its data")
    decoded: List[bytes] = []
    for b in blobs:
        if not isinstance(b, str):
            raise ValueError("bad label data")
        decoded.append(base64.b64decode(b, validate=True))
    out = bytearray()
    for p in parts:
        if isinstance(p, bool):
            raise ValueError("bad job part")
        if isinstance(p, int):
            if p < 0 or p >= len(decoded):
                raise ValueError("job points at missing label data")
            out += decoded[p]
        elif isinstance(p, str):
            out += base64.b64decode(p, validate=True)
        else:
            raise ValueError("bad job part")
        if len(out) > MAX_JOB_BYTES:
            raise ValueError("job is too big")
    if not out.startswith(INVALIDATE[:50]) or out[-1:] != b"\x1a":
        raise ValueError("job doesn't look like a Brother raster job")
    return bytes(out)


def describe_http_error(code: int) -> str:
    if code == 401:
        return "The back office says the token is wrong. Make a new token in Equipment -> Label Printer and re-run the installer."
    if code == 503:
        return "The back office has no label-printer token yet. Open Equipment -> Label Printer and press 'Make token'."
    if code == 404:
        return "The back office doesn't have the label-printer feature yet (is the site address right?)."
    return "The back office answered with HTTP %d. Will keep trying." % code


# ---------------------------------------------------------------- printer I/O

def read_status(host: str, port: int = DEFAULT_PORT) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Ask the Brother what it has loaded. Returns (status, error-text)."""
    try:
        with socket.create_connection((host, port), timeout=PRINTER_CONNECT_TIMEOUT) as s:
            s.sendall(STATUS_REQUEST)
            s.settimeout(STATUS_READ_TIMEOUT)
            buf = b""
            deadline = time.time() + STATUS_READ_TIMEOUT
            while len(buf) < 32 and time.time() < deadline:
                try:
                    chunk = s.recv(32 - len(buf))
                except socket.timeout:
                    break
                if not chunk:
                    break
                buf += chunk
            st = decode_status(buf)
            if st is None:
                return None, None  # reachable, but it didn't answer the status question
            return st, None
    except OSError as e:
        return None, "can't reach the Brother at %s:%d (%s)" % (host, port, e.__class__.__name__)


def send_job(host: str, port: int, data: bytes) -> Tuple[bool, str]:
    """Send a whole raster job and wait for 'printing completed' if the printer reports it."""
    try:
        with socket.create_connection((host, port), timeout=PRINTER_CONNECT_TIMEOUT) as s:
            s.settimeout(30)
            s.sendall(data)
            # The Brother sends a 32-byte status at each phase change / page end.
            s.settimeout(5)
            deadline = time.time() + PRINT_DONE_TIMEOUT
            buf = b""
            saw_completed = False
            while time.time() < deadline:
                try:
                    chunk = s.recv(256)
                except socket.timeout:
                    if saw_completed:
                        break
                    continue
                if not chunk:
                    break
                buf += chunk
                while len(buf) >= 32:
                    st = decode_status(buf[:32])
                    buf = buf[32:]
                    if not st:
                        continue
                    if st["statusType"] == "error" or st["errors"]:
                        return False, "Brother stopped: " + status_text(st)
                    if st["statusType"] == "printing completed":
                        saw_completed = True
            return True, "printed" if saw_completed else "sent to printer"
    except OSError as e:
        return False, "couldn't send to the Brother at %s:%d (%s)" % (host, port, e)


def local_ipv4() -> Optional[str]:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))  # no packets sent; just picks the outgoing interface
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def find_brother(port: int = DEFAULT_PORT) -> Optional[str]:
    """Look for a Brother QL on this Pi's own /24 network (port 9100 + status reply)."""
    me = local_ipv4()
    if not me:
        return None
    net = ipaddress.ip_network(me + "/24", strict=False)

    def open_port(ip: str) -> Optional[str]:
        try:
            with socket.create_connection((ip, port), timeout=0.4):
                return ip
        except OSError:
            return None

    hosts = [str(h) for h in net.hosts() if str(h) != me]
    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as ex:
        candidates = [ip for ip in ex.map(open_port, hosts) if ip]
    for ip in candidates:
        st, _ = read_status(ip, port)
        if st and st["model"].startswith("QL-"):
            return ip
    return None


def cached_host() -> Optional[str]:
    try:
        return (STATE_DIR / "printer_host").read_text().strip() or None
    except OSError:
        return None


def cache_host(ip: str) -> None:
    try:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        (STATE_DIR / "printer_host").write_text(ip)
    except OSError:
        pass


# ---------------------------------------------------------------- agent loop

def load_config(path: Path) -> Dict[str, Any]:
    with open(path) as f:
        cfg = json.load(f)
    site = normalize_site_url(cfg.get("site"))
    token = cfg.get("token")
    if not site or not isinstance(token, str) or len(token) < 16:
        raise ValueError("config needs a https site address and the token from Equipment -> Label Printer")
    return {"site": site, "token": token.strip(), "printer_ip": cfg.get("printer_ip") or None}


class Agent:
    def __init__(self, cfg: Dict[str, Any]):
        import requests  # imported here so `selftest` works without it
        self.requests = requests
        self.cfg = cfg
        self.session = requests.Session()
        self.host: Optional[str] = cfg.get("printer_ip") or cached_host()
        self.port = DEFAULT_PORT
        self.last_status: Dict[str, Any] = {"reachable": False, "error": "not checked yet"}
        self.last_status_at = 0.0
        self.last_find_at = 0.0

    def post(self, body: Dict[str, Any]) -> Dict[str, Any]:
        r = self.session.post(
            self.cfg["site"] + "/api/label-printer",
            json=body,
            headers={"Authorization": "Bearer " + self.cfg["token"]},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        if r.status_code != 200:
            raise RuntimeError(describe_http_error(r.status_code))
        ctype = r.headers.get("content-type", "")
        if "json" not in ctype:
            raise RuntimeError("The site answered with a web page instead of data (wrong site address, or a security gateway).")
        return r.json()

    def refresh_status(self, force: bool = False) -> None:
        if not force and time.time() - self.last_status_at < 30:
            return
        self.last_status_at = time.time()
        if not self.host:
            self.last_status = {"reachable": False, "error": "printer address not known yet"}
            return
        st, err = read_status(self.host, self.port)
        if st:
            self.last_status = dict(st, reachable=True, error=None)
        elif err:
            self.last_status = {"reachable": False, "error": err}
        else:
            self.last_status = {"reachable": True, "error": "printer didn't answer the status question"}

    def ensure_host(self, server_host: Optional[str], server_port: Any) -> None:
        if isinstance(server_port, int) and 0 < server_port < 65536:
            self.port = server_port
        wanted = server_host or self.cfg.get("printer_ip")
        if wanted and wanted != self.host:
            log("Using the Brother at %s (from the back office)." % wanted)
            self.host = wanted
            self.last_status_at = 0
        if self.host or time.time() - self.last_find_at < 300:
            return
        self.last_find_at = time.time()
        log("No printer address set - looking for the Brother on this network...")
        ip = find_brother(self.port)
        if ip:
            log("Found a Brother label printer at %s." % ip)
            self.host = ip
            cache_host(ip)
            self.last_status_at = 0
        else:
            log("Couldn't find the Brother. Is it on and on the same Wi-Fi? You can type its IP in Equipment -> Label Printer.")

    def handle_job(self, job: Dict[str, Any]) -> None:
        token = job.get("token")
        title = job.get("title") or "labels"
        log("Got a job: %s (%s labels)." % (title, job.get("labels")))
        ok, note = False, ""
        try:
            data = assemble_job(job.get("parts"), job.get("blobs"))
            if not self.host:
                raise RuntimeError("The Pi doesn't know where the Brother is. Enter its IP in Equipment -> Label Printer.")
            self.refresh_status(force=True)
            st = self.last_status if self.last_status.get("mediaType") else None
            if st and st.get("errors"):
                raise RuntimeError("Brother isn't ready: " + status_text(st))
            if loaded_matches(st, job.get("media")) is False:
                m = job.get("media") or {}
                raise RuntimeError("Wrong roll: the job is for %s mm %s but the Brother has %s." % (
                    m.get("widthMm"), m.get("form"), status_text(st)))
            ok, note = send_job(self.host, self.port, data)
        except Exception as e:  # noqa: BLE001 - always report back
            ok, note = False, str(e)[:300]
        log(("Printed: " if ok else "Didn't print: ") + note)
        self.refresh_status(force=True)
        for attempt in range(5):
            try:
                self.post({"action": "done", "token": token, "ok": ok, "note": note,
                           "status": self.last_status, "agentVersion": AGENT_VERSION})
                return
            except Exception as e:  # noqa: BLE001
                log("Couldn't tell the back office the result yet (%s). Retrying." % e)
                time.sleep(backoff_for(attempt + 1))

    def run(self) -> None:
        log("Greenway label-printer agent %s starting. Site: %s" % (AGENT_VERSION, self.cfg["site"]))
        failures = 0
        while True:
            had_job = False
            try:
                self.refresh_status()
                reply = self.post({"action": "poll", "status": self.last_status, "agentVersion": AGENT_VERSION})
                printer = reply.get("printer") or {}
                self.ensure_host(printer.get("host"), printer.get("port"))
                job = reply.get("job")
                if job:
                    had_job = True
                    self.handle_job(job)
                if failures:
                    log("Back online.")
                failures = 0
            except Exception as e:  # noqa: BLE001 - never exit
                failures += 1
                log("Problem talking to the back office: %s (waiting %ds)" % (e, backoff_for(failures)))
            time.sleep(BUSY_POLL_SECONDS if had_job else backoff_for(failures))


# ---------------------------------------------------------------- commands

def cmd_status(args: argparse.Namespace) -> int:
    host = args.ip
    if not host:
        try:
            host = load_config(Path(args.config)).get("printer_ip")
        except Exception:  # noqa: BLE001
            host = None
        host = host or cached_host()
    if not host:
        print("No printer address known. Try:  greenway-label-printer find")
        return 1
    st, err = read_status(host)
    if err:
        print(err)
        return 1
    print("%s at %s: %s" % (st["model"] if st else "Printer", host, status_text(st)))
    return 0


def cmd_find(_args: argparse.Namespace) -> int:
    print("Looking for a Brother QL on this network (takes a few seconds)...")
    ip = find_brother()
    if not ip:
        print("Not found. Make sure the Brother is on and joined to the same Wi-Fi as this Pi.")
        return 1
    cache_host(ip)
    st, _ = read_status(ip)
    print("Found it at %s - %s" % (ip, status_text(st)))
    print("Tip: give it a fixed address (DHCP reservation in the router) and type it in Equipment -> Label Printer.")
    return 0


def cmd_test(args: argparse.Namespace) -> int:
    print("Use the 'Test label' button in Label Studio - it builds a test label sized to your roll and sends it through this Pi.")
    return cmd_status(args)


def cmd_run(args: argparse.Namespace) -> int:
    while True:
        try:
            cfg = load_config(Path(args.config))
            break
        except Exception as e:  # noqa: BLE001 - never exit; wait for a fixed config
            log("Can't read %s yet: %s. Re-run the installer with --token. Checking again in 60s." % (args.config, e))
            time.sleep(60)
    Agent(cfg).run()
    return 0


def selftest() -> int:
    failed = 0

    def ok(cond: bool, msg: str) -> None:
        nonlocal failed
        if not cond:
            failed += 1
            print("FAIL:", msg)

    ok(backoff_for(0) == IDLE_POLL_SECONDS and backoff_for(1) == 1 and backoff_for(99) == 30, "backoff")
    ok(normalize_site_url("https://greenwaywebsite1.vercel.app/") == "https://greenwaywebsite1.vercel.app", "site trim")
    ok(normalize_site_url("http://evil.example") is None and normalize_site_url(5) is None, "site rejects")

    raw = bytearray(32)
    raw[0], raw[1], raw[4], raw[10], raw[11], raw[17], raw[18] = 0x80, 0x20, 0x44, 62, 0x0A, 0, 0x00
    st = decode_status(bytes(raw))
    ok(st is not None and st["model"] == "QL-1110NWB" and st["mediaType"] == "continuous" and st["ok"], "decode ok")
    ok(status_text(st) == "Ready, 62 mm continuous tape loaded", "status text")
    ok(loaded_matches(st, {"form": "continuous", "widthMm": 62, "lengthMm": 0}) is True, "match 62")
    ok(loaded_matches(st, {"form": "continuous", "widthMm": 102, "lengthMm": 0}) is False, "mismatch width")
    ok(loaded_matches(st, {"form": "die-cut", "widthMm": 62, "lengthMm": 29}) is False, "mismatch form")
    ok(loaded_matches(None, {"form": "continuous"}) is None, "unknown status doesn't block")
    raw[9] = 0x10
    st2 = decode_status(bytes(raw))
    ok(st2 is not None and not st2["ok"] and "Roll cover is open" in st2["errors"], "cover open")
    ok(decode_status(b"\x00" * 32) is None and decode_status(b"") is None, "bad status")
    raw2 = bytearray(raw)
    raw2[9], raw2[11], raw2[10], raw2[17] = 0, 0x0B, 102, 152
    ok(loaded_matches(decode_status(bytes(raw2)), {"form": "die-cut", "widthMm": 102, "lengthMm": 152}) is True, "die-cut match")

    head = base64.b64encode(INVALIDATE + b"\x1b\x40").decode()
    blob = base64.b64encode(b"\x5a\x5a").decode()
    page_end = base64.b64encode(b"\x0c").decode()
    tail = base64.b64encode(b"\x1a").decode()
    job = assemble_job([head, 0, page_end, 0, tail], [blob])
    ok(job.endswith(b"\x5a\x5a\x0c\x5a\x5a\x1a"), "assemble dedup refs")

    def raises(fn: Any) -> bool:
        try:
            fn()
        except ValueError:
            return True
        return False

    ok(raises(lambda: assemble_job([head, 3, tail], [blob])), "missing blob")
    ok(raises(lambda: assemble_job([head, True, tail], [blob])), "bool part")
    ok(raises(lambda: assemble_job(["!!notb64", tail], [])), "bad base64")
    ok(raises(lambda: assemble_job([tail], [])), "not a raster job")
    ok(raises(lambda: assemble_job(None, [])), "missing parts")
    ok("token" in describe_http_error(401) and "Make token" in describe_http_error(503), "http errors")
    ok(STATUS_REQUEST.endswith(b"\x1b\x69\x53") and len(STATUS_REQUEST) == 355, "status request")

    print("selftest:", "OK" if failed == 0 else "%d FAILED" % failed)
    return 0 if failed == 0 else 1


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(prog="greenway-label-printer", description="Greenway Brother label-printer agent")
    p.add_argument("--config", default=str(DEFAULT_CONFIG_PATH))
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("run", help="poll the back office and print (what the service runs)")
    s = sub.add_parser("status", help="ask the Brother what's loaded")
    s.add_argument("--ip")
    sub.add_parser("find", help="look for the Brother on this network")
    t = sub.add_parser("test", help="how to print a test label")
    t.add_argument("--ip")
    sub.add_parser("selftest", help="offline checks (used by the installer)")
    a = p.parse_args(argv)
    if a.cmd == "selftest":
        return selftest()
    if a.cmd == "status":
        return cmd_status(a)
    if a.cmd == "find":
        return cmd_find(a)
    if a.cmd == "test":
        return cmd_test(a)
    if a.cmd == "run":
        return cmd_run(a)
    p.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
