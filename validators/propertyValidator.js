import AppError from "../utils/appError.js";

function parseAmenities(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    return String(value).split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
}

function parseOptionalWholeNumber(value, fieldName) {
    const text = String(value ?? "").trim();
    if (!text) return null;
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
        throw new AppError(400, `${fieldName} must be a whole number greater than or equal to 0.`);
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
        throw new AppError(400, "Price amount must be a number.");
    }

    const units = { thousand: "K", lakhs: "Lac", cr: "Cr" };
    if (!units[priceUnit]) throw new AppError(400, "Select a valid price unit.");
    return `₹${amount} ${units[priceUnit]}`;
}

export function buildPropertyPayload(body, existing = {}) {
    const bhk = body.bhk === undefined ? existing.bhk || "" : String(body.bhk || "").trim();
    const area = body.area === undefined ? existing.area || "" : String(body.area || "").trim();
    const furnishing = body.furnishing === undefined ? existing.furnishing || "" : String(body.furnishing || "").trim();
    const parking = body.parking === undefined
        ? existing.parking ?? null
        : parseOptionalWholeNumber(body.parking, "Parking");
    const floor = body.floor === undefined
        ? existing.floor ?? null
        : parseOptionalWholeNumber(body.floor, "Floor");
    const type = body.type || existing.type || "For Sale";
    const possessionYear = type === "Under Construction"
        ? parseOptionalWholeNumber(body.possessionSelection ?? body.possessionYear ?? existing.possessionYear, "Possession year")
        : null;
    const possessionSelection = body.possessionSelection ?? body.possession;
    const possession = type === "Under Construction"
        ? ""
        : possessionSelection === undefined
            ? existing.possession || "Ready to Move"
            : String(possessionSelection || "Ready to Move").trim();
    const possessionDetail = possessionYear ? `Possession ${possessionYear}` : possession;
    const meta = [bhk, area ? `${area} sq.ft.` : "", furnishing, possessionDetail].filter(Boolean).join(" · ")
        || body.meta
        || existing.meta
        || "Details available on request";

    return {
        category: body.category,
        name: body.name,
        location: body.location,
        price: normalizePrice(body.price, body.priceUnit),
        type,
        possessionYear,
        possession,
        meta,
        bhk,
        area,
        furnishing,
        parking,
        floor,
        description: body.description === undefined ? existing.description || "" : String(body.description || "").trim(),
        amenities: parseAmenities(body.amenities),
        featured: parseBoolean(body.featured, existing.featured),
        published: parseBoolean(body.published, existing.published ?? true),
    };
}
