import mongoose from "mongoose";
const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true, maxlength: 30000 },
  sources: [{ documentId: { type: mongoose.Schema.Types.ObjectId, ref: "Document" }, documentName: String, page: Number, excerpt: String, score: Number }]
}, { timestamps: true });
const conversationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, default: "New conversation", maxlength: 100 },
  mode: { type: String, enum: ["general", "document"], default: "general", required: true, index: true },
  messages: { type: [messageSchema], default: [] }
}, { timestamps: true });
conversationSchema.index({ userId: 1, updatedAt: -1 });
export default mongoose.model("Conversation", conversationSchema);
