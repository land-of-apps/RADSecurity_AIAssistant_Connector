# How this example was set up and recorded

Everything ran in Docker. Run every command below from the project folder. The tests talk only to small mock servers on
127.0.0.1 (no real vendor account, service or data), so `--network host` is safe.

## 1. Build the recording image (once)

From the project folder:

```sh
docker build -f appmap-analysis/setup/Dockerfile.node -t appmap-lab-node22 appmap-analysis/setup
```

## 2. Install the project in the container

```sh
./appmap-analysis/setup/run-node.sh . "npm ci && npm run build"
```

## 3. Record

```sh
./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test test/appmap-scenarios.test.mjs"
```

AppMap writes one recording per test under `tmp/appmap/`. The installs live in `.venvs/`
(Python) or `node_modules/` (Node); neither needs committing. Versions used:
appmap-node 2.27.1, AppMap CLI 3.206.0, Node 22.

The scenario tests written for this analysis are in `test/appmap-scenarios.test.mjs`. Every test asserts what a caller
should see, so a failing test is a finding.

## 4. Before and after the fix

- `main` (or the upstream default branch) is the code as published.
- `appmap-fix` adds the fixes and the tests that prove them. Record on each branch to compare.

## 5. Diagrams and video

- `fix-diagrams/*.notes.json` are the notes fed to the appmap-diagram skill's `render.mjs`
  (`--appmap <recording> --notes <notes.json> --png`). The `.png` and `.html` next to them are
  the output. The finding diagrams are in `showcase/rad-mcp-findings/interactive/`.
- `showcase/` holds the Showcase Studio sources for the 4:3 video and the TikTok cut. Copy both
  folders into a Showcase Studio library and open them to edit or re-export. The voiceover is
  Kokoro (warm American female voice), already rendered into `assets/*-voiceover.mp3`.
- `videos/` holds the exported MP4s.
