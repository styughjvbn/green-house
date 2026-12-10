-- Matching and failure inference share one round limit instead of a per-market value.
-- Every stored version is rewritten so any version (the demo keeps version 1) stays readable.
-- Where markets disagreed the larger limit is kept, which only widens the candidate window.
UPDATE auction_matching_rules
   SET rules = jsonb_set(
         rules,
         '{markets}',
         (SELECT jsonb_agg(market - 'maxRounds' ORDER BY position)
            FROM jsonb_array_elements(rules -> 'markets') WITH ORDINALITY AS m(market, position)))
       || jsonb_build_object(
         'maxRounds',
         COALESCE((SELECT max((market ->> 'maxRounds')::int)
                     FROM jsonb_array_elements(rules -> 'markets') AS m(market)), 6))
 WHERE NOT rules ? 'maxRounds';
