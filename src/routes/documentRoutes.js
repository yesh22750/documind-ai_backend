import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import mongoose from "mongoose";

import Document from "../models/Document.js";
import Conversation from "../models/Conversation.js";
import { env } from "../config/env.js";
import {
  requireAuth,
  requireTrustedOrigin,
} from "../middleware/auth.js";

import { processDocument } from "../services/documentProcessor.js";
import {
  deleteDocumentVectors,
} from "../services/vectorStore.js";

const router = Router();

router.use(requireAuth, requireTrustedOrigin);

// ========================================
// UPLOAD DIRECTORY
// ========================================

const uploadDir = path.resolve(
  process.cwd(),
  env.uploadDir
);

await fs.mkdir(uploadDir, { recursive: true });

// ========================================
// ALLOWED FILE TYPES
// ========================================

const allowed = new Map([
  ["application/pdf", ".pdf"],
  [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".docx",
  ],
  ["text/plain", ".txt"],
]);

// ========================================
// MULTER STORAGE
// ========================================

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },

  filename: (_req, file, cb) => {
    cb(
      null,
      `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`
    );
  },
});

// ========================================
// RATE LIMIT
// ========================================

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,

  message: {
    message: "Upload limit reached. Please try again later.",
  },
});

// ========================================
// MULTER CONFIGURATION
// ========================================

const upload = multer({
  storage,

  limits: {
    fileSize: env.maxFileSizeMb * 1024 * 1024,
    files: 1,
  },

  fileFilter: (_req, file, cb) => {
    if (!allowed.has(file.mimetype)) {
      return cb(
        Object.assign(
          new Error("Only PDF, DOCX and TXT files are supported."),
          { status: 400 }
        )
      );
    }

    cb(null, true);
  },
});

// ========================================
// GET ALL DOCUMENTS
// ========================================

router.get("/", async (req, res, next) => {
  try {
    const documents = await Document.find({
      userId: req.user.id,
    })
      .select("-filePath")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ documents });
  } catch (error) {
    next(error);
  }
});

// ========================================
// UPLOAD DOCUMENT
// ========================================

router.post(
  "/",
  uploadLimiter,
  upload.single("file"),
  async (req, res, next) => {
    if (!req.file) {
      return res.status(400).json({
        message: "Choose a PDF, DOCX or TXT file.",
      });
    }

    let document;

    try {
      const ext = path.extname(
        req.file.originalname
      ).toLowerCase();

      if (allowed.get(req.file.mimetype) !== ext) {
        throw Object.assign(
          new Error("File extension and content type do not match."),
          { status: 400 }
        );
      }

      const header = await fs
        .readFile(req.file.path)
        .then((buffer) => buffer.subarray(0, 8));

      // PDF validation
      if (
        req.file.mimetype === "application/pdf" &&
        header.toString("ascii", 0, 5) !== "%PDF-"
      ) {
        throw Object.assign(
          new Error("The uploaded file is not a valid PDF."),
          { status: 400 }
        );
      }

      // DOCX validation
      if (
        req.file.mimetype ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
        !(header[0] === 0x50 && header[1] === 0x4b)
      ) {
        throw Object.assign(
          new Error("The uploaded file is not a valid DOCX archive."),
          { status: 400 }
        );
      }

      document = await Document.create({
        userId: req.user.id,
        name: path.basename(req.file.originalname).slice(0, 255),
        mimeType: req.file.mimetype,
        size: req.file.size,
        filePath: req.file.path,
        status: "processing",
      });

      await processDocument(
        req.file,
        document,
        req.user.id
      );

      const result = document.toObject();

      delete result.filePath;

      return res.status(201).json({
        document: result,
      });
    } catch (error) {
      if (document) {
        document.status = "failed";

        document.error = String(
          error.message || "Processing failed"
        ).slice(0, 500);

        await document.save().catch(() => {});
      }

      await fs.unlink(req.file.path).catch(() => {});

      return next(error);
    }
  }
);

// ========================================
// DELETE DOCUMENT
// ========================================

router.delete("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid document ID.",
      });
    }

    const document = await Document.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!document) {
      return res.status(404).json({
        message: "Document not found.",
      });
    }

    // Delete associated vectors.
    await deleteDocumentVectors(
      document._id,
      req.user.id,
      document.chunkCount
    );

    // Remove references from conversations.
    await Conversation.updateMany(
      { userId: req.user.id },
      {
        $pull: {
          "messages.$[].sources": {
            documentId: document._id,
          },
        },
      }
    );

    // Delete uploaded file.
    if (document.filePath) {
      await fs.unlink(document.filePath).catch((error) => {
        if (error.code !== "ENOENT") {
          throw error;
        }
      });
    }

    // Delete MongoDB document.
    await document.deleteOne();

    return res.json({
      message: "Document and its vectors were deleted.",
    });
  } catch (error) {
    next(error);
  }
});

export default router;