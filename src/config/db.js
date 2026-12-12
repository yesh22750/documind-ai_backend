import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDB() {
  if (!env.mongoUri) {
    throw new Error(
      "MONGODB_URI is missing. Configure it in Render Environment Variables."
    );
  }

  if (
    env.mongoUri.includes("127.0.0.1") ||
    env.mongoUri.includes("localhost")
  ) {
    throw new Error(
      "MONGODB_URI points to localhost. Use your MongoDB Atlas connection string in production."
    );
  }

  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 15000,
  });

  console.log("MongoDB connected successfully.");
}