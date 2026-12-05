import { Question } from '../types';

/**
 * Matches a question against an admin/CMS search query across:
 * - 1-based list number (`#193` or `193`) and question ID (`q.id`)
 * - English stem, assertion/reason, statements, and match pairs
 * - Hindi stem, assertion/reason, statements, options, and explanation
 * - English options (A/B/C/D), explanation, reference (`r`), and chapter mapping
 */
export function matchesQuestionSearch(
  q: Question,
  rawQuery: string,
  displayNumber?: number
): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const qLower = trimmed.toLowerCase();
  const qIdStr = String(q.id || '').toLowerCase();

  // Explicit `#193` number/ID lookup
  if (/^#\d+$/.test(qLower)) {
    const numStr = qLower.slice(1);
    if (displayNumber !== undefined && String(displayNumber) === numStr) {
      return true;
    }
    if (qIdStr === numStr || qIdStr.includes(numStr)) {
      return true;
    }
  } else if (/^\d+$/.test(qLower)) {
    if (displayNumber !== undefined && String(displayNumber) === qLower) {
      return true;
    }
    if (qIdStr.includes(qLower)) {
      return true;
    }
  } else if (qIdStr.includes(qLower)) {
    return true;
  }

  const parts: string[] = [
    q.stem || '',
    q.chapterName || '',
    (q as any).chapter_mapping || '',
    String(q.ch || ''),
    q.r || '',
    q.explanation || '',
    (q as any).exp || '',
    q.assertionText || '',
    q.reasonText || '',
    q.statement1 || '',
    q.statement2 || '',
    ...(Array.isArray(q.o) ? q.o : []),
    ...(Array.isArray((q as any).options) ? (q as any).options : []),
    ...(Array.isArray(q.matchPairs)
      ? q.matchPairs.flatMap((mp) => [mp.left || '', mp.right || ''])
      : []),
    q.hi?.stem || '',
    q.hi?.explanation || '',
    q.hi?.assertionText || '',
    q.hi?.reasonText || '',
    q.hi?.statement1 || '',
    q.hi?.statement2 || '',
    ...(Array.isArray(q.hi?.o) ? q.hi.o : []),
  ];

  const haystack = parts.join(' ').toLowerCase();
  if (haystack.includes(qLower)) return true;

  // Support multi-word queries where all space-separated tokens appear
  const tokens = qLower.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    return tokens.every((tok) => haystack.includes(tok));
  }

  return false;
}
