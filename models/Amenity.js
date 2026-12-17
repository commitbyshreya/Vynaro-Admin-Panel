import mongoose from "mongoose";

const amenitySchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, unique: true },
}, { versionKey: false });

export default mongoose.model("Amenity", amenitySchema);
