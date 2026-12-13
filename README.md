# Askapeer

A verified-only, pseudonymous professional network for sports medicine practitioners — *"the no-ego sports medicine network."* Every member is a qualified, registered professional, but no one knows whether they're a senior consultant or a first-year graduate. Ideas win on merit, not rank.

**Founding team**: Adrian Hall (technical lead), Paul Gouge (business & technical), Andrew Renshaw (clinical domain expert & originator).

## Status

Pre-sign-off on scope; the production build is underway. The [PRD](docs/askapeer-prd-v0.1.md) is in stakeholder review, with 8 open decisions (FD-1 through FD-8, see PRD §15).

The application is being built in `apps/` as thin, tracer-bullet vertical slices — a NestJS API and a Next.js web app (Postgres + Redis). It deploys to Fly.io (London) in a *prove-then-migrate* phase, ahead of an AWS `eu-west-2` production target. Live so far: **S0–S5** (register → verify → pick a handle → post a question → answer → kudos and ranking); **notifications and the Activity tab** (S10 — an in-app inbox for replies, kudos and account-status changes, per-type delivery preferences, and your own questions and answers); a **read-only admin console** (members, verification journeys, review queue, immutable audit) with **verification actions** (approve / reject / request more info); and the **moderation** slices — **member reporting** (report a post, comment, or handle, S11b), a **moderation queue** (priority-ordered triage; remove content with kudos clawback, warn, or dismiss, S11c), **handle enforcement** (suspend, expel, or force-rename a handle, S11d), and the **audited reveal-identity** action (the single logged exception to pseudonymity, S11e); **case discussions** (S9 — the de-identified clinical template, a checklist and attestation that must both complete before anyone else can see the case, and private drafts); and the **correction loop** (S11f — a moderator can send a case back to its author to fix, hiding it until they re-attest while preserving the answers and kudos underneath it). The forum carries Andrew's full **clinical tag taxonomy** — **1,336 live tags**, covering muscles, ligaments, bones and conditions across six body regions — plus a seventh root for systemic disease, which belongs to no region at all — picked in the composer through a search-and-browse bottom sheet; 237 of those tags carry search synonyms, and since December 2026 they include the conditions of children and adolescents, and tags that share a name are labelled on screen, such as *Foot (muscles)*, so the words clinicians actually write find the tag they mean. **Search** runs from a panel at the top of each tab, with no search in the app bar since November 2026: **Discussions** searches by one keyword, which covers text, tags and answers, and **My Research** by its own criteria below. Both have **spelling correction** (a search that finds nothing is retried with its words spelt right, and the screen says what it changed) and **search abbreviations** (typing *rehab* also finds *rehabilitation*, and *ACL* finds *anterior cruciate ligament*: 291 links from Andrew's list, all now decided, and typing *S&C* searches for *strength and conditioning*). In Discussions a tag subtree searches on its own and several tags mean either, and every search is a shareable URL. The **Research** tab ("My Research") carries the literature feed (S8): sports medicine and physiotherapy literature ingested twice daily from Europe PMC and OpenAlex, deduplicated, classified against the clinical taxonomy and ranked on evidence quality and recency, with the abstract readable in the app. The Research tab is driven by a **criteria panel** — keyword, type of paper, how far back, and how it is sorted — which opens on arrival and folds away once you press Apply; the criteria you last used come back with the panel, every search is a shareable URL, and the screen shows nothing until you have asked it something — though what you asked for survives leaving the tab and coming back. A line under the heading says what the page is for, and the period control names the earliest year the literature reaches. It is deliberately **not personalised**: two members asking the same question see the same page. Any article can be **saved to a private list** — the control is on the result card itself, so a paper can be set aside without opening it, and the list is counted beside the heading, kept at `/feed/saved`, and still shows a paper that is later retracted, with the retraction marked rather than the article dropped. A search can also be saved for **weekly alerts** (up to five): every Monday a member hears about newly added, recently published papers that match it, by email, in Activity and by push. Tapping the brand in the app bar returns any screen to the top. **Email is live** — sign-in links, verification outcomes, replies, kudos and moderation notices all send through Postmark, with bounces feeding a suppression list; sign-in offers a six-digit code alongside the link, because a link cannot reach an app installed on an iOS home screen. Members can **follow a discussion** (S15) — subscribe to a thread whether or not they wrote in it, hear about later replies as a single collapsing notification rather than one per reply, and mute it outright; answering a question now subscribes you to it, which is also what makes muting your own busy thread possible. Members can **correct their own contributions** — a question, an answer or a published case — for as long as nothing has responded to it and no more than 24 hours, whichever closes first; correcting a case re-takes the de-identification attestation in the same step, so the promise always describes the text on the page. Asking a question no longer asks for a category: tags carry the clinical meaning, and the kind of post is what the composer already knows. An **administrator console for the tag vocabulary** (`/admin/config/tags`) maintains synonyms — with a dry run showing what a change would match before it is saved — and adds, moves, retires and merges tags, all audited. **Kudos is two awards** (October 2026): **Insightful** and **Useful**, given independently to an answer (a good question shows in how many people follow it), shown in colour on the answer and in grey as the author's own totals beside their handle; answers are ranked by the two together. **Live is a closed pilot** (October 2026): registration is by invitation only, and an invited colleague is approved on registering — verification is still simulated, so the invitation list is the access control. **Since 10 November 2026 live holds real member data**, and is treated as production for data and privacy even though the build is unfinished. See [DEVELOPMENT.md](DEVELOPMENT.md) for how to run it and where things stand. The two prototypes below remain as disposable references and are not the production build.

## What's in this repo

| Path | What it is |
|---|---|
| `apps/api/` | **Production API** — NestJS modular monolith (module-per-epic), Drizzle ORM, Postgres + Redis/BullMQ. |
| `apps/web/` | **Production web app** — Next.js (App Router), Tailwind, next-intl (en-GB), branded with the AskaPeer design system. |
| `DEVELOPMENT.md` | How to run the monorepo locally, the deployed environments, and slice-by-slice notes. |
| `docs/askapeer-prd-v0.1.md` | The PRD — single source of truth for scope, personas, verification/pseudonymity model, monetisation, roadmap, and open decisions. |
| `docs/style-guide/` | **The AskaPeer design system** — `STYLE_GUIDE.md` (canonical spec: colour, typography, components, accessibility, voice) and `styleguide.html` (a live, themeable showcase). Applied to `apps/web`. |
| `docs/archive/` | Earlier working documents, superseded by the PRD. |
| `docs/AHP_Research_Feed_Design_Conversation.md` | Design discussion behind the research-feed prototype below. |
| `docs/body-part-condition-and-synonym-list.md` | **Andrew's clinical vocabulary** (Aug 2026) — anatomy and conditions by region, 350 preferred terms mapped to their synonyms, and the assessment/treatment vocabulary, re-formatted from the supplied PDF. **Parts 1 and 2 are loaded** into the tag taxonomy (588 → 1,304 tags, 11 → 105 with synonyms); Part 3 is search vocabulary for a future thesaurus. Generated by the pipeline in `docs/tools/vocabulary/`. |
| `prototypes/mobile-lookfeel/` | **Mobile look-and-feel prototype** — static HTML, mock content only, no live data. No backend, auth, verification, or payment. |
| `prototypes/research-feed/` | **The same mobile prototype, with a live "Your feed"** — a Node app pulling real literature from Europe PMC + OpenAlex, rule-based tagging, and explainable ranking against interest tags picked on the Profile pane. Deployed at https://askapeer-research-feed.fly.dev/. |

## Running the prototypes

### Mobile look-and-feel prototype (static, no live data)

```bash
cd prototypes/mobile-lookfeel
python -m http.server 5178
```

Visit http://localhost:5178 — best viewed in a mobile viewport. See `prototypes/mobile-lookfeel/README.md` for the interaction design it validates (anonymity shown rather than stated, no photos or specialty labels, kudos as the only status signal, and a case-discussion flow that can't be posted until de-identification and attestation are complete).

### Mobile prototype with live research feed

```bash
cd prototypes/research-feed
node server.js
```

Same mobile shell as above, but "Your feed" and "Areas you follow" are wired to real data. See `prototypes/research-feed/README.md` for what it demonstrates, its known limitations, and how to redeploy it.

## Open decisions

See PRD §15 (FD-1 through FD-8) — none of these are assumed closed. Andrew Renshaw's input is particularly needed on FD-1 and FD-6.
