# Development

The Askapeer application: a TypeScript monorepo (npm workspaces) — a NestJS API and a Next.js web app, backed by Postgres + Redis. Features land as tracer-bullet slices (see `docs/2026-07-19-tracer-bullet-slice-backlog.md` and GitHub issues); **S0–S5 are in, plus notifications and the Activity tab (S10 — in-app inbox, per-type preferences, own questions and answers), a read-only admin console (S11a) with verification actions, member reporting (S11b — report content or a handle), the moderation queue (S11c — remove content with kudos clawback / warn / dismiss), handle enforcement (S11d — suspend / expel / rename), the audited reveal-identity action (S11e), case discussions (S9 — the de-identified template, the checklist-and-attestation publish gate, and private drafts), and following a discussion (S15 — subscribe to a thread, collapsed notifications when it moves, and the mute that turns them off), **a search panel at the top of Discussions** (one keyword box over text, tags and answers — see "Search and tag filtering" below; the combined magnifying-glass search is gone), and Andrew's clinical vocabulary Parts 1 and 2 loaded into the taxonomy (S18b — now 1,336 live tags across seven roots, 237 carrying search synonyms, with the paediatric and adolescent conditions added in December 2026), and editing your own contributions (a question, an answer or a published case, until something responds to it and within 24 hours — see "The edit window" below), and My Research rebuilt around a criteria panel (keyword, type of paper and period, with the last set remembered; **no personalisation — clinical interests play no part in what it shows** — see "My Research — the criteria panel" below), and a private list of **saved articles** (`/feed/saved`, saved from the result card itself — see "Saved articles" below), and **weekly alerts for up to five saved Research searches** (see "Saved-search alerts" below), and **spelling correction** on every keyword search (see "Spelling correction" below), and **search abbreviations** — *rehab* finds *rehabilitation*, *ACL* finds *anterior cruciate ligament* (see "Search abbreviations" below), and **two kinds of kudos, Insightful and Useful** (see "Two kinds of kudos" below), and **invitation-only registration for the closed pilot** with an operator tool for the invitation list and the pre-pilot clear-down (see "Closed pilot" below)**.

**Build approach:** *prove-then-migrate* — develop locally + deploy to Fly.io (London) for the early slices; migrate to AWS `eu-west-2` before real practitioners. See the architecture spec (`docs/superpowers/specs/2026-07-14-askapeer-architecture-design.md`).


> ⚠️ **Live holds real member data from 10 November 2026.** Every change to live schema or data, migrations included, needs Adrian's explicit confirmation first. See "Live data" in `CLAUDE.md`. The clear-down's `--execute` and `seed:demo` refuse any non-local database.

## Layout

```
apps/
  api/   NestJS modular monolith (module-per-epic); Drizzle ORM + drizzle-kit; Postgres
  web/   Next.js (App Router); Tailwind v4 (themeable tokens); next-intl (en-GB catalog)
docker-compose.yml   Postgres 16 + Redis 7 for local dev
.env / .env.example  shared config (DATABASE_URL, REDIS_URL, API_PORT, API_ORIGIN)
```

## Prerequisites

- Node.js ≥ 20 (developed on 24)
- Docker + Docker Compose

## First-time setup

```bash
cp .env.example .env        # already present; adjust if needed
npm install                 # installs all workspaces
docker compose up -d        # Postgres + Redis
npm run db:migrate          # apply migrations (creates the config schema + app_meta)
```

## Run

```bash
npm run dev:api             # API  -> http://localhost:4000  (health: /health)
npm run dev:web             # web  -> http://localhost:3200
```

Open http://localhost:3200 (not 3000, which other projects tend to claim) — the home page shows live system health fetched from the API (a green tick per check confirms the stack is wired end-to-end).

## Database (Drizzle)

- Schema lives in `apps/api/src/db/schema/` — one file per epic-module, aggregated in `index.ts`.
- After changing the schema: `npm run db:generate` (writes a new SQL migration to `apps/api/drizzle/`), then `npm run db:migrate`.
- Migrations are committed to the repo; `db:migrate` applies any not-yet-applied.

## Useful scripts (from the repo root)

| Command | Does |
|---|---|
| `npm run dev:api` / `dev:web` | run one app in watch mode |
| `npm run build` | build all workspaces |
| `npm run typecheck` | typecheck all workspaces |
| `npm run db:generate` / `db:migrate` | generate / apply migrations |
| `npm run infra:up` / `infra:down` | start / stop Postgres + Redis |
| `npm run tokens:build` / `tokens:check` | regenerate the CSS token layer from `packages/design-tokens` / fail if it drifted |

## Paginated lists

⚠️ **`InfiniteList` renders the `<ul>` itself, and that is not a convenience.** It used to be
handed one, and every caller had to put it in the right place: *inside* the list, so appended
pages joined the same `<ul>` as page one. Three callers did. The Research feed wrapped the
`<ul>` in the component instead, so every page after the first was appended as a **sibling** of
the list — eighty `<li>` elements adrift in `<main>`.

They kept `display: list-item`, and Tailwind's reset is `ol,ul,menu { list-style: none }`, which
targets the *container* and inherits down. With no list above them they fell back to `disc`, so
a member scrolling past article twenty saw a bullet appear outside every card. It was also
invalid HTML, and it told a screen reader there were twenty items when there were a hundred.

**Reported by Adrian as "small dots to the left of the articles", and only found because he
added that it started about twenty articles down** — every check before that looked at page one
and found `list-style-type: none`, which was true and useless. Owning the element makes the
mistake unavailable rather than merely fixed; the sentinel and fallback link now sit outside the
list, so a `<ul>` has nothing but `<li>` children.


Every list API has returned a keyset `nextCursor` since S4. **No screen read it**, so each
list stopped at 20 rows. Invisible at 13 seeded posts; the moment the corpus reached 65 the
Discussions list was showing 20 and silently hiding 45 — content members had written that
nobody could reach.

**Discussions and the notification inbox scroll infinitely** (`components/InfiniteList.tsx`);
**My Q&A pages** with `LoadMore`, because it is two lists on one screen and a single scroll
sentinel cannot say which one to extend. Drafts are unpaginated: `/v1/me/drafts` returns all
of them, and a member with more than a screenful of unfinished cases has a different problem.

- **Pages arrive already rendered.** A server action returns React elements, so there is no
  client copy of `PostCard` or the activity row to drift from the async server one — the
  same argument that keeps the tag picker a single component.
- **Keeping is the hard part, not loading.** Loaded cursors go to `sessionStorage` and are
  replayed on mount, so returning from a thread rebuilds the list you were looking at. Two
  bugs were found by measuring rather than reading, and both are easy to reintroduce:
  - The **scroll recorder ran during the replay**, overwriting the saved position with
    wherever the half-built page had clamped to. Measured 6212px short.
  - Recording on every scroll event **saved 0 on the way out**: opening a post makes Next
    scroll the new route to the top, which fires one last `scroll` before unmount. The
    recorder is now debounced (200ms) so a navigation's jump is cancelled by the cleanup
    and never lands, while scrolling by hand settles and is recorded. `pagehide` writes
    immediately instead — the page is really going, and no unmount is coming to cancel it.
  - Restoring also **retries across frames**: the replayed cards lay out over several, so
    a single `scrollTo` clamps to a document that has not finished growing.
- **The fallback link is always rendered, not a `<noscript>`.** It is the no-JS route, the
  recovery when the action errors, and the manual option when the viewport is tall enough
  that the observer never fires. Verified with JavaScript off: page one renders and the
  link pages the old way.
- **`BackToStart` appears past page one** on the paged surfaces. Paging does not change the
  pathname, so the app bar's back control is hidden on tab routes; without it the only way
  to the top of a list is the nav tab, which reads as a reset rather than a return.

Measured on the 65-post corpus: scrolling alone reaches all 65 with no duplicates; opening
the 45th and pressing back restores all 65 **and the exact scroll position (0px drift)**.

## Getting back (the app bar's back control)

`components/BackControl.tsx`, rendered by the `AppBar`, so **every non-tab screen has a way
out by construction**. Before it, four screens were dead ends — a thread, and all three
composers — and the two screens that did have a back link had their own, which is not a
pattern but a coincidence.

This matters more here than in a normal web app: the PWA installs **standalone**, so there
is no browser chrome, no browser back button, and on iOS no edge-swipe either. A screen
with no explicit exit strands the member.

- **History first, parent second.** `router.back()` is what "back" means: it restores the
  list you came from *and the query you typed*, because a search is a URL. An "up" link to
  a fixed parent would silently reset the search — which was the reported complaint.
- **The parent fallback is keyed on session entry, not `history.length`.** That was the
  first implementation and it was wrong: a tab that has been anywhere at all, even
  `about:blank`, reports a length above 1, so `back()` fired and left the app. A browser
  test caught it landing on a blank page — in a standalone install, an app with nothing in
  it. `sessionStorage['ap:entryPath']` records where the session began; anywhere else,
  history back is safe.
- **Roots render nothing** (`/feed`, `/discussions`, `/activity`, `/profile`) — the nav is
  the way out of a tab. `BackControl` still *mounts* there, so the entry screen is recorded
  even when it is a tab; only its output is null.
- **Composers say "Cancel"** and show the word, because on `/create*` the consequence is
  discarding what you wrote rather than changing screen.

**Not done:** leaving a composer with text in it discards silently. The case composer has
"Save as draft"; the question composer has nothing. An unsaved-work guard is a follow-up.

## Getting back to the top (the app bar's brand)

`components/ScrollToTop.tsx` wraps the mark and wordmark in the `AppBar`, so **tapping the brand
scrolls the current screen to the top.** Adrian's case for it was the Research feed: the criteria
panel is above everything, so a member fifty articles down has no way back to it but a long swipe.

- **It wraps the brand rather than adding a control.** A floating "back to top" pill is one more
  thing on a screen whose design argument is that it holds very little. The app bar is already
  sticky and already the only thing on screen at every scroll depth, and tapping the title bar to
  go up is the convention iOS taught everybody — so this costs no pixels.
- **In the shell, not on the one screen that asked for it.** A control that works on four tabs and
  not the fifth is the kind of thing a member learns once and then stops trusting.
- ⚠️ **The accessible name keeps the visible word in it** — "AskaPeer, scroll to top", not "Scroll
  to top". WCAG 2.5.3 (Label in Name) is about a control whose spoken name contradicts the text on
  it, and it is not pedantry here: voice control matches what is written, so someone saying "tap
  AskaPeer" at a button named only "scroll to top" would find nothing.
- **Smooth, unless `prefers-reduced-motion`.** From the bottom of a long feed this animates a very
  long way, which is the case that setting exists for.
- The brand is 28px tall; the target around it is 44 (style guide §9).
- It is **not** a link to a home screen, and the brand never was one — so nothing was displaced.

Recording the position for `InfiniteList`'s replay already handles this: a deliberate scroll to
the top is debounced like any other and remembered, which is right — come back and you are where
you left, even if where you left was the top.

## Research feed (S8 — ingestion + the Research tab)

`GET /v1/research-feed` and `/v1/research-feed/:articleId` (EPIC-I), screens B1 and B2. The
design and its reasoning are in `docs/2026-08-03-research-feed-ingestion-design.md`; this is
what exists and what to know before touching it.

**Built**: the `research` schema, both source adapters (Europe PMC, OpenAlex), dedupe,
classification against every live tag (by name, synonym and scope term), intrinsic scoring, a twice-daily BullMQ repeatable job,
admin run/reclassify/status endpoints, the Research tab with infinite scroll, and article detail.
**Not built**: `member_interests` and the interests picker — so the feed is the *same* for
everyone. That is deliberate (see below).

- **The prototype was inside out and this is not.** `prototypes/research-feed` queries both
  APIs *per request* using the member's tags as the query. Production ingests a corpus on a
  schedule that has nothing to do with any member, classifies once, and serves from the
  database — otherwise every feed view is two third-party calls against a 300ms p95 target,
  and there is no corpus to save, dedupe or flag retractions against.
- **The score splits in two, and that is the load-bearing decision.** Evidence type and open
  access precompute into `articles.intrinsic_score`; the article↔tag classification
  precomputes into `research.article_tags`; only the member-relative part is computed per
  request. `article_tags` is a table EPIC-I did not specify and the feed cannot work without.
- **Recency is applied in the query, never stored.** A stored recency score describes the
  world on the day it was written. The curve is hyperbolic — full weight today, half at six
  months, never zero — not the prototype's linear fall to nothing at ten years, which
  declared a 2015 systematic review worthless.
- **`TITLE_ABS` scoping on the source queries is not optional.** Europe PMC searches full
  text by default, and an incremental ingest sorts by date rather than relevance, so an
  unscoped query returns the newest *incidental* mention. Measured: `"achilles
  tendinopathy"` unscoped returns 4,919 hits whose newest is a paper on **chikungunya virus**
  that merely contains the phrase. Scoped: 1,914 and a clean first page.
- **A single-word tag must match in the title.** The predicted false-positive problem was
  real. On the first 1,290-article corpus, grouping nodes that reduce to one common word
  after stop-word removal — *Bone*, *Nerve*, *Posterior*, *Inflammatory*, *Knee Other* —
  matched overwhelmingly in abstracts and almost never in titles (*Bone*: 142 abstract-only
  against 2 title). Requiring a title match for those cut total matches from **3,049 to
  1,393** and the survivors are accurate. A title states a subject; an abstract mentions
  things.
- **A parenthetical in a tag name is sometimes a gloss and sometimes a disambiguator.** 47
  of the 588 tags carry one, and requiring every word meant `Femoroacetabular impingement
  (FAI)` demanded the literal token "fai" — so a paper titled "…decision aid for
  Femoroacetabular Impingement Syndrome" matched nothing. Dropping them naively is worse:
  `Rotatores (cervical/thoracic/lumbar)` collapse to bare "Rotatores", which the stemmer
  reduces to "rotator", firing on all 92 rotator-cuff papers three times each. **The
  taxonomy decides: if several tags share a base name, the parenthetical carries the
  meaning and stays** — the same sibling-collision pattern that produced `Nerve (elbow)` /
  `Nerve (wrist)`. An all-caps two-to-six-letter parenthetical also gets its own variant,
  because "(FAI)" is a name the literature uses.
- **Tag match-forms are resolved once per run, not once per article** (`prepareTaxonomy`).
  588 tags × 1,290 articles was three-quarters of a million string splits reaching the same
  answer; reclassify went from ~30s to 7s. It is also what lets the ambiguous-base check
  above see the whole taxonomy at once.
- **The ingest window overlaps by a fortnight, on purpose.** A paper's publication date is
  not when it enters the index, which is routinely days later. A cursor with no overlap
  silently drops everything indexed after the run that should have caught it. Re-covering is
  free because the upsert is idempotent — and the cursor only advances *after* the batch
  commits.
- **A run whose every query fails has failed, not found nothing** (`queryFailureOutcome`,
  guarded by `npm run verify:source-failures -w apps/api`). Both sources used to catch each
  failed request and carry on with an empty list, so on 29 October 2026 Europe PMC recorded
  "0 seen", no error, and moved its cursor on, while the same window held 56 papers for
  "physiotherapy" alone. Now all failing throws (the error is recorded and the cursor stays
  put), and some failing is kept as `last_error` ("3 of 19 queries failed; first: …"), which
  `/admin/research-feed` shows in red. ⚠️ Don't reintroduce a `catch` that returns `[]` in a
  source: Fly keeps 100 log lines, so a warning is not a record.
- **Source abstracts are markup, not text, and are parsed at ingestion.** Europe PMC returns
  JATS-flavoured HTML in `abstractText`: 507 of the first 1,198 abstracts carried tags, mostly
  `<h4>` section headings (2,075 of them). Rendered as text those print literally; rendered as
  HTML they would be third-party markup injected into the page. `abstract.ts` parses them
  **once, at ingestion**, into `abstract_sections` (`[{heading, body}]`) which the app renders
  with its own components — so `dangerouslySetInnerHTML` stays absent from the codebase and
  the Purpose/Methods/Results structure a clinician scans survives. `abstract` keeps the
  flattened plain text for the classifier and the card snippet.
  - **Decode entities *before* stripping tags.** Sources sometimes double-encode, so a title
    arrives as `Nestin&lt;sup&gt;+&lt;/sup&gt;`. Strip-then-decode finds no tags and then
    *produces* `<sup>` in supposedly clean text — which is how six titles survived the first
    backfill with their markup intact.
  - **The tag pattern requires a letter after `<`** (`<\/?[a-zA-Z]`), so `P<0.001` and `n>30`
    survive. A laxer pattern eats everything between a statistic and the next `>`.
  - `POST /v1/admin/research-feed/normalise-abstracts` re-parses stored rows; idempotent, so
    it is safe to re-run and safe on rows that never needed it.
- **Tags are deduplicated by name in the feed query.** Taxonomy names are only
  sibling-scoped unique, so `Nerve` and `Bone` exist under several branches and a plain join
  renders "Nerve, Nerve, Nerve" on a card.
- **`POST /v1/admin/research-feed/reclassify` re-tags the stored corpus without refetching.**
  This is the tuning loop: classifier rules, the confidence floor and Andrew's synonyms all
  change what an article should be tagged with, and none of them should mean pulling 4,500
  papers from two public APIs again. It is queued rather than awaited, and it is a long job —
  see [Running a reclassify](#running-a-reclassify) before starting one.
- **Corpus queries live in `config.settings`** (`research_feed.corpus_queries`, comma
  separated), because they decide what the feed is *about* and will be tuned by looking at
  output. They fall back to a domain-bounded default set in `ingestion.service.ts`.

**Measured on the first real run** (2026-08-03): 1,290 articles in ~31s across both sources,
123 deduplicated across sources, 1,198 with abstracts, **603 (47%) classified** into at least
one tag.

**That 47% is coverage, not accuracy**, and most of the remainder is correctly untagged: the
taxonomy is anatomy and pathology, so literature with no body part in it — physiotherapy
education, mental health in sport, respiratory physio, menstrual health, ML injury
prediction — has no tag it could take. There is no *topic* facet (return to play, load
management, psychology); whether there should be is a question for Andrew.

Sampling the untagged remainder also found gaps that are **synonyms, not code**:
`"Rotator Cuff Augmentation"` matches nothing because every tag adds a qualifier
(`Shoulder Rotator Cuff`, `Rotator cuff tendinopathy`, `…tear`); `"Anterior Cruciate
Ligament Reconstruction"` matches nothing because the only ACL tag is `ACL rupture`; and
`"chronic low back pain"` matches nothing because the tag is `Lumbar Spine`. Three measured
examples for the synonym ask — and `reclassify` turns his list into results in seconds.

### Changing the taxonomy — the checklist

Written down in September 2026 after a run of migrations (0033–0042) in which **every single
bug was found by reclassifying the live corpus and reading the per-tag counts**, and none of
them by reading the SQL. If you are coming back to this cold, this is the part to read.

The order matters, and step 9 is the one people skip.

1. **Measure first.** Get the per-tag article counts for everything you are about to touch.
   Without a before, the after tells you nothing:
   ```sql
   select t.name, count(at.article_id) as papers
     from community.tags t
     left join research.article_tags at on at.tag_id = t.id
    where t.retired_at is null and t.name ilike '%…%'
    group by t.name order by papers desc;
   ```
2. **Guard the migration.** Open with a `DO $$` block asserting every id still carries the name
   you expect, and fail loudly if not. Every migration from 0033 onward does this; it is what
   stops a stale migration silently editing the wrong tag.
3. **Retire, never delete.** The classifier's walk stops at a retired node, so retiring a parent
   hides its whole subtree; posts and articles already carrying the tag keep it.
   ⚠️ The picker never offers a retired tag, so a post keeping one shows a chip nobody can search
   by: "Knee Joint" on a card, "Knee joints" (a different tag) in the picker. Migration `0062`
   moved the test data to live parents as a one-off. **Real posts exist now (from 10 November
   2026)**, so retiring a tag in use needs that decision made with Adrian, before the migration.
4. ⚠️ **Qualify the synonyms whenever you qualify a name.** A tag matches on its name *or any
   synonym*, so a bare synonym outlives the name it hung off and goes on matching everything the
   rename was meant to stop. This defeated 0038 completely — three renamed tags went on matching
   the same 45 articles — and was fixed in 0039.
5. ⚠️ **Then ask whether the new name can still match anything.** Names and synonyms are matched
   by *proximity*, so `Knee MCL` needs "knee" within five tokens of "MCL". Qualifying a name
   often makes a tag unmatchable: it took `Knee MCL` from 25 matches to 2, and all three
   stress-fracture tags to zero. If the qualifier is a body part rather than part of the phrase,
   you want a **scope term** (next section), not a longer name.
6. **Repoint member interests.** Retiring a tag does not touch `community.member_interests` — the
   member silently loses an interest. Migration 0036 carries a generic repair worth copying: an
   interest on a retired tag moves to the unambiguous live namesake, a redundant duplicate is
   deleted, and an interest with no namesake is left alone rather than guessed at.
7. **Apply locally and run the invariants.** All four must come back empty:
   ```sql
   -- a retired parent still holding a live child
   select p.name, c.name from community.tags p join community.tags c on c.parent_id = p.id
    where p.retired_at is not null and c.retired_at is null;
   -- two live siblings with the same name
   select parent_id, lower(name), count(*) from community.tags where retired_at is null
    group by 1, 2 having count(*) > 1;
   -- a name living under more than one root (the duplication 0033–0041 removed)
   -- and a synonym on tags that have no scope term to tell them apart
   ```
8. **Run all eight checks** (`lint:tokens`, `lint:inputs`, `lint:boundary`, `tokens:check`,
   `lint:disclosure`, `typecheck` ×2, `verify:scope`) and gate the merge on CI being green —
   `gh pr merge` will not refuse a red run.
9. ⚠️ **Deploy, reclassify, and then read the per-tag counts again.** This is where every defect
   in this run surfaced and the only place they could have. A taxonomy change is not finished
   when the migration applies; it is finished when the corpus agrees with it.
10. **Update the counts in this file and in `README.md`**, and rebuild the docs site — both quote
    live figures that a migration invalidates.

**Why a reclassify is needed at all, and when it is not.** New articles are classified as they
are ingested (`upsert` → `writeTags`), so the twice-daily feed needs nothing. A reclassify is
only for when the *rules* change underneath the corpus — a taxonomy migration, a synonym, a
scope term, a classifier change. Skipping it after one leaves the corpus split in two: articles
ingested after the change follow the new rules, everything older keeps tags written under the
old ones.

### Scope terms — when a structure belongs to several joints

`community.tags.scope_terms` is a second, different test from the name and synonyms, and the
difference is the point.

A name or synonym is matched by **proximity**: every significant word inside a window of
`words.length + 3`. That is the right question for a phrase. It is the wrong question for a
structure several joints share — six joints have a medial collateral ligament, and the
literature writes *"Influence of Concomitant MCL Injury"* with the joint named nowhere near
the ligament, if at all. Qualifying the tag name to `Knee MCL` therefore took it from matching
all 25 MCL papers (on all six copies, wrongly) to matching **2**.

A scope term is matched **anywhere in title or abstract, with no window, and any one term
suffices**. So the tag asks two questions: *is this phrase here* (proximity) and *is this
paper about my joint* (scope). `Knee MCL` scopes to `{knee, tibial}` and recovers 22 of the
25, while the toe and finger tags stay at zero.

That is what lets the bare phrase be a synonym again. "Medial collateral ligament" sits on the
knee, the elbow and four toe joints at once without any of them stealing the others' papers.

- **Scope terms are classification only** — never search, never an input affordance. "Knee" is
  not another way of saying `Knee MCL`; it is a condition the document has to satisfy.
- **An empty scope means no restriction**, which is every tag but the 40 that carry one — the
  collateral ligaments, and the stress fracture, trigger point and myofascial pain tags.
- **Be generous.** A scope that is too broad costs a false positive; one that is too narrow
  costs the paper entirely, which is the failure the column exists to fix. `Knee MCL` includes
  `tibial`, and `First MTP MCL` includes `hallux` and `great toe`.
- `npm run verify:scope -w apps/api` covers the behaviour and runs in CI. No database needed —
  `classify` is a pure function.

⚠️ **The stemmer is deliberately crude and must stay symmetrical.** It strips a trailing `e`
as well as the plural `s`, so "fractures" and "fracture" both become `fractur`. That looks
wrong in isolation and is the only thing that makes them match: the original rules took "es"
off wholesale, leaving "fractures" as `fractur` while "fracture" stayed whole, so every word
whose singular ends in `e` — knee, muscle, fracture, rupture — silently failed to match its
own plural. The same function runs over tag names and article text, so symmetry is the only
property that matters. The verify script pins nine plural pairs against regression.

### Re-tagging only what changed

Migration `0064` moved 16 retired tags, 14 new ones and two renames without a full reclassify,
which at 300,000 papers would be hours of the job that took the API down in September. It
works because **same-named tags carry the same matches**: retiring a copy takes nothing from its
survivor, so its rows can be deleted, and a new copy of an existing tag matches what its twin
does, so its rows can be copied, in SQL, in the migration. Keep `tag_count` in step.

Only genuinely new wording needs the classifier, and only for the papers that mention it:

```bash
flyctl ssh console -a askapeer-api -C 'node dist/cli/pilot.js reclassify-matching "ligamentum flavum" "ligamenta flava" iliopsoas'           # dry run
flyctl ssh console -a askapeer-api -C 'node dist/cli/pilot.js reclassify-matching "ligamentum flavum" "ligamenta flava" iliopsoas --execute'
```

**Migration 0069 (Andy's paediatric list, December 2026) did the same** for 59 new tags and new
search terms on 21 existing ones. Two things it added to the method:
- **Make a new grouping heading `navigational`.** "Alignment" and "Growth and development" are
  ordinary words: as classifiable tags they matched 43 and 30 local papers about nothing in
  particular. A navigational tag is browsed and chosen but never matched (0045).
- **Sample the titles behind each new tag.** The diff proves the term list is complete, not that
  the matches are right. Reading a few titles per tag caught "growth arrest" (cell biology),
  "bone infection", "physeal injury" (ACL reconstruction) and "enthesitis-related arthritis"
  (whose `related` is a stop word, so it matched adult psoriatic arthritis papers).

⚠️ **Prove it before trusting it.** Run every local paper through `classify` read-only and diff
against `article_tags`. For 0064 that was 18,861 papers: it would remove nothing, add only those
two names' matches, and after `reclassify-matching` the diff was zero. A change to how matching
works, a synonym on a tag with many papers, or a scope term still needs a full reclassify.

### Running a reclassify

A reclassify re-tags the stored corpus in place. It is the tuning loop — a synonym, a
classifier rule or a taxonomy migration changes what an article *should* be tagged with, and
this is how you find out whether the change helped without refetching anything.

**It is a long job now.** 4,519 articles against 1,193 tags takes **over an hour**. The
two-minute figure in this document's history was measured on a 1,290-article corpus and no
longer holds; assume an hour and plan around being interrupted.

**Start it** from `/admin/research-feed`, or without a token:

```bash
curl -s https://askapeer-api.fly.dev/health > /dev/null   # wake the machine first
flyctl ssh console -a askapeer-api -C 'node -e "
  const {Queue}=require(\"bullmq\"); const R=require(\"ioredis\");
  const q=new Queue(\"research-ingestion\",{connection:new R(process.env.REDIS_URL,{maxRetriesPerRequest:null})});
  q.add(\"reclassify\",{}).then(j=>{console.log(j.id);process.exit(0)})"'
```

**Watch it** on `/admin/research-feed`, which leads with a progress line while a run is in
flight. That line is load-bearing: mid-run the counts beneath it describe *how far the walk
has got*, not the state of the feed.

Four things that have each cost an afternoon:

- ⚠️ **Fly autostops the machine running it.** A reclassify keeps the *worker* busy while
  leaving the *app* looking idle, so the machine Fly picks to shed for "excess capacity" is
  precisely the one doing the work. This killed the run on 2026-09-11 — BullMQ moved the job,
  it stalled again, and the job failed outright. The run resumes from its cursor now, but the
  cheap prevention is to give the app some traffic for the duration: `while true; do curl -s
  -o /dev/null https://askapeer-api.fly.dev/health; sleep 20; done`.
- ⚠️ **`/health` reports the database unreachable while a reclassify runs, and it is lying.**
  The probe races a 2-second timeout (`health.service.ts`) and loses under that load, so the
  endpoint returns 503 with `db.reachable:false`, `migrationsApplied:false` and
  `version:"unknown"` against a database that is fine and being written to throughout. Check
  `pg_stat_activity` before believing an outage; it clears the moment the run ends.
- ⚠️ **Mid-run numbers mislead, and so does the finished number if you do not know the
  baseline.** Roughly **half the corpus carries no tag at all** and always has — the taxonomy
  is anatomy and pathology, and much of the literature has no body part in it. 2,309 tagged of
  4,519 is the normal resting state, not a regression.
- ⚠️ **An interrupted run leaves stale tags, not missing ones** — but only since the batching
  went in. Before it, a failure mid-walk left the corpus part-tagged with no way back but a
  full rerun, because the whole table was deleted up front.

**When it finishes**, two things confirm it rather than one. The log line names the totals:

```
[IngestionService] Reclassified 4519 articles → 6283 tag matches
```

and `staleMatches` on `/admin/research-feed` must be **0** — anything else means
classification is writing to tags no member can see, which is what the retirement walk in
`taxonomy()` exists to prevent.

**After a taxonomy migration, a reclassify is not optional.** Retiring a tag leaves its
existing `article_tags` rows in place — they are what `staleMatches` counts — and the papers
only move to the surviving namesake when the corpus is re-tagged. The same is true one level
up: retiring a tag does **not** touch `community.member_interests`, so a member quietly loses
an interest unless the migration repoints it (migration 0036 carries a generic repair worth
copying).

`npm run verify:reclassify -w apps/api` exercises the resumability properties against a real
database. ⚠️ It wipes the `research` schema — local only, never against the deployed database.

## Feed ranking at scale (migration 0052)

The 25-year backfill took the corpus from 6,498 articles to 144,538, and two things in the
ranking that were free at the old size stopped being free. Measured on live 2026-10-07, with
the import paused so the numbers are the queries and not contention:

| Path | before | after |
|---|---|---|
| Newest, no keyword | 0.4 ms | 0.4 ms |
| Newest + keyword + period | 562 ms | 480–880 ms |
| Relevance + keyword | **5,760 ms** | ~3,400 ms |
| Recommended + keyword | **10,240 ms** | ~3,000 ms |
| Recommended, no keyword | **52,081 ms** | ~12,000 ms |

- ⚠️ **`articles.tag_count` is denormalised, and the ordering must keep reading it.** The
  "placeable in the taxonomy at all" bonus was a correlated `count(*)` over `article_tags` —
  one index search per article *in the table*, `loops=144587` in the plan, every time the feed
  was ordered. Maintained in `writeTags` and recomputed by any reclassify, which is also the
  repair if an admin tag merge leaves it adrift. A ranking bonus briefly off by one is a much
  smaller problem than a subquery per row.
- ⚠️ **Relevance ranks `tsv_title`; matching stays on `tsv`.** The full vector averages 1,705
  bytes — 235 MB across the corpus, past the size Postgres keeps inline — so ranking detoasted
  and decompressed it per row. The title vector is 188 bytes and 26 MB, and stays in the heap.
  **Recall is unchanged because the match still uses the full vector**, which matters: title-only
  *matching* keeps as little as 9% of results for a phrase like "return to play".
- **Why `newest` is so much faster than everything else, and always will be.** Ordering by date
  lets Postgres stream `articles_rank_idx` and stop after 21 rows — 239 ms even with a keyword.
  Any other ordering has to examine *every* match first: "acl" alone matches 19,468 articles,
  and the bitmap heap scan over them is ~2 s before a single score is computed. That is the
  floor for relevance and for the composite, and no index removes it.
- ⚠️ **Adding a STORED generated column rewrites the table and takes an ACCESS EXCLUSIVE lock.**
  0052 does exactly that for `tsv_title`. On live it ran for several minutes and blocked the
  backfill's inserts — a member loading Research during it would have hung. **Pause the import
  before applying it anywhere it has not already run**, and `ANALYZE` afterwards: the rewrite
  leaves statistics and the visibility map stale, and the first measurements after it were
  *worse* than before until that was done.
- (`Recommended` was withdrawn in December 2026, so this no longer arises.) **The remaining problem is `Recommended` with no keyword: ~12 s.** It orders the entire
  corpus by a computed score, so it is a full scan and a sort with no index that can serve it,
  and it gets worse as the backfill grows. It is a rare path — `newest` is the baseline, and a
  keyword cuts the candidate set — but it is not fixed, only improved. The options are a
  periodically-refreshed stored score (the recency term changes daily, so it cannot be a plain
  index), or capping the candidate set and accepting approximate ordering.
- **The database machine has not grown with the data**: 1 shared CPU and 2 GB against an
  836 MB table. Measurements swing 3–15 s under concurrent load for that reason.

## Saved articles (`/feed/saved`)

A member's private shortlist of articles to come back to. Migration 0053, `SavedArticlesService`,
`FeedService.listSaved`, and the design doc at `docs/2026-10-09-saved-articles-design.md`, which
records the five decisions and the two that went against its own first recommendation.

⚠️ **This is the only durable personal surface in the research half of the product.** My Research
was rebuilt in October to show nothing until it is asked a question — right in itself, but it left
nothing that persists between visits except the criteria you last typed.

- ⚠️ **Not `community.follows`, despite the resemblance.** That table means *tell me when this
  changes*: it feeds `thread_activity` and is what unfollow mutes. Saving means *I want to read
  this again*, with no notification semantics at all. One table would put an exclusion clause in
  every follow query and let two meanings drift under one name — and it could not carry a foreign
  key, because `follows.target_id` points at two tables.
- ⚠️ **Privacy is structural, not a rule to remember.** Every method takes the handle from the
  session and none accepts one as an argument, so another member's list cannot be asked for.
  Saving fires no notification and writes no activity row, and moderators have no view of it: a
  reading list is close to a record of what a clinician is treating, and it is not evidence of a
  policy violation.
- ⚠️ **A retracted article stays in the list and says so**, with its retraction date, while
  remaining excluded from search and results. Dropping it silently is the worst option available —
  a member may have saved it precisely because they were citing it. Verified both ways on live
  data: visible in the saved list, absent from the feed.
- **Nothing about the article is copied into the saved row.** A DOI column was considered and
  declined. The accepted exposure: if a cleanup is ever written it will empty members' lists
  silently, and a DOI added later could only cover saves made after it.
- **The header count shows even at zero.** A count that only appears once you have used the
  feature cannot advertise it, and fifteen strangers have to discover this exists.
- **The save control is on the card**, on the top row beside the evidence pill, so it appears on
  results, on search results and in the saved list — and a member can save from a list without
  opening the article. It was under the card in the saved list for one afternoon, and Adrian's
  objection from using it was unanswerable: a button *between* two cards cannot say which one it
  belongs to.
- ⚠️ **That needed the card restructured, and the pattern is load-bearing.** `ArticleCard` was one
  `<Link>` wrapping everything, so a button inside it would have been nested in an anchor. The
  anchor now wraps the **title** and `after:absolute after:inset-0` stretches its hit area over
  the whole card; the save button is a sibling with `relative z-10` so it paints **above** that
  overlay. Get the z-index wrong and every press opens the article instead of saving it. The
  anchor wraps the title rather than being an empty overlay so that it has a real accessible
  name. What this costs is dragging to select the snippet, which the pseudo-element swallows.
- ⚠️ **`saved` is stamped on after ranking, never joined into it.** `SavedArticlesService.mark`
  does one primary-key lookup over the twenty ids already in hand. The design doc assumed a
  per-member join and that would have been wrong twice over: the ranking query is the one that
  had to be rebuilt for performance (0052), and `FeedService` takes **no handle at all**, which
  is what makes "two members asking the same question see the same page" structural.
- **The compact control's visual is 24px; its hit area is 44** (`before:-inset-2.5`), which is
  what the style guide asks for "even when the visual is smaller" (§9). A 44px *visual* adds 24px
  to every card in an infinite list.
- **It cannot show an error, and that is deliberate.** There is no room on a card's top row, and
  making some would move the page under a member who mistyped a tap. A failure gives the
  optimistic revert plus an `sr-only` live region; the article page, which has room, keeps the
  red line.
- **The article page keeps a full-width control at its foot**, paired with "Read full article" —
  it was above the abstract in the first release. Adrian's point on using it: you scroll down and
  read the thing before you know whether it is worth keeping. "Read the full article" was
  shortened to fit. Andrew is being asked whether the move is right.
- **The glyph is a star — raised, and decided.** Kudos is the product's one status colour and is
  *rendered as a gold star*; this is a navy outline star that always carries the word "Save" or
  "Saved" beside it, and the two never appear on the same card. A bookmark was the design doc's
  original call. **Adrian's decision, 9 October: leave the star for now**, on the basis that the
  label and the separation carry it. A one-line change if the two ever read alike on a device.
- **The list is ordered by when it was saved, not when it was published** — it is a record of what
  you set aside, in the order you set it aside — and pages with a plain link rather than infinite
  scroll: a shortlist is something you look through, not fall down.

## Saved-search alerts (December 2026, migration 0070)

Pilot feedback item 2. Sam asked to follow a topic such as rotator cuff; tag following and the
personalised feed had both been built and reversed, so this is the lighter version, agreed with
Adrian on 13 December 2026: **papers only, up to 5 saved searches, weekly.** What Research shows
is unchanged and the same for everyone.

- **The switch.** `feed/alerts/AlertToggle.tsx` sits on the results line, left of Sort by,
  whenever a keyword or a type of paper is set: a bell and "Get alerts" or "Alerts on", never
  disabled, no pill. Once a search has run, the count replaces the intro line under the heading
  and leaves the results line to the switch and Sort by (Adrian, 0.12.1). The feed response
  carries `alertId` for the criteria on screen (stamped on in the controller, like `saved`, so
  the search itself never sees the member). Turning it off just turns it off: the "Alerts off ·
  Undo" line was cut as clutter. The sixth is refused with a 409 whose message is shown as it
  is, with a link to Settings. Its notes take their own line under the row (`basis-full`).
- **What a search is.** `research.saved_searches`: keyword (lowercased, single spaces) and type of
  paper. Sort and period are ignored. Unique `NULLS NOT DISTINCT`, so two keyword-only searches
  with the same words are one. ⚠️ An index on `evidence::text` fails: an enum cast is not
  immutable.
- **The weekly run.** `SavedSearchesService.runWeekly`, a repeatable job on the *ingestion*
  queue (`0 7 * * 1`, Europe/London), because it reads the corpus. One cut-off for the whole run
  from the database clock. For each active member it counts papers that **arrived** since the
  search's `last_alerted_at` **and were published in the year before**: arrival alone would
  include the historical backfill's 2001 papers. It then queues one `saved_search_digest` job on
  the notifications queue (id per member and week) and moves the searches on. A week with
  nothing new sends nothing and still moves them on.
- **Delivery.** Notification type `weekly_digest`, the enum value unused since S10, so no enum
  migration. Defaults: in-app, email and push on (push reaches only a phone switched on). The
  email names each search, its count, its five strongest new papers by `intrinsic_score` and a
  link to the rest. ⚠️ **No total anywhere**: a paper matching two searches would be counted
  twice. Push says only "New papers for your saved searches", pinned by `verify:push`.
- **Run it now.** `POST /v1/admin/research-feed/saved-search-alerts`, safe to repeat: a second run
  finds nothing new. Locally, set `last_alerted_at` back a few weeks first.
- **Managing them.** Settings › Notifications lists the searches (`#alerts`) with Remove. Saved
  searches are cleared by the pilot clear-down like saved articles.

## Historical backfill (`/admin/research-feed/backfill/*`)

Andrew wants 25 years of literature. The twice-daily ingest cannot reach it, and the reason is
not a setting: **both adapters fetch one page of 100 results per query** and move a cursor
forward. That is right for "what is new since yesterday" and useless for history — widening the
window returns the newest 100 papers of 25 years, nineteen times over, about 1,900 articles.

`research.backfill_slices` (migration 0050), `BackfillService`, `ArticleSource.fetchWindow`,
and the `backfill` queue job.

- **A slice is one source × one query × one year**, and is both the unit of work and the unit
  of restart. Its page cursor is committed after every page, so an interruption costs a page;
  a failure costs one year of one query rather than the whole exercise.
- **Deep paging, not `page`.** Europe PMC's `page` stops working past 1,000 results, which a
  25-year window passes on its first query — "low back pain" alone has 36,906. It uses
  `cursorMark`, OpenAlex uses `cursor`, and the end of the road is the token repeating (Europe
  PMC) or an empty page, never a short page: the last page is usually partial.
- ⚠️ **OpenAlex is phrase-quoted in `fetchWindow` and not in `fetchSince`.** Its
  `title_and_abstract.search` tokenises an unquoted phrase, so "return to play" matches
  anything containing all three words — **97,390** works against **9,681** for the phrase. At
  incremental scale that is a handful of papers a day; across 25 years it is a hundred thousand
  irrelevant records that every future reclassify would walk.
- **Newest year first.** A backfill stopped early — because it is too big, too slow, or not
  wanted after all — has then collected the years a member is most likely to ask for.
- **The job enqueues itself.** Each run takes `PAGES_PER_RUN` pages and queues the next, so the
  work is a chain of short jobs rather than one long one holding the only worker slot. Stopping
  it is draining the queue.
- ⚠️ **`done` is the kill switch for the whole import, not a status line** — the chain only
  continues while a run reports *not* done. It used to report done whenever it could not select
  a slice **this second**, and those are different questions. On **2026-10-07 at 16:21** OpenAlex
  hit its daily quota and went into `coolingUntil`; the slice query excludes a resting source;
  Europe PMC's last slice (2001) was sitting in `running` and was not yet ten minutes stale. So
  a run with **479 slices pending** answered "done" and the chain stopped — empty queue, no
  failed job, nothing in the log. It stood still for **42 hours** and was found by counting rows
  while answering "where is the ingest up to?". `chainNextStep` now separates the two: only an
  empty worklist ends the chain, and anything else returns a `retryInMs`. Pinned by
  `npm run verify:backfill-chain -w apps/api`, which fails six of seven checks against the old
  behaviour.
- ⚠️ **A self-enqueuing chain has nobody watching it**, which is why `BACKFILL_SWEEP_JOB` now
  does: every 15 minutes it asks whether there is outstanding work with no backfill job waiting,
  active or delayed, and starts one if so. Two of this import's three deaths were a chain that
  simply stopped, and both times the only symptom was an empty queue — indistinguishable from
  success. The sweep starts a chain and never a second one; concurrency is 1, but two chains
  would still double our request rate at two free public APIs.
- **A long cooldown is re-checked, not slept through.** `MAX_RETRY_MS` caps a wait at ten
  minutes even when OpenAlex asks for 9,051 seconds, because `coolingUntil` is in memory and a
  deploy in the meantime clears it — the source is usable long before the timer says.
- ⚠️ **`YIELD_EVERY = 5`**, for the reason the reclassify outage taught: work that holds the
  event loop stops BullMQ renewing the job lock, the job is judged stalled, and the retries
  take the API with them. Measured during a live run, worst `/health` latency was **21 ms**.
- ⚠️ **A slice abandoned mid-run is re-taken after `STALE_AFTER_MINUTES`, and is *preferred*
  over a fresh one.** Found by killing a run during testing: the slice stayed `running` and
  nothing would ever pick it up, so the year was silently abandoned with its cursor committed
  and no error anywhere. Resumability that only survives a clean stop is not resumability.
- ⚠️ **OpenAlex is metered, and needs `OPENALEX_API_KEY`** (a Fly secret, found 2026-10-17).
  Without a key, every request "shares one free daily budget ($0.10) with everyone on your
  network's IP address", and a list page costs $0.001. On Fly's shared IP the midnight ingest got
  in just after the reset, and the backfill spent the remainder within minutes. Every request
  after that was a **401**, which the backfill used to treat as permanent: 174 slices were written
  off between 15 and 17 October, and migration `0055` requeued them with their cursors kept. A key
  gets its own $1/day (about 1,000 pages). A 401 is now **retryable, and rests OpenAlex until
  00:05 UTC** (`restUntilBudgetResets`). Every OpenAlex response's `meta.notice` names the problem
  if the key ever goes missing, and the API logs a warning at boot.
- ⚠️ **A rate limit is a wait, not a failure — and 150ms is left between pages.** The first
  live run asked OpenAlex for pages as fast as it could store them, was rate-limited within
  minutes, and wrote off **67 slices** as `failed` — 67 source-years of literature silently
  abandoned, because nothing retries a failure. Europe PMC beside it did not drop a request.
  Now: the adapter honours `Retry-After` and backs off exponentially, a refusal about *this
  moment* (429, timeout, reset socket) returns the slice to `pending` with its cursor, and only
  a fault about *this slice* writes it off. `verify:backfill-retry` pins that classification.
  The delay costs about twenty minutes spread across ten hours, against two public APIs we use
  for free at a volume they are entitled to object to.
- ⚠️ **A long `Retry-After` is a quota, not a pause — never sleep on it.** The first fix for
  the rate limiting honoured the header literally; OpenAlex asked for **9,051 seconds**, and
  because the worker has a single slot that one sleep stopped the entire backfill, Europe PMC
  included, and would have outlived its BullMQ lock many times over. Anything past
  `MAX_BACKOFF_MS` (60s) is now reported rather than waited on: the slice returns to `pending`,
  the **source** is rested until the clock runs out, and the other source carries on. The rest
  period is held in memory, so a restart spends one request rediscovering it — cheaper than a
  table, and far cheaper than letting every slice of a rate-limited source take its turn to be
  refused.
- ⚠️ **5xx is the server struggling, not the slice being wrong.** The first classification
  wrote a 500 off permanently, reasoning that a source erroring on one query would do it again.
  That holds for a **4xx**, which is about the request; it is wrong for a **5xx**, which is
  about the server. After the quota burst OpenAlex answered 503 all night and **80 more slices
  died** — while Europe PMC beside it took 92 without a murmur. 5xx now backs off in-request,
  then rests the source and returns the slice to `pending`.
- **The page delay is per source** (`ArticleSource.pageDelayMs`), because they are not alike.
  Europe PMC runs at 150ms; **OpenAlex at 2 seconds** — half a request a second, far under any
  published limit. The backfill is a one-off that may take as long as it likes, so there is
  nothing to buy by hurrying, and hurrying has already cost two nights.
- ⚠️ **The rested-source filter must bind as an array, and a hand-rolled cast does not.**
  Written as `${column} <> all(${resting}::text[])` it bound the JS array as a *scalar*,
  Postgres got `('open-alex')::text[]` — an invalid array literal — and **every** `runNext`
  threw the moment a source was actually rested. BullMQ retried twice, gave up, and nothing
  re-enqueues a failed job, so the import stopped dead with 886 slices to go and no error
  anywhere a person would look. It sat at 55,592 articles for over an hour before anyone
  noticed. Use `notInArray`. `verify:backfill-query` pins it by inspecting the generated SQL,
  which needs no database — the only way to catch this, since a healthy local run never rests
  a source and so never executes the branch.
- **A dead chain is silent.** Nothing re-enqueues a failed job by design, so "the import has
  stopped" looks exactly like "the import is between jobs". Check
  `select max(updated_at) from research.backfill_slices` against the queue's `failed` count
  rather than trusting that it is still going.
- **Plan and run are separate calls** because planning is free and running is not. The plan is
  a row count you can look at before a single request goes out. Replanning is safe — it adds
  missing slices and never resets one that has run.

### ⚠️ Scale, measured 2026-10-05

| | Articles |
|---|---|
| Now (~6 months) | 6,498 |
| Europe PMC, 25 years, 19 queries | ~144,000 |
| **OpenAlex, 25 years, 8 of 19 queries, phrase-matched** | **308,077** |

So the real 25-year corpus is **450,000–600,000 articles — 70–90× what is there now**, not the
180–200k first estimated from Europe PMC alone. At the measured rate (≈33 articles/second
locally, including fetch, upsert and classification) that is **4–5 hours locally** and likely
8–12 on a shared Fly VM.

Storage, from the measured 6.9 KB per article: **~3.5 GB** for the articles table. The volume
was extended 1 GB → **10 GB** on 2026-10-05 to take it. ⚠️ **Fly volumes extend but never
shrink.**

⚠️ **The ongoing cost is the reclassify, not the backfill.** Classification happens inline on
ingest, so the backfill pays for itself once — but every later taxonomy change reclassifies the
*whole* corpus, and Andrew revises the vocabulary regularly. At 6.5k articles that is minutes;
at 500k it is hours, on the job that has already caused one 90-minute outage.

A cheaper shape, if that trade is unattractive: **25 years of systematic reviews, meta-analyses
and RCTs only**, which is 13% of the volume (~22,000 articles) and keeps everything tractable,
with the rolling ingest continuing to take everything recent.

## Clinical interests and the personalised feed (S8b)

`community.member_interests` (handle-scoped, weighted) plus `GET/PUT /v1/research-feed/interests`,
`GET /v1/research-feed/interest-options`, and screen F5 at `/settings/interests`.

- **The picker offers the whole taxonomy, through the composer's `TagPicker`.** Two earlier
  versions offered only the ~120 tags with the most articles behind them — first ordered by
  frequency, then alphabetically — on the reasoning that a tag matching nothing is a dead
  end. **That inverts how a member thinks.** Someone specialising in hand therapy or
  paediatric sport picks *their area*, not whatever happens to be common, and the frequency
  cut silently removed their specialty from the screen. The corpus is also a four-month
  snapshot, so the cut baked a transient state into what a member was permitted to care
  about. Reusing the composer's control also deleted ~200 lines of bespoke picker that had
  already drifted twice.
- **Article counts are deliberately absent from the picker.** "Nothing matches yet" is a
  fact about today's corpus, and the feed's `fallback` mode is where it is true — choosing
  *Wrist sprain* with zero articles gives the general ranking and an explanation, rather
  than a number quietly discouraging someone from their own specialty.
- **An interest covers its whole subtree**, the same as a tag filter in search. This was a
  plain `tag_id in (…)`, so following *Ankle* matched only articles tagged literally "Ankle"
  — 17 of the 24 in its 13-node subtree, missing Lateral ankle sprain and Chronic ankle
  instability. Inconsistent with search, and with the composer's picker, which drops an
  ancestor when a descendant is chosen *because* it assumes query-time broadening. Weight
  propagates down from the tag actually chosen.
- **The picker searches synonyms, not just names.** Where the taxonomy scatters a concept —
  "quadriceps" lives under three different parents and has no node meaning it — an
  administrator can group it by putting the word on each tag. If picker search ignored
  synonyms that would look like it had failed when it had worked, and the wrong conclusion
  would be drawn about the tool.
- **The interest cap is 100, not 30.** The old number was arbitrary and bit on first real
  use: Andrew's own criteria needed eight chips for "quadriceps" alone. Subtree expansion
  has since made broad areas cost one selection.
- **The feed's ranking swapped one term.** With interests it sums
  `member_interests.weight × article_tags.confidence` over matches and restricts to them;
  without, it keeps the flat "is it placeable at all" nudge. That swap is exactly the seam
  S8a was built around — the classification was already stored, so this is a join, not a
  text match.
- **Three modes, and the screen says which.** `personalised`, `general` (no interests), and
  `fallback` — interests set but nothing in the corpus matches them yet, which falls back to
  the general ranking rather than showing an empty screen that looks broken. The Feed
  explains itself only when it is *not* personalised, and links to the picker there, because
  that is the moment a member wants it.
- **Weight is stored but not exposed.** The picker sets everything to 1; the scoring already
  multiplies by it, so degrees of interest become a UI change rather than a migration.
- **The set is replaced whole, not upserted per tag.** The picker always knows every
  selection; a partial update would make "I deselected that" a second kind of call. Capped
  at 100 — selecting most of the taxonomy expresses the same thing as selecting none.

Verified end to end: with no interests the feed is `general`; setting *Achilles
tendinopathy* turns the whole first page into Achilles articles and reports `personalised`;
an interest with no articles behind it reports `fallback` with 20 articles rather than none;
clearing returns to `general`.

## My Research — the criteria panel (Andrew's review item 6, redesigned after testing)

My Research carries a **criteria panel** — keyword, type of paper and period — and shows
**nothing until something is asked**. Since November 2026 it is the only way to search the
literature: the magnifying-glass search over both corpora was removed, and Discussions has its
own panel (see "Search and tag filtering").

`community.feed_preferences` (migrations 0046 and 0048, one row per handle), `FeedFilters` on
`FeedService.list`, `GET/PUT/DELETE /v1/research-feed/preferences`,
`apps/web/src/lib/feed-filters.ts` and `apps/web/src/app/(app)/feed/FilterPanel.tsx`.

- ⚠️ **No personalisation, by decision.** The first build of this ranked on the member's stored
  clinical interests, let the panel override them with a tag row, and wrote that row back as
  the interests when you saved. Testing changed the thinking: **interests play no part in what
  My Research displays.** Two members asking the same question now get the same page, and
  `FeedService.list` takes no handle at all.
- **The taxonomy still earns its keep.** Articles are classified against it on ingest, which is
  what puts the chips on a card. Only the *member-relative* half has gone.
- ⚠️ **Coming back resumes; arriving with nothing prompts.** A bare `/feed` reapplies the
  criteria last used, so leaving for Discussions and returning does not throw away what you
  were reading. Only a member with *no* criteria gets the empty screen, and for them the panel
  opens itself, because there is nothing else on the page to do. An explicit Apply always
  closes the panel, even one with no criteria set.
  An earlier build cleared on every arrival; Adrian after using it: "you may well want to enter
  criteria and start browsing the content but need to do something else and return later."
- ⚠️ **Resuming is not a write.** The API records criteria only when `f=1` is present, which
  only Apply sets — so a bare `/feed` reapplying them cannot overwrite what it is resuming.
- ⚠️ **`f` is stripped from `storageKey`.** The same criteria must produce the same key whether
  they arrived through Apply (`?f=1&q=…`) or through resuming a bare `/feed`; otherwise leaving
  the tab and coming back lands on a different scroll history and the pages the member had
  loaded are not replayed — which is the whole point of resuming.
- **The summary says "Search", not "Filter".** Filtering is what it did when this screen had a
  feed of its own to narrow, and it has not had one since interests came out. Two labels, because
  the control does two jobs: **"Search"** with nothing set, **"Search: …"** with the criteria once
  something is.
- ⚠️ **`?f=1` is load-bearing and the API ignores it.** It is how Apply says "this URL is a
  search", so an Apply with every field left empty — meaning *the whole corpus* — is
  distinguishable from an untouched visit. It is declared on the DTO only because the
  validator rejects unknown parameters.
- **`for_you` became `recommended`** (migration 0048 moves the stored value and the CHECK).
  The ordering is evidence weight, recency decay and the taxonomy bonus — a judgement about the
  paper, identical for every member. "For you" named the interest-match term that no longer
  exists, and keeping the word would promise a personalisation that is not happening.
- **The baseline is `newest`** (migration 0049 moves the column default to match). It is what
  Clear returns the panel to and what a sortless request gets, so the three places that express
  it — the DTO fallback, the service fallback and the column default — all say the same thing.
  `feedFilterParams` now writes `sort` into every URL rather than omitting "the default": the
  default has already moved once, and a URL that leaves it out silently re-reads whatever the
  default happens to be that week.
- **Relevance is offered only with a keyword**, because `ts_rank` of an empty query is zero for
  every row; the API falls back to `newest` if it arrives without one, which also covers the
  member whose remembered criteria carry `relevance` after the keyword has gone.
- **Typing a keyword switches the sort to Relevance**, and clearing it switches back (the panel
  does it visibly; the API applies the same rule to a URL that omits `sort`). Andy's complaint
  was that a word buried in an abstract pulled in papers it was not about — which was an
  *ordering* problem, not a matching one. The index already ranks a title match far above an
  abstract one (weights A and B), and the default sort of Newest was throwing that away and
  interleaving the two by date. Measured on the corpus, relevance puts **18 of the top 20**
  "return to play" results in the title, and title hits average rank 44 against 357 for
  abstract-only — while leaving those reachable underneath, which dropping abstracts from the
  index would not.
  ⚠️ **The suggestion stops the moment the member touches the sort themselves.** The first
  version did not, and choosing Newest deliberately then typing one more character flipped it
  back — a control that argues with you. Clear resets that memory along with everything else.
  The alternative considered and rejected: indexing titles only, or an "include abstract"
  checkbox. Title-only keeps **9–65%** of matches — 9% for "return to play", 11% for "eccentric
  exercise" — so it answers a precision complaint by destroying recall.
- ⚠️ **The period is relative, never a pair of dates** (resolved at query time, constrained in
  the DTO *and* the table). Andrew asked for "year from/to"; an absolute range is wrong the
  moment it becomes a standing setting.
- **The options are 1 / 5 / 10 / 15 years, with a ceiling of 15** (migration 0051). They were
  1–5, which was generous when the whole corpus was four months old and every article carried
  the same year — and became the thing standing between a member and the depth they had just
  asked for, the moment the backfill started landing history.
  ⚠️ **Four places have to agree on that ceiling**: `FEED_PERIODS` and the clamp in
  `lib/feed-filters.ts`, `@Max` on the DTO, and the `feed_preferences_period_range` CHECK. A
  value past it is a 400, which the page turns into an error screen, so the parser drops it —
  `verify:feed-filters` pins exactly that.
- ⚠️ **"Any time" states the corpus's real coverage, computed rather than written down.**
  Andrew asked for the control to be explicit that older articles will not be found, and
  suggested a fixed "2000 onwards". A fixed year would have been wrong on the day — the corpus
  starts at **2001** — and wrong again every January. `GET /research-feed/coverage` reads
  `min(published_date)`, cached for ten minutes because it moves a year at a time at most, and
  the option reads "Any time (from 2001)". That replaced a note under the control saying older
  research was still being added, which was the same point made worse: it would have needed
  deleting by hand when the import finished.
- **The page says what it is for, under the heading.** A standing description lived there once
  and was removed as saying what the screen already demonstrated — true when this was a feed of
  articles, and false the moment it began starting empty. A first visit is a heading, a panel
  and nothing else, which explains itself to nobody. Andrew's wording, near enough verbatim.
  The old "set your criteria and press Apply" prompt in the empty state went with it: the
  heading now carries the explanation and the open panel is the instruction.
- **The control discriminates now.** Measured on live mid-backfill: Any time 55,592, Last 15
  years 55,592, Last 10 years 55,592, Last 5 years 55,247, Last year 16,888. The longer ranges
  converge because the corpus currently starts at 2020; they separate as the backfill deepens,
  which is what the note under the control says.
- **The last criteria used are remembered automatically**, and seed the panel next visit. They
  never *run* themselves — an unasked visit is still an empty screen — they just spare the
  retyping. This replaced a "Save as my settings" button: what you were last looking at is not
  a decision worth a button, and the button was one more thing to press.
  ⚠️ **It is a write on a GET**, which earns its keep by being narrow: only `f=1` without a
  cursor triggers it, so it records a deliberate Apply and not paging or a prefetch; it is an
  upsert of exactly what was asked, so twice is the same as once; and it is best-effort, so a
  failure to remember never costs the member their results.
- ⚠️ **Clear resets the controls; it does not navigate.** It was a link back to `/feed`, which
  looked broken the moment the panel began remembering: you pressed Clear, the page reloaded,
  and your previous keyword came straight back — because an unasked visit is exactly when the
  remembered criteria are applied. It now empties the fields where they stand, to blank / any
  type / any time / newest first. That is also why all four controls are React state: a
  `type="reset"` restores each field's *default*, and the defaults are the very thing Clear
  exists to get rid of.
- **The taxonomy chips are off on My Research cards** (`showTags={false}`), because the screen
  asks nothing of the taxonomy any more — a row of clinical chips under every result was
  evidence for a match the member had not asked for. **Search keeps them**, where a tag is
  still one of the filters, and so does the article detail screen.
- ⚠️ **Every value is sanitised before it leaves the page, not merely narrowed.** The API
  validates strictly (`whitelist` + `forbidNonWhitelisted`), so a value it refuses becomes a
  400, which `apiGet` throws and Next renders as an error page. **This took the feed down on
  the day it shipped**: `?tag=` reached the API as `each value in tag must be a UUID`. The
  parsing lives in `lib/feed-filters.ts`, a pure module, and `verify:feed-filters` pins it —
  including that a URL full of rubbish still counts as *asked*, so a bad value does not leave
  the member staring at a screen that looks untouched.
- **A 4xx from the API names itself.** `apiGet` used to throw "temporarily unreachable (400)"
  for everything, which is true of an outage and a lie about a rejected parameter. A 4xx now
  records the path and the API's own validation message; a 5xx keeps the old wording.
- ⚠️ **The infinite-scroll history is keyed by the criteria**, because a cursor is only an
  offset into one particular result set; and `loadMoreArticles` takes them bound in by the
  page, because a server action has no URL.
- **Apply shows a spinner while the results are on their way.** Apply is a real form
  submission, so the browser keeps the current page on screen while it fetches the next one —
  usually a virtue, nothing flashes, but a keyword search over 145,000 articles takes a second
  or more and for that second the screen looks like it ignored the press. The button becomes
  "Searching…" with a turning ring, announced once through `role="status"`; the ring is drawn
  from `currentColor` so it stays clear of the token rules, and reduced motion gets a ring that
  does not turn rather than nothing at all.
  ⚠️ **The pending flag is React state, never `button.disabled`**: disabling a submit button
  from inside its own submit handler cancels the submission in some browsers, while a state
  update lands after the handler returns, by which time the navigation has begun.
  ⚠️ **It is cleared on `pageshow` with `persisted`**, or going back lands on a document that
  was mid-submit when it was frozen, and the member returns to a button spinning for a
  navigation that finished long ago.
  ⚠️ **It cannot be seen locally.** The dev server answers faster than the state can paint —
  three attempts to catch it read the *new* page and reported nothing. It only shows if the
  navigation is blocked (`e.preventDefault()` from a listener added after React's) or genuinely
  slow, as live is. Do not conclude from a local run that it is broken.
- **A `<details>` and a GET form, not a modal and not client state.** Apply is a navigation, so
  a search is a real link — bookmarkable, sendable, undone by the back button — and the page
  stays a server component. `<details>` gives the keyboard, the disclosure semantics and the
  no-JavaScript case for free; the panel animates a collapsing grid track on reveal
  (`.filter-panel` in `globals.css`), the one technique that works at any content height.
- ⚠️ **The three dropdowns share one line and are `text-sm`, below what the input-zoom guard
  asks for** (`input-zoom-allow` on each). A chosen option was truncating in a third of a
  phone's width, so Adrian asked for the smaller font. The trade is the one that guard exists
  to prevent: **iOS Safari zooms the page when a control under 16px is tapped.** It is least
  bad on a `<select>`, which opens a native picker rather than a keyboard, so the zoom is brief
  and nothing reflows under a caret — but if it annoys on device the fix is shorter option
  labels, never a viewport lock.

**`/settings/interests` was removed** (Adrian, 20 October 2026), along with its row in Settings
and the onboarding line promising interests "once the research feed arrives". Nothing had read
`community.member_interests` since My Research dropped personalisation, and on live the screen
had begun answering "page not found". The table and the API's interest routes are left in place,
unused, so the decision can be revisited without a migration.

Verified in a real browser at phone width: an untouched visit is open with no articles and the
"set your criteria" prompt; Apply closes the panel and returns results; Apply with nothing set
returns the whole corpus; a query matching nothing says so distinctly; and setting a clinical
interest changes neither the count nor the first result. Old bookmarks carrying `sort=for_you`
or a stray `tag=` still render 200 because the parser drops what it no longer understands.

## Category colours

The content-type label on a post card is drawn in its own hue, so a list is scannable
without reading every label. Values and the palette rationale are in the style guide
(§2.1b); the mechanics worth knowing here:

- **`categories.colour` stores a token key (`teal`), never a colour.** The value differs per
  theme, so a stored hex would freeze every category to whichever theme it was picked in —
  and would put a raw colour outside `globals.css`, which the design-token guard exists to
  prevent. `categoryColour()` in `apps/web/src/lib/category-colour.ts` is the only place a
  key becomes a `var()`, and it allowlists the five: an unrecognised key from the database
  can never reach the DOM as a colour, so a typo in the admin console (S13) cannot inject
  CSS into a `style` attribute.
- **Not keyed on name or id.** Name is out because EPIC-J lets an administrator rename a
  category and "a rename must not quietly change behaviour" — the rule the `post_type`
  column already exists to honour. Id is out because `categories.id` is `defaultRandom()`,
  so local and live have genuinely different ids for the same category. Migration `0020`
  backfills by name once, pinned to the seeded vocabulary, the same way `0018` did.
- **Null falls back to `--color-accent`**, which is what every category looked like before
  this, so a category added through EPIC-J before anyone picks a colour renders correctly
  rather than invisibly.
- **`<option>` colours are progressive enhancement.** Desktop browsers honour them; iOS and
  Android draw the open list with their own native picker and ignore them entirely. What
  works everywhere is the colour on the *closed* control, which both category selects set.
  Colouring the open list would mean replacing the `<select>` with a custom listbox, and the
  search form is deliberately a no-JS GET form — not a trade worth making for this.
- **`:root { color-scheme: light dark }` is why the native picker now matches the app.**
  Without it the browser assumes a light-only page and draws its own widgets to suit: on a
  phone in dark mode the category dropdown came up white-on-black against a light-styled
  control, while desktop showed black-on-grey. It governs scrollbars and date pickers too.

## Search and tag filtering (S7, part)

`GET /v1/search?q=&tag=&type=&sort=&cursor=` (EPIC-C §4), used by the Search panel on
`/discussions` (`discussions/SearchPanel.tsx`, `lib/discussion-filters.ts`). The personalised
feed — the rest of S7 — is **not** built.

**One search per tab (Adrian and Andrew, November 2026).** There used to be a combined screen at
`/search`, behind a magnifying glass in the app bar, with Discussions and Papers tabs. Andrew's
testing showed its tag filter working against him on papers: "medial tibial stress syndrome"
found 194 papers, and picking Leg (Posterior) and Leg (Anterior) cut that to 10, none of them
systematic reviews. Papers' tags are machine-assigned and 39% of papers have none, and My
Research had become the better way to search the literature anyway. So the combined screen went:

- **`/search` is now only a redirect**, to `/discussions` or, for `?in=papers`, `/feed`, because a
  search was always a URL and members may have one saved. `GET /v1/research-feed/search` and
  its tag filter are gone.
- **The two panels match** (December 2026). Both close to "Search: hamstring rehab", and both show
  `ResultsBar` above the results: the count, and Sort by, which applies at once. Discussions has
  a keyword and nothing else; the type filter, the tag picker and My Research's "Recommended"
  order are gone. Two differences stay, on purpose: Discussions starts shut (it has a list to
  show) and remembers nothing (an old search would hide what is new).
- ⚠️ **The URL is parsed, not read** (`parseDiscussionFilters`, guarded by
  `npm run verify:discussion-filters -w apps/web`): a value the API refuses is an error page.
  Unlike My Research, a URL whose criteria don't survive is the plain list, not an empty search.
- **Infinite scroll is keyed by the criteria**, as on My Research: a search pages by offset and
  the list by keyset, and replaying one's cursors against the other splices in the wrong pages.

**Same-named tags (Andrew, November 2026).** 83 names are used by more than one tag. Each copy has
a `label` shown through `tagText` on cards and in the picker: *Foot (muscles)*, *Foot
(conditions)*. Display only: `name` is what matches a paper, so never qualify a name to
disambiguate it (Knee MCL went from 25 papers to 2). Nine names (Foot, Thigh, Forearm, Sacrum,
Ilium, Ischium, Coccyx, Pubis, Acetabulum) are one area with `search_area` set, so picking any copy
searches them all; Disc bulge in the neck and lumbar spine stay separate. An admin adding a
same-named tag must add a label too: the guard for that is in `0065`, not in the admin screen.

**A discussion is searched as one document (December 2026):** its title, text, tags and answers.
"Knee rehab" finds a post tagged *Knee* that says "rehab". A tag answers to the headings above it
too, so "knee" finds *Anterior cruciate ligament*; that replaces what the tag filter's subtree
did. Results come in order of where the words were found: title, text, tags, answers.

- ⚠️ **Headings lose their structural words** (`HEADING_WORDS`: conditions, muscles, joints and so
  on), or "conditions" alone would reach 497 of 1,274 tags. A tag's own name keeps them.
- ⚠️ **A tag has one place in the tree**, so "ankle" does not find *Achilles tendinopathy*, which is
  under Lower Leg. The fix is a synonym on the tag.
- ⚠️ **Every published post's document is built for each search.** Fine for thousands of posts; past
  that, store and index it. Renaming a tag would have to refresh every post beneath it.
- The API still takes `tag` and `type`, but nothing in the web app sends them, and old links
  carrying only those land on the plain list. The notes below on tag filters and browse mode
  describe that remaining API path.

Things worth knowing before changing any of it:

- **A tag filter expands to the tag's whole subtree.** Filtering on "Lower Limb" must find
  a post tagged "Achilles tendinopathy". This was the bug that prompted the work:
  `GET /v1/posts?tag=` did an exact match, so every parent region returned **0 posts**
  while 32 sat beneath it. The composer's picker drops an ancestor when a descendant is
  chosen — deliberately, so a post never carries both — and that only works if broadening
  happens at query time. It now does, in both the list and search.
- **A materialised CTE builds the candidate set, and `AS MATERIALIZED` is load-bearing.**
  The first cut wrote `(indexable disjunction) AND (expensive re-check)` and assumed the
  planner would use the GIN index for the first half. Measured at 50,000 posts it did not:
  a sequential scan of every row with a correlated subquery run 50,065 times, **287ms** of
  database time. Forcing the cheap half to run first and produce a small set is what makes
  the index count. Category *names* are no longer matched — that cost a second full scan
  and duplicated the category dropdown next to the search box.
- **Any one of the three controls is a search; `q` is optional.** A category or a tag
  subtree is a perfectly good thing to ask for, and there are no words that express it
  better — requiring the free text meant "everything under Achilles tendinopathy" was
  unreachable, and typing something to satisfy the box could only narrow what was asked
  for. Only the *empty* search (no text, no filters) returns nothing, because that is the
  Discussions list. **Browse mode needs its own candidate set** for the reason in the
  previous point: with no text predicate to lead with, the tag filters are correlated
  `exists` subqueries and the planner will happily scan every published post to run them.
  So the most selective filter opens instead — a tag subtree via `post_tags_tag_idx`,
  otherwise the category via `posts_category_idx` — and the outer `WHERE` still applies
  every filter, so the CTE only ever has to be a superset. Ordering is recency, not
  relevance: there is nothing to rank against, and kudos does not lead here for the same
  reason it only nudges above.
- **Spelling correction first, then the trigram fallback** — see "Spelling correction" below.
  `pg_trgm` (migration `0019`) runs only when the tsquery *and* its corrected spelling both
  matched nothing. The response says `didYouMean: true` and the screen says so, because
  presenting a fuzzy match as an exact one is worse than the miss.
- **Offset paging, not the keyset cursor the lists use.** A keyset cursor needs a stable
  indexed sort key; this sort is a computed relevance score, which is neither.
- **Measured at 50,067 posts** (synthetic bulk, since removed): typical queries 5–10ms
  end-to-end, a term matching 10% of the corpus 83ms, the trigram fallback 43ms. Postgres
  FTS is comfortable well past the volume this platform will see for a long time. The next
  lever, if it is ever needed, is a stored tsvector on `posts` covering tags as well as
  title and body, maintained by trigger — one index, one predicate, no per-row rebuild.
- **Synonyms are wired but unpopulated.** A tag contributes `name || synonyms` to every
  match — same tag, more of the words people use for it, not a second mechanism. Proven by
  putting `{MTSS, shin splints}` on one tag: both queries went from **0 hits to 2**, and
  the top hit was a case titled *"Diffuse medial shin pain in a military recruit"*, which
  contains neither phrase and was found entirely through its tag.

  **Seeded 2026-08-05** (migration `0025`), from Andrew Renshaw's news-feed criteria checked
  against the live corpus one term at a time. The gap was overwhelmingly **naming, not
  coverage** — the articles were already ingested and the classifier could not see them
  because the tag names are not the words clinicians write:

  | | Articles containing it | Tagged before | Tagged after |
  |---|---|---|---|
  | "anterior cruciate" | 211 | 17 | **216** |
  | "rotator cuff" | — | 20 | **167** |
  | "low back" | 77 | 1 | **50** |
  | "quadriceps" | 41 | 2 | **18** |

  Corpus coverage went **653 → 797 of 1,441 articles (45% → 55%)** and matches 1,587 → 2,055,
  from about forty lines of SQL and no refetch. Precision held: every one of the 50 Lumbar
  Spine and 216 ACL articles genuinely contains the term.

  Most tags still have `synonyms = '{}'`. **This needs Andrew, not code.** Maintenance is screen **G8**
  (`/admin/config/tags`, S13) where synonyms are a field on the tag editor — the screen
  spec is explicit that this is *not* a separate screen. Until S13 lands, seed them by
  migration the same way Andrew's taxonomy itself was seeded; don't block on the admin UI.

### Spelling correction (both keyword searches)

Andrew, 2026-10-10: *"ankle ligament testing return ti sport"* found nothing, and with the
typo fixed it "worked brilliantly". Every search ANDs its words, so one stray word empties the
page however good the rest are. The Discussions search and the My Research
keyword both retry an empty search with the words spelt right, and say so:
*Nothing matched "…ti sport". Showing 12 papers for "ankle ligament testing return sport".*

`apps/api/src/search/` — `spelling.ts` is the pure half that decides (guarded by
`npm run verify:spelling -w apps/api`), `SpellingService` asks the database. Before changing it:

- **It corrects words, not results.** Each unknown word is replaced by a near dictionary word
  or dropped, and then the *ordinary* search runs on the corrected text. What comes back is an
  exact match for a query the screen can show. That is why the research side has this but
  still no trigram fallback (a near-miss across abstracts is noise).
- **The dictionary is `research.spelling_dictionary`** (migration `0054`): words from paper
  **titles** (in ≥2 titles) and **tag names and synonyms**. ⚠️ **Never add post bodies, or
  anything else a member wrote.** A correction is displayed, so every word in the dictionary
  can be shown to anyone who mistypes something near it. Member text would put a misspelt
  patient detail, or a word from a removed post, one typo away from everyone. Titles rather than
  abstracts for cost: 0.2 s against 2.9 s on 16k articles locally, on a database that has been
  OOM-killed before.
- **"Known" means in the dictionary by stem, not "appears in the corpus".** Across 144,000
  abstracts almost every typo appears somewhere: Andrew's "ti" is in seven, as titanium. A
  word that counts as known is never touched. The forum also trusts any word its own posts or
  tags contain.
- **Nearest, then commonest.** Trigrams only build the shortlist. Edit distance (with swapped
  letters counted as one edit) chooses, and paper count breaks ties. Similarity alone chose
  "liga" for "ligamnet" and "ankh" for "ankel". ⚠️ **Every one-edit word is also looked up
  exactly** (`singleEdits`), because a swap breaks most of a word's trigrams: on live, "retrun"
  shared more with "retro" and "retrospective" than with "return", which fell outside the
  trigram top ten, and Andrew was offered "retro sport". Words under four letters are never guessed
  at, only dropped. Negated words (`-runner`), `or`, and codes with digits or symbols (`T2`,
  `ACL-R`) are never touched.
- **The forum only suggests words a discussion contains**, so a correction never trades one
  empty page for another. That can mean a word the literature knows is dropped for the
  forum: "propioception ankel" searches the demo posts as just "ankle".
- **Stateless, so paging needs no help.** The pager and infinite scroll send the query as
  typed. Every page re-derives the same correction, and the remembered My Research criteria
  keep what the member typed. For the same reason the forum no longer returns early on an empty
  page past the first, which had also broken *More* on every trigram result.
- **Refreshed after every ingest run** (`IngestionService.runAll` → `SpellingService.refresh`,
  `REFRESH … CONCURRENTLY`, never throws). A renamed tag is a correction target from the next
  run, and is found when spelt right in the meantime.

### Search abbreviations (both keyword searches)

Andrew, 2026-10-21: *"Achilles rehab"* found 8 papers and *"Achilles rehabilitation"* 721.
Words match by stem, and "rehab" is not a stem of "rehabilitation". The 291 links he
decided (`docs/2026-10-21-search-abbreviations-draft.md`) live in `community.search_abbreviations` (migration `0060`), and
every keyword search rewrites its query through them. Locally: *Achilles rehab* 0 → 65 papers,
*ACL rehab* 7 → 462, *physio* 14 → 4,284.

- **Use `searchQuery(term)`** (`apps/api/src/search/query.ts`) wherever a keyword search would
  write `websearch_to_tsquery('english', term)`. It is `(select community.search_tsquery(term))`,
  which is `ts_rewrite` over the view `community.search_rewrites`. ⚠️ Keep the scalar subquery:
  it makes the rewrite an InitPlan that runs once and can still drive the GIN index. Called bare,
  it can re-run the whole rule table for each row a recheck touches.
- **An abbreviation is one-way, a pair of names is two-way** (`two_way`). *ACL* also finds
  "anterior cruciate ligament". The reverse is off, because case is gone by the time a word is a
  lexeme: linking TENS back made the full term find every "tens of thousands", and PASS would
  have found every "pass". The reverse was worth about 3% anyway, since papers spell an
  abbreviation out beside it. *Patrick's test ↔ FABER test* has no such collision and goes both
  ways.
- **Targets are parsed like a member's query, alternatives as phrases.** An unquoted "return to
  play" is `'return' & 'play'`, so that is the target, and it is recognised inside a longer
  query. What gets added is the phrase, so it is no looser than the term it stands for. Hyphens
  and dashes count as spaces on both sides: the phrase `single leg squat` matches both
  "single-leg squat" and "single leg squat". A quoted phrase is not rewritten.
- **Rewrites chain.** A term added by one rule can be rewritten by a later one, so a member
  gets the closure of the links (`physiotherapist → physio → physiotherapy`). That is safe while
  two-way pairs stay between names for the same thing. Don't make a two-way pair of a term and
  a *place* it is tested at: that is why *Tinel's sign ↔ cubital tunnel* was held back.
- **A negated word is expanded too**, so `knee -ACL` now also excludes papers that only say
  "anterior cruciate ligament".
- **It costs what the bigger search costs.** Ranking *physio* over full abstracts took 240 ms
  locally against 110 ms for *physiotherapy*, because it now matches and ranks more papers.
  The rewrite itself is about 5 ms.
- **Spelling correction runs less often.** It only runs when the exact search is empty, and an
  expanded query is empty less often. *"rehab ti sport"* now finds the one paper with "rehab",
  "ti" and "sport" instead of correcting to "rehab sport".
- ⚠️ **S&C cannot be a row** (migration `0063`). "S&C", "S+C" and "S and C" all parse to the lexeme
  `c`, so a row would attach strength and conditioning to "vitamin C". `search_tsquery` turns those
  spellings into a quoted phrase before parsing. Keep it one phrase: websearch `or` does not group,
  so `"a" or "b" rehab` stops requiring rehab. Try a change in a transaction with a word either side.
- **Adding a pair is an insert** into `community.search_abbreviations`; it takes effect on the
  next search, with nothing to reindex. There is no admin screen for it yet.
  The first two added this way came from Andrew's testing (migration `0061`): *shin splints ↔
  medial tibial stress syndrome* and *hip replacement ↔ hip arthroplasty*. Common names like
  these are the gap the abbreviation list did not cover, so ask for them.

## Demo data (`npm run seed:demo -w apps/api`)

Rebuilds the demo corpus: **wipes every post, answer, kudos, report and moderation
action**, then inserts a fresh one. It does *not* touch `identity.members`,
`community.handles`, the categories or the clinical taxonomy — accounts are how people
sign in, including the admin allowlist, and the vocabulary is seeded by migration.

Point it anywhere with `DATABASE_URL` / `REDIS_URL`. It is deterministic: the same seed
value gives the same corpus, so a search result that moves between runs is a code change
rather than fresh dice.

Current shape — **67 posts** (55 questions, 12 case discussions incl. one draft and one
`needs_correction`), 260 answers and replies, ~930 kudos across 15 handles, 30 distinct
tags, 3 reports (open / dismissed / actioned).

The corpus is sized and shaped for the **search and filtering** work rather than for
volume, and each property is there for a reason worth keeping if you edit it:

| Property | Why |
|---|---|
| >60 posts | `DEFAULT_PAGE_SIZE` is 20; a keyset cursor that drifts or repeats only shows up past page 2 |
| Terms in title-only, body-only, and both | `posts.tsv` weights title (A) above body (B) — untestable if every term appears in both |
| Both "ACL" and "anterior cruciate ligament"; "patellofemoral" and "runner's knee" | EPIC-C §4's planned synonym dictionary has nothing to prove against a corpus using one form |
| Tags on 7 posts down to 1, and many on none | A filter that silently ignores its argument still looks right against a flat distribution |
| Uneven categories (General 30 … Equipment 7) | Same reason |
| A few handles with high standing | So the grey author totals beside a handle vary visibly across the corpus |
| Unanswered threads, zero-kudos posts | An empty state is a state |

**Every active handle takes part, real ones first** — the founders included. They had
handles and were never used, so they showed up in the app as members who had never posted,
answered or awarded anything, which is the one view of the product nobody needs to test.
Reporters vary too, and a report never points at its own author's content.

Demo members are **fully onboarded** (`anonymity_acknowledged_at` set), so you can sign in
as one and see the app as another member. The first cut left that null and the effect was
invisible until someone tried: `requireAppAccess` bounced all fourteen to onboarding, so
they were authors of content they could never see.

**Tag hints are matched by name against the seeded taxonomy, and a hint that matches
nothing is skipped rather than failing the run** — Andrew's vocabulary can be re-cut
without this file being told. That tolerance hides typos, so if a tag you expect is
missing from the corpus, check the name really exists (`Knee Joint`, not `Knee`;
`Achilles tendinopathy`, not `Achilles tendon`).

It writes each handle's `insightful_total` and `useful_total` (and so the generated
`kudos_total`). It no longer touches Redis: the `kudos:leaderboard` mirror was removed with
the top-contributor badge in October 2026, so Postgres is the only store of standing.

## Design tokens

`packages/design-tokens` is the source of truth for colour, type **and geometry** values
(spacing, layout, radius, elevation — style guide §4 and §5);
`apps/web/src/app/globals.css` is **generated** from it between `@tokens:start` /
`@tokens:end` markers. Edit the package, run `npm run tokens:build`, commit both — CI runs
`tokens:check` and fails if the CSS was hand-edited instead. See that package's README for
why the values live outside the CSS (short version: CSS does not transfer to a non-CSS
client, and the decisions are worth more than their CSS expression).

Reference every token through `var()` in a style prop — `style={{ borderRadius:
'var(--radius)' }}` — the same way colours already are. Tailwind utilities stay Tailwind's.

### Geometry tokens are not in `@theme`, and three are renamed

Tailwind v4 reads `@theme` namespaces as *utility scales*: `--radius-*` defines what
`rounded-*` means, `--container-*` defines `max-w-*`, `--breakpoint-*` defines responsive
variants. Declaring the style guide's geometry there would rewrite utilities the app
already uses, so it is emitted as a plain `:root` block instead.

**Staying out of `@theme` is not enough on its own** — this is the trap, and it cost a
silent restyle before it was caught. Tailwind compiles `.rounded-lg` to `border-radius:
var(--radius-lg)` and puts its own `--radius-lg` in `:root`; a second `:root` declaration
of that name wins on source order. The first cut of the geometry tokens moved all 44
`rounded-lg` usages from 8px to 20px across screens that had already been demoed. The
collision is by **name**, not by block, so the three names Tailwind claims are renamed:

| Style guide §5.1 | In code |
|---|---|
| `--radius-lg` | `--radius-large` |
| `--radius-md` | `--radius-medium` |
| `--radius-sm` | `--radius-small` |

`--radius-pill`, `--radius`, `--radius-avatar` and `--radius-avatar-lg` keep the guide's
spelling — Tailwind does not claim them. If you add a geometry token, check the compiled
CSS for a second declaration of its name before assuming it is safe.

Two things the guide leaves open and the code decides: **dark-theme shadows are derived**,
not specified (§5.2 gives the direction — "reduce opacity, lean on borders" — but no
values; the light shadows tint toward navy, invisible on a dark ground), and the app-wide
geometry migration is **partial**: the shared shell (app bar, bottom nav, cards, tag
chips, the app column) and the Activity and settings screens are on tokens; the admin
console is deliberately untouched (the guide treats it as a separate, desktop-first
context) and a handful of one-off screens still use Tailwind radius utilities.

### Form controls must be 16px

Every focusable text control renders at `text-base` (16px). This is a **constraint, not a
style choice**: iOS Safari auto-zooms when a focused control is smaller, and the zoom
resizes the visual viewport, so `position: fixed` panels — the tag sheet, the anonymity
gate, the bottom nav — visibly change width the moment the field is tapped. Installed to
the home screen, with no browser chrome to re-anchor against, the whole panel appears to
jump.

It means some inputs read large against small surrounding type (the report box is the
worst offender). That is the trade. The fix is never `maximum-scale=1` in the viewport
meta, which stops the zoom by taking pinch-zoom away from everyone.

`npm run lint:inputs -w apps/web` enforces it and runs in CI. For a genuine exception, add
an `input-zoom-allow` comment on the line.

## Installable web app (PWA)

The app installs to the home screen and runs **standalone** — full screen, no browser
chrome. That is the manifest (`apps/web/src/app/manifest.ts`) plus the icon set, and
a service worker that does push and nothing else (see "Push notifications"). ⚠️ It caches nothing, on
purpose: offline use and its cache invalidation are a separate decision (FD-3).

Things that only bite once installed, all handled and all no-ops in a normal browser tab:

- `viewportFit: 'cover'` in the root layout. It lets the page reach under the notch, and
  it is also the switch that makes `env(safe-area-inset-*)` return anything but zero —
  every safe-area rule in the app is inert without it.
- The `AppBar` pads by the top inset (otherwise the wordmark sits behind the clock) and
  `BottomNav` by the bottom inset (otherwise the tabs sit under the home indicator).
- `start_url` is `/discussions`, not `/`: `requireAppAccess` already routes every session
  state, so a signed-in member launches into the app rather than onto a sign-in screen.

Icons are generated from the brand **mark** (a wordmark is illegible at 192px) and are
committed, so this only runs when the brand artwork changes:

```bash
pip install Pillow && python3 apps/web/scripts/generate-pwa-icons.py
```

> **Known issue — signing in to the installed app on iOS.** An installed iOS web app has
> its own cookie store, separate from Safari. A magic link tapped in Mail opens Safari and
> signs *Safari* in, leaving the installed app signed out, with no address bar to paste the
> link into. Android is unaffected. The 30-day refresh cookie makes this survivable while
> the three of us are testing; a short numeric sign-in code is the fix, and is scheduled
> before phase 2 (see FD-3 in the PRD).

## Pilot feedback, first round (December 2026)

- **List cards open in two stages** (`CardDetails`). `ArticleCard` shows the title; the arrow reveals the rest. `PostCard` also keeps its divider, author, date and counts in view (0.13.2, the `footer` prop), so its arrow reveals only the description and tags, which open above the divider. The title's link is stretched over the whole card, so ⚠️ any control inside a card needs `relative z-10` or a press opens the page instead. What was opened is kept in `sessionStorage`, so coming back does not move the list under the reader.
- **Discuss this paper.** `posts.article_id` (migration 0067, nullable, `ON DELETE SET NULL`) links a question to the paper it was started from. The article page links to `/create?article=<id>`, which fills in the title and up to five of the paper's tags. Once a published discussion exists the button becomes "View discussion" and leads to the oldest. ⚠️ Two members composing at once can still make two; the second is not refused, because that would throw away what they wrote. The column has no Drizzle `.references()`: the research schema imports the community one, so it would be circular.
- **Case checklist: two ticks, not seven.** One for the checklist, one for the attestation. The API is unchanged and the record still holds all six items against their wording.
- **"T junction"** (migration 0066) is normalised inside `search_tsquery`, like S&C. ⚠️ Postgres drops a lone "t" from the *index* as well as the query, so a paper that writes "T junction" is stored as "junction". The rule therefore also accepts "junction" alongside hamstring or biceps femoris.

## Versions and releases (from 0.9.0, 12 November 2026)

One version number for the whole app, in the root `package.json`, starting at **0.9.0** for the pilot. It is raised per release, not per commit: a release is a change worth telling the pilot group about. 1.0 is for the end of the pilot or the move to AWS.

- **Where it shows:** the foot of Profile ("Askapeer 0.9.0 · build a3f30f4 · 12 Nov 2026") and the API's `/health` (`version`, and `build.sha` and `build.date`). Locally, Profile says "local build".
- **How the build gets in:** the deploy workflow passes `GIT_SHA` and `BUILD_DATE` as Docker build arguments, which become runtime environment in both images. The web app takes `version` from `package.json` at build (`next.config.mjs`); the API reads it at start (`health/build-info.ts`).
- ⚠️ **The deploy checks what live is serving.** After deploying the API, the workflow polls `/health` until `build.sha` is the commit it just deployed, and fails if it never is. That is the check "verify what is served, not the deploy job" asked for, after a delayed GitHub event once shipped an older commit over a newer one with both jobs green.
- **Members read the changelog in the app** (0.13.1): Profile links from the version line to
  `/profile/releases`, which renders `docs/CHANGELOG.md` newest first and marks the member's own
  version. The file is inlined at build (`RELEASE_NOTES` in `next.config.mjs`), so the web image
  must contain it: `.dockerignore` re-includes `docs/CHANGELOG.md`, and the web `Dockerfile`
  copies it in. The page understands only what the changelog uses: `## <version> — <when>:
  <title>`, paragraphs, `- ` bullets, **bold** and *italic* (`lib/release-notes.ts`). ⚠️ Write
  every entry for members, since they read it word for word, and fix an older entry when a later
  release takes something away (0.12.0 no longer mentions Undo).
- **To release:** `npm version <x.y.z> --no-git-tag-version --workspaces-update=false` at the root, add a section to `docs/CHANGELOG.md` ("What's new", in the app and on the docs site), and merge. Live-data rules still apply: check activity first, and no migration without Adrian's yes.

## Closed pilot — the invitation list and the clear-down (October 2026)

About 15 of Andrew's colleagues are coming onto live. Two pieces make that safe:
`config.pilot_allowlist` (migration `0056`) and the operator tool `src/cli/pilot.ts`.

**⚠️ Before 0056, live registration was open to anyone with the URL.** Verification is simulated
(below), and the stand-in identity screen lets an applicant approve themselves. While the gate is
on (`access.pilot_allowlist_active = true` in `config.settings`, which 0056 sets), registration
does one of three things:

| Applicant | What happens |
|---|---|
| On the list, or in `ADMIN_EMAILS` | Inserted **and approved** in one transaction. The decision row is `decided_by = pilot_allowlist`, saying the checks were not run. No identity check opens. **No approval email**: the web sends a sign-in code at once, and two emails together double the chance an M365 tenant files both away (see the email memory) |
| Anyone else | `403` with a closed-pilot message, and **nothing is stored** |
| Gate off | The ordinary pipeline, exactly as before |

Admins are always admitted, so the founders can't be locked out by a list that hasn't been
imported yet. The setting is cached for 30 s (`SettingsService`), so a manual flip takes up to
30 s to apply. **Never commit the list.** The repo is public, and these are colleagues' email
addresses.

### The welcome guide (`/welcome`)

The page Andrew's invitation links to: register, the six-digit code, choosing a handle and the
rule, adding the app to a home screen (iPhone, Android, computer), the five tabs, and kudos. It
is **public and outside `(app)`**, because its readers have no account yet, and it is
`noindex`, because it describes an invitation-only pilot.

Its six screenshots (`apps/web/public/guide/`) are taken from a **local** stack with the
seeded demo corpus, never from live, so no real member's content can appear in a public page.
To regenerate them after a screen changes, see the header of
`docs/tools/welcome-screenshots/capture.cjs`. It signs in through the local-only dev token,
hides Next's dev badge and the dev sign-in shortcut, and needs Playwright installed outside the
repo.

### The tool — run it on the API machine

The production image has compiled code only, and Redis is reachable only inside Fly, so it runs
where both credentials already are:

```bash
curl -s https://askapeer-api.fly.dev/health >/dev/null   # wake the machine first
flyctl ssh console -a askapeer-api -C "node dist/cli/pilot.js allowlist list"
flyctl ssh console -a askapeer-api -C "node dist/cli/pilot.js allowlist add a@x.com,b@y.com"
flyctl ssh console -a askapeer-api -C "node dist/cli/pilot.js allowlist remove a@x.com"
flyctl ssh console -a askapeer-api -C "node dist/cli/pilot.js clear-down"   # dry run
```

Locally: `npm run pilot -w apps/api -- allowlist list`. `allowlist list` shows each email's
verification status and **never a handle**. Email beside handle is a de-anonymisation, which
on this platform only the audited reveal-identity action may do.

### The clear-down

Empties every member and everything they made; keeps the literature, the vocabulary and the
configuration. The two lists are in `src/cli/clear-down-plan.ts`, and `npm run verify:pilot`
pins them. The decision (Adrian, 2026-10-17) was that all member data so far was test data —
the founders' and the seeded demo's — including the audit logs that policy otherwise treats as
immutable. **The backup taken first is what keeps those recoverable.**

- **Cleared:** all of `identity.*`, all of `community.*` except the vocabulary (below), and
  `research.saved_articles`. Also the `verification` and `notifications` queues, and Redis
  `kudos:*` — the retired leaderboard's leftover key, if it is still there.
- **Kept:** `research.*` (articles, their tags, ingestion and backfill state, the spelling
  dictionary), `community.tags`, `categories` and `search_abbreviations`, and all of `config.*`, including the
  invitation list and `admin_audit_log`. The audit log's `actor_member_id` will point at member
  ids that no longer exist, by design.
- **It refuses to run** against any table on neither list, or a listed table that has gone, so a
  table added later stops it rather than being silently emptied or kept. ⚠️ That guard only speaks up
  on the day it runs, so `verify:pilot` also reads the migrations: a new table has to be put on a
  list before its PR can merge.
- One `TRUNCATE` with **no `CASCADE`**: if a kept table ever gains a foreign key to a cleared one,
  Postgres refuses rather than widening the wipe.
- `--execute` also needs `--confirm=<db>@<host>`, exactly as the dry run prints it, so a command
  pasted into the wrong terminal does nothing.

**Run on live on 10 November 2026**, and refused there since: `--execute` stops on any non-local database, because live now holds real member data (the dry run still works).

**The run, in order:** take a Fly Postgres backup → dry run → read the counts →
`clear-down --execute --confirm=…` → check the output says "all now 0" and "counts unchanged" →
`allowlist list` → the founders register again. Every session ends, because `refresh_tokens` is
cleared, so everyone signs in afresh.

Rehearsed locally on 2026-10-17: 25 tables emptied (19 members, 67 posts, 819 kudos) and 13 kept
unchanged (17,028 articles). A wrong `--confirm` was refused. After it, an invited colleague was
approved on registration and a stranger refused.

## Verification (S2) — running without Onfido

EPIC-A's pipeline needs two external providers we don't have accounts for yet: a
**professional-register lookup** (HCPC) and an **identity-document check** (Onfido).
Both sit behind interfaces in `apps/api/src/verification/providers/`, with simulated
implementations bound in `verification.module.ts`. Wiring the real services is a change
to those two bindings — the worker, decision logic, state machine and web screens are
already the production path.

Set `VERIFICATION_SIMULATE=true` (in `.env.example`) to activate the simulators. With it
unset, the simulated-callback endpoint returns **404**, exactly as if it were never
deployed — so this must never be `true` in real production.

**Register lookup** is deterministic, driven by the registration number, so every branch
of the EPIC-A §5 decision table is reachable on demand:

| Registration number | Result |
|---|---|
| ends `8` | `fail` — number not on the register → admin review |
| ends `9` | `needs_review` — register unavailable → admin review |
| anything else | `pass` → proceeds to the identity check |

BASRAT and SST always return `needs_review` regardless of the number. That is **not**
simulation — it is the real MVP rule (no public API exists for either body), and it
survives the swap to the real provider.

**Identity check** is driven by a human. On a register `pass` the worker opens a check
session and stops, exactly as it will when waiting on an Onfido webhook. The applicant
lands on `/verify/identity` (screen A4), which renders a stand-in for the Onfido SDK
offering the three outcomes in Onfido's own vocabulary:

- **clear** → auto-approve (`pending → approved_verified`) — the only unattended decision
- **consider** / **fail** → routes to the admin review queue, staying `pending`
- **leave the page** → the delayed timeout job fires and the applicant surfaces as
  `needs_more_info`, rather than being stuck silently in `pending`

The timeout is `verification.onfido_timeout_hours` in `config.app_meta` (EPIC-J config),
defaulting to 48h. To watch it fire without waiting two days:

```sql
insert into config.app_meta (key, value) values ('verification.onfido_timeout_hours', '0.0011')
  on conflict (key) do update set value = excluded.value;   -- ~4 seconds
```

Delete that row to restore the default. From `needs_more_info` the applicant can
restart the pipeline themselves via the holding page's "Try again"
(`POST /v1/auth/verification/resubmit`, gap G-1).

The verification worker (BullMQ) currently runs **in-process** with the API. The
architecture spec's separate background-worker service is a deployment split at the
AWS migrate step, not a code change.

## Forum (S4) — the seeded vocabulary

Categories and the clinical tag vocabulary are **seeded by migration** (`0004`, with the
full taxonomy replacing the placeholder in `0009`/`0010`), not managed in the app:
EPIC-J's admin surfaces for editing them are S13. Both are read through
`GET /v1/categories` and `GET /v1/tags`, and post creation validates against them — tags
are **select-only** (FD-4), so an unknown or retired tag id is a 400 rather than an
invitation to create one.

`GET /v1/tags` returns Andrew's clinical taxonomy — **1,230 live nodes, five levels deep**
(region → axis → sub-group → leaf) — flat, one row per node, walked with a recursive CTE
in `vocabulary.service.ts`. Each row carries `parentId` (the composer rebuilds the tree),
`region` (the root it descends from) and `hasChildren`.

**One of the seven roots is not a body region.** `Systemic and Inflammatory Conditions` holds
the diseases that belong to the whole person rather than to a place — rheumatoid arthritis,
the spondyloarthritis family, the connective-tissue diseases, the metabolic bone disorders.
Andrew's rule for what goes there is that a systemic disease *is not joint specific*, which
also decides what does not: a finding that happens at a site (bursitis, synovitis, joint
effusion) stays with its site, and the taxonomy already carries those per site. Before it
existed, rheumatoid arthritis was filed under the neck, the thoracic spine and the lumbar
spine at once, all three copies matching the same papers. Nothing in the API or the picker
treats it specially — a root is a root — so the only thing to know is that `region` for those
tags names a category of disease rather than a body part.

Two consequences worth knowing:

- **`region` is not decoration.** Tag names are only *sibling-scoped* unique, so names
  recur across branches. `region` is
  what tells two identically-named chips apart, in the picker and on a post.
- **Retiring is inherited.** The recursion only descends through non-retired parents, so
  retiring a sub-group hides its whole subtree from the composer — while posts already
  carrying those tags are left exactly as they are.

The composer's picker (`create/TagPicker.tsx`) is a **collapsed block plus a bottom
sheet**: the compose page shows only the chosen chips and an "Add tags" button, and the
sheet holds search and browse. Inline was built first and rejected — it pushed "Post
question" far below the fold. **Any node is taggable**, not just leaves; tapping a node
in browse both selects it and drills into it, and selection **keeps the most specific**
tag (adding a descendant drops an ancestor already chosen). Broadening is the read side's
job: a filter on an ancestor expands to its subtree at query time, so storing both ends
of the same branch would be noise. All of them ship to the client in one payload
(~110 KB) and search runs locally, which is what makes typing feel instant; EPIC-C §5's
`?prefix=` typeahead only earns its keep if the taxonomy outgrows that.

Two rules worth knowing before extending this epic:

- `POST /v1/posts` hardcodes `type = 'question'` and **rejects** a `type` in the body.
  Case discussions must travel EPIC-E's checklist-and-attestation route (S9), so this
  endpoint can never become a way around that gate.
- `draft` / `needs_correction` posts are returned **only to their author**, and `removed`
  posts to nobody — as **404**, not 403, since "this exists but isn't for you" is itself
  a disclosure (EPIC-C §13.4). Nothing in S4 creates those statuses; the rule lives at
  the read layer so S9 and S11 inherit it rather than re-deriving it.

Answering, kudos and the ranked ordering are **S5** (now in): a thread renders its
answers, members award kudos, and answers sort by that score.

## The edit window

Correcting your own contribution. One rule, three content types, and the reasoning is worth
keeping because two attempts to build this got it wrong in instructive ways.

**Editable until something responds to it, and never beyond 24 hours** — whichever closes
first, and both halves are necessary.

Engagement is the real gate. A kudos endorses *that* text, an answer replies to *that*
question, a report accuses *that* wording; letting the author rewrite afterwards makes all
three into claims about something that no longer exists. On a network where standing is built
entirely from kudos on specific contributions, that is not a small thing. The 24 hours is the
backstop for what engagement cannot see: a post can be read many times without being kudosed,
answered or reported, and reading leaves no trace to gate on.

⚠️ **Engagement means *somebody else* responded.** `answerCountSql` originally counted the
author's own answers too, so adding "update: imaging came back showing X" to your own case
locked you out of correcting it — the one person whose involvement should never close their own
window. `othersAnsweredSql` is the gate; `answerCount` stays a count of *all* answers, because
that is what the thread displays. A reply by a comment's own author likewise does not close
that comment.

**The rule lives in one pure function** (`forum/edit-window.ts`) because `canEdit` is
advertised on the thread DTO and re-checked on save — the window can close between the page
rendering and the save, if someone answers in the meantime — and those two answers must never
disagree. `npm run verify:edit-window -w apps/api` pins nine cases including both boundaries
and the precedence when two reasons apply at once; it is a CI check.

**A case carries its attestation with the edit.** `POST /v1/case-discussions/:id/correct` takes
the six fields *and* a fresh attestation in one request, writing a new `case_attestations` row
rather than updating the old one. Sending them separately would leave a window in which the
published text and the attestation describing it disagree, which is the whole objection to
editing a case. The **checklist is deliberately not re-asked** — unlike `updateDraft`, which
clears it on every change — because a draft is still being assembled while a published case
inside the window is finished, and re-confirming the *promise* against the new text is the
guarantee that matters.

⚠️ **An edit replaces the content; it never appears beneath it.** The first build rendered the
form after the read view *and inside the row of actions*, so a case showed its four fields as
text and then again as inputs, in a narrow column beside the kudos pill — the form had
inherited that row's horizontal flex. The wrappers now take the read view as `children` and
swap it: heading, author and body together, because a question's title *is* its heading and a
case's heading is derived from the age band and onset the form edits.

Tags are not editable on a question. Nothing about a typo argues for re-filing a post, and
admitting them would make the edit route a way to move a post between subject areas.

**Answering your own thread is allowed** — a case earns its place in the archive by saying how
it turned out — but the author gets a collapsed "Add an update" link rather than an open box
prompting them to "share what you would do, and why" on the question they just asked.

## Case discussions (S9)

The platform's highest-risk surface, and the one place the "no patient-identifiable
information" policy stops being a promise and becomes a mechanism. A case discussion is a
`community.posts` row of `type = case_discussion` that starts at `status = draft` and is
invisible to everyone but its author — moderators included — until its author has
completed a six-item de-identification checklist and attested, under their **verified
legal identity**, that it is de-identified.

**A case discussion has no category picker.** Its category is resolved server-side from
`categories.post_type` — the clinical-case category is marked `case_discussion`, and
`CreateCaseDto` deliberately has no `categoryId`. The quick-question composer hides
case-scoped categories, and `POST /v1/posts` refuses one. Marked as data rather than
matched on the name `'Clinical Case'`, because EPIC-J lets an admin rename categories and a
rename must not change behaviour. There is **no CHECK** tying the two: questions created
before the rule already sit in that category, so expect to see them on the list — the rule
binds new posts, not history.

**The template is six fields, not the PRD's nine** (`community.case_details`). Andrew
Renshaw's clinical review on 2026-08-01 cut it: `age_band` (Child 0–11 / Youth 12–17 /
Adult 18+), `onset_days`, and four prose fields — presenting condition, history of
presenting condition, objective findings, and the question. See EPIC-E §2 for the mapping
from the PRD's nine. His other three questions were closed on 2026-08-01 with **no
change** (EPIC-E §12): no sport-specific checklist item, no consent item, and the
attestation wording as it stands. One of those is worth knowing about rather than
forgetting — **the identification-by-combination risk is accepted, not eliminated**: sport
plus level plus timing can identify someone without breaking any listed rule, and a day
count against a visible publish date gives an approximate onset date. The mitigation is
moderation, where identifiable patient information is a priority report category, not the
composer.

Two kinds of enforcement, and they are not interchangeable:

- **Structural** — age is a three-option select and the timeline is an integer day count.
  No field on the composer will accept a date of birth or a calendar date, so checklist
  items 3 and 4 hold even when someone ticks without reading.
- **Attested** — the checklist and attestation cover what only the author can know: that
  the prose names nobody, no clinic, no club.

Things worth knowing before touching this epic:

- **The gate is server-side.** `POST /v1/case-discussions/:id/attest` re-reads the
  checklist from the database and refuses if any live item is unconfirmed. The composer's
  disabled publish button is a courtesy on the far side of that; a hand-rolled request
  gets nowhere. `scratchpad`-style proof: the flow refuses an empty checklist, a partial
  one, an unknown item key, stale attestation wording, `confirmed: false`, and another
  member's draft (404, not 403).
- **One copy of the policy.** `GET /v1/case-discussions/policy` serves the checklist,
  the attestation text and the disclaimer from `apps/api/src/cases/case-policy.ts`; the
  composer renders that rather than its own list. A second copy in the web app would
  eventually show five items while the server gated on six.
- **Editing clears the checklist**, in the API and in the composer both. The
  confirmations describe *that* text; carrying them across an edit would let altered
  content publish on the strength of a tick applied to something else. Resuming a draft
  therefore always starts with an empty checklist.
- **`identity.case_attestations` is INSERT-only** and binds `member_id`, not `handle_id` —
  the one deliberate identity↔community join (architecture §4.3). A re-attested case
  writes a second row; the first is never touched. `posts.service.ts` reads `attested_at`
  from it and *never* `member_id`: knowing a case was attested is what a reader needs,
  knowing who by is the identity link only a logged reveal may cross.
- **`posts.title`/`posts.body` are a projection** of `case_details`, derived on write so
  every EPIC-C surface (list, search, moderation) works without special-casing the type.
  The title is the presenting condition truncated; the body is the labelled fields, for
  the full-text index only. Screen C4 renders the structured fields, and the list card
  pairs the derived title with the author's question rather than the machine-phrased body.
- **A published case is not editable** (403). The attestation describes the text as
  published. Getting it back into an editable state is a moderator's `request_correction`
  → `needs_correction` (S11f, below).

Drafts live at `/activity/drafts` and nowhere else — they are not in Discussions and not
in "My questions and answers", both of which answer "what have I contributed", which an
unpublished case has not yet done.

### The correction loop (S11f)

`request_correction` is the seventh moderation action and the middle path between removing
a case and letting a de-identification slip stand: it sends a published case discussion
back to its author. The thread goes to `needs_correction` — hidden from everyone but the
author, using EPIC-C §13.4's existing read rule rather than anything new — the author
edits and re-attests, and it republishes with its discussion intact.

- **Kudos are not clawed back, and that is the entire reason it is a separate action from
  `remove_content`.** Removal reverses reputation because the contribution should not have
  existed; a correction says the opposite. The answers underneath were given in good faith
  and are usually untouched by whatever is wrong with the case, so clawing back would
  punish the wrong members. Nothing in `requestCorrection` touches `kudos` or
  `handles.kudos_total`, and nothing should be added that does.
- **It clears `checklist_state`.** Without that the author could re-attest the moment the
  notice arrived — unchanged content, one API call, nothing re-confirmed — because
  `attest` gates on the state left over from the original publish, which is still
  complete. The composer would not allow it, but the composer is not the gate. This was
  found by probing the loop, not by reading it.
- **Case discussions only, and only while published.** A question has no attestation to
  re-make, so sending one back would strand it in a state its author has no composer to
  leave; the API refuses, and the admin panel hides the button rather than offering one
  that always errors (`target.contentType` on the queue DTO exists for that).
- The author is notified (`correction_requested`), and the notice screen gives them a
  **Fix and republish** link straight into the composer plus an explicit reassurance that
  the answers and kudos are safe — the first fear on being told your case was pulled is
  that the discussion under it is gone.
- Other members' answers on a hidden case drop out of their own "My answers" list while it
  is hidden and return when it republishes. That falls out of `listMyComments` already
  filtering on `posts.status = 'published'`; no extra handling.

## Notifications and the Activity tab (S10)

Replies, kudos and account-status changes reach members in-app (`/activity`) and by
email. The domain services **announce**; EPIC-G decides who hears about it — `CommentsService`
and `KudosService` enqueue a job carrying ids only, and the worker resolves the recipient
(the parent comment's author for a nested reply, the post author otherwise, never
yourself).

Four rules are worth knowing before extending this epic, because three of them are
enforced by the database rather than by code remembering:

- **`notifications.handle_id` is a foreign key**, and that *is* EPIC-G §4's pre-handle
  asymmetry. An applicant without a handle cannot have a notification row, so the
  `pending` / `needs_more_info` / `rejected` emails have nowhere to write one — and a
  rejected applicant never gets a handle at all. The branch lives in exactly one place,
  `verification/status-change.notifier.ts`.
- **A CHECK constraint rejects `email_enabled = false` for `verification_status_change`**
  (§6.1), on INSERT and UPDATE alike. This is not ceremony: a suspended member is stopped
  at the holding page by the access gate, so the inbox they cannot open is not a channel.
  Email is the only thing that reaches them, which is why it cannot be switched off.
- **`dedupe_key` + `onConflictDoNothing` makes a retried job a no-op.** BullMQ retries;
  without it a handler dying midway writes a second row. Notices key off the id of the
  audit row that caused them, so every one traces back to its `verification_decisions` or
  `moderation_actions` entry. One deliberate side effect: retracting and re-awarding kudos
  does not notify twice.
- **A missing `notification_preferences` row means the defaults apply** — in-app and email
  on, push off — and rows are written only when a member changes something. Seeding a row
  per handle × type would make every new notification type a backfill, and any handle
  created before it ran would silently receive nothing.

**Announcing never fails the action that caused it.** `NotificationEvents` swallows and
logs enqueue failures: the caller has already committed, so throwing would report a 500
for an answer that was genuinely posted, and the client's retry would post it twice.

**Email is still a stub.** `notifications/email.sender.ts` logs what would be sent and is
the single seam a real provider (SES or Postmark) binds to — used by EPIC-A's pre-handle
status email too. The F4 settings screen says so rather than implying mail is going out.
`identity.member_emails` (the email-only view §3 wants `NotificationService`'s grant to
target) lands with the real sender and the per-role split at the AWS migrate step; under
one database role it would name the guarantee without providing it.

Deferred, and why: **`mention`** needs EPIC-C's @mention parser, which does not exist;
the **weekly digest** needs `community.follows` (S7). Both exist in the `notification_type` enum, so
adding them is behaviour, not a migration.

### Push notifications (December 2026)

Web Push, straight from the API to Apple's or Google's push service (`notifications/push/`).
`community.push_subscriptions` (migration 0068) holds one row per phone switched on.

- **Two things must both be on:** the phone (the switch in Settings › Notifications) and the type
  (the Push column). By default replies and followed discussions are on; awards and account
  notices are off. No preference row means the default, as for the other channels.
- ⚠️ **An iPhone needs the app on its home screen** (iOS 16.4+). In Safari push does not exist, and
  Settings shows how to install instead. iOS also asks permission only as the direct result of a
  tap, so `PushDevice` awaits nothing before `requestPermission()`.
- ⚠️ **A lock screen never quotes a discussion.** `pushMessage` builds the words from the type alone.
  `npm run verify:push` pins that, in CI.
- ⚠️ **The server sends only to known push services** (`isPushEndpoint`, same guard). The address
  comes from a member's browser and our server posts to it, so unchecked it would let a member aim
  our server at the private network.
- **A phone that signs out stops hearing.** The `ap_push` cookie says which row is this device, so
  the server-side sign-out can end it. Sign out everywhere removes every row. A row also goes when
  its push service answers 404 or 410.
- ⚠️ **The service worker (`public/sw.js`) has no fetch handler and no cache**, so it cannot serve an
  old build after a deploy. It always shows something for a push: iOS withdraws permission from an
  app that does not.
- **On only where `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set** (Fly secrets on the API). With
  neither, Settings says "coming soon". ⚠️ Never replace a live pair: every phone would have to be
  switched on again.
- **The one-off prompt (step 2, 0.13.0).** `components/PushPrompt.tsx`, mounted once in the app
  shell, offers push the first time someone posts a question or case (the create actions redirect
  to `/discussions?posted=1`, which it reads and strips) or follows a discussion (`FollowButton`
  calls `requestPushPrompt`). **Once per phone, ever** (Adrian, 14 December 2026): it sets
  `localStorage['ap:push-asked']` as it appears, so "Not now" is never asked again and Settings is
  the way back. It stays away unless the browser's permission is still `default`, push is
  supported (so never in iPhone Safari) and there is no subscription. The key is fetched only
  then (`pushKeyAction`), so no page pays for it. ⚠️ `requestPermission()` stays the first await
  in Turn on. Helpers shared with `PushDevice` live in `lib/push-client.ts`. To see it in a
  browser that has blocked notifications, stub `Notification.permission` to `default` and
  navigate client-side (`window.next.router.push`).
- **Going native** keeps the preferences, the wording and the queue. It adds `apns` and `fcm` to
  `push_subscriptions.transport`, and replaces `PushDevice` and the send.

### Sending real email

Mail goes through one seam — `notifications/email/` — and the provider is chosen by
`EMAIL_PROVIDER`: `log` (the default) writes to the API log and sends nothing; `postmark`
sends for real. SES arrives with the AWS migrate step (architecture spec §6) as one more
class and one more `case`. Callers ask for a **template**, never a body, which is what keeps
three rules in one reviewable file (`templates.ts`) rather than spread across every epic:

- Address by handle, never by name — `legal_name` is not reachable, by way of the
  `identity.member_emails` view.
- **Never quote member-authored content.** A reply's text, and above all a case discussion's,
  does not travel to an inbox that may be read on a lock screen. The email says what
  happened and links back.
- Engagement mail links to notification settings; account mail does not offer, because that
  channel cannot be turned off (EPIC-G §6.1) and an opt-out in the footer would be a lie.

**Sending from `mail.askapeer.co.uk`, a subdomain of Andy's domain.** Postmark needs a DKIM
TXT record and a `pm-bounces` CNAME on it; it does **not** need an SPF record, because its
custom Return-Path is what makes SPF alignment pass. The root domain's own Microsoft 365
mail is therefore untouched, which is the point of using a subdomain.

Two things gate turning `EMAIL_PROVIDER=postmark` on, and getting them the wrong way round
takes sign-in down: the domain must be **verified**, and the Postmark account must be
**Both are now done (2026-08-03).** Postmark approved the account, `POSTMARK_TOKEN` and
`EMAIL_PROVIDER=postmark` are Fly secrets, and `mail.askapeer.co.uk` is verified (DKIM +
Return-Path). All thirteen member-facing templates were sent and received.

**`AUTH_DEV_MAGIC_LINK` has been removed** — not set to false, removed. While it was set,
the sign-in token came back in the `request-link` response, so *anyone who knew an address
could sign in as that member*. That was tolerable only while nothing could send email. It
came out the same day real delivery landed and the six-digit code covered the installed-app
case a link cannot reach.

**Consequence worth knowing before you go looking for it:** there is no longer any way to
mint a session against the live API without receiving an email. Live admin operations —
the research-feed ingest and reclassify, the email-template check — now need a real
sign-in. Combined with the 15-minute access token this makes live ops noticeably more
awkward, which is the strongest argument yet for wiring up the refresh route.

### Bounces, complaints, and rate limits

**`POST /v1/webhooks/postmark`** consumes bounce and spam-complaint events, authenticated by
HTTP Basic against `POSTMARK_WEBHOOK_SECRET` (Postmark's webhook URL field takes
`https://postmark:<secret>@host/...`). With no secret configured it refuses everything
rather than defaulting open. Only **hard** bounces and complaints suppress; a soft bounce is
a full mailbox, and Postmark is already retrying it.

Suppression lands in `identity.email_suppressions`, keyed by **address, not member** — a
bounce is a fact about an address, which may belong to no member or to one who has since
changed it. It is deliberately **not** a notification preference: a CHECK constraint forbids
disabling the account-status email, and more importantly the member has not opted out of
anything. Their address is broken, which is a delivery fact, not a wish.

`EmailSender.deliver` is the choke point that checks it, so a suppressed address gets
nothing **of any kind** — including the mail §6.1 makes non-optional. That is not a
contradiction: §6.1 stops a *member* silencing that channel; it says nothing about an
address that cannot physically receive mail, and sending anyway informs nobody while
teaching the provider that we ignore bounces. ⚠️ **The real gap this leaves**: a member whose
address dies becomes unreachable and cannot sign in, and there is no admin surface showing
suppressed addresses yet. `email_suppressions_active_idx` exists for that read; until it is
built, suppression is logged at warn level so it is at least visible.

**Rate limiting** (architecture spec §5.3, named there and previously unbuilt) is a
Redis-backed guard on `auth/*` and `POST /v1/reports`. Hand-rolled rather than
`@nestjs/throttler` plus a storage adapter — ioredis is already here for BullMQ and the
mechanism is an `INCR` and an `EXPIRE`. Two properties worth knowing:

- **Limits are per dimension, not one number shared across them.** A per-email limit governs
  one mailbox; a per-IP limit governs everyone behind that address — and our members work in
  clinics where a whole building shares one outbound IP. The first cut used a single limit
  and locked out a second member on the same IP.
- **It fails open.** If Redis is unreachable the request is allowed, with a warning: the
  limiter is a mitigation, not an authorisation boundary, and locking every member out of
  sign-in because the cache blinked is the worse outage.

Without this, `register` and `request-link` are a way to send mail to arbitrary strangers,
which is how a sending reputation dies and a Postmark account gets suspended.

### Moderation notices, and what a member may see

Every member-affecting moderation action — `warn`, `remove_content`, `suspend`, `expel`,
`rename_handle` — writes an account-status notification, and the row opens a notice screen
(`/activity/notices/:actionId`) showing the reported content, the category it was reported
under, and the moderator's decision and comment. A warning that says only "your account
status has changed" tells a member they did something wrong but not what.

**None of this is in EPIC-F**, which defines the actions and their immutable audit trail
but never says what the actioned member is told — there is no notice screen or appeal flow
in that spec. Treat this section as the record of that decision.

Three things are withheld from the member, and **`npm run lint:disclosure -w apps/api`
enforces it** (in CI):

| Withheld | Why |
|---|---|
| The reporter's handle | Handing a reported member their reporter's identity invites retaliation, and the reporting flow only has value if it is safe to use. |
| The reporter's free-text comment | It can identify its author by circumstance ("I saw this right after your talk on…") even when it names nobody. The category is the substance without the fingerprint. |
| Which moderator acted | `moderation_actions.moderator_id` is an identity-side member id — a real person, not a handle. |

The guard derives member-facing API files from the `@Controller` route (anything not under
`admin`, plus its one-hop local imports) and scans all of `apps/web/src` except the admin
console, so a new `/me/` surface is covered the day it is written. It strips comments
before scanning — the file that documents this boundary necessarily names the fields it
withholds. The **filing** side is the designed exception: `ReportsService.create` takes the
reporter's own handle from their own token and carries a `disclosure-allow` pragma.

One structural limit worth knowing: a **suspended or expelled** member cannot pass
`AppAccessGuard`, so they cannot open the notice screen at all — their access is precisely
what was withdrawn. That is why EPIC-G §6.1 makes the account-status email non-optional,
and it is the strongest argument for wiring a real email sender: right now that member gets
an in-app notice they cannot reach and a stubbed email that never sends.

One product decision that lives in code: **kudos notifications do not name the giver.**
Nothing else in the product exposes who awarded kudos — the thread DTO carries counts and
your own `hasKudosed` — so naming them in the inbox would introduce a disclosure by way of
an implementation detail, and make reciprocal kudos-trading legible. See
`notifications/notification-payloads.ts`.

Following from that: **a kudos row does not navigate.** Tapping it marks it read and stays
in the inbox. There is no actor to open — see above — and the row already names the post
beneath the message, so opening the thread costs a member their place in the list and
shows them nothing new. This is deliberate and will look inconsistent next to the rows
that *do* navigate (a reply has a reply to read, a moderation notice its detail screen, a
verification notice the holding page that explains it); `present()` in `NotificationRow.tsx`
returns a **nullable** `href` for exactly this, and `openNotificationAction` redirects only
when one is given. Don't "restore" the link.

## Two kinds of kudos — Insightful and Useful (migration 0057)

Agreed by Adrian and Andrew on 20 October 2026, replacing the single gold star. The design is
the "Discussion Card — Option B, Revised" page on the docs site.

- **A kudos row has a `kind`** (`insightful` | `useful`). A handle may give a target one of each,
  so the unique index is `(target_type, target_id, given_by_handle_id, kind)`.
- **`handles.kudos_total` is generated** as `insightful_total + useful_total`. It still serves
  answer ranking (by the combined score, as agreed) and the profile. Write
  the per-kind totals instead: Drizzle's types make a write to `kudosTotal` a compile error, which
  is how award, retract and the moderation clawback were all found.
- **Existing kudos were split at random** between the two kinds, because all of it was test data
  (Adrian, 20 October). The per-kind totals were recomputed from the rows, and locally they summed
  to exactly the old totals (977 = 488 + 489).
- **Routes:** `POST|DELETE /posts/:id/kudos/:kind` and `/comments/:id/kudos/:kind`. Every read
  DTO carries `insightfulCount` / `usefulCount` beside `kudosCount` (their sum), and `AuthorBlock`
  carries `insightfulTotal` / `usefulTotal`.
- **No Redis leaderboard** (removed October 2026). It mirrored each member's total for the
  top-contributor badge, which was withdrawn in August, so it was written on every award and
  read by nothing — and drifted once 0057 and 0059 recomputed totals in Postgres alone. If kudos
  "levels" come back, read the totals from Postgres; there is no second store to keep in step.
- **Routes are per kind only.** The un-kinded `/posts/:id/kudos` routes were removed in the same
  change, because the API and the screens shipped together. `kudosCount` / `hasKudosed` stay on
  read DTOs as the combined score and "either", which ranking and the edit window use.
- **The kudos notification carries `kind`, and its dedupe key includes it**, so Insightful and
  then Useful from the same member are two notices rather than one swallowed.
- **Screens** (same change): the card is Option B (handle and grey author totals, then the date
  and the post's counts, always shown, grey at zero); answers carry the two award pills, and
  every text link sits on its own line; a case has a teal border and a teal cross.
- **Answers only** (Adrian and Andrew, 21 October 2026, migration 0059): Insightful and Useful
  are not given to questions or cases. The question routes are gone (a stale client gets a 404),
  existing awards on questions and their notifications were deleted, and every member's totals
  were recomputed from answers alone. The card's second line is the date, answers and following;
  the question keeps Follow alone. `insightfulCount` / `usefulCount` on a post DTO are now always 0. Icons and colours live in `components/StatIcons.tsx`,
  and the colours are design tokens ("Contribution stats" in `packages/design-tokens`).
- **Handles are 3–20 characters** (`HANDLE_MAX_LENGTH`, was 30), so the handle and both totals
  fit one phone line. New handles only; the pilot clear-down removes every existing one.

## Following a discussion (S15)

Design doc: `docs/2026-08-06-post-follow-design.md`. Four things about it are easy to
break by accident.

**A follow row is the thread's one subscription record, and `reply` consults it too.** Not
just `thread_activity`. If you "optimise" the direct-reply path by skipping the follow
check, unfollow silently stops meaning what it says: the ambient notifications go quiet
and the direct ones keep arriving. The mute is the reason auto-follow-on-authoring exists
at all — before this slice there was no way to quieten your own busy question short of
turning off reply notifications everywhere.

**The collapsing upsert is not a normal insert.** Every other notification uses
`record()`, whose `onConflictDoNothing` is right for an event that happens once and wrong
for one that recurs. `recordThreadActivity` keys the dedupe on the *thread* and updates on
conflict, and three parts of that statement are load-bearing:

| Part | Why |
|---|---|
| `insert … as n` | inside `ON CONFLICT` the target must be referred to by an unqualified name, and Drizzle renders `${notifications}` schema-qualified |
| `case when n.read_at is null … else 1` | the count climbs while unread and resets after a read — the whole of that state, with no extra column |
| `where n.payload->>'lastCommentId' is distinct from excluded…` | the retry guard. BullMQ retries failed jobs; without it an update-on-conflict double-counts, which is the exact failure the per-comment dedupe key was introduced to prevent |

`RETURNING` reports the **new** row, so it cannot see the old `read_at` — which is why the
email cap reads the returned `count` instead. A count of 1 after an update can only mean
the `case` reset it, i.e. the member had read the previous batch. That is what caps email
at one per thread per read rather than one per reply.

**Auto-follow lives with the authorship, not in `FollowsService`.** `PostsService.create`
inserts it inside the post's transaction, so a post cannot exist without its author's
follow; `CommentsService.create` does the same with `onConflictDoNothing`. `FollowsService`
owns only the explicit, member-driven half.

**Activity › Following excludes threads the member wrote in**, and the exclusion is in the
API (`listFollowedPosts`), not the client. Authoring auto-follows, so without it every
thread in My Q&A would be listed twice over and the two panes would stop answering
different questions (Mine: *how did my contributions land*; Following: *what am I
watching*). A thread therefore **moves** from Following to Mine the moment you answer it.

Migration `0028` backfilled a follow row for every post and comment authored before the
slice shipped. That is what made it additive — without it every existing thread would have
gone silent overnight, which is the opposite of the intended effect.

## Sessions: silent refresh and sign-out-everywhere

**The timeouts did not change; a bug did.** The design was always a 15-minute access token
plus a 30-day rotating refresh, but nothing ever called the refresh endpoint —
`app/auth/session/route.ts` was its only caller and itself had none. So when `ap_access`
expired the guard bounced to sign-in while a perfectly good 30-day `ap_refresh` sat unused,
and the *access token's* lifetime became the whole session: 15 minutes regardless of
activity.

`apps/web/src/middleware.ts` now spends that refresh token.

- **Why middleware.** A server component cannot set cookies during render, so rotation
  cannot live in `requireAppAccess` where the expiry is noticed. Middleware runs before
  render and can.
- **Why 15 minutes stays 15 minutes.** `AppAccessGuard` trusts the scope claim in the JWT
  rather than re-reading the database, so the access token's lifetime *is* how long a
  suspended or expelled member keeps working (EPIC-B §10 accepts that boundary).
  Lengthening it to stop signing people out would trade the moderation guarantee for
  convenience; refreshing silently gets both.
- **Every request, not just document loads — and the race is solved in the API instead.**
  This was gated on `Accept: text/html`, which was wrong in a way only a phone reveals:
  **reopening an installed app does not load a document.** The client router issues an RSC
  request, which was skipped, so the guard saw no token and bounced the member to sign-in
  after fifteen idle minutes. Invisible on a desktop, where you usually arrive by typing a
  URL.
  - The obvious repair — refresh on navigations but not prefetches — **is not available**:
    Next strips its own `RSC` and `Next-Router-Prefetch` headers before middleware runs.
    Verified by dumping every header that actually arrives; only `Accept` survives. A
    prefetch and a real navigation are indistinguishable at this layer.
  - So `AuthService.refresh` **reuses a refresh token for its first ten minutes** rather
    than rotating on every call (`REFRESH_ROTATE_AFTER_MS`). Concurrent refreshes all get
    the same refresh token back with a fresh access token each, so they can no longer
    invalidate one another. Rotation still happens, just at most once per window — which
    preserves the property rotation is actually for: bounding how long a stolen token is
    useful. Measured: 8 simultaneous refreshes of one token now all return 200.
- **The request cookie is set as well as the response cookie**, or the page being rendered
  right now still sees no token and redirects anyway.
- **An unreachable API is not an ended session** — it falls through and lets the guard
  decide, so a cold start cannot sign anyone out. A 401 deliberately does **not** clear the
  cookie either: it may mean a request lost a rotation race, and deleting the cookie the
  winner just set would sign out a member whose session is fine.

**`POST /v1/auth/sign-out-all`** revokes every refresh token the member holds, surfaced on
the settings screen. This was missing while sessions slid for 30 days: a lost phone with the
app installed stayed signed in indefinitely, and on a network where the handle *is* the
identity, whoever holds it can post as you — the only previous remedy being to ask a
moderator to suspend the handle, which punishes the victim. An access token already in
flight survives until it expires, the same ~15-minute boundary suspension accepts.

Verified: refresh rotates and the old token 401s; sign-out-all revoked 67 live tokens and
the current one then 401s; a request carrying only `ap_refresh` renders the app and comes
back with a fresh `ap_access`; a dead refresh lands on sign-in with the cookie cleared and
does not loop.

## Signing in on an installed app (the six-digit code)

`POST /v1/auth/verify-code` `{ email, code }` redeems the **same** pending sign-in as the
emailed link and issues the same session.

**It exists because a link structurally cannot reach an installed app on iOS.** Tapping it
in Mail opens the default browser, and a home-screen web app keeps a storage container
separate from that browser — so the session lands where the installed app cannot see it and
the member stays signed out in the app they actually use. Confirmed on a real device before
building: the link signed Adrian in via Chrome and the installed app remained signed out.
No amount of better link handling fixes this; there is no way to route an `https` URL into
an installed PWA on iOS.

- **Two ways into one row, not two mechanisms.** `identity.magic_links` gains `code_hash`
  and `attempts`; redeeming either the link or the code consumes the row, so the other dies
  with it.
- **Six digits is a million combinations, so the code is not its own defence.** Single use,
  the existing 15-minute expiry, **five wrong attempts burn the row**, and the endpoint is
  rate-limited per IP *and* per email — otherwise a guesser could request a fresh code and
  try five more, indefinitely.
- **Every failure says the same thing** ("That code is not valid. Ask for a new one."),
  including for an address with no account. Whether an account exists is a disclosure, and
  `request-link` already refuses to reveal it.
- **The email leads with the code for home-screen users** rather than burying it as a
  fallback — for an installed member it is the only route in, not a contingency.
- `autocomplete="one-time-code"` means iOS and Android offer the code straight from the
  notification, so it is usually one tap. `inputMode="numeric"`, not `type="number"`, which
  would strip a leading zero and add spinners. 16px minimum or iOS zooms on focus.

Verified end to end: happy path issues a session; replay is refused; five wrong guesses burn
the pending sign-in so even the correct code then fails; redeeming the code kills the emailed
link and vice versa; an unknown address is indistinguishable from a wrong code.

## Replies (`EMAIL_REPLY_TO`)

The From is `no-reply@mail.askapeer.co.uk` — a **send-only subdomain with no MX**, so every
reply to it was silently discarded. That mattered most where it was least visible: the
suspended and expelled notices invite a reply, and for a member who cannot open the app that
email is their only route to appeal. The product was promising an appeal channel that threw
the appeals away.

`EMAIL_REPLY_TO` (an alias on `askapeer.co.uk`, which has real mail) is set as `Reply-To` on
**every** outbound message — people reply to email regardless of what it says.

The copy **names the address** rather than relying on the header: the plain-text part is
what some clients render and what a forwarded message keeps, and "reply to this email" is
worthless in either if the header did not survive. When `EMAIL_REPLY_TO` is unset the
invitation is omitted entirely — offering no appeal route is better than offering one that
discards replies. Both branches are exercised in `templates.accountNotice`.

> **That inbox is identity-tier data.** A suspended member replying hands over their real
> email address next to handle-specific detail — a handle↔identity link arriving **outside**
> the immutable identity-access log that moderator lookups are required to go through. There
> is no clean alternative: the reason appeals go by email is that a suspended member cannot
> reach an in-app form. So restrict the mailbox to whoever moderates rather than sharing it,
> and treat it as a policy question for the PRD's moderation section, not a technical one.

## Sender reputation (`isUndeliverable`)

⚠️ **Nothing is ever sent to a domain that cannot exist**, checked at `EmailSender.deliver`
before the suppression lookup — it needs no database and no bounce to have happened yet.

Measured on live 2026-10-07, from Postmark's own stats: **81 sent, 8 bounced — a 9.9% bounce
rate**, with zero spam complaints. Every bounce was a seeded demo account at
`@demo.askapeer.invalid`, of which live carries 15 against 21 real accounts. Postmark starts
acting on a sender around 10%, and **every real member's sign-in code travels on that
reputation**, so a demo account must not be able to spend it.

- **The rule is by reserved domain, not by naming the demo one.** RFC 2606 and RFC 6761 set
  aside `.invalid`, `.test`, `.example` and `.localhost`, plus `example.com/.net/.org`,
  precisely so nothing resolves them. The next seed will invent a different domain; the rule
  is the same for all of them.
- ⚠️ **It must not be greedy**, and `verify:undeliverable` pins that: `someone@invalidate.com`
  and `someone@notexample.com` are real addresses and must still send. A suffix check that
  swallowed those would silently stop mail to members.
- The 15 existing demo addresses were also written into `identity.email_suppressions`, so
  nothing retried them in the window before this shipped.

**Deleting the demo accounts was the wrong fix**: `community.handles` cascades from
`identity.members`, so it would have taken the seeded discussions with it — and those are what
give a new member something to read.

## Checking the email templates (`/v1/admin/email-test`)

`GET /v1/admin/email-test` lists the thirteen member-facing templates and reports which
provider is wired — `willActuallySend` is false while `EMAIL_PROVIDER` is unset, which is
the confusion worth pre-empting, since the logging stub looks exactly like success from the
caller's side. `POST` with `{ to, template, reason? }` renders one and sends it through the
real sender.

**Why it exists.** Postmark caps an unapproved account at **100 test emails to your own
domain**, and several templates cannot be produced by using the app: you cannot see the
"expelled" email without expelling somebody, or the correction notice without sending a real
case back. Driving the app would also burn the allowance. This renders each on demand, so
the full set can be checked in a real client for a fraction of the budget — and afterwards
it is how you see a template change without staging a moderation action.

It is **not** a general send-mail endpoint: the template is a closed set, the recipient is
the only free field, and both admin guards plus an hourly rate limit sit in front of it.

**To actually send**, two Fly secrets are needed — neither is set yet:

```bash
flyctl secrets set POSTMARK_TOKEN=... EMAIL_PROVIDER=postmark -a askapeer-api
```

`EMAIL_FROM` already defaults to `AskaPeer <no-reply@mail.askapeer.co.uk>`, and that domain
is verified in Postmark (DKIM + Return-Path confirmed live 2026-08-03). **Note the recipient
restriction is on the *verified domain*** — `mail.askapeer.co.uk` has no MX, so a mailbox
there cannot receive. Either add a forwarder on that subdomain or add a Sender Signature on
`askapeer.co.uk`, which does have Microsoft 365 mail. Worth settling with one send before
planning around the other ninety-nine.

(Written while the account was pending. It was approved on 2026-08-03, the own-domain
restriction lifted, and `AUTH_DEV_MAGIC_LINK` has since been removed — see above.)

## Tag vocabulary admin (S13 phase 1, screen G8)

`/admin/config/tags` — browse and search the clinical vocabulary, and edit synonyms per tag.
`GET/PUT /v1/admin/taxonomy/tags…`, `POST …/preview`, `GET …/audit`.

- **Synonyms only, deliberately.** They change what *matches* and move nothing: a bad
  synonym over-tags some articles and is undone by deleting it. Structural edits —
  re-parenting, merging, retiring — change subtree expansion for search, feed classification
  and post filtering simultaneously, and get their own slice rather than riding along with
  the easy half.
- **The dry run is the feature.** `POST …/preview` runs the real classifier over the stored
  corpus with proposed synonyms and **writes nothing**, returning the before/after counts
  *and the titles that would newly match*. Without it, editing a synonym means saving,
  reclassifying the whole corpus and only then finding out — a loop slow enough that nobody
  experiments, which is the behaviour the screen exists to encourage. The count says how much
  changed; the titles say whether it changed the *right way*, which is the only way to catch
  a synonym that over-matches.
- **Save and apply are separate.** Saving is instant and reversible; applying rewrites every
  article's tags. Several edits, one apply — and a wrong save never silently rewrites the
  corpus on the way past.
- **Search matches synonyms as well as names**, because that is how an administrator checks
  their own work: having put "quadriceps" on eight scattered tags, searching it must find all
  eight.
- **Saves are audited.** `config.admin_audit_log` is required by EPIC-J §3 and had never been
  created, because nothing was editable — the vocabulary arrived by migration. Taxonomy edits
  are exactly what needs a record: a synonym alters what every member can find, in search and
  in their feed, without changing a single visible screen. Actor, before and after are all
  recorded; append-only, like `identity_access_log` and `moderation_actions`.
- Synonyms are normalised on save (trimmed, lowercased, deduped, one-character entries
  dropped) so the same word typed twice cannot become two.

### Adding a tag

"+ Add a tag" on `/admin/config/tags`: name, facet, optional parent id, optional synonyms.
**A blank parent means a new top-level region** — which is what Pelvis is — and the field
says so, because "leave blank" is otherwise ambiguous between "top level" and "I have not
decided yet", and those produce very different taxonomies.

The list shows each tag's **id**, because the add, move and merge fields all take one.
Copying it from the row is the whole workflow; hiding it would make those forms unusable.

### Structural edits (phase 2)

`POST /tags` (add), `PATCH /tags/:id` (rename and/or re-parent), `POST /tags/:id/retire`,
`POST /tags/:id/merge`. All audited. Three guards exist because each failure is one nobody
would notice for a while:

- **Cycles.** Re-parenting a node beneath its own descendant does not corrupt a row — it
  makes every read of the table hang, because they are all recursive CTEs (the tag picker,
  search subtree expansion, feed interest expansion). Refused, with a message saying why.
- **Sibling-scoped names.** `unique(parent_id, lower(name))` plus a partial unique on roots
  is what lets "Nerve" exist under several branches, so a clash is checked against the
  chosen parent and the message says where the clash is.
- **Merge touches three tables.** EPIC-J specifies merge as repointing `post_tags` — written
  before `research.article_tags` and `community.member_interests` existed. Each repoint is
  "move what can move, then delete the rest", because the winner may already hold the same
  row (an article carrying both tags, a member interested in both) and a bare update would
  violate the composite primary key and fail the whole merge. Merging a tag with children is
  refused rather than stranding them. Verified end to end: 2 posts, 3 articles and 2
  interests all moved, loser retired, one audit row.

**Re-parenting changes match confidence**, because `classify()` weights by depth — so a move
warrants an apply, and the UI says so.

**Still not built:** the "which tags never match anything, and which interests members pick
that stay silent" report, which would turn synonym work into a worklist ranked by real
demand rather than by sampling.

## Admin console (S11a)

An allowlisted **admin** role gets a console at `/admin` (web) backed by
`GET/POST /v1/admin/*` (API). Every route sits behind `JwtAuthGuard` + `AdminGuard`,
so the surface is reachable only by an allowlisted admin — see `admin.guard.ts` and the
allowlist in `apps/web/src/lib/admin.ts`.

Two slices landed here:

- **Read-only observability** (`GET`): members (filterable by verification status), a
  single member's verification journey, the manual **review queue**, and the immutable
  **verification audit log**.
- **Verification actions** (`POST /v1/admin/members/:id/verification-decision`): an admin
  clears a `pending`/`needs_more_info` application with **approve** / **reject** /
  **request_more_info**. This is EPIC-A §6 — the *manual* exit the automated pipeline never
  takes (§5's asymmetry means the worker only ever auto-*approves*; a reject is always a
  human's call).

The decision runs through the same `verification.transition()` as a system decision, so it
writes the same immutable `verification_decisions` row and fires the same status-change
email — the only difference is `decided_by` carries the **admin's** member id, not
`'system'`. That structural rule (§3: no status change without a decision row) is enforced
in one transaction, not by convention. The web action then revalidates `/admin`,
`/admin/review` and the member page so the new status and audit entry appear without a
refresh.

## ⚠️ A deploy can roll a release back, and both runs will say "success"

On 2026-09-30 GitHub did not fire the push event when #148 merged, so that deploy was
dispatched by hand. **The event was not lost — it arrived about eighteen minutes late**, by
which time #149 had shipped, and it deployed the older commit straight over the newer one.
Both runs reported success. The web app silently lost a release, and it was found only by
comparing a CSS class in the served bundle against a local build.

`concurrency: cancel-in-progress` does not help: the runs never overlapped.

`deploy.yml` now opens with a **guard job** that compares `github.sha` against the current tip
of `origin/main` and skips the deploy, with a warning annotation, when they differ. Replayed
against the real incident: `sha=cc77108 tip=7ef6e43 -> SKIP`.

⚠️ It also blocks deliberately deploying an older commit from the dispatch button. That is
intended — rolling back by re-deploying an old SHA leaves `main` disagreeing with what is live,
which is how the original confusion started. **Revert on main and let that deploy.**

**And regardless of the guard: verify a deploy by what is served**, not by the job's
conclusion. Compare the running image id against the one the job logged, and probe for a
string only the new build contains. See [[deploy-verify-what-is-served]] in the working notes.

## Deployed environments (Fly, prove phase)

Both apps deploy to Fly (London) on merge to `main` via `.github/workflows/deploy.yml`.
The API's `[deploy] release_command` runs migrations before the new release goes live.

**Every environment needs Postgres *and* Redis.** Redis is a hard dependency, not an
optimisation: registration enqueues the verification job (EPIC-A §5) and blocks on it,
so with Redis absent `POST /v1/auth/register` hangs indefinitely. Current staging wiring:

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Fly secret | `askapeer-db` |
| `REDIS_URL` | Fly secret | `askapeer-redis` (Upstash, lhr) until the cutover below, then `askapeer-redis-fly.internal`, our own. A secret, not `fly.toml [env]`, as the URL embeds a password |
| `POSTMARK_TOKEN` | Fly secret | the **Server** API token (Servers → your server → API Tokens), not the account token |
| `EMAIL_PROVIDER` | Fly secret | `postmark`. A secret rather than `[env]` only because that is where it was set; note a secret **does** override a `fly.toml [env]` value of the same name |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Fly secrets | push notifications; both or neither. ⚠️ Never replaced once live |
| `POSTMARK_WEBHOOK_SECRET` | Fly secret | **not yet set** — until it is, bounce and complaint callbacks are rejected and nothing reaches the suppression list |
| `VERIFICATION_SIMULATE` | `apps/api/fly.toml [env]` | staging only |
| `ADMIN_EMAILS` | Fly secret | comma-separated allowlist for `/admin`; a **secret, not `[env]`**, because this repo is public and the list is the founders' personal email addresses |

Admin access (S11a) is that allowlist, matched case-insensitively against `members.email`
and resolved **per request**, so adding or removing an admin takes effect without waiting
for a token to expire — but the value is read at construction, so the process must restart
to pick up a change (`flyctl secrets set` restarts the machines for you). There is no UI
for this yet; the moderator/administrator claims and their management surfaces are S11/S13.

The Redis instance is created with **eviction disabled**. BullMQ requires a `noeviction`
policy — under memory pressure an evicting Redis would silently drop queue keys and lose
verification jobs, where a refused write fails loudly instead.

### Redis: moved off Upstash (9 December 2026)

Done: live has used `askapeer-redis-fly` since 9 December 2026. The Upstash database is kept
for a week in case of a rollback, then deleted (around 16 December, with Adrian's yes).

Upstash charges per command, and it cost **$24.61 in November 2026**, about a fifth of the Fly bill.
Almost all of that is the three BullMQ queues (`verification`, `notifications`,
`research-ingestion`) checking for work every few seconds, around the clock, even when idle. Our own Redis on a Fly
machine costs a flat **~$2.65/month** (shared-cpu-1x 256 MB in lhr, plus a 1 GB volume).

**What it is:** `infra/redis/` (`fly.toml`, `Dockerfile`, `start.sh`), app `askapeer-redis-fly`.
- **Private only.** It has no `[http_service]` and no `[[services]]`, so nothing outside our Fly
  organisation can reach it. For the same reason the proxy never auto-stops it.
- **Password-protected.** The password comes from the app's Fly secret `REDIS_PASSWORD`.
- **Never evicts.** `noeviction`, which BullMQ needs (see above).
- **Saved to disk.** An append-only file on the volume, so jobs survive a restart, losing at
  most a second.
- **One machine** (`--ha=false`). Two would be two separate Redis servers, not a pair.

⚠️ **IPv6.** `<app>.internal` addresses on Fly are IPv6-only, and ioredis looks hosts up as IPv4
unless told otherwise. `redis.module.ts` and the pilot CLI pass `family: 0` (either). Without it
the API cannot reach this Redis at all. That change must be deployed **before** the switch.

**What is lost at the switch:** nothing that matters, if the queues are empty.
- The research import's schedule is re-created when the API starts.
- The sign-in rate-limit counters start again from zero.
- Check that no job is waiting, delayed or active (step 5).

**Cutover runbook.** Every step after the PR merge is a live change, so each needs Adrian's yes.

1. Merge the PR that adds `infra/redis/` and `family: 0`. That deploys the API with the new
   lookup, which still works with Upstash. Run the activity check first, as for any deploy.
2. Create the app and its disk:
   `flyctl apps create askapeer-redis-fly --org personal`, then
   `flyctl volumes create redis_data -a askapeer-redis-fly -r lhr -s 1 --yes`.
3. Set its password without printing it:
   `flyctl secrets set -a askapeer-redis-fly --stage REDIS_PASSWORD=$(openssl rand -hex 24)`.
4. Deploy it **from `infra/redis`**, which is the build context `start.sh` needs: `cd infra/redis && flyctl deploy --ha=false`.
   Check it with `flyctl ssh console -a askapeer-redis-fly -C 'sh -c "redis-cli -a $REDIS_PASSWORD --no-auth-warning ping"'`.
5. Run the activity check, and confirm the Upstash queues hold no waiting, delayed or active jobs.
6. Point the API at it. This restarts the API; the command reads the password from the Redis
   app so it is never shown:
   `flyctl secrets set -a askapeer-api REDIS_URL="redis://default:$(flyctl ssh console -a askapeer-redis-fly -C 'printenv REDIS_PASSWORD' | tr -d '\r\n')@askapeer-redis-fly.internal:6379"`.
7. Verify:
   - `/health` reports `redis.reachable: true`.
   - A sign-in code still sends, which exercises the rate limiter.
   - `redis-cli keys 'bull:research-ingestion:*'` on the new machine shows the import schedule.
   - The next import (00:00 or 12:00 UTC) logs as usual.
8. **Rollback:** `flyctl redis status askapeer-redis` shows the Upstash URL. Set `REDIS_URL` back
   to it.
9. After a week without trouble, delete Upstash: `flyctl redis destroy askapeer-redis`. Billing
   stops then.

### Machine autostop, and why one stays running

Both apps set `min_machines_running = 1`, so one machine per app stays up in `lhr` while
the second still stops when idle.

This is worth knowing before anyone "optimises" it back to zero. **Fly Proxy stops an idle
machine after several minutes, and that timeout is not configurable** — there is no
idle-timeout setting in `fly.toml`, so keeping a machine running is the *only* way to avoid
paying a cold start on the next request. During active testing the API paid it twice over,
because the web app's server-side fetch wakes the API after the web machine has itself
woken. Costs about **$3.32/month per app** at `shared-cpu-1x`/512mb.

Two related symptoms that were the same cause, and should now be rare:

- `flyctl ssh console -a askapeer-api` failing with *"app has no started VMs"* — the
  documented remedy was to `curl` the health endpoint first to wake it, and that still
  works if you meet it on the second machine.
- The research-feed/docs app (`min_machines_running = 0`, unchanged) can show a release
  stuck at "deploying" in the dashboard: the machines update, then auto-stop before Fly's
  final health confirmation. Cosmetic — confirm a deploy by curling for the new content,
  not by the dashboard badge.

Drop back to `0` if this staging app goes quiet for a stretch, and revisit at the AWS
migration.

`GET /health` (unprefixed) probes both dependencies and returns **503** if either is
down, so a missing one is visible rather than silent:

```json
{"status":"ok","db":{"reachable":true,"migrationsApplied":true},"redis":{"reachable":true}}
```

## Conventions established at S0

- **Module-per-epic** in the API (`src/<epic>/…`), matching the technical specs.
- **i18n from day one**: every user-facing string is a key in `apps/web/messages/en-GB.json` (never a hardcoded literal). Adding locales later is additive.
- **Themeable UI**: colours are CSS variables (`apps/web/src/app/globals.css`); the style guide, when ready, overrides the tokens — a theming pass, not a rewrite.
- **Emails are trimmed and lower-cased on the way in**, by `NormaliseEmail()` on the auth
  DTOs (`apps/api/src/auth/auth.dto.ts`) — on the DTO rather than in a service so any route
  added later is covered by construction. A unique index on `lower(email)` (migration
  `0017`) is the backstop that makes it hold even if a future path skips the DTO; a plain
  `.unique()` on the column is byte-wise and treats `Ade@x.com` and `ade@x.com` as two
  accounts for one inbox. Found in testing on 2026-08-01: signing in with different casing
  from registration silently found no member, and `requestLink` cannot say so, because
  revealing whether an address exists is a disclosure. Don't "simplify" either half away.
