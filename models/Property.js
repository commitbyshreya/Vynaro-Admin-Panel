import mongoose from "mongoose";

const propertySchema = new mongoose.Schema({
    category: { type: String, enum: ["property", "commercial", "luxury"], required: true },
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    price: { type: String, required: true, trim: true },
    type: { type: String, enum: ["Under Construction", "Ready to Move In"], required: true, trim: true },
    possessionYear: { type: Number, default: null },
    possession: { type: String, enum: ["", "Ready to Move In"], default: "" },
    meta: { type: String, required: true, trim: true },
    bhk: { type: String, default: "" },
    area: { type: String, default: "" },
    furnishing: { type: String, default: "" },
    parking: {
        type: Number,
        min: 0,
        default: null,
        validate: { validator: (value) => value === null || value === undefined || Number.isSafeInteger(value), message: "Parking must be a whole number." },
    },
    floor: {
        type: Number,
        min: 0,
        default: null,
        validate: { validator: (value) => value === null || value === undefined || Number.isSafeInteger(value), message: "Floor must be a whole number." },
    },
    description: { type: String, default: "", trim: true },
    amenities: { type: [String], default: [] },
    images: { type: [mongoose.Schema.Types.Mixed], default: [] },
    featured: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
    createdBy: { type: String, default: "admin" },
    createdByName: { type: String, default: "Admin" },
}, { timestamps: true });

export default mongoose.model("Property", propertySchema);
