import * as propertyService from "../services/propertyService.js";
import asyncHandler from "../utils/asyncHandler.js";

export const listProperties = asyncHandler(async (request, response) => {
    response.json(await propertyService.listProperties(request.auth));
});

export const listPublicProperties = asyncHandler(async (_request, response) => {
    response.json(await propertyService.listPublicProperties());
});

export const createProperty = asyncHandler(async (request, response) => {
    response.status(201).json(await propertyService.createProperty(request, request.auth));
});

export const updateProperty = asyncHandler(async (request, response) => {
    response.json(await propertyService.updateProperty(request.params.id, request, request.auth));
});

export const deleteProperty = asyncHandler(async (request, response) => {
    response.json(await propertyService.deleteProperty(request.params.id));
});
