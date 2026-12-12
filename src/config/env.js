const required = [
  "MONGODB_URI",
  "JWT_SECRET",
  "GROQ_API_KEY",
  "GEMINI_API_KEY",
  "VOYAGE_API_KEY",
  "PINECONE_API_KEY",
  "PINECONE_INDEX",
];

export const env = {
  // Application
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 5000),

  clientOrigins: (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),

  // Database
  mongoUri: process.env.MONGODB_URI,

  // Authentication
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  cookieName: process.env.COOKIE_NAME || "documind_token",

  // AI providers
  groqApiKey: process.env.GROQ_API_KEY,
  groqModel: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",

  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.8-flash",

  // Live search
  tavilyApiKey: process.env.TAVILY_API_KEY || "",

  // Timezone
  timeZone: process.env.APP_TIME_ZONE || "Asia/Kolkata",

  // Embeddings
  voyageApiKey: process.env.VOYAGE_API_KEY,
  voyageModel: process.env.VOYAGE_EMBEDDING_MODEL || "voyage-4-lite",
  embeddingDimension: Number(process.env.EMBEDDING_DIMENSION || 1024),

  // Vector database
  pineconeApiKey: process.env.PINECONE_API_KEY,
  pineconeIndex: process.env.PINECONE_INDEX,
  vectorStore: process.env.VECTOR_STORE || "pinecone",

  // File uploads
  uploadDir: process.env.UPLOAD_DIR || "./uploads",
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 15),

  // Document processing
  chunkSize: Number(process.env.CHUNK_SIZE || 900),
  chunkOverlap: Number(process.env.CHUNK_OVERLAP || 150),

  // Retrieval
  topK: Number(process.env.TOP_K || 8),
  similarityThreshold: Number(
    process.env.SIMILARITY_THRESHOLD ?? 0.25
  ),
  maxContextChars: Number(process.env.MAX_CONTEXT_CHARS || 24000),

  // Chat history
  maxHistoryMessages: Number(
    process.env.MAX_HISTORY_MESSAGES || 12
  ),
};

export function validateEnv() {
  // Required environment variables
  const missing = required.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }

  // JWT validation
  if (!env.jwtSecret || env.jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must contain at least 32 characters."
    );
  }

  // Port validation
  if (
    !Number.isInteger(env.port) ||
    env.port < 1 ||
    env.port > 65535
  ) {
    throw new Error("PORT must be a valid TCP port.");
  }

  // Embedding validation
  if (env.embeddingDimension !== 1024) {
    throw new Error(
      "EMBEDDING_DIMENSION must be 1024 for the configured voyage-4-lite setup."
    );
  }

  // Vector database validation
  if (env.vectorStore !== "pinecone") {
    throw new Error(
      "This release requires VECTOR_STORE=pinecone."
    );
  }

  // File size validation
  if (
    !Number.isFinite(env.maxFileSizeMb) ||
    env.maxFileSizeMb < 1 ||
    env.maxFileSizeMb > 100
  ) {
    throw new Error(
      "MAX_FILE_SIZE_MB must be between 1 and 100."
    );
  }

  // Document chunk validation
  if (
    !Number.isInteger(env.chunkSize) ||
    env.chunkSize < 100 ||
    !Number.isInteger(env.chunkOverlap) ||
    env.chunkOverlap < 0 ||
    env.chunkOverlap >= env.chunkSize
  ) {
    throw new Error(
      "CHUNK_SIZE must be at least 100 and CHUNK_OVERLAP must be non-negative and smaller than CHUNK_SIZE."
    );
  }

  // Retrieval validation
  if (
    !Number.isInteger(env.topK) ||
    env.topK < 1 ||
    env.topK > 20
  ) {
    throw new Error("TOP_K must be between 1 and 20.");
  }

  if (
    !Number.isFinite(env.similarityThreshold) ||
    env.similarityThreshold < 0 ||
    env.similarityThreshold > 1
  ) {
    throw new Error(
      "SIMILARITY_THRESHOLD must be between 0 and 1."
    );
  }

  // Chat history validation
  if (
    !Number.isInteger(env.maxHistoryMessages) ||
    env.maxHistoryMessages < 0
  ) {
    throw new Error(
      "MAX_HISTORY_MESSAGES must be a non-negative integer."
    );
  }

  // Context validation
  if (
    !Number.isInteger(env.maxContextChars) ||
    env.maxContextChars < 1000
  ) {
    throw new Error(
      "MAX_CONTEXT_CHARS must be at least 1000."
    );
  }

  // Timezone validation
  try {
    new Intl.DateTimeFormat("en", {
      timeZone: env.timeZone,
    }).format(new Date());
  } catch {
    throw new Error(
      "APP_TIME_ZONE must be a valid IANA timezone, such as Asia/Kolkata."
    );
  }
}
