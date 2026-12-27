import { getDatabaseReadyState } from "../config/database.js";

export function getHealth(_request, response) {
    response.json({ ok: true, database: getDatabaseReadyState() });
}

export function getSession(request, response) {
    return response.json({
        role: request.auth.role,
        name: request.auth.name,
        username: request.auth.username,
    });
}
