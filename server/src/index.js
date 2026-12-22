import express from "express";
import { client, db } from "./db.js";
import { authRoutes } from "./auth.js";
import { statusRoutes } from "./status.js";

const app = express();
app.use(express.json()); // read JSON request bodies
app.use("/api", authRoutes); // register, login, me

app.use("/api", statusRoutes); // admin only

app.get("/api/health", async (req, res) => {
  const info = await db.command({ hello: 1 });
  res.json({ ok: true, replicaSet: info.setName });
});

await client.connect();
await db.collection("users").createIndex({ email: 1 }, { unique: true }); // one account per email
app.listen(3000, () => console.log("API on http://localhost:3000"));
