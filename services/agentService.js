import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync } from "node:crypto";
import Agent from "../models/Agent.js";
import { environment } from "../config/environment.js";
import AppError from "../utils/appError.js";

let cachedCryptoKeys;
const loggedUndecryptableAgentIds = new Set();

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
        key: decryptAgentKey(agent.keyEncrypted, encryptionKey),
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
        || typeof account.key !== "string"
        || !account.key.trim()
    )) {
        throw new AppError(500, "AGENT_KEYS_JSON must contain agents with a valid id and name and a non-empty key.");
    }

    const ids = accounts.map((account) => account.id.trim());
    const keys = accounts.map((account) => account.key);
    if (new Set(ids).size !== ids.length || new Set(keys).size !== keys.length || keys.includes(environment.adminKey)) {
        throw new AppError(500, "AGENT_KEYS_JSON must contain unique agent ids and keys that differ from ADMIN_KEY.");
    }

    return accounts.map((account) => ({ ...account, id: account.id.trim(), name: account.name.trim() }));
}

export async function findManagedAgentByKey(key) {
    const { hashKey } = getCryptoKeys();
    return Agent.findOne({ keyHash: hashAgentKey(key || "", hashKey) })
        .lean();
}

export async function findLegacyAgentByKey(key) {
    const account = getLegacyAgentAccounts().find((agent) => agent.key === key);
    if (!account || await Agent.exists({ id: account.id })) return null;
    return account;
}

export async function listAgents() {
    const { encryptionKey } = getCryptoKeys();
    const databaseAgents = await Agent.find().select("+keyEncrypted").sort({ name: 1 }).lean();
    const databaseIds = new Set(databaseAgents.map((agent) => agent.id));
    const legacyAgents = getLegacyAgentAccounts()
        .filter((agent) => !databaseIds.has(agent.id))
        .map((agent) => ({ id: agent.id, name: agent.name, key: agent.key, managed: false }));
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
                key: null,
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

export async function createAgent({ id, name, key }) {
    if (key === environment.adminKey) {
        throw new AppError(409, "Agent key must be different from the admin key.");
    }

    const legacyConflict = getLegacyAgentAccounts().some((agent) => agent.key === key && agent.id !== id);
    if (legacyConflict) throw new AppError(409, "This key is already assigned to another agent.");

    const { encryptionKey, hashKey } = getCryptoKeys();
    try {
        const agent = await Agent.create({
            id,
            name,
            keyHash: hashAgentKey(key, hashKey),
            keyEncrypted: encryptAgentKey(key, encryptionKey),
        });
        return serializeAgent(agent.toObject(), encryptionKey);
    } catch (error) {
        if (error.code === 11000) throw new AppError(409, "An agent with this ID or key already exists.");
        throw new AppError(400, error.message);
    }
}

export async function updateAgent(id, { name, key }) {
    if (key === environment.adminKey) {
        throw new AppError(409, "Agent key must be different from the admin key.");
    }

    const legacyConflict = getLegacyAgentAccounts().some((agent) => agent.key === key && agent.id !== id);
    if (legacyConflict) throw new AppError(409, "This key is already assigned to another agent.");

    const { encryptionKey, hashKey } = getCryptoKeys();
    const agent = await Agent.findOne({ id }).select("+keyHash +keyEncrypted");
    if (!agent) throw new AppError(404, "Agent not found.");

    agent.set({
        name,
        keyHash: hashAgentKey(key, hashKey),
        keyEncrypted: encryptAgentKey(key, encryptionKey),
    });

    try {
        await agent.save();
    } catch (error) {
        if (error.code === 11000) throw new AppError(409, "This key is already assigned to another agent.");
        throw new AppError(400, error.message);
    }
    return serializeAgent(agent.toObject(), encryptionKey);
}
