// Database access control demo:   npm run demo:access
// Starts its OWN temporary MongoDB with authentication on port 27999 and deletes it afterwards.
// The team cluster is not touched.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";

const MONGOD = process.env.MONGOD ?? (process.platform === "win32" ? "C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe" : "mongod");
const PORT = 27999;
const password = randomUUID(); // new for every run, nothing secret is saved
const dir = mkdtempSync(join(tmpdir(), "evento-access-"));
const server = spawn(MONGOD, ["--auth", "--port", String(PORT), "--bind_ip", "127.0.0.1", "--dbpath", dir], { stdio: "ignore" });
server.on("error", (e) => { console.error(`Could not start mongod (${e.message}). Set MONGOD to the path of mongod.`); process.exit(1); });

const stopped = new Promise((done) => server.once("exit", done)); // listen before anything can stop it
const clients = [];
async function connect(user) {
  const auth = user ? `${user}:${password}@` : "";
  const c = new MongoClient(`mongodb://${auth}127.0.0.1:${PORT}/?authSource=admin&directConnection=true`, { serverSelectionTimeoutMS: 20000 });
  clients.push(c);
  await c.connect();
  return c;
}
let failed = 0;
async function expect(title, allowed, action) {
  let worked = true;
  try { await action(); } catch (e) { if (e.code !== 13) throw e; worked = false; } // 13 = Unauthorized
  if (worked !== allowed) failed++;
  console.log(`${worked === allowed ? "PASS" : "FAIL"}  ${title}: ${worked ? "allowed" : "DENIED"}`);
}

try {
  // first user (allowed once from localhost), then everything else as that user
  await (await connect()).db("admin").command({ createUser: "root", pwd: password, roles: ["root"] });
  const root = await connect("root");
  const admin = root.db("admin");
  const evento = root.db("evento");
  await evento.collection("events").insertMany([{ title: "Public", status: "published", organizerId: 1 }, { title: "Draft", status: "draft", organizerId: 2 }]);
  await evento.collection("users").insertOne({ email: "a@evento.test", passwordHash: "x" });
  await evento.createCollection("publicEvents", { viewOn: "events", pipeline: [{ $match: { status: "published" } }, { $project: { organizerId: 0 } }] });

  // analyst may read only the view and the summary
  await admin.command({ createRole: "eventoAnalyst", roles: [], privileges: ["publicEvents", "mvEventSales"].map((collection) => ({ resource: { db: "evento", collection }, actions: ["find"] })) });
  await admin.command({ createUser: "appService", pwd: password, roles: [{ role: "readWrite", db: "evento" }] });
  await admin.command({ createUser: "clusterMonitor", pwd: password, roles: ["clusterMonitor"] });
  await admin.command({ createUser: "analyst", pwd: password, roles: ["eventoAnalyst"] });

  const app = (await connect("appService")).db("evento");
  const monitor = await connect("clusterMonitor");
  const analyst = (await connect("analyst")).db("evento");

  await expect("appService reads users", true, () => app.collection("users").findOne());
  await expect("appService writes bookings", true, () => app.collection("bookings").insertOne({ demo: true }));
  await expect("appService creates a database user", false, () => app.command({ createUser: "intruder", pwd: password, roles: [] }));
  await expect("clusterMonitor reads server status", true, () => monitor.db("admin").command({ serverStatus: 1 }));
  await expect("clusterMonitor reads users", false, () => monitor.db("evento").collection("users").findOne());
  await expect("analyst reads the publicEvents view", true, () => analyst.collection("publicEvents").findOne());
  await expect("analyst reads the events collection", false, () => analyst.collection("events").findOne());
  await expect("analyst reads users", false, () => analyst.collection("users").findOne());
  await expect("analyst changes the summary", false, () => analyst.collection("mvEventSales").insertOne({ revenue: 0 }));

  console.log(failed ? `\n${failed} check(s) FAILED` : "\nAccess control demo passed.");
} finally {
  await Promise.all(clients.map((c) => c.close()));
  server.kill();
  await stopped;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
