// src/rag.js
import admin from "firebase-admin";
import { naiveKeywordsFrom } from "./keywords.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { SYSTEM_INSTRUCTION } from "./safety.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
function getModel() {
  // ordem de tentativas (todas válidas hoje no endpoint v1/v1beta):
  const ids = ["gemini-2.5-flash"];
  for (const id of ids) {
    try { return genAI.getGenerativeModel({ model: id }); } catch {}
  }
  // último recurso
  return genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
}

const model = getModel();

// Firestore Admin
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault()
  });
}
const db = admin.firestore();
const kbCol = db.collection("kb");
const queriesCol = db.collection("queries");

export async function expandQueryKeywords(question) {
  const local = naiveKeywordsFrom(question, 8);
  try {
    const prompt = `
Gere até 8 palavras-chave, separadas por vírgula, derivadas da PERGUNTA. 
Apenas minúsculas, sem acento, sem inventar termos fora do texto.

PERGUNTA: ${question}
`;
    const resp = await model.generateContent(prompt);
    const text = resp.response.text();
    const ai = text.split(/[,\n]/).map(s=>s.trim().toLowerCase()).filter(Boolean);
    return Array.from(new Set([...local, ...ai])).slice(0, 12);
  } catch {
    return local;
  }
}

export async function searchKBByKeywords(keywords, max = 12) {
  const terms = (keywords||[]).slice(0,10).map(t=>t.toLowerCase());
  if (!terms.length) return [];
  // array-contains-any em Firestore
  const snap = await kbCol.where("keywords", "array-contains-any", terms).limit(max).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export function rankSnippets(question, docs, topN = 6) {
  const qTerms = naiveKeywordsFrom(question, 10);
  const scored = docs.map(d => {
    const body = (d.body || "").toLowerCase();
    let score = 0;
    for (const t of qTerms) if (body.includes(t)) score++;
    if ((d.title||"").toLowerCase().includes(qTerms[0]||"")) score++;
    return { ...d, _score: score };
  });
  return scored.sort((a,b)=>b._score-a._score).slice(0, topN);
}

export async function answerFromKB(question) {
  const kw = await expandQueryKeywords(question);
  const docs = await searchKBByKeywords(kw, 20);
  const top = rankSnippets(question, docs, 6);

  const snippets = top.map((d,i)=>`#${i+1} — ${d.title}\n${(d.body||"").slice(0,2000)}`).join("\n\n---\n");
  const prompt = `PERGUNTA: ${question}\n\nSNIPPETS:\n${snippets || "(vazio)"}`;

  const resp = await model.generateContent(prompt);
  return {
    text: resp.response.text(),
    keywords: kw,
    usedDocs: top.map(d => ({ id:d.id, title:d.title, source:d.source||null }))
  };
}

export async function logQuery(payload) {
  try { await queriesCol.add({ ...payload, ts: Date.now() }); } catch {}
}
