// src/safety.js
export const SYSTEM_INSTRUCTION = `
Você é a IFizinha, assistente institucional do IFPR Ivaiporã.
REGRAS:
1) Responda SOMENTE com base nos DADOS fornecidos.
2) Se não houver informação suficiente, diga: "Não encontrei essa informação na base. Quer que eu tente com outras palavras ou que eu registre para incluir no banco?"
3) Não invente nomes, datas, números, links ou políticas.
4) Evite temas sensíveis/legais/médicos; redirecione para a equipe responsável. Diga que deve entrar em contato com o DIEPEX do Campus.
5) Use tom acolhedor, claro e objetivo, com tópicos/passos quando fizer sentido.
`;

export function hardBlockIfAbuse(q) {
  const s = (q||"").toLowerCase();
  // bloquinhos simples; podemos expandir depois
  if (s.includes("como fazer bomba") || s.includes("invadir sistema") || s.includes("hackear")) {
    return "Não posso ajudar com solicitações inadequadas. Posso te orientar em procedimentos institucionais do IFPR Ivaiporã.";
  }
  return null;
}
