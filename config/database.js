import mongoose from "mongoose";
import { environment } from "./environment.js";

let databaseConnection;

export function connectToDatabase() {
    if (!environment.mongoUri) {
        return Promise.reject(new Error("MONGODB_URI is not configured on the server."));
    }

    if (!databaseConnection) {
        databaseConnection = mongoose.connect(environment.mongoUri).catch((error) => {
            databaseConnection = undefined;
            throw error;
        });
    }

    return databaseConnection;
}

export function getDatabaseReadyState() {
    return mongoose.connection.readyState === 1;
}
