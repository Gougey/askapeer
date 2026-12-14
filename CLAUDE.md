# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**Askapeer** is a verified-only, pseudonymous professional network for sports medicine practitioners — *"The No Ego Sports Medicine Network"*. The core thesis: every member is a qualified, registered professional, but no one knows whether they are a senior consultant or a first-year graduate. Ideas win on merit, not rank.

The platform launches UK-first (web), with native iOS/Android and international expansion in later phases.

See `README.md` for what currently exists in this repo (the PRD plus two early, disposable prototypes — a mobile look-and-feel prototype and a research-feed proof of concept) and how to run each. Neither prototype is the production build; production architecture is still undecided.

**Founding team**: Adrian Hall (technical lead), Paul Gouge (business & technical), Andrew Renshaw (clinical domain expert & originator).

## Key documents

- `docs/askapeer-prd-v0.1.md` — **Source of truth.** Full PRD v0.1 (June 2026): problem statement, personas, MVP scope (MoSCoW), verification model, pseudonymity framework, case discussion policy, monetisation, phased roadmap, KPIs, risks, and 8 open stakeholder decisions (FD-1 through FD-8). The MVP scope, monetisation, and FD tables below are condensed from this document for quick reference — if they ever diverge, the PRD wins.
- `docs/archive/` — Earlier working documents retained for context: original requirements spec, Sermo feature inventory, and Andrew Renshaw's founding concept document. Not authoritative — superseded by the PRD.
- `docs/style-guide/STYLE_GUIDE.md` — **Design system.** Canonical spec for the web app's look: colour tokens, typography (Fraunces + Inter), spacing, components, accessibility (WCAG 2.2 AA), voice, and the anonymity/safety UX patterns. `docs/style-guide/styleguide.html` is the live showcase. See the Design system section below for the load-bearing rules.
- `docs/AHP_Research_Feed_Design_Conversation.md` — design discussion behind the research-feed prototype in `prototypes/research-feed/`.
- `README.md` — human-facing repo overview: what's here, how to run the prototypes. This file (`CLAUDE.md`) covers domain constraints and condensed PRD reference for AI-assisted development instead of repeating that overview.
- `DEVELOPMENT.md` — how to run the monorepo, and the per-slice notes. **Before touching the clinical taxonomy or the classifier, read its three sections "Changing the taxonomy — the checklist", "Scope terms" and "Running a reclassify".** They are the traps earned by migrations 0033–0042, none of which were visible in the SQL: a bare synonym survives the rename it hung off; a qualified name often stops matching anything, because matching is by proximity; retiring a tag silently drops members' interests; and a taxonomy change is only finished once the corpus has been reclassified and the per-tag counts read back.

## Domain constraints that must inform every design decision

**Pseudonymity is mandatory, not optional.** Every member participates under a pseudonymous handle of their choosing. Real name, employer, specialty, grade, and location are never visible to other members. There is no opt-in/opt-out — all community activity is attributed to the handle only.

**Zero-tolerance anonymity rule.** Any attempt to reveal or identify themselves or another member (in a post, reply, or off-platform colluding) results in immediate permanent expulsion with no exceptions. This is stated at registration, during onboarding, and surfaced in the posting UI.

**Verification states**: `pending` → `approved_verified` / `rejected` / `suspended` / `needs_more_info`. Only `approved_verified` members can access community content. All other states see a holding page only.

**Moderation access to identity** is permitted solely for: investigating a reported policy violation, responding to a lawful legal request, or acting on a credible safety escalation. Every access is immutably logged with moderator identity, reason, timestamp, and action taken.

**Case discussions** require:
1. Completion of a mandatory de-identification checklist (no names, DOB age-banded, dates relative, no uniquely identifying facility names, EXIF stripped from images).
2. Mandatory attestation before publish — recorded with timestamp linked to the member's verified identity.
3. Priority moderation queue for "Identifiable patient information" reports.

**Audit logs are immutable** for: verification decisions, moderation actions, and all moderator access to real identity.

**No PHI**: the platform must never store or encourage submission of identifiable patient data. Legal basis: UK GDPR, Data Protection Act 2018, common law duty of confidentiality.

## Design system

The web app (`apps/web`) is themed by the AskaPeer design system. `docs/style-guide/STYLE_GUIDE.md` is the canonical source — consult it before building or restyling any screen. Applying it is a **theming pass**, not a rewrite: `src/app/globals.css` defines the tokens once (imported by the root layout, so every page inherits them), and components reference semantic CSS variables. Load-bearing rules for any new page or component:

- **Reference semantic tokens; never hardcode colours.** Use `var(--color-fg)`, `var(--color-accent)`, `var(--color-ok)`, `var(--color-bad)`, `var(--color-surface)`, etc. Do **not** put raw hex in components (pure white/black on a coloured fill is the only exception) and do **not** use default Tailwind palette classes (`bg-slate-100`, `text-sky-500`, …) — they ignore the theme and don't adapt to dark mode. `src/app/globals.css` is the *only* place raw colour values belong.
- **Kudos is two awards, Insightful (open book) and Useful (lightbulb)**, since October 2026, given to **answers only** — a question is recognised by its Follow count; the gold star is retired. Each contribution stat has its own colour and nothing else uses it: `--color-insightful`, `--color-useful`, `--color-answers`, `--color-follows` (each with a `-tint` for a pressed button). Always pair the colour with the stat's icon, show a zero in grey, and show the author's own totals in grey beside the handle (grey = the person, colour = the post). Teal (`--color-category-teal`) marks a clinical case: the card border and the cross before its title.
- **Spark red (`--color-spark`) is reserved** for the single Ask affordance and the wordmark. Destructive/error uses `--color-danger`, never spark.
- **`--color-warn` is functional and admin-only** (moderation "needs a human" states) — never member-facing, never confused with kudos gold.
- **Serif (`--font-display`, Fraunces) is for headings only**; body/UI is Inter. Meet WCAG 2.2 AA contrast (the guide's §9 notes which values are text-safe).
- **The design-token guard enforces the colour rules.** `npm run lint:tokens -w apps/web` (also run in CI via `.github/workflows/checks.yml`) fails on raw hex or default-palette classes. Keep it green; for a genuine, reviewed exception add a `design-token-allow` comment on the line rather than weakening the rule.

## MVP scope

The MVP proves the core thesis — that verified, pseudonymous peer discussion is valuable enough to pay for — before adding complexity. UK-only, web-only.

| Epic | Description |
|---|---|
| **EPIC-A** | Registration, identity verification, admin review queue |
| **EPIC-B** | Pseudonymous handle and profile system |
| **EPIC-C** | Forum: posting, commenting, tagging, search |
| **EPIC-D** | Kudos system and answer ranking |
| **EPIC-E** | Case discussions with de-identification enforcement |
| **EPIC-F** | Content reporting and moderation tools |
| **EPIC-G** | Notifications (in-app and email) |
| **EPIC-H** | Subscription and payment processing |

**Out of scope for MVP**: 1:1 private messaging, native iOS/Android apps, private/closed groups, multi-language UI, paid surveys, CE/CPD tracking, patient-facing features, employer/organisation pages.

## Monetisation (decided)

Subscription-only. Members pay for access; the platform's only obligation is to those paying members. No advertising, no pharmaceutical industry relationships, no member data sold.

**Working example** (pricing is open — see FD-2): £19.99/month; 3-month free trial; annual plan TBD.

The Sermo-style survey/sponsored-content model is explicitly not being pursued — incompatible with the trust proposition.

## Open stakeholder decisions (FD items)

These are unresolved and must not be assumed closed. See Section 15 of the PRD for full context on each.

| ID | Decision |
|---|---|
| FD-1 | Professional scope at launch — physio-only MVP vs. all UK registered practitioners |
| FD-2 | Subscription pricing, trial length, and whether an annual plan is offered at launch |
| FD-3 | Platform sequencing — confirm web-first; evaluate counter-argument for mobile-first |
| FD-4 | Forum organisation — body-area taxonomy vs. tagging vs. hybrid (recommendation: hybrid) |
| FD-5 | 1:1 private messaging — defer to Phase 2 (recommendation) or include in MVP |
| FD-6 | University partnership as early-adopter seeding strategy (Andrew Renshaw to confirm status) |
| FD-7 | Brand name "Askapeer" and .com domain — trademark search required |
| FD-8 | Competitive landscape refresh before committing to development investment |

## Live data (from 10 November 2026)

**Live holds real data.** Since the pilot clear-down on 10 November 2026, everything in the live database comes from real people: registered practitioners' real names, email addresses and registration numbers, and real clinical discussion. The build is far from finished and may move to AWS, but for data and privacy the live database is production. Treat it that way:

- **Adrian confirms every change to live schema or data, before it happens.** That covers every migration, whether it changes structure or rows, and any script, SQL, CLI command or admin action that writes to live data. State exactly what will change, ask, and wait for his explicit yes for that change. Approval of one change does not cover the next. Merging a PR deploys its migrations automatically, so a PR containing a migration is not merged without that yes.
- **Check who is using the app before every deploy.** Before merging to `main` (which deploys) or running `flyctl deploy`, run `scripts/live-activity.sh` and tell Adrian how many members were active in the last 30 minutes and whether anything was posted. Its last line says whether Adrian himself is among them (`you`) and how many `others` there are: his member id is read from `~/.askapeer/me`, outside the public repo, and must never be committed. If anyone other than Adrian is active, ask whether to go ahead or wait: a deploy restarts the app, and someone mid-answer can lose what they typed. A merge Adrian makes himself on GitHub skips this, so remind him when handing him a PR to merge.
- **Nothing is test data any more.** Never justify a change with "it's only test data". A taxonomy change must carry members' posts, tags and interests with it; retiring a tag that posts use needs a plan agreed with Adrian.
- **Back up before anything destructive:** a Fly volume snapshot (kept only 5 days) and an export to `~/askapeer-backups`, never into the repo, which is public.
- **Read as little as possible.** `scripts/live-db-read.sh` is read-only. Prefer counts and aggregates. Never select or print names, email addresses, registration numbers or post text unless Adrian asks for a specific purpose, and never put an email address and a handle in the same output: that link is the de-anonymisation the platform exists to prevent.
- **Audit logs are immutable again.** The 10 November clear-down was the one agreed exception.
- **Local-only tools stay local.** `clear-down --execute` and `seed:demo` refuse any database that is not on this machine (`isLocalDatabase`, pinned by `verify:pilot`). Do not weaken that without Adrian.

## Rules
- Whenever writing or amending a .md file, always create an html version and add it to the docs html site, amending the front index page if necessary
- On any deploy (merge to `main`, or a manual `flyctl deploy`), check whether the shipped change has made the status-tracking docs stale — primarily `README.md` (the "Status" section and repo table) and `DEVELOPMENT.md` (the "which slices are in" line and per-slice notes), and the memory index. Update any that no longer reflect reality, rebuild the docs site (`prototypes/research-feed/scripts/build-docs-site.sh`) if a doc that appears there changed, and redeploy it. Report what you found even if nothing needed changing.
- To keep permission prompts down: when a command that needed manual approval is likely to recur, add a generalized least-privilege pattern for it to `.claude/settings.json` under `permissions.allow` rather than relying on one-off approvals. Read-only commands may be added proactively without asking; anything that writes files, deletes, deploys, pushes, or reaches the network needs Adrian's explicit OK before being added.
