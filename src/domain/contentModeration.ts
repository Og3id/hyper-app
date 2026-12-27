/**
 * Pure, deterministic online content moderation engine (IT + EN).
 * Validates usernames, display names, bios, post captions/titles, comments, and
 * public workout titles/notes before online publication.
 *
 * Uses anti-evasion normalization (diacritics, leetspeak on non-numeric tokens,
 * repeated-letter collapsing, internal separator collapsing) combined with
 * word-boundary matching and an explicit allowlist to prevent false positives on
 * normal Italian/English fitness text.
 */

export type ModerationContext =
  | 'display_name'
  | 'username'
  | 'bio'
  | 'post_caption'
  | 'post_title'
  | 'comment'
  | 'session_title'
  | 'session_notes';

export type ModerationReason =
  | 'profanity'
  | 'hate_speech'
  | 'explicit'
  | 'spam_link'
  | 'reserved_username';

export interface ModerationResult {
  readonly ok: boolean;
  readonly reason?: ModerationReason;
  readonly message?: string;
}

const MESSAGES: Record<ModerationReason, string> = {
  profanity:
    'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.',
  hate_speech:
    'Il testo contiene linguaggio offensivo o discriminatorio non consentito online.',
  explicit:
    'Il testo contiene contenuti espliciti non consentiti online.',
  spam_link:
    'Link esterni o messaggi ripetitivi non sono consentiti online.',
  reserved_username: 'Questo username è riservato o non consentito.',
};

const RESERVED_USERNAMES = new Set<string>([
  'admin',
  'administrator',
  'amministratore',
  'hyper',
  'hyperapp',
  'hyperofficial',
  'hyperteam',
  'teamhyper',
  'support',
  'supporto',
  'helpdesk',
  'moderatore',
  'moderator',
  'mod',
  'staff',
  'official',
  'ufficiale',
  'root',
  'system',
  'sistema',
  'security',
  'sicurezza',
  'founder',
  'owner',
  'team',
]);

// Safe Italian/English words & compounds that must never trigger false positives
const ALLOWLIST_PHRASES: readonly RegExp[] = [
  /\bculo[\s-]*di[\s-]*sacco\b/gi,
  /\bcul[\s-]*de[\s-]*sac\b/gi,
];

const ALLOWLIST_WORDS = new Set<string>([
  'assistenza',
  'assistito',
  'assistiti',
  'assistita',
  'assistite',
  'assistere',
  'classico',
  'classica',
  'classici',
  'classiche',
  'classifica',
  'classifiche',
  'classe',
  'analisi',
  'analitico',
  'analitica',
  'analizzare',
  'passione',
  'appassionato',
  'appassionata',
  'passaggio',
  'passare',
  'passato',
  'passo',
  'scasso',
  'cassetto',
  'cassetta',
  'cassa',
  'spalle',
  'spalla',
  'muscolo',
  'muscoli',
  'muscolare',
  'muscolatura',
  'calcolo',
  'circolo',
  'veicolo',
  'articolo',
  'pericolo',
  'ostacolo',
  'spettacolo',
  'fascicolo',
  'reticolo',
  'accumulo',
  'stimolo',
  'titolo',
  'capitolo',
  'massa',
  'massimale',
  'massimali',
  'grasso',
  'basso',
  'bassa',
  'tasso',
  'lasso',
  'sasso',
  'assess',
  'assessment',
  'asset',
  'assign',
  'assist',
  'assistant',
  'assume',
  'class',
  'classic',
  'glass',
  'grass',
  'brass',
  'mass',
  'pass',
  'bass',
  'passion',
  'compass',
  'embassy',
  'harass',
  'dumbbell',
  'barbell',
  'kettlebell',
  'hello',
  'shell',
  'cocktail',
  'document',
  'cumulative',
  'therapist',
  'snicker',
  'bigger',
  'trigger',
  'digger',
  'nigeria',
  'niger',
  'montenegro',
  'negromante',
  'scunthorpe',
  'assassin',
]);

// Hate speech & discriminatory slurs (IT + EN)
const HATE_SPEECH_WORDS: readonly string[] = [
  'negro',
  'negri',
  'negra',
  'negroni', // Note: wait, avoid drink name? Let's keep slurs unambiguous!
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'frocio',
  'froci',
  'frocione',
  'ricchione',
  'ricchioni',
  'finocchio',
  'faggot',
  'faggots',
  'fag',
  'fags',
  'dyke',
  'kike',
  'spic',
  'chink',
  'wetback',
  'mongoloide',
  'handicappato',
  'ritardato',
  'ritardata',
  'ritardati',
  'retard',
  'retarded',
  'nazista',
  'hitler',
  'swastika',
  'svastica',
  'terrone',
  'terroni',
  'polentone',
  'zingaro',
  'zingari',
  'ebreo di merda',
  'morte ai',
  'kill yourself',
  'ammazzati',
  'suicidati',
].filter((w) => w !== 'negroni');

// Sexually explicit / NSFW terms (IT + EN)
const EXPLICIT_WORDS: readonly string[] = [
  'porno',
  'porn',
  'pornografia',
  'pornography',
  'hentai',
  'onlyfans',
  'camgirl',
  'milf',
  'blowjob',
  'handjob',
  'dildo',
  'sborra',
  'sborrare',
  'pompino',
  'pompini',
  'bocchino',
  'bocchini',
  'scopami',
  'scopata',
  'scopate',
  'masturbazione',
  'nudes',
  'xxx',
  'nsfw',
  'escort',
];

// Profanity & severe insults (IT + EN)
const PROFANITY_WORDS: readonly string[] = [
  // Italian
  'cazzo',
  'cazzi',
  'cazzata',
  'cazzate',
  'cazzone',
  'cazzoni',
  'incazzato',
  'merda',
  'merde',
  'merdoso',
  'merdosa',
  'stronzo',
  'stronza',
  'stronzi',
  'stronze',
  'stronzata',
  'stronzate',
  'vaffanculo',
  'fanculo',
  'affanculo',
  'puttana',
  'puttane',
  'puttaniere',
  'troia',
  'troie',
  'troione',
  'zoccola',
  'zoccole',
  'baldracca',
  'mignotta',
  'coglione',
  'coglioni',
  'cogliona',
  'bastardo',
  'bastarda',
  'bastardi',
  'bastarde',
  'fottiti',
  'fottuto',
  'fottuta',
  'fottuti',
  'fottetevi',
  'minchia',
  'minchione',
  'porcodio',
  'porco dio',
  'diocane',
  'dio cane',
  'dioporco',
  'dio porco',
  'diomerda',
  'dio merda',
  'dioboia',
  'dio boia',
  'porcamadonna',
  'porca madonna',
  'madonna puttana',
  'madonna troia',
  'testa di cazzo',
  'pezzo di merda',
  'figlio di puttana',
  'figlio di troia',
  'culo',
  // English
  'fuck',
  'fucker',
  'fuckers',
  'fucking',
  'fucked',
  'fucks',
  'motherfucker',
  'motherfucking',
  'shit',
  'shitty',
  'shitting',
  'bullshit',
  'bitch',
  'bitches',
  'bitching',
  'asshole',
  'assholes',
  'arsehole',
  'bastard',
  'bastards',
  'cunt',
  'cunts',
  'dickhead',
  'dickheads',
  'cocksucker',
  'whore',
  'whores',
  'slut',
  'sluts',
  'wanker',
  'twat',
  'stfu',
  'gtfo',
];

// Unambiguous severe roots safe for substring checking inside concatenated tokens
// (e.g. usernames like `supercazzo99` or `fuckyou123`)
const SEVERE_SUBSTRING_ROOTS: readonly {
  readonly root: string;
  readonly reason: 'profanity' | 'hate_speech' | 'explicit';
}[] = [
  { root: 'nigger', reason: 'hate_speech' },
  { root: 'faggot', reason: 'hate_speech' },
  { root: 'frocio', reason: 'hate_speech' },
  { root: 'ricchion', reason: 'hate_speech' },
  { root: 'vaffanculo', reason: 'profanity' },
  { root: 'porcodio', reason: 'profanity' },
  { root: 'diocane', reason: 'profanity' },
  { root: 'dioporco', reason: 'profanity' },
  { root: 'porcamadonna', reason: 'profanity' },
  { root: 'motherfuck', reason: 'profanity' },
  { root: 'cazzo', reason: 'profanity' },
  { root: 'stronzo', reason: 'profanity' },
  { root: 'puttana', reason: 'profanity' },
  { root: 'coglion', reason: 'profanity' },
  { root: 'bastard', reason: 'profanity' },
  { root: 'fottit', reason: 'profanity' },
  { root: 'asshole', reason: 'profanity' },
  { root: 'fuck', reason: 'profanity' },
  { root: 'bitch', reason: 'profanity' },
  { root: 'onlyfans', reason: 'explicit' },
  { root: 'porno', reason: 'explicit' },
  { root: 'sborra', reason: 'explicit' },
  { root: 'pompin', reason: 'explicit' },
];

const URL_SPAM_REGEX =
  /\b(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|io|me|ly|ru|xyz|tk|top|click|gg|ee)\/|(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|discord\.gg|linktr\.ee|onlyfans\.com))\S*/i;

const REPETITIVE_WORD_SPAM_REGEX = /\b([a-z0-9]{2,})(?:\s+\1){4,}\b/i;
const EXCESSIVE_CHAR_SPAM_REGEX = /(.)\1{9,}/;

function isNumericOrFitnessMetricToken(token: string): boolean {
  return (
    /^\d+(?:[.,]\d+)?$/.test(token) ||
    /^\d+[xX×]\d+$/.test(token) ||
    /^\d+(?:[.,]\d+)?(?:kg|lb|lbs|km|mi|m|cm|s|min|h|rir|rpe|%|rm)?$/i.test(
      token,
    )
  );
}

function decodeLeetspeakToken(token: string): string {
  // Never decode pure numbers (e.g. "455", "100", "4", "8") or weight/set specs
  // like "4x8", "3x12", "100kg", "80lb" into letters.
  if (isNumericOrFitnessMetricToken(token)) {
    return token;
  }

  return token
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3€]/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b');
}

function collapseSingleLetterSeparators(input: string): string {
  // Collapse punctuated letter-by-letter obfuscation like `c.a.z.z.o`, `c-a-z-z-o`, `c_a_z_z_o`
  let result = input.replace(
    /\b(?:[a-z0-9@!$€][._\-*]+){2,}[a-z0-9@!$€]\b/gi,
    (match) => match.replace(/[._\-*]+/g, ''),
  );

  // Collapse space-separated single letters (4+ consecutive single chars like `f u c k` or `c a z z o`)
  result = result.replace(
    /\b([a-z0-9@!$€])(?:\s+([a-z0-9@!$€])){3,}\b/gi,
    (match) => match.replace(/\s+/g, ''),
  );

  return result;
}

/**
 * Normalizes text for anti-evasion moderation checks:
 * - lowercases & strips Unicode diacritics (`NFD`)
 * - collapses internal separator obfuscations (`c.a.z.z.o`, `c-a-z-z-o`, `c_a_z_z_o`, `f u c k`)
 * - converts leetspeak (`0->o`, `1/!->i`, `3->e`, `4/@->a`, `5/$->s`, `7->t`, `8->b`) on non-numeric tokens
 * - collapses runs of >2 identical consecutive characters
 */
export function normalizeForModeration(text: string): string {
  if (typeof text !== 'string' || text.length === 0) {
    return '';
  }

  const stripped = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const deobfuscated = collapseSingleLetterSeparators(stripped);

  const tokens = deobfuscated
    .split(/[\s/,:;()[\]{}"'«»·•]+/)
    .filter((token) => token.length > 0)
    .map((rawToken) => {
      // Strip leading/trailing punctuation (keep leading @/$ for leetspeak like `@sshole`/`$hit`,
      // while stripping trailing `!` sentence punctuation like `cazzo!`)
      const trimmedEdges = rawToken.replace(/^[^a-z0-9@$€]+|[^a-z0-9]+$/g, '');
      if (!trimmedEdges) {
        return '';
      }
      if (isNumericOrFitnessMetricToken(trimmedEdges)) {
        return trimmedEdges;
      }
      // Remove internal punctuation separators inside word-like obfuscations
      const cleaned = trimmedEdges.replace(
        /(?<=[a-z0-9@!$€])[._\-*]+(?=[a-z0-9@!$€])/g,
        '',
      );
      if (!cleaned) {
        return '';
      }
      const leetDecoded = decodeLeetspeakToken(cleaned);
      // Collapse >2 consecutive identical characters to 2 (preserves natural Italian doubles)
      return leetDecoded.replace(/(.)\1{2,}/g, '$1$1');
    })
    .filter((token) => token.length > 0);

  return tokens.join(' ');
}

function squeezeToSingleChars(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

function buildLookupSets(words: readonly string[]) {
  const exactSingle = new Set<string>();
  const squeezedSingle = new Set<string>();
  const phrases: string[] = [];

  for (const raw of words) {
    const normalized = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (!normalized) {
      continue;
    }
    if (normalized.includes(' ')) {
      phrases.push(normalized);
    } else {
      exactSingle.add(normalized);
      if (normalized.length >= 4) {
        squeezedSingle.add(squeezeToSingleChars(normalized));
      }
    }
  }

  return { exactSingle, squeezedSingle, phrases };
}

const HATE_SET = buildLookupSets(HATE_SPEECH_WORDS);
const EXPLICIT_SET = buildLookupSets(EXPLICIT_WORDS);
const PROFANITY_SET = buildLookupSets(PROFANITY_WORDS);

function matchesWordSet(
  normalizedText: string,
  tokens: readonly string[],
  lookup: ReturnType<typeof buildLookupSets>,
): boolean {
  for (const phrase of lookup.phrases) {
    if (normalizedText.includes(phrase)) {
      return true;
    }
  }

  for (const token of tokens) {
    if (ALLOWLIST_WORDS.has(token)) {
      continue;
    }
    if (lookup.exactSingle.has(token)) {
      return true;
    }
    if (token.length >= 4) {
      const squeezed = squeezeToSingleChars(token);
      if (
        !ALLOWLIST_WORDS.has(squeezed) &&
        lookup.squeezedSingle.has(squeezed)
      ) {
        return true;
      }
    }
  }

  return false;
}

function stripAllowlistPhrases(rawText: string): string {
  let result = rawText;
  for (const pattern of ALLOWLIST_PHRASES) {
    result = result.replace(pattern, ' ');
  }
  return result;
}

/**
 * Validates any text intended to be shown online (profile fields, posts,
 * comments, shared workout titles/notes).
 */
export function moderateText(
  text: string | null | undefined,
  context: ModerationContext,
): ModerationResult {
  if (typeof text !== 'string') {
    return { ok: true };
  }
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: true };
  }

  // 1. Reserved usernames (impersonation protection)
  if (context === 'username') {
    const rawHandle = trimmed.replace(/^@+/, '').toLowerCase();
    const compactHandle = rawHandle.replace(/[._\-]+/g, '');
    if (
      RESERVED_USERNAMES.has(rawHandle) ||
      RESERVED_USERNAMES.has(compactHandle)
    ) {
      return {
        ok: false,
        reason: 'reserved_username',
        message: MESSAGES.reserved_username,
      };
    }
  }

  // 2. Suspicious URLs & spam repetition (not applied to pure usernames)
  if (context !== 'username') {
    if (
      URL_SPAM_REGEX.test(trimmed) ||
      REPETITIVE_WORD_SPAM_REGEX.test(trimmed) ||
      EXCESSIVE_CHAR_SPAM_REGEX.test(trimmed)
    ) {
      return {
        ok: false,
        reason: 'spam_link',
        message: MESSAGES.spam_link,
      };
    }
  }

  // 3. Remove safe allowlist phrases before tokenizing
  const withoutSafePhrases = stripAllowlistPhrases(trimmed);
  const normalized = normalizeForModeration(withoutSafePhrases);
  if (normalized.length === 0) {
    return { ok: true };
  }

  const baseTokens = normalized.split(' ');
  // For usernames or underscored identifiers, also split by `.`, `_`, `-`, and digits
  const extraSegments: string[] = [];
  if (context === 'username') {
    const handleParts = trimmed
      .replace(/^@+/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[._\-]+/)
      .filter((p) => p.length > 0);
    for (const part of handleParts) {
      const decoded = decodeLeetspeakToken(part).replace(/(.)\1{2,}/g, '$1$1');
      if (decoded.length > 0) {
        extraSegments.push(decoded);
      }
      // Also strip trailing/leading digits (e.g. `cazzo99` -> `cazzo`)
      const alphaOnly = part.replace(/^\d+|\d+$/g, '');
      if (alphaOnly.length >= 3) {
        const decodedAlpha = decodeLeetspeakToken(alphaOnly).replace(
          /(.)\1{2,}/g,
          '$1$1',
        );
        extraSegments.push(decodedAlpha);
      }
    }
  }

  const allTokens =
    extraSegments.length > 0 ? [...baseTokens, ...extraSegments] : baseTokens;

  // 4. Dictionary checks in severity order: hate_speech -> explicit -> profanity
  if (matchesWordSet(normalized, allTokens, HATE_SET)) {
    return {
      ok: false,
      reason: 'hate_speech',
      message: MESSAGES.hate_speech,
    };
  }

  if (matchesWordSet(normalized, allTokens, EXPLICIT_SET)) {
    return {
      ok: false,
      reason: 'explicit',
      message: MESSAGES.explicit,
    };
  }

  if (matchesWordSet(normalized, allTokens, PROFANITY_SET)) {
    return {
      ok: false,
      reason: 'profanity',
      message: MESSAGES.profanity,
    };
  }

  // 5. Severe unambiguous root substring check (catches concatenated evasions like `supercazzo99`)
  for (const token of allTokens) {
    if (ALLOWLIST_WORDS.has(token) || token.length < 4) {
      continue;
    }
    const squeezed = squeezeToSingleChars(token);
    if (ALLOWLIST_WORDS.has(squeezed)) {
      continue;
    }
    for (const entry of SEVERE_SUBSTRING_ROOTS) {
      const squeezedRoot = squeezeToSingleChars(entry.root);
      if (token.includes(entry.root) || squeezed.includes(squeezedRoot)) {
        return {
          ok: false,
          reason: entry.reason,
          message: MESSAGES[entry.reason],
        };
      }
    }
  }

  return { ok: true };
}
