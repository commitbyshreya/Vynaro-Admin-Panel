import mongoose from "mongoose";

const leadSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    propertyName: { type: String, default: "", trim: true },
    source: { type: String, default: "advisor-popup", trim: true },
    status: { type: String, enum: ["new", "contacted"], default: "new" },
}, { timestamps: true });

export default mongoose.model("Lead", leadSchema);
