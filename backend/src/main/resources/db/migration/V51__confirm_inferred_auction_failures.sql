ALTER TABLE auction_result_lines
    ADD COLUMN inferred_failure_confirmed_at timestamp without time zone,
    ADD COLUMN inferred_failure_confirmed_by text,
    ADD CONSTRAINT ck_auction_result_line_inferred_failure_confirmation CHECK (
        (inferred_failure_confirmed_at IS NULL AND inferred_failure_confirmed_by IS NULL)
        OR (inferred_failure_confirmed_at IS NOT NULL
            AND inferred_failure_initial_quantity IS NOT NULL AND quantity > 0)
    );
