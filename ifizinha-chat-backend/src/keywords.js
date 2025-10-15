// src/keywords.js
const STOP = new Set([
  "de","da","do","das","dos","a","o","as","os","e","ou","em","no","na","nos","nas","para","por",
  "um","uma","uns","umas","como","com","sobre","que","qual","quais","onde","quando","porque",
  "ao","à","às","aos","até","se","ser","tem","ter","é","foi","são","na","no"
]);

export function naiveKeywordsFrom(text, max = 12) {
  const words = (text || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP.has(w));
  const freq = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;
  return Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0, max).map(([w])=>w);
}
