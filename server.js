import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID, scryptSync } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 8787);

app.use((request, response, next) => {
    response.header("Access-Control-Allow-Origin", process.env.STOREFRONT_ORIGIN || "*");
    response.header("Access-Control-Allow-Headers", "Content-Type, x-admin-key, x-account-type");
    response.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (request.method === "OPTIONS") return response.sendStatus(204);
    return next();
});

const propertySchema = new mongoose.Schema({
    category: { type: String, enum: ["buy", "projects", "commercial", "luxury"], required: true },
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    price: { type: String, required: true, trim: true },
    type: { type: String, required: true, trim: true },
    possessionYear: { type: Number, default: null },
    possession: { type: String, enum: ["", "Ready to Move"], default: "" },
    meta: { type: String, required: true, trim: true },
    bhk: { type: String, default: "" },
    area: { type: String, default: "" },
    furnishing: { type: String, default: "" },
    parking: {
        type: Number,
        min: 0,
        default: null,
        validate: { validator: (value) => value === null || value === undefined || Number.isSafeInteger(value), message: "Parking must be a whole number." },
    },
    floor: {
        type: Number,
        min: 0,
        default: null,
        validate: { validator: (value) => value === null || value === undefined || Number.isSafeInteger(value), message: "Floor must be a whole number." },
    },
    description: { type: String, default: "", trim: true },
    amenities: { type: [String], default: [] },
    images: { type: [mongoose.Schema.Types.Mixed], default: [] },
    featured: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
    createdBy: { type: String, default: "admin" },
    createdByName: { type: String, default: "Admin" },
}, { timestamps: true });

const Property = mongoose.model("Property", propertySchema);

const amenitySchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, unique: true },
}, { versionKey: false });

const Amenity = mongoose.model("Amenity", amenitySchema);

const agentSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    keyHash: { type: String, required: true, unique: true, select: false },
    keyEncrypted: { type: String, required: true, select: false },
}, { timestamps: true });

const Agent = mongoose.model("Agent", agentSchema);

const leadSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    propertyName: { type: String, default: "", trim: true },
    source: { type: String, default: "advisor-popup", trim: true },
    status: { type: String, enum: ["new", "contacted"], default: "new" },
}, { timestamps: true });

const Lead = mongoose.model("Lead", leadSchema);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 12, fileSize: 4 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
        callback(null, file.mimetype.startsWith("image/"));
    },
});

let databaseConnection;
let cachedAgentCryptoKeys;

function connectToDatabase() {
    if (!process.env.MONGODB_URI) {
        return Promise.reject(new Error("MONGODB_URI is not configured on the server."));
    }

    if (!databaseConnection) {
        databaseConnection = mongoose.connect(process.env.MONGODB_URI).catch((error) => {
            databaseConnection = undefined;
            throw error;
        });
    }

    return databaseConnection;
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", async (_request, response, next) => {
    try {
        await connectToDatabase();
        return next();
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        return response.status(503).json({ error: "Database connection is unavailable." });
    }
});

function getAgentAccounts() {
    let accounts;
    try {
        accounts = JSON.parse(process.env.AGENT_KEYS_JSON || "[]");
    } catch {
        throw new Error("AGENT_KEYS_JSON must contain a valid JSON array.");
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
        throw new Error("AGENT_KEYS_JSON must contain agents with a valid id and name and a non-empty key.");
    }

    const ids = accounts.map((account) => account.id.trim());
    const keys = accounts.map((account) => account.key);
    if (new Set(ids).size !== ids.length || new Set(keys).size !== keys.length || keys.includes(process.env.ADMIN_KEY)) {
        throw new Error("AGENT_KEYS_JSON must contain unique agent ids and keys that differ from ADMIN_KEY.");
    }

    return accounts.map((account) => ({ ...account, id: account.id.trim(), name: account.name.trim() }));
}

function getAgentCryptoKeys() {
    const secret = process.env.AGENT_KEY_ENCRYPTION_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error("AGENT_KEY_ENCRYPTION_SECRET must be set to at least 32 characters.");
    }

    if (!cachedAgentCryptoKeys) {
        const derivedKeys = scryptSync(secret, "vynaro-agent-key-v1", 64);
        cachedAgentCryptoKeys = { encryptionKey: derivedKeys.subarray(0, 32), hashKey: derivedKeys.subarray(32) };
    }
    return cachedAgentCryptoKeys;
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
    if (!encodedIv || !encodedTag || !encodedData) throw new Error("Stored agent key has an invalid encrypted format.");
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

async function requireUser(request, response, next) {
    if (!process.env.ADMIN_KEY) {
        return response.status(500).json({ error: "ADMIN_KEY is not configured on the server." });
    }

    const key = request.headers["x-admin-key"];
    if (key === process.env.ADMIN_KEY) {
        request.auth = { role: "admin", id: "admin", name: "Admin" };
        return next();
    }

    try {
        const { hashKey } = getAgentCryptoKeys();
        const account = await Agent.findOne({ keyHash: hashAgentKey(key || "", hashKey) })
            .select("+keyHash")
            .lean();
        if (account) {
            request.auth = { role: "agent", id: account.id, name: account.name };
            return next();
        }

        const legacyAccount = getAgentAccounts().find((agent) => agent.key === key);
        if (!legacyAccount || await Agent.exists({ id: legacyAccount.id })) {
            return response.status(401).json({ error: "Invalid login key." });
        }
        request.auth = { role: "agent", id: legacyAccount.id, name: legacyAccount.name };
        return next();
    } catch (error) {
        console.error("Agent authentication failed:", error.message);
        return response.status(500).json({ error: error.message });
    }
}

function requireAdmin(request, response, next) {
    return requireUser(request, response, () => {
        if (request.auth.role !== "admin") {
            return response.status(403).json({ error: "Admin access is required." });
        }
        return next();
    });
}

function parseAmenities(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    return String(value).split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
}

function parseOptionalWholeNumber(value, fieldName) {
    const text = String(value ?? "").trim();
    if (!text) return null;
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
        throw new Error(`${fieldName} must be a whole number greater than or equal to 0.`);
    }
    return Number(text);
}

function parseBoolean(value, fallback = false) {
    if (value === undefined) return fallback;
    return value === true || value === "true" || value === "on";
}

function normalizePrice(value, priceUnit) {
    const amount = String(value || "").trim();
    if (!/^\d+(?:\.\d+)?$/.test(amount)) {
        throw new Error("Price amount must be a number.");
    }

    const units = { thousand: "K", lakhs: "Lac", cr: "Cr" };
    if (!units[priceUnit]) throw new Error("Select a valid price unit.");
    return `₹${amount} ${units[priceUnit]}`;
}

function getPayload(request, existing = {}) {
    const bhk = request.body.bhk === undefined ? existing.bhk || "" : String(request.body.bhk || "").trim();
    const area = request.body.area === undefined ? existing.area || "" : String(request.body.area || "").trim();
    const furnishing = request.body.furnishing === undefined ? existing.furnishing || "" : String(request.body.furnishing || "").trim();
    const parking = request.body.parking === undefined
        ? existing.parking ?? null
        : parseOptionalWholeNumber(request.body.parking, "Parking");
    const floor = request.body.floor === undefined
        ? existing.floor ?? null
        : parseOptionalWholeNumber(request.body.floor, "Floor");
    const type = request.body.type || existing.type || "For Sale";
    const possessionYear = type === "Under Construction"
        ? parseOptionalWholeNumber(request.body.possessionSelection ?? request.body.possessionYear ?? existing.possessionYear, "Possession year")
        : null;
    const possessionSelection = request.body.possessionSelection ?? request.body.possession;
    const possession = type === "Under Construction"
        ? ""
        : possessionSelection === undefined
            ? existing.possession || "Ready to Move"
            : String(possessionSelection || "Ready to Move").trim();
    const possessionDetail = possessionYear ? `Possession ${possessionYear}` : possession;
    const meta = [bhk, area ? `${area} sq.ft.` : "", furnishing, possessionDetail].filter(Boolean).join(" · ") || request.body.meta || existing.meta || "Details available on request";
    return {
        category: request.body.category,
        name: request.body.name,
        location: request.body.location,
        price: normalizePrice(request.body.price, request.body.priceUnit),
        type,
        possessionYear,
        possession,
        meta,
        bhk,
        area,
        furnishing,
        parking,
        floor,
        description: request.body.description === undefined ? existing.description || "" : String(request.body.description || "").trim(),
        amenities: parseAmenities(request.body.amenities),
        featured: parseBoolean(request.body.featured, existing.featured),
        published: parseBoolean(request.body.published, existing.published ?? true),
    };
}

function getImageUrl(propertyId, image, index) {
    if (typeof image === "string") return image;
    return image?.data ? `/api/images/${propertyId}/${index}` : "";
}

function imageDataToBuffer(data) {
    if (Buffer.isBuffer(data)) return data;
    if (data?.buffer && Buffer.isBuffer(data.buffer)) return data.buffer;
    if (data?.buffer instanceof Uint8Array) return Buffer.from(data.buffer);
    if (data instanceof Uint8Array) return Buffer.from(data);
    if (typeof data?.value === "function") return Buffer.from(data.value(true));
    return null;
}

function serializeProperty(property, includeCreator = false, creatorNames = {}) {
    const result = { ...property, _id: String(property._id) };
    result.parking = property.parking ?? null;
    result.floor = property.floor ?? null;
    result.images = (property.images || []).map((image, index) => getImageUrl(result._id, image, index)).filter(Boolean);
    if (includeCreator) {
        const creatorId = property.createdBy || "admin";
        result.postedById = creatorId;
        result.postedBy = creatorNames[creatorId] || property.createdByName || (creatorId === "admin" ? "Admin" : "Agent");
    }
    delete result.createdBy;
    delete result.createdByName;
    return result;
}

function getExistingImages(request, property) {
    if (!request.body.existingImages) return property.images;

    const requestedImages = JSON.parse(request.body.existingImages);
    return requestedImages.map((image) => {
        if (typeof image !== "string") return null;
        const match = image.match(/^\/api\/images\/[^/]+\/(\d+)$/);
        return match ? property.images[Number(match[1])] : image;
    }).filter(Boolean);
}

function validateImageSize(images) {
    const totalBytes = images.reduce((total, image) => total + (Buffer.isBuffer(image.data) ? image.data.length : 0), 0);
    if (totalBytes > 14 * 1024 * 1024) {
        const error = new Error("The combined image size must be 14 MB or less per listing.");
        error.statusCode = 413;
        throw error;
    }
}

app.get("/api/health", (_request, response) => {
    response.json({ ok: true, database: mongoose.connection.readyState === 1 });
});

app.get("/api/session", requireUser, (request, response) => {
    const expectedRole = request.headers["x-account-type"];
    if (expectedRole && expectedRole !== request.auth.role) {
        return response.status(403).json({ error: `This key is not configured for ${expectedRole} login.` });
    }
    return response.json({ role: request.auth.role, name: request.auth.name });
});

app.get("/api/agents", requireAdmin, async (_request, response) => {
    try {
        const { encryptionKey } = getAgentCryptoKeys();
        const databaseAgents = await Agent.find().select("+keyEncrypted").sort({ name: 1 }).lean();
        const databaseIds = new Set(databaseAgents.map((agent) => agent.id));
        const legacyAgents = getAgentAccounts()
            .filter((agent) => !databaseIds.has(agent.id))
            .map((agent) => ({ id: agent.id, name: agent.name, key: agent.key, managed: false }));
        response.set("Cache-Control", "no-store");
        response.json([...databaseAgents.map((agent) => serializeAgent(agent, encryptionKey)), ...legacyAgents]);
    } catch (error) {
        response.status(500).json({ error: error.message });
    }
});

app.post("/api/agents", requireAdmin, async (request, response) => {
    const id = typeof request.body.id === "string" && request.body.id.trim()
        ? request.body.id.trim()
        : randomUUID();
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    const key = typeof request.body.key === "string" ? request.body.key.trim() : "";
    if (!/^[\w.-]{1,80}$/.test(id) || id === "admin") {
        return response.status(400).json({ error: "Agent ID may contain only letters, numbers, periods, underscores, and hyphens." });
    }
    if (!name || name.length > 100) return response.status(400).json({ error: "Agent name is required and must be 100 characters or fewer." });
    if (key.length < 12 || key.length > 256) return response.status(400).json({ error: "Agent key must be between 12 and 256 characters." });
    if (key === process.env.ADMIN_KEY) return response.status(409).json({ error: "Agent key must be different from the admin key." });

    try {
        const legacyConflict = getAgentAccounts().some((agent) => agent.key === key && agent.id !== id);
        if (legacyConflict) return response.status(409).json({ error: "This key is already assigned to another agent." });

        const { encryptionKey, hashKey } = getAgentCryptoKeys();
        const agent = await Agent.create({
            id,
            name,
            keyHash: hashAgentKey(key, hashKey),
            keyEncrypted: encryptAgentKey(key, encryptionKey),
        });
        response.set("Cache-Control", "no-store");
        response.status(201).json(serializeAgent(agent.toObject(), encryptionKey));
    } catch (error) {
        response.status(error.code === 11000 ? 409 : 400).json({
            error: error.code === 11000 ? "An agent with this ID or key already exists." : error.message,
        });
    }
});

app.put("/api/agents/:id", requireAdmin, async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    const key = typeof request.body.key === "string" ? request.body.key.trim() : "";
    if (!name || name.length > 100) return response.status(400).json({ error: "Agent name is required and must be 100 characters or fewer." });
    if (key.length < 12 || key.length > 256) return response.status(400).json({ error: "Agent key must be between 12 and 256 characters." });
    if (key === process.env.ADMIN_KEY) return response.status(409).json({ error: "Agent key must be different from the admin key." });

    try {
        const legacyConflict = getAgentAccounts().some((agent) => agent.key === key && agent.id !== request.params.id);
        if (legacyConflict) return response.status(409).json({ error: "This key is already assigned to another agent." });

        const { encryptionKey, hashKey } = getAgentCryptoKeys();
        const agent = await Agent.findOne({ id: request.params.id }).select("+keyHash +keyEncrypted");
        if (!agent) return response.status(404).json({ error: "Agent not found." });

        agent.set({
            name,
            keyHash: hashAgentKey(key, hashKey),
            keyEncrypted: encryptAgentKey(key, encryptionKey),
        });
        await agent.save();
        response.set("Cache-Control", "no-store");
        response.json(serializeAgent(agent.toObject(), encryptionKey));
    } catch (error) {
        response.status(error.code === 11000 ? 409 : 400).json({
            error: error.code === 11000 ? "This key is already assigned to another agent." : error.message,
        });
    }
});

app.get("/api/properties", requireUser, async (request, response) => {
    try {
        const filter = request.auth.role === "agent" ? { createdBy: request.auth.id } : {};
        const properties = await Property.find(filter).sort({ createdAt: -1 }).lean();
        const creatorNames = {};
        if (request.auth.role === "admin") {
            const creatorIds = [...new Set(properties.map((property) => property.createdBy).filter((id) => id && id !== "admin"))];
            const [databaseAgents, legacyAgents] = await Promise.all([
                creatorIds.length ? Agent.find({ id: { $in: creatorIds } }).select("id name").lean() : [],
                Promise.resolve(getAgentAccounts()),
            ]);
            for (const agent of [...databaseAgents, ...legacyAgents]) creatorNames[agent.id] = agent.name;
        }
        response.json(properties.map((property) => serializeProperty(property, request.auth.role === "admin", creatorNames)));
    } catch (error) {
        response.status(500).json({ error: error.message });
    }
});

app.get("/api/amenities", requireUser, async (_request, response) => {
    try {
        const amenities = await Amenity.find().sort({ name: 1 }).lean();
        response.json(amenities);
    } catch (error) {
        response.status(500).json({ error: error.message });
    }
});

app.post("/api/amenities", requireUser, async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    if (!name) return response.status(400).json({ error: "Amenity name is required." });

    try {
        const amenity = await Amenity.create({ name });
        response.status(201).json(amenity);
    } catch (error) {
        response.status(error.code === 11000 ? 409 : 400).json({
            error: error.code === 11000 ? "An amenity with this name already exists." : error.message,
        });
    }
});

app.put("/api/amenities/:id", requireAdmin, async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    if (!name) return response.status(400).json({ error: "Amenity name is required." });

    try {
        const amenity = await Amenity.findByIdAndUpdate(request.params.id, { name }, { new: true, runValidators: true });
        if (!amenity) return response.status(404).json({ error: "Amenity not found." });
        response.json(amenity);
    } catch (error) {
        response.status(error.code === 11000 ? 409 : 400).json({
            error: error.code === 11000 ? "An amenity with this name already exists." : error.message,
        });
    }
});

app.delete("/api/amenities/:id", requireAdmin, async (request, response) => {
    try {
        const amenity = await Amenity.findByIdAndDelete(request.params.id);
        if (!amenity) return response.status(404).json({ error: "Amenity not found." });
        response.json({ ok: true });
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.get("/api/properties/public", async (_request, response) => {
    try {
        const properties = await Property.find({ published: true }).sort({ featured: -1, createdAt: -1 }).lean();
        response.json(properties.map(serializeProperty));
    } catch (error) {
        response.status(500).json({ error: error.message });
    }
});

app.post("/api/leads", async (request, response) => {
    try {
        const name = String(request.body.name || "").trim();
        const phone = String(request.body.phone || "").trim();
        if (!name || !phone) return response.status(400).json({ error: "Name and phone number are required." });
        const lead = await Lead.create({
            name,
            phone,
            propertyName: request.body.propertyName || "",
            source: request.body.source || "advisor-popup",
        });
        response.status(201).json({ ok: true, leadId: lead._id });
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.get("/api/leads", requireAdmin, async (_request, response) => {
    try {
        const leads = await Lead.find().sort({ createdAt: -1 }).lean();
        response.json(leads);
    } catch (error) {
        response.status(500).json({ error: error.message });
    }
});

app.get("/api/images/:propertyId/:index", async (request, response) => {
    try {
        const index = Number(request.params.index);
        if (!Number.isInteger(index) || index < 0) return response.status(400).json({ error: "Invalid image index." });

        const property = await Property.findById(request.params.propertyId).select("images");
        const image = property?.images?.[index];
        const imageData = imageDataToBuffer(image?.data);
        if (!imageData) return response.status(404).send("Image not found.");

        response.type(image.contentType || "application/octet-stream");
        response.set("Cache-Control", "public, max-age=31536000, immutable");
        response.set("Content-Length", String(imageData.length));
        return response.send(imageData);
    } catch (error) {
        return response.status(400).json({ error: error.message });
    }
});

app.post("/api/properties", requireUser, upload.array("images", 12), async (request, response) => {
    try {
        const uploadedImages = request.files.map((file) => ({
            data: file.buffer,
            contentType: file.mimetype,
            filename: file.originalname,
        }));
        validateImageSize(uploadedImages);
        const property = await Property.create({
            ...getPayload(request),
            images: uploadedImages,
            createdBy: request.auth.id,
            createdByName: request.auth.name,
        });
        response.status(201).json(serializeProperty(property.toObject()));
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.put("/api/properties/:id", requireUser, upload.array("images", 12), async (request, response) => {
    try {
        const filter = request.auth.role === "agent"
            ? { _id: request.params.id, createdBy: request.auth.id }
            : { _id: request.params.id };
        const property = await Property.findOne(filter);
        if (!property) return response.status(404).json({ error: "Property not found." });

        const existingImages = getExistingImages(request, property);
        const uploadedImages = request.files.map((file) => ({
            data: file.buffer,
            contentType: file.mimetype,
            filename: file.originalname,
        }));
        const images = [...existingImages, ...uploadedImages];
        validateImageSize(images);
        property.set({ ...getPayload(request, property), images });
        await property.save();
        response.json(serializeProperty(property.toObject()));
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.delete("/api/properties/:id", requireAdmin, async (request, response) => {
    try {
        const property = await Property.findByIdAndDelete(request.params.id);
        if (!property) return response.status(404).json({ error: "Property not found." });
        response.json({ ok: true });
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.use((error, _request, response, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
            return response.status(413).json({ error: "Each image must be 4 MB or smaller." });
        }
        if (error.code === "LIMIT_FILE_COUNT") {
            return response.status(413).json({ error: "You can upload up to 12 images." });
        }
        return response.status(400).json({ error: `Upload failed: ${error.message}` });
    }
    if (error.statusCode) return response.status(error.statusCode).json({ error: error.message });
    return next(error);
});

app.get("*", (_request, response) => {
    response.sendFile(path.join(__dirname, "public", "index.html"));
});

if (!process.env.VERCEL) {
    connectToDatabase()
        .then(() => {
            app.listen(port, () => console.log(`Vynaro admin panel: http://localhost:${port}`));
        })
        .catch((error) => {
            console.error("MongoDB connection failed:", error.message);
            process.exitCode = 1;
        });
}

export default app;
