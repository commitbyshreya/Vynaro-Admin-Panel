import multer from "multer";
import AppError from "../utils/appError.js";

const allowedImageTypes = new Set([
    "image/avif",
    "image/gif",
    "image/jpeg",
    "image/png",
    "image/webp",
]);

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 12, fileSize: 4 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
        if (!allowedImageTypes.has(file.mimetype.toLowerCase())) {
            return callback(new AppError(400, "Only JPEG, PNG, GIF, WebP, or AVIF images are allowed."));
        }
        return callback(null, true);
    },
});

export const propertyImageUpload = imageUpload.array("images", 12);
