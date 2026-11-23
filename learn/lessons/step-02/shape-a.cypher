// Shape A: a registration is a relationship (:User)-[:PLAYS_IN {…}]->(:Game).
// Game 7 has room for 3. Anna, Bram, Bram's guest Erik, then Chen (who is on the waitlist).
CREATE (g:Game {id: 7, maxPlayers: 3, dateTime: datetime('2026-11-20T19:30:00')})
CREATE (anna:User {id: 1, displayName: 'Anna'}), (bram:User {id: 2, displayName: 'Bram'}),
       (chen:User {id: 3, displayName: 'Chen'}), (dana:User {id: 4, displayName: 'Dana'})
CREATE (anna)-[:PLAYS_IN {id: 101, paid: true, createdAt: datetime('2026-11-10T09:00:00')}]->(g)
CREATE (bram)-[:PLAYS_IN {id: 102, paid: false, createdAt: datetime('2026-11-10T09:05:00')}]->(g)
CREATE (bram)-[:PLAYS_IN {id: 103, paid: false, guestName: 'Erik', createdAt: datetime('2026-11-10T09:06:00')}]->(g)
CREATE (chen)-[:PLAYS_IN {id: 104, paid: true, createdAt: datetime('2026-11-11T18:00:00')}]->(g);

// Payment requests cannot point at a relationship, so they keep the registration id as a plain value.
MATCH (bram:User {id: 2})
CREATE (:PaymentRequest {id: 501, registrationId: 102, amountCents: 750, paid: false})-[:BILLED_TO]->(bram)
CREATE (:PaymentRequest {id: 502, registrationId: 103, amountCents: 750, paid: false})-[:BILLED_TO]->(bram);

// Anna offers her spot; Dana is invited. The offer, too, can only hold the registration id.
MATCH (anna:User {id: 1}), (dana:User {id: 4})
CREATE (o:SpotOffer {id: 901, registrationId: 101})-[:OFFERED_BY]->(anna)
CREATE (o)-[:INVITED]->(dana);
