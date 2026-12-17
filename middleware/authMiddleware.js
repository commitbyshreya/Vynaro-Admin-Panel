import { authenticateApiKey } from "../services/authService.js";
import AppError from "../utils/appError.js";
import asyncHandler from "../utils/asyncHandler.js";

export const requireUser = asyncHandler(async (request, _response, next) => {
    request.auth = await authenticateApiKey(request.headers["x-admin-key"]);
    return next();
});

export const requireAdmin = asyncHandler(async (request, _response, next) => {
    request.auth = await authenticateApiKey(request.headers["x-admin-key"]);
    if (request.auth.role !== "admin") throw new AppError(403, "Admin access is required.");
    return next();
});
