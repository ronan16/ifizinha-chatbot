// src/rag.js
import admin from "firebase-admin";
import { naiveKeywordsFrom } from "./keywords.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { SYSTEM_INSTRUCTION, validateAndStyleOutput } from "./safety.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const model = genAI.getGenerativeModel({
  model: "gemini-flash-latest",
  systemInstruction: SYSTEM_INSTRUCTION,
  generationConfig: {
    temperature: 0.2,
    topP: 0.9,
    topK: 40,
    candidateCount: 1,
    maxOutputTokens: 1200
  }
});

// Firestore
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();
const kbCol = db.collection("kb");
const queriesCol = db.collection("queries");

export async function expandQueryKeywords(question) {
  const local = naiveKeywordsFrom(question, 8);
  try {
    const ai = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
    const r = await ai.generateContent(
      `Liste até 8 palavras-chave do texto abaixo (minúsculas, sem acento), separadas por vírgula. Não invente termos.

TEXTO:
${question}`
    );
    const aiKw = r.response.text().split(/[,\n]/).map(s => s.trim().toLowerCase()).filter(Boolean);
    return Array.from(new Set([...local, ...aiKw])).slice(0, 12);
  } catch { return local; }
}

export async function searchKBByKeywords(keywords, max = 20) {
  const terms = (keywords || []).slice(0, 10).map(t => t.toLowerCase());
  if (!terms.length) return [];
  const snap = await kbCol.where("keywords", "array-contains-any", terms).limit(max).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}


export function rankSnippets(question, docs, topN = 6) {
  const qTerms = naiveKeywordsFrom(question, 12);
  const scored = docs.map(d => {
    const body = String(d.body || "").toLowerCase();
    const title = String(d.title || "").toLowerCase();
    // score: tf simples + bônus no título + bônus por tags/keywords
    let score = 0;
    for (const t of qTerms) {
      if (!t) continue;
      const rx = new RegExp(`\\b${t}\\b`, "i");
      if (rx.test(body)) score += 2;
      if (rx.test(title)) score += 1;
      if ((d.keywords || []).includes(t)) score += 1;
      if ((d.tags || []).some(tag => tag.toLowerCase().includes(t))) score += 0.5;
    }
    return { ...d, _score: score };
  });
  return scored.sort((a, b) => b._score - a._score).slice(0, topN);
}

function synthesizeFromSnippets(topDocs, qTerms) {
  if (!topDocs?.length) return "";

  // Pega o primeiro snippet (mais relevante) e quebra em frases
  const text = String(topDocs[0].body || "");
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  // prioriza frases que contenham termos da pergunta
  const scored = sentences.map(s => {
    const ls = s.toLowerCase();
    let score = 0;
    for (const t of (qTerms || [])) {
      if (!t) continue;
      if (new RegExp(`\\b${t}\\b`, "i").test(ls)) score += 1;
    }
    // frases curtinhas ganham bônus leve (mais objetivas)
    if (s.length <= 160) score += 0.25;
    return { s, score };
  }).sort((a, b) => b.score - a.score);

  // seleciona 4–6 frases melhores, sem repetir muito
  const picked = [];
  for (const { s } of scored) {
    if (picked.join(" ").length > 700) break;
    if (!picked.includes(s)) picked.push(s);
    if (picked.length >= 6) break;
  }
  if (!picked.length) picked.push(sentences[0] || "");

  // formata em resposta amigável com [#1]
  return [
    "Resumo direto:",
    ...picked.slice(0, 2).map(p => `• ${p} [#1]`),
    "",
    "Passo a passo:",
    ...picked.slice(2).map((p, i) => `${i + 1}. ${p} [#1]`)
  ].join("\n");
}

// 🧠 Resposta com “citações obrigatórias” e checagem de saída
export async function answerFromKB(question) {
  const kw = await expandQueryKeywords(question);
  const docs = await searchKBByKeywords(kw, 20);
  const top = rankSnippets(question, docs, 6);

  // Monta SNIPPETS delimitados com IDs para citação [#N]
  const hadSnippets = top.length > 0;

  // Quebra cada doc em parágrafos, prioriza os que têm termos da pergunta
  function bestParagraphs(doc, qTerms, maxChars = 1200) {
    const paras = String(doc.body || "").split(/\n{2,}|\r?\n-\s|\r?\n•\s/).map(p => p.trim()).filter(Boolean);
    // score por parágrafo
    const scored = paras.map(p => {
      const lp = p.toLowerCase();
      let s = 0;
      for (const t of qTerms) {
        if (!t) continue;
        const rx = new RegExp(`\\b${t}\\b`, "i");
        if (rx.test(lp)) s += 1;
      }
      return { p, s };
    }).sort((a, b) => b.s - a.s);

    // concatena os melhores até maxChars
    let out = "";
    for (const { p } of scored) {
      if ((out + "\n\n" + p).length > maxChars) break;
      out += (out ? "\n\n" : "") + p;
    }
    // fallback: usa início do texto se nenhum parágrafo pontuou
    if (!out) out = String(doc.body || "").slice(0, maxChars);
    return out;
  }

  const qTerms = naiveKeywordsFrom(question, 12);
  const snippets = hadSnippets
    ? top.map((d, i) => {
      const chunk = bestParagraphs(d, qTerms, 1400);
      return `[SNIPPET ${i + 1}]
Título: ${d.title}
Texto:
${chunk}
[END SNIPPET ${i + 1}]`;
    }).join("\n\n")
    : "(vazio)";


  const prompt = `
Você receberá uma PERGUNTA e SNIPPETS numerados.

REGRAS:
- Há SNIPPETS relevantes? Então RESPONDA usando SOMENTE eles.
- Produza no mínimo ~120 palavras e no máximo ~220 palavras.
- Linguagem IFizinha (conversacional, jovem, emojis moderados).
- Estruture assim:
  1) **Resumo direto** (2–3 frases) [#N]
  2) **Passo a passo** (3–6 passos) [#N]
  3) **Observações importantes** (se houver) [#N]
- Marque citações [#N] junto de cada afirmação importante.
- Se NÃO houver SNIPPETS, diga apenas "RECUSAR".

<pergunta>
${question}
</pergunta>

<contexto>
${snippets}
</contexto>

Responda entre <resposta> e </resposta>.
`;



  try {
    const resp = await model.generateContent(prompt);
    let raw = resp.response.text().replace(/<\/?resposta>/gi, "").trim();

    // Se vier curta demais (< 80 chars), sintetiza localmente
    if (!raw || raw.length < 80) {
      const qTerms = naiveKeywordsFrom(question, 12);
      raw = synthesizeFromSnippets(top, qTerms);
    }

    // Se o modelo disser "RECUSAR", zera para cair na validação
    const text = /RECUSAR/i.test(raw) ? "" : raw;
    const finalText = validateAndStyleOutput(text, hadSnippets);


    return {
      text: finalText,
      keywords: kw,
      usedDocs: top.map(d => ({ id: d.id, title: d.title, source: d.source || null }))
    };
  } catch (e) {
    // Fallback 100% seguro (sem LLM)
    const finalText = validateAndStyleOutput("", hadSnippets);
    await queriesCol.add({ q: question, error: e?.message || String(e), ts: Date.now() });
    return {
      text: finalText,
      keywords: kw,
      usedDocs: top.map(d => ({ id: d.id, title: d.title, source: d.source || null }))
    };
  }
}

export async function logQuery(payload) {
  try { await queriesCol.add({ ...payload, ts: Date.now() }); } catch { }
}
