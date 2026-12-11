/**
 * BIBLE — Spanish Text, Phonetic & Typo Matching Helper
 * Compartido entre BibleReferenceParser y BibleRepository para evitar duplicación
 * y permitir intuición ortográfica instantánea en español.
 */

const SPANISH_STOPWORDS = new Set([
  'de', 'la', 'el', 'los', 'las', 'un', 'una', 'y', 'o', 'en',
  'a', 'al', 'del', 'por', 'para', 'con', 'su', 'sus', 'se', 'lo', 'le', 'que'
]);

/**
 * Normaliza texto en español removiendo diacríticos pero conservando letras Unicode y números.
 */
function normalizeSpanishText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convierte texto en español a forma fonética tolerante a faltas de ortografía comunes
 * (h muda, b/v, c/s/z, k/qu/c, g/j, ll/y, letras repetidas, ps->s).
 */
function phoneticSpanish(str) {
  let s = normalizeSpanishText(str);
  if (!s) return '';

  return s
    .replace(/ch/g, '\u0001')
    .replace(/\bps/g, 's')
    .replace(/qu(?=[ei])/g, 'k')
    .replace(/gu(?=[ei])/g, 'g')
    .replace(/ll/g, 'y')
    .replace(/([a-z0-9])\1+/g, '$1')
    .replace(/h/g, '')
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/c(?=[ei])/g, 's')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/[ck]/g, 'k')
    .replace(/w/g, 'u')
    .replace(/([aeiou])\1+/g, '$1')
    .replace(/([bcdfgjklmnpqrstvwxyz])\1+/g, '$1')
    .replace(/\by\b/g, 'i')
    .replace(/y(?=\s|$)/g, 'i')
    .replace(/\u0001/g, 'ch')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Distancia Levenshtein con salida temprana por diferencia de longitud o límite máximo.
 */
function levenshteinDistance(a, b, maxDist = Infinity) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1 === s2) return 0;
  if (s1.length === 0) return s2.length;
  if (s2.length === 0) return s1.length;

  if (Number.isFinite(maxDist) && Math.abs(s1.length - s2.length) > maxDist) {
    return maxDist + 1;
  }

  let prev = new Array(s1.length + 1);
  let curr = new Array(s1.length + 1);
  for (let j = 0; j <= s1.length; j += 1) prev[j] = j;

  for (let i = 1; i <= s2.length; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    const bChar = s2.charCodeAt(i - 1);

    for (let j = 1; j <= s1.length; j += 1) {
      const cost = s1.charCodeAt(j - 1) === bChar ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (Number.isFinite(maxDist) && rowMin > maxDist) {
      return maxDist + 1;
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[s1.length];
}

module.exports = {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
};

