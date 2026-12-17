/**
 * IMA (antes BIBLE) — Filtro y Clasificador Amplio de Música Cristiana
 * Garantiza que la búsqueda en Internet opere exclusivamente sobre música, coros,
 * himnos y alabanzas cristianas:
 *  1) Bloquea consultas seculares/no cristianas ANTES de realizar peticiones HTTP.
 *  2) Amplía términos ambiguos hacia el espectro cristiano completo (coritos,
 *     adoración, himnos, alabanza contemporánea, pentecostal, gospel, etc.).
 *  3) Verifica que las canciones devueltas por APIs externas sean realmente cristianas.
 */

const {
  SPANISH_STOPWORDS,
  normalizeSpanishText,
  phoneticSpanish,
  levenshteinDistance
} = require('../../main/services/spanish-text-helper.js');

const CHRISTIAN_EXPLICIT_TERMS = [
  // Nombres divinos, títulos y Trinidad
  'dios', 'senor', 'jesus', 'jesucristo', 'cristo', 'jehova', 'yahweh', 'yahve',
  'yeshua', 'yesua', 'adonai', 'elohim', 'shaddai', 'elyon', 'sabaoth', 'emanuel',
  'immanuel', 'rafa', 'nisi', 'jireh', 'shalom', 'mesias', 'redentor', 'salvador',
  'cordero', 'nazareno', 'galileo', 'paracleto', 'altisimo', 'todopoderoso', 'omnipotente',
  'soberano', 'raboni', 'alfa', 'omega',
  // Términos explícitamente cristianos, bíblicos y eclesiales
  'cristiano', 'cristiana', 'cristianos', 'cristianas', 'evangelio', 'evangelico',
  'evangelica', 'evangelicos', 'evangelicas', 'pentecostal', 'pentecostes', 'biblia',
  'biblico', 'biblica', 'salmo', 'salmos', 'proverbios', 'apocalipsis', 'genesis',
  'exodo', 'deuteronomio', 'isaias', 'jeremias', 'ezequiel', 'filipenses', 'colosenses',
  'tesalonicenses', 'corintios', 'efesios', 'hebreos', 'romanos', 'galatas',
  'jerusalen', 'galilea', 'belen', 'nazaret', 'calvario', 'golgota', 'getsemani',
  'sinai', 'jordan', 'jerico', 'sion', 'zion', 'israel', 'ebenezer', 'betel',
  'maranata', 'maranatha', 'hosanna', 'hossana', 'aleluya', 'hallelujah', 'alleluia',
  'amen', 'selah',
  // Alabanza, adoración, himnario e iglesia
  'alabanza', 'alabanzas', 'alabar', 'alabare', 'alabo', 'alabamos', 'alaben',
  'adoracion', 'adorar', 'adore', 'adoro', 'adoramos', 'adoradores', 'coro', 'coros',
  'corito', 'coritos', 'himno', 'himnos', 'himnario', 'cantico', 'canticos', 'gospel',
  'worship', 'praise', 'avivamiento', 'aviva', 'uncion', 'ungido', 'iglesia',
  'congregacion', 'congregacional', 'culto', 'vigilia', 'ayuno', 'oracion', 'orar',
  'clamor', 'clamar', 'intercesion', 'ministracion', 'ministrar', 'altar', 'templo',
  'santuario', 'tabernaculo', 'atrio', 'atrios', 'trono', 'gloria', 'glorioso',
  'glorificar', 'glorifico', 'majestad', 'exaltar', 'exaltado', 'exalto', 'engrandecer',
  'engrandezco', 'bendecir', 'bendigo', 'bendicion', 'bendito', 'santidad', 'santo',
  'santa', 'santifica', 'santificar', 'santifico', 'purifica', 'resucito', 'resurreccion',
  'crucificado', 'cruz', 'sangre', 'llagas', 'madero', 'salvacion', 'salvo', 'redencion',
  'redimido', 'redimidos', 'bautismo', 'bautizado', 'bautizo', 'arrepentimiento',
  'arrepiento', 'remolineando', 'danzando', 'jubilo', 'espiritu', 'celestial',
  // Términos frecuentes de adoración en inglés traducida en iglesias
  'god', 'lord', 'christ', 'savior', 'redeemer', 'holy', 'spirit'
];

const CHRISTIAN_ARTISTS_AND_MINISTRIES = [
  'marcos witt', 'miel san marcos', 'jesus adrian romero', 'danilo montero',
  'christine d clario', 'christine clario', 'marcela gandara', 'alex campos',
  'julio melgar', 'barak', 'grupo barak', 'generacion 12', 'montesanto',
  'un corazon', 'oasis ministry', 'evans craft', 'lilly goodman', 'danny berrios',
  'roberto orellana', 'juan carlos alvarado', 'marcos brunet', 'toma tu lugar',
  'en espiritu y en verdad', 'ingrid rosario', 'taller del maestro', 'tercer cielo',
  'redimi2', 'funky', 'alex zurdo', 'indiomar', 'musiko', 'grupo grace',
  'averly morillo', 'sarai rivera', 'majo y dan', 'kike pavon', 'santiago benavides',
  'jaime murrell', 'ron kenoly', 'don moen', 'paul wilbur', 'ruth mixter',
  'stanislao marino', 'anette moreno', 'rabito', 'rene gonzalez', 'doris machin',
  'abraham velazquez', 'nancy amancio', 'fernel monroy', 'julissa',
  'samuel hernandez', 'pablo olivares', 'rescate', 'marco barrientos',
  'miguel cassina', 'jose luis reyes', 'roberto carlos' /* cuidado: evitar si secular -> no incluir */,
  'hillsong', 'hillsong worship', 'hillsong united', 'elevation worship',
  'bethel music', 'maverick city', 'upperroom', 'planetshakers', 'kari jobe',
  'phil wickham', 'chris tomlin', 'lauren daigle', 'casting crowns',
  'gateway worship', 'jesus culture', 'michael w smith', 'matt redman',
  'stuart townend', 'keith getty', 'fanny crosby', 'charles wesley',
  'horatio spafford', 'john newton', 'brooklyn tabernacle', 'brandon lake',
  'cece winans', 'tasha cobbs', 'kirk franklin', 'israel houghton', 'sinach',
  'gracia soberana', 'sovereign grace', 'monte de sion', 'casa de dios',
  'fuego de dios', 'way maker'
].filter((a) => a !== 'roberto carlos');

const CHRISTIAN_WORSHIP_VOCABULARY = [
  'abrazame', 'aceite', 'aguilas', 'alas', 'alba', 'alabastro', 'alegria',
  'alfarero', 'alianza', 'aliento', 'alma', 'alzar', 'alzo', 'amado', 'amarte',
  'amparo', 'angeles', 'anhelo', 'arcangel', 'arrodillo', 'baluarte', 'barca',
  'barro', 'bienvenido', 'bodas', 'bondad', 'cadenas', 'cambia', 'cambiame',
  'caminar', 'camino', 'cancion', 'cantare', 'canto', 'castillo', 'cayendo',
  'cayeron', 'cielo', 'cielos', 'clamo', 'clemencia', 'collados', 'compasion',
  'confianza', 'confio', 'conocerte', 'conmigo', 'consejero', 'consolador',
  'corazon', 'corona', 'cosecha', 'creacion', 'creador', 'creo', 'cuan',
  'cuan grande', 'danza', 'danzar', 'debo', 'dejaste', 'derrama', 'descanso',
  'desciende', 'desierto', 'despiertanos', 'digno', 'dignidad', 'dulce',
  'ejercito', 'entono', 'entrega', 'entrego', 'entronado', 'envianos',
  'escondite', 'escudo', 'escritura', 'escucha', 'esperanza', 'espero',
  'espinas', 'esposo', 'estrellas', 'eterna', 'eternidad', 'eterno', 'fe',
  'fidelidad', 'fiel', 'fortaleceme', 'fortaleza', 'fuego', 'fuente', 'fuerte',
  'fruto', 'generacion', 'gimo', 'gobierna', 'gozo', 'gracia', 'grande',
  'grandioso', 'gratitud', 'guerrero', 'guiame', 'habita', 'hermoso',
  'hermosura', 'hijo', 'hijos', 'holocausto', 'honda', 'honra', 'humildad',
  'humillo', 'imparable', 'incienso', 'incomparable', 'infinito', 'inmortal',
  'intimidad', 'jamas', 'juez', 'justicia', 'lampara', 'latido', 'lavame',
  'leal', 'leon', 'levantame', 'levantare', 'levantaste', 'levanto',
  'libertad', 'libertador', 'liberta', 'libre', 'limpia', 'limpiame', 'llename',
  'llena', 'lluvia', 'luz', 'madrugada', 'maestro', 'manana', 'manantial',
  'manos', 'manto', 'mar', 'maravilla', 'maravillas', 'maravilloso',
  'milagro', 'milagros', 'milagroso', 'mirada', 'misericordia', 'monte',
  'montes', 'mora', 'morada', 'muevete', 'murallas', 'muro', 'muros', 'naciones',
  'necesito', 'nombre', 'novia', 'novio', 'nubes', 'nueva', 'nuevas', 'nuevo',
  'nunca', 'obediencia', 'oceanos', 'oceans', 'odres', 'ofrenda', 'ojos', 'olivo',
  'oveja', 'pacto', 'padre', 'palabra', 'paloma', 'palomas', 'pan', 'paraiso',
  'pasion', 'pastor', 'paz', 'pecado', 'pecador', 'pena', 'perdona',
  'perdoname', 'perdon', 'perfume', 'piadoso', 'piedra', 'pies', 'poder',
  'poderoso', 'postrado', 'postrarme', 'precioso', 'presencia', 'primicia',
  'principe', 'prodigio', 'profecia', 'profetico', 'promesa', 'promesas',
  'pronto', 'proposito', 'pueblo', 'puerta', 'querubines', 'quiero', 'rebano',
  'refugio', 'reina', 'reinas', 'reino', 'rendicion', 'rendido', 'renueva',
  'renuevame', 'reposo', 'respira', 'respirar', 'respiro', 'restaura',
  'restaurame', 'rey', 'reyes', 'rindo', 'rio', 'roca', 'rodillas', 'rostro',
  'sacrificio', 'salud', 'sanador', 'sana', 'saname', 'sanidad', 'secas',
  'seguire', 'seguir', 'semilla', 'senda', 'sentir', 'sentirte', 'serafines',
  'siervo', 'siempre', 'sin ti', 'sobrenatural', 'sol', 'sombra', 'sopla',
  'sostienes', 'sostieneme', 'subiendo', 'sublime', 'sumergeme', 'suspiro',
  'tempestad', 'tempestades', 'ternura', 'testimonio', 'tierra', 'toca',
  'tocame', 'toma', 'tormenta', 'torrente', 'transforma', 'transformame',
  'triunfo', 'trompeta', 'tumba', 'universo', 'vacia', 'valentia', 'valles',
  'valor', 'vasija', 'vencedor', 'verbo', 'verdad', 'vereda', 'vestido',
  'victoria', 'vida', 'viene', 'viento', 'vigor', 'vino', 'virgenes', 'visita',
  'visitame', 'vives', 'vivo', 'volvera', 'voz', 'yugo', 'zarza'
];

// Palabras genéricas del español que aparecen en todo tipo de texto (secular o cristiano)
// y no bastan por sí solas para considerar cristiana una búsqueda
const GENERIC_SPANISH_COMMON_WORDS = new Set([
  'algo', 'aqui', 'como', 'con', 'cual', 'cuando', 'dar', 'debe', 'decir',
  'desde', 'dia', 'dias', 'donde', 'dos', 'ella', 'ellas', 'ellos', 'entre',
  'era', 'eres', 'es', 'esa', 'ese', 'eso', 'esta', 'estan', 'estar', 'este',
  'esto', 'estoy', 'fue', 'fueron', 'gran', 'haber', 'hace', 'hacer', 'hacia',
  'hasta', 'hay', 'hoy', 'mas', 'mejor', 'menos', 'mientras', 'mio', 'mismo',
  'mucho', 'muy', 'nada', 'nadie', 'nos', 'nosotros', 'otra', 'otro', 'otros',
  'para', 'parte', 'pero', 'poco', 'poder', 'poner', 'porque', 'puede', 'puedo',
  'que', 'quien', 'saber', 'ser', 'sera', 'si', 'sido', 'sin', 'sobre', 'solo',
  'somos', 'son', 'soy', 'suya', 'suyo', 'tambien', 'tan', 'tanto', 'tener',
  'tengo', 'tiempo', 'tiene', 'tienen', 'toda', 'todas', 'todo', 'todos', 'tres',
  'tuyo', 'una', 'uno', 'unos', 'usted', 'ustedes', 'vamos', 'van', 'ver',
  'vez', 'veces', 'voy'
]);

const SECULAR_BLOCKED_PHRASES = [
  'bad bunny', 'karol g', 'peso pluma', 'anuel aa', 'daddy yankee', 'j balvin',
  'rauw alejandro', 'nicky jam', 'eladio carrion', 'myke towers', 'young miko',
  'c tangana', 'natanael cano', 'fuerza regida', 'grupo frontera',
  'christian nodal', 'carin leon', 'julion alvarez', 'banda ms',
  'los tigres del norte', 'los angeles azules', 'selena gomez', 'romeo santos',
  'prince royce', 'marc anthony', 'luis miguel', 'jose jose', 'juan gabriel',
  'vicente fernandez', 'alejandro fernandez', 'pepe aguilar', 'angela aguilar',
  'ricky martin', 'enrique iglesias', 'sin bandera', 'jesse y joy',
  'soda stereo', 'heroes del silencio', 'cafe tacvba', 'sebastian yatra',
  'danna paola', 'kumbia kings', 'taylor swift', 'billie eilish', 'ariana grande',
  'dua lipa', 'the weeknd', 'bruno mars', 'ed sheeran', 'justin bieber',
  'kendrick lamar', 'kanye west', 'travis scott', 'post malone', 'lady gaga',
  'katy perry', 'miley cyrus', 'olivia rodrigo', 'sabrina carpenter',
  'harry styles', 'imagine dragons', 'maroon 5', 'linkin park', 'guns n roses',
  'rolling stones', 'iron maiden', 'black sabbath', 'dragon ball', 'one piece',
  'saint seiya', 'attack on titan', 'heavy metal', 'stray kids', 'chino y nacho',
  'don omar', 'tego calderon', 'wisin y yandel', 'manuel turizo', 'las mananitas',
  'happy birthday', 'feliz cumpleanos', 'real madrid', 'barcelona fc',
  'el chavo del ocho', 'gta san andreas', 'free fire', 'club nocturno', 'night club',
  'little jesus', 'jay santos', 'mambo para bailar', 'baila conmigo'
];

// Artistas seculares inequívocos, vulgaridades, temas profanos o no musicales
const SECULAR_HARD_BLOCKED_TOKENS = new Set([
  'shakira', 'maluma', 'feid', 'ozuna', 'anuel', 'bizarrap', 'bzrp', 'rosalia',
  'chayanne', 'juanes', 'camilo', 'morat', 'aitana', 'belinda', 'reik',
  'metallica', 'nirvana', 'megadeth', 'slipknot', 'rammstein', 'blackpink',
  'eminem', 'rihanna', 'beyonce', 'coldplay', 'acdc', 'bts', 'yandel', 'wisin',
  'reggaeton', 'regueton', 'perreo', 'perrear', 'dembow', 'narcocorrido',
  'narcocorridos', 'kpop', 'anime', 'otaku', 'naruto', 'goku', 'pokemon',
  'despacito', 'bichota', 'macarena', 'gasolina', 'tusa', 'dakiti', 'hawái',
  'cerveza', 'tequila', 'whisky', 'vodka', 'bacardi', 'borracho', 'borracha',
  'borrachera', 'cantina', 'marihuana', 'cocaina', 'droga', 'drogas',
  'narcotrafico', 'narco', 'sicario', 'pistola', 'balacera', 'balazo',
  'puta', 'puto', 'cabron', 'cabrona', 'chinga', 'chingar', 'chingada', 'verga',
  'culero', 'mamada', 'bellakeo', 'bellaqueo', 'porn', 'porno', 'xxx', 'sexo',
  'sexual', 'erotico', 'erotica', 'infidelidad', 'amante', 'divorcio',
  'horoscopo', 'tarot', 'brujeria', 'santeria', 'satanismo', 'satanico',
  'luciferino', 'discoteca', 'antro', 'mambo', 'menudo', 'futbol', 'fifa', 'champions',
  'nba', 'receta', 'recetas', 'hamburguesa', 'pizza', 'tacos', 'minecraft',
  'fortnite', 'gta', 'netflix', 'pokemon', 'iphone', 'samsung', 'toyota',
  'corolla', 'python', 'javascript', 'tutorial', 'partido', 'pelicula',
  'fuck', 'bitch', 'shit', 'nigga', 'slut', 'whore', 'weed'
]);

// Géneros seculares que solo se permiten si el usuario pide explícitamente su variante cristiana
// (ej. "cumbia cristiana", "salsa cristiana", "rap cristiano", "rock cristiano")
const CONDITIONAL_SECULAR_GENRE_TOKENS = new Set([
  'cumbia', 'salsa', 'merengue', 'bachata', 'corrido', 'corridos', 'trap',
  'rap', 'hiphop', 'rock', 'metal', 'punk', 'pop', 'balada', 'bolero',
  'mariachi', 'norteno', 'banda', 'ranchera', 'electronica', 'techno',
  'jazz', 'blues', 'reggae', 'ska', 'soundtrack', 'ost'
]);

// Palabras de contenido secular explícito para filtrar letras descargadas de APIs externas
const SECULAR_LYRIC_RED_FLAGS = new Set([
  'perreo', 'perrear', 'bellakeo', 'bellaqueo', 'dembow', 'reggaeton',
  'regueton', 'discoteca', 'mambo', 'baila', 'bailando', 'rumba', 'fiesta',
  'papi', 'mami', 'nena', 'sexy', 'botella', 'trago', 'cerveza', 'tequila',
  'whisky', 'vodka', 'borracho', 'borracha', 'marihuana', 'cocaina', 'sicario',
  'narco', 'puta', 'cabron', 'chingar', 'verga', 'mamada', 'sexo', 'erotico',
  'despacito', 'bichota', 'fuck', 'bitch', 'shit', 'nigga', 'motherfucker',
  'cocaine', 'weed', 'stripper', 'hangover', 'shots'
]);

const EXPLICIT_NORM_SET = new Set(CHRISTIAN_EXPLICIT_TERMS.map((w) => normalizeSpanishText(w)).filter(Boolean));
const EXPLICIT_PHON_SET = new Set(CHRISTIAN_EXPLICIT_TERMS.map((w) => phoneticSpanish(w)).filter(Boolean));

const WORSHIP_NORM_SET = new Set([
  ...CHRISTIAN_EXPLICIT_TERMS,
  ...CHRISTIAN_WORSHIP_VOCABULARY
].map((w) => normalizeSpanishText(w)).filter(Boolean));
const WORSHIP_PHON_SET = new Set(Array.from(WORSHIP_NORM_SET).map((w) => phoneticSpanish(w)).filter(Boolean));

const ARTIST_PHRASES_NORM = CHRISTIAN_ARTISTS_AND_MINISTRIES
  .map((a) => normalizeSpanishText(a))
  .filter(Boolean);
const ARTIST_PHONETIC_SINGLE_TOKENS = new Set(
  ARTIST_PHRASES_NORM
    .filter((p) => !p.includes(' ') && p.length >= 4)
    .map((p) => phoneticSpanish(p))
    .filter(Boolean)
);

const SECULAR_PHRASES_NORM = SECULAR_BLOCKED_PHRASES
  .map((p) => normalizeSpanishText(p))
  .filter(Boolean);
const SECULAR_HARD_TOKENS_NORM = new Set(
  Array.from(SECULAR_HARD_BLOCKED_TOKENS).map((t) => normalizeSpanishText(t)).filter(Boolean)
);
const SECULAR_HARD_PHON_SET = new Set(
  Array.from(SECULAR_HARD_TOKENS_NORM).filter((t) => t.length >= 5).map((t) => phoneticSpanish(t)).filter(Boolean)
);

const CHRISTIAN_VOCABULARY_EXPANDED = Array.from(new Set([
  ...CHRISTIAN_EXPLICIT_TERMS,
  ...CHRISTIAN_WORSHIP_VOCABULARY,
  ...CHRISTIAN_ARTISTS_AND_MINISTRIES.flatMap((a) => normalizeSpanishText(a).split(' ').filter((w) => w.length >= 3))
]));

function containsNormalizedPhrase(haystackNorm, haystackPadded, phraseNorm) {
  if (!haystackNorm || !phraseNorm) return false;
  if (haystackNorm === phraseNorm) return true;
  return haystackPadded.includes(` ${phraseNorm} `);
}

function fuzzySetHit(tokenPhon, targetPhonSet) {
  if (!tokenPhon || tokenPhon.length < 5) return false;
  if (targetPhonSet.has(tokenPhon)) return true;
  for (const cand of targetPhonSet) {
    if (cand[0] !== tokenPhon[0]) continue;
    if (Math.abs(cand.length - tokenPhon.length) > 1) continue;
    if (levenshteinDistance(tokenPhon, cand, 1) === 1) return true;
  }
  return false;
}

/**
 * Analiza una consulta antes de realizar peticiones de red para determinar si
 * pertenece al ámbito cristiano (título, artista, himno o fragmento devocional).
 *
 * @param {string} rawQuery Consulta del usuario
 * @param {object} [options] Opciones adicionales (correctedQuery, localTitleTokens)
 * @returns {{
 *   allowed: boolean,
 *   reason: string,
 *   isExplicitlyChristian: boolean,
 *   christianArtistMatch: boolean,
 *   needsChristianContext: boolean,
 *   score: number
 * }}
 */
function analyzeChristianQuery(rawQuery, options = {}) {
  const combinedNorm = normalizeSpanishText(
    options.correctedQuery && options.correctedQuery !== rawQuery
      ? `${rawQuery} ${options.correctedQuery}`
      : rawQuery
  );
  const rawNorm = normalizeSpanishText(rawQuery);
  const corrNorm = normalizeSpanishText(options.correctedQuery || rawQuery);

  if (!rawNorm) {
    return {
      allowed: false,
      reason: 'empty',
      isExplicitlyChristian: false,
      christianArtistMatch: false,
      needsChristianContext: true,
      score: 0
    };
  }

  const rawPadded = ` ${rawNorm} `;
  const corrPadded = ` ${corrNorm} `;
  const rawTokens = rawNorm.split(' ').filter(Boolean);
  const tokens = Array.from(new Set([
    ...rawTokens,
    ...corrNorm.split(' ').filter(Boolean)
  ]));

  // 1. Verificar si contiene artista, ministerio o título cristiano explícito
  let christianArtistMatch = false;
  for (const artistPhrase of ARTIST_PHRASES_NORM) {
    if (containsNormalizedPhrase(rawNorm, rawPadded, artistPhrase) ||
        containsNormalizedPhrase(corrNorm, corrPadded, artistPhrase)) {
      christianArtistMatch = true;
      break;
    }
  }

  let explicitHits = christianArtistMatch ? 1 : 0;
  let worshipHits = 0;
  let localTitleHits = 0;
  let genreTokensCount = 0;
  let hardSecularBlocked = false;

  const localTitleSet = options.localTitleTokenSet instanceof Set ? options.localTitleTokenSet : null;

  // Evaluar bloqueo secular duro por frases completas
  for (const secPhrase of SECULAR_PHRASES_NORM) {
    if (containsNormalizedPhrase(rawNorm, rawPadded, secPhrase) ||
        containsNormalizedPhrase(corrNorm, corrPadded, secPhrase)) {
      hardSecularBlocked = true;
      break;
    }
  }

  for (const token of tokens) {
    if (SECULAR_HARD_TOKENS_NORM.has(token)) {
      hardSecularBlocked = true;
      break;
    }

    const tokenPhon = phoneticSpanish(token);
    if (tokenPhon && tokenPhon.length >= 6 && SECULAR_HARD_PHON_SET.has(tokenPhon)) {
      hardSecularBlocked = true;
      break;
    }

    if (CONDITIONAL_SECULAR_GENRE_TOKENS.has(token)) {
      genreTokensCount += 1;
    }

    if (EXPLICIT_NORM_SET.has(token) || (tokenPhon && EXPLICIT_PHON_SET.has(tokenPhon))) {
      explicitHits += 1;
      continue;
    }

    if (tokenPhon && ARTIST_PHONETIC_SINGLE_TOKENS.has(tokenPhon)) {
      christianArtistMatch = true;
      explicitHits += 1;
      continue;
    }

    if (WORSHIP_NORM_SET.has(token) || (tokenPhon && WORSHIP_PHON_SET.has(tokenPhon))) {
      worshipHits += 1;
      continue;
    }

    if (tokenPhon && fuzzySetHit(tokenPhon, EXPLICIT_PHON_SET)) {
      explicitHits += 1;
      continue;
    }

    if (tokenPhon && fuzzySetHit(tokenPhon, WORSHIP_PHON_SET)) {
      worshipHits += 1;
      continue;
    }

    if (
      localTitleSet &&
      token.length >= 4 &&
      !SPANISH_STOPWORDS.has(token) &&
      !GENERIC_SPANISH_COMMON_WORDS.has(token) &&
      (localTitleSet.has(token) || (tokenPhon && localTitleSet.has(tokenPhon)))
    ) {
      localTitleHits += 1;
    }
  }

  if (hardSecularBlocked) {
    return {
      allowed: false,
      reason: 'secular_blocked',
      isExplicitlyChristian: false,
      christianArtistMatch: false,
      needsChristianContext: true,
      score: -10
    };
  }

  // Géneros musicales seculares (ej. "cumbia", "salsa", "rock") solo se permiten con marcador cristiano explícito
  if (genreTokensCount > 0 && explicitHits === 0) {
    return {
      allowed: false,
      reason: 'secular_genre_without_christian_context',
      isExplicitlyChristian: false,
      christianArtistMatch: false,
      needsChristianContext: true,
      score: -5
    };
  }

  const meaningfulRawTokens = rawTokens.filter(
    (t) => t.length >= 3 && !SPANISH_STOPWORDS.has(t) && !GENERIC_SPANISH_COMMON_WORDS.has(t)
  );
  const totalSignal = explicitHits * 3 + worshipHits * 2 + localTitleHits * 2;
  const isExplicitlyChristian = explicitHits > 0 || christianArtistMatch;

  // Si todos los tokens significativos son desconocidos sin relación cristiana/devocional -> NO consultar Internet
  if (totalSignal === 0) {
    return {
      allowed: false,
      reason: 'non_christian',
      isExplicitlyChristian: false,
      christianArtistMatch: false,
      needsChristianContext: true,
      score: 0
    };
  }

  // Protección contra consultas largas con ruido no cristiano mayoritario y una sola palabra ambigua
  if (!isExplicitlyChristian && meaningfulRawTokens.length >= 3 && worshipHits + localTitleHits === 0) {
    return {
      allowed: false,
      reason: 'non_christian',
      isExplicitlyChristian: false,
      christianArtistMatch: false,
      needsChristianContext: true,
      score: 0
    };
  }

  const needsChristianContext = !isExplicitlyChristian && (
    meaningfulRawTokens.length <= 2 || combinedNorm.length <= 18
  );

  return {
    allowed: true,
    reason: isExplicitlyChristian ? 'explicit_christian' : 'christian_worship_match',
    isExplicitlyChristian,
    christianArtistMatch,
    needsChristianContext,
    score: totalSignal
  };
}

/**
 * Puntúa candidatos descubiertos (título + artista) antes de hidratar letras para dar prioridad
 * a cantos y ministerios cristianos sobre homónimos seculares.
 */
function scoreCandidateChristianAffinity(cand) {
  const titleNorm = normalizeSpanishText(cand?.cleanTitle || cand?.title || '');
  const artistNorm = normalizeSpanishText(cand?.artist || '');
  const joined = `${titleNorm} ${artistNorm}`.trim();
  if (!joined) return 0;

  const joinedPadded = ` ${joined} `;
  for (const secPhrase of SECULAR_PHRASES_NORM) {
    if (containsNormalizedPhrase(joined, joinedPadded, secPhrase)) return -100;
  }

  const tokens = joined.split(' ').filter(Boolean);
  for (const t of tokens) {
    if (SECULAR_HARD_TOKENS_NORM.has(t)) return -100;
  }

  let score = 0;
  for (const artistPhrase of ARTIST_PHRASES_NORM) {
    if (containsNormalizedPhrase(joined, joinedPadded, artistPhrase)) {
      score += 25;
      break;
    }
  }

  for (const t of tokens) {
    const phon = phoneticSpanish(t);
    if (EXPLICIT_NORM_SET.has(t) || (phon && EXPLICIT_PHON_SET.has(phon))) {
      score += 10;
    } else if (WORSHIP_NORM_SET.has(t) || (phon && WORSHIP_PHON_SET.has(phon))) {
      score += 3;
    }
  }

  return score;
}

/**
 * Verifica sobre la canción ya hidratada (título + artista + álbum + letra completa)
 * que realmente pertenezca al catálogo cristiano y descarta filtraciones seculares.
 */
function isVerifiedChristianSong(item) {
  if (!item?.title || !item?.lyrics) return false;

  const titleNorm = normalizeSpanishText(item.title);
  const artistNorm = normalizeSpanishText(item.artist || '');
  const albumNorm = normalizeSpanishText(item.album || '');
  const lyricsNorm = normalizeSpanishText(item.lyrics);
  const metaNorm = `${titleNorm} ${artistNorm} ${albumNorm}`.trim();
  const metaPadded = ` ${metaNorm} `;
  const fullNorm = `${metaNorm} ${lyricsNorm}`.trim();
  const fullPadded = ` ${fullNorm} `;

  // 1. Bloqueo estricto de artistas o frases seculares en título/artista
  for (const secPhrase of SECULAR_PHRASES_NORM) {
    if (containsNormalizedPhrase(metaNorm, metaPadded, secPhrase)) {
      return false;
    }
  }

  const metaTokens = metaNorm.split(' ').filter(Boolean);
  for (const t of metaTokens) {
    if (SECULAR_HARD_TOKENS_NORM.has(t)) {
      return false;
    }
  }

  // 2. Red flags explícitas en letra completa (vulgaridad, alcohol, discoteca, mambo, baile secular)
  const lyricsTokens = lyricsNorm.split(' ').filter(Boolean);
  let redFlagCount = 0;
  for (const t of lyricsTokens) {
    if (SECULAR_LYRIC_RED_FLAGS.has(t)) {
      redFlagCount += 1;
    }
  }

  // 3. Evidencia positiva cristiana (artista, álbum, título o letra devocional explícita)
  let artistVerified = false;
  for (const artistPhrase of ARTIST_PHRASES_NORM) {
    if (containsNormalizedPhrase(metaNorm, metaPadded, artistPhrase)) {
      artistVerified = true;
      break;
    }
  }

  let explicitCount = 0;
  const fullTokens = Array.from(new Set(fullNorm.split(' ').filter(Boolean)));
  for (const t of fullTokens) {
    // Evitar falso positivo geográfico/secular de "santa" ("Santa Fe", "Santa Marta") salvo "Espíritu Santo" / "Santa Biblia" / "Santidad"
    if (t === 'santa') continue;
    const phon = phoneticSpanish(t);
    if (EXPLICIT_NORM_SET.has(t) || (phon && EXPLICIT_PHON_SET.has(phon))) {
      explicitCount += 1;
    }
  }

  if (redFlagCount >= 1 && explicitCount < 2 && !artistVerified) {
    return false;
  }

  if (artistVerified || explicitCount >= 1) {
    return true;
  }

  // Fragmentos devocionales auténticos sin palabra "Dios" literal en el estribillo
  // (ej. "Algo está cayendo aquí / Que demuestra mi pasión / Mis manos levantaré")
  const DEVOTIONAL_PHRASES = [
    'mis manos levantare', 'algo esta cayendo aqui', 'aqui esta cayendo',
    'digno de gloria', 'de gloria en gloria', 'demuestra mi pasion',
    'te vemos mover', 'no hay nadie como tu', 'cambia mi corazon',
    'en tu presencia', 'a tus pies', 'way maker', 'tu fidelidad',
    'cuan grande es', 'fuego de dios', 'espiritu de dios', 'llename de ti'
  ];
  for (const phrase of DEVOTIONAL_PHRASES) {
    if (containsNormalizedPhrase(fullNorm, fullPadded, phrase)) {
      return true;
    }
  }

  return false;
}

module.exports = {
  CHRISTIAN_VOCABULARY_EXPANDED,
  analyzeChristianQuery,
  scoreCandidateChristianAffinity,
  isVerifiedChristianSong
};
