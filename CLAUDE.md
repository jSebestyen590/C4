# C4

See `README.md` for the architecture and setup.

## Dokumentation (`docs/`)

Die Feature-Dokumentation liegt in `docs/` (Einstieg: `docs/README.md`, auf Deutsch). **Lies vor dem
Planen oder Umsetzen eines Features die passende Seite dort** (z. B. `docs/members.md` für alles rund
um Mitglieder, Profile, Rechte oder Kontaktkanäle), damit die Änderung zum Bestehenden passt. Jede
Seite beginnt mit einem kurzen `## Überblick` samt Abschnittsliste: Lies zuerst nur den, dann gezielt
die Abschnitte, die du brauchst (`grep -n '^## '` liefert die Zeilen), nicht die ganze Seite. Wenn du
ein Feature anlegst oder änderst, aktualisiere dessen Seite im selben Change. Für neue Feature-Bereiche
legst du eine neue Seite samt Zeile in `docs/README.md` an. Halte sie kurz und sachlich.

Vor neuer oder geänderter UI liest du `docs/ui-bausteine.md` und prüfst, ob es den Baustein oder das Verhalten schon gibt,
auch in einem anderen Feature. Neue oder allgemein nutzbar gemachte Bausteine trägst du dort im selben Change ein.

Vor einem Review oder Refactoring liest du `docs/refactoring.md`: Dort steht, was bereits geprüft und
behoben ist und was offen bleibt. Erledigte Punkte trägst du dort aus.

## Models and token usage

The main chat (Opus) plans, decides and reviews; it re-reads its whole context on every step, so
keep hands-on work out of it:

Use the project's dedicated Sonnet agents (`.claude/agents/`), not `general-purpose` or `Explore`:
they only carry the tools they need, so each call starts with a much smaller context.

| Agent           | For                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `explorer`      | code search over more than a couple of files (instead of many `grep`/`sed -n` in the main chat)                                      |
| `implementer`   | implementing an approved plan; the main chat reviews the diff and sends corrections back via `SendMessage` instead of editing itself |
| `tester`        | unit/integration tests, type checks, lint, builds, Playwright E2E (`pnpm e2e`), waiting for a dev deploy                             |
| `browser-check` | browser checks in the preview or on dev.c4-leipzig.de (visual judgements, new flows without a Playwright spec)                       |

- The main chat doesn't run tests, take screenshots or read page trees itself; agents report a
  short result.
- When `explorer` ran first, put its findings (files, patterns, line ranges) into the `implementer`
  prompt so it doesn't explore the same area again.
- `implementer` doesn't run browser checks: after it finishes, a `tester` runs `pnpm e2e` (layout
  checks, existing specs), then a fresh `browser-check` covers only visual judgements and new flows
  without a spec, with the routes/pages to check named in its prompt.
- Split larger browser checks into one `browser-check` per page or flow (e.g. "create Kasse",
  "count at event on phone", "Abrechnung"), run one after another, not in parallel (they share the
  browser pane). An agent's context, screenshots included, is gone when it finishes; one agent for
  everything carries all of it to the end. After a fix, re-check only the affected page or flow.
- Plan and implementation of a larger feature (roughly 50+ expected implementation steps) run in
  separate sessions: after `/plan` the plan is written to `docs/plans/<feature>.md` completely
  (files, decisions, answers to open questions, docs page to update), and a new session implements
  it from that file. The planning context (docs, code, Q&A) would otherwise be re-read on every
  implementation step. Small features stay in the planning session. This applies even when the
  prompt says "plan and implement": write the plan file, then propose a new session for the
  implementation instead of starting it here (Scheibe 5 in one session: ~180k average main context,
  separately planned Scheibe 8: ~145k at twice the size). Once the user approves the plan, start the
  implementation session directly (`start_session` with `initiation: "user_asked"`, context `fresh`,
  brief pointing to the plan file and branch), not as a proposal card: cards don't reach the user over
  Remote Control.
- Dev feedback rounds run in a fresh session each: when a round is done (fixed, pushed, deployed),
  end with the `- [ ]` checklist of open and re-test points and propose a new session that starts
  from that checklist and the PR/branch. Long multi-day feedback sessions grew to 200k+ average main
  context and were the most expensive sessions by far (150M+ each).
- This starts with the first feedback round: when the implementation session of a larger feature is
  done, it adds a section `## Stand der Umsetzung` to `docs/plans/<feature>.md` (key files per area,
  deviations from the plan, known open points, branch/PR/deploy state), commits and pushes it, and
  proposes a fresh session "Feedback <feature>" (context `fresh`, not `fork`; `use_worktree: false`,
  same worktree and branch) whose brief points to that plan file, the branch and the PR. The user
  starts it after testing on dev and gives the feedback there. Each feedback round updates that
  section. Small features stay in one session.
- Split the implementation of a larger plan into phases (e.g. shared types + API/DB, web, docs) and
  start a fresh `implementer` per phase with only its part of the plan plus the files the previous
  phases touched. One agent for everything grows its context to 400k+ and re-reads it on every
  step. Corrections to a phase still go to that phase's agent via `SendMessage`.
- When reviewing an `implementer` diff, start with `git diff --stat` and read only the relevant
  hunks, not the whole diff.
- Command output stays short: tests and builds via `| tail -40` or filtered to errors; files are read
  in excerpts (`offset`/`limit`), not whole.
- Don't poll PR CI (`ci.yml` checks) with `gh run watch`/`gh run view`; bind the PR to the session
  and let the app's CI monitor / Auto-fix report failures.
- Deploys to dev (`gh workflow run deploy.yml --ref <branch> -f env=dev`) aren't covered by the CI
  monitor, so waiting for them is allowed, but only in a `tester` agent: get the run id with
  `gh run list --workflow deploy.yml --limit 1`, then a single blocking
  `gh run watch <id> --exit-status >/dev/null` (no polling loops), then run the browser check. A
  green run already includes the workflow's `/api/health` smoke test.

## Testing on dev

- **Default: test locally against dev resources, without a deploy.** `pnpm dev:env` (once per worktree,
  writes `packages/api/.env.local` and `config.json` from dev), then start `api` and `web` from
  `.claude/launch.json` via `preview_start` in the main chat, and run `tester` with
  `E2E_BASE_URL=http://localhost:5173/app/`. Never run `pnpm db:migrate` with that setup (it migrates
  the shared dev database).
- Other sessions may run their own local stack at the same time: if port 5173 or 3000 is taken
  (`lsof -i :5173 -i :3000`), start the first free slot `dev-1` ... `dev-9` from `.claude/launch.json`
  (web 5173+n, API 3000+n) and pass `E2E_BASE_URL=http://localhost:<web port>/app/` to `tester`.
  Don't edit files while an E2E run is going (Vite/tsx restart and the run fails).
- **When a change is done and tested locally: always commit, push and open a PR** (no need to ask), then
  **deploy the branch to dev** so the user can test it there. Only one branch may be on dev at a time
  (migrations, secrets and infra are shared by dev and every local stack). Before deploying, check
  `gh run list --workflow deploy.yml --limit 5`: deploy only if the latest dev deploy is `main` (or your
  own branch); if it is another branch, another session is using dev, so ask the user first. After
  testing, merging to `main` redeploys dev from `main` (not for merges that only touch `docs/` or `*.md`).
- Deploy with `gh workflow run deploy.yml --ref <branch> -f env=dev` (a push to `main` deploys dev
  automatically, tags `v*` deploy prod after the repo owner approves it in the `prod` environment).
  Commit and push first; the workflow deploys the pushed ref.
- Browser checks run locally or on https://dev.c4-leipzig.de/app/ (`browser-check` agent). Log in through
  the dev Cognito Managed Login with the admin test account `Testuser2`; for flows with several members there are
  `Testuser3` ... `Testuser5` with the same password. The password is in the user's memory
  (`reference_dev_testuser.md`), never put it into the repo or chat. E2E specs use them via `alsBenutzer`
  (`docs/e2e.md`).

## E2E tests (Playwright)

See `docs/e2e.md`. Package `packages/e2e`, runs against dev or the local stack
(`E2E_BASE_URL=http://localhost:5173/app/`), not in CI.

- `packages/e2e/.env.e2e` is gitignored, so it is missing in a new worktree. If it is missing, the main chat
  creates it itself (`E2E_USER=Testuser2`, `E2E_PASSWORD=` taken from the user's memory
  `reference_dev_testuser.md` via a shell command, without printing the password) before starting `tester`.

- Layout checks (no horizontal scroll, touch targets, input font size, console errors) run via `pnpm e2e` in a
  `tester` agent, not via `browser-check`. A new route needs an entry in `packages/e2e/routen.ts` (plus
  `setup/idQuellen.ts` if it has a param).
- Flow specs are written only once a feature is stable, not during implementation or feedback (behaviour still
  changes there, and every change would have to be made in the spec too). Until then flows live as text:
  1. Implementation: every `browser-check` that walks a new flow returns a `Prüfablauf` (format in its agent
     definition). The main chat copies it unchanged into `## Prüfabläufe` of `docs/plans/<feature>.md` (small
     features without a plan file: `docs/plans/<feature>-pruefablaeufe.md`).
  2. Feedback rounds: when behaviour changes, edit the affected lines of the Prüfablauf in the same change. The
     re-test checklist names the affected Prüfabläufe.
  3. Last feedback round (nothing open, before the merge): one `implementer` gets only `## Prüfabläufe`,
     `docs/e2e.md` (section "Flow-Specs") and the existing helpers, writes specs for the flows marked `Spec: ja`
     and runs them itself against the local stack. It debugs failures from Playwright's output and
     `error-context.md`, not in the browser pane. Mark converted flows `Spec: <file>`.
  4. Merge gate: before merging (or enabling auto-merge on) a feature PR, run
     `grep -rn 'Spec: ja' docs/plans/`. If a flow of this feature is still `Spec: ja`, do step 3 first, in the same PR.
     Whether a round is the last one is often only clear at merge time, so this check runs at every merge.
  - Once a flow has a spec, a change to that flow updates the spec in the same change, and `pnpm e2e` replaces the
    `browser-check` for it.
  - Every flow that changes data gets `Spec: ja` (Finanzen paths first). `Spec: nein` only for read-only flows
    (covered by the layout smoke test) or when a spec is technically not feasible; every `nein` carries its reason
    in parentheses. A not-feasible `nein` is also listed in `docs/e2e.md` ("Grenzen", "Flows ohne Spec") in the same
    change, so the gaps stay visible. The main chat checks the `ja`/`nein` when copying a Prüfablauf and corrects
    it if it doesn't follow this rule. Test data uses the prefix `E2E`.

## UI: mobile first (important)

The app is used **mainly on cellphones**, and only sometimes on tablets or desktops. Every new page
and component must be designed and built **mobile first**:

- Start from the phone layout (~375px wide) and add `sm`/`md`/`lg` overrides for larger screens.
  With Mantine, put the phone value in `base`, e.g. `<SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>`.
  Never design for desktop and "shrink" it afterwards.
- Verify every new page at phone width (e.g. 375x812) before calling it done; check tablet and
  desktop afterwards.
- Use Mantine components (`@mantine/core`) and the theme in `packages/web/src/theme.ts`; don't hand-roll
  styles with fixed pixel widths. No horizontal scrolling of the page.
- Inputs side by side in one row always sit at the same height, aligned to the tallest (wrapped) label: align the
  row at the bottom (`Group align="flex-end"`, `Grid align="end"`, `SimpleGrid` with `alignItems: 'end'`).
- Touch targets must be at least 42px, the Mantine `md` input height (keep Mantine size `md`+ for inputs and buttons). Input font
  size must stay >= 16px, otherwise iOS Safari zooms in on focus.
- For numbers use `ZahlFeld` (`packages/web/src/ZahlFeld.tsx`) instead of Mantine's `NumberInput`: big
  -/+ buttons that don't open the phone keyboard.
- Wide data (tables) must not be rendered as a plain `<table>` on phones: use stacked cards/lists
  below `sm`, or a horizontally scrollable container as a last resort.
- Navigation lives in `AppLayout` (burger menu on mobile, sidebar from `md`); add new routes there.
- Use `100dvh` instead of `100vh`; respect safe-area insets for fixed headers/footers.

### Exception: Finanzen work pages are desktop first

The pages the Finanzer:in works on (journal, bookings, Kontenplan, Belege entry, Buch-Abrechnung,
Kassenabrechnung, bank matching, invoices, reports) are used mainly on a desktop, a lot, and errors
there are costly. Design them **desktop first** and optimise for fast, safe data entry; the rules are
in `docs/plans/finanzen.md` ("Bedienung"). They must still work on a phone (no horizontal page
scroll), but the phone layout is secondary. Finance pages for all members (own Buch page, Rangliste,
Kassenzählung at an event, submitting a Beleg photo) stay mobile first.

## Build warnings

Bundle size is not a concern. Ignore Vite's "Some chunks are larger than 500 kB" warning; don't
add code-splitting or chunk-size tweaks to silence it.

## Language: German

The whole application is **in German**: all UI texts, labels, buttons, validation and error
messages, and `<html lang="de">`. Use the informal "du" form. Every new text must be German from the
start; don't add English user-facing strings.

**Communication is always in German**: replies to the user, plans, questions, wrap-ups, and
everything exchanged with sub-agents and other sessions (prompts, briefs, `SendMessage`, their
reports). Tell every agent/session in its prompt to answer in German.

- Fixed backend values (roles, permissions, user statuses, ...) are translated in
  `packages/web/src/i18n.ts`. When you add a role, permission or status, add its German label there.
  Example: `reader` -> "Lesender Zugriff". Use `label()` for values that may not be translated yet.
- Texts that name a person (status, roles, ...) exist in a male, female and neutral form
  (`Gegendert` in `i18n.ts`, e.g. Anwärter / Anwärterin / Anwärter:in). Pick the form with
  `labelFuer(labels, value, anrede)` using the `anrede` of the person the text is about; never hardcode
  one form. New texts naming a person need all three forms.
- Code, identifiers, comments and commit messages stay English.
- The brand **IFCO** (Euro boxes) is always written in capitals in user-facing texts and docs:
  "IFCO", plural "IFCOs" (e.g. "IFCO anlegen", "Ganze IFCO verleihen"). Identifiers stay as they are
  (`ifco`, `IfcoFormular`, `/inventar/ifcos`).

## Members in the UI

- A member is always shown by their **username**, unless a page explicitly asks for the real name
  (e.g. the profile). Fall back to "Vorname Nachname" only when no username is set. Select options
  that need to be recognisable may show "username (Vorname Nachname)".
- Every mention of a member is bold and in the color of their status: use `StatusName`
  (`packages/web/src/StatusAnzeige.tsx`), ideally linking to the member page via `mitgliedLink`.
  DTOs that embed a member therefore carry `username` and `status`.
