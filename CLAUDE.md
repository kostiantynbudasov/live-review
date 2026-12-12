@AGENTS.md

## Claude Code specifics

- Agents: `.claude/agents/builder.md`, `.claude/agents/user-tester.md`, `.claude/agents/judge.md`. Skills: `/feature-pipeline` (every behaviour change) and `/make-check` (turn a correction into a check).
- Guard rail: `.claude/hooks/one-way-door.mjs` runs before every Bash, Write, Edit and MCP call and asks a human at one-way doors. A stop is a report, not an obstacle.
- Browser pane: `.claude/launch.json` has `site` (:3000) and `review` (127.0.0.1:5173). Start both; the review app frames the site.
