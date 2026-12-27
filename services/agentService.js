import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync } from "node:crypto";
import Agent from "../models/Agent.js";
import { environment } from "../config/environment.js";
import AppError from "../utils/appError.js";

let cachedCryptoKeys;
const loggedUndecryptableAgentIds = new Set();
let activeStatusRemovalComplete = false;

function getCryptoKeys() {
    const secret = environment.agentKeyEncryptionSecret;
    if (!secret || secret.length < 32) {
        throw new AppError(503, "Login is temporarily unavailable. Please contact the administrator.");
    }

    if (!cachedCryptoKeys) {
        const derivedKeys = scryptSync(secret, "vynaro-agent-key-v1", 64);
        cachedCryptoKeys = {
            encryptionKey: derivedKeys.subarray(0, 32),
            hashKey: derivedKeys.subarray(32),
        };
    }
    return cachedCryptoKeys;
}

function hashAgentKey(key, hashKey) {
    return createHmac("sha256", hashKey).update(key).digest("hex");
}

function encryptAgentKey(key, encryptionKey) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

function decryptAgentKey(value, encryptionKey) {
    const [encodedIv, encodedTag, encodedData] = value.split(".");
    if (!encodedIv || !encodedTag || !encodedData) {
        throw new AppError(500, "Stored agent key has an invalid encrypted format.");
    }

    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, Buffer.from(encodedIv, "base64url"));
    decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
    return Buffer.concat([
        decipher.update(Buffer.from(encodedData, "base64url")),
        decipher.final(),
    ]).toString("utf8");
}

function serializeAgent(agent, encryptionKey) {
    return {
        id: agent.id,
        name: agent.name,
        username: agent.username || agent.id,
        password: decryptAgentKey(agent.keyEncrypted, encryptionKey),
        managed: true,
    };
}

export function getLegacyAgentAccounts() {
    let accounts;
    try {
        accounts = JSON.parse(environment.agentKeysJson);
    } catch {
        throw new AppError(500, "AGENT_KEYS_JSON must contain a valid JSON array.");
    }

    if (!Array.isArray(accounts) || accounts.some((account) =>
        !account
        || typeof account.id !== "string"
        || !account.id.trim()
        || account.id.trim() === "admin"
        || typeof account.name !== "string"
        || !account.name.trim()
        || (account.username !== undefined && (typeof account.username !== "string" || !account.username.trim()))
        || typeof account.key !== "string"
        || !account.key.trim()
    )) {
        throw new AppError(500, "AGENT_KEYS_JSON must contain agents with a valid id and name and a non-empty key.");
    }

    const ids = accounts.map((account) => account.id.trim());
    const keys = accounts.map((account) => account.key);
    const usernames = accounts.map((account) => (account.username || account.id).trim().toLowerCase());
    if (
        new Set(ids).size !== ids.length
        || new Set(keys).size !== keys.length
        || new Set(usernames).size !== usernames.length
        || keys.includes(environment.adminPassword)
        || usernames.includes(environment.adminUsername?.trim().toLowerCase())
    ) {
        throw new AppError(500, "AGENT_KEYS_JSON must contain unique IDs and usernames that differ from the admin account, and passwords that differ from the admin password.");
    }

    return accounts.map((account) => ({
        ...account,
        id: account.id.trim(),
        name: account.name.trim(),
        username: (account.username || account.id).trim().toLowerCase(),
    }));
}

export async function findManagedAgentByCredentials(username, password) {
    const { hashKey } = getCryptoKeys();
    const escapedUsername = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return Agent.findOne({
        $or: [
            { username },
            { username: { $exists: false }, id: { $regex: `^${escapedUsername}$`, $options: "i" } },
        ],
        keyHash: hashAgentKey(password || "", hashKey),
    })
        .lean();
}

export async function findLegacyAgentByCredentials(username, password) {
    const account = getLegacyAgentAccounts().find((agent) => agent.username === username && agent.key === password);
    if (!account || await Agent.exists({ id: account.id })) return null;
    return account;
}

export async function listAgents() {
    const { encryptionKey } = getCryptoKeys();
    if (!activeStatusRemovalComplete) {
        await Agent.updateMany({}, { $unset: { active: "" } }, { strict: false });
        activeStatusRemovalComplete = true;
    }
    const legacyAccounts = getLegacyAgentAccounts();
    const databaseAgents = await Agent.find().select("+keyEncrypted").sort({ name: 1 }).lean();
    const databaseIds = new Set(databaseAgents.map((agent) => agent.id));
    const legacyAgents = legacyAccounts
        .filter((agent) => !databaseIds.has(agent.id))
        .map((agent) => ({
            id: agent.id,
            name: agent.name,
            username: agent.username,
            password: agent.key,
            managed: false,
        }));
    const managedAgents = databaseAgents.map((agent) => {
        try {
            return serializeAgent(agent, encryptionKey);
        } catch (error) {
            if (!loggedUndecryptableAgentIds.has(agent.id)) {
                console.warn(`Saved login key for agent "${agent.id}" is unavailable. Restore the original encryption secret or reset this agent's key.`, error.message);
                loggedUndecryptableAgentIds.add(agent.id);
            }
            return {
                id: agent.id,
                name: agent.name,
                username: agent.username || agent.id,
                password: null,
                managed: true,
                keyUnavailable: true,
            };
        }
    });
    return [...managedAgents, ...legacyAgents];
}

export async function getAgentNamesById(ids) {
    const uniqueIds = [...new Set(ids.filter((id) => id && id !== "admin"))];
    if (!uniqueIds.length) return {};

    const databaseAgents = await Agent.find({ id: { $in: uniqueIds } }).select("id name").lean();
    const databaseIds = new Set(databaseAgents.map((agent) => agent.id));
    const legacyAgents = getLegacyAgentAccounts().filter((agent) => !databaseIds.has(agent.id));
    return Object.fromEntries([...databaseAgents, ...legacyAgents].map((agent) => [agent.id, agent.name]));
}

export async function createAgent({ id, name, username, password }) {
    if (username === environment.adminUsername?.trim().toLowerCase()) {
        throw new AppError(409, "Project Manager username must be different from the admin username.");
    }
    if (password === environment.adminPassword) {
        throw new AppError(409, "Project Manager password must be different from the admin password.");
    }

    const legacyAccounts = getLegacyAgentAccounts();
    const legacyConflict = legacyAccounts.some((agent) =>
        (agent.key === password && agent.id !== id) || (agent.username === username && agent.id !== id));
    if (legacyConflict) throw new AppError(409, "This username or password is already assigned to another Project Manager.");

    const { encryptionKey, hashKey } = getCryptoKeys();
    try {
        const agent = await Agent.create({
            id,
            name,
            username,
            keyHash: hashAgentKey(password, hashKey),
            keyEncrypted: encryptAgentKey(password, encryptionKey),
        });
        return serializeAgent(agent.toObject(), encryptionKey);
    } catch (error) {
        if (error.code === 11000) throw new AppError(409, "A Project Manager with this ID, username, or password already exists.");
        throw new AppError(400, error.message);
    }
}

export async function updateAgent(id, { name, username, password }) {
    if (username === environment.adminUsername?.trim().toLowerCase()) {
        throw new AppError(409, "Project Manager username must be different from the admin username.");
    }
    if (password && password === environment.adminPassword) {
        throw new AppError(409, "Project Manager password must be different from the admin password.");
    }

    const legacyConflict = getLegacyAgentAccounts().some((agent) =>
        (agent.username === username && agent.id !== id) || (password && agent.key === password && agent.id !== id));
    if (legacyConflict) throw new AppError(409, "This username or password is already assigned to another Project Manager.");

    const { encryptionKey, hashKey } = getCryptoKeys();
    const agent = await Agent.findOne({ id }).select("+keyHash +keyEncrypted");
    if (!agent) throw new AppError(404, "Project Manager not found.");

    const updates = { name, username };
    if (password) {
        updates.keyHash = hashAgentKey(password, hashKey);
        updates.keyEncrypted = encryptAgentKey(password, encryptionKey);
    }
    agent.set(updates);

    try {
        await agent.save();
    } catch (error) {
        if (error.code === 11000) throw new AppError(409, "This username or password is already assigned to another Project Manager.");
        throw new AppError(400, error.message);
    }
    return serializeAgent(agent.toObject(), encryptionKey);
}

export async function deleteAgent(id) {
    if (getLegacyAgentAccounts().some((agent) => agent.id === id)) {
        throw new AppError(409, "Remove this Project Manager from AGENT_KEYS_JSON before deleting the account.");
    }

    const agent = await Agent.findOneAndDelete({ id });
    if (!agent) throw new AppError(404, "Project Manager not found.");
    return { ok: true };
}
