import Amenity from "../models/Amenity.js";
import AppError from "../utils/appError.js";
import asyncHandler from "../utils/asyncHandler.js";

export const listAmenities = asyncHandler(async (_request, response) => {
    response.json(await Amenity.find().sort({ name: 1 }).lean());
});

export const createAmenity = asyncHandler(async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    if (!name) throw new AppError(400, "Amenity name is required.");

    try {
        response.status(201).json(await Amenity.create({ name }));
    } catch (error) {
        if (error.code === 11000) throw new AppError(409, "An amenity with this name already exists.");
        throw new AppError(400, error.message);
    }
});

export const updateAmenity = asyncHandler(async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    if (!name) throw new AppError(400, "Amenity name is required.");

    try {
        const amenity = await Amenity.findByIdAndUpdate(request.params.id, { name }, { new: true, runValidators: true });
        if (!amenity) throw new AppError(404, "Amenity not found.");
        response.json(amenity);
    } catch (error) {
        if (error.statusCode) throw error;
        if (error.code === 11000) throw new AppError(409, "An amenity with this name already exists.");
        throw new AppError(400, error.message);
    }
});

export const deleteAmenity = asyncHandler(async (request, response) => {
    try {
        const amenity = await Amenity.findByIdAndDelete(request.params.id);
        if (!amenity) throw new AppError(404, "Amenity not found.");
        response.json({ ok: true });
    } catch (error) {
        if (error.statusCode) throw error;
        throw new AppError(400, error.message);
    }
});
