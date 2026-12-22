"""Tiny local off-switch for the helper. Listens ONLY on 127.0.0.1 (your own PC), answers
/ping and /stop. /stop ends the helper and removes it from login startup."""
import os, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
PORT = 47831
AUTOSTART = [os.path.expanduser("~/.config/autostart/truehapticx.desktop"),                 # Linux
             os.path.expanduser("~/Library/LaunchAgents/com.truehapticx.helper.plist"),         # macOS
             os.path.join(os.environ.get("APPDATA", "/nonexistent"), "Microsoft/Windows/Start Menu/Programs/Startup/truehapticx.vbs")]  # Windows

class H(BaseHTTPRequestHandler):
    def _ok(self, body=b"ok"):
        self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self): self._ok(b"")
    def do_GET(self):
        if self.path.startswith("/stop"):
            self._ok(b"stopped")
            for p in AUTOSTART:
                try: os.remove(p)
                except OSError: pass
            threading.Timer(0.2, lambda: os._exit(0)).start()
        elif self.path.startswith("/ping"): self._ok()
        else: self.send_error(404)
    def log_message(self, *a): pass

def start():
    try: srv = HTTPServer(("127.0.0.1", PORT), H)
    except OSError: return          # port busy: another helper already runs
    threading.Thread(target=srv.serve_forever, daemon=True).start()
