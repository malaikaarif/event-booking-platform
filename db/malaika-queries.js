// Connect to mongodb://127.0.0.1:27400 (the router)
use evento
sh.status()                              // shards and how bookings is split
db.adminCommand({ listShards: 1 })       // both shards
db.users.find({}, { passwordHash: 0 })   // registered users
db.users.getIndexes()                    // unique email index
db.bookings.getShardDistribution()       // empty until data is seeded

// Replication: connect to mongodb://127.0.0.1:27101,127.0.0.1:27102,127.0.0.1:27103/?replicaSet=shard1
rs.status().members.map(m => m.name + " " + m.stateStr)
