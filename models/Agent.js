import mongoose from "mongoose";

const agentSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, trim: true, lowercase: true, unique: true, sparse: true },
    keyHash: { type: String, required: true, unique: true, select: false },
    keyEncrypted: { type: String, required: true, select: false },
}, { timestamps: true });

export default mongoose.model("Agent", agentSchema);
