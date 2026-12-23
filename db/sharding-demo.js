const t = db.getSiblingDB("shardtest");
t.dropDatabase();                                   // clean start, only the test database
sh.shardCollection("shardtest.bookings", { userId: "hashed" });
// 10,000 fake bookings from 1,000 users
t.bookings.insertMany(Array.from({ length: 10000 }, (_, i) => ({ userId: i % 1000, amount: i })));
print(t.bookings.getShardDistribution());
// with the shard key: one shard. Without it: all shards
print("With userId: " + t.bookings.find({ userId: 5 }).explain().queryPlanner.winningPlan.stage);
print("Without userId: " + t.bookings.find({ amount: 500 }).explain().queryPlanner.winningPlan.stage);
