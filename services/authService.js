import { environment } from "../config/environment.js";
import { findLegacyAgentByCredentials, findManagedAgentByCredentials } from "./agentService.js";
import Agent from "../models/Agent.js";
import AppError from "../utils/appError.js";

export async function authenticateCredentials(username, password) {
    const normalizedUsername = typeof username === "string" ? username.trim().toLowerCase() : "";
    if (!environment.adminUsername || !environment.adminPassword) {
        throw new AppError(500, "ADMIN_USERNAME and ADMIN_PASSWORD are not configured on the server.");
    }

    if (normalizedUsername === environment.adminUsername.trim().toLowerCase()) {
        if (password === environment.adminPassword) {
            return { role: "admin", id: "admin", name: "Admin", username: normalizedUsername };
        }
        throw new AppError(401, "Invalid username or password. If you forgot your password, please contact the admin.");
    }

    const databaseAgent = await findManagedAgentByCredentials(normalizedUsername, password);
    if (databaseAgent) {
        if (!databaseAgent.username) {
            await Agent.updateOne(
                { _id: databaseAgent._id },
                { $set: { username: normalizedUsername } },
            );
        }
        return { role: "agent", id: databaseAgent.id, name: databaseAgent.name, username: normalizedUsername };
    }

    const legacyAgent = await findLegacyAgentByCredentials(normalizedUsername, password);
    if (legacyAgent) {
        return { role: "agent", id: legacyAgent.id, name: legacyAgent.name, username: legacyAgent.username };
    }
    throw new AppError(401, "Invalid username or password. If you forgot your password, please contact the admin.");
}
