import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";

import {
  requireAuth,
  requireTrustedOrigin,
} from "../middleware/auth.js";

import { env } from "../config/env.js";
import Conversation from "../models/Conversation.js";
import Document from "../models/Document.js";

import {
  answerGenerally,
  answerFromContext,
} from "../services/aiService.js";

import { embedText } from "../services/voyageService.js";
import { queryChunks } from "../services/vectorStore.js";

const router = Router();

router.use(requireAuth, requireTrustedOrigin);

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    message: "Chat request limit reached. Please try again later.",
  },
});

const maxQuestion = 8000;
const maxDocs = 10;

function conversationMode(conversation) {
  if (conversation?.mode) {
    return conversation.mode;
  }

  return conversation?.messages?.some(
    (message) =>
      message.role === "assistant" && message.sources?.length,
  )
    ? "document"
    : "general";
}

// GET ALL CONVERSATIONS
router.get("/", async (req, res, next) => {
  try {
    const rows = await Conversation.find({
      userId: req.user.id,
    })
      .select("title mode updatedAt messages")
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    res.json({
      conversations: rows.map((conversation) => ({
        _id: conversation._id,
        title: conversation.title,
        mode: conversationMode(conversation),
        updatedAt: conversation.updatedAt,
        messageCount: conversation.messages.length,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// DELETE ALL CONVERSATIONS
router.delete("/", async (req, res, next) => {
  try {
    const result = await Conversation.deleteMany({
      userId: req.user.id,
    });

    res.json({
      message: "All conversations deleted.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    next(error);
  }
});

// GET ONE CONVERSATION
router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid conversation ID.",
      });
    }

    const conversation = await Conversation.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!conversation) {
      return res.status(404).json({
        message: "Conversation not found.",
      });
    }

    res.json({
      conversation: {
        ...conversation,
        mode: conversationMode(conversation),
      },
    });
  } catch (error) {
    next(error);
  }
});

// DELETE ONE CONVERSATION
router.delete("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid conversation ID.",
      });
    }

    const result = await Conversation.deleteOne({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!result.deletedCount) {
      return res.status(404).json({
        message: "Conversation not found.",
      });
    }

    res.json({
      message: "Conversation deleted.",
    });
  } catch (error) {
    next(error);
  }
});

// SEND CHAT MESSAGE
router.post("/", chatLimiter, async (req, res, next) => {
  try {
    const {
      question,
      documentIds = [],
      conversationId,
      mode = "general",
    } = req.body || {};

    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({
        message: "Enter a question.",
      });
    }

    const cleanQuestion = question.trim();

    if (cleanQuestion.length > maxQuestion) {
      return res.status(400).json({
        message: `Question must be ${maxQuestion} characters or fewer.`,
      });
    }

    if (!["general", "document"].includes(mode)) {
      return res.status(400).json({
        message: "Invalid chat mode.",
      });
    }

    if (
      !Array.isArray(documentIds) ||
      documentIds.length > maxDocs ||
      documentIds.some((id) => !mongoose.isValidObjectId(id))
    ) {
      return res.status(400).json({
        message: `Select up to ${maxDocs} valid documents.`,
      });
    }

    const uniqueDocumentIds = [
      ...new Set(documentIds.map(String)),
    ];

    let conversation = null;

    if (conversationId) {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({
          message: "Invalid conversation ID.",
        });
      }

      conversation = await Conversation.findOne({
        _id: conversationId,
        userId: req.user.id,
      });

      if (!conversation) {
        return res.status(404).json({
          message: "Conversation not found.",
        });
      }

      if (conversationMode(conversation) !== mode) {
        return res.status(409).json({
          message:
            "Chat mode cannot be changed within an existing conversation. Start a new chat.",
        });
      }
    }

    let answer;
    let sources = [];

    // ==========================================
    // GENERAL CHAT
    // Does not access uploaded documents.
    // ==========================================
    if (mode === "general") {
      const history =
        conversation?.messages
          ?.slice(-env.maxHistoryMessages)
          .map((message) => ({
            role: message.role,
            content: message.content,
          })) || [];

      answer = await answerGenerally(
        cleanQuestion,
        history,
      );
    }

    // ==========================================
    // DOCUMENT CHAT
    // Searches only selected documents.
    // ==========================================
    else {
      const documentQuery = {
        userId: req.user.id,
        status: "ready",
      };

      if (uniqueDocumentIds.length) {
        documentQuery._id = {
          $in: uniqueDocumentIds,
        };
      }

      const ownedDocuments = await Document.find(
        documentQuery,
      )
        .select("_id name chunkCount status")
        .lean();

      const selectedIds = ownedDocuments.map((document) =>
        String(document._id),
      );

      console.log("\n========== DOCUMIND DOCUMENTS ==========");
      console.log(
        "Selected documents:",
        ownedDocuments.map((document) => ({
          id: String(document._id),
          name: document.name,
          chunkCount: document.chunkCount,
          status: document.status,
        })),
      );
      console.log("=========================================\n");

      if (
        uniqueDocumentIds.length &&
        selectedIds.length !== uniqueDocumentIds.length
      ) {
        return res.status(403).json({
          message:
            "A selected document is unavailable or does not belong to your account.",
        });
      }

      if (!selectedIds.length) {
        return res.status(400).json({
          message:
            "Upload and finish processing at least one document before using document chat.",
        });
      }

      // Generate query embedding.
      const vector = await embedText(
        cleanQuestion,
        "query",
      );

      if (
        !Array.isArray(vector) ||
        vector.length !== env.embeddingDimension ||
        !vector.every(Number.isFinite)
      ) {
        throw new Error(
          `Invalid query embedding. Expected ${env.embeddingDimension} numeric values.`,
        );
      }

      // ==========================================
      // VECTOR RETRIEVAL DIAGNOSTICS
      // ==========================================
      console.log("\n========== DOCUMIND RETRIEVAL ==========");
      console.log("User ID:", String(req.user.id));
      console.log("Question:", cleanQuestion);
      console.log("Selected document IDs:", selectedIds);
      console.log("Embedding dimensions:", vector.length);
      console.log(
        "Expected dimensions:",
        env.embeddingDimension,
      );
      console.log("Vector store:", env.vectorStore);
      console.log("Top K:", env.topK);
      console.log(
        "Similarity threshold:",
        env.similarityThreshold,
      );

      const matches = await queryChunks({
        vector,
        userId: req.user.id,
        documentIds: selectedIds,
        topK: env.topK,
      });

      console.log("Retrieved matches:", matches.length);

      console.log(
        "Match details:",
        matches.map((match) => ({
          documentId: String(match.documentId),
          documentName: match.documentName,
          chunkIndex: match.chunkIndex,
          score: match.score,
          textLength: match.text?.length || 0,
        })),
      );

      // ==========================================
      // FILTER RELEVANT DOCUMENT CHUNKS
      // ==========================================
      const selectedIdSet = new Set(selectedIds);

      const relevant = matches.filter((match) => {
        const score = Number(match.score);

        return (
          selectedIdSet.has(String(match.documentId)) &&
          Number.isFinite(score) &&
          score >= env.similarityThreshold &&
          typeof match.text === "string" &&
          match.text.trim().length > 0
        );
      });

      console.log(
        "Relevant chunks after filtering:",
        relevant.length,
      );

      console.log("========================================\n");

      // ==========================================
      // GENERATE DOCUMENT-BASED ANSWER
      // ==========================================
      if (!relevant.length) {
        answer =
          "I couldn't find information in the selected document(s) that supports an answer to this question. I won't use outside knowledge to guess. Try asking about a topic covered in the uploaded files.";
      } else {
        answer = await answerFromContext(
          cleanQuestion,
          relevant,
        );

        sources = relevant.map((match) => ({
          documentId: match.documentId,
          documentName: match.documentName,
          page:
            Number(match.page) > 0
              ? Number(match.page)
              : null,
          excerpt: String(match.text).slice(0, 500),
          score: Number(match.score || 0),
        }));
      }
    }

    // ==========================================
    // CREATE OR UPDATE CONVERSATION
    // ==========================================
    if (!conversation) {
      conversation = new Conversation({
        userId: req.user.id,
        mode,
        title:
          cleanQuestion.slice(0, 80) ||
          "New conversation",
      });
    }

    conversation.messages.push(
      {
        role: "user",
        content: cleanQuestion,
      },
      {
        role: "assistant",
        content: answer,
        sources,
      },
    );

    await conversation.save();

    return res.json({
      answer,
      sources,
      mode,
      conversationId: conversation._id,
    });
  } catch (error) {
    console.error("DocuMind chat error:", error);
    next(error);
  }
});

export default router;
