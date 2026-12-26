#!/usr/bin/env python3
"""Register the /absolverdle slash command with Discord.

The Absolverdle Activity automatically owns an Entry Point ("Launch") command.
Discord rejects bulk command overwrites that drop that Entry Point command, so
this script syncs only our own /absolverdle command:

  * GET the existing command list in the scope (global or one guild)
  * PATCH our command by id when it already exists, otherwise POST it
  * never touch other commands (the Activity Entry Point stays intact)

Usage:
    DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py --guild 123...
    DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py
    python tools/register_discord_commands.py --dry-run
    DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py --list
    DISCORD_BOT_TOKEN=... python tools/register_discord_commands.py --clear-guild 123...

DISCORD_CLIENT_ID, DISCORD_GUILD_ID and DISCORD_BOT_TOKEN can be passed as
environment variables instead of flags; the client ID falls back to config.js.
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
COMMAND_NAME = "absolverdle"
API_BASE = os.environ.get("DISCORD_API_BASE", "https://discord.com/api/v10").rstrip("/")
ID_RE = re.compile(r"^\d{5,25}$")


def fail(message: str) -> None:
    """Print a GitHub Actions error annotation (when run in CI) and exit 1."""
    print(f"::error title=Absolverdle slash command registration::{message}", file=sys.stderr)
    raise SystemExit(1)


def client_id_from_config() -> str:
    config = ROOT / "config.js"
    if not config.exists():
        return ""
    match = re.search(r'DISCORD_CLIENT_ID\s*:\s*["\'](\d{5,25})["\']', config.read_text(encoding="utf-8"))
    return match.group(1) if match else ""


def normalize_token(raw: str) -> str:
    """Trim whitespace/quotes and an optional ``Bot `` prefix copied by mistake."""
    token = str(raw or "").strip().strip('"').strip("'").strip()
    token = re.sub(r"(?i)^bot\s+", "", token).strip()
    return token


def build_commands() -> list[dict]:
    """The single /absolverdle command with its admin subcommands."""
    return [
        {
            "name": COMMAND_NAME,
            "description": "Set up Absolverdle Daily results for this server",
            "dm_permission": False,
            "options": [
                {
                    "type": 1,
                    "name": "channel",
                    "description": "Choose the channel where shared Daily results are posted",
                    "options": [
                        {
                            "type": 7,
                            "name": "channel",
                            "description": "Results channel (regular text or announcement channel)",
                            "required": True,
                            "channel_types": [0, 5],
                        }
                    ],
                },
                {
                    "type": 1,
                    "name": "disable",
                    "description": "Stop Absolverdle from posting shared results in this server",
                },
                {
                    "type": 1,
                    "name": "status",
                    "description": "Show this server's Absolverdle results channel and today's shares",
                },
                {
                    "type": 1,
                    "name": "data-delete",
                    "description": "Delete this server's Absolverdle results and settings",
                },
            ],
        }
    ]


def request_json(method: str, url: str, token: str, payload: dict | list | None = None):
    data = None
    headers = {
        "Authorization": f"Bot {token}",
        "Accept": "application/json",
        "User-Agent": "Absolverdle-Command-Registrar/1.0",
    }
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8", "replace")
            return json.loads(raw) if raw.strip() else None
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", "replace")
        try:
            parsed = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            parsed = None
        detail = ""
        if isinstance(parsed, dict):
            parts = []
            if parsed.get("message"):
                parts.append(str(parsed["message"]))
            if parsed.get("errors"):
                parts.append(json.dumps(parsed["errors"], ensure_ascii=False))
            detail = " ".join(parts)
        elif raw.strip():
            detail = raw.strip()[:600]
        if not detail:
            detail = str(err.reason)
        hint = ""
        if err.code in (401, 403):
            hint = (
                " Check that the DISCORD_BOT_TOKEN secret is the raw Bot token from the Developer Portal"
                " (Bot -> Reset Token), not the Application/Client ID or Public Key."
            )
        fail(f"Discord API error {err.code} for {method} {url}: {detail.rstrip('.')}.{hint}")
    except urllib.error.URLError as err:
        fail(f"Could not reach Discord ({method} {url}): {err.reason}")


def find_our_command(commands) -> dict | None:
    if not isinstance(commands, list):
        return None
    for command in commands:
        if isinstance(command, dict) and str(command.get("name", "")).lower() == COMMAND_NAME:
            return command
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Register /absolverdle commands without touching the Activity Entry Point command."
    )
    parser.add_argument("--guild", default=os.environ.get("DISCORD_GUILD_ID", "").strip(),
                        help="Optional guild ID for instant registration (otherwise global).")
    parser.add_argument("--client-id", default=os.environ.get("DISCORD_CLIENT_ID", "").strip(),
                        help="Discord Application ID (defaults to env or config.js).")
    parser.add_argument("--clear-guild", default="", metavar="GUILD_ID",
                        help="Delete only Absolverdle's commands from this guild.")
    parser.add_argument("--list", action="store_true", help="List existing commands in the target scope.")
    parser.add_argument("--dry-run", action="store_true", help="Print the command payload without calling Discord.")
    args = parser.parse_args(argv)

    commands_payload = build_commands()
    if args.dry_run:
        print(json.dumps(commands_payload, indent=2, ensure_ascii=False))
        return 0

    client_id = (args.client_id or client_id_from_config()).strip()
    if not ID_RE.match(client_id):
        fail(f"Could not determine a numeric Discord Application ID (got {client_id!r}). Pass --client-id or set DISCORD_CLIENT_ID.")

    token = normalize_token(os.environ.get("DISCORD_BOT_TOKEN", ""))
    if not token:
        fail(
            "DISCORD_BOT_TOKEN is missing. Add the raw Bot token from the Discord Developer Portal"
            " as a GitHub Actions secret or environment variable (never commit it)."
        )

    base = f"{API_BASE}/applications/{client_id}"

    if args.clear_guild:
        guild = args.clear_guild.strip()
        if not ID_RE.match(guild):
            fail(f"--clear-guild must be a numeric Discord server ID, got {guild!r}.")
        scope = f"{base}/guilds/{guild}/commands"
        existing = request_json("GET", scope, token) or []
        ours = [c for c in existing if isinstance(c, dict) and str(c.get("name", "")).lower() == COMMAND_NAME]
        if not ours:
            print(f"No /{COMMAND_NAME} command is registered in guild {guild}; nothing to clear.")
            return 0
        for command in ours:
            request_json("DELETE", f"{scope}/{command['id']}", token)
        print(f"Deleted /{COMMAND_NAME} from guild {guild}; other commands were not touched.")
        return 0

    guild = args.guild.strip()
    if guild and not ID_RE.match(guild):
        fail(f"DISCORD_GUILD_ID/--guild must be a numeric Discord server ID, got {guild!r}.")
    scope = f"{base}/guilds/{guild}/commands" if guild else f"{base}/commands"

    if args.list:
        existing = request_json("GET", scope, token) or []
        rows = [
            {"name": c.get("name"), "id": c.get("id"), "type": c.get("type")}
            for c in existing
            if isinstance(c, dict)
        ]
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return 0

    payload = commands_payload[0]
    existing = request_json("GET", scope, token) or []
    ours = find_our_command(existing)
    if ours:
        result = request_json("PATCH", f"{scope}/{ours['id']}", token, payload)
        action = "Updated"
    else:
        result = request_json("POST", scope, token, payload)
        action = "Registered"

    result = result if isinstance(result, dict) else {}
    command_id = result.get("id") or (ours or {}).get("id") or "?"
    target = f"guild {guild}" if guild else "globally"
    print(f"{action} /{COMMAND_NAME} {target} (id {command_id}). Existing commands (including the Activity Entry Point) were left untouched.")
    if guild:
        print("Guild commands are available immediately in that server.")
    else:
        print("Global commands can take up to an hour to appear in Discord; set DISCORD_GUILD_ID to test instantly in one server.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
