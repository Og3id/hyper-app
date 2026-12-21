export type ExerciseNoteScope = 'pinned' | 'template' | 'session';

export interface ScopedExerciseNote {
  readonly id: string;
  readonly scope: ExerciseNoteScope;
  readonly text: string;
}

export interface ExerciseNotesByScopeInput {
  readonly pinnedNotes?: string | readonly string[] | null;
  readonly templateNotes?: string | readonly string[] | null;
  readonly sessionNotes?: string | readonly string[] | null;
  readonly allowTemplateScope?: boolean;
  readonly idPrefix?: string;
}

export interface SerializedExerciseNotesByScope {
  readonly pinnedNotes: string | null;
  readonly templateNotes: string | null;
  readonly sessionNotes: string | null;
}

export interface AddScopedNoteResult {
  readonly notes: ScopedExerciseNote[];
  readonly added: boolean;
  readonly reason?: 'limit_reached' | 'template_unavailable';
}

export interface ChangeScopedNoteTypeResult {
  readonly notes: ScopedExerciseNote[];
  readonly changed: boolean;
  readonly reason?: 'template_unavailable' | 'not_found' | 'unchanged';
}

export const MAX_EXERCISE_NOTES = 5;
export const MAX_EXERCISE_NOTE_LENGTH = 120;
export const DEFAULT_EXERCISE_NOTE_SCOPE: ExerciseNoteScope = 'pinned';

export function clampExerciseNoteText(raw: string): string {
  return raw.slice(0, MAX_EXERCISE_NOTE_LENGTH);
}

/**
 * Parses stored note text with full backward compatibility:
 * - null / undefined / whitespace -> []
 * - JSON array of strings -> cleaned strings
 * - plain legacy string -> single-element array
 * - readonly string[] -> cleaned strings
 */
export function parseRawNotesList(
  raw: string | readonly string[] | null | undefined,
  maxCount: number = MAX_EXERCISE_NOTES,
): string[] {
  if (raw === null || raw === undefined) {
    return [];
  }

  const safeLimit = Math.max(0, Math.floor(maxCount));
  if (safeLimit === 0) {
    return [];
  }

  if (Array.isArray(raw)) {
    const result: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') {
        continue;
      }
      const cleaned = item.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH);
      if (cleaned.length > 0) {
        result.push(cleaned);
        if (result.length >= safeLimit) {
          break;
        }
      }
    }
    return result;
  }

  if (typeof raw !== 'string') {
    return [];
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return [];
  }

  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const result: string[] = [];
        for (const item of parsed) {
          if (typeof item !== 'string') {
            continue;
          }
          const cleaned = item.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH);
          if (cleaned.length > 0) {
            result.push(cleaned);
            if (result.length >= safeLimit) {
              break;
            }
          }
        }
        return result;
      }
    } catch {
      // Fallback to treating malformed bracket-prefixed text as a legacy single note
    }
  }

  return [trimmed.slice(0, MAX_EXERCISE_NOTE_LENGTH)];
}

/**
 * Serializes a list of notes for a single scope column.
 * Empty lists serialize to null. Single notes without a leading '[' stay plain text
 * for readability; multiple notes or bracket-prefixed notes serialize as a JSON array.
 */
export function serializeNotesList(
  notes: readonly string[],
  maxCount: number = MAX_EXERCISE_NOTES,
): string | null {
  const safeLimit = Math.max(0, Math.floor(maxCount));
  if (safeLimit === 0) {
    return null;
  }

  const cleaned: string[] = [];
  for (const item of notes) {
    const normalized = item.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH);
    if (normalized.length > 0) {
      cleaned.push(normalized);
      if (cleaned.length >= safeLimit) {
        break;
      }
    }
  }

  if (cleaned.length === 0) {
    return null;
  }
  if (cleaned.length === 1 && !cleaned[0].startsWith('[')) {
    return cleaned[0];
  }
  return JSON.stringify(cleaned);
}

/**
 * Builds the combined ordered editable notes list across the 3 scopes
 * (pinned -> template -> session), enforcing the global cap of MAX_EXERCISE_NOTES (5).
 * Legacy plain strings or JSON arrays in sessionNotes map cleanly to 'session'.
 */
export function buildScopedExerciseNotes(
  input: ExerciseNotesByScopeInput,
): ScopedExerciseNote[] {
  const allowTemplateScope = input.allowTemplateScope ?? true;
  const prefix = input.idPrefix ?? '';
  const result: ScopedExerciseNote[] = [];

  const appendScope = (
    scope: ExerciseNoteScope,
    raw: string | readonly string[] | null | undefined,
  ) => {
    const remaining = MAX_EXERCISE_NOTES - result.length;
    if (remaining <= 0) {
      return;
    }
    const items = parseRawNotesList(raw, remaining);
    items.forEach((text, index) => {
      result.push({
        id: `${prefix}${scope}-${index}`,
        scope,
        text,
      });
    });
  };

  appendScope('pinned', input.pinnedNotes);
  if (allowTemplateScope) {
    appendScope('template', input.templateNotes);
  }
  appendScope('session', input.sessionNotes);

  return result;
}

/**
 * Splits editable scoped notes into the 3 storage columns while enforcing
 * MAX_EXERCISE_NOTES total non-empty notes and MAX_EXERCISE_NOTE_LENGTH per note.
 */
export function splitScopedNotesForStorage(
  notes: readonly Pick<ScopedExerciseNote, 'scope' | 'text'>[],
  options?: { readonly allowTemplateScope?: boolean },
): SerializedExerciseNotesByScope {
  const allowTemplateScope = options?.allowTemplateScope ?? true;
  const pinned: string[] = [];
  const template: string[] = [];
  const session: string[] = [];
  let totalCount = 0;

  for (const entry of notes) {
    if (totalCount >= MAX_EXERCISE_NOTES) {
      break;
    }
    const cleaned = entry.text.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH);
    if (cleaned.length === 0) {
      continue;
    }

    if (entry.scope === 'pinned') {
      pinned.push(cleaned);
    } else if (entry.scope === 'template') {
      if (allowTemplateScope) {
        template.push(cleaned);
      } else {
        session.push(cleaned);
      }
    } else {
      session.push(cleaned);
    }
    totalCount += 1;
  }

  return {
    pinnedNotes: serializeNotesList(pinned, MAX_EXERCISE_NOTES),
    templateNotes: allowTemplateScope
      ? serializeNotesList(template, MAX_EXERCISE_NOTES)
      : null,
    sessionNotes: serializeNotesList(session, MAX_EXERCISE_NOTES),
  };
}

export function canAddScopedNote(
  notes: readonly ScopedExerciseNote[],
): boolean {
  return notes.length < MAX_EXERCISE_NOTES;
}

/**
 * Adds a new note (default scope: 'pinned' / Nota fissa) while enforcing the max 5 total limit
 * and blocking 'template' in free sessions.
 */
export function addScopedNote(
  notes: readonly ScopedExerciseNote[],
  params: {
    readonly id: string;
    readonly text?: string;
    readonly scope?: ExerciseNoteScope;
    readonly allowTemplateScope?: boolean;
  },
): AddScopedNoteResult {
  if (notes.length >= MAX_EXERCISE_NOTES) {
    return { notes: [...notes], added: false, reason: 'limit_reached' };
  }

  const scope: ExerciseNoteScope = params.scope ?? DEFAULT_EXERCISE_NOTE_SCOPE;
  const allowTemplateScope = params.allowTemplateScope ?? true;

  if (scope === 'template' && !allowTemplateScope) {
    return {
      notes: [...notes],
      added: false,
      reason: 'template_unavailable',
    };
  }

  const clampedText = clampExerciseNoteText(params.text ?? '');
  return {
    notes: [
      ...notes,
      {
        id: params.id,
        scope,
        text: clampedText,
      },
    ],
    added: true,
  };
}

export function updateScopedNoteText(
  notes: readonly ScopedExerciseNote[],
  noteId: string,
  rawText: string,
): ScopedExerciseNote[] {
  const clamped = clampExerciseNoteText(rawText);
  return notes.map((note) =>
    note.id === noteId ? { ...note, text: clamped } : note,
  );
}

export function removeScopedNote(
  notes: readonly ScopedExerciseNote[],
  noteId: string,
): ScopedExerciseNote[] {
  return notes.filter((note) => note.id !== noteId);
}

/**
 * Atomically switches a note's scope in place (preventing duplicates when serialized
 * to the 3 storage columns). Blocks switching to 'template' in free sessions.
 */
export function changeScopedNoteType(
  notes: readonly ScopedExerciseNote[],
  noteId: string,
  nextScope: ExerciseNoteScope,
  options: { readonly allowTemplateScope: boolean },
): ChangeScopedNoteTypeResult {
  if (nextScope === 'template' && !options.allowTemplateScope) {
    return {
      notes: [...notes],
      changed: false,
      reason: 'template_unavailable',
    };
  }

  const target = notes.find((note) => note.id === noteId);
  if (!target) {
    return { notes: [...notes], changed: false, reason: 'not_found' };
  }

  if (target.scope === nextScope) {
    return { notes: [...notes], changed: false, reason: 'unchanged' };
  }

  return {
    notes: notes.map((note) =>
      note.id === noteId ? { ...note, scope: nextScope } : note,
    ),
    changed: true,
  };
}

/**
 * Extracts read-only "Ultima volta" session notes from the previous completed
 * session's `session_exercises.notes` column (handling both legacy strings and JSON arrays).
 */
export function extractPreviousSessionNotes(
  rawSessionNotes: string | readonly string[] | null | undefined,
): string[] {
  return parseRawNotesList(rawSessionNotes, MAX_EXERCISE_NOTES);
}

/**
 * Formats extracted previous session notes into a compact single preview string.
 */
export function formatLastTimeNotesPreview(
  notes: readonly string[] | null | undefined,
): string | null {
  if (!notes || notes.length === 0) {
    return null;
  }
  const cleaned = notes
    .map((item) => item.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH))
    .filter((item) => item.length > 0);

  if (cleaned.length === 0) {
    return null;
  }
  return cleaned.join(' · ');
}
