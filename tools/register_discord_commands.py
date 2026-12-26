#!/usr/bin/env python3
"""Register Absolverdle's /absolverdle slash commands with Discord.

Usage:
  DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py
  DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py --guild 123456789012345678
  python tools/register_discord_commands.py --dry-run

Environment variables:
  DISCORD_BOT_TOKEN  Bot token from the Discord Developer Portal (Bot page).
  DISCORD_CLIENT_ID  Optional Application ID; falls back to config.js.
  DISCORD_GUILD_ID   Optional server ID for instant guild-scoped registration.

The bot token is never stored by this script. In GitHub Actions the token comes
from repository secrets; locally export it for this command only.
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
ID_RE = re.compile(r"^\d{5,25}$")


def github_error(message: str) -> str:
    """Format a message as a GitHub Actions annotation (also readable locally)."""
    return f"::error title=Absolverdle slash command registration::{message}"


def fail(message: str) -> None:
    print(github_error(message), flush=True)
    raise SystemExit(1)


def client_id_from_config() -> str:
    config = ROOT / "config.js"
    if not config.exists():
        return ""
    match = re.search(
        r'DISCORD_CLIENT_ID\s*:\s*["\'](\d{5,25})["\']',
        config.read_text(encoding="utf-8"),
    )
    return match.group(1) if match else ""


def normalize_bot_token(raw: str) -> str:
    """Accept a raw token, trimmed token, or an accidental 'Bot <token>' paste."""
    token = str(raw or "").strip().strip('"').strip("'")
    return re.sub(r"(?i)^bot\s+", "", token).strip()


def build_commands() -> list[dict]:
    return [
        {
            "name": "absolverdle",
            "description": "Absolverdle server results setup",
            "dm_permission": False,
            "options": [
                {
                    "type": 1,
                    "name": "channel",
                    "description": "Pick this server's Absolverdle results channel (Manage Server only)",
                    "options": [
                        {
                            "type": 7,
                            "name": "channel",
                            "description": "Text or announcement channel for shared Daily results",
                            "required": True,
                            "channel_types": [0, 5],
                        }
                    ],
                },
                {
                    "type": 1,
                    "name": "disable",
                    "description": "Stop Absolverdle from posting in this server (Manage Server only)",
                },
                {
                    "type": 1,
                    "name": "status",
                    "description": "Show this server's Absolverdle results channel and today's shares",
                },
                {
                    "type": 1,
                    "name": "data-delete",
                    "description": "Delete this server's stored Absolverdle results and settings (Manage Server only)",
                },
            ],
        }
    ]


def request_json(method: str, url: str, token: str, payload: object | None = None) -> object:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bot {token}",
            "Content-Type": "application/json",
            "User-Agent": "Absolverdle-command-registrar/1.0",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", "replace")
        detail = raw
        try:
            parsed = json.loads(raw)
            detail = parsed.get("message") or raw
            if parsed.get("errors"):
                detail = f"{detail} {json.dumps(parsed['errors'])}"
        except Exception:
            pass
        hint = ""
        if err.code == 401:
            hint = (
                " Check that the DISCORD_BOT_TOKEN secret is the current Bot token from the Discord "
                "Developer Portal (Bot -> Reset Token), with no quotes or extra text."
            )
        elif err.code == 403:
            hint = " Check that the bot belongs to this application and DISCORD_CLIENT_ID matches it."
        fail(f"Discord API error {err.code} for {method} {url}: {detail}.{hint}")
        raise AssertionError("unreachable")
    except urllib.error.URLError as err:
        fail(f"Could not reach Discord to register slash commands: {err.reason}")
        raise AssertionError("unreachable")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Register Absolverdle's /absolverdle slash commands.")
    parser.add_argument("--guild", default=os.environ.get("DISCORD_GUILD_ID", "").strip(), help="Optional Discord server ID for instant guild commands.")
    parser.add_argument("--client-id", default=os.environ.get("DISCORD_CLIENT_ID", "").strip(), help="Discord Application ID (defaults to DISCORD_CLIENT_ID or config.js).")
    parser.add_argument("--clear-guild", action="store_true", help="Clear commands for --guild (requires --guild).")
    parser.add_argument("--list", action="store_true", help="List currently registered commands instead of replacing them.")
    parser.add_argument("--dry-run", action="store_true", help="Print the command payload without calling Discord.")
    args = parser.parse_args(argv)

    commands = build_commands()
    if args.dry_run:
        print(json.dumps(commands, indent=2))
        return 0

    raw_client_id = args.client_id.strip()
    client_id = raw_client_id if ID_RE.match(raw_client_id) else client_id_from_config()
    if not client_id:
        fail("Could not determine the Discord Application ID. Set DISCORD_CLIENT_ID or pass --client-id.")

    token = normalize_bot_token(os.environ.get("DISCORD_BOT_TOKEN", ""))
    if not token:
        fail(
            "DISCORD_BOT_TOKEN is not set. Add the bot token as the GitHub Actions secret "
            "DISCORD_BOT_TOKEN (Settings -> Secrets and variables -> Actions) and run the workflow again."
        )

    guild = (args.guild or "").strip()
    if guild and not ID_RE.match(guild):
        fail(
            f"DISCORD_GUILD_ID / --guild must be a numeric Discord server ID (got {guild!r}). "
            "Remove the optional DISCORD_GUILD_ID secret to register global commands instead."
        )

    base = f"{API_BASE}/applications/{client_id}"
    if args.clear_guild:
        if not guild:
            fail("--clear-guild needs --guild <server-id> or DISCORD_GUILD_ID.")
        request_json("PUT", f"{base}/guilds/{guild}/commands", token, [])
        print(f"Cleared guild commands for server {guild}.")
        return 0

    scope = f"{base}/guilds/{guild}/commands" if guild else f"{base}/commands"
    if args.list:
        existing = request_json("GET", scope, token)
        names = [f"/{c.get('name', '?')}" for c in existing] if isinstance(existing, list) else []
        print(f"Registered commands for {'server ' + guild if guild else 'global'}: {', '.join(names) or '(none)'}")
        return 0

    registered = request_json("PUT", scope, token, commands)
    names = [f"/{c.get('name', '?')}" for c in registered if isinstance(c, dict)] if isinstance(registered, list) else []
    destination = f"server {guild}" if guild else "globally"
    print(f"Registered {len(names)} command(s) {destination}: {', '.join(names) or '/absolverdle'}")
    if not guild:
        print(
            "Global commands can take up to an hour to appear in Discord. "
            "Set the optional DISCORD_GUILD_ID secret to register instantly in your test server."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
