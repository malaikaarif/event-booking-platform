import express from "express";
import { client, db } from "./db.js";

const app = express();
app.use(express.json()); // read JSON request bodies

// health check: asks MongoDB which replica set we reached
app.get("/api/health", async (req, res) => {
  const info = await db.command({ hello: 1 });
  res.json({ ok: true, replicaSet: info.setName });
});

await client.connect(); // stop early if MongoDB is off
app.listen(3000, () => console.log("API on http://localhost:3000"));
