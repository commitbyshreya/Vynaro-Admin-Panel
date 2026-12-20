import { getPropertyImage } from "../services/imageService.js";
import asyncHandler from "../utils/asyncHandler.js";

export const getImage = asyncHandler(async (request, response) => {
    const image = await getPropertyImage(request.params.propertyId, request.params.index);
    if (!image) return response.status(404).send("Image not found.");
    response.type(image.contentType);
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Cache-Control", "public, max-age=31536000, immutable");
    response.set("Content-Length", String(image.data.length));
    response.send(image.data);
});
