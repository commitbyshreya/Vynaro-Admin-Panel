import express from "express";
import morgan from "morgan";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { environment } from "./config/environment.js";
import apiRoutes from "./routes/apiRoutes.js";
import databaseMiddleware from "./middleware/databaseMiddleware.js";
import errorMiddleware from "./middleware/errorMiddleware.js";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(morgan("dev"));

app.use((request, response, next) => {
    response.header("Access-Control-Allow-Origin", environment.storefrontOrigin);
    response.header("Access-Control-Allow-Headers", "Content-Type, x-admin-key, x-account-type");
    response.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (request.method === "OPTIONS") return response.sendStatus(204);
    return next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", databaseMiddleware, apiRoutes);
app.use("/api", (_request, response) => {
    response.status(404).json({ error: "API route not found." });
});

app.get("*", (_request, response) => {
    response.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use(errorMiddleware);

export default app;
