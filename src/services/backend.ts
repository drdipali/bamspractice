import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { UserRecord, QuizAttemptRecord, StaffAccount } from '../types/auth';
import { Chapter, Question, MockBlueprintItem, SamhitaDef, StudentFeedback, StudentProgressLog, SyllabusTopic } from '../types';
import { INITIAL_SEED_QUESTIONS } from './seedQuestions';
import { ALL_CHAPTERS, RAW_TREE } from '../constants/syllabusData';
import { findTaxonomySubject } from '../data/syllabusTaxonomy';
import {
  normalizeQuestionStem,
  parseSpreadsheetBuffer,
} from '../utils/spreadsheetHelper';
import {
  isQuestionChapterVerified,
  isValidQuestion,
  resolveExactChapterMapping,
} from '../utils/chapterMapper';
import {
  getStoredQuestions,
  setStoredQuestions,
  clearStoredQuestions,
  ChapterCountsSummary,
  getCachedChapterSummary,
  setCachedChapterSummary,
  getCachedChapterQuestions,
  setCachedChapterQuestions,
  clearAllChapterCaches,
} from './indexedDbStorage';
import { DEFAULT_CHAPTER_SUMMARY } from '../constants/defaultChapterSummary';
import {
  SUPABASE_CONFIG,
  isRemoteSupabaseConfigured,
  FIREBASE_CONFIG,
  isRemoteFirebaseConfigured,
} from '../config/backendConfig';

const USERS_STORAGE_KEY = 'bams_cloud_users_v1';
const STAFF_ACCOUNTS_KEY = 'bams_staff_accounts_v1';
const SESSION_STORAGE_KEY = 'bams_cloud_session_v1';
const QUESTIONS_STORAGE_KEY = 'bams_cloud_questions_v1';
const CUSTOM_QUESTIONS_STORAGE_KEY = 'bams_custom_questions_v3';
const CUSTOM_QUESTIONS_METADATA_KEY = 'bams_custom_questions_meta_v1';
const CACHE_VERSION_KEY = 'bams_cache_v3';
const MANUALLY_VERIFIED_KEY = 'bams_manually_verified_v1';
const MOCK_BLUEPRINT_STORAGE_KEY = 'bams_mock_blueprint_v1';
const STUDENT_PROGRESS_STORAGE_KEY = 'bams_student_progress_logs_v1';
const SYLLABUS_TOPICS_STORAGE_KEY = 'bams_syllabus_topics_v1';
const STUDENT_FEEDBACK_STORAGE_KEY = 'bams_student_feedback_v1';

const SUPABASE_RETRY_ATTEMPTS = 2;
const SUPABASE_RETRY_DELAY_MS = 1000;

async function fetchWithSupabaseRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  noCache = false
): Promise<Response> {
  let lastErr: any;
  for (let attempt = 0; attempt <= SUPABASE_RETRY_ATTEMPTS; attempt++) {
    try {
      const headers = new Headers(init?.headers || {});
      if (noCache) {
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        headers.set('Pragma', 'no-cache');
        headers.set('Expires', '0');
      }
      const res = await fetch(input, {
        ...init,
        ...(noCache ? { cache: 'no-store' as RequestCache } : {}),
        headers,
      });
      if (res.status >= 500 || res.status === 429) {
        if (attempt < SUPABASE_RETRY_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, SUPABASE_RETRY_DELAY_MS));
          continue;
        }
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < SUPABASE_RETRY_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, SUPABASE_RETRY_DELAY_MS));
        continue;
      }
    }
  }
  throw lastErr;
}

let _cachedDefaultClient: SupabaseClient<any> | null = null;
let _cachedFreshClient: SupabaseClient<any> | null = null;

function getResilientSupabaseClient(noCache = false): SupabaseClient<any> {
  if (noCache) {
    if (!_cachedFreshClient) {
      _cachedFreshClient = createClient<any>(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: {
          fetch: (input: RequestInfo | URL, init?: RequestInit) =>
            fetchWithSupabaseRetry(input, init, true),
        },
      });
    }
    return _cachedFreshClient;
  }
  if (!_cachedDefaultClient) {
    _cachedDefaultClient = createClient<any>(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetchWithSupabaseRetry(input, init, false),
      },
    });
  }
  return _cachedDefaultClient;
}

function createFreshSupabaseClient() {
  return getResilientSupabaseClient(true);
}

function isRowChapterVerifiedStrict(row: any): boolean {
  if (!row) return false;
  return (
    row.is_chapter_verified === true ||
    row.isChapterVerified === true ||
    String(row.is_chapter_verified) === 'true' ||
    String(row.isChapterVerified) === 'true' ||
    row.is_chapter_verified === 1 ||
    row.isChapterVerified === 1
  );
}

export const DEFAULT_MOCK_BLUEPRINT: MockBlueprintItem[] = [
  {
    id: 'bp_charaka',
    subject: 'Charaka Samhita',
    weightage_questions: 35,
    is_high_yield: true,
  },
  {
    id: 'bp_sushruta',
    subject: 'Sushruta Samhita',
    weightage_questions: 30,
    is_high_yield: true,
  },
  {
    id: 'bp_ashtanga',
    subject: 'Ashtanga Hridaya',
    weightage_questions: 15,
    is_high_yield: true,
  },
  {
    id: 'bp_dravyaguna_rasa',
    subject: 'Dravyaguna & Rasashastra',
    weightage_questions: 15,
    is_high_yield: true,
  },
  {
    id: 'bp_roganidana_kaya',
    subject: 'Roganidana & Kayachikitsa',
    weightage_questions: 15,
    is_high_yield: false,
  },
  {
    id: 'bp_modern_research',
    subject: 'Modern Medical & Research Methodology',
    weightage_questions: 10,
    is_high_yield: false,
  },
];

export function matchQuestionToBlueprintSubject(
  chapterName: string,
  blueprint: MockBlueprintItem[]
): string {
  const norm = (chapterName || '').toLowerCase().trim();
  const root = (chapterName.split('>')[0] || '').trim().toLowerCase();

  // 1. Direct match with blueprint subject name or root
  for (const item of blueprint) {
    const sNorm = item.subject.toLowerCase().trim();
    if (norm.includes(sNorm) || sNorm.includes(root)) {
      return item.subject;
    }
  }

  // 2. Specific Samhita & Subject keywords
  if (norm.includes('charak') || norm.includes('चरक')) {
    const b = blueprint.find((x) => x.subject.toLowerCase().includes('charak'));
    if (b) return b.subject;
  }
  if (norm.includes('sushrut') || norm.includes('su.su') || norm.includes('सुश्रुत')) {
    const b = blueprint.find((x) => x.subject.toLowerCase().includes('sushrut'));
    if (b) return b.subject;
  }
  if (
    norm.includes('ashtang') ||
    norm.includes('hridaya') ||
    norm.includes('vagbhat') ||
    norm.includes('अष्टांग')
  ) {
    const b = blueprint.find((x) => x.subject.toLowerCase().includes('ashtang'));
    if (b) return b.subject;
  }
  if (
    norm.includes('dravya') ||
    norm.includes('rasa') ||
    norm.includes('bhaishaj') ||
    norm.includes('bhasma') ||
    norm.includes('द्रव्यगुण') ||
    norm.includes('रसशास्त्र')
  ) {
    const b = blueprint.find(
      (x) => x.subject.toLowerCase().includes('dravya') || x.subject.toLowerCase().includes('rasa')
    );
    if (b) return b.subject;
  }
  if (
    norm.includes('roga') ||
    norm.includes('nidana') ||
    norm.includes('kaya') ||
    norm.includes('chikitsa') ||
    norm.includes('रोगनिदान') ||
    norm.includes('कायचिकित्सा')
  ) {
    const b = blueprint.find(
      (x) => x.subject.toLowerCase().includes('roga') || x.subject.toLowerCase().includes('kaya')
    );
    if (b) return b.subject;
  }
  if (
    norm.includes('modern') ||
    norm.includes('research') ||
    norm.includes('stat') ||
    norm.includes('methodology') ||
    norm.includes('padartha') ||
    norm.includes('rachana') ||
    norm.includes('kriya') ||
    norm.includes('shalya') ||
    norm.includes('shalakya') ||
    norm.includes('prasuti') ||
    norm.includes('kaumar') ||
    norm.includes('agada') ||
    norm.includes('swastha')
  ) {
    const b = blueprint.find(
      (x) =>
        x.subject.toLowerCase().includes('modern') ||
        x.subject.toLowerCase().includes('research') ||
        x.subject.toLowerCase().includes('other')
    );
    if (b) return b.subject;
  }

  // 3. Fallback to first item in blueprint
  return blueprint[0]?.subject || 'Charaka Samhita';
}

// Initial pre-seeded users for immediate admin testing
const SEED_USERS: UserRecord[] = [
  {
    id: 'user_admin_001',
    email: 'admin@bams.com',
    phone: '7798660051',
    name: 'Super Admin',
    role: 'super_admin',
    createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    lastActive: new Date().toISOString(),
    quizCount: 2,
    quizzes: [],
    access_status: 'active',
  },
  {
    id: 'user_student_001',
    email: 'sharma.ayur@bams.com',
    phone: '9820012345',
    name: 'Dr. Sharma Ayur',
    role: 'student',
    createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
    lastActive: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    quizCount: 5,
    quizzes: [],
    trial_starts_at: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
    access_status: 'locked',
  },
  {
    id: 'user_student_002',
    email: 'priya.bams@bams.com',
    phone: '9830067890',
    name: 'Priya Patel',
    role: 'student',
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    lastActive: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    quizCount: 12,
    quizzes: [],
    trial_starts_at: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    access_status: 'pending',
    access_requested_at: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    payment_note: 'Paid via GPay UPI Ref 9830021445',
    access_request_note: 'Paid via GPay UPI Ref 9830021445',
  },
  {
    id: 'user_student_003',
    email: 'rahul.vaidya@bams.com',
    phone: '9840054321',
    name: 'Rahul Vaidya',
    role: 'student',
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    lastActive: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
    quizCount: 8,
    quizzes: [],
    trial_starts_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    subscription_expires_at: new Date(Date.now() + 28 * 24 * 60 * 60 * 1000).toISOString(),
    access_status: 'active',
  },
];

// In-memory passwords for local cloud engine
const PASSWORDS_KEY = 'bams_cloud_passwords_v1';
const DEFAULT_PASSWORDS: Record<string, string> = {
  'admin@bams.com': 'iamthebest@999',
  '7798660051': 'iamthebest@999',
  'sharma.ayur@bams.com': 'student123',
  '9820012345': 'student123',
  'priya.bams@bams.com': 'student123',
  '9830067890': 'student123',
  'rahul.vaidya@bams.com': 'student123',
  '9840054321': 'student123',
};

const DEFAULT_STAFF_ACCOUNTS: StaffAccount[] = [
  {
    id: 'staff_super_admin_001',
    name: 'Super Admin',
    username: 'admin@bams.com',
    passcode: 'iamthebest@999',
    role: 'super_admin',
    is_active: true,
    created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'staff_editor_001',
    name: 'Staff Editor',
    username: 'editor',
    passcode: 'editor123',
    role: 'question_editor',
    is_active: true,
    created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

/**
 * Checks whether a user possesses Administrator privileges
 * (matching admin/super_admin/question_editor role, admin email, or designated mobile number 7798660051).
 */
export function isUserAdmin(user: UserRecord | null): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'super_admin' || user.role === 'question_editor') return true;
  if (user.email.toLowerCase() === 'admin@bams.com') return true;
  if (user.phone && user.phone.replace(/[^0-9]/g, '').slice(-10) === '7798660051') return true;
  return false;
}

export function isSuperAdmin(user: UserRecord | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'admin') return true;
  if (user.email.toLowerCase() === 'admin@bams.com') return true;
  if (user.phone && user.phone.replace(/[^0-9]/g, '').slice(-10) === '7798660051') return true;
  return false;
}

export function isQuestionEditor(user: UserRecord | null): boolean {
  if (!user) return false;
  return user.role === 'question_editor';
}

function normalizeChapterLookupKey(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/[›→]/g, '>')
    .replace(/\s*>\s*/g, ' > ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSubjectAlias(s: string): string {
  if (!s) return '';
  const spaced = s
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const matched = findTaxonomySubject(spaced);
  if (matched) return matched.name.toLowerCase();
  const flat = spaced.replace(/[^a-z0-9]/g, '');
  if (flat.includes('charak')) return 'charaka samhita';
  if (flat.includes('sushrut')) return 'sushruta samhita';
  if (flat.includes('hridaya') || flat.includes('hridayam')) return 'ashtanga hridaya';
  if (flat.includes('sangrah')) return 'ashtanga sangraha';
  if (flat.includes('kashyap')) return 'kashyapa samhita';
  if (flat.includes('madhava') || flat.includes('madhav')) return 'madhava nidana';
  if (flat.includes('sharang') || flat.includes('sarang')) return 'sharangadhara samhita';
  if (flat.includes('bhavaprak') || flat.includes('bhava')) return 'bhavaprakasha';
  if (flat.includes('yogaratna')) return 'yogaratnakara';
  if (flat.includes('ratnavali')) return 'bhaishajya ratnavali';
  if (flat.includes('rachana') || flat.includes('rachna') || flat.includes('anatomy')) return 'rachana sharir (anatomy)';
  if (flat.includes('kriya') || flat.includes('physiology')) return 'kriya sharir (physiology)';
  if (flat.includes('padartha') || flat.includes('itihas')) return 'padartha vigyan & ayurveda itihas';
  if (flat.includes('sanskrit')) return 'sanskrit';
  if (flat.includes('dravyagun')) return 'dravyaguna';
  if (flat.includes('rasashastra') || flat.includes('bhaishajya')) return 'rasashastra & bhaishajya kalpana';
  if (flat.includes('roganidan') || flat.includes('vikriti')) return 'roga nidana & vikriti vigyan';
  if (flat.includes('agada') || flat.includes('vyavahara')) return 'agada tantra & vyavahara ayurveda';
  if (flat.includes('swastha') || flat.includes('yoga')) return 'swasthavritta & yoga';
  if (flat.includes('kaya') || flat.includes('chikitsa')) return 'kayachikitsa';
  if (flat.includes('panchakarma')) return 'panchakarma';
  if (flat.includes('shalya')) return 'shalya tantra';
  if (flat.includes('shalakya')) return 'shalakya tantra';
  if (flat.includes('prasuti') || flat.includes('stri')) return 'prasuti tantra & stri roga';
  if (flat.includes('kaumar') || flat.includes('bala')) return 'kaumarbhritya';
  if (flat.includes('research') || flat.includes('stat')) return 'research methodology & medical statistics';
  if (
    spaced.includes('general knowledge') ||
    flat.includes('generalknowledge') ||
    spaced.includes('current affairs') ||
    /(^|[^a-z0-9])g\.?\s*k\.?([^a-z0-9]|$)/i.test(spaced)
  ) {
    return 'gk (general knowledge)';
  }
  if (spaced.includes('modern') || flat.includes('modernmedicine') || spaced.includes('allopathy')) {
    return 'modern medicine / other';
  }
  return spaced;
}

function extractQuestionMapping(row: any): string {
  if (!row) return '';
  const direct = String(
    row.chapter_mapping || row.chapterName || row.chaptername || row.ch || ''
  ).trim();
  if (direct) {
    return direct.replace(/[›→]/g, '>').replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ').trim();
  }
  const subj = String(row.subject || '').trim();
  const sth = String(row.sthana || row.section || '').trim();
  const ch = String(row.chapter || row.topic || '').trim();
  return [subj, sth, ch]
    .filter(Boolean)
    .join(' > ')
    .replace(/[›→]/g, '>')
    .replace(/\s*>\s*/g, ' > ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSupabaseQuestionRow(row: any): Question {
  const mapping = extractQuestionMapping(row);
  const rawOpts = Array.isArray(row?.o)
    ? row.o
    : Array.isArray(row?.options)
    ? row.options
    : [];
  return {
    ...row,
    ch: mapping || row?.ch || '',
    chapterName: mapping || row?.chapterName || row?.chaptername || '',
    chapter_mapping: mapping || row?.chapter_mapping || '',
    o: rawOpts,
  } as Question;
}

function normalizeSthanaKey(s: string): string {
  if (!s) return '';
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Builds Chapter objects containing all classical BAMS syllabus chapters,
 * dynamically merging any questions created or imported into the cloud database.
 */
/**
 * Builds Chapter objects containing all classical BAMS syllabus chapters
 * from a lightweight ChapterCountsSummary map, without requiring full Question objects.
 */
export function buildChaptersFromSummary(
  summary: ChapterCountsSummary,
  cloudQuestions: Question[] = []
): Chapter[] {
  // 1. Clone all base chapters from the accredited classical syllabus
  const baseChapters: Chapter[] = ALL_CHAPTERS.map((ch) => ({
    ...ch,
    qs: [],
    verifiedCount: 0,
    totalCount: 0,
  }));

  const chapterMap: Record<string, Chapter> = {};

  const registerKey = (key: string, ch: Chapter) => {
    if (!key) return;
    const clean = normalizeChapterLookupKey(key);
    chapterMap[clean] = ch;

    // Also register without "chapter" keyword (e.g. "Charaka Samhita > Sutrasthana > 1")
    const withoutPrefix = clean.replace(/>\s*chapter\s*(\d+)/i, '> $1');
    chapterMap[withoutPrefix] = ch;

    // Register subject aliases
    if (clean.includes('dravyaguna')) {
      chapterMap[clean.replace('dravyaguna', 'dravyaguna vigyan')] = ch;
      chapterMap[withoutPrefix.replace('dravyaguna', 'dravyaguna vigyan')] = ch;
    }
    if (clean.includes('roga nidana & vikriti vigyan')) {
      chapterMap[clean.replace('roga nidana & vikriti vigyan', 'roga nidana')] = ch;
      chapterMap[withoutPrefix.replace('roga nidana & vikriti vigyan', 'roga nidana')] = ch;
    }
    if (clean.includes('rasashastra & bhaishajya kalpana')) {
      chapterMap[clean.replace('rasashastra & bhaishajya kalpana', 'rasashastra')] = ch;
      chapterMap[withoutPrefix.replace('rasashastra & bhaishajya kalpana', 'rasashastra')] = ch;
    }
    if (clean.includes('rachana sharir (anatomy)')) {
      chapterMap[clean.replace('rachana sharir (anatomy)', 'rachana sharir')] = ch;
      chapterMap[withoutPrefix.replace('rachana sharir (anatomy)', 'rachana sharir')] = ch;
    }
    if (clean.includes('kriya sharir (physiology)')) {
      chapterMap[clean.replace('kriya sharir (physiology)', 'kriya sharir')] = ch;
      chapterMap[withoutPrefix.replace('kriya sharir (physiology)', 'kriya sharir')] = ch;
    }
    if (clean.includes('gk (general knowledge)')) {
      chapterMap[clean.replace('gk (general knowledge)', 'gk')] = ch;
      chapterMap[withoutPrefix.replace('gk (general knowledge)', 'gk')] = ch;
      chapterMap[clean.replace('gk (general knowledge)', 'general knowledge')] = ch;
      chapterMap[withoutPrefix.replace('gk (general knowledge)', 'general knowledge')] = ch;
    }
    if (clean.includes('modern medicine / other')) {
      chapterMap[clean.replace('modern medicine / other', 'modern / other')] = ch;
      chapterMap[withoutPrefix.replace('modern medicine / other', 'modern / other')] = ch;
    }
  };

  baseChapters.forEach((ch) => {
    chapterMap[String(ch.id)] = ch;
    registerKey(`${ch.sam} > ${ch.sth} > Chapter ${ch.n}`, ch);
    registerKey(`${ch.sam} > ${ch.sth} > ${ch.n}`, ch);
    registerKey(`${ch.sam} > ${ch.sth} > ${ch.name}`, ch);
  });

  const extraChaptersMap: Record<string, { verifiedCount: number; totalCount: number }> = {};

  // 2. Apply summary counts onto base chapters
  Object.entries(summary).forEach(([rawTag, counts]) => {
    const lowerRaw = rawTag.toLowerCase();
    // Strictly exclude any question or chapter whose chapter_mapping contains "Uncategorized" or "Needs Review"
    if (lowerRaw.includes('uncategorized') || lowerRaw.includes('needs review')) {
      return;
    }

    const normKey = normalizeChapterLookupKey(rawTag);
    let target: Chapter | undefined =
      chapterMap[rawTag] ||
      chapterMap[normKey] ||
      chapterMap[normKey.replace(/>\s*chapter\s*(\d+)/i, '> $1')];

    if (!target && rawTag) {
      const parts = rawTag.split(/[>›→]/).map((s: string) => s.trim()).filter(Boolean);
      if (parts.length === 1) {
        const matchedSam = findTaxonomySubject(parts[0]);
        if (matchedSam) {
          const defaultSth = matchedSam.sthanas[0]?.name || 'General / Full Subject';
          const defaultCh = matchedSam.isClassicalSamhita ? 'Chapter 1' : 'General / All';
          target = baseChapters.find(
            (c) =>
              normalizeSubjectAlias(c.sam) === normalizeSubjectAlias(matchedSam.name) &&
              normalizeSthanaKey(c.sth) === normalizeSthanaKey(defaultSth) &&
              c.name.trim().toLowerCase() === defaultCh.toLowerCase()
          );
          if (!target) {
            const newId = `dyn_${matchedSam.name}_${defaultSth}_${defaultCh}`.replace(/\s+/g, '_');
            target = {
              id: newId,
              name: defaultCh,
              sam: matchedSam.name,
              sth: defaultSth,
              n: defaultCh,
              key: `${matchedSam.name}-${defaultSth}`,
              exactMapping: rawTag,
              qs: [],
              verifiedCount: 0,
              totalCount: 0,
            };
            baseChapters.push(target);
            chapterMap[newId] = target;
            registerKey(rawTag, target);
            registerKey(`${target.sam} > ${target.sth} > ${target.name}`, target);
          }
        }
      } else if (parts.length >= 2) {
        const rawSubj = parts[0];
        const rawSth = parts[1];
        const isTwoPart = parts.length === 2;
        const rawCh = isTwoPart ? parts[1] : parts.slice(2).join(' > ').trim();
        const numMatch = rawCh.match(/^(?:ch\.?|chapter)?\s*(\d+)$/i);
        const chNum = numMatch ? parseInt(numMatch[1], 10) : null;

        const normSubj = normalizeSubjectAlias(rawSubj);
        const normSth = normalizeSthanaKey(rawSth);

        target = baseChapters.find((c) => {
          if (normalizeSubjectAlias(c.sam) !== normSubj) return false;
          if (normalizeSthanaKey(c.sth) !== normSth) return false;
          if (chNum !== null && chNum > 0) return c.n === chNum;
          return c.name.trim().toLowerCase() === rawCh.trim().toLowerCase();
        });

        if (!target) {
          const matchedTax = findTaxonomySubject(rawSubj);
          const matchedSam =
            RAW_TREE.find((s: SamhitaDef) => normalizeSubjectAlias(s.name) === normSubj) ||
            (matchedTax
              ? RAW_TREE.find((s: SamhitaDef) => s.name.toLowerCase() === matchedTax.name.toLowerCase())
              : undefined);
          if (matchedSam) {
            const matchedSth = matchedSam.sthanas.find(
              (st) => normalizeSthanaKey(st[0]) === normSth
            );
            const canonicalSth = matchedSth ? matchedSth[0] : rawSth;
            const chName =
              isTwoPart && matchedSth
                ? 'General / All'
                : chNum !== null && chNum > 0
                ? `Chapter ${chNum}`
                : rawCh;

            target = baseChapters.find(
              (c) =>
                c.sam === matchedSam.name &&
                normalizeSthanaKey(c.sth) === normalizeSthanaKey(canonicalSth) &&
                ((chNum !== null && chNum > 0 && c.n === chNum) ||
                  c.name.trim().toLowerCase() === chName.trim().toLowerCase())
            );

            if (!target) {
              const newId = `dyn_${matchedSam.name}_${canonicalSth}_${chNum || chName}`.replace(/\s+/g, '_');
              target = {
                id: newId,
                name: chName,
                sam: matchedSam.name,
                sth: canonicalSth,
                n: chNum || chName,
                key: `${matchedSam.name}-${canonicalSth}`,
                exactMapping: rawTag,
                qs: [],
                verifiedCount: 0,
                totalCount: 0,
              };
              baseChapters.push(target);
              chapterMap[newId] = target;
              registerKey(rawTag, target);
              registerKey(`${target.sam} > ${target.sth} > ${target.name}`, target);
            }
          }
        }
      }
    }

    if (target) {
      if (!target.exactMapping && rawTag.includes('>')) {
        // Keep exact remote tag if dynamic or custom
        if (String(target.id).startsWith('dyn_') || String(target.id).startsWith('custom_')) {
          target.exactMapping = rawTag;
        }
      }
      registerKey(rawTag, target);
      if (!target.sourceMappings) target.sourceMappings = [];
      if (!target.sourceMappings.includes(rawTag)) {
        target.sourceMappings.push(rawTag);
      }
      target.verifiedCount = (target.verifiedCount || 0) + counts.verifiedCount;
      target.totalCount = (target.totalCount || 0) + counts.totalCount;
    } else {
      const existingExtraKey = Object.keys(extraChaptersMap).find(
        (k) => normalizeChapterLookupKey(k) === normKey
      );
      if (existingExtraKey) {
        extraChaptersMap[existingExtraKey].verifiedCount += counts.verifiedCount;
        extraChaptersMap[existingExtraKey].totalCount += counts.totalCount;
      } else {
        extraChaptersMap[rawTag] = { ...counts };
      }
    }
  });

  // 3. Append any custom admin chapters outside standard syllabus
  Object.entries(extraChaptersMap).forEach(([customKey, counts], idx) => {
    const lowerKey = customKey.toLowerCase();
    // Strictly exclude any custom chapter mapped to Uncategorized or Needs Review
    if (lowerKey.includes('uncategorized') || lowerKey.includes('needs review')) {
      return;
    }

    const parts = customKey.split('>').map((p) => p.trim());
    let sam = 'Custom Subjects';
    let sth = 'General';
    let n: string | number = customKey;

    if (parts.length >= 3) {
      sam = parts[0];
      sth = parts[1];
      n = parts[2];
    } else if (parts.length === 2) {
      sam = parts[0];
      sth = parts[1];
      n = parts[1];
    }

    baseChapters.push({
      id: `custom_${idx}`,
      name: n.toString(),
      sam,
      sth,
      n,
      key: `custom_${idx}`,
      qs: [],
      verifiedCount: counts.verifiedCount,
      totalCount: counts.totalCount,
    });
  });

  // 4. Attach any currently loaded questions in memory
  if (cloudQuestions.length > 0) {
    cloudQuestions.forEach((q) => {
      const rawTag = (
        q.chapterName ||
        (q as any).chapter_mapping ||
        String(q.ch || '')
      ).trim();
      const lower = rawTag.toLowerCase();
      if (lower.includes('uncategorized') || lower.includes('needs review')) {
        return;
      }
      const normKey = normalizeChapterLookupKey(rawTag);
      let target: Chapter | undefined =
        chapterMap[normKey] ||
        chapterMap[rawTag] ||
        chapterMap[normKey.replace(/>\s*chapter\s*(\d+)/i, '> $1')];
      if (!target && rawTag) {
        const parts = rawTag.split(/[>›→]/).map((s: string) => s.trim()).filter(Boolean);
        if (parts.length === 1) {
          const normSubj = normalizeSubjectAlias(parts[0]);
          target = baseChapters.find(
            (c) =>
              normalizeSubjectAlias(c.sam) === normSubj &&
              normalizeSthanaKey(c.sth) === normalizeSthanaKey('General / Full Subject')
          );
        } else if (parts.length >= 2) {
          const normSubj = normalizeSubjectAlias(parts[0]);
          const normSth = normalizeSthanaKey(parts[1]);
          const rawCh = parts.length === 2 ? parts[1] : parts.slice(2).join(' > ').trim();
          const numMatch = rawCh.match(/^(?:ch\.?|chapter)?\s*(\d+)$/i);
          const chNum = numMatch ? parseInt(numMatch[1], 10) : null;
          target = baseChapters.find(
            (c) =>
              normalizeSubjectAlias(c.sam) === normSubj &&
              normalizeSthanaKey(c.sth) === normSth &&
              ((chNum !== null && chNum > 0 && c.n === chNum) ||
                c.name.trim().toLowerCase() === rawCh.trim().toLowerCase() ||
                (parts.length === 2 && c.name.trim().toLowerCase() === 'general / all'))
          );
        }
      }
      if (target) {
        const existingIdx = target.qs.findIndex((existing) => String(existing.id) === String(q.id));
        if (existingIdx !== -1) {
          target.qs[existingIdx] = q;
        } else {
          target.qs.unshift(q);
        }
      }
    });
  }

  // Ensure returned chapters strictly exclude any Uncategorized or Needs Review entry
  return baseChapters.filter((c) => {
    const samLower = (c.sam || '').toLowerCase();
    const sthLower = (c.sth || '').toLowerCase();
    const nameLower = (c.name || '').toLowerCase();
    return (
      !samLower.includes('uncategorized') &&
      !samLower.includes('needs review') &&
      !sthLower.includes('uncategorized') &&
      !sthLower.includes('needs review') &&
      !nameLower.includes('uncategorized') &&
      !nameLower.includes('needs review')
    );
  });
}

/**
 * Builds Chapter objects from an in-memory questions list (Admin / Legacy support).
 */
export function buildChaptersFromQuestions(cloudQuestions: Question[]): Chapter[] {
  const summary: ChapterCountsSummary = {};
  cloudQuestions.forEach((q) => {
    const rawTag = extractQuestionMapping(q);
    if (!rawTag) return;
    const lower = rawTag.toLowerCase();
    if (lower.includes('uncategorized') || lower.includes('needs review')) {
      return;
    }
    if (!summary[rawTag]) {
      summary[rawTag] = { verifiedCount: 0, totalCount: 0 };
    }
    summary[rawTag].totalCount++;
    summary[rawTag].verifiedCount++;
  });

  return buildChaptersFromSummary(summary, cloudQuestions);
}

class BackendService {
  private users: UserRecord[] = [];
  private passwords: Record<string, string> = {};
  private currentUser: UserRecord | null = null;
  private questions: Question[] = [];
  private editedQuestions: Record<string, Question> = {};
  private deletedQuestionIds: Set<string> = new Set();
  private manuallyVerifiedIds: Set<string> = new Set();
  private mockBlueprint: MockBlueprintItem[] = [];
  private staffAccounts: StaffAccount[] = [];
  private syllabusTopics: SyllabusTopic[] = [];
  private studentFeedback: StudentFeedback[] = [];
  private isInitialized = false;
  private lastCloudSyncError: string | null = null;
  private lastLoadedVerifiedCount: number = 0;
  private isSyncingFromCloud: boolean = false;
  private bundledQuestionsPromise: Promise<Question[]> | null = null;
  private fullQuestionsFetchPromise: Promise<Question[]> | null = null;
  private lightweightCountsFetchPromise: Promise<ChapterCountsSummary> | null = null;

  getLastCloudSyncError(): string | null {
    return this.lastCloudSyncError;
  }

  getTotalVerifiedQuestionsCount(): number {
    return this.lastLoadedVerifiedCount;
  }

  async clearChapterCaches(): Promise<void> {
    await clearAllChapterCaches().catch(() => {});
  }

  /**
   * Loads verified questions from IndexedDB cache or static bundled questions.json.
   * Completely bypasses localStorage quota limits and ensures offline/cloud-fallback availability.
   */
  async loadBundledQuestions(): Promise<Question[]> {
    if (this.questions.length > 0) return this.questions;
    if (this.bundledQuestionsPromise) return this.bundledQuestionsPromise;

    this.bundledQuestionsPromise = (async () => {
      // 1. Check IndexedDB cache
      try {
        const cached = await getStoredQuestions();
        if (cached && cached.length > 0) {
          this.questions = cached;
          console.log(`[Backend] Loaded ${cached.length} questions from IndexedDB cache.`);
          return this.questions;
        }
      } catch (e) {
        console.warn('[Backend] IndexedDB cache read notice:', e);
      }

      // 2. Fetch static bundled questions.json from static host (GitHub Pages / Local)
      try {
        let candidateUrls: string[] = ['./questions.json', 'questions.json', './data/questions.json'];
        if (typeof window !== 'undefined' && window.location) {
          const origin = window.location.origin || '';
          const pathname = (window.location.pathname || '').replace(/\/[^/]*$/, '');
          candidateUrls = [
            `${origin}${pathname}/questions.json`,
            `${origin}${pathname}/data/questions.json`,
            './questions.json',
            'questions.json',
            './data/questions.json',
            '/bamspractice/questions.json',
            '/questions.json',
            'https://drdipali.github.io/bamspractice/questions.json',
          ];
        }

        const bust = Date.now();
        for (const url of candidateUrls) {
          try {
            const sep = url.includes('?') ? '&' : '?';
            const fetchUrl = `${url}${sep}v=${bust}`;
            const res = await fetch(fetchUrl, { cache: 'no-cache' });
            if (res.ok) {
              const data = await res.json();
              if (Array.isArray(data) && data.length > 0) {
                this.questions = data;
                await setStoredQuestions(data).catch(() => {});
                console.log(`[Backend] Loaded ${data.length} bundled questions from ${url}!`);
                return this.questions;
              }
            }
          } catch {
            // Continue to next candidate URL
          }
        }
      } catch (fetchErr) {
        console.warn('[Backend] Bundled questions fetch notice:', fetchErr);
      }

      // 3. Fallback: Try fetching charak_questions.csv if questions.json was unavailable
      try {
        const csvUrls = [
          './charak_questions.csv',
          'charak_questions.csv',
          '/bamspractice/charak_questions.csv',
          'https://drdipali.github.io/bamspractice/charak_questions.csv',
        ];
        for (const csvUrl of csvUrls) {
          try {
            const res = await fetch(csvUrl, { cache: 'no-cache' });
            if (res.ok) {
              const text = await res.text();
              if (text && text.length > 500 && !text.includes('<!DOCTYPE')) {
                const parsed = parseSpreadsheetBuffer(text, { fileName: 'Bundled CSV' });
                if (parsed.validQuestions.length > 0) {
                  const verifiedQs: Question[] = parsed.validQuestions.map((q, idx) => ({
                    ...q,
                    id: (q as any).id || `q_csv_${idx + 1}`,
                    is_chapter_verified: true,
                    isChapterVerified: true,
                  }));
                  this.questions = verifiedQs;
                  await setStoredQuestions(verifiedQs).catch(() => {});
                  console.log(`[Backend] Parsed ${verifiedQs.length} questions from ${csvUrl}!`);
                  return this.questions;
                }
              }
            }
          } catch {}
        }
      } catch (csvErr) {
        console.warn('[Backend] CSV questions fallback notice:', csvErr);
      }

      return this.questions;
    })().finally(() => {
      this.bundledQuestionsPromise = null;
    });

    return this.bundledQuestionsPromise;
  }

  private async clearLegacyAndQuestionCaches(): Promise<void> {
    await clearAllChapterCaches().catch(() => {});
    const staleKeys = [
      'verified_counts',
      'available_syllabus_data',
      'bams_chapter_counts_summary_v4',
      'bams_cache_v3',
      'bams_cache_timestamp',
      'bams_custom_questions_v3',
      'bams_custom_questions_v1',
      'bams_cloud_questions_v1',
      CUSTOM_QUESTIONS_METADATA_KEY,
      QUESTIONS_STORAGE_KEY,
    ];
    await Promise.all(staleKeys.map((k) => AsyncStorage.removeItem(k).catch(() => {})));
    if (typeof window !== 'undefined' && window.localStorage) {
      staleKeys.forEach((k) => {
        try {
          window.localStorage.removeItem(k);
        } catch {}
      });
    }
  }

  /**
   * Returns locally cached IndexedDB questions immediately for instant Admin Console rendering
   * while a parallel Supabase refresh runs in the background.
   */
  async getCachedAdminQuestions(): Promise<Question[]> {
    if (this.questions.length > 0) return [...this.questions];
    try {
      const cached = await getStoredQuestions();
      if (Array.isArray(cached) && cached.length > 0) {
        return cached
          .filter((q) => !this.deletedQuestionIds.has(String(q.id)))
          .map((q) => normalizeSupabaseQuestionRow(this.editedQuestions[String(q.id)] || q));
      }
    } catch (e) {
      console.warn('[Backend] Admin IndexedDB cache read notice:', e);
    }
    return [];
  }

  /**
   * Canonical unfiltered parallel paginated Supabase fetch for Admin Console.
   * Checks total count via `{ count: 'exact', head: true }`, then fetches all 1,000-row pages
   * in parallel (`Promise.all`) ordered by `id`, persisting to IndexedDB in the background.
   */
  private async fetchAllQuestionsUnfiltered(): Promise<Question[]> {
    if (this.fullQuestionsFetchPromise) {
      return this.fullQuestionsFetchPromise;
    }

    this.fullQuestionsFetchPromise = (async () => {
      await this.clearLegacyAndQuestionCaches();
      const client = createFreshSupabaseClient();
      const PAGE_SIZE = 1000;

      const { count, error: countError } = await client
        .from('questions')
        .select('id', { count: 'exact', head: true });

      if (countError) {
        console.error('[Supabase] questions COUNT failed:', countError);
        throw new Error(`Supabase query failed: ${countError.message}`);
      }

      let allRows: Question[] = [];
      const total = typeof count === 'number' && count > 0 ? count : 0;

      if (total > 0) {
        const offsets: number[] = [];
        for (let from = 0; from < total; from += PAGE_SIZE) {
          offsets.push(from);
        }

        // Fetch paginated batches in parallel waves of 4 so concurrent users/topics queries never starve
        const CONCURRENCY = 4;
        for (let i = 0; i < offsets.length; i += CONCURRENCY) {
          const slice = offsets.slice(i, i + CONCURRENCY);
          const waveResults = await Promise.all(
            slice.map(async (from) => {
              const { data, error } = await client
                .from('questions')
                .select('*')
                .order('id', { ascending: true })
                .range(from, from + PAGE_SIZE - 1);
              if (error) {
                throw new Error(`Supabase query failed: ${error.message}`);
              }
              return (data || []).map(normalizeSupabaseQuestionRow);
            })
          );
          waveResults.forEach((rows) => {
            allRows = allRows.concat(rows);
          });
        }
      }

      this.questions = allRows;
      this.lastLoadedVerifiedCount = allRows.length;
      if (allRows.length === 0) {
        const rlsMsg =
          'Supabase questions table currently has 0 rows (or RLS SELECT is blocked). Upload questions in Admin Panel to populate the question bank.';
        console.warn('[Supabase]', rlsMsg);
        this.lastCloudSyncError = rlsMsg;
      } else {
        this.lastCloudSyncError = null;
        void setStoredQuestions(allRows).catch(() => {});
      }

      return allRows;
    })().finally(() => {
      this.fullQuestionsFetchPromise = null;
    });

    return this.fullQuestionsFetchPromise;
  }

  async syncFromCloud(force = false): Promise<{ count: number; error?: string }> {
    if (this.isSyncingFromCloud) {
      return { count: this.questions.length };
    }
    if (!force && this.questions.length > 0) {
      return { count: this.questions.length };
    }

    this.isSyncingFromCloud = true;
    this.lastCloudSyncError = null;

    try {
      // Student & Admin unified sync: fetch 100% of live rows from Supabase with zero local JSON fallback
      if (isRemoteSupabaseConfigured()) {
        await this.fetchAllQuestionsUnfiltered();
        await this.getChapterCountsSummary(true).catch(() => {});
        return {
          count: this.questions.length,
          error: this.lastCloudSyncError || undefined,
        };
      }

      if (this.questions.length === 0) {
        await this.loadBundledQuestions();
      }
      this.lastCloudSyncError = null;
      return { count: this.questions.length };
    } catch (err: any) {
      const msg = err?.message || 'Failed to sync questions from Supabase.';
      console.warn('[CloudSync Error]:', msg);
      this.lastCloudSyncError = msg;
      return { count: this.questions.length, error: msg };
    } finally {
      this.isSyncingFromCloud = false;
    }
  }

  private async syncStaffAccountsRemote(): Promise<void> {
    if (!isRemoteSupabaseConfigured()) return;
    try {
      const supaClient = getResilientSupabaseClient(false);
      const { data: supaStaff, error: staffErr } = await supaClient.from('staff_accounts').select('*');
      if (!staffErr && supaStaff && supaStaff.length > 0) {
        this.staffAccounts = supaStaff;
        this.staffAccounts.forEach((sa) => {
          if (sa.username && sa.passcode) {
            this.passwords[sa.username.toLowerCase()] = sa.passcode;
          }
        });
        await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});
        await AsyncStorage.setItem(PASSWORDS_KEY, JSON.stringify(this.passwords)).catch(() => {});
      }
    } catch (supaErr) {
      console.warn('[Backend] staff_accounts remote sync notice:', supaErr);
    }
  }

  private async initialize() {
    if (this.isInitialized) return;

    try {
      // 1. Users (instant local storage load — never blocked by questions download)
      const storedUsers = await AsyncStorage.getItem(USERS_STORAGE_KEY).catch(() => null);
      if (storedUsers) {
        this.users = JSON.parse(storedUsers);
      } else {
        this.users = [...SEED_USERS];
        await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});
      }

      // 2. Passwords & Staff Accounts
      const storedPasswords = await AsyncStorage.getItem(PASSWORDS_KEY).catch(() => null);
      if (storedPasswords) {
        this.passwords = JSON.parse(storedPasswords);
      } else {
        this.passwords = { ...DEFAULT_PASSWORDS };
        await AsyncStorage.setItem(PASSWORDS_KEY, JSON.stringify(this.passwords)).catch(() => {});
      }

      const storedStaff = await AsyncStorage.getItem(STAFF_ACCOUNTS_KEY).catch(() => null);
      if (storedStaff) {
        this.staffAccounts = JSON.parse(storedStaff);
      } else {
        this.staffAccounts = [...DEFAULT_STAFF_ACCOUNTS];
        await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});
      }

      // Populate passwords from staff accounts and refresh remote staff in background
      this.staffAccounts.forEach((sa) => {
        if (sa.username && sa.passcode) {
          this.passwords[sa.username.toLowerCase()] = sa.passcode;
        }
      });
      void this.syncStaffAccountsRemote();

      // Ensure Admin user and password are consistently kept up-to-date
      let admin = this.users.find(
        (u) =>
          u.role === 'admin' ||
          u.email.toLowerCase() === 'admin@bams.com' ||
          (u.phone && u.phone.replace(/[^0-9]/g, '').slice(-10) === '7798660051')
      );
      if (admin) {
        admin.phone = '7798660051';
        admin.role = 'admin';
      } else {
        admin = {
          id: 'user_admin_001',
          email: 'admin@bams.com',
          phone: '7798660051',
          role: 'admin',
          createdAt: new Date().toISOString(),
          lastActive: new Date().toISOString(),
          quizCount: 2,
          quizzes: [],
        };
        this.users.unshift(admin);
      }
      this.passwords['admin@bams.com'] = 'iamthebest@999';
      this.passwords['7798660051'] = 'iamthebest@999';
      await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});
      await AsyncStorage.setItem(PASSWORDS_KEY, JSON.stringify(this.passwords)).catch(() => {});

      // 3. Current Session (restored instantaneously)
      const storedSession = await AsyncStorage.getItem(SESSION_STORAGE_KEY).catch(() => null);
      if (storedSession) {
        const parsed = JSON.parse(storedSession);
        const user = this.users.find((u) => u.id === parsed.id || u.email === parsed.email);
        if (user) {
          this.currentUser = user;
        }
      }

      // 4. Local edit/delete/verified question metadata only (never block login/startup downloading full questions)
      const editedStored = await AsyncStorage.getItem('bams_edited_questions_v1').catch(() => null);
      const deletedStored = await AsyncStorage.getItem('bams_deleted_questions_v1').catch(() => null);
      const manualStored = await AsyncStorage.getItem(MANUALLY_VERIFIED_KEY).catch(() => null);

      if (editedStored) {
        try {
          this.editedQuestions = JSON.parse(editedStored);
        } catch {}
      }

      if (deletedStored) {
        try {
          this.deletedQuestionIds = new Set(JSON.parse(deletedStored));
        } catch {}
      }

      if (manualStored) {
        try {
          this.manuallyVerifiedIds = new Set(JSON.parse(manualStored));
        } catch {}
      }
      Object.keys(this.editedQuestions).forEach((id) => this.manuallyVerifiedIds.add(id));

      // 5. Mock Blueprint
      const storedBlueprint = await AsyncStorage.getItem(MOCK_BLUEPRINT_STORAGE_KEY).catch(() => null);
      if (storedBlueprint) {
        try {
          this.mockBlueprint = JSON.parse(storedBlueprint);
        } catch {
          this.mockBlueprint = [...DEFAULT_MOCK_BLUEPRINT];
        }
      } else {
        this.mockBlueprint = [...DEFAULT_MOCK_BLUEPRINT];
        await AsyncStorage.setItem(MOCK_BLUEPRINT_STORAGE_KEY, JSON.stringify(this.mockBlueprint)).catch(() => {});
      }

      // 6. Student Feedback & Testimonials local fallback cache
      const storedFeedback = await AsyncStorage.getItem(STUDENT_FEEDBACK_STORAGE_KEY).catch(() => null);
      if (storedFeedback) {
        try {
          const parsedFeedback = JSON.parse(storedFeedback);
          if (Array.isArray(parsedFeedback)) {
            this.studentFeedback = parsedFeedback;
          }
        } catch {}
      }
    } catch (e) {
      console.warn('Backend initialization error:', e);
      this.users = [...SEED_USERS];
      this.passwords = { ...DEFAULT_PASSWORDS };
      this.mockBlueprint = [...DEFAULT_MOCK_BLUEPRINT];
    }

    this.isInitialized = true;
  }

  // ==========================================
  // AUTHENTICATION & USERS
  // ==========================================

  async signUp(email: string, password: string, phone?: string): Promise<UserRecord> {
    await this.initialize();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }
    if (normalizedEmail === 'admin@bams.com') {
      throw new Error('This email is reserved for System Administration. Please Log In directly.');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    const cleanPhone = phone ? phone.replace(/[^0-9]/g, '') : undefined;
    if (cleanPhone && cleanPhone.length < 10) {
      throw new Error('Please enter a valid 10-digit mobile number.');
    }
    if (cleanPhone && cleanPhone.slice(-10) === '7798660051') {
      throw new Error('This mobile number is reserved for System Administration. Please Log In directly.');
    }

    const existingEmail = this.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (existingEmail) {
      throw new Error('An account with this email already exists. Please log in.');
    }

    if (cleanPhone) {
      const existingPhone = this.users.find(
        (u) =>
          u.phone &&
          u.phone.replace(/[^0-9]/g, '').slice(-10) === cleanPhone.slice(-10)
      );
      if (existingPhone) {
        throw new Error('An account with this mobile number already exists. Please log in.');
      }
    }

    const nowIso = new Date().toISOString();
    const newUser: UserRecord = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      email: normalizedEmail,
      phone: cleanPhone ? cleanPhone.slice(-10) : undefined,
      role: 'student',
      createdAt: nowIso,
      lastActive: nowIso,
      quizCount: 0,
      quizzes: [],
      trial_starts_at: nowIso,
      access_status: 'trial',
    };

    this.users.unshift(newUser);
    this.passwords[normalizedEmail] = password;
    if (cleanPhone) {
      this.passwords[cleanPhone.slice(-10)] = password;
    }
    this.currentUser = newUser;

    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users));
    await AsyncStorage.setItem(PASSWORDS_KEY, JSON.stringify(this.passwords));
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newUser));

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        await client.from('users').upsert({
          id: newUser.id,
          email: newUser.email,
          phone: newUser.phone,
          role: 'student',
          trial_starts_at: nowIso,
          access_status: 'trial',
          created_at: nowIso,
          last_active: nowIso,
        });
      } catch (e) {
        console.warn('[Backend] Supabase user registration notice:', e);
      }
    }

    return newUser;
  }

  async logIn(identifier: string, password: string): Promise<UserRecord> {
    await this.initialize();

    const normalized = identifier.trim().toLowerCase();
    const digitsOnly = identifier.replace(/[^0-9]/g, '');

    if (!normalized) {
      throw new Error('Please enter your email, mobile number, or staff username.');
    }

    // 1. Super Admin Login
    const isAdminLogin =
      digitsOnly === '7798660051' ||
      digitsOnly.slice(-10) === '7798660051' ||
      normalized === 'admin@bams.com';

    if (isAdminLogin) {
      if (password !== 'iamthebest@999') {
        throw new Error('Incorrect Admin password. Please try again.');
      }
      let admin = this.users.find(
        (u) =>
          u.role === 'admin' ||
          u.role === 'super_admin' ||
          u.email.toLowerCase() === 'admin@bams.com' ||
          (u.phone && u.phone.replace(/[^0-9]/g, '').slice(-10) === '7798660051')
      );
      if (!admin) {
        admin = {
          id: 'user_admin_001',
          email: 'admin@bams.com',
          phone: '7798660051',
          name: 'Super Admin',
          role: 'super_admin',
          createdAt: new Date().toISOString(),
          lastActive: new Date().toISOString(),
          quizCount: 2,
          quizzes: [],
          access_status: 'active',
        };
        this.users.unshift(admin);
      }
      admin.role = 'super_admin';
      admin.phone = '7798660051';
      admin.lastActive = new Date().toISOString();
      this.currentUser = admin;

      await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users));
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(admin));
      return admin;
    }

    // 2. Question Editor / Staff Account Login
    let staffMatch = this.staffAccounts.find(
      (sa) => sa.username.toLowerCase() === normalized
    );
    if (!staffMatch && isRemoteSupabaseConfigured()) {
      await this.syncStaffAccountsRemote();
      staffMatch = this.staffAccounts.find(
        (sa) => sa.username.toLowerCase() === normalized
      );
    }
    if (staffMatch) {
      if (!staffMatch.is_active) {
        throw new Error('This Question Editor account has been disabled or revoked by Super Admin.');
      }
      if (staffMatch.passcode !== password) {
        throw new Error('Incorrect passcode for Question Editor. Please try again.');
      }

      let editorUser = this.users.find(
        (u) => u.username?.toLowerCase() === normalized || u.id === staffMatch.id
      );
      if (!editorUser) {
        editorUser = {
          id: staffMatch.id,
          name: staffMatch.name,
          username: staffMatch.username,
          email: staffMatch.username.includes('@') ? staffMatch.username : `${staffMatch.username}@bams.editor`,
          role: staffMatch.role,
          createdAt: staffMatch.created_at,
          lastActive: new Date().toISOString(),
          quizCount: 0,
          quizzes: [],
          access_status: 'active',
        };
        this.users.unshift(editorUser);
      } else {
        editorUser.role = staffMatch.role;
        editorUser.name = staffMatch.name;
        editorUser.username = staffMatch.username;
        editorUser.lastActive = new Date().toISOString();
      }
      this.currentUser = editorUser;
      await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users));
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(editorUser));
      return editorUser;
    }

    // 3. Regular Student Login (Match by email or 10-digit mobile number)
    const user = this.users.find((u) => {
      if (u.email.toLowerCase() === normalized) return true;
      if (
        digitsOnly.length >= 10 &&
        u.phone &&
        u.phone.replace(/[^0-9]/g, '').slice(-10) === digitsOnly.slice(-10)
      ) {
        return true;
      }
      return false;
    });

    if (!user) {
      throw new Error(
        'No account found with this email, mobile, or editor username. Please check your details or Sign Up.'
      );
    }

    // Verify password against email or phone key
    const savedPassword =
      this.passwords[user.email.toLowerCase()] ||
      (user.phone ? this.passwords[user.phone.slice(-10)] : undefined) ||
      this.passwords[normalized] ||
      (digitsOnly ? this.passwords[digitsOnly.slice(-10)] : undefined);

    if (savedPassword && savedPassword !== password) {
      throw new Error('Incorrect password. Please try again.');
    }

    // Ensure trial_starts_at and access_status are present for older student records
    if (!user.trial_starts_at && user.role !== 'admin' && user.role !== 'super_admin') {
      user.trial_starts_at = user.createdAt || new Date().toISOString();
      user.access_status = user.access_status || 'trial';
    }

    user.lastActive = new Date().toISOString();
    this.currentUser = user;

    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users));
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));

    return user;
  }

  async logOut(): Promise<void> {
    await this.initialize();
    this.currentUser = null;
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
  }

  async getCurrentUser(): Promise<UserRecord | null> {
    await this.initialize();
    return this.currentUser;
  }

  async recordQuizAttempt(
    userId: string,
    attemptData: Omit<QuizAttemptRecord, 'id'>
  ): Promise<void> {
    await this.initialize();

    const user = this.users.find((u) => u.id === userId || u.email === this.currentUser?.email);
    if (!user) return;

    const newAttempt: QuizAttemptRecord = {
      id: `quiz_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      ...attemptData,
    };

    user.quizzes.unshift(newAttempt);
    user.quizCount = user.quizzes.length;
    user.lastActive = new Date().toISOString();

    if (this.currentUser && this.currentUser.id === user.id) {
      this.currentUser = { ...user };
    }

    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users));
    if (this.currentUser) {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.currentUser));
    }
  }

  private mapRemoteUserRow(row: any, existing?: UserRecord): UserRecord {
    const resolvedNote = row.payment_note ?? row.access_request_note ?? existing?.payment_note ?? existing?.access_request_note ?? null;
    const rawStatus = row.access_status || existing?.access_status || 'trial';
    const normalizedStatus = rawStatus === 'requested' ? 'pending' : rawStatus;
    return {
      ...(existing || {}),
      id: row.id || existing?.id || `usr_${Date.now()}`,
      email: row.email || existing?.email || '',
      phone: row.phone ?? existing?.phone,
      name: row.name ?? existing?.name,
      username: row.username ?? existing?.username,
      role: row.role || existing?.role || 'student',
      createdAt: row.created_at || row.createdAt || existing?.createdAt || new Date().toISOString(),
      lastActive: row.last_active || row.lastActive || existing?.lastActive || new Date().toISOString(),
      quizCount: existing?.quizCount ?? 0,
      quizzes: existing?.quizzes ?? [],
      trial_starts_at: row.trial_starts_at ?? existing?.trial_starts_at,
      subscription_expires_at: row.subscription_expires_at ?? existing?.subscription_expires_at ?? null,
      access_status: normalizedStatus as UserRecord['access_status'],
      access_requested_at: row.access_requested_at ?? existing?.access_requested_at ?? null,
      payment_note: resolvedNote,
      access_request_note: resolvedNote,
    };
  }

  async getAllUsers(): Promise<UserRecord[]> {
    await this.initialize();

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { data, error } = await client
        .from('users')
        .select('*')
        .order('access_requested_at', { ascending: false, nullsFirst: false });

      if (error) {
        throw new Error(`Failed to fetch users from Supabase: ${error.message}`);
      }

      if (data) {
        const byId = new Map<string, UserRecord>();
        const byEmail = new Map<string, UserRecord>();
        this.users.forEach((u) => {
          byId.set(u.id, u);
          if (u.email) byEmail.set(u.email.toLowerCase(), u);
        });

        const mergedRemote = data.map((row: any) => {
          const existing = byId.get(row.id) || (row.email ? byEmail.get(String(row.email).toLowerCase()) : undefined);
          return this.mapRemoteUserRow(row, existing);
        });

        const seenIds = new Set(mergedRemote.map((u) => u.id));
        const seenEmails = new Set(mergedRemote.map((u) => u.email.toLowerCase()));
        const localOnly = this.users.filter(
          (u) => !seenIds.has(u.id) && !seenEmails.has(u.email.toLowerCase())
        );

        this.users = [...mergedRemote, ...localOnly];
        await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});
      }
    }

    return [...this.users];
  }

  /**
   * Queries Supabase directly for all users awaiting Super Admin approval (access_status = 'pending' or legacy 'requested')
   */
  async getPendingAccessRequests(): Promise<UserRecord[]> {
    await this.initialize();

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('users')
        .select('*')
        .in('access_status', ['pending', 'requested'])
        .order('access_requested_at', { ascending: false, nullsFirst: false });

      if (error) {
        throw new Error(`Failed to query pending access requests: ${error.message}`);
      }

      const byId = new Map(this.users.map((u) => [u.id, u]));
      return (data || []).map((row: any) => this.mapRemoteUserRow(row, byId.get(row.id)));
    }

    return this.users
      .filter((u) => u.access_status === 'pending' || u.access_status === 'requested')
      .sort((a, b) => {
        const ta = a.access_requested_at ? new Date(a.access_requested_at).getTime() : 0;
        const tb = b.access_requested_at ? new Date(b.access_requested_at).getTime() : 0;
        return tb - ta;
      });
  }

  /**
   * Anti-Tamper Server Time Check
   * Queries Supabase via REST HEAD or RPC to obtain authentic UTC server clock,
   * falling back to local client clock only when completely offline.
   */
  async getServerTime(): Promise<number> {
    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        // Try RPC if configured
        const { data, error } = await client.rpc('get_server_time');
        if (!error && data) {
          const t = new Date(data).getTime();
          if (!isNaN(t)) return t;
        }
        // Fallback: fetch response header 'date' from Supabase REST endpoint
        const res = await fetchWithSupabaseRetry(
          `${SUPABASE_CONFIG.url}/rest/v1/`,
          {
            method: 'HEAD',
            headers: { apikey: SUPABASE_CONFIG.anonKey },
          },
          true
        );
        const serverDate = res.headers.get('date');
        if (serverDate) {
          const t = new Date(serverDate).getTime();
          if (!isNaN(t)) return t;
        }
      } catch (e) {
        // Fallback to local clock
      }
    }
    return Date.now();
  }

  /**
   * Evaluates student access based on 24-hour trial and 1-12 month subscriptions.
   * Access condition:
   * (now < trial_starts_at + 24 hours) OR (subscription_expires_at IS NOT NULL AND now < subscription_expires_at).
   */
  checkStudentAccess(user: UserRecord | null, serverTimeMs?: number): {
    hasAccess: boolean;
    status: 'trial' | 'active' | 'pending' | 'requested' | 'locked';
    remainingMs: number;
    trialEndsAt?: string;
    expiresAt?: string;
    note?: string;
  } {
    if (!user) {
      return { hasAccess: false, status: 'locked', remainingMs: 0 };
    }

    // Super Admins and Question Editors always have full access
    if (
      user.role === 'admin' ||
      user.role === 'super_admin' ||
      user.role === 'question_editor' ||
      isUserAdmin(user)
    ) {
      return { hasAccess: true, status: 'active', remainingMs: Infinity };
    }

    const now = serverTimeMs || Date.now();

    // 1. Check Paid / Granted Subscription
    if (user.subscription_expires_at) {
      const expiresMs = new Date(user.subscription_expires_at).getTime();
      if (!isNaN(expiresMs) && now < expiresMs) {
        return {
          hasAccess: true,
          status: 'active',
          remainingMs: expiresMs - now,
          expiresAt: user.subscription_expires_at,
        };
      }
    }

    // 2. Explicitly locked by Super Admin
    if (user.access_status === 'locked') {
      return {
        hasAccess: false,
        status: 'locked',
        remainingMs: 0,
        note: user.payment_note || user.access_request_note || undefined,
      };
    }

    // 3. Check 24-Hour Free Trial
    const trialStartIso = user.trial_starts_at || user.createdAt || new Date(now).toISOString();
    const trialStartMs = new Date(trialStartIso).getTime();
    const trialEndMs = trialStartMs + 24 * 60 * 60 * 1000;

    if (now < trialEndMs) {
      return {
        hasAccess: true,
        status: 'trial',
        remainingMs: trialEndMs - now,
        trialEndsAt: new Date(trialEndMs).toISOString(),
      };
    }

    // 4. Trial expired and student submitted access request
    if (user.access_status === 'pending' || user.access_status === 'requested') {
      return {
        hasAccess: false,
        status: 'pending',
        remainingMs: 0,
        note: user.payment_note || user.access_request_note || undefined,
      };
    }

    // 5. Expired trial / locked
    return {
      hasAccess: false,
      status: 'locked',
      remainingMs: 0,
    };
  }

  /**
   * Student sends "Request Access from Admin" with optional UPI / payment note.
   * Persists to Supabase first (throwing visibly on any RLS/network rejection),
   * then updates local cache and triggers non-blocking FormSubmit email alert.
   */
  async requestStudentAccess(userId: string, note?: string): Promise<UserRecord> {
    await this.initialize();
    const user = this.users.find((u) => u.id === userId || u.email === userId);
    if (!user) throw new Error('Student account not found.');

    const nowIso = new Date().toISOString();
    const cleanNote = note && note.trim() ? note.trim() : null;

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const updateFields = {
        access_status: 'pending',
        access_requested_at: nowIso,
        payment_note: cleanNote,
        access_request_note: cleanNote,
        last_active: nowIso,
      };

      const { data: updatedRows, error: updateErr } = await client
        .from('users')
        .update(updateFields)
        .eq('id', user.id)
        .select();

      if (updateErr) {
        throw new Error(`Supabase rejected your access request: ${updateErr.message}`);
      }

      if (!updatedRows || updatedRows.length === 0) {
        // Row may not yet exist in remote users (e.g. legacy/seeded student) -> upsert cleanly
        const { data: upsertedRows, error: upsertErr } = await client
          .from('users')
          .upsert(
            {
              id: user.id,
              email: user.email,
              phone: user.phone || null,
              name: user.name || null,
              role: user.role || 'student',
              trial_starts_at: user.trial_starts_at || user.createdAt || nowIso,
              created_at: user.createdAt || nowIso,
              ...updateFields,
            },
            { onConflict: 'id' }
          )
          .select();

        if (upsertErr) {
          throw new Error(`Supabase rejected saving your access request: ${upsertErr.message}`);
        }
        if (!upsertedRows || upsertedRows.length === 0) {
          throw new Error(
            'Access request could not be saved in Supabase (blocked by RLS policy or missing user row).'
          );
        }
      }
    }

    // Confirmed saved -> commit to local memory & AsyncStorage
    user.access_status = 'pending';
    user.access_requested_at = nowIso;
    user.payment_note = cleanNote;
    user.access_request_note = cleanNote;

    if (this.currentUser && (this.currentUser.id === user.id || this.currentUser.email === user.email)) {
      this.currentUser = { ...user };
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.currentUser)).catch(() => {});
    }
    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});

    // Non-blocking background email alert to Admin via FormSubmit
    try {
      const requestedAtIst = `${new Date(nowIso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })} IST`;
      const studentIdentity = [
        user.name?.trim(),
        user.email,
        user.phone ? `+91 ${user.phone}` : null,
      ]
        .filter(Boolean)
        .join(' • ');

      await fetch('https://formsubmit.co/ajax/dipalichaudhari929@gmail.com', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          _subject: 'New BAMS Practice Access Request',
          Student: studentIdentity || user.id,
          Payment_Reference: cleanNote || 'None provided',
          Requested_At: requestedAtIst,
        }),
      });
    } catch (emailErr) {
      console.warn('[Backend] Admin email alert failed (non-blocking):', emailErr);
    }

    return { ...user };
  }

  /**
   * Super Admin grants or extends 1–12 months subscription to a student
   */
  async grantSubscription(userId: string, months: number, upiReference?: string): Promise<UserRecord> {
    await this.initialize();
    const user = this.users.find((u) => u.id === userId || u.email === userId);
    if (!user) throw new Error('User not found.');

    const serverNow = await this.getServerTime();
    let baseMs = serverNow;

    // If currently active and in the future, extend from existing expiry date
    if (user.subscription_expires_at) {
      const curExpires = new Date(user.subscription_expires_at).getTime();
      if (!isNaN(curExpires) && curExpires > serverNow) {
        baseMs = curExpires;
      }
    }

    const expiryDate = new Date(baseMs);
    expiryDate.setMonth(expiryDate.getMonth() + months);
    const expiryIso = expiryDate.toISOString();

    const cleanUpi = upiReference ? upiReference.trim() : '';
    const updatedNote = cleanUpi
      ? (user.payment_note || user.access_request_note)
        ? `${user.payment_note || user.access_request_note} | Admin Verified UPI: ${cleanUpi}`
        : `Admin Verified UPI: ${cleanUpi}`
      : (user.payment_note ?? user.access_request_note ?? null);

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const updatePayload: Record<string, any> = {
        subscription_expires_at: expiryIso,
        access_status: 'active',
      };
      if (cleanUpi) {
        updatePayload.payment_note = updatedNote;
        updatePayload.access_request_note = updatedNote;
      }
      const { error } = await client
        .from('users')
        .upsert(
          {
            id: user.id,
            email: user.email,
            phone: user.phone || null,
            name: user.name || null,
            role: user.role || 'student',
            ...updatePayload,
          },
          { onConflict: 'id' }
        );
      if (error) {
        throw new Error(`Failed to save subscription approval in Supabase: ${error.message}`);
      }
    }

    user.subscription_expires_at = expiryIso;
    user.access_status = 'active';
    if (cleanUpi) {
      user.payment_note = updatedNote;
      user.access_request_note = updatedNote;
    }

    if (this.currentUser && (this.currentUser.id === user.id || this.currentUser.email === user.email)) {
      this.currentUser = { ...user };
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.currentUser)).catch(() => {});
    }

    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});

    return user;
  }

  /**
   * Super Admin locks or revokes student access
   */
  async revokeAccess(userId: string): Promise<UserRecord> {
    await this.initialize();
    const user = this.users.find((u) => u.id === userId || u.email === userId);
    if (!user) throw new Error('User not found.');

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { error } = await client
        .from('users')
        .upsert(
          {
            id: user.id,
            email: user.email,
            phone: user.phone || null,
            name: user.name || null,
            role: user.role || 'student',
            subscription_expires_at: null,
            access_status: 'locked',
          },
          { onConflict: 'id' }
        );
      if (error) {
        throw new Error(`Failed to lock account in Supabase: ${error.message}`);
      }
    }

    user.subscription_expires_at = null;
    user.access_status = 'locked';

    if (this.currentUser && (this.currentUser.id === user.id || this.currentUser.email === user.email)) {
      this.currentUser = { ...user };
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.currentUser)).catch(() => {});
    }

    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});

    return user;
  }

  /**
   * Refreshes the user record from cloud database (e.g. for student Refresh Status button)
   */
  async refreshUserProfile(userId: string): Promise<UserRecord> {
    await this.initialize();
    let user = this.users.find((u) => u.id === userId || u.email === userId);

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { data, error } = await client
        .from('users')
        .select('*')
        .or(`id.eq.${userId},email.eq.${userId}`)
        .maybeSingle();

      if (error) {
        throw new Error(`Failed to refresh status from Supabase: ${error.message}`);
      }

      if (data) {
        user = this.mapRemoteUserRow(data, user);
        const idx = this.users.findIndex((u) => u.id === user!.id || u.email === user!.email);
        if (idx >= 0) this.users[idx] = user;
        else this.users.unshift(user);
        await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});
      }
    }

    if (user && this.currentUser && (this.currentUser.id === user.id || this.currentUser.email === user.email)) {
      this.currentUser = { ...user };
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.currentUser)).catch(() => {});
    }

    return user || this.currentUser!;
  }

  // ==========================================
  // STAFF ACCOUNTS & QUESTION EDITOR MANAGEMENT
  // ==========================================

  async getStaffAccounts(): Promise<StaffAccount[]> {
    await this.initialize();
    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        const { data, error } = await client.from('staff_accounts').select('*');
        if (!error && data && data.length > 0) {
          this.staffAccounts = data;
          await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});
        }
      } catch (e) {}
    }
    return [...this.staffAccounts];
  }

  async createStaffAccount(data: { name: string; username: string; passcode: string }): Promise<StaffAccount> {
    await this.initialize();
    const cleanUsername = data.username.trim().toLowerCase();
    const cleanName = data.name.trim();
    const cleanPasscode = data.passcode.trim();

    if (!cleanName || !cleanUsername || !cleanPasscode) {
      throw new Error('Please fill in Name, Username, and Passcode.');
    }

    if (this.staffAccounts.some((sa) => sa.username.toLowerCase() === cleanUsername)) {
      throw new Error(`An account with username "${cleanUsername}" already exists.`);
    }

    const newStaff: StaffAccount = {
      id: `staff_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: cleanName,
      username: cleanUsername,
      passcode: cleanPasscode,
      role: 'question_editor',
      is_active: true,
      created_at: new Date().toISOString(),
    };

    this.staffAccounts.push(newStaff);
    this.passwords[cleanUsername] = cleanPasscode;
    await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});
    await AsyncStorage.setItem(PASSWORDS_KEY, JSON.stringify(this.passwords)).catch(() => {});

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        await client.from('staff_accounts').insert({
          id: newStaff.id,
          name: newStaff.name,
          username: newStaff.username,
          passcode: newStaff.passcode,
          role: newStaff.role,
          is_active: true,
          created_at: newStaff.created_at,
        });
      } catch (e) {
        console.warn('[Backend] Supabase create staff_account notice:', e);
      }
    }

    return newStaff;
  }

  async toggleStaffAccountStatus(id: string, isActive: boolean): Promise<void> {
    await this.initialize();
    const sa = this.staffAccounts.find((a) => a.id === id);
    if (!sa) return;

    sa.is_active = isActive;
    await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        await client.from('staff_accounts').update({ is_active: isActive }).eq('id', id);
      } catch (e) {
        console.warn('[Backend] Supabase update staff_account notice:', e);
      }
    }
  }

  async deleteStaffAccount(id: string): Promise<void> {
    await this.initialize();
    this.staffAccounts = this.staffAccounts.filter((a) => a.id !== id);
    await AsyncStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(this.staffAccounts)).catch(() => {});

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        await client.from('staff_accounts').delete().eq('id', id);
      } catch (e) {}
    }
  }

  /**
   * Returns how many questions were added or uploaded by this editor
   */
  getEditorQuestionCount(editorNameOrUsername: string): number {
    const target = editorNameOrUsername.toLowerCase().trim();
    return this.questions.filter((q) => {
      const creator = (q.created_by || q.createdBy || '').toLowerCase().trim();
      return creator === target;
    }).length;
  }

  // ==========================================
  // CLOUD QUESTIONS COLLECTION (CMS)
  // ==========================================

  async getQuestions(force = false): Promise<Question[]> {
    await this.initialize();
    if (isRemoteSupabaseConfigured()) {
      if (force || this.questions.length === 0) {
        await this.fetchAllQuestionsUnfiltered().catch((err) => {
          this.lastCloudSyncError = err?.message || 'Failed to load questions from Supabase.';
        });
      }
    } else if (this.questions.length === 0) {
      await this.loadBundledQuestions().catch(() => {});
      if (this.deletedQuestionIds.size > 0 || Object.keys(this.editedQuestions).length > 0) {
        this.questions = this.questions
          .filter((q) => !this.deletedQuestionIds.has(String(q.id)))
          .map((q) => normalizeSupabaseQuestionRow(this.editedQuestions[String(q.id)] || q));
      }
    }
    return [...this.questions];
  }

  /**
   * Builds the live chapter counts summary in under 1 second by fetching ONLY
   * `id, chapter_mapping, chapterName, ch` in parallel (`Promise.all`) after checking count.
   * Never downloads full question stems/options/explanations just to count chapters.
   */
  async getChapterCountsSummary(_force = false): Promise<ChapterCountsSummary> {
    if (this.lightweightCountsFetchPromise) {
      return this.lightweightCountsFetchPromise;
    }

    this.lightweightCountsFetchPromise = (async () => {
      await this.clearLegacyAndQuestionCaches();

      // 1. Remote Supabase: parallel lightweight column-only batches
      if (isRemoteSupabaseConfigured()) {
        try {
          const client = createFreshSupabaseClient();
          const PAGE_SIZE = 1000;

          const { count, error: countError } = await client
            .from('questions')
            .select('id', { count: 'exact', head: true });

          if (countError) {
            throw new Error(`Supabase count failed: ${countError.message}`);
          }

          const total = typeof count === 'number' && count > 0 ? count : 0;
          let lightweightRows: any[] = [];

          if (total > 0) {
            const offsets: number[] = [];
            for (let from = 0; from < total; from += PAGE_SIZE) {
              offsets.push(from);
            }

            const batchResults = await Promise.all(
              offsets.map(async (from) => {
                const { data, error } = await client
                  .from('questions')
                  .select('id, chapter_mapping, chapterName, ch')
                  .order('id', { ascending: true })
                  .range(from, from + PAGE_SIZE - 1);
                if (error) {
                  throw new Error(`Supabase lightweight count query failed: ${error.message}`);
                }
                return data || [];
              })
            );
            lightweightRows = batchResults.flat();
          }

          const summary: ChapterCountsSummary = {};
          const keyMap = new Map<string, string>();

          lightweightRows.forEach((row: any) => {
            const rawTag = extractQuestionMapping(row);
            if (!rawTag) return;
            const lowerTag = rawTag.toLowerCase();
            if (lowerTag.includes('uncategorized') || lowerTag.includes('needs review')) {
              return;
            }
            const groupKey = keyMap.get(lowerTag) || rawTag;
            if (!keyMap.has(lowerTag)) keyMap.set(lowerTag, groupKey);
            if (!summary[groupKey]) summary[groupKey] = { verifiedCount: 0, totalCount: 0 };
            summary[groupKey].totalCount++;
            summary[groupKey].verifiedCount++;
          });

          this.lastLoadedVerifiedCount = lightweightRows.length || total;
          if (lightweightRows.length === 0) {
            this.lastCloudSyncError =
              'Supabase questions table currently has 0 rows (or RLS SELECT is blocked). Upload questions in Admin Panel to populate the question bank.';
          } else {
            this.lastCloudSyncError = null;
          }
          return summary;
        } catch (err: any) {
          const msg = err?.message || 'Failed to fetch live chapter counts from Supabase.';
          console.error('[Backend] Error fetching remote chapter summary:', msg);
          this.lastCloudSyncError = msg;
          this.lastLoadedVerifiedCount = 0;
          return {};
        }
      }

      // 2. Offline / Local E2E fallback when Supabase is not configured in environment
      if (this.questions.length === 0) {
        const storedFromIdb = await getStoredQuestions().catch(() => null);
        if (Array.isArray(storedFromIdb) && storedFromIdb.length > 0) {
          this.questions = storedFromIdb
            .filter((q) => !this.deletedQuestionIds.has(String(q.id)))
            .map((q) => {
              const edited = this.editedQuestions[String(q.id)];
              return normalizeSupabaseQuestionRow(edited || q);
            });
        }
      }
      if (this.questions.length === 0) {
        await this.loadBundledQuestions().catch(() => {});
      }

      if (this.questions.length > 0) {
        const summary: ChapterCountsSummary = {};
        const keyMap = new Map<string, string>();
        let localTotalCount = 0;
        this.questions.forEach((q) => {
          const rawTag = extractQuestionMapping(q);
          if (!rawTag) return;
          const lowerTag = rawTag.toLowerCase();
          if (lowerTag.includes('uncategorized') || lowerTag.includes('needs review')) {
            return;
          }
          const groupKey = keyMap.get(lowerTag) || rawTag;
          if (!keyMap.has(lowerTag)) keyMap.set(lowerTag, groupKey);
          if (!summary[groupKey]) summary[groupKey] = { verifiedCount: 0, totalCount: 0 };
          summary[groupKey].totalCount++;
          summary[groupKey].verifiedCount++;
          localTotalCount++;
        });
        this.lastLoadedVerifiedCount = localTotalCount || this.questions.length;
        return summary;
      }

      return {};
    })().finally(() => {
      this.lightweightCountsFetchPromise = null;
    });

    return this.lightweightCountsFetchPromise;
  }

  /**
   * Fetches full question rows only for specific question IDs (e.g., saved bookmarks).
   */
  async getQuestionsByIds(ids: (string | number)[]): Promise<Question[]> {
    await this.initialize();
    if (!ids || ids.length === 0) return [];

    const idSet = new Set(ids.map((id) => String(id)));
    const foundMap = new Map<string, Question>();
    this.questions.forEach((q) => {
      const sId = String(q.id);
      if (idSet.has(sId)) {
        foundMap.set(sId, q);
      }
    });

    const missingIds = Array.from(idSet).filter((id) => !foundMap.has(id));
    if (missingIds.length > 0) {
      if (isRemoteSupabaseConfigured()) {
        try {
          const client = createFreshSupabaseClient();
          const CHUNK = 100;
          const chunks: string[][] = [];
          for (let i = 0; i < missingIds.length; i += CHUNK) {
            chunks.push(missingIds.slice(i, i + CHUNK));
          }
          const chunkResults = await Promise.all(
            chunks.map(async (chunk) => {
              const { data, error } = await client
                .from('questions')
                .select('*')
                .in('id', chunk);
              if (error || !data) return [];
              return data.map(normalizeSupabaseQuestionRow);
            })
          );
          chunkResults.flat().forEach((q) => {
            foundMap.set(String(q.id), q);
          });
        } catch (err) {
          console.warn('[Backend] getQuestionsByIds remote error:', err);
        }
      } else {
        if (this.questions.length === 0) {
          await this.loadBundledQuestions().catch(() => {});
        }
        this.questions.forEach((q) => {
          const sId = String(q.id);
          if (idSet.has(sId)) foundMap.set(sId, q);
        });
      }
    }

    return ids
      .map((id) => foundMap.get(String(id)))
      .filter((q): q is Question => q !== undefined);
  }

  /**
   * Fetches full question details for a single selected chapter on-demand,
   * caching the questions in IndexedDB for 24 hours.
   */
  async getQuestionsForChapter(
    chapterIdentifier: string,
    verifiedOnly = false
  ): Promise<Question[]> {
    await this.initialize();
    const exactTag = resolveExactChapterMapping(chapterIdentifier);
    const cleanId = (exactTag || chapterIdentifier).trim().toLowerCase();

    // Never return questions for Uncategorized or Needs Review on the student portal
    if (cleanId.includes('uncategorized') || cleanId.includes('needs review')) {
      return [];
    }

    const checkStudentCandidate = (q: Question) => {
      if (!isValidQuestion(q)) return false;
      const tag = String(q.chapterName || (q as any).chapter_mapping || q.ch || '').toLowerCase();
      if (tag.includes('uncategorized') || tag.includes('needs review')) return false;
      return true;
    };

    // 1. If remote Supabase is configured, fetch live chapter questions directly with zero-cache headers
    if (isRemoteSupabaseConfigured()) {
      try {
        const client = createFreshSupabaseClient();
        const query = client
          .from('questions')
          .select('*')
          .or(`chapter_mapping.ilike."${exactTag}",chapterName.ilike."${exactTag}",ch.ilike."${exactTag}"`);

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          const safeData = data.filter(checkStudentCandidate);
          await setCachedChapterQuestions(cleanId, safeData);
          return safeData;
        }
      } catch (err) {
        console.warn('[Backend] On-demand chapter fetch failed:', err);
      }
    }

    // 2. Check IndexedDB / Memory cache (for local/offline usage)
    const cached = await getCachedChapterQuestions(cleanId);
    if (cached && cached.length > 0) {
      return cached.filter(checkStudentCandidate);
    }

    // 3. Check if questions are already present in memory
    const inMemoryMatches = this.questions.filter((q) => {
      const tag = (q.chapterName || (q as any).chapter_mapping || String(q.ch || '')).trim();
      const resolvedTag = resolveExactChapterMapping(tag);
      return (
        resolvedTag.toLowerCase() === cleanId ||
        tag.toLowerCase() === cleanId ||
        String(q.ch || '').toLowerCase() === cleanId
      );
    });

    if (inMemoryMatches.length > 0) {
      const safeInMemory = inMemoryMatches.filter(checkStudentCandidate);
      await setCachedChapterQuestions(cleanId, safeInMemory);
      return safeInMemory;
    }

    // 4. Lazy fallback sync if question bank is unpopulated
    if (this.questions.length === 0) {
      try {
        await this.loadBundledQuestions();
        const newlyMatched = this.questions.filter((q) => {
          const tag = (q.chapterName || (q as any).chapter_mapping || String(q.ch || '')).trim();
          const resolvedTag = resolveExactChapterMapping(tag);
          return (
            resolvedTag.toLowerCase() === cleanId ||
            tag.toLowerCase() === cleanId ||
            String(q.ch || '').toLowerCase() === cleanId
          );
        });
        if (newlyMatched.length > 0) {
          const safeNewly = newlyMatched.filter(checkStudentCandidate);
          await setCachedChapterQuestions(cleanId, safeNewly);
          return safeNewly;
        }
      } catch (e) {
        console.warn('[Backend] Lazy fallback sync failed:', e);
      }
    }

    return [];
  }

  async getQuestionsByChapters(
    chapterIdsOrNames: (string | number)[],
    verifiedOnly = false
  ): Promise<Question[]> {
    await this.initialize();
    const result: Question[] = [];
    const seen = new Set<string | number>();

    const checkCandidate = (q: Question): boolean => {
      if (!isValidQuestion(q)) return false;
      const tag = String(q.chapterName || (q as any).chapter_mapping || q.ch || '').toLowerCase();
      if (tag.includes('uncategorized') || tag.includes('needs review')) return false;
      return true;
    };

    // Resolve all identifiers to exact canonical Cloud DB chapter_mapping strings
    const exactTags = Array.from(
      new Set(
        chapterIdsOrNames
          .map((id) => {
            if (typeof id === 'string' && id.includes('>') && id.includes('Chapter')) {
              return id.trim();
            }
            return resolveExactChapterMapping(id);
          })
          .filter((t) => t && !t.includes('...') && !t.toLowerCase().includes('uncategorized') && !t.toLowerCase().includes('needs review'))
      )
    );

    // 1. Primary Strategy: Parallel exact `.in('chapter_mapping', ...)` lookup on Supabase (indexed, ~150ms)
    if (isRemoteSupabaseConfigured() && exactTags.length > 0) {
      try {
        const client = createFreshSupabaseClient();
        const IN_BATCH = 25;
        const inBatches: string[][] = [];
        for (let i = 0; i < exactTags.length; i += IN_BATCH) {
          inBatches.push(exactTags.slice(i, i + IN_BATCH));
        }

        const inResults = await Promise.all(
          inBatches.map(async (batch) => {
            const { data, error } = await client
              .from('questions')
              .select('*')
              .in('chapter_mapping', batch);
            if (!error && Array.isArray(data)) {
              return data.map(normalizeSupabaseQuestionRow);
            }
            return [];
          })
        );

        inResults.flat().forEach((q) => {
          if (!seen.has(q.id) && checkCandidate(q)) {
            seen.add(q.id);
            result.push(q);
          }
        });

        if (result.length > 0) {
          return result;
        }
      } catch (inErr) {
        console.warn('[Backend] Direct .in(chapter_mapping) query fallback to ilike:', inErr);
      }
    }

    // 2. Parallel Chunked Case-Insensitive Queries with zero-cache headers
    if (isRemoteSupabaseConfigured() && exactTags.length > 0 && result.length === 0) {
      try {
        const client = createFreshSupabaseClient();
        const BATCH_SIZE = 8; // Safe batch size keeping GET query URLs compact
        const batches: string[][] = [];
        for (let i = 0; i < exactTags.length; i += BATCH_SIZE) {
          batches.push(exactTags.slice(i, i + BATCH_SIZE));
        }

        const batchPromises = batches.map(async (batch) => {
          try {
            let query = client.from('questions').select('*');
            if (batch.length === 1) {
              const tag = batch[0];
              query = query.or(`chapter_mapping.ilike."${tag}",chapterName.ilike."${tag}",ch.ilike."${tag}"`);
            } else {
              const ilikeClauses = batch
                .map((tag) => `chapter_mapping.ilike."${tag}",chapterName.ilike."${tag}",ch.ilike."${tag}"`)
                .join(',');
              query = query.or(ilikeClauses);
            }

            const { data, error } = await query;
            if (!error && data && Array.isArray(data)) {
              return data.map(normalizeSupabaseQuestionRow);
            }
          } catch (batchErr) {
            console.warn('[Backend] Batch query chunk error:', batchErr);
          }
          return [];
        });

        const batchResults = await Promise.all(batchPromises);
        batchResults.flat().forEach((q) => {
          if (!seen.has(q.id) && checkCandidate(q)) {
            seen.add(q.id);
            result.push(q);
          }
        });

        if (result.length > 0) {
          return result;
        }
      } catch (err) {
        console.warn('[Backend] Direct chunked Supabase query error:', err);
      }
    }

    // Helper to normalize strings for robust fuzzy/whitespace/punctuation matching
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/chapter\s*/g, '')
        .replace(/[\s>·›\/\-_,.]+/g, ' ')
        .trim();

    // 3. Offline / In-memory match fallback (never downloads full table on Student Test Start)
    if (result.length === 0) {
      if (this.questions.length === 0 && !isRemoteSupabaseConfigured()) {
        await this.loadBundledQuestions().catch(() => {});
      }

      if (this.questions.length > 0) {
        const tagSet = new Set(exactTags.map((t) => t.toLowerCase().trim()));
        const normTagSet = new Set(exactTags.map(norm));
        const idSet = new Set(chapterIdsOrNames.map((id) => String(id).toLowerCase().trim()));
        const normIdSet = new Set(chapterIdsOrNames.map((id) => norm(String(id))));
        const parsedTargets = exactTags.map((t) => {
          const p = t.split(/[>›→]/).map((s) => s.trim()).filter(Boolean);
          return {
            subj: normalizeSubjectAlias(p[0] || ''),
            sth: normalizeSthanaKey(p[1] || ''),
            ch: (p.length === 2 ? p[1] : p.slice(2).join(' > ')).toLowerCase().trim(),
          };
        });

        this.questions.forEach((q) => {
          const rawTag = extractQuestionMapping(q);
          const rawCh = String(q.ch || '').trim();
          const resolvedTag = resolveExactChapterMapping(rawTag || rawCh).trim();

          const tagLower = rawTag.toLowerCase();
          const resLower = resolvedTag.toLowerCase();
          const chLower = rawCh.toLowerCase();
          const nTag = norm(rawTag);
          const nRes = norm(resolvedTag);
          const nCh = norm(rawCh);

          let isMatch =
            tagSet.has(resLower) ||
            tagSet.has(tagLower) ||
            idSet.has(chLower) ||
            idSet.has(resLower) ||
            normTagSet.has(nRes) ||
            normTagSet.has(nTag) ||
            normIdSet.has(nCh) ||
            normIdSet.has(nRes);

          if (!isMatch && rawTag) {
            const qParts = rawTag.split(/[>›→]/).map((s) => s.trim()).filter(Boolean);
            const qSubj = normalizeSubjectAlias(qParts[0] || '');
            const qSth = normalizeSthanaKey(qParts[1] || 'General / Full Subject');
            const qCh = (qParts.length <= 2 ? qParts[1] || 'General / All' : qParts.slice(2).join(' > ')).toLowerCase().trim();
            isMatch = parsedTargets.some(
              (pt) =>
                pt.subj &&
                pt.subj === qSubj &&
                ((qParts.length === 1 && pt.ch === 'general / all') ||
                  (pt.sth === qSth && (pt.ch === qCh || pt.ch === 'general / all')))
            );
          }

          if (isMatch) {
            if (!seen.has(q.id) && checkCandidate(q)) {
              seen.add(q.id);
              result.push(q);
            }
          }
        });

        // 4. Relaxed fallback match by Sthana keyword + chapter number
        if (result.length === 0) {
          exactTags.forEach((targetTag) => {
            const matchCh = targetTag.match(/Chapter\s*(\d+)/i) || targetTag.match(/>\s*(\d+)\s*$/);
            const targetNum = matchCh ? matchCh[1] : null;
            const sthanaMatch = targetTag.match(
              /(Sutrasthana|Nidanasthana|Vimanasthana|Sharirasthana|Indriyasthana|Chikitsasthana|Kalpasthana|Siddhisthana)/i
            );
            const targetSthana = sthanaMatch ? sthanaMatch[1].toLowerCase() : null;

            if (targetNum && targetSthana) {
              this.questions.forEach((q) => {
                const qTag = String(q.chapterName || (q as any).chapter_mapping || q.ch || '').toLowerCase();
                if (
                  qTag.includes(targetSthana) &&
                  (qTag.includes(`chapter ${targetNum}`) || qTag.includes(` ${targetNum}`))
                ) {
                  if (!seen.has(q.id) && checkCandidate(q)) {
                    seen.add(q.id);
                    result.push(q);
                  }
                }
              });
            }
          });
        }
      }
    }

    return result;
  }

  /**
   * Fetches questions in paginated chunks of 50 for the Admin Console.
   */
  async getQuestionsPaginated(start = 0, end = 49): Promise<{ questions: Question[]; total: number }> {
    await this.initialize();

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        const { data, count, error } = await client
          .from('questions')
          .select('*', { count: 'exact' })
          .range(start, end)
          .order('id', { ascending: true });
        if (!error && data) {
          return { questions: data, total: count || data.length };
        }
      } catch (e) {
        console.warn('[Backend] Paginated fetch from Supabase failed:', e);
      }
    }

    const slice = this.questions.slice(start, end + 1);
    return { questions: slice, total: this.questions.length };
  }

  /**
   * Fetches only the required batch of mixed practice questions (e.g. 50 MCQs).
   * Strictly purges any seed or demo questions and fetches live questions from Cloud DB if needed.
   */
  async getMixedPracticeQuestions(count = 50): Promise<Question[]> {
    await this.initialize();

    const isSeed = (q: Question) => {
      const s = String(q.id || '').toLowerCase();
      return (
        s.startsWith('q_seed_') ||
        s.startsWith('sample_') ||
        s.startsWith('demo_') ||
        s.startsWith('seed_') ||
        /^q_00[1-9]/.test(s)
      );
    };

    let pool = this.questions.filter((q) => isValidQuestion(q) && !isSeed(q));

    if (pool.length < count) {
      if (isRemoteSupabaseConfigured()) {
        try {
          const client = createFreshSupabaseClient();
          const { count: totalRows } = await client
            .from('questions')
            .select('id', { count: 'exact', head: true });
          const total = typeof totalRows === 'number' && totalRows > 0 ? totalRows : 1000;
          const windowSize = Math.max(count * 2, 120);
          const maxStart = Math.max(0, total - windowSize);
          const offsets = Array.from(
            new Set([0, Math.floor(Math.random() * (maxStart + 1)), Math.floor(Math.random() * (maxStart + 1))])
          );
          const slices = await Promise.all(
            offsets.map(async (start) => {
              const { data } = await client
                .from('questions')
                .select('*')
                .order('id', { ascending: true })
                .range(start, start + windowSize - 1);
              return (data || []).map(normalizeSupabaseQuestionRow);
            })
          );
          const seenIds = new Set<string>();
          pool = slices
            .flat()
            .filter((q) => {
              const sId = String(q.id);
              if (seenIds.has(sId)) return false;
              seenIds.add(sId);
              return isValidQuestion(q) && !isSeed(q);
            });
        } catch (e) {
          console.warn('[Backend] getMixedPracticeQuestions Supabase error:', e);
        }
      } else if (this.questions.length === 0) {
        await this.loadBundledQuestions().catch(() => {});
        pool = this.questions.filter((q) => isValidQuestion(q) && !isSeed(q));
      }
    }

    if (pool.length === 0) {
      throw new Error('Unable to fetch live practice questions from Cloud DB. Please check your internet connection.');
    }

    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }

  async getChapters(force = false): Promise<Chapter[]> {
    await this.initialize();
    const summary = await this.getChapterCountsSummary(force);
    return buildChaptersFromSummary(summary, this.questions);
  }

  async getUniqueChapterNames(): Promise<string[]> {
    await this.initialize();
    const set = new Set<string>();
    this.questions.forEach((q) => {
      if (q.chapterName) set.add(q.chapterName.trim());
    });
    return Array.from(set).sort();
  }

  private async persistCustomQuestions(): Promise<void> {
    const custom = this.questions.filter((q) => !q.id.toString().startsWith('q_ca_'));
    // 1. Persist full question bank in IndexedDB (no 5 MB quota limitation)
    if (custom.length > 0) {
      await setStoredQuestions(this.questions);
    }
    // Invalidate Student Portal cached chapter summary & chapter questions immediately
    await clearAllChapterCaches().catch(() => {});

    // 2. Persist ONLY lightweight metadata in AsyncStorage / localStorage
    try {
      const meta = {
        count: this.questions.length,
        verifiedCount: this.questions.filter(isQuestionChapterVerified).length,
        updatedAt: new Date().toISOString(),
      };
      await AsyncStorage.setItem(CUSTOM_QUESTIONS_METADATA_KEY, JSON.stringify(meta)).catch(() => {});
      // Remove any legacy 9 MB keys from localStorage to free up browser storage quota
      await AsyncStorage.removeItem(CUSTOM_QUESTIONS_STORAGE_KEY).catch(() => {});
      await AsyncStorage.removeItem('bams_custom_questions_v1').catch(() => {});
      await AsyncStorage.removeItem(QUESTIONS_STORAGE_KEY).catch(() => {});
    await clearAllChapterCaches().catch(() => {});
      await AsyncStorage.setItem(CACHE_VERSION_KEY, Date.now().toString()).catch(() => {});
    } catch (e) {
      console.warn('[SafeStorage] Metadata localStorage write ignored:', e);
    }
  }

  async addQuestion(questionData: Omit<Question, 'id'>): Promise<Question> {
    await this.initialize();

    const id = `q_custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const isEditor = this.currentUser?.role === 'question_editor';
    const creatorName = isEditor
      ? (this.currentUser?.name || this.currentUser?.username || 'Editor')
      : (questionData.created_by || questionData.createdBy);
    const resolvedMapping = questionData.chapterName || String(questionData.ch || '');
    const isUncat =
      resolvedMapping.toLowerCase().includes('uncategorized') ||
      resolvedMapping.toLowerCase().includes('needs review');
    const isVerified = isUncat
      ? false
      : Boolean(questionData.is_chapter_verified ?? questionData.isChapterVerified ?? true);

    const newQuestion: Question = {
      id,
      ...questionData,
      ch: resolvedMapping,
      chapterName: resolvedMapping,
      is_chapter_verified: isVerified,
      isChapterVerified: isVerified,
      created_by: creatorName || undefined,
      createdBy: creatorName || undefined,
      createdAt: new Date().toISOString(),
    };

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { error } = await client.from('questions').insert([
        {
          id: newQuestion.id,
          ch: newQuestion.ch,
          chapterName: newQuestion.chapterName,
          chapter_mapping: newQuestion.chapterName,
          questionType: newQuestion.questionType,
          d: newQuestion.d,
          c: newQuestion.c,
          stem: newQuestion.stem,
          o: newQuestion.o,
          r: newQuestion.r || null,
          explanation: newQuestion.explanation || null,
          assertionText: newQuestion.assertionText || null,
          reasonText: newQuestion.reasonText || null,
          statement1: newQuestion.statement1 || null,
          statement2: newQuestion.statement2 || null,
          matchPairs: newQuestion.matchPairs || null,
          hi: newQuestion.hi || null,
          is_chapter_verified: isVerified,
          is_manually_verified: true,
          created_by: newQuestion.created_by || null,
          createdAt: newQuestion.createdAt,
        },
      ]);
      if (error) {
        throw new Error(`Failed to save question to Supabase: ${error.message}`);
      }
    }

    this.questions.unshift(newQuestion);
    await this.persistCustomQuestions();

    return newQuestion;
  }

  async batchAddQuestions(
    newQuestions: Omit<Question, 'id'>[]
  ): Promise<{ added: number; errors: string[] }> {
    await this.initialize();

    const addedQuestions: Question[] = [];
    const errors: string[] = [];
    const isEditor = this.currentUser?.role === 'question_editor';
    const creatorName = isEditor
      ? (this.currentUser?.name || this.currentUser?.username || 'Editor')
      : undefined;

    newQuestions.forEach((qData, idx) => {
      if (!qData.chapterName || !qData.stem || !qData.o || qData.o.length < 4) {
        errors.push(`Row ${idx + 1}: Incomplete question content.`);
        return;
      }

      const id = `q_custom_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
      const rowCreator = creatorName || qData.created_by || qData.createdBy;
      const lowerMapping = String(qData.chapterName || '').toLowerCase();
      const isUncat = lowerMapping.includes('uncategorized') || lowerMapping.includes('needs review');
      const isVerified = isUncat
        ? false
        : Boolean(qData.is_chapter_verified ?? qData.isChapterVerified ?? true);

      addedQuestions.push({
        id,
        ...qData,
        ch: qData.chapterName,
        chapterName: qData.chapterName,
        is_chapter_verified: isVerified,
        isChapterVerified: isVerified,
        created_by: rowCreator || undefined,
        createdBy: rowCreator || undefined,
        createdAt: new Date().toISOString(),
      });
    });

    if (addedQuestions.length > 0) {
      if (isRemoteSupabaseConfigured()) {
        const client = getResilientSupabaseClient(false);
        for (let i = 0; i < addedQuestions.length; i += 100) {
          const chunk = addedQuestions.slice(i, i + 100).map((q) => ({
            id: q.id,
            ch: q.ch,
            chapterName: q.chapterName,
            chapter_mapping: q.chapterName,
            questionType: q.questionType,
            d: q.d,
            c: q.c,
            stem: q.stem,
            o: q.o,
            r: q.r || null,
            explanation: q.explanation || null,
            assertionText: q.assertionText || null,
            reasonText: q.reasonText || null,
            statement1: q.statement1 || null,
            statement2: q.statement2 || null,
            matchPairs: q.matchPairs || null,
            hi: q.hi || null,
            is_chapter_verified: q.is_chapter_verified,
            is_manually_verified: true,
            created_by: q.created_by || null,
            createdAt: q.createdAt,
          }));
          const { error } = await client.from('questions').insert(chunk);
          if (error) {
            throw new Error(`Failed to upload questions batch to Supabase: ${error.message}`);
          }
        }
      }

      this.questions = [...addedQuestions, ...this.questions];
      await this.persistCustomQuestions();
    }

    return { added: addedQuestions.length, errors };
  }

  // ==========================================
  // SYLLABUS CUSTOM TOPICS (SUPABASE-BACKED)
  // ==========================================

  async getSyllabusTopics(force = false): Promise<SyllabusTopic[]> {
    await this.initialize();

    if (this.syllabusTopics.length === 0 || force) {
      const stored = await AsyncStorage.getItem(SYLLABUS_TOPICS_STORAGE_KEY).catch(() => null);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) this.syllabusTopics = parsed;
        } catch {}
      }
    }

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('syllabus_topics')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) {
        throw new Error(`Failed to fetch syllabus_topics from Supabase: ${error.message}`);
      }

      if (data) {
        this.syllabusTopics = data as SyllabusTopic[];
        await AsyncStorage.setItem(
          SYLLABUS_TOPICS_STORAGE_KEY,
          JSON.stringify(this.syllabusTopics)
        ).catch(() => {});
      }
    }

    return [...this.syllabusTopics];
  }

  async addSyllabusTopic(parentSubject: string, topicName: string): Promise<SyllabusTopic> {
    await this.initialize();
    const cleanParent = (parentSubject || '').trim();
    const cleanTopic = (topicName || '').trim();
    if (!cleanParent || !cleanTopic) {
      throw new Error('Both Subject and Topic name are required.');
    }

    const topics = await this.getSyllabusTopics().catch(() => [...this.syllabusTopics]);
    const dup = topics.find(
      (t) =>
        t.parent_subject.toLowerCase() === cleanParent.toLowerCase() &&
        t.topic_name.toLowerCase() === cleanTopic.toLowerCase()
    );
    if (dup) {
      return dup;
    }

    const nowIso = new Date().toISOString();
    let created: SyllabusTopic = {
      id: `topic_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      parent_subject: cleanParent,
      topic_name: cleanTopic,
      created_at: nowIso,
    };

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('syllabus_topics')
        .insert([{ id: created.id, parent_subject: cleanParent, topic_name: cleanTopic }])
        .select()
        .single();

      if (error) {
        throw new Error(`Failed to save topic in Supabase: ${error.message}`);
      }
      if (data) {
        created = data as SyllabusTopic;
      }
    }

    this.syllabusTopics = [...this.syllabusTopics, created];
    await AsyncStorage.setItem(
      SYLLABUS_TOPICS_STORAGE_KEY,
      JSON.stringify(this.syllabusTopics)
    ).catch(() => {});
    await clearAllChapterCaches().catch(() => {});

    return created;
  }

  async renameSyllabusTopic(params: {
    id?: string;
    parentSubject: string;
    oldTopicName: string;
    newTopicName: string;
    exactOldMapping?: string;
  }): Promise<number> {
    await this.initialize();
    const cleanParent = params.parentSubject.trim();
    const oldName = params.oldTopicName.trim();
    const newName = params.newTopicName.trim();
    if (!cleanParent || !oldName || !newName) {
      throw new Error('New topic name cannot be empty.');
    }

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { error } = await client
        .from('syllabus_topics')
        .update({ topic_name: newName })
        .eq('parent_subject', cleanParent)
        .eq('topic_name', oldName);
      if (error) {
        throw new Error(`Failed to rename topic in Supabase: ${error.message}`);
      }
    }

    this.syllabusTopics = this.syllabusTopics.map((t) =>
      (params.id && t.id === params.id) ||
      (t.parent_subject.toLowerCase() === cleanParent.toLowerCase() &&
        t.topic_name.toLowerCase() === oldName.toLowerCase())
        ? { ...t, topic_name: newName }
        : t
    );
    await AsyncStorage.setItem(
      SYLLABUS_TOPICS_STORAGE_KEY,
      JSON.stringify(this.syllabusTopics)
    ).catch(() => {});

    const oldMapping = params.exactOldMapping || `${cleanParent} > ${oldName}`;
    const oldParts = oldMapping.split('>').map((s) => s.trim());
    const newMapping =
      oldParts.length >= 3
        ? `${oldParts[0]} > ${oldParts[1]} > ${newName}`
        : `${cleanParent} > ${newName}`;

    const matchingQuestions = this.questions.filter((q) => {
      const tag = String(q.chapterName || (q as any).chapter_mapping || q.ch || '').trim();
      return tag.toLowerCase() === oldMapping.toLowerCase();
    });

    if (matchingQuestions.length > 0) {
      await this.updateQuestionsBatch(
        matchingQuestions.map((q) => ({
          id: q.id,
          patch: {
            ch: newMapping,
            chapterName: newMapping,
            chapter_mapping: newMapping,
          } as any,
        }))
      );
    } else {
      await clearAllChapterCaches().catch(() => {});
    }

    return matchingQuestions.length;
  }

  async deleteSyllabusTopic(params: {
    id?: string;
    parentSubject: string;
    topicName: string;
    exactMapping?: string;
  }): Promise<void> {
    await this.initialize();
    const targetTag = (
      params.exactMapping || `${params.parentSubject.trim()} > ${params.topicName.trim()}`
    ).toLowerCase();
    const hasQuestions = this.questions.some((q) => {
      const tag = String(q.chapterName || (q as any).chapter_mapping || q.ch || '')
        .trim()
        .toLowerCase();
      return tag === targetTag;
    });

    if (hasQuestions) {
      throw new Error(
        'Cannot delete a topic that still contains questions. Move or delete the questions first.'
      );
    }

    if (isRemoteSupabaseConfigured()) {
      const client = getResilientSupabaseClient(false);
      const { error } = await client
        .from('syllabus_topics')
        .delete()
        .eq('parent_subject', params.parentSubject.trim())
        .eq('topic_name', params.topicName.trim());
      if (error) {
        throw new Error(`Failed to delete topic in Supabase: ${error.message}`);
      }
    }

    this.syllabusTopics = this.syllabusTopics.filter(
      (t) =>
        !(
          (params.id && t.id === params.id) ||
          (t.parent_subject.toLowerCase() === params.parentSubject.trim().toLowerCase() &&
            t.topic_name.toLowerCase() === params.topicName.trim().toLowerCase())
        )
    );
    await AsyncStorage.setItem(
      SYLLABUS_TOPICS_STORAGE_KEY,
      JSON.stringify(this.syllabusTopics)
    ).catch(() => {});
    await clearAllChapterCaches().catch(() => {});
  }

  /**
   * Imports or synchronizes questions from Google Sheets with full duplicate detection.
   * Mode 'skip': Only inserts new questions; duplicates are skipped.
   * Mode 'overwrite': Overwrites/updates matching existing questions and inserts new questions.
   */
  async syncGoogleSheetQuestions(
    incomingQuestions: Omit<Question, 'id'>[],
    duplicateAction: 'skip' | 'overwrite' = 'skip'
  ): Promise<{
    addedCount: number;
    updatedCount: number;
    skippedCount: number;
    totalIncoming: number;
    affectedIds: string[];
  }> {
    await this.initialize();

    const isEditor = this.currentUser?.role === 'question_editor';
    const editorCreator = isEditor
      ? (this.currentUser?.name || this.currentUser?.username || 'Editor')
      : undefined;

    // Map existing questions by normalized stem
    const existingStemMap = new Map<string, Question>();
    this.questions.forEach((q) => {
      const key = normalizeQuestionStem(q.stem);
      if (key && !existingStemMap.has(key)) {
        existingStemMap.set(key, q);
      }
    });

    const toInsert: Question[] = [];
    let updatedCount = 0;
    let skippedCount = 0;
    const affectedIds: string[] = [];
    const now = new Date().toISOString();

    incomingQuestions.forEach((qData, idx) => {
      if (!qData.stem || !qData.o || qData.o.length < 2) return;

      const key = normalizeQuestionStem(qData.stem);
      const existing = key ? existingStemMap.get(key) : undefined;
      const rowCreator = editorCreator || qData.created_by || qData.createdBy || existing?.created_by;

      if (existing) {
        if (duplicateAction === 'skip') {
          skippedCount++;
        } else {
          // Overwrite existing question with updated sheet data
          const strId = String(existing.id);
          const isManual = Boolean(
            existing.is_manually_verified ||
            existing.isManuallyVerified ||
            existing.manually_edited ||
            this.manuallyVerifiedIds.has(strId) ||
            qData.is_manually_verified ||
            qData.isManuallyVerified ||
            qData.manually_edited
          );
          const isVerified = isEditor
            ? false
            : qData.is_chapter_verified !== undefined
            ? qData.is_chapter_verified
            : qData.isChapterVerified !== undefined
            ? qData.isChapterVerified
            : existing.is_chapter_verified;

          const updated: Question = {
            ...existing,
            ...qData,
            id: existing.id,
            ch: isManual ? (existing.chapterName || qData.chapterName || existing.ch) : (qData.chapterName || existing.chapterName || existing.ch),
            chapterName: isManual ? (existing.chapterName || qData.chapterName) : (qData.chapterName || existing.chapterName),
            is_chapter_verified: isVerified,
            isChapterVerified: isVerified,
            is_manually_verified: isManual,
            isManuallyVerified: isManual,
            manually_edited: isManual,
            created_by: rowCreator || undefined,
            createdBy: rowCreator || undefined,
          };

          const qIdx = this.questions.findIndex((q) => String(q.id) === strId);
          if (qIdx !== -1) {
            this.questions[qIdx] = updated;
          }
          this.editedQuestions[strId] = updated;
          affectedIds.push(strId);
          updatedCount++;
        }
      } else {
        // Brand new question to insert
        const newId = `q_custom_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
        const isVerified = isEditor ? false : Boolean(qData.is_chapter_verified ?? qData.isChapterVerified);
        const newQ: Question = {
          id: newId,
          ...qData,
          ch: qData.chapterName || 'Uncategorized / Needs Review > General > Chapter 1',
          chapterName: qData.chapterName || 'Uncategorized / Needs Review > General > Chapter 1',
          is_chapter_verified: isVerified,
          isChapterVerified: isVerified,
          created_by: rowCreator || undefined,
          createdBy: rowCreator || undefined,
          createdAt: now,
        };
        toInsert.push(newQ);
        affectedIds.push(newId);

        if (key) {
          existingStemMap.set(key, newQ);
        }
      }
    });

    if (toInsert.length > 0) {
      this.questions = [...toInsert, ...this.questions];
    }

    if (toInsert.length > 0 || updatedCount > 0) {
      await AsyncStorage.setItem('bams_edited_questions_v1', JSON.stringify(this.editedQuestions));
      await this.persistCustomQuestions();
    }

    return {
      addedCount: toInsert.length,
      updatedCount,
      skippedCount,
      totalIncoming: incomingQuestions.length,
      affectedIds,
    };
  }

  async deleteQuestion(id: string | number): Promise<void> {
    await this.initialize();
    if (this.currentUser?.role === 'question_editor') {
      throw new Error('Question editors are not permitted to delete questions.');
    }
    const strId = String(id);
    if (isRemoteSupabaseConfigured()) {
      const supabase = getResilientSupabaseClient(false);
      const { error } = await supabase.from('questions').delete().eq('id', strId);
      if (error) {
        throw new Error(`Failed to delete question from Supabase: ${error.message}`);
      }
    }
    this.deletedQuestionIds.add(strId);
    this.questions = this.questions.filter((q) => String(q.id) !== strId);
    delete this.editedQuestions[strId];

    await AsyncStorage.setItem('bams_deleted_questions_v1', JSON.stringify(Array.from(this.deletedQuestionIds)));
    await AsyncStorage.setItem('bams_edited_questions_v1', JSON.stringify(this.editedQuestions));
    await this.persistCustomQuestions();
  }

  async deleteQuestions(
    ids: (string | number)[],
    onProgress?: (deleted: number, total: number) => void
  ): Promise<number> {
    await this.initialize();
    if (this.currentUser?.role === 'question_editor') {
      throw new Error('Question editors are not permitted to delete questions.');
    }
    const idSet = new Set(ids.map((id) => String(id)));
    if (idSet.size === 0) return 0;

    const total = ids.length;
    const CHUNK_SIZE = 100;

    // Remote Supabase chunked delete if configured (never swallow errors silently)
    if (isRemoteSupabaseConfigured()) {
      const supabase = getResilientSupabaseClient(false);
      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        const chunk = ids.slice(i, i + CHUNK_SIZE);
        const { error } = await supabase.from('questions').delete().in('id', chunk);
        if (error) {
          throw new Error(`Failed to delete selected questions from Supabase: ${error.message}`);
        }
      }
    }

    let deletedCount = 0;
    this.questions = this.questions.filter((q) => {
      const sId = String(q.id);
      if (idSet.has(sId)) {
        deletedCount++;
        this.deletedQuestionIds.add(sId);
        delete this.editedQuestions[sId];
        return false;
      }
      return true;
    });

    await AsyncStorage.setItem('bams_deleted_questions_v1', JSON.stringify(Array.from(this.deletedQuestionIds)));
    await AsyncStorage.setItem('bams_edited_questions_v1', JSON.stringify(this.editedQuestions));

    // Bump student cache timestamp & cache version on bulk delete
    const cacheVersion = Date.now().toString();
    await AsyncStorage.setItem(CACHE_VERSION_KEY, cacheVersion).catch(() => {});
    await AsyncStorage.setItem('bams_cache_timestamp', cacheVersion).catch(() => {});

    await this.persistCustomQuestions();

    if (onProgress) {
      onProgress(deletedCount, total);
    }

    return deletedCount;
  }

  /**
   * Completely purges all question records from database, resets custom storage,
   * and clears associated test attempts / quizzes from all users.
   */
  async clearAllQuestions(): Promise<void> {
    await this.initialize();
    this.questions = [];
    this.editedQuestions = {};
    this.deletedQuestionIds = new Set();
    await clearStoredQuestions();
    await AsyncStorage.removeItem(CUSTOM_QUESTIONS_METADATA_KEY).catch(() => {});
    await AsyncStorage.removeItem(CUSTOM_QUESTIONS_STORAGE_KEY).catch(() => {});
    await AsyncStorage.removeItem(CACHE_VERSION_KEY).catch(() => {});
    await AsyncStorage.removeItem('bams_custom_questions_v1').catch(() => {});
    await AsyncStorage.removeItem('bams_edited_questions_v1').catch(() => {});
    await AsyncStorage.removeItem('bams_deleted_questions_v1').catch(() => {});
    await AsyncStorage.removeItem('bams_cloud_questions_v1').catch(() => {});
    await AsyncStorage.removeItem(QUESTIONS_STORAGE_KEY).catch(() => {});
    await clearAllChapterCaches().catch(() => {});
    await AsyncStorage.removeItem('bams_bookmarks').catch(() => {});
    await AsyncStorage.removeItem('bams_sets').catch(() => {});
    await AsyncStorage.removeItem('bams_draft').catch(() => {});
    this.users.forEach((u) => {
      u.quizzes = [];
      u.quizCount = 0;
    });
    await AsyncStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(this.users)).catch(() => {});
  }

  async updateQuestion(id: string | number, patch: Partial<Question>): Promise<Question> {
    await this.initialize();
    const strId = String(id);
    const index = this.questions.findIndex((q) => String(q.id) === strId);
    if (index === -1) {
      throw new Error(`Question with id ${id} not found.`);
    }

    const existing = this.questions[index];
    const isEditor = this.currentUser?.role === 'question_editor';
    const effectiveTag = String(
      patch.chapterName ||
      (patch as any).chapter_mapping ||
      patch.ch ||
      existing.chapterName ||
      (existing as any).chapter_mapping ||
      existing.ch ||
      ''
    ).toLowerCase();
    const isUncat = effectiveTag.includes('uncategorized') || effectiveTag.includes('needs review');

    const isVerified = (isEditor || isUncat)
      ? false
      : patch.is_chapter_verified !== undefined
      ? patch.is_chapter_verified
      : patch.isChapterVerified !== undefined
      ? patch.isChapterVerified
      : existing.is_chapter_verified;

    const isManual =
      patch.is_manually_verified !== undefined
        ? patch.is_manually_verified
        : patch.isManuallyVerified !== undefined
        ? patch.isManuallyVerified
        : patch.manually_edited !== undefined
        ? patch.manually_edited
        : true;

    if (isManual) {
      this.manuallyVerifiedIds.add(strId);
      await AsyncStorage.setItem(MANUALLY_VERIFIED_KEY, JSON.stringify(Array.from(this.manuallyVerifiedIds))).catch(() => {});
    }

    const updated: Question = {
      ...existing,
      ...patch,
      ch: patch.chapterName || existing.chapterName || existing.ch,
      chapterName: patch.chapterName || existing.chapterName,
      is_chapter_verified: isVerified,
      isChapterVerified: isVerified,
      is_manually_verified: isManual,
      isManuallyVerified: isManual,
      manually_edited: isManual,
      created_by: existing.created_by || (isEditor ? (this.currentUser?.name || this.currentUser?.username) : undefined),
      createdBy: existing.createdBy || (isEditor ? (this.currentUser?.name || this.currentUser?.username) : undefined),
    };

    this.questions[index] = updated;
    this.editedQuestions[strId] = updated;

    await AsyncStorage.setItem('bams_edited_questions_v1', JSON.stringify(this.editedQuestions));
    await this.persistCustomQuestions();

    // Remote Supabase update (strictly whitelisted SQL columns)
    if (isRemoteSupabaseConfigured()) {
      try {
        const supabase = getResilientSupabaseClient(false);
        const sqlPatch: Record<string, any> = {
          ch: updated.ch,
          chapterName: updated.chapterName,
          chapter_mapping: updated.chapterName || (updated as any).chapter_mapping || updated.ch,
          questionType: updated.questionType,
          d: updated.d,
          c: updated.c,
          stem: updated.stem,
          o: updated.o,
          r: updated.r || null,
          explanation: updated.explanation || null,
          assertionText: updated.assertionText || null,
          reasonText: updated.reasonText || null,
          statement1: updated.statement1 || null,
          statement2: updated.statement2 || null,
          matchPairs: updated.matchPairs || null,
          hi: updated.hi || null,
          is_manually_verified: isManual,
          is_chapter_verified: isVerified,
          updated_at: new Date().toISOString(),
        };
        await supabase.from('questions').update(sqlPatch).eq('id', strId);
      } catch (supaErr) {
        console.warn('[Backend] Supabase remote update warning:', supaErr);
      }
    }

    return updated;
  }

  async updateQuestionsBatch(
    updates: { id: string | number; patch: Partial<Question> }[]
  ): Promise<number> {
    await this.initialize();
    let updatedCount = 0;

    for (const item of updates) {
      const strId = String(item.id);
      const index = this.questions.findIndex((q) => String(q.id) === strId);
      if (index !== -1) {
        const existing = this.questions[index];
        const effectiveTag = String(
          item.patch.chapterName ||
          (item.patch as any).chapter_mapping ||
          item.patch.ch ||
          existing.chapterName ||
          (existing as any).chapter_mapping ||
          existing.ch ||
          ''
        ).toLowerCase();
        const isUncat = effectiveTag.includes('uncategorized') || effectiveTag.includes('needs review');

        const isVerified = isUncat
          ? false
          : item.patch.is_chapter_verified !== undefined
          ? item.patch.is_chapter_verified
          : item.patch.isChapterVerified !== undefined
          ? item.patch.isChapterVerified
          : existing.is_chapter_verified;

        const isManual =
          item.patch.is_manually_verified !== undefined
            ? item.patch.is_manually_verified
            : item.patch.isManuallyVerified !== undefined
            ? item.patch.isManuallyVerified
            : item.patch.manually_edited !== undefined
            ? item.patch.manually_edited
            : existing.is_manually_verified;

        if (isManual) {
          this.manuallyVerifiedIds.add(strId);
        }

        const updated: Question = {
          ...existing,
          ...item.patch,
          ch: item.patch.chapterName || existing.chapterName || existing.ch,
          chapterName: item.patch.chapterName || existing.chapterName,
          is_chapter_verified: isVerified,
          isChapterVerified: isVerified,
          is_manually_verified: isManual,
          isManuallyVerified: isManual,
          manually_edited: isManual,
        };
        this.questions[index] = updated;
        this.editedQuestions[strId] = updated;
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      await AsyncStorage.setItem('bams_edited_questions_v1', JSON.stringify(this.editedQuestions));
      await AsyncStorage.setItem(MANUALLY_VERIFIED_KEY, JSON.stringify(Array.from(this.manuallyVerifiedIds))).catch(() => {});
      await this.persistCustomQuestions();

      // Remote Supabase sync in safe batches of 50
      if (isRemoteSupabaseConfigured()) {
        try {
          const supabase = getResilientSupabaseClient(false);
          for (let i = 0; i < updates.length; i += 50) {
            const chunk = updates.slice(i, i + 50);
            await Promise.all(
              chunk.map((item) => {
                const existing = this.questions.find((q) => String(q.id) === String(item.id));
                const effectiveTag = String(
                  item.patch.chapterName ||
                  (item.patch as any).chapter_mapping ||
                  item.patch.ch ||
                  existing?.chapterName ||
                  (existing as any)?.chapter_mapping ||
                  existing?.ch ||
                  ''
                ).toLowerCase();
                const isUncat = effectiveTag.includes('uncategorized') || effectiveTag.includes('needs review');
                const mappedTag =
                  item.patch.chapterName ||
                  (item.patch as any).chapter_mapping ||
                  item.patch.ch;
                const patchToApply: Record<string, any> = {
                  updated_at: new Date().toISOString(),
                };
                if (mappedTag !== undefined) {
                  patchToApply.ch = mappedTag;
                  patchToApply.chapterName = mappedTag;
                  patchToApply.chapter_mapping = mappedTag;
                }
                if (item.patch.stem !== undefined) patchToApply.stem = item.patch.stem;
                if (item.patch.o !== undefined) patchToApply.o = item.patch.o;
                if (item.patch.c !== undefined) patchToApply.c = item.patch.c;
                if (item.patch.d !== undefined) patchToApply.d = item.patch.d;
                if (item.patch.r !== undefined) patchToApply.r = item.patch.r;
                if (item.patch.explanation !== undefined) patchToApply.explanation = item.patch.explanation;
                if (item.patch.questionType !== undefined) patchToApply.questionType = item.patch.questionType;
                if (item.patch.is_chapter_verified !== undefined) patchToApply.is_chapter_verified = item.patch.is_chapter_verified;
                if (item.patch.isChapterVerified !== undefined) patchToApply.is_chapter_verified = item.patch.isChapterVerified;
                if (item.patch.is_manually_verified !== undefined) patchToApply.is_manually_verified = item.patch.is_manually_verified;
                if (item.patch.isManuallyVerified !== undefined) patchToApply.is_manually_verified = item.patch.isManuallyVerified;
                if (isUncat) {
                  patchToApply.is_chapter_verified = false;
                }
                return supabase
                  .from('questions')
                  .update(patchToApply)
                  .eq('id', String(item.id));
              })
            );
          }
        } catch (supaErr) {
          console.warn('[Backend] Supabase remote batch update warning:', supaErr);
        }
      }
    }

    return updatedCount;
  }

  async clearAllChapterCaches(): Promise<void> {
    await clearAllChapterCaches();
  }

  async getEditedQuestionIds(): Promise<string[]> {
    await this.initialize();
    return Object.keys(this.editedQuestions);
  }

  // ==========================================
  // FULL-SYLLABUS AIAPGET MOCK TEST ENGINE
  // ==========================================

  async getMockBlueprint(): Promise<MockBlueprintItem[]> {
    await this.initialize();
    return [...this.mockBlueprint];
  }

  async saveMockBlueprint(blueprint: MockBlueprintItem[]): Promise<MockBlueprintItem[]> {
    await this.initialize();
    this.mockBlueprint = [...blueprint];
    await AsyncStorage.setItem(MOCK_BLUEPRINT_STORAGE_KEY, JSON.stringify(blueprint));
    return [...this.mockBlueprint];
  }

  /**
   * Generates a 120-question Mock Exam strictly adhering to the blueprint weightage.
   * Fetches directly from Cloud DB, strictly purges any 14 demo/seed questions,
   * and backfills from the overall valid pool to guarantee exactly 120 questions.
   */
  async generateMockTestQuestions(customBlueprint?: MockBlueprintItem[]): Promise<Question[]> {
    await this.initialize();
    const activeBlueprint = customBlueprint && customBlueprint.length > 0 ? customBlueprint : this.mockBlueprint;

    const isSeed = (q: Question) => {
      const s = String(q.id || '').toLowerCase();
      return (
        s.startsWith('q_seed_') ||
        s.startsWith('sample_') ||
        s.startsWith('demo_') ||
        s.startsWith('seed_') ||
        /^q_00[1-9]/.test(s)
      );
    };

    let allValid = this.questions.filter((q) => isValidQuestion(q) && !isSeed(q));

    // On-demand targeted mock exam fetch from Supabase (parallel subject slices + backfill window, < 1s)
    if (allValid.length < 120) {
      if (isRemoteSupabaseConfigured()) {
        try {
          const client = createFreshSupabaseClient();
          const { count: totalCount } = await client
            .from('questions')
            .select('id', { count: 'exact', head: true });
          const maxOffset = Math.max(0, (totalCount || 500) - 250);
          const randomOffset = Math.floor(Math.random() * (maxOffset + 1));

          const subjectQueries = activeBlueprint.map(async (item) => {
            const keyword = item.subject.split(/[\s&/]+/)[0] || item.subject;
            const needed = Math.max((item.weightage_questions || 15) * 3, 45);
            const { data } = await client
              .from('questions')
              .select('*')
              .ilike('chapter_mapping', `%${keyword}%`)
              .limit(needed);
            return (data || []).map(normalizeSupabaseQuestionRow);
          });

          const backfillQuery = client
            .from('questions')
            .select('*')
            .order('id', { ascending: true })
            .range(randomOffset, randomOffset + 249)
            .then(({ data }) => (data || []).map(normalizeSupabaseQuestionRow));

          const settled = await Promise.all([...subjectQueries, backfillQuery]);
          const seenIds = new Set<string>();
          allValid = settled
            .flat()
            .filter((q) => {
              const sId = String(q.id);
              if (seenIds.has(sId)) return false;
              seenIds.add(sId);
              return isValidQuestion(q) && !isSeed(q);
            });
        } catch (e) {
          console.warn('[MockTest] Supabase on-demand fetch error:', e);
        }
      } else if (this.questions.length === 0) {
        await this.loadBundledQuestions();
        allValid = this.questions.filter((q) => isValidQuestion(q) && !isSeed(q));
      }
    }

    if (allValid.length === 0) {
      throw new Error(
        'Unable to fetch live mock exam questions from Cloud DB. Please check your internet connection and try again.'
      );
    }

    // Group valid questions into blueprint subject buckets
    const subjectBuckets: Record<string, Question[]> = {};
    activeBlueprint.forEach((item) => {
      subjectBuckets[item.subject] = [];
    });

    allValid.forEach((q) => {
      const matched = matchQuestionToBlueprintSubject(q.chapterName || '', activeBlueprint);
      if (subjectBuckets[matched]) {
        subjectBuckets[matched].push(q);
      }
    });

    const selectedQuestions: Question[] = [];
    const usedIds = new Set<string | number>();

    // Step 1: Draw weightage_questions from each bucket
    activeBlueprint.forEach((item) => {
      const bucket = subjectBuckets[item.subject] || [];
      // Shuffle bucket candidates
      const shuffled = [...bucket].sort(() => Math.random() - 0.5);
      const needed = item.weightage_questions || 0;
      let addedForSubject = 0;

      for (const q of shuffled) {
        if (addedForSubject >= needed) break;
        if (!usedIds.has(q.id)) {
          usedIds.add(q.id);
          selectedQuestions.push(q);
          addedForSubject++;
        }
      }
    });

    // Step 2: Ensure target questions total (120 questions)
    const targetTotal = activeBlueprint.reduce((acc, curr) => acc + (curr.weightage_questions || 0), 0) || 120;

    if (selectedQuestions.length < targetTotal) {
      const remainingCandidates = allValid
        .filter((q) => !usedIds.has(q.id))
        .sort(() => Math.random() - 0.5);

      for (const q of remainingCandidates) {
        if (selectedQuestions.length >= targetTotal) break;
        usedIds.add(q.id);
        selectedQuestions.push(q);
      }
    }

    // Step 3: Shuffle the entire set of 120 questions so they appear randomized across subjects
    return selectedQuestions.sort(() => Math.random() - 0.5);
  }

  /**
   * Automatically inserts one summary row into student_progress_logs in Supabase & local storage
   */
  async logStudentProgress(entry: StudentProgressLog): Promise<void> {
    await this.initialize();
    const logId = entry.id || `prog_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const fullEntry: StudentProgressLog = {
      ...entry,
      id: logId,
      created_at: entry.created_at || new Date().toISOString(),
    };

    // 1. Save to local AsyncStorage for offline persistence & instant UI reactivity
    try {
      const raw = await AsyncStorage.getItem(STUDENT_PROGRESS_STORAGE_KEY);
      const existing: StudentProgressLog[] = raw ? JSON.parse(raw) : [];
      existing.unshift(fullEntry);
      // Keep last 300 logs locally
      const trimmed = existing.slice(0, 300);
      await AsyncStorage.setItem(STUDENT_PROGRESS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {
      console.warn('[Backend] Error caching progress log locally:', e);
    }

    // 2. Insert into Supabase table student_progress_logs if remote configured
    if (isRemoteSupabaseConfigured()) {
      try {
        const client = getResilientSupabaseClient(false);
        const { error } = await client.from('student_progress_logs').insert([
          {
            student_phone: fullEntry.student_phone,
            mode: fullEntry.mode,
            samhita: fullEntry.samhita || null,
            chapter_mapping: fullEntry.chapter_mapping || null,
            total_questions: fullEntry.total_questions,
            correct_count: fullEntry.correct_count,
            wrong_count: fullEntry.wrong_count,
            score: fullEntry.score,
            accuracy_pct: fullEntry.accuracy_pct,
            created_at: fullEntry.created_at,
          },
        ]);
        if (error) {
          console.warn('[Backend] Supabase progress log insert error:', error.message);
        }
      } catch (err) {
        console.warn('[Backend] Remote Supabase progress log failed:', err);
      }
    }
  }

  /**
   * Fetches only the logged-in student's own rows from student_progress_logs (tiny bandwidth, e.g. last 100 sessions)
   */
  async getStudentProgressLogs(
    studentIdentifier: string,
    limit = 100
  ): Promise<StudentProgressLog[]> {
    await this.initialize();

    // 1. Fetch remote Supabase logs if configured
    if (isRemoteSupabaseConfigured() && studentIdentifier) {
      try {
        const client = getResilientSupabaseClient(false);
        const { data, error } = await client
          .from('student_progress_logs')
          .select('*')
          .eq('student_phone', studentIdentifier)
          .order('created_at', { ascending: false })
          .limit(limit);

        if (!error && data && data.length > 0) {
          // Sync with local cache
          try {
            await AsyncStorage.setItem(STUDENT_PROGRESS_STORAGE_KEY, JSON.stringify(data));
          } catch {}
          return data as StudentProgressLog[];
        }
      } catch (err) {
        console.warn('[Backend] Failed fetching student_progress_logs from Supabase:', err);
      }
    }

    // 2. Fallback to local storage
    try {
      const raw = await AsyncStorage.getItem(STUDENT_PROGRESS_STORAGE_KEY);
      if (raw) {
        const parsed: StudentProgressLog[] = JSON.parse(raw);
        if (studentIdentifier) {
          const filtered = parsed.filter(
            (p) =>
              p.student_phone === studentIdentifier ||
              p.student_phone.toLowerCase() === studentIdentifier.toLowerCase()
          );
          if (filtered.length > 0) return filtered.slice(0, limit);
        }
        return parsed.slice(0, limit);
      }
    } catch (e) {
      console.warn('[Backend] Error reading local progress logs:', e);
    }

    // 3. Fallback: synthesize from user.quizzes if user has older attempts
    if (this.currentUser && this.currentUser.quizzes && this.currentUser.quizzes.length > 0) {
      const synthesized: StudentProgressLog[] = this.currentUser.quizzes.map((q, idx) => {
        const isMock = q.mode === 'test' && q.maxScore >= 400;
        return {
          id: q.id || `syn_${idx}`,
          student_phone: studentIdentifier || this.currentUser?.phone || this.currentUser?.email || 'guest',
          mode: isMock ? 'mock' : (q.chapterCount <= 1 ? 'chapter' : 'custom'),
          samhita: isMock ? 'AIAPGET Full Mock' : 'Classical Samhita',
          chapter_mapping: isMock ? 'Full Syllabus Mock Test' : `${q.chapterCount} Chapters Practice`,
          total_questions: q.correct + q.incorrect + q.unattempted,
          correct_count: q.correct,
          wrong_count: q.incorrect,
          score: q.score,
          accuracy_pct: q.correct + q.incorrect > 0 ? Math.round((q.correct / (q.correct + q.incorrect)) * 100) : 0,
          created_at: q.timestamp,
        };
      });
      return synthesized.slice(0, limit);
    }

    return [];
  }

  // ==========================================
  // STUDENT FEEDBACK & TESTIMONIALS
  // ==========================================

  private createFeedbackUuid(): string {
    const gCrypto = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
    if (gCrypto && typeof gCrypto.randomUUID === 'function') {
      return gCrypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  async submitStudentFeedback(input: {
    student_name: string;
    college_or_year?: string;
    rating: number;
    message: string;
  }): Promise<StudentFeedback> {
    await this.initialize();
    const cleanName = (input.student_name || '').trim();
    const cleanCollege = (input.college_or_year || '').trim();
    const cleanMessage = (input.message || '').trim();
    const safeRating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 0)));

    if (!cleanName) {
      throw new Error('Please enter your name.');
    }
    if (!cleanMessage) {
      throw new Error('Please share a brief review message before submitting.');
    }

    let created: StudentFeedback = {
      id: this.createFeedbackUuid(),
      student_name: cleanName,
      college_or_year: cleanCollege || null,
      rating: safeRating,
      message: cleanMessage,
      show_on_login: false,
      created_at: new Date().toISOString(),
    };

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('student_feedback')
        .insert([
          {
            id: created.id,
            student_name: cleanName,
            college_or_year: cleanCollege || null,
            rating: safeRating,
            message: cleanMessage,
            show_on_login: false,
          },
        ])
        .select('*')
        .single();

      if (error) {
        throw new Error(`Failed to submit feedback to Supabase: ${error.message}`);
      }
      if (data) {
        created = data as StudentFeedback;
      }
    }

    this.studentFeedback = [
      created,
      ...this.studentFeedback.filter((item) => item.id !== created.id),
    ];
    await AsyncStorage.setItem(
      STUDENT_FEEDBACK_STORAGE_KEY,
      JSON.stringify(this.studentFeedback)
    ).catch(() => {});

    return created;
  }

  async getAllStudentFeedback(): Promise<StudentFeedback[]> {
    await this.initialize();
    if (this.currentUser?.role === 'question_editor') {
      throw new Error('Only Super Admin can moderate student feedback.');
    }

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('student_feedback')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`Failed to load student feedback from Supabase: ${error.message}`);
      }
      if (data) {
        this.studentFeedback = data as StudentFeedback[];
        await AsyncStorage.setItem(
          STUDENT_FEEDBACK_STORAGE_KEY,
          JSON.stringify(this.studentFeedback)
        ).catch(() => {});
      }
    }

    return [...this.studentFeedback].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  async getApprovedTestimonials(limit = 6): Promise<StudentFeedback[]> {
    await this.initialize();

    if (isRemoteSupabaseConfigured()) {
      try {
        const client = createFreshSupabaseClient();
        const { data, error } = await client
          .from('student_feedback')
          .select('*')
          .eq('show_on_login', true)
          .order('created_at', { ascending: false })
          .limit(limit);

        if (!error && Array.isArray(data)) {
          return data as StudentFeedback[];
        }
      } catch (err) {
        console.warn('[Backend] Failed loading approved testimonials from Supabase:', err);
      }
    }

    return [...this.studentFeedback]
      .filter((item) => Boolean(item.show_on_login))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, limit);
  }

  async toggleFeedbackShowOnLogin(id: string, showOnLogin: boolean): Promise<StudentFeedback> {
    await this.initialize();
    if (this.currentUser?.role === 'question_editor') {
      throw new Error('Only Super Admin can approve testimonials.');
    }

    let updated: StudentFeedback | undefined = this.studentFeedback.find((f) => f.id === id);

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { data, error } = await client
        .from('student_feedback')
        .update({ show_on_login: showOnLogin })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        throw new Error(`Failed to update testimonial visibility in Supabase: ${error.message}`);
      }
      if (data) {
        updated = data as StudentFeedback;
      }
    }

    if (!updated) {
      throw new Error('Feedback entry not found.');
    }

    const nextItem: StudentFeedback = { ...updated, show_on_login: showOnLogin };
    this.studentFeedback = this.studentFeedback.map((f) => (f.id === id ? nextItem : f));
    await AsyncStorage.setItem(
      STUDENT_FEEDBACK_STORAGE_KEY,
      JSON.stringify(this.studentFeedback)
    ).catch(() => {});

    return nextItem;
  }

  async deleteStudentFeedback(id: string): Promise<void> {
    await this.initialize();
    if (this.currentUser?.role === 'question_editor') {
      throw new Error('Only Super Admin can delete student feedback.');
    }

    if (isRemoteSupabaseConfigured()) {
      const client = createFreshSupabaseClient();
      const { error } = await client.from('student_feedback').delete().eq('id', id);
      if (error) {
        throw new Error(`Failed to delete feedback from Supabase: ${error.message}`);
      }
    }

    this.studentFeedback = this.studentFeedback.filter((f) => f.id !== id);
    await AsyncStorage.setItem(
      STUDENT_FEEDBACK_STORAGE_KEY,
      JSON.stringify(this.studentFeedback)
    ).catch(() => {});
  }
}

export const backend = new BackendService();
