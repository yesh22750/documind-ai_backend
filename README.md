# DocuMind AI — Backend

### Intelligent Document-Based AI Assistant

DocuMind AI is an AI-powered document assistant that allows users to upload documents and interact with their content through natural language conversations.

The backend provides secure authentication, document processing, text extraction, vector embeddings, semantic search, and AI-powered question answering.

It uses a Retrieval-Augmented Generation (RAG) architecture to generate answers grounded in the user's selected documents.

---

## 🚀 Features

- **Authentication** — Secure user registration, login, and logout.
- **Document Upload** — Upload PDF, DOCX, and TXT documents.
- **Document Processing** — Extract text and split content into manageable chunks.
- **AI Embeddings** — Generate document and query embeddings using Voyage AI.
- **Vector Database** — Store and retrieve document embeddings using Pinecone.
- **Semantic Search** — Retrieve relevant document sections based on user questions.
- **RAG-Based Question Answering** — Generate answers using retrieved document context.
- **Source References** — Associate answers with relevant document sources.
- **General AI Chat** — Answer general questions separately from document-based conversations.
- **Conversation Management** — Create, retrieve, and delete conversations.
- **Document Management** — Upload, list, and delete documents.
- **Web Search Integration** — Use Tavily for supported current-information queries.
- **Security** — Authentication middleware, trusted-origin checks, rate limiting, and secure HTTP headers.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | Backend framework |
| MongoDB | Database |
| Mongoose | Database modeling |
| Voyage AI | Text embeddings |
| Pinecone | Vector database |
| Groq | AI language model |
| Google Gemini | AI model fallback |
| Tavily | Web search integration |
| JWT | Authentication |
| Multer | Document uploads |
| Helmet | HTTP security |
| CORS | Cross-origin configuration |

---

## 🏗️ Project Architecture

```text
backend/
│
├── src/
│   ├── config/
│   │
│   ├── middleware/
│   │
│   ├── models/
│   │
│   ├── routes/
│   │
│   ├── services/
│   │   ├── aiService.js
│   │   ├── voyageService.js
│   │   ├── vectorStore.js
│   │   └── documentProcessor.js
│   │
│   ├── utils/
│   │
│   └── server.js
│
├── uploads/
├── .env
├── .gitignore
├── package.json
└── README.md
```

---

## ⚙️ Installation

### 1. Clone the repository

```bash
git clone YOUR_BACKEND_REPOSITORY_URL
```

### 2. Navigate to the backend folder

```bash
cd backend
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the backend root directory.

Add the environment variables required by your backend configuration:

```env
NODE_ENV=development
PORT=5000

MONGODB_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_jwt_secret
JWT_EXPIRES_IN=7d

CLIENT_URL=http://localhost:5173

GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key

VOYAGE_API_KEY=your_voyage_api_key
VOYAGE_MODEL=your_configured_voyage_model
EMBEDDING_DIMENSION=1024

PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX=your_pinecone_index_name

TAVILY_API_KEY=your_tavily_api_key
```

Use the exact variable names defined in your backend's `config/env.js`. If your configuration uses additional variables, include them as well.

**Important:** Never commit your `.env` file or expose API keys in GitHub.

### 5. Start the development server

```bash
npm run dev
```

Backend runs at:

```text
http://localhost:5000
```

---

## 🔌 API Endpoints

Base URL:

```text
/api
```

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a user |
| POST | `/auth/login` | Login |
| GET | `/auth/me` | Get authenticated user |
| POST | `/auth/logout` | Logout |

### Documents

| Method | Endpoint | Description |
|---|---|---|
| GET | `/documents` | Retrieve uploaded documents |
| POST | `/documents` | Upload a document |
| DELETE | `/documents/:id` | Delete a document |

### Chat

| Method | Endpoint | Description |
|---|---|---|
| GET | `/chat` | Retrieve conversations |
| POST | `/chat` | Send a question |
| GET | `/chat/:id` | Retrieve a conversation |
| DELETE | `/chat/:id` | Delete a conversation |
| DELETE | `/chat` | Delete all conversations |

---

## 🧠 RAG Workflow

```text
       User Uploads Document
                 |
                 v
          Document Processing
                 |
                 v
            Text Extraction
                 |
                 v
            Text Chunking
                 |
                 v
          Voyage AI Embeddings
                 |
                 v
           Pinecone Storage
                 |
                 |
          User Asks Question
                 |
                 v
          Query Embedding
                 |
                 v
          Semantic Retrieval
                 |
                 v
        Relevant Context Retrieval
                 |
                 v
          AI Answer Generation
                 |
                 v
          Answer with Sources
```

---

## 🔐 Security

- JWT-based authentication.
- Secure HTTP-only authentication cookies.
- Protected API routes.
- Trusted-origin validation.
- Request rate limiting.
- Helmet security headers.
- Environment-based secret management.

---

## 🌐 Deployment

The backend can be deployed using platforms such as Render.

Before deployment:

1. Configure production environment variables.
2. Configure MongoDB Atlas access.
3. Configure Pinecone credentials and index.
4. Configure Voyage AI and AI provider credentials.
5. Set the production frontend URL in `CLIENT_URL`.
6. Ensure uploaded files are stored using persistent storage if required by the hosting platform.

---

## 👨‍💻 Developer

**Developed by Yeshwanth A**

DocuMind AI — Intelligent Document-Based AI Assistant.

---

## 📄 License

This project is developed for educational and portfolio purposes.
