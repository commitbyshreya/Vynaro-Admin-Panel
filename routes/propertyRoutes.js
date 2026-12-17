import { Router } from "express";
import * as propertyController from "../controllers/propertyController.js";
import { requireAdmin, requireUser } from "../middleware/authMiddleware.js";
import { propertyImageUpload } from "../middleware/uploadMiddleware.js";

const router = Router();

router.get("/public", propertyController.listPublicProperties);
router.get("/", requireUser, propertyController.listProperties);
router.post("/", requireUser, propertyImageUpload, propertyController.createProperty);
router.put("/:id", requireUser, propertyImageUpload, propertyController.updateProperty);
router.delete("/:id", requireAdmin, propertyController.deleteProperty);

export default router;
