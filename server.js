import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 8787);

app.use((request, response, next) => {
    response.header("Access-Control-Allow-Origin", process.env.STOREFRONT_ORIGIN || "*");
    response.header("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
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
    meta: { type: String, required: true, trim: true },
    bhk: { type: String, default: "" },
    area: { type: String, default: "" },
    furnishing: { type: String, default: "" },
    description: { type: String, default: "", trim: true },
    amenities: { type: [String], default: [] },
    images: { type: [mongoose.Schema.Types.Mixed], default: [] },
    featured: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
}, { timestamps: true });

const Property = mongoose.model("Property", propertySchema);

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

function requireAdmin(request, response, next) {
    if (!process.env.ADMIN_KEY) {
        return response.status(500).json({ error: "ADMIN_KEY is not configured on the server." });
    }

    if (request.headers["x-admin-key"] !== process.env.ADMIN_KEY) {
        return response.status(401).json({ error: "Invalid admin key." });
    }

    return next();
}

function parseAmenities(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    return String(value).split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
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
    const bhk = request.body.bhk || existing.bhk || "";
    const area = request.body.area || existing.area || "";
    const furnishing = request.body.furnishing || existing.furnishing || "";
    const type = request.body.type || existing.type || "For Sale";
    const possessionYear = type === "Under Construction"
        ? Number(request.body.possessionYear || existing.possessionYear || 0) || null
        : null;
    const meta = [bhk, area ? `${area} sq.ft.` : "", furnishing, possessionYear ? `Possession ${possessionYear}` : ""].filter(Boolean).join(" · ") || request.body.meta || existing.meta || "Details available on request";
    return {
        category: request.body.category,
        name: request.body.name,
        location: request.body.location,
        price: normalizePrice(request.body.price, request.body.priceUnit),
        type,
        possessionYear,
        meta,
        bhk,
        area,
        furnishing,
        description: request.body.description || "",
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

function serializeProperty(property) {
    const result = { ...property, _id: String(property._id) };
    result.images = (property.images || []).map((image, index) => getImageUrl(result._id, image, index)).filter(Boolean);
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

app.get("/api/properties", requireAdmin, async (_request, response) => {
    try {
        const properties = await Property.find().sort({ createdAt: -1 }).lean();
        response.json(properties.map(serializeProperty));
    } catch (error) {
        response.status(500).json({ error: error.message });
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

app.post("/api/properties", requireAdmin, upload.array("images", 12), async (request, response) => {
    try {
        const uploadedImages = request.files.map((file) => ({
            data: file.buffer,
            contentType: file.mimetype,
            filename: file.originalname,
        }));
        validateImageSize(uploadedImages);
        const property = await Property.create({ ...getPayload(request), images: uploadedImages });
        response.status(201).json(serializeProperty(property.toObject()));
    } catch (error) {
        response.status(400).json({ error: error.message });
    }
});

app.put("/api/properties/:id", requireAdmin, upload.array("images", 12), async (request, response) => {
    try {
        const property = await Property.findById(request.params.id);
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
