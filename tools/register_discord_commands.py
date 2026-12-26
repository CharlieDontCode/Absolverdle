#!/usr/bin/env python3
"""Register the Absolverdle bot's /absolverdle slash commands with Discord.

Uses only the Python standard library (no Node/npm needed).

Environment variables:
  DISCORD_BOT_TOKEN   required — Bot token from the Developer Portal (Bot page).
  DISCORD_CLIENT_ID   optional — Application ID; defaults to the ID in config.js.
  DISCORD_GUILD_ID    optional — register instantly in one test server instead of
                      registering globally (global commands can take up to an hour
                      to appear; guild commands are instant).

Usage:
  python tools/register_discord_commands.py
  python tools/register_discord_commands.py --list
  python tools/register_discord_commands.py --guild 123456789012345678
  python tools/register_discord_commands.py --clear-guild 123456789012345678

Never commit the bot token. The GitHub Actions workflow passes it from secrets.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API_BASE = "https://discord.com/api/v10"


def client_id_from_config() -> str:
    config = (ROOT / "config.js").read_text(encoding="utf-8")
    match = re.search(r'DISCORD_CLIENT_ID\s*:\s*["\'](\d{5,25})["\']', config)
    return match.group(1) if match else ""


def build_commands() -> list[dict]:
    return [
        {
            "name": "absolverdle",
            "description": "Absolverdle Daily results setup for this server",
            "type": 1,
            "options": [
                {
                    "type": 1,
                    "name": "channel",
                    "description": "Choose this server's results channel (Manage Server)",
                    "options": [
                        {
                            "type": 7,
                            "name": "channel",
                            "description": "Where Absolverdle posts shared Daily results",
                            "required": True,
                            "channel_types": [0, 5],
                        }
                    ],
                },
                {
                    "type": 1,
                    "name": "disable",
                    "description": "Stop sharing results in this server (Manage Server)",
                },
                {
                    "type": 1,
                    "name": "status",
                    "description": "Show this server's Absolverdle results channel and today's shares",
                },
                {
                    "type": 1,
                    "name": "data-delete",
                    "description": "Delete Absolverdle results and settings stored for this server (Manage Server)",
                },
            ],
            "dm_permission": False,
            "default_member_permissions": None,
        }
    ]


def request_json(method: str, url: str, token: str, body=None):
    headers = {
        "Authorization": f"Bot {token}",
        "User-Agent": "AbsolverdleBotCommandRegistrar/1.0 (https://github.com/CharlieDontCode/Absolverdle)",
    }
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8", "replace")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", "replace")
        raise SystemExit(f"Discord API error {err.code} for {method} {url}: {detail}") from err
    except urllib.error.URLError as err:
        raise SystemExit(f"Could not reach Discord: {err.reason}") from err


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Register Absolverdle's /absolverdle slash commands.")
    parser.add_argument("--guild", default=os.environ.get("DISCORD_GUILD_ID", "").strip(), help="Register in this guild ID (instant) instead of globally.")
    parser.add_argument("--client-id", default=os.environ.get("DISCORD_CLIENT_ID", "").strip(), help="Discord Application ID (defaults to config.js).")
    parser.add_argument("--clear-guild", metavar="GUILD_ID", default="", help="Delete all guild-specific commands for this guild ID.")
    parser.add_argument("--list", action="store_true", help="List currently registered commands and exit.")
    parser.add_argument("--dry-run", action="store_true", help="Print the command payload without calling Discord.")
    args = parser.parse_args(argv)

    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    client_id = args.client_id or client_id_from_config()
    if not re.fullmatch(r"\d{5,25}", client_id or ""):
        raise SystemExit("Missing/invalid Application ID. Set DISCORD_CLIENT_ID or pass --client-id.")
    if args.dry_run:
        print(json.dumps(build_commands(), indent=2))
        return 0
    if not token:
        raise SystemExit("DISCORD_BOT_TOKEN is required (set it in the environment; never commit it).")

    if args.clear_guild:
        guild = args.clear_guild.strip()
        result = request_json("PUT", f"{API_BASE}/applications/{client_id}/guilds/{guild}/commands", token, [])
        print(f"Cleared guild commands for guild {guild}. Remaining: {len(result or [])}")
        return 0

    base = f"{API_BASE}/applications/{client_id}"
    scope = "global"
    if args.guild:
        base += f"/guilds/{args.guild.strip()}"
        scope = f"guild {args.guild.strip()}"
    url = f"{base}/commands"

    if args.list:
        commands = request_json("GET", url, token) or []
        for cmd in commands:
            print(f"/{cmd.get('name')} (id {cmd.get('id')})")
        if not commands:
            print(f"No {scope} commands are registered yet.")
        return 0

    payload = request_json("PUT", url, token, build_commands())
    print(f"Registered {len(payload or [])} {scope} command(s) for application {client_id}:")
    for cmd in payload or []:
        print(f"  /{cmd.get('name')} — {cmd.get('description', '')}")
    if not args.guild:
        print("Global commands can take up to an hour to appear in Discord; pass --guild <id> for instant testing in one server.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
