import Property from "../models/Property.js";
import AppError from "../utils/appError.js";
import { buildPropertyPayload } from "../validators/propertyValidator.js";
import { getAgentNamesById } from "./agentService.js";
import { getExistingImages, getImageUrl, validateImageSize } from "./imageService.js";

function serializeProperty(property, includeCreator = false, creatorNames = {}) {
    const result = { ...property, _id: String(property._id) };
    if (result.category === "buy" || result.category === "projects") {
        result.category = "property";
    }
    if (result.type === "Ready to Move") result.type = "Ready to Move In";
    if (result.type !== "Under Construction" && result.type !== "Ready to Move In") {
        result.type = "Ready to Move In";
    }
    result.possession = result.type === "Under Construction" ? "" : "Ready to Move In";
    if (typeof result.meta === "string") {
        result.meta = result.meta.replace(/\bReady to Move\b(?! In)/g, "Ready to Move In");
    }
    result.parking = property.parking ?? null;
    result.floor = property.floor ?? null;
    result.images = (property.images || []).map((image, index) => getImageUrl(result._id, image, index)).filter(Boolean);
    if (includeCreator) {
        const creatorId = property.createdBy || "admin";
        result.postedById = creatorId;
        result.postedBy = creatorNames[creatorId] || property.createdByName || (creatorId === "admin" ? "Admin" : "Project Manager");
    }
    delete result.createdBy;
    delete result.createdByName;
    return result;
}

function prepareUploadedImages(request) {
    return (request.files || []).map((file) => ({
        data: file.buffer,
        contentType: file.mimetype,
        filename: file.originalname,
    }));
}

function asWriteError(error) {
    if (error.statusCode) return error;
    return new AppError(400, error.message);
}

export async function listProperties(user) {
    const filter = user.role === "agent" ? { createdBy: user.id } : {};
    const properties = await Property.find(filter).sort({ createdAt: -1 }).lean();
    const creatorNames = user.role === "admin"
        ? await getAgentNamesById(properties.map((property) => property.createdBy))
        : {};
    return properties.map((property) => serializeProperty(property, user.role === "admin", creatorNames));
}

export async function listPublicProperties() {
    const properties = await Property.find({ published: true }).sort({ featured: -1, createdAt: -1 }).lean();
    return properties.map((property) => serializeProperty(property));
}

export async function createProperty(request, user) {
    try {
        const images = prepareUploadedImages(request);
        validateImageSize(images);
        const property = await Property.create({
            ...buildPropertyPayload(request.body),
            images,
            createdBy: user.id,
            createdByName: user.name,
        });
        return serializeProperty(property.toObject());
    } catch (error) {
        throw asWriteError(error);
    }
}

export async function updateProperty(id, request, user) {
    try {
        const filter = user.role === "agent"
            ? { _id: id, createdBy: user.id }
            : { _id: id };
        const property = await Property.findOne(filter);
        if (!property) throw new AppError(404, "Property not found.");

        const existingImages = getExistingImages(request, property);
        const uploadedImages = prepareUploadedImages(request);
        const images = [...existingImages, ...uploadedImages];
        validateImageSize(images);
        property.set({ ...buildPropertyPayload(request.body, property), images });
        await property.save();
        return serializeProperty(property.toObject());
    } catch (error) {
        throw asWriteError(error);
    }
}

export async function deleteProperty(id) {
    try {
        const property = await Property.findByIdAndDelete(id);
        if (!property) throw new AppError(404, "Property not found.");
        return { ok: true };
    } catch (error) {
        throw asWriteError(error);
    }
}
