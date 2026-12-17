import multer from "multer";

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 12, fileSize: 4 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
        callback(null, file.mimetype.startsWith("image/"));
    },
});

export const propertyImageUpload = imageUpload.array("images", 12);
