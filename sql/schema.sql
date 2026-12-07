BEGIN;

CREATE TABLE events (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    starts_at timestamptz NOT NULL,
    total_seats integer NOT NULL CHECK (total_seats > 0)
);

CREATE TABLE reservations (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id integer NOT NULL REFERENCES events (id),
    user_id text NOT NULL,
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 4),
    status text NOT NULL CHECK (status IN ('held', 'confirmed', 'released')),
    expires_at timestamptz NOT NULL,
    confirmed_at timestamptz,
    CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL))
);

CREATE INDEX reservations_event_id_idx ON reservations (event_id);
CREATE INDEX reservations_confirmed_user_idx ON reservations (user_id)
    WHERE status = 'confirmed';

COMMIT;
