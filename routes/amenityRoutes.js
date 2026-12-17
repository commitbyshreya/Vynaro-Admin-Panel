import { Router } from "express";
import * as amenityController from "../controllers/amenityController.js";
import { requireAdmin, requireUser } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireUser, amenityController.listAmenities);
router.post("/", requireUser, amenityController.createAmenity);
router.put("/:id", requireAdmin, amenityController.updateAmenity);
router.delete("/:id", requireAdmin, amenityController.deleteAmenity);

export default router;
