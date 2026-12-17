import { getDatabaseReadyState } from "../config/database.js";
import AppError from "../utils/appError.js";

export function getHealth(_request, response) {
    response.json({ ok: true, database: getDatabaseReadyState() });
}

export function getSession(request, response, next) {
    const expectedRole = request.headers["x-account-type"];
    if (expectedRole && expectedRole !== request.auth.role) {
        return next(new AppError(403, `This key is not configured for ${expectedRole} login.`));
    }
    return response.json({ role: request.auth.role, name: request.auth.name });
}
