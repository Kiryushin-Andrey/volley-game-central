// Shape B (ADR 1): a registration is a node (:Registration)-[:REGISTERED_BY]->(:User), (:Registration)-[:FOR]->(:Game).
// The same people and games as shape A.
CREATE (g:Game {id: 7, maxPlayers: 3, dateTime: datetime('2026-11-20T19:30:00')})
CREATE (anna:User {id: 1, displayName: 'Anna'}), (bram:User {id: 2, displayName: 'Bram'}),
       (chen:User {id: 3, displayName: 'Chen'}), (dana:User {id: 4, displayName: 'Dana'})
CREATE (r1:Registration {id: 101, paid: true, createdAt: datetime('2026-11-10T09:00:00')})-[:FOR]->(g), (r1)-[:REGISTERED_BY]->(anna)
CREATE (r2:Registration {id: 102, paid: false, createdAt: datetime('2026-11-10T09:05:00')})-[:FOR]->(g), (r2)-[:REGISTERED_BY]->(bram)
CREATE (r3:Registration {id: 103, paid: false, guestName: 'Erik', createdAt: datetime('2026-11-10T09:06:00')})-[:FOR]->(g), (r3)-[:REGISTERED_BY]->(bram)
CREATE (r4:Registration {id: 104, paid: true, createdAt: datetime('2026-11-11T18:00:00')})-[:FOR]->(g), (r4)-[:REGISTERED_BY]->(chen);

// Payment requests and the spot offer point at the registration itself.
MATCH (bram:User {id: 2}), (r2:Registration {id: 102}), (r3:Registration {id: 103})
CREATE (p1:PaymentRequest {id: 501, amountCents: 750, paid: false})-[:FOR]->(r2), (p1)-[:BILLED_TO]->(bram)
CREATE (p2:PaymentRequest {id: 502, amountCents: 750, paid: false})-[:FOR]->(r3), (p2)-[:BILLED_TO]->(bram);

MATCH (anna:User {id: 1}), (dana:User {id: 4}), (r1:Registration {id: 101})
CREATE (o:SpotOffer {id: 901})-[:OFFERS]->(r1), (o)-[:OFFERED_BY]->(anna), (o)-[:INVITED]->(dana);
