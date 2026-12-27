import { Router } from "express";
import * as agentController from "../controllers/agentController.js";
import { requireAdmin } from "../middleware/authMiddleware.js";
import { validateAgentCreation, validateAgentUpdate } from "../validators/agentValidator.js";

const router = Router();

router.get("/", requireAdmin, agentController.getAgents);
router.post("/", requireAdmin, validateAgentCreation, agentController.createAgentAccount);
router.put("/:id", requireAdmin, validateAgentUpdate, agentController.updateAgentAccount);
router.delete("/:id", requireAdmin, agentController.deleteAgentAccount);

export default router;
