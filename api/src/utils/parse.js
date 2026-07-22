/**
 * Extrai o "ano de escolaridade" a partir da string da turma.
 * Exemplos:
 *  "GREI 3A"   -> "GREI 3"
 *  "GR 5A"     -> "GR 5"
 *  "5A"        -> "5"
 *  "9B"        -> "9"
 *  "EJA 2A"    -> "EJA 2"
 */
export function extrairAnoEscolaridade(turma) {
  if (!turma) return null;
  const t = String(turma).trim();
  // remove a última letra (A-Z, com ou sem acento) ou número final isolado
  // pega o que sobrou como "ano"
  const m = t.match(/^(.+?)\s*[A-ZÇ]?$/i);
  if (!m) return t;
  // a regra simples: tudo menos a última letra
  return t.replace(/\s*[A-ZÇ]\s*$/i, '').trim() || t;
}

/**
 * Converte "DD/MM/YYYY" -> "YYYY-MM-DD" (formato MySQL DATE).
 * Retorna null se inválido.
 */
export function parseDataBR(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Normaliza valor de PCD vindo do CSV.
 * "" -> nao_informado, "Sim"/"S"/"1" -> sim, "Não"/"N"/"0" -> nao
 */
export function parsePcd(s) {
  if (s === null || s === undefined) return 'nao_informado';
  const v = String(s).trim().toLowerCase();
  if (v === '') return 'nao_informado';
  if (['sim', 's', '1', 'true'].includes(v)) return 'sim';
  if (['não', 'nao', 'n', '0', 'false'].includes(v)) return 'nao';
  return 'nao_informado';
}
