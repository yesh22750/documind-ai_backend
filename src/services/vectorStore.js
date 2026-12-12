import fs from "node:fs/promises";
import path from "node:path";
import { Pinecone } from "@pinecone-database/pinecone";
import { env } from "../config/env.js";

let pineconeIndex;
let localWriteQueue = Promise.resolve();

function normalizeId(value) {
  return String(value);
}

// ========================================
// PINECONE CONNECTION
// ========================================

async function getPineconeIndex() {
  if (!env.pineconeApiKey || !env.pineconeIndex) {
    throw new Error(
      "PINECONE_API_KEY and PINECONE_INDEX are required."
    );
  }

  if (!pineconeIndex) {
    const pinecone = new Pinecone({
      apiKey: env.pineconeApiKey,
    });

    pineconeIndex = pinecone.index(env.pineconeIndex);
  }

  return pineconeIndex;
}

// ========================================
// PINECONE INDEX STATISTICS
// ========================================

export async function getVectorStats() {
  if (env.vectorStore !== "pinecone") {
    return {
      store: "local",
    };
  }

  const index = await getPineconeIndex();
  const stats = await index.describeIndexStats();

  return {
    store: "pinecone",
    index: env.pineconeIndex,
    totalRecordCount: stats.totalRecordCount,
    dimension: stats.dimension,
    namespaces: stats.namespaces,
  };
}

// ========================================
// LOCAL STORAGE
// ========================================

async function readLocal() {
  const filePath = path.resolve(
    process.cwd(),
    env.localVectorPath
  );

  try {
    const content = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(content);

    if (!Array.isArray(parsed)) {
      throw new Error(
        "Local vector store must be an array."
      );
    }

    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function writeLocal(rows) {
  const filePath = path.resolve(
    process.cwd(),
    env.localVectorPath
  );

  await fs.mkdir(path.dirname(filePath), {
    recursive: true,
  });

  const temporaryPath = `${filePath}.${process.pid}.tmp`;

  await fs.writeFile(
    temporaryPath,
    JSON.stringify(rows),
    "utf8"
  );

  await fs.rename(temporaryPath, filePath);
}

function mutateLocal(mutator) {
  const operation = localWriteQueue.then(async () => {
    const rows = await readLocal();
    const updatedRows = mutator(rows);

    await writeLocal(updatedRows);
  });

  localWriteQueue = operation.catch(() => { });

  return operation;
}

// ========================================
// VALIDATE CHUNKS
// ========================================

function validateChunk(chunk, index) {
  if (!chunk || typeof chunk !== "object") {
    throw new Error(
      `Invalid vector chunk at ${index}.`
    );
  }

  if (!chunk.id || !chunk.userId || !chunk.documentId) {
    throw new Error(
      `Missing vector identifiers at ${index}.`
    );
  }

  if (
    !Array.isArray(chunk.values) ||
    chunk.values.length !== env.embeddingDimension ||
    !chunk.values.every(Number.isFinite)
  ) {
    throw new Error(
      `Invalid embedding values at ${index}.`
    );
  }

  if (
    !Number.isInteger(chunk.chunkIndex) ||
    chunk.chunkIndex < 0
  ) {
    throw new Error(
      `Invalid chunkIndex at ${index}.`
    );
  }

  if (
    typeof chunk.text !== "string" ||
    !chunk.text.trim()
  ) {
    throw new Error(
      `Empty chunk text at ${index}.`
    );
  }
}

// ========================================
// DELETE PINECONE IDS
// ========================================

async function deletePineconeIds(ids) {
  if (!Array.isArray(ids) || !ids.length) {
    return;
  }

  const index = await getPineconeIndex();

  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);

    // Pinecone SDK 6.1.4:
    // Pass the vector ID array directly.
    await index.deleteMany(batch);

    console.log(
      `Pinecone deletion batch completed: ${batch.length} IDs`
    );
  }
}

// ========================================
// UPSERT VECTORS
// ========================================

export async function upsertChunks(chunks) {
  if (!Array.isArray(chunks) || !chunks.length) {
    throw new Error(
      "No vector chunks provided for upsert."
    );
  }

  chunks.forEach(validateChunk);

  const normalized = chunks.map((chunk) => ({
    ...chunk,
    id: normalizeId(chunk.id),
    userId: normalizeId(chunk.userId),
    documentId: normalizeId(chunk.documentId),
  }));

  const ids = normalized.map((chunk) => chunk.id);

  if (new Set(ids).size !== ids.length) {
    throw new Error(
      "Duplicate vector IDs detected."
    );
  }

  // ========================================
  // PINECONE UPSERT
  // ========================================

  if (env.vectorStore === "pinecone") {
    const index = await getPineconeIndex();

    const records = normalized.map((chunk) => ({
      id: chunk.id,
      values: chunk.values,
      metadata: {
        userId: chunk.userId,
        documentId: chunk.documentId,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        page: chunk.page ?? 0,
        documentName: chunk.documentName || "",
      },
    }));

    console.log("\n========== PINECONE UPSERT ==========");
    console.log("Index:", env.pineconeIndex);
    console.log("Records to upload:", records.length);
    console.log("User ID:", normalized[0].userId);
    console.log("Document ID:", normalized[0].documentId);
    console.log(
      "Embedding dimension:",
      records[0].values.length
    );

    for (
      let offset = 0;
      offset < records.length;
      offset += 100
    ) {
      const batch = records.slice(offset, offset + 100);

      await index.upsert(batch);

      console.log(
        `Uploaded Pinecone batch: ${batch.length}`
      );
    }

    console.log("Pinecone upsert request completed.");

    try {
      const stats = await index.describeIndexStats();

      console.log(
        "Pinecone index statistics:",
        {
          totalRecordCount: stats.totalRecordCount,
          dimension: stats.dimension,
          namespaces: stats.namespaces,
        }
      );
    } catch (statsError) {
      console.error(
        "Could not retrieve Pinecone statistics:",
        statsError.message
      );
    }

    console.log("=====================================\n");

    return;
  }

  // ========================================
  // LOCAL UPSERT
  // ========================================

  await mutateLocal((rows) => {
    const incomingIds = new Set(ids);

    return [
      ...rows.filter(
        (row) =>
          !incomingIds.has(normalizeId(row.id))
      ),
      ...normalized,
    ];
  });

  console.log(
    `Local vector storage: ${normalized.length} chunks saved.`
  );
}

// ========================================
// QUERY VECTORS
// ========================================

export async function queryChunks({
  vector,
  userId,
  documentIds = [],
  topK,
}) {
  if (
    !Array.isArray(vector) ||
    vector.length !== env.embeddingDimension ||
    !vector.every(Number.isFinite)
  ) {
    throw new Error(
      "Invalid query embedding."
    );
  }

  if (!userId) {
    throw new Error("userId is required.");
  }

  if (
    !Array.isArray(documentIds) ||
    !documentIds.length
  ) {
    throw new Error(
      "At least one document ID is required."
    );
  }

  const normalizedUserId = normalizeId(userId);

  const selectedIds = documentIds.map(normalizeId);

  const limit =
    Number.isInteger(topK) && topK > 0
      ? topK
      : 5;

  // ========================================
  // PINECONE QUERY
  // ========================================

  if (env.vectorStore === "pinecone") {
    const index = await getPineconeIndex();

    console.log("\n========== PINECONE QUERY ==========");
    console.log("Index:", env.pineconeIndex);
    console.log("User ID:", normalizedUserId);
    console.log("Document IDs:", selectedIds);
    console.log("Top K:", limit);

    try {
      const stats = await index.describeIndexStats();

      console.log(
        "Index statistics before query:",
        {
          totalRecordCount: stats.totalRecordCount,
          dimension: stats.dimension,
          namespaces: stats.namespaces,
        }
      );
    } catch (statsError) {
      console.error(
        "Index statistics error:",
        statsError.message
      );
    }

    const result = await index.query({
      vector,
      topK: limit,
      includeMetadata: true,
      filter: {
        userId: {
          $eq: normalizedUserId,
        },
        documentId: {
          $in: selectedIds,
        },
      },
    });

    const matches = result.matches || [];

    console.log(
      "Pinecone returned matches:",
      matches.length
    );

    console.log(
      "Pinecone match metadata:",
      matches.map((match) => ({
        id: match.id,
        score: match.score,
        userId: match.metadata?.userId,
        documentId: match.metadata?.documentId,
        documentName: match.metadata?.documentName,
        chunkIndex: match.metadata?.chunkIndex,
      }))
    );

    console.log("====================================\n");

    return matches.map((match) => ({
      id: match.id,
      text: match.metadata?.text || "",
      documentId: match.metadata?.documentId,
      documentName:
        match.metadata?.documentName || "",
      chunkIndex: match.metadata?.chunkIndex,
      page: match.metadata?.page ?? undefined,
      score: match.score ?? 0,
    }));
  }

  // ========================================
  // LOCAL VECTOR QUERY
  // ========================================

  const rows = await readLocal();

  const norm = (values) =>
    Math.sqrt(
      values.reduce(
        (sum, value) => sum + value * value,
        0
      )
    ) || 1;

  const queryNorm = norm(vector);

  const matches = rows
    .filter(
      (row) =>
        normalizeId(row.userId) === normalizedUserId &&
        selectedIds.includes(
          normalizeId(row.documentId)
        ) &&
        Array.isArray(row.values) &&
        row.values.length === vector.length &&
        row.values.every(Number.isFinite) &&
        typeof row.text === "string" &&
        row.text.trim()
    )
    .map((row) => {
      const dotProduct = row.values.reduce(
        (sum, value, index) =>
          sum + value * vector[index],
        0
      );

      return {
        row,
        score:
          dotProduct /
          (norm(row.values) * queryNorm),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ row, score }) => ({
      id: row.id,
      text: row.text,
      documentId: row.documentId,
      documentName: row.documentName || "",
      chunkIndex: row.chunkIndex,
      page: row.page ?? undefined,
      score,
    }));

  console.log(
    `Local vector search returned ${matches.length} matches from ${rows.length} stored vectors.`
  );

  return matches;
}

// ========================================
// DELETE DOCUMENT VECTORS
// ========================================

export async function deleteDocumentVectors(
  documentId,
  userId,
  chunkCount = 0
) {
  if (!documentId || !userId) {
    throw new Error(
      "documentId and userId are required."
    );
  }

  if (env.vectorStore === "pinecone") {
    if (
      !Number.isInteger(chunkCount) ||
      chunkCount <= 0
    ) {
      throw new Error(
        "A valid chunkCount is required to delete Pinecone vectors."
      );
    }

    const ids = Array.from(
      { length: chunkCount },
      (_, index) => `${documentId}-${index}`
    );

    await deletePineconeIds(ids);

    console.log(
      `Deleted ${ids.length} Pinecone vectors for document ${documentId}.`
    );

    return;
  }

  await mutateLocal((rows) =>
    rows.filter(
      (row) =>
        !(
          normalizeId(row.documentId) ===
          normalizeId(documentId) &&
          normalizeId(row.userId) ===
          normalizeId(userId)
        )
    )
  );

  console.log(
    `Deleted local vectors for document ${documentId}.`
  );
}

// ========================================
// DELETE USER VECTORS
// ========================================

export async function deleteUserVectors(
  userId,
  documents = []
) {
  if (!userId || !Array.isArray(documents)) {
    throw new Error(
      "Valid userId and documents are required."
    );
  }

  if (env.vectorStore === "pinecone") {
    const ids = [];

    for (const document of documents) {
      if (
        normalizeId(document.userId) !==
        normalizeId(userId) ||
        !Number.isInteger(document.chunkCount) ||
        document.chunkCount <= 0
      ) {
        continue;
      }

      for (
        let index = 0;
        index < document.chunkCount;
        index++
      ) {
        ids.push(`${document._id}-${index}`);
      }
    }

    await deletePineconeIds(ids);

    console.log(
      `Deleted ${ids.length} Pinecone vectors for user ${userId}.`
    );

    return;
  }

  await mutateLocal((rows) =>
    rows.filter(
      (row) =>
        normalizeId(row.userId) !==
        normalizeId(userId)
    )
  );

  console.log(
    `Deleted local vectors for user ${userId}.`
  );
}

export const searchChunks = queryChunks;
