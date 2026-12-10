ALTER TABLE auction_result_lines
    ADD COLUMN inferred_failure_initial_quantity integer,
    ADD CONSTRAINT ck_auction_result_line_inferred_failure CHECK (
        inferred_failure_initial_quantity IS NULL OR (
            inferred_failure_initial_quantity > 0
            AND quantity BETWEEN 0 AND inferred_failure_initial_quantity
            AND unit_price = 0 AND amount = 0
        )
    );

CREATE UNIQUE INDEX ux_auction_result_line_inferred_failure
    ON auction_result_lines (auction_attempt_id)
    WHERE inferred_failure_initial_quantity IS NOT NULL;
