import { connectToDatabase } from "../config/database.js";

export default async function databaseMiddleware(_request, response, next) {
    try {
        await connectToDatabase();
        return next();
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        return response.status(503).json({ error: "Database connection is unavailable." });
    }
}
