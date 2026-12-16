import "dotenv/config";
import { MongoClient } from "mongodb";

const client = new MongoClient(
  `mongodb://${process.env.DB_USER}:${process.env.DB_PASSWORD}@ac-fp5z2sz-shard-00-00.yfbjwpb.mongodb.net:27017,ac-fp5z2sz-shard-00-01.yfbjwpb.mongodb.net:27017,ac-fp5z2sz-shard-00-02.yfbjwpb.mongodb.net:27017/?ssl=true&replicaSet=atlas-fg8pkp-shard-0&authSource=admin`
);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const connectedClient = await connectToMongoDB();
const fixMateCollection = connectedClient.db("FixMate");

export const services = fixMateCollection.collection("services");
export const bookings = fixMateCollection.collection("bookings");
export const savedServices = fixMateCollection.collection("savedServices");
export const payments = fixMateCollection.collection("payments");
export const users = fixMateCollection.collection("user");
