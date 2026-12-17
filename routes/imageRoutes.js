import { Router } from "express";
import { getImage } from "../controllers/imageController.js";

const router = Router();

router.get("/:propertyId/:index", getImage);

export default router;
