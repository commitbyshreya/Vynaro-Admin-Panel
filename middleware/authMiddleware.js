import { authenticateCredentials } from "../services/authService.js";
import AppError from "../utils/appError.js";
import asyncHandler from "../utils/asyncHandler.js";

export const requireUser = asyncHandler(async (request, _response, next) => {
    request.auth = await authenticateCredentials(request.headers["x-username"], request.headers["x-password"]);
    return next();
});

export const requireAdmin = asyncHandler(async (request, _response, next) => {
    request.auth = await authenticateCredentials(request.headers["x-username"], request.headers["x-password"]);
    if (request.auth.role !== "admin") throw new AppError(403, "Admin access is required.");
    return next();
});
