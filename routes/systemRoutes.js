import { Router } from "express";
import { getHealth, getSession } from "../controllers/systemController.js";
import { requireUser } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/health", getHealth);
router.get("/session", requireUser, getSession);

export default router;
