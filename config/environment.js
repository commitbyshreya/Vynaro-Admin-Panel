import "dotenv/config";

export const environment = Object.freeze({
    port: Number(process.env.PORT || 8787),
    storefrontOrigin: process.env.STOREFRONT_ORIGIN || "*",
    mongoUri: process.env.MONGODB_URI,
    adminKey: process.env.ADMIN_KEY,
    agentKeysJson: process.env.AGENT_KEYS_JSON || "[]",
    agentKeyEncryptionSecret: process.env.AGENT_KEY_ENCRYPTION_SECRET,
    isVercel: Boolean(process.env.VERCEL),
});
