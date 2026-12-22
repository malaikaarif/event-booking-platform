import { MongoClient } from "mongodb"; // official driver
export const client = new MongoClient(process.env.MONGO_URI); // address from .env
export const db = client.db(); // uses "evento" from the address
