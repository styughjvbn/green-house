ALTER TABLE auction_collected_results
    ADD COLUMN automatic_match_review jsonb
    CHECK (automatic_match_review IS NULL OR jsonb_typeof(automatic_match_review) = 'object');
