# AppMap analysis: RAD Security MCP server

Start here. This folder holds everything behind the review of this project: the findings,
the fixes, the recordings, how they were made, and the videos.

| What | Where |
| --- | --- |
| The findings, in plain English | `REPORT.md` |
| The fixes, with a risk analysis for each | `FIXES.md` (code is on the `appmap-fix` branch) |
| What a second, fresh run found | `FRESH-RUN.md` |
| How to set up and record it yourself | `setup/SETUP.md` |
| Steps to replicate each finding: its test, the command, the recording, what to look for | `STEPS-TO-REPLICATE.md` |
| The recordings behind each finding (before the fix) | `evidence/` |
| The same scenarios after the fix | `fix-evidence/` |
| The fresh-run recordings | `fresh-evidence/` |
| Every recording from the last runs, not just the curated ones | `traces/` |
| Each fix: before graph, code change, after graph | `before-after/BEFORE-AFTER.md` |
| Diagrams for each fix (PNG, HTML, and the notes that drew them) | `fix-diagrams/` |
| The videos: 4:3 and TikTok | `videos/` |
| The Showcase Studio sources for both videos | `showcase/` |

Recordings are AppMap JSON. Open them in the AppMap extension for VS Code or JetBrains, or
read them with the AppMap CLI.

Nothing here was shared with the project's maintainers. The repository is private.

## Review, 25 Nov 2026

- `RUNTIME-REVIEW.md`: rerun results against the current upstream code. It covers how each finding was detected at runtime, coverage against IAST / RASP / DAST and runtime-reliability classes (including the gaps that were not tested), an exploitability confidence for each issue, and questions for review.
- `static-scan/`: Semgrep (and, for Python, Bandit) output on the published code, used for "why a static scan missed it".
- Disclosure draft for the company: `DISCLOSURE-DRAFT.md` (not sent).
