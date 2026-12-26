"""Tiny static preview server for local development only.

Usage:
    python tools/preview.py [port]

Serves the repository root at http://localhost:3000/ with correct MIME types
for ES modules (Windows' registry sometimes makes Python's plain `http.server`
serve .js files as text/plain, which browsers reject for module scripts).

This is ONLY for previewing the static site on your computer. Hosting does not
need any server code: upload/push the site to GitHub Pages (or any static host).
"""

from __future__ import annotations

import argparse
import functools
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class PreviewHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".png": "image/png",
        ".svg": "image/svg+xml",
        ".ttf": "font/ttf",
        ".txt": "text/plain; charset=utf-8",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


class PreviewServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def make_server(port: int = 3000, bind: str = "127.0.0.1") -> PreviewServer:
    handler = functools.partial(PreviewHandler, directory=str(ROOT))
    return PreviewServer((bind, port), handler)


def main() -> None:
    parser = argparse.ArgumentParser(description="Local static preview for Absolverdle (not needed for hosting).")
    parser.add_argument("port", nargs="?", type=int, default=3000)
    parser.add_argument("--bind", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    args = parser.parse_args()

    server = make_server(args.port, args.bind)
    host, port = server.server_address[:2]
    print(f"Absolverdle local preview: http://localhost:{port}/  (Ctrl+C to stop)")
    print("Serves the static site only. Hosting is free on GitHub Pages; see README.md.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
