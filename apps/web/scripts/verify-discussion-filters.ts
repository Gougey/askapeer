/**
 * The Discussions search's URL parsing, pinned.
 *
 * The same lesson as `verify-feed-filters.ts`: the API refuses a value it does not recognise,
 * `apiGet` throws on the 400, and the member gets an error page. Old `/search` links redirect
 * here with whatever they carried, so this page sees URLs nobody here wrote.
 *
 * The rule: **nothing the API would reject may leave the parser**, and only criteria that
 * survive count as a search, because an empty search returns nothing where the list should be.
 *
 * Run: npm run verify:discussion-filters -w apps/web
 */
import { strict as assert } from 'node:assert';
import { discussionFilterParams, parseDiscussionFilters } from '../src/lib/discussion-filters';

let failures = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`pass  ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL  ${name}\n      ${(error as Error).message.split('\n')[0]}`);
  }
}

const A = '5ff0c8f0-cf01-5858-9531-3d948b33f3f5'; // a tag id, as old links carry

check('a bare visit is the list', () => {
  assert.equal(parseDiscussionFilters({}).asked, false);
});
check('a list page cursor alone is not a search', () => {
  assert.equal(parseDiscussionFilters({ cursor: 'abc' }).asked, false);
});
check('a keyword is trimmed, and blank is nothing', () => {
  assert.equal(parseDiscussionFilters({ q: '  knee ' }).q, 'knee');
  assert.equal(parseDiscussionFilters({ q: '   ' }).asked, false);
});
check('a keyword longer than the API accepts is cut, not sent', () => {
  assert.equal(parseDiscussionFilters({ q: 'x'.repeat(500) }).q?.length, 200);
});
// `tag` and `type` were criteria until December 2026, and links carrying them are still about.
const old = (params: Record<string, unknown>) =>
  parseDiscussionFilters(params as Parameters<typeof parseDiscussionFilters>[0]);
check('an old link by tag or type alone is the list, not an empty search', () => {
  assert.equal(old({ tag: A }).asked, false);
  assert.equal(old({ tag: '', type: 'case_discussion', sort: 'best' }).asked, false);
});
check('an old link with a keyword keeps the keyword and nothing else', () => {
  assert.deepEqual(old({ q: 'knee', tag: [A], type: 'question' }), {
    q: 'knee',
    sort: undefined,
    asked: true,
  });
});
check('a sort needs a keyword', () => {
  assert.equal(parseDiscussionFilters({ sort: 'relevance' }).sort, undefined);
  assert.equal(parseDiscussionFilters({ q: 'knee', sort: 'newest' }).sort, 'newest');
  assert.equal(parseDiscussionFilters({ sort: 'relevance' }).asked, false);
});
check('the same criteria always give the same scroll-history key', () => {
  const one = discussionFilterParams(parseDiscussionFilters({ q: 'knee' })).toString();
  const two = discussionFilterParams(parseDiscussionFilters({ q: ' knee ', cursor: '20' })).toString();
  assert.equal(one, two);
  assert.notEqual(one, discussionFilterParams(parseDiscussionFilters({ q: 'knee', sort: 'newest' })).toString());
});

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall discussion-filter checks passed');
