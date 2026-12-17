import Lead from "../models/Lead.js";
import AppError from "../utils/appError.js";
import asyncHandler from "../utils/asyncHandler.js";

export const createLead = asyncHandler(async (request, response) => {
    const name = String(request.body.name || "").trim();
    const phone = String(request.body.phone || "").trim();
    if (!name || !phone) throw new AppError(400, "Name and phone number are required.");

    try {
        const lead = await Lead.create({
            name,
            phone,
            propertyName: request.body.propertyName || "",
            source: request.body.source || "advisor-popup",
        });
        response.status(201).json({ ok: true, leadId: lead._id });
    } catch (error) {
        throw new AppError(400, error.message);
    }
});

export const listLeads = asyncHandler(async (_request, response) => {
    response.json(await Lead.find().sort({ createdAt: -1 }).lean());
});
