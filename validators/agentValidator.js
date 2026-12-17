import { randomUUID } from "node:crypto";
import AppError from "../utils/appError.js";

function validateAgentNameAndKey(name, key) {
    if (!name || name.length > 100) {
        throw new AppError(400, "Agent name is required and must be 100 characters or fewer.");
    }
    if (key.length < 12 || key.length > 256) {
        throw new AppError(400, "Agent key must be between 12 and 256 characters.");
    }
}

export function validateAgentCreation(request, _response, next) {
    try {
        const id = typeof request.body.id === "string" && request.body.id.trim()
            ? request.body.id.trim()
            : randomUUID();
        const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
        const key = typeof request.body.key === "string" ? request.body.key.trim() : "";

        if (!/^[\w.-]{1,80}$/.test(id) || id === "admin") {
            throw new AppError(400, "Agent ID may contain only letters, numbers, periods, underscores, and hyphens.");
        }
        validateAgentNameAndKey(name, key);
        request.validatedAgent = { id, name, key };
        return next();
    } catch (error) {
        return next(error);
    }
}

export function validateAgentUpdate(request, _response, next) {
    try {
        const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
        const key = typeof request.body.key === "string" ? request.body.key.trim() : "";
        validateAgentNameAndKey(name, key);
        request.validatedAgent = { name, key };
        return next();
    } catch (error) {
        return next(error);
    }
}
