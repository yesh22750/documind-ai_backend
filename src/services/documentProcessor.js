import fs from "node:fs/promises";
import pdf from "pdf-parse";
import mammoth from "mammoth";

import { env } from "../config/env.js";

import { embedTexts } from "./voyageService.js";
import {
  upsertChunks,
  deleteDocumentVectors,
} from "./vectorStore.js";

// ========================================
// TEXT NORMALIZATION
// ========================================

function normalize(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ========================================
// TEXT CHUNKING
// ========================================

function splitText(text, page = null) {
  const clean = normalize(text);

  if (!clean) return [];

  const out = [];

  const chunkSize = Number(env.chunkSize);
  const chunkOverlap = Number(env.chunkOverlap);

  if (
    !Number.isInteger(chunkSize) ||
    chunkSize <= 0 ||
    !Number.isInteger(chunkOverlap) ||
    chunkOverlap < 0 ||
    chunkOverlap >= chunkSize
  ) {
    throw new Error("Invalid chunkSize or chunkOverlap configuration.");
  }

  let start = 0;

  while (start < clean.length) {
    let end = Math.min(
      start + chunkSize,
      clean.length
    );

    if (end < clean.length) {
      const boundary = Math.max(
        clean.lastIndexOf("\n", end),
        clean.lastIndexOf(". ", end),
        clean.lastIndexOf(" ", end)
      );

      if (boundary > start + chunkSize * 0.6) {
        end = boundary + 1;
      }
    }

    const value = clean.slice(start, end).trim();

    if (value) {
      out.push({
        text: value,
        page,
      });
    }

    if (end >= clean.length) {
      break;
    }

    start = Math.max(
      end - chunkOverlap,
      start + 1
    );
  }

  return out;
}

// ========================================
// PDF EXTRACTION
// ========================================

async function extractPdf(buffer) {
  const pages = [];

  await pdf(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent({
        normalizeWhitespace: true,
        disableCombineTextItems: false,
      });

      const pageText = content.items
        .map((item) => item.str)
        .join(" ");

      pages.push({
        page: pageData.pageNumber,
        text: pageText,
      });

      return pageText;
    },
  });

  return pages.sort(
    (a, b) => a.page - b.page
  );
}

// ========================================
// DOCUMENT PROCESSING
// ========================================

export async function processDocument(
  file,
  document,
  userId
) {
  if (!file?.path) {
    throw new Error("Uploaded file path is missing.");
  }

  if (!document?._id || !userId) {
    throw new Error("Document or user information is missing.");
  }

  const buffer = await fs.readFile(file.path);

  let pageTexts = [];

  // ======================================
  // EXTRACT PDF
  // ======================================

  if (file.mimetype === "application/pdf") {
    pageTexts = await extractPdf(buffer);
  }

  // ======================================
  // EXTRACT DOCX
  // ======================================

  else if (
    file.mimetype ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.extractRawText({
      buffer,
    });

    pageTexts = [
      {
        page: null,
        text: result.value,
      },
    ];
  }

  // ======================================
  // EXTRACT TXT
  // ======================================

  else if (file.mimetype === "text/plain") {
    pageTexts = [
      {
        page: null,
        text: buffer.toString("utf8"),
      },
    ];
  }

  else {
    throw new Error("Unsupported document format.");
  }

  // ======================================
  // CREATE CHUNKS
  // ======================================

  const chunks = pageTexts.flatMap((item) =>
    splitText(item.text, item.page)
  );

  if (!chunks.length) {
    throw new Error(
      "No readable text was found. Scanned PDFs without selectable text are not supported by this release."
    );
  }

  // ======================================
  // GENERATE EMBEDDINGS
  // ======================================

  const embeddings = [];

  for (let i = 0; i < chunks.length; i += 8) {
    const batch = chunks.slice(i, i + 8);

    const batchEmbeddings = await embedTexts(
      batch.map((chunk) => chunk.text),
      "document"
    );

    embeddings.push(...batchEmbeddings);
  }

  if (embeddings.length !== chunks.length) {
    throw new Error(
      "Embedding count does not match document chunk count."
    );
  }

  // ======================================
  // BUILD VECTOR RECORDS
  // ======================================

  const documentId = String(document._id);
  const ownerId = String(userId);

  const vectors = chunks.map((chunk, index) => {
    const values = embeddings[index];

    if (
      !Array.isArray(values) ||
      values.length !== env.embeddingDimension ||
      !values.every(Number.isFinite)
    ) {
      throw new Error(
        `Invalid embedding generated for chunk ${index}.`
      );
    }

    return {
      id: `${documentId}-${index}`,

      userId: ownerId,

      documentId,

      chunkIndex: index,

      text: chunk.text,

      page: chunk.page ?? 0,

      documentName: document.name,

      values,
    };
  });

  // ======================================
  // SAVE VECTORS
  // ======================================

  try {
    await upsertChunks(vectors);

    // ====================================
    // UPDATE DOCUMENT STATUS
    // ====================================

    document.chunkCount = vectors.length;
    document.pageCount = pageTexts.length;
    document.status = "ready";
    document.error = "";

    await document.save();

  } catch (error) {
    // Clean up vectors if document processing
    // or saving its ready status fails.

    try {
      await deleteDocumentVectors(
        documentId,
        ownerId,
        vectors.length
      );
    } catch (cleanupError) {
      console.error(
        "Vector cleanup failed:",
        cleanupError
      );
    }

    throw error;
  }

  return vectors.length;
}