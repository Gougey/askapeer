-- "t junction" and "tjunction" mean "t-junction", the distal musculotendinous T-junction of
-- biceps femoris (pilot feedback, December 2026; Andrew confirmed there are no others yet).
--
-- Not a row in `search_abbreviations`, for the reason S&C is not: the parser drops a lone "t"
-- as a stopword, so "t junction" reaches search as 'junction', which found 1,534 papers, few of
-- them about the hamstring. The spelling is fixed before parsing, as 0063 does.
--
-- The same stopword rule applies to what is indexed, so a paper or post that writes "T junction"
-- is stored as 'junction' alone and the hyphenated phrase cannot find it. Hence the second step:
-- the phrase, OR "junction" in something that also mentions the hamstring or biceps femoris.
-- The lookbehind leaves "don't junction" and an excluded "-t junction" alone.
CREATE OR REPLACE FUNCTION "community"."search_tsquery"(q text) RETURNS tsquery
  LANGUAGE sql STABLE
  AS $$
    SELECT ts_rewrite(
      ts_rewrite(
        websearch_to_tsquery(
          'english',
          regexp_replace(
            regexp_replace(
              q,
              $re$(?<![[:alnum:]_'’])s(\s*[&+]\s*|\s+and\s+)c(?![[:alnum:]_])$re$,
              '"strength and conditioning"',
              'gi'
            ),
            $re$(?<![[:alnum:]_'’-])t[\s–—]*junction(s?)(?![[:alnum:]_])$re$,
            't-junction\1',
            'gi'
          )
        ),
        'SELECT target, substitute FROM community.search_rewrites'
      ),
      $q$'t-junction' <2> 'junction'$q$::tsquery,
      $q$('t-junction' <2> 'junction') | ('junction' & ('hamstr' | ('bicep' <-> 'femori')))$q$::tsquery
    )
  $$;
