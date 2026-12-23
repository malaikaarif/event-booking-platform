// Query optimization demo: the same query WITHOUT an index and WITH it.
// hint({ $natural: 1 }) forces a full collection scan, so no index is ever dropped (safe on demo day).
// Run from the server folder:   node --env-file=.env scripts/explain.js
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db();

// real ids from the seeded data
const user = await db.collection("users").findOne({ email: "customer@evento.test" });
const claim = user && (await db.collection("bookings").findOne({ userId: user._id }));
if (!claim) throw new Error("No demo data found. Run: npm run setup, then npm run seed");

// the 3 queries the app really runs
const queries = [
  { title: "Events by city and category, sorted by date", coll: "events",
    filter: { city: "Lahore", category: "Music", startsAt: { $gte: new Date() } }, sort: { startsAt: 1 } },
  { title: "My bookings, newest first", coll: "bookings",
    filter: { userId: user._id }, sort: { createdAt: -1 } },
  { title: "Taken seats of one event", coll: "seatClaims",
    filter: { eventId: claim.eventId }, sort: {} },
];

// walk the winning plan and collect every stage and index name (works on one server and through mongos)
function walk(node, stages, indexes) {
  if (!node || typeof node !== "object") return;
  if (typeof node.stage === "string") stages.add(node.stage);
  if (node.indexName) indexes.add(node.indexName);
  for (const child of Object.values(node)) walk(child, stages, indexes);
}

async function measure(q, noIndex) {
  const cursor = db.collection(q.coll).find(q.filter).sort(q.sort);
  if (noIndex) cursor.hint({ $natural: 1 });
  const plan = await cursor.explain("executionStats");
  const stages = new Set(), indexes = new Set();
  walk(plan.queryPlanner.winningPlan, stages, indexes);
  const s = plan.executionStats;
  return { stages: [...stages].join(", "), index: [...indexes].join(", ") || "none",
    returned: s.nReturned, docs: s.totalDocsExamined, keys: s.totalKeysExamined, ms: s.executionTimeMillis };
}

let report = "# Query optimization with explain()\n\nBefore = forced collection scan. After = the planner uses the index.\n";
for (const q of queries) {
  const before = await measure(q, true);
  const after = await measure(q, false);
  report += `\n## ${q.title} (${q.coll})\n\n| | Before | After |\n|---|---|---|\n`;
  for (const [label, key] of [["Stages", "stages"], ["Index", "index"], ["Returned", "returned"],
    ["Docs examined", "docs"], ["Keys examined", "keys"], ["Time (ms)", "ms"]]) {
    report += `| ${label} | ${before[key]} | ${after[key]} |\n`;
  }
}

console.log(report);
writeFileSync(new URL("../../docs/explain-results.md", import.meta.url), report);
console.log("Saved to docs/explain-results.md");
await client.close();