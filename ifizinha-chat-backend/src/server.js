// src/server.js
import "dotenv/config";
import express from "express";
import cors from "cors";
import { z } from "zod";
import admin from "firebase-admin";
import { answerFromKB, logQuery } from "./rag.js";
import { naiveKeywordsFrom } from "./keywords.js";
import { hardBlockIfAbuse } from "./safety.js";
import { GoogleGenerativeAI } from "@google/generative-ai";

const dbg = (...args) => console.log("[DEBUG]", ...args);

const app = express();
app.use(express.json({ limit: "1mb" }));

// CORS
const allowed = (process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (allowed.includes(origin)) return cb(null, true);
    return cb(new Error("Blocked by CORS: " + origin));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Api-Key"]
}));

app.get("/debug/env", (req, res) => {
  res.json({
    PORT: process.env.PORT,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    GOOGLE_APPLICATION_CREDENTIALS: !!process.env.GOOGLE_APPLICATION_CREDENTIALS, // só booleano
    GEMINI_API_KEY: !!process.env.GEMINI_API_KEY, // só booleano
    WRITE_TOKEN: !!process.env.WRITE_TOKEN
  });
});

app.get("/debug/firestore", async (req, res) => {
  try {
    const snap = await db.collection("kb").limit(1).get();
    res.json({ ok: true, kbCountSample: snap.size });
  } catch (e) {
    dbg("FS ERROR:", e);
    res.status(500).json({ ok: false, error: String(e) });
  }
});
app.get("/debug/gemini", async (req, res) => {
  try {
    const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const tryIds = ["gemini-2.5-flash"];
    let lastErr = null, text = null, used = null;

    for (const id of tryIds) {
      try {
        const m = ai.getGenerativeModel({ model: id });
        const r = await m.generateContent("responda apenas: ok");
        text = r.response.text();
        used = id;
        break;
      } catch (e) { lastErr = e; }
    }

    if (!text) throw lastErr || new Error("Falha ao resolver modelo");
    res.json({ ok: true, model: used, text });
  } catch (e) {
    console.log("[DEBUG] GEMINI ERROR:", e);
    res.status(500).json({ ok: false, error: String(e) });
  }
});

// Firestore (para rota /kb)
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();
const kbCol = db.collection("kb");

// Health
app.get("/health", (req, res) => res.json({ ok: true, service: "ifizinha-backend", time: Date.now() }));

// POST /kb — cadastro rápido (protótipo)
app.post("/kb", async (req, res) => {
  const Schema = z.object({
    title: z.string().min(3),
    body: z.string().min(10),
    tags: z.array(z.string()).optional().default([]),
    writeToken: z.string().optional()
  });
  const data = Schema.parse(req.body);

  // regra simples: exige writeToken específico (igual às suas rules protótipo)
  const REQUIRED = process.env.WRITE_TOKEN || "IFIZINHA_DEV_TOKEN";
  if (data.writeToken !== REQUIRED) {
    return res.status(403).json({ error: "writeToken inválido" });
  }

  const keywords = Array.from(new Set(naiveKeywordsFrom(`${data.title} ${data.body}`, 12)));
  const doc = {
    title: data.title,
    body: data.body,
    keywords,
    tags: data.tags,
    source: "Cadastro API (local)",
    createdAt: Date.now(),
    writeToken: REQUIRED
  };
  const ref = await kbCol.add(doc);
  res.json({ ok: true, id: ref.id, keywords });
});

// POST /chat — responde apenas com base no banco
app.post("/chat", async (req, res) => {
  const Schema = z.object({ question: z.string().min(3) });
  const { question } = Schema.parse(req.body);

  const abuse = hardBlockIfAbuse(question);
  if (abuse) {
    await logQuery({ q: question, blocked: true, reason: "abuse" });
    return res.json({ text: abuse, usedDocs: [], keywords: [] });
  }

  try {
    const ans = await answerFromKB(question);
    await logQuery({ q: question, usedDocIds: ans.usedDocs.map(d => d.id), keywords: ans.keywords });
    res.json(ans);
  } catch (e) {
    console.log("[DEBUG] CHAT ERROR:", e);
    await logQuery({ q: question, error: e?.message || String(e) });
    // A resposta ao usuário já é tratada em rag.js (fallback seguro).
    res.status(200).json(await answerFromKB(question));
  }
});

const port = Number(process.env.PORT || 8787);
app.listen(port, () => {
  console.log(`IFizinha backend local rodando em http://localhost:${port}`);
});
