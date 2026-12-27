import { createAgent, deleteAgent, listAgents, updateAgent } from "../services/agentService.js";
import asyncHandler from "../utils/asyncHandler.js";

export const getAgents = asyncHandler(async (_request, response) => {
    response.set("Cache-Control", "no-store");
    response.json(await listAgents());
});

export const createAgentAccount = asyncHandler(async (request, response) => {
    response.set("Cache-Control", "no-store");
    response.status(201).json(await createAgent(request.validatedAgent));
});

export const updateAgentAccount = asyncHandler(async (request, response) => {
    response.set("Cache-Control", "no-store");
    response.json(await updateAgent(request.params.id, request.validatedAgent));
});

export const deleteAgentAccount = asyncHandler(async (request, response) => {
    response.set("Cache-Control", "no-store");
    response.json(await deleteAgent(request.params.id));
});
