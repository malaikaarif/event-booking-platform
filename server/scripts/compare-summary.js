// Materialized view speed comparison:   npm run demo:speed
import { client, db } from "../src/db.js";
import { salesPipeline, refreshSummary } from "../src/analytics.js";

async function time(work) {
  const start = performance.now();
  for (let i = 0; i < 5; i++) await work();
  return (performance.now() - start) / 5; // average of 5 runs
}
await client.connect();
await refreshSummary();
const live = await time(() => db.collection("events").aggregate(salesPipeline(new Date()), { allowDiskUse: true }).toArray());
const saved = await time(() => db.collection("mvEventSales").find().toArray());
console.log(`Live aggregation:          ${live.toFixed(1)} ms`);
console.log(`Reading mvEventSales:      ${saved.toFixed(1)} ms`);
console.log(`The saved summary is ${(live / saved).toFixed(1)} times faster, but only as fresh as the last refresh.`);
await client.close();
