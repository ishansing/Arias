import { MongoClient } from "mongodb";

export const client = new MongoClient(
  process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017",
  {
    serverSelectionTimeoutMS: 3000,
  },
);
export const database = client.db(process.env.MONGODB_DATABASE ?? "letter");
