import { environment } from "../config/environment.js";
import { findLegacyAgentByKey, findManagedAgentByKey } from "./agentService.js";
import AppError from "../utils/appError.js";

export async function authenticateApiKey(key) {
    if (!environment.adminKey) {
        throw new AppError(500, "ADMIN_KEY is not configured on the server.");
    }

    if (key === environment.adminKey) {
        return { role: "admin", id: "admin", name: "Admin" };
    }

    const databaseAgent = await findManagedAgentByKey(key);
    if (databaseAgent) return { role: "agent", id: databaseAgent.id, name: databaseAgent.name };

    const legacyAgent = await findLegacyAgentByKey(key);
    if (legacyAgent) return { role: "agent", id: legacyAgent.id, name: legacyAgent.name };
    throw new AppError(401, "Invalid login key.");
}
