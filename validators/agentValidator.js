import { randomUUID } from "node:crypto";
import AppError from "../utils/appError.js";

function validateProjectManagerCredentials(name, username, password, requirePassword) {
    if (!name || name.length > 100) {
        throw new AppError(400, "Project Manager name is required and must be 100 characters or fewer.");
    }
    if (!/^[\w.-]{1,80}$/.test(username)) {
        throw new AppError(400, "Username is required and may contain only letters, numbers, periods, underscores, and hyphens.");
    }
    if ((requirePassword && !password) || (password && password.length < 6) || password.length > 256) {
        throw new AppError(400, "Password must be at least 6 characters and no more than 256 characters.");
    }
}
export function validateAgentCreation(request, _response, next) {
    try {
        const id = typeof request.body.id === "string" && request.body.id.trim()
            ? request.body.id.trim()
            : randomUUID();
        const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
        const username = typeof request.body.username === "string" ? request.body.username.trim().toLowerCase() : "";
        const password = typeof request.body.password === "string" ? request.body.password.trim() : "";

        if (!/^[\w.-]{1,80}$/.test(id) || id === "admin") {
            throw new AppError(400, "Project Manager ID may contain only letters, numbers, periods, underscores, and hyphens.");
        }
        validateProjectManagerCredentials(name, username, password, true);
        request.validatedAgent = { id, name, username, password };
        return next();
    } catch (error) {
        return next(error);
    }
}

export function validateAgentUpdate(request, _response, next) {
    try {
        const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
        const username = typeof request.body.username === "string" ? request.body.username.trim().toLowerCase() : "";
        const password = typeof request.body.password === "string" ? request.body.password.trim() : "";
        validateProjectManagerCredentials(name, username, password, false);
        request.validatedAgent = { name, username, password };
        return next();
    } catch (error) {
        return next(error);
    }
}
