# Hermes Codex OAuth Integration Historical Plan

## Status

This plan is historical. It originally described adding Hermes CLI as the AI provider while using Codex OAuth on the icenux server. The current implementation has moved past that design.

Both providers were later removed. Since 2026-12-29 the bot uses Claude only to translate X posts; the admin DM chat and the `!클로드`, `!코덱스`, and `!헤르메스` commands no longer exist. The Codex implementation below is retained as a historical reference.

Implementation before the Claude migration:

- `discord.js` remains the only Discord gateway.
- `AI_PROVIDER=codex` is the operating default on the Mac mini.
- `CodexProvider` starts `codex app-server` as a long-running child process and talks to it over stdio JSON-RPC.
- Admin DM natural-language messages use Codex app-server thread/turn flow.
- `!코덱스` is the primary admin AI control command.
- `!헤르메스` remains only as a Codex control compatibility alias.
- GeekNews AI summary and translation use Codex only.
- Hermes gateway is not used. `HermesProvider` remains only as legacy compatibility code.

## Current Operating Reference

Use these documents for current behavior:

- `README.md`
- `documents/claude-api-provider.md`
- `documents/ai-guidelines.md`
- `documents/mac-mini-deployment.md`

## Historical icenux Server Defaults

The former icenux `.env` shape was:

```text
AI_PROVIDER=codex
CODEX_BIN=/home/icenux/.local/bin/codex
CODEX_MODEL=
CODEX_WORKDIR=/home/icenux/projects/discord-bot
CODEX_TIMEOUT_MS=1800000
CODEX_SANDBOX=read-only
CODEX_APPROVAL_POLICY=never
CODEX_ADMIN_SEARCH=true
CODEX_ADMIN_SANDBOX=read-only
CODEX_ADMIN_APPROVAL_POLICY=
```

`~/.codex/auth.json` is treated as a secret and must not be printed in logs, commits, issues, PRs, or Discord messages.

## Historical Verification

Local verification:

```bash
npm test -- --runInBand
npm run type-check
npm run build
```

The former icenux server verification used:

```bash
ssh icenux-external 'export PATH="$HOME/.local/npm-global/bin:$HOME/.local/bin:$PATH"; codex --version'
ssh icenux-external 'test -f "${CODEX_HOME:-$HOME/.codex}/auth.json" && echo "codex auth file exists"'
ssh icenux-external 'export PATH="$HOME/.local/npm-global/bin:$HOME/.local/bin:$PATH"; pm2 status discord-bot --no-color'
```

Current OCI deployment and verification steps are in `documents/mac-mini-deployment.md`.

## Legacy Notes

The original Hermes work introduced these boundaries for the admin AI, which has since been removed:

- The bot owns Discord input validation and final response delivery.
- AI providers do not receive Discord write, delete, or channel-management tools.
- Risky operations such as deletion, reset, overwrite, permission changes, mass messaging, and service interruption require explicit user confirmation.
- Sensitive values must be reported only by presence or key name, never by value.

The old Hermes-specific steps, smoke commands, and implementation snippets are superseded by the Codex app-server provider.
