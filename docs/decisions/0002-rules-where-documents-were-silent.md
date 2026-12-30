# 0002: Rules where the documents were silent

Status: proposed, for the project owner to confirm. Numbers are in the `config` table.

- Leagues are decided by **stars** (the documents test "stars 1,999/2,000").
- A passed level pays correct answers x points per answer. A failed level pays nothing.
- A player holds only the current and next question. Each answer returns one more.
- The timer may start up to 5 s after the previous answer, or 30 s after a wrong one while the
  explanation is read.
- 1 vs 1 pairs the same course **and the same league**, so that no higher-league data is shown.
- A league N match draws from difficulty band N + 1, at most 5. Clashes use band 1.
- Computer opponents never earn stars from matches and are never promoted.
- Deleted accounts are purged after 14 days.
- A turn-by-turn clash that expires forfeits the player who never started.
- An account may skip the 90-day wait only for its first username and for changing capitals.
- Email links are sent through Resend.
- "Top N%" is computed when read, not stored at week close.
- Facts are a fixed list in the database; `bootstrap` returns a random ten. No job writes new ones.
- Each course starts with the same topics in all six difficulty bands; the band sets the depth.
  Per-band topic lists are still to be written.
- Computer opponents accept friend requests on the hourly job, so it can take over an hour.
