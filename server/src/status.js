import { Router } from "express";
import { MongoClient } from "mongodb";
import { requireAuth, requireRole } from "./auth.js";

export const statusRoutes = Router();

// open a short connection to ONE server, run one command, close it
async function ask(port, command) {
  const c = new MongoClient(`mongodb://127.0.0.1:${port}`, { directConnection: true, serverSelectionTimeoutMS: 2000 });
  try {
    return await c.db("admin").command(command);
  } finally {
    await c.close();
  }
}

statusRoutes.get("/admin/system-status", requireAuth, requireRole("admin"), async (req, res) => {
  // shard1: ask each member for its own role
  const members = await Promise.all([27101, 27102, 27103].map(async (port) => {
    try {
      const h = await ask(port, { hello: 1 });
      return { port, state: h.isWritablePrimary ? "PRIMARY" : h.secondary ? "SECONDARY" : "OTHER" };
    } catch {
      return { port, state: "DOWN" };
    }
  }));
  // shards: ask the router (mongos)
  let shards = [];
  try {
    shards = (await ask(27400, { listShards: 1 })).shards.map((s) => ({ id: s._id, host: s.host }));
  } catch {
    // router is down: leave the list empty
  }
  res.json({ members, shards });
});
