import { Router } from "express";
import agentRoutes from "./agentRoutes.js";
import amenityRoutes from "./amenityRoutes.js";
import imageRoutes from "./imageRoutes.js";
import leadRoutes from "./leadRoutes.js";
import propertyRoutes from "./propertyRoutes.js";
import systemRoutes from "./systemRoutes.js";

const router = Router();

router.use("/", systemRoutes);
router.use("/agents", agentRoutes);
router.use("/amenities", amenityRoutes);
router.use("/images", imageRoutes);
router.use("/leads", leadRoutes);
router.use("/properties", propertyRoutes);

export default router;
