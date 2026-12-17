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

const CHRISTIAN_FAMOUS_TITLES_AND_FRAGMENTS = [
  'no hay lugar mas alto', 'tu estas aqui', 'al estar aqui', 'que seria de mi',
  'razon de vivir', 'aqui estas', 'te vemos mover', 'me dice que me ama',
  'la nina de tus ojos', 'como la brisa', 'el es el rey', 'grande y fuerte',
  'tal como soy', 'supe que me amabas', 'quiero enamorarme mas de ti',
  'cuan bello es el senor', 'todo se lo debo a el', 'me robaste el corazon',
  'que seas mi universo', 'mi universo', 'eres mi respirar', 'eres todopoderoso',
  'dame tus ojos', 'perfume a tus pies', 'si tu presencia conmigo no va',
  'no puedo parar de alabarte', 'hay una fuente en mi', 'una mirada de fe',
  'en el altar de dios', 'yo siento gozo en mi alma', 'nadie como tu',
  'no hay otro nombre', 'solo tu eres santo', 'soy nueva criatura',
  'algo esta cayendo aqui', 'demuestra mi pasion', 'mis manos levantare',
  'digno de gloria', 'de gloria en gloria', 'tu fidelidad', 'cuan grande es el',
  'sumergeme', 'renuevame', 'remolineando', 'el poderoso de israel',
  'en los montes en los valles', 'ven espiritu ven', 'hay una uncion',
  'sentado en su trono', 'el senor es mi pastor', 'al que esta sentado en el trono',
  'santo por siempre', 'jesus mi fiel amigo', 'cansado del camino',
  'sediento de ti', 'te dare lo mejor', 'quiero conocerte', 'hay libertad',
  'en tu presencia', 'a tus pies', 'cambia mi corazon', 'abre los cielos',
  'abre mis ojos', 'te vengo a decir', 'yo navegare', 'eres mi protector',
  'cadenas se rompen', 'rompe las cadenas', 'la bondad de dios',
  'gracia sublime', 'dios de pactos', 'dios imparable', 'dios incomparable',
  'hermoso eres', 'levantare mis manos', 'el espiritu de dios esta en este lugar',
  'el espiritu de dios esta en este lugar',
  'cuando pienso en tu amor', 'vencere', 'way maker', 'holy forever',
  'porque me amaste tanto', 'por que me amaste tanto', 'si yo no lo merezco',
  'con cuerdas de amor', 'me abrazaste cuando mas lo necesitaba',
  'aunque la higuera no florezca', 'cuerdas de amor', 'por que me amaste'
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
  'miguel cassina', 'jose luis reyes', 'daniel calveti', 'coalo zamorano',
  'john eli', 'jonh eli', 'yamilka', 'samu robles', 'isaac la voz',
  'karina moreno', 'jacobo reynoso', 'wayner rodriguez', 'jjared worship',
  'nuevo pacto san salvador', 'enoc parra', 'wilson camey', 'mike fabiel',
  'martin valverde', 'hermana glenda', 'athenas', 'majo solis', 'erick porta',
  'conquistando fronteras', 'esperanza de vida', 'su presencia', 'vino nuevo',
  'casa de adoracion', 'fuego liquido', 'kairoi', 'aline barros',
  'gabriela rocha', 'fernandinho', 'lecrae', 'tobymac', 'mercyme',
  'hillsong', 'hillsong worship', 'hillsong united', 'hillsong young free',
  'elevation worship', 'elevation espanol', 'bethel music', 'maverick city',
  'upperroom', 'planetshakers', 'kari jobe', 'phil wickham', 'chris tomlin',
  'lauren daigle', 'casting crowns', 'gateway worship', 'jesus culture',
  'michael w smith', 'matt redman', 'stuart townend', 'keith getty',
  'fanny crosby', 'charles wesley', 'horatio spafford', 'john newton',
  'brooklyn tabernacle', 'brandon lake', 'cece winans', 'tasha cobbs',
  'kirk franklin', 'israel houghton', 'sinach', 'gracia soberana',
  'sovereign grace', 'monte de sion', 'casa de dios', 'fuego de dios', 'way maker'
];

const CHRISTIAN_WORSHIP_VOCABULARY = [
  'abrazame', 'abrazaste', 'abreme', 'abres', 'abierto', 'abiertos', 'acercarme', 'acercaste', 'aceite',
  'adorador', 'adoradores', 'adorarte', 'aguilas', 'alas', 'alba', 'alabanza',
  'alabanzas', 'alabaremos', 'alabarte', 'alabastro', 'alegria', 'alfarero',
  'alianza', 'aliento', 'alma', 'alto', 'altura', 'alzar', 'alzo', 'ama',
  'amabas', 'amado', 'amarte', 'amaste', 'amparo', 'angeles', 'anhelo', 'arcangel',
  'arrodillo', 'ataste', 'baluarte', 'barca', 'barro', 'bendecirte', 'bienvenido',
  'bodas', 'bondad', 'brisa', 'buscarte', 'cadenas', 'cambia', 'cambiame',
  'caminar', 'camino', 'cancion', 'cansado', 'cantan', 'cantare', 'cantaremos',
  'cantarte', 'canto', 'castillo', 'cayendo', 'cayeron', 'cielo', 'cielos',
  'clama', 'claman', 'clamo', 'clemencia', 'collados', 'compasion', 'compasivo',
  'confianza', 'confio', 'conocerte', 'conmigo', 'consejero', 'consolador',
  'corazon', 'corona', 'corrientes', 'cosecha', 'creacion', 'creador', 'creo', 'cuan',
  'cuan grande', 'cuerdas', 'danza', 'danzar', 'debo', 'dejaste', 'derrama', 'descanso',
  'desciende', 'desierto', 'despertar', 'despiertanos', 'digna', 'dignidad', 'digno',
  'dulce', 'ejercito', 'elegiste', 'entono', 'entrega', 'entregaste', 'entrego', 'entronado', 'enviame',
  'envianos', 'escondite', 'escucha', 'escudo', 'escritura', 'esperanza',
  'espero', 'espinas', 'esposo', 'estrellas', 'eterna', 'eternamente',
  'eternidad', 'eterno', 'exaltaremos', 'exaltarte', 'fe', 'fidelidad', 'fiel', 'florezca',
  'fortaleceme', 'fortaleza', 'fuego', 'fuente', 'fuerte', 'fruto', 'generacion',
  'gigante', 'gigantes', 'gimo', 'gobierna', 'gozo', 'gracia', 'grande',
  'grandioso', 'gratitud', 'guerrero', 'guiame', 'habita', 'hermoso',
  'hermosura', 'higuera', 'hijo', 'hijos', 'holocausto', 'honda', 'honra', 'humildad',
  'humillarme', 'humillo', 'imparable', 'incienso', 'incomparable', 'infinito',
  'inmortal', 'intimidad', 'jamas', 'juez', 'justicia', 'lampara', 'latido',
  'lavame', 'leal', 'leon', 'levantame', 'levantar', 'levantare', 'levantaremos',
  'levantaste', 'levante', 'levanto', 'liberta', 'libertad', 'libertador',
  'libre', 'limpia', 'limpiame', 'llename', 'llena', 'llenarme', 'llevaste',
  'lluvia', 'lugar', 'luz', 'madrugada', 'maestro', 'majestuoso', 'manana',
  'manantial', 'manera', 'manos', 'manto', 'mar', 'maravilla', 'maravillas',
  'maravilloso', 'merecerlo', 'merezco', 'milagro', 'milagros', 'milagroso', 'mirada', 'mirar',
  'mirarte', 'misericordia', 'misericordioso', 'monte', 'montes', 'mora',
  'morada', 'mover', 'moverse', 'moverte', 'mueve', 'muevete', 'murallas',
  'muro', 'muros', 'naciones', 'necesitaba', 'necesito', 'nina', 'nombre', 'novia', 'novio',
  'nubes', 'nueva', 'nuevas', 'nuevo', 'nunca', 'obediencia', 'oceanos',
  'oceans', 'odres', 'ofrenda', 'ojos', 'olivo', 'oveja', 'pacto', 'padre',
  'palabra', 'paloma', 'palomas', 'pan', 'parar', 'paraiso', 'pasion',
  'pastor', 'paz', 'pecado', 'pecador', 'pena', 'perdona', 'perdoname', 'perdonaste',
  'perdon', 'perfume', 'piadoso', 'piedra', 'pies', 'poder', 'poderoso',
  'postrado', 'postrarme', 'precioso', 'presencia', 'primicia', 'principio',
  'principe', 'prodigio', 'profecia', 'profetico', 'promesa', 'promesas',
  'pronto', 'proposito', 'protector', 'pueblo', 'puerta', 'purifica', 'quiero',
  'razon', 'rebano', 'refugio', 'reina', 'reinas', 'reino', 'rendicion',
  'rendido', 'rendirme', 'renueva', 'renuevame', 'reposo', 'rescataste',
  'respira', 'respirar', 'respiro', 'restaura', 'restaurame', 'rey', 'reyes',
  'rindo', 'rio', 'roca', 'rodillas', 'rompe', 'rompen', 'rompiste', 'rostro',
  'sacrificio', 'salud', 'salvaste', 'salvas', 'sanador', 'sana', 'saname', 'sanaste', 'sanidad',
  'secas', 'secreto', 'sediento', 'seguir', 'seguire', 'seguirte', 'semilla',
  'senda', 'sentir', 'sentirte', 'separara', 'serafines', 'seria', 'servirte', 'siervo',
  'siempre', 'sin ti', 'sobrenatural', 'sol', 'sombra', 'sopla', 'sostienes',
  'sostieneme', 'subiendo', 'sublime', 'suena', 'sumergeme', 'suspiro',
  'tempestad', 'tempestades', 'ternura', 'testimonio', 'tierra', 'toca',
  'tocame', 'tocarte', 'toma', 'tormenta', 'torrente', 'transforma',
  'transformame', 'triunfo', 'trompeta', 'tumba', 'universo', 'vacia',
  'valentia', 'valles', 'valor', 'vasija', 'vencedor', 'vencer', 'vencere',
  'venceremos', 'venciste', 'verbo', 'verdad', 'vereda', 'verte', 'vestido',
  'victoria', 'vida', 'viene', 'viento', 'vigor', 'vino', 'virgenes', 'visita',
  'visitame', 'vives', 'vivir', 'vivo', 'volvera', 'voz', 'yugo', 'zarza'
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

const FAMOUS_PHRASES_NORM = CHRISTIAN_FAMOUS_TITLES_AND_FRAGMENTS
  .map((f) => normalizeSpanishText(f))
  .filter(Boolean);

const CHRISTIAN_VOCABULARY_EXPANDED = Array.from(new Set([
  ...CHRISTIAN_EXPLICIT_TERMS,
  ...CHRISTIAN_WORSHIP_VOCABULARY,
  ...CHRISTIAN_ARTISTS_AND_MINISTRIES.flatMap((a) => normalizeSpanishText(a).split(' ').filter((w) => w.length >= 3)),
  ...FAMOUS_PHRASES_NORM.flatMap((f) => f.split(' ').filter((w) => w.length >= 4 && !GENERIC_SPANISH_COMMON_WORDS.has(w)))
]));

/**
 * Limpia muletillas conversacionales cuando el usuario describe un canto por memoria
 * ("la que dice...", "como se llama el coro que dice...", "parte que dice...")
 * para dejar únicamente el fragmento de letra o nombre real.
 */
function stripConversationalLyricPrefix(rawQuery) {
  const original = String(rawQuery || '').trim();
  if (!original) return '';
  const stripped = original
    .replace(/^(?:como\s+se\s+llama\s+(?:el\s+coro|el\s+corito|la\s+alabanza|el\s+canto|la\s+cancion|la\s+canci[oó]n)?\s*(?:que\s+dice)?\s*)/i, '')
    .replace(/^(?:no\s+(?:me\s+)?se\s+el\s+(?:nombre|titulo|t[ií]tulo)\s+(?:pero\s+)?(?:dice|es)?\s*)/i, '')
    .replace(/^(?:(?:el\s+coro|el\s+corito|la\s+alabanza|el\s+canto|la\s+cancion|la\s+canci[oó]n|la\s+parte|la|el)\s+que\s+dice\s+)/i, '')
    .replace(/^(?:(?:la\s+)?parte\s+(?:donde|que)\s+dice\s+)/i, '')
    .replace(/^(?:(?:donde|que)\s+dice\s+|dice\s+as[ií]\s*:?\s*)/i, '')
    .trim();
  return stripped.length >= 3 ? stripped : original;
}

/**
 * Normaliza terminaciones verbales españolas con pronombres enclíticos (-te, -me, -se, -nos)
 * y futuros devocionales ("alabarte" -> "alabar", "exaltarte" -> "exaltar") para reconocer
 * fragmentos de letra amplios.
 */
function expandSpanishWorshipStemCandidates(token) {
  const t = normalizeSpanishText(token);
  if (!t || t.length < 5) return [];
  const stems = [];
  const strippedClitic = t.replace(/(?:me|te|se|nos|le|les|lo|la)$/, '');
  if (strippedClitic.length >= 4 && strippedClitic !== t) {
    stems.push(strippedClitic);
    if (/(?:ar|er|ir)$/.test(strippedClitic)) {
      stems.push(`${strippedClitic}e`);
    }
  }
  const infFromFuture = t.replace(/(?:are|aremos|aran|ere|eremos|eran|ire|iremos|iran)$/, (sfx) => {
    if (sfx.startsWith('a')) return 'ar';
    if (sfx.startsWith('e')) return 'er';
    return 'ir';
  });
  if (infFromFuture.length >= 4 && infFromFuture !== t) {
    stems.push(infFromFuture);
  }
  const pastVerbStem = t.replace(/(?:aste|iste)$/, (sfx) => (sfx === 'aste' ? 'ar' : 'ir'));
  if (pastVerbStem.length >= 4 && pastVerbStem !== t) {
    stems.push(pastVerbStem);
    stems.push(pastVerbStem.slice(0, -1));
  }
  return stems;
}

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
  const cleanedInput = stripConversationalLyricPrefix(rawQuery);
  const combinedNorm = normalizeSpanishText(
    options.correctedQuery && options.correctedQuery !== cleanedInput
      ? `${cleanedInput} ${options.correctedQuery}`
      : cleanedInput
  );
  const rawNorm = normalizeSpanishText(cleanedInput);
  const corrNorm = normalizeSpanishText(options.correctedQuery || cleanedInput);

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

  // 1. Verificar si contiene artista, ministerio o frase/título cristiano conocido
  let christianArtistMatch = false;
  for (const artistPhrase of ARTIST_PHRASES_NORM) {
    if (containsNormalizedPhrase(rawNorm, rawPadded, artistPhrase) ||
      containsNormalizedPhrase(corrNorm, corrPadded, artistPhrase)) {
      christianArtistMatch = true;
      break;
    }
  }

  let famousFragmentMatch = false;
  for (const famousPhrase of FAMOUS_PHRASES_NORM) {
    if (containsNormalizedPhrase(rawNorm, rawPadded, famousPhrase) ||
      containsNormalizedPhrase(corrNorm, corrPadded, famousPhrase)) {
      famousFragmentMatch = true;
      break;
    }
  }

  let explicitHits = christianArtistMatch ? 1 : 0;
  let worshipHits = famousFragmentMatch ? 2 : 0;
  let localTitleHits = 0;
  let genreTokensCount = 0;
  let hardSecularBlocked = false;

  const localTitleSet = options.localTitleTokenSet instanceof Set ? options.localTitleTokenSet : null;
  const localLyricSet = options.localLyricTokenSet instanceof Set ? options.localLyricTokenSet : null;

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

    // Raíces verbales devocionales con pronombres enclíticos ("alabarte" -> "alabar", "llename" -> "llena")
    const stemCandidates = expandSpanishWorshipStemCandidates(token);
    if (stemCandidates.some((st) => EXPLICIT_NORM_SET.has(st) || EXPLICIT_PHON_SET.has(phoneticSpanish(st)))) {
      explicitHits += 1;
      continue;
    }
    if (stemCandidates.some((st) => WORSHIP_NORM_SET.has(st) || WORSHIP_PHON_SET.has(phoneticSpanish(st)))) {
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
      continue;
    }

    if (
      localLyricSet &&
      token.length >= 5 &&
      !SPANISH_STOPWORDS.has(token) &&
      !GENERIC_SPANISH_COMMON_WORDS.has(token) &&
      (localLyricSet.has(token) || (tokenPhon && localLyricSet.has(tokenPhon)))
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
const NON_LATIN_SCRIPT_REGEX = /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
const NON_SPANISH_LATIN_DIACRITICS_REGEX = /[ãõçêôàâîûèìòäöß]/i;
const PORTUGUESE_TITLE_DIACRITICS_REGEX = /[ãõçêô]/i;
const SPANISH_ACCENT_REGEX = /[áéíóúüñ¡¿]/gi;

const FOREIGN_VERSION_TITLE_REGEX = /\b(?:english version|version en ingles|version ingles|versao(?:\s+em)?\s+portugues|portuguese version|french version|version francaise|deutsche version|italian version|ao vivo|acoustic version)\b/;

const PORTUGUESE_EXCLUSIVE_TOKENS = new Set([
  'nao', 'voce', 'voces', 'entao', 'coracao', 'cancao', 'bencao', 'graca',
  'louvor', 'louvores', 'louvar', 'irmao', 'irmaos', 'irma', 'tambem',
  'ainda', 'tudo', 'meu', 'meus', 'teu', 'teus', 'seu', 'seus', 'nosso',
  'nossos', 'nossa', 'nossas', 'senhor', 'deus', 'ceu', 'ceus', 'muito',
  'muitos', 'muita', 'muitas', 'estou', 'vem', 'quero', 'posso', 'somente',
  'fazer', 'faz', 'minha', 'minhas', 'eles', 'elas', 'comigo', 'pra', 'pro',
  'pela', 'pelas', 'pelos', 'sempre', 'onde', 'ninguem', 'alguem', 'quem',
  'assim', 'agora', 'hoje', 'amanha', 'ontem', 'sao', 'teus', 'minha', 'teu'
]);

const FRENCH_EXCLUSIVE_TOKENS = new Set([
  'dieu', 'seigneur', 'louange', 'toujours', 'jamais', 'pourquoi',
  'avec', 'dans', 'nous', 'vous', 'suis', 'etre', 'notre', 'votre'
]);

const ITALIAN_EXCLUSIVE_TOKENS = new Set([
  'signore', 'grazia', 'lode', 'cuore', 'perche', 'oggi',
  'abbiamo', 'nostro', 'vostro'
]);

const GERMAN_EXCLUSIVE_TOKENS = new Set([
  'herr', 'gott', 'danke', 'heilig', 'liebe', 'immer',
  'nicht', 'mein', 'dein', 'unser', 'wir', 'und', 'ich'
]);

const SPANISH_LYRIC_TOKENS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al',
  'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hasta', 'desde',
  'hacia', 'y', 'pero', 'sino', 'porque', 'que', 'quien', 'como', 'cuando',
  'donde', 'cual', 'cuanto', 'si', 'yo', 'tu', 'usted', 'nosotros', 'ellos',
  'ellas', 'mi', 'mis', 'tus', 'su', 'sus', 'nuestro', 'nuestra', 'nuestros',
  'nuestras', 'te', 'se', 'nos', 'os', 'le', 'les', 'lo', 'este', 'esta',
  'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'aquel', 'aquella', 'todo',
  'toda', 'todos', 'todas', 'nada', 'nadie', 'algo', 'alguien', 'siempre',
  'nunca', 'jamas', 'hoy', 'ahora', 'aqui', 'alli', 'alla', 'mas', 'muy',
  'tan', 'tanto', 'tanta', 'es', 'son', 'soy', 'eres', 'somos', 'era', 'fue',
  'fui', 'sera', 'ser', 'estan', 'estoy', 'estas', 'estamos', 'hay', 'tengo',
  'tienes', 'tiene', 'tenemos', 'tienen', 'quiero', 'quieres', 'quiere',
  'puedo', 'puedes', 'puede', 'amo', 'amas', 'ama', 'amaste', 'adoro',
  'adoras', 'adora', 'adorare', 'vemos', 'mover', 'mereces', 'merezco',
  'dios', 'senor', 'cristo', 'espiritu', 'gloria', 'gracia', 'amor', 'vida',
  'rey', 'cielo', 'cielos', 'tierra', 'corazon', 'alma', 'manos', 'nombre',
  'santo', 'santa', 'eterno', 'eterna', 'fiel', 'digno', 'digna', 'fuego',
  'poder', 'luz', 'camino', 'verdad', 'alabanza', 'alabar', 'cantar', 'canto',
  'cantare', 'exaltar', 'exaltare', 'bendito', 'aleluya'
]);

const ENGLISH_LYRIC_TOKENS = new Set([
  'the', 'and', 'you', 'your', 'yours', 'youre', 'youve', 'youll', 'youd',
  'my', 'mine', 'im', 'ive', 'ill', 'id', 'we', 'our', 'ours', 'us', 'weve',
  'he', 'his', 'him', 'hes', 'she', 'her', 'hers', 'shes', 'they', 'their',
  'them', 'theyre', 'this', 'that', 'thats', 'these', 'those', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'am', 'have', 'has', 'had', 'do',
  'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may',
  'might', 'must', 'not', 'dont', 'doesnt', 'didnt', 'cant', 'wont', 'isnt',
  'arent', 'with', 'from', 'for', 'of', 'at', 'by', 'into', 'onto', 'upon',
  'out', 'off', 'up', 'down', 'all', 'every', 'each', 'when', 'where', 'what',
  'which', 'who', 'whom', 'whose', 'how', 'why', 'because', 'here', 'there',
  'always', 'never', 'forever', 'forevermore', 'now', 'then', 'just', 'only',
  'even', 'though', 'lord', 'god', 'christ', 'praise', 'worship', 'heart',
  'love', 'life', 'grace', 'spirit', 'heaven', 'holy', 'savior', 'saviour',
  'king', 'worthy', 'name', 'light', 'fire', 'way', 'maker', 'miracle',
  'worker', 'promise', 'keeper', 'darkness', 'oceans', 'feet', 'faith',
  'fail', 'beneath', 'waves', 'call', 'sovereign', 'almighty', 'throne',
  'glory', 'blessed', 'cross', 'blood', 'mercy', 'soul', 'hands', 'sing',
  'singing', 'higher', 'greater', 'stronger', 'hallelujah', 'its', 'oh'
]);

function tokenizePlainWords(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .match(/[a-z]{2,}/g) || [];
}

function isSpanishWorshipText(item) {
  const rawTitle = String(item?.title || '');
  const rawLyrics = String(item?.lyrics || '');
  if (!rawLyrics.trim()) return false;

  if (NON_LATIN_SCRIPT_REGEX.test(rawTitle) || NON_LATIN_SCRIPT_REGEX.test(rawLyrics)) {
    return false;
  }

  if (
    PORTUGUESE_TITLE_DIACRITICS_REGEX.test(rawTitle)
    || NON_SPANISH_LATIN_DIACRITICS_REGEX.test(rawLyrics)
  ) {
    return false;
  }

  const titleNorm = rawTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (FOREIGN_VERSION_TITLE_REGEX.test(titleNorm)) {
    return false;
  }

  const titleTokens = tokenizePlainWords(rawTitle);
  for (const tok of titleTokens) {
    if (PORTUGUESE_EXCLUSIVE_TOKENS.has(tok)) {
      return false;
    }
  }

  const lyricTokens = tokenizePlainWords(rawLyrics);
  let ptHits = 0;
  let frHits = 0;
  let itHits = 0;
  let deHits = 0;
  let spanishHits = 0;
  let englishHits = 0;

  for (const tok of lyricTokens) {
    if (PORTUGUESE_EXCLUSIVE_TOKENS.has(tok)) ptHits += 1;
    if (FRENCH_EXCLUSIVE_TOKENS.has(tok)) frHits += 1;
    if (ITALIAN_EXCLUSIVE_TOKENS.has(tok)) itHits += 1;
    if (GERMAN_EXCLUSIVE_TOKENS.has(tok)) deHits += 1;
    if (SPANISH_LYRIC_TOKENS.has(tok)) spanishHits += 1;
    if (ENGLISH_LYRIC_TOKENS.has(tok)) englishHits += 1;
  }

  if (ptHits >= 2 || frHits >= 2 || itHits >= 2 || deHits >= 2) {
    return false;
  }

  const accentMatches = rawLyrics.match(SPANISH_ACCENT_REGEX);
  const accentBonus = accentMatches ? Math.min(5, accentMatches.length) : 0;
  const effectiveSpanishHits = spanishHits + accentBonus;

  return effectiveSpanishHits >= 2 && effectiveSpanishHits >= englishHits * 1.5;
}

function isVerifiedChristianSong(item) {
  if (!item?.title || !item?.lyrics) return false;
  if (!isSpanishWorshipText(item)) return false;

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

  if (artistVerified || explicitCount >= 1 || (item.isGospelGenre && redFlagCount === 0)) {
    return true;
  }

  // Fragmentos devocionales inequívocos para verificar canciones cuando no mencionan "Dios" literal
  const STRICT_DEVOTIONAL_VERIFICATION_PHRASES = [
    'no hay lugar mas alto', 'algo esta cayendo aqui', 'demuestra mi pasion',
    'mis manos levantare', 'digno de gloria', 'de gloria en gloria',
    'cuan grande es', 'tu fidelidad', 'no hay nadie como tu',
    'cambia mi corazon', 'perfume a tus pies', 'te vemos mover', 'way maker',
    'el poderoso de israel', 'la nina de tus ojos', 'supe que me amabas',
    'razon de vivir', 'fuego de dios', 'espiritu de dios', 'llename de ti',
    'dame tus ojos', 'me robaste el corazon', 'eres mi respirar',
    'el es el rey', 'que seria de mi', 'en los montes en los valles',
    'al que esta sentado en el trono', 'el senor es mi pastor',
    'en el altar de dios', 'hay una fuente en mi', 'una mirada de fe',
    'yo siento gozo en mi alma', 'si tu presencia conmigo no va',
    'no puedo parar de alabarte', 'cuan bello es el senor',
    'porque me amaste tanto', 'por que me amaste tanto', 'si yo no lo merezco',
    'con cuerdas de amor', 'me abrazaste cuando mas lo necesitaba',
    'aunque la higuera no florezca'
  ];
  for (const phrase of STRICT_DEVOTIONAL_VERIFICATION_PHRASES) {
    if (containsNormalizedPhrase(fullNorm, fullPadded, phrase)) {
      return true;
    }
  }

  return false;
}

module.exports = {
  CHRISTIAN_VOCABULARY_EXPANDED,
  stripConversationalLyricPrefix,
  analyzeChristianQuery,
  scoreCandidateChristianAffinity,
  isSpanishWorshipText,
  isVerifiedChristianSong
};
