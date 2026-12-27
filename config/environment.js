import "dotenv/config";

export const environment = Object.freeze({
    port: Number(process.env.PORT || 8787),
    storefrontOrigin: process.env.STOREFRONT_ORIGIN || "*",
    mongoUri: process.env.MONGODB_URI,
    adminUsername: process.env.ADMIN_USERNAME,
    adminPassword: process.env.ADMIN_PASSWORD || process.env.ADMIN_KEY,
    agentKeysJson: process.env.AGENT_KEYS_JSON || "[]",
    agentKeyEncryptionSecret: process.env.AGENT_KEY_ENCRYPTION_SECRET,
    isVercel: Boolean(process.env.VERCEL),
});
