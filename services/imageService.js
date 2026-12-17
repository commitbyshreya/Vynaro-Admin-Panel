import Property from "../models/Property.js";
import AppError from "../utils/appError.js";

export function getImageUrl(propertyId, image, index) {
    if (typeof image === "string") return image;
    return image?.data ? `/api/images/${propertyId}/${index}` : "";
}

export function imageDataToBuffer(data) {
    if (Buffer.isBuffer(data)) return data;
    if (data?.buffer && Buffer.isBuffer(data.buffer)) return data.buffer;
    if (data?.buffer instanceof Uint8Array) return Buffer.from(data.buffer);
    if (data instanceof Uint8Array) return Buffer.from(data);
    if (typeof data?.value === "function") return Buffer.from(data.value(true));
    return null;
}

export function getExistingImages(request, property) {
    if (!request.body.existingImages) return property.images;

    let requestedImages;
    try {
        requestedImages = JSON.parse(request.body.existingImages);
    } catch {
        throw new AppError(400, "Existing images must be a valid JSON array.");
    }
    if (!Array.isArray(requestedImages)) throw new AppError(400, "Existing images must be a valid JSON array.");

    return requestedImages.map((image) => {
        if (typeof image !== "string") return null;
        const match = image.match(/^\/api\/images\/[^/]+\/(\d+)$/);
        return match ? property.images[Number(match[1])] : image;
    }).filter(Boolean);
}

export function validateImageSize(images) {
    const totalBytes = images.reduce((total, image) => total + (Buffer.isBuffer(image.data) ? image.data.length : 0), 0);
    if (totalBytes > 14 * 1024 * 1024) {
        throw new AppError(413, "The combined image size must be 14 MB or less per listing.");
    }
}

export async function getPropertyImage(propertyId, requestedIndex) {
    const index = Number(requestedIndex);
    if (!Number.isInteger(index) || index < 0) throw new AppError(400, "Invalid image index.");

    try {
        const property = await Property.findById(propertyId).select("images");
        const image = property?.images?.[index];
        const imageData = imageDataToBuffer(image?.data);
        if (!imageData) return null;
        return { data: imageData, contentType: image.contentType || "application/octet-stream" };
    } catch (error) {
        if (error.statusCode) throw error;
        throw new AppError(400, error.message);
    }
}
