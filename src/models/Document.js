import mongoose from "mongoose";
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 255 },
  mimeType: { type: String, required: true }, size: { type: Number, required: true },
  filePath: { type: String, default: "" },
  status: { type: String, enum: ["processing", "ready", "failed"], default: "processing", index: true },
  chunkCount: { type: Number, default: 0 }, pageCount: { type: Number, default: 0 }, error: { type: String, default: "", maxlength: 500 }
}, { timestamps: true });
schema.index({ userId: 1, createdAt: -1 });
export default mongoose.model("Document", schema);
