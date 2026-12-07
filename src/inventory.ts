// The event is aliased as e and cutoff is supplied once per statement.
export const availableSeats = `
  e.total_seats - COALESCE((
    SELECT SUM(r.quantity)
    FROM reservations r
    WHERE r.event_id = e.id
      AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > cutoff))
  ), 0)
`;
