-- An operator may state that a lot was not offered on an inferred round.
-- The inferred quantity drops to zero and the initial quantity remains for history.
ALTER TABLE auction_result_lines
    ADD COLUMN inferred_failure_dismissed_at timestamp without time zone,
    ADD COLUMN inferred_failure_dismissed_by text,
    ADD CONSTRAINT ck_auction_result_line_inferred_failure_dismissal CHECK (
        (inferred_failure_dismissed_at IS NULL AND inferred_failure_dismissed_by IS NULL)
        OR (inferred_failure_dismissed_at IS NOT NULL
            AND inferred_failure_initial_quantity IS NOT NULL
            AND inferred_failure_confirmed_at IS NULL
            AND quantity = 0)
    );
