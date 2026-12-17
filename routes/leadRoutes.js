import { Router } from "express";
import * as leadController from "../controllers/leadController.js";
import { requireAdmin } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/", leadController.createLead);
router.get("/", requireAdmin, leadController.listLeads);

export default router;
