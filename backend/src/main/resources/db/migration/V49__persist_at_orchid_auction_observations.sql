CREATE TABLE auction_at_orchid_observations (
    partner_id bigint NOT NULL,
    auction_date date NOT NULL,
    source text NOT NULL,
    last_checked_at timestamptz NOT NULL,
    last_confirmed_at timestamptz,
    trade_quantity bigint,
    PRIMARY KEY (partner_id, auction_date, source),
    CONSTRAINT fk_at_orchid_auction_partner
        FOREIGN KEY (partner_id) REFERENCES business_partners (id),
    CONSTRAINT ck_at_orchid_auction_confirmation_time
        CHECK (last_confirmed_at <= last_checked_at),
    CONSTRAINT ck_at_orchid_auction_source_quantity
        CHECK (
            (source = 'STATISTICS' AND ((last_confirmed_at IS NULL AND trade_quantity IS NULL)
              OR (last_confirmed_at IS NOT NULL AND trade_quantity IS NOT NULL AND trade_quantity > 0)))
            OR (source = 'REALTIME' AND trade_quantity IS NULL)
        )
);
