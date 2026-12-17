import multer from "multer";

export default function errorMiddleware(error, _request, response, next) {
    if (response.headersSent) return next(error);

    if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
            return response.status(413).json({ error: "Each image must be 4 MB or smaller." });
        }
        if (error.code === "LIMIT_FILE_COUNT") {
            return response.status(413).json({ error: "You can upload up to 12 images." });
        }
        return response.status(400).json({ error: `Upload failed: ${error.message}` });
    }

    const statusCode = error.statusCode || error.status || 500;
    if (statusCode >= 500) console.error("Request failed:", error);
    return response.status(statusCode).json({ error: error.message || "An unexpected error occurred." });
}
