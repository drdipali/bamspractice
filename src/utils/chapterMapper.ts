import type { Question, Chapter } from '../types/index';
import { ALL_CHAPTERS } from '../constants/syllabusData';
import {
  ALL_SAMHITA_AND_SUBJECT_NAMES,
  SYLLABUS_SCHEMA_MAP,
  SAMHITA_MAX_CHAPTERS_MAP,
  findTaxonomySubject,
  isClassicalSamhitaSubject,
} from '../data/syllabusTaxonomy';

/**
 * Converts Devanagari numerals (०, १, २, ३, ४, ५, ६, ७, ८, ९) to ASCII digits (0-9)
 */
export function convertDevanagariNumerals(str: string): string {
  if (!str) return '';
  const devanagariDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  return str.replace(/[०-९]/g, (w) => String(devanagariDigits.indexOf(w)));
}

/**
 * Normalizes citation and reference strings by:
 * 1. Converting Devanagari numerals (०-९) to standard digits (0-9).
 * 2. Applying Unicode NFD normalization and stripping all combining diacritical marks
 *    so sūtrasthānam -> sutrasthanam, śārīra -> sarira, cikitsā -> cikitsa, nidāna -> nidana.
 * 3. Lowercasing and trimming.
 */
export function normalizeCitationText(str: string): string {
  if (!str) return '';
  const devanagariDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  let s = str.replace(/[०-९]/g, (w) => String(devanagariDigits.indexOf(w)));
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s.toLowerCase().trim();
}

/**
 * Extracts only the citation prefix (the first ~60-70 characters or before Sanskrit verses)
 * so that Sthana keywords are NEVER matched from inside the Sanskrit shloka body.
 */
export function extractCitationPrefix(citation?: string, explanation?: string, stem?: string): string {
  // 1. If explicit citation / reference column exists:
  if (citation && citation.trim()) {
    const clean = citation.trim();
    // Stop at verse delimiters like ॥, |, ।, comma, semicolon or newline if they appear early
    const verseBreak = clean.search(/[॥|।\n,;]/);
    if (verseBreak > 0 && verseBreak <= 75) {
      return clean.slice(0, verseBreak).trim();
    }
    return clean.slice(0, 65).trim();
  }

  // 2. Check if stem starts with a classical citation or shloka header
  if (stem && stem.trim()) {
    const cleanStem = stem.trim();
    if (/^(?:su|ss|ca|cha|cs|ah|as|va|vr|सु|च|अ\s*[-–.0०\u0970]?\s*हृ|अ\s*[-–.0०\u0970]?\s*सं|अष्टाङ्ग|अष्टांग|सुश्रुत|चरक|वाग्भट|sushrut|charak|ashtang|vagbhat)/i.test(cleanStem)) {
      const verseBreak = cleanStem.search(/[॥|।\n,;]/);
      if (verseBreak > 0 && verseBreak <= 75) {
        return cleanStem.slice(0, verseBreak).trim();
      }
      return cleanStem.slice(0, 65).trim();
    }
  }

  // 3. Check if explanation contains an explicit classical citation pattern e.g. "(su.su 45/194)"
  if (explanation && explanation.trim()) {
    const cleanExp = explanation.trim();
    const mExplicit = cleanExp.match(
      /(?:(?:su|ca|cha|ah|as|cs|ss|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?\s*(?:su|ni|vi|sha|in|ci|chi|ka|si|ut|sutra|सूत्र|सू|नि|वि|शा|इन्|इ|चि|क|सि|उ)?\s*[-–.0०\u0970]?\s*\d{1,3}\s*[\/:]\s*\d+)|(?:(?:sūtrasthānam|sutrasthanam|सूत्रस्थानम्|सूत्रस्थान|chikitsasthanam|चिकित्सास्थानम्|uttaratantra|उत्तरतन्त्र|nidana|निदान|sharira|शारीर|adhyaya|अध्याय)\s*[:\-–]?\s*\d{1,3})/i
    );
    if (mExplicit && mExplicit[0]) {
      return mExplicit[0].trim();
    }
  }

  return '';
}

export interface DetectedChapterInfo {
  subject: string;
  sthana: string;
  chapter: string;
  fullChapterName: string;
  confidence: 'high' | 'medium' | 'low';
  source: 'citation' | 'filename' | 'tabname' | 'existing' | 'default';
}

export interface ContextHints {
  fileName?: string;
  tabName?: string;
  existingChapter?: string;
  defaultSubject?: string;
}

/**
 * Smart Ayurveda Samhita, Sthana and Chapter Detector.
 * Analyzes citation strings (Devanagari, IAST, English abbreviations) alongside
 * file and worksheet tab names.
 */
export function detectChapterInfo(
  citation?: string,
  explanation?: string,
  context: ContextHints = {},
  stem?: string
): DetectedChapterInfo {
  const safeContext: ContextHints = context || {};
  // 1. Extract only the citation prefix (~60 chars) - NEVER search the full Sanskrit shloka body for Sthana keywords!
  const prefixRaw = extractCitationPrefix(citation, explanation, stem);
  const normalizedPrefix = normalizeCitationText(prefixRaw);
  const normalizedFileName = normalizeCitationText(safeContext.fileName || '');
  const normalizedTabName = normalizeCitationText(safeContext.tabName || '');
  const combinedContext = `${normalizedFileName} ${normalizedTabName}`.trim();
  const searchPrefix = `${normalizedPrefix} ${combinedContext}`.trim();

  // Full normalized reference pool (used only for Samhita detection fallback or fraction fallback)
  const fullNormalizedRef = normalizeCitationText(`${citation || ''} ${explanation || ''} ${(stem || '').slice(0, 100)}`);

  // 1. Detect Subject / Samhita
  let subject = '';
  let subjectSource: DetectedChapterInfo['source'] = 'default';

  // Sushruta Samhita check
  if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:su|ss|सु)\s*[-–.0०\u0970]?\s*(?:su|ni|sha|sar|ci|chi|ka|ut|सूत्र|सू|नि|शा|चि|क|उ)\s*[-–.0०\u0970]?(?:[^a-zA-Z0-9\u0900-\u097F]|$)/i.test(
      searchPrefix
    ) ||
    /\b(?:sushrut\w*|susruta\w*|suśruta\w*|सुश्रुत)\b/i.test(searchPrefix) ||
    /\b(?:sushrut\w*|susruta\w*|suśruta\w*|सुश्रुत)\b/i.test(fullNormalizedRef)
  ) {
    subject = 'Sushruta Samhita';
    subjectSource = 'citation';
  } else if (/\b(?:sushrut\w*|susruta\w*|suśruta\w*|सुश्रुत)\b/i.test(combinedContext)) {
    subject = 'Sushruta Samhita';
    subjectSource = safeContext.fileName ? 'filename' : 'tabname';
  }
  // Charaka Samhita check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:ca|cha|cs|च)\s*[-–.0०\u0970]?\s*(?:su|ni|vi|sha|sar|in|ci|chi|ka|si|sutra|सूत्र|सू|नि|वि|शा|इन्|इ|चि|क|सि)\s*[-–.0०\u0970]?(?:[^a-zA-Z0-9\u0900-\u097F]|$)/i.test(
      searchPrefix
    ) ||
    /\b(?:charak\w*|caraka\w*|चरक)\b/i.test(searchPrefix) ||
    /\b(?:charak\w*|caraka\w*|चरक)\b/i.test(fullNormalizedRef)
  ) {
    subject = 'Charaka Samhita';
    subjectSource = 'citation';
  } else if (/\b(?:charak\w*|caraka\w*|चरक)\b/i.test(combinedContext)) {
    subject = 'Charaka Samhita';
    subjectSource = safeContext.fileName ? 'filename' : 'tabname';
  }
  // Ashtanga Hridaya check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:अ\s*[-–.0०\u0970]?\s*हृ|अ\s*[-–.0०\u0970]?\s*सं|a\s*\.?\s*h\.?|a\s*\.?\s*s\.?|ah|as)\s*[-–.0०\u0970]?(?:su|ni|sha|ci|ka|ut|सू|नि|शा|चि|क|उ)?\s*[-–.0०\u0970]?(?:[^a-zA-Z0-9\u0900-\u097F]|$)/i.test(
      searchPrefix
    ) ||
    /\b(?:ashtang\w*|astanga\w*|aṣṭāṅga\w*|अष्टाङ्ग|अष्टांग|vagbhat\w*|vāgbhaṭa\w*|वाग्भट)\b|\b(?:hridaya|hrdaya)\b/i.test(
      searchPrefix
    ) ||
    /\b(?:ashtang\w*|astanga\w*|aṣṭāṅga\w*|अष्टाङ्ग|vagbhat\w*|वाग्भट)\b/i.test(fullNormalizedRef)
  ) {
    subject = 'Ashtanga Hridaya';
    subjectSource = 'citation';
  } else if (/\b(?:ashtang\w*|astanga\w*|hridaya|vagbhat\w*|अष्टाङ्ग|हृदय)\b/i.test(combinedContext)) {
    subject = 'Ashtanga Hridaya';
    subjectSource = 'filename';
  }
  // Sharangadhara Samhita check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:शा\s*[-–.0०\u0970]?\s*सं|sharang|śārṅga|शार्ङ्गधर|शारंगधर)/i.test(searchPrefix) ||
    /sharang|शार्ङ्गधर/i.test(combinedContext)
  ) {
    subject = 'Sharangadhara Samhita';
    subjectSource = 'citation';
  }
  // Madhava Nidana check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:मा\s*[-–.0०\u0970]?\s*नि|madhava|mādhava|माधव)/i.test(searchPrefix) ||
    /madhav|माधव/i.test(combinedContext)
  ) {
    subject = 'Madhava Nidana';
    subjectSource = 'citation';
  }
  // Kashyapa Samhita check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:का\s*[-–.0०\u0970]?\s*सं|kashyap|kāśyapa|काश्यप)/i.test(searchPrefix) ||
    /kashyap|काश्यप/i.test(combinedContext)
  ) {
    subject = 'Kashyapa Samhita';
    subjectSource = 'citation';
  }
  // Bhavaprakasha check
  else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:भा\s*[-–.0०\u0970]?\s*प्र|bhavaprakash|भावप्रकाश)/i.test(searchPrefix) ||
    /bhavaprakash|भावप्रकाश/i.test(combinedContext)
  ) {
    subject = 'Bhavaprakasha';
    subjectSource = 'citation';
  }
  // Yogaratnakara check
  else if (/yogaratnakar|योगरत्नाकर/i.test(searchPrefix) || /yogaratnakar|योगरत्नाकर/i.test(combinedContext)) {
    subject = 'Yogaratnakara';
    subjectSource = 'citation';
  }
  // Bhaishajya Ratnavali check
  else if (/bhaishajya\s*ratnavali|भैषज्य\s*रत्नावली/i.test(searchPrefix) || /bhaishajya\s*ratnavali|भैषज्य\s*रत्नावली/i.test(combinedContext)) {
    subject = 'Bhaishajya Ratnavali';
    subjectSource = 'citation';
  }
  // Rachana Sharir (Anatomy)
  else if (/rachana\s*sharir|anatomy|osteology|asthi\s*sharir|रचना\s*शारीर/i.test(searchPrefix) || /rachana\s*sharir|anatomy|osteology/i.test(combinedContext)) {
    subject = 'Rachana Sharir (Anatomy)';
    subjectSource = 'citation';
  }
  // Kriya Sharir (Physiology)
  else if (/kriya\s*sharir|physiology|क्रिया\s*शारीर/i.test(searchPrefix) || /kriya\s*sharir|physiology/i.test(combinedContext)) {
    subject = 'Kriya Sharir (Physiology)';
    subjectSource = 'citation';
  }
  // Dravyaguna
  else if (/dravyaguna|द्रव्यगुण/i.test(searchPrefix) || /dravyaguna|द्रव्यगुण/i.test(combinedContext)) {
    subject = 'Dravyaguna';
    subjectSource = 'citation';
  }
  // Rasashastra & Bhaishajya Kalpana
  else if (/rasashastra|bhaishajya\s*kalpana|रसशास्त्र|भैषज्य\s*कल्पना/i.test(searchPrefix) || /rasashastra|bhaishajya\s*kalpana/i.test(combinedContext)) {
    subject = 'Rasashastra & Bhaishajya Kalpana';
    subjectSource = 'citation';
  }
  // Existing breadcrumb check
  else if (safeContext.existingChapter && safeContext.existingChapter.includes('>')) {
    const parts = safeContext.existingChapter.split('>').map((p) => p.trim());
    subject = parts[0] || 'Uncategorized / Needs Review';
    subjectSource = 'existing';
  } else if (safeContext.defaultSubject) {
    subject = safeContext.defaultSubject;
    subjectSource = 'default';
  } else {
    subject = 'Uncategorized / Needs Review';
    subjectSource = 'default';
  }

  // 2. Detect Sthana (Section) - STRICTLY ON CITATION PREFIX & CONTEXT, NEVER ON SHLOKA BODY
  let sthana = '';

  if (
    /uttaratantra|uttaratantram|uttarasthana|uttarasthanam|uttara|uttar|\but\b|उत्तरتन्त्र|उत्तरतन्त्र|उत्तरस्थान|उत्तर|(?:su|ss|ah|as|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:ut|उत्तर|उ)/i.test(
      searchPrefix
    )
  ) {
    // Charaka Samhita strictly has 8 Sthanas and NO Uttaratantra / Uttarasthana!
    if (subject === 'Charaka Samhita' || subject === 'Uncategorized / Needs Review' || !subject) {
      if (/ashtang|astanga|अष्टाङ्ग|vagbhat|vagbhata|वाग्भट|a\.?\s*h\.?/i.test(searchPrefix)) {
        subject = 'Ashtanga Hridaya';
        sthana = 'Uttarasthana';
      } else {
        subject = 'Sushruta Samhita';
        sthana = 'Uttaratantra';
      }
      subjectSource = 'citation';
    } else if (subject === 'Sushruta Samhita') {
      sthana = 'Uttaratantra';
    } else if (subject === 'Ashtanga Hridaya') {
      sthana = 'Uttarasthana';
    } else {
      sthana = 'Uttaratantra';
    }
  } else if (
    /nidanasthana|nidanasthanam|nidana|\bni\b|निदानस्थानम्|निदानस्थान|निदान|(?:ca|cs|su|ss|ah|as|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:ni|निदान|नि)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Nidanasthana';
  } else if (
    /vimanasthana|vimanasthanam|vimana|\bvi\b|विमानस्थानम्|विमानस्थान|विमान|(?:ca|cs|च)\s*[-–.0०\u0970]?(?:vi|विमान|वि)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Vimanasthana';
  } else if (
    /sharirasthana|sarirasthana|sharirasthanam|sarirasthanam|sharira|sarira|\bsha\b|शारीरस्थानम्|शारीरस्थान|शारीर|(?:ca|cs|su|ss|ah|as|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:sha|sar|शारीर|शा)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Sharirasthana';
  } else if (
    /indriyasthana|indriyasthanam|indriya|\bin\b|इन्द्रियस्थानम्|इन्द्रियस्थान|इन्द्रिय|(?:ca|cs|च)\s*[-–.0०\u0970]?(?:in|इन्द्रिय|इन्|इ)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Indriyasthana';
  } else if (
    /chikitsasthana|cikitsasthana|chikitsasthanam|cikitsasthanam|chikitsa|cikitsa|\bci\b|\bchi\b|चिकित्सास्थानम्|चिकित्सास्थान|चिकित्सा|(?:ca|cs|su|ss|ah|as|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:ci|chi|चिकित्सा|चि)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Chikitsasthana';
  } else if (
    /kalpasiddhisthana|kalpasiddhisthanam|kalpasiddhi|कल्पसिद्धिस्थानम्|कल्पसिद्धि/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Kalpasiddhisthana';
  } else if (
    /kalpasthana|kalpasthanam|kalpa|\bka\b|कल्पस्थानम्|कल्पस्थान|कल्प|(?:ca|cs|su|ss|ah|as|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:ka|kal|कल्प|क)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Kalpasthana';
  } else if (
    /siddhisthana|siddhisthanam|siddhi|\bsi\b|सिद्धिस्थानम्|सिद्धिस्थान|सिद्धि|(?:ca|cs|च)\s*[-–.0०\u0970]?(?:si|सिद्धि|सि)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Siddhisthana';
  } else if (/purva|पूर्व/i.test(searchPrefix) && subject.includes('Sharangadhara')) {
    sthana = 'Purva Khanda';
  } else if (/madhyama|मध्यम/i.test(searchPrefix) && subject.includes('Sharangadhara')) {
    sthana = 'Madhyama Khanda';
  } else if (
    /sutrasthana|sutrasthanam|sutra|\bsu\b|सूत्रस्थानम्|सूत्रस्थान|सूत्र|(?:ca|cs|su|ss|ah|as|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?(?:su|सूत्र|सू)/i.test(
      searchPrefix
    )
  ) {
    sthana = 'Sutrasthana';
  } else {
    // If context has existing sthana
    if (safeContext.existingChapter && safeContext.existingChapter.includes('>')) {
      const parts = safeContext.existingChapter.split('>').map((p) => p.trim());
      sthana = parts[1] || (subject === 'Uncategorized / Needs Review' ? 'General' : 'Sutrasthana');
    } else {
      sthana = subject.includes('Nidana')
        ? 'Nidanasthana'
        : subject === 'Uncategorized / Needs Review'
        ? 'General'
        : 'Sutrasthana';
    }
  }

  // 3. Detect Chapter Number
  let chNum = '';

  // Pattern A: Sthana name followed by chapter number in searchPrefix
  const mCitationWithSthana = searchPrefix.match(
    /(?:sutrasthanam|sutrasthana|सूत्रस्थानम्|सूत्रस्थान|sutra|सूत्र|chikitsasthanam|cikitsasthanam|चिकित्सास्थानम्|uttaratantra|uttarasthana|उत्तरतन्त्र|उत्तरस्थान|nidanasthanam|nidana|निदानस्थान|निदान|sarirasthana|sharirasthana|शारीरस्थान|sharira|sarira|शारीर|adhyaya|अध्याय)\s*[:\-–]?\s*(\d{1,3})/i
  );
  if (mCitationWithSthana && mCitationWithSthana[1]) {
    chNum = mCitationWithSthana[1];
  }

  // Pattern B: Classical fraction citation e.g. "ca.su 1/115", "su.su 45/12", "च.सू - 1/115", "45/12", "26 / 8" in searchPrefix
  if (!chNum) {
    const mFraction = searchPrefix.match(
      /(?:ca|su|ah|cs|ss|च|सु|अ\s*[-–.0०\u0970]?\s*हृ)\s*[-–.0०\u0970]?\s*(?:su|ni|vi|sha|sar|in|ci|chi|ka|si|ut|सू|नि|वि|शा|इन्|इ|चि|क|सि|उ)?\s*[-–.0०\u0970]?\s*(\d{1,3})\s*[\/:]\s*\d+/i
    );
    if (mFraction && mFraction[1]) {
      chNum = mFraction[1];
    }
  }

  // Pattern C: Plain fraction "45/12" or "45:12" in searchPrefix
  if (!chNum) {
    const mPlainFraction = searchPrefix.match(/\b(\d{1,3})\s*[\/:]\s*\d+\b/);
    if (mPlainFraction && mPlainFraction[1]) {
      chNum = mPlainFraction[1];
    }
  }

  // Pattern D: Explicit "Chapter 45", "Ch 45", "Ch. 45", "Adhyaya 45" in searchPrefix
  if (!chNum) {
    const mExplicit = searchPrefix.match(/(?:chapter|adhyaya|अध्याय|ch\.?)\s*[:\-–]?\s*(\d{1,3})/i);
    if (mExplicit && mExplicit[1]) {
      chNum = mExplicit[1];
    }
  }

  // Pattern E: Tab Name or File Name is just a number
  if (!chNum && safeContext.tabName) {
    const tabClean = normalizeCitationText(safeContext.tabName);
    const mTab = tabClean.match(/^(?:chapter|ch\.?|adhyaya)?\s*(\d{1,3})$/i) || tabClean.match(/\b(\d{1,3})\b/);
    if (mTab && mTab[1]) {
      chNum = mTab[1];
    }
  }

  // Pattern F: If not found in prefix, fallback to looking in the normalized full reference for a fraction
  if (!chNum) {
    const mFullFraction = fullNormalizedRef.match(
      /(?:ca|su|ah|cs|ss|च|सु)\s*[-–.]?\s*(?:su|ni|vi|sha|sar|in|ci|chi|ka|si|ut|सू|नि|वि|शा|इन्|चि|क|सि|उ)?\s*[-–.]?\s*(\d{1,3})\s*[\/:]\s*\d+/i
    ) || fullNormalizedRef.match(/\b(\d{1,3})\s*[\/:]\s*\d+\b/);
    if (mFullFraction && mFullFraction[1]) {
      chNum = mFullFraction[1];
    }
  }

  // Pattern G: Existing chapter number if already present in question
  if (!chNum && safeContext.existingChapter) {
    const mExist = safeContext.existingChapter.match(/chapter\s*(\d{1,3})/i) || safeContext.existingChapter.match(/\b(\d{1,3})\b/);
    if (mExist && mExist[1]) {
      chNum = mExist[1];
    }
  }

  // Fallback chapter number
  if (!chNum) {
    chNum = '1';
  }

  const cleanChapter = `Chapter ${parseInt(chNum, 10) || 1}`;
  const fullChapterName = `${subject} > ${sthana} > ${cleanChapter}`;

  const confidence: DetectedChapterInfo['confidence'] =
    subjectSource === 'citation' && chNum !== '1'
      ? 'high'
      : subjectSource !== 'default'
      ? 'medium'
      : 'low';

  return {
    subject,
    sthana,
    chapter: cleanChapter,
    fullChapterName,
    confidence,
    source: subjectSource,
  };
}

export interface SamhitaMismatchResult {
  hasMismatch: boolean;
  type: 'samhita_conflict' | 'impossible_chapter' | 'impossible_sthana' | 'none';
  citationSamhita?: string;
  claimedSamhita?: string;
  badgeLabel?: string;
  detailedMessage?: string;
  suggestedTag?: string;
}

export interface SthanaDefinition {
  name: string;
  maxChapters: number;
  aliases?: string[];
}

export interface ClassicalSamhitaDefinition {
  name: string;
  totalChapters: number;
  sthanas: SthanaDefinition[];
}

export const EDIT_MODAL_SAMHITA_OPTIONS: string[] = ALL_SAMHITA_AND_SUBJECT_NAMES;

// Central Samhita & BAMS Subject Schema (derived from src/data/syllabusTaxonomy.ts)
export const CLASSICAL_SAMHITA_SCHEMA: Record<string, ClassicalSamhitaDefinition> =
  SYLLABUS_SCHEMA_MAP;

// Maximum chapter limits per Samhita/Subject & Section
export const SAMHITA_MAX_CHAPTERS: Record<string, Record<string, number>> =
  SAMHITA_MAX_CHAPTERS_MAP;

/**
 * Parses a chapter mapping string (e.g. "Charaka Samhita > Sutrasthana > Chapter 1")
 * into normalized { samhita, sthana, chapter } matching the canonical options.
 */
export function parseChapterMappingString(mappingStr: string): {
  samhita: string;
  sthana: string;
  chapter: string;
} {
  const raw = String(mappingStr || '').trim();
  const parts = raw.split('>').map((p) => p.trim());
  let samhita = 'Charaka Samhita';
  let sthana = 'Sutrasthana';
  let chapter = 'Chapter 1';

  if (parts.length >= 3) {
    samhita = parts[0];
    sthana = parts[1];
    chapter = parts.slice(2).join(' > ').trim();
  } else if (parts.length === 2) {
    samhita = parts[0];
    const second = parts[1];
    const subjDef = findTaxonomySubject(samhita);
    const matchesKnownSthana = subjDef?.sthanas.some(
      (s) =>
        s.name.toLowerCase() === second.toLowerCase() ||
        s.aliases?.some((a) => a.toLowerCase() === second.toLowerCase())
    );
    if (matchesKnownSthana) {
      sthana = second;
      chapter = 'Chapter 1';
    } else {
      // 2-level custom topic mapping e.g. "Rachana Sharir (Anatomy) > Osteology"
      sthana = subjDef?.isClassicalSamhita
        ? subjDef.sthanas[0]?.name || 'General / Full Subject'
        : 'Topic-Wise';
      chapter = second;
    }
  } else if (parts.length === 1 && parts[0]) {
    const matchedSubj = findTaxonomySubject(parts[0]);
    if (matchedSubj) samhita = matchedSubj.name;
  }

  // Canonical match for Samhita / Subject
  const canonicalSubj = findTaxonomySubject(samhita);
  if (canonicalSubj) {
    samhita = canonicalSubj.name;
  } else if (
    samhita.toLowerCase().includes('uncategorized') ||
    samhita.toLowerCase().includes('needs review') ||
    !CLASSICAL_SAMHITA_SCHEMA[samhita]
  ) {
    // If uncategorized or not in schema, check if Sthana can tell us which Samhita it belongs to
    let inferredSamhita = 'Charaka Samhita';
    for (const opt of EDIT_MODAL_SAMHITA_OPTIONS) {
      const sch = CLASSICAL_SAMHITA_SCHEMA[opt];
      if (
        sch &&
        sch.sthanas.some(
          (sth) =>
            sth.name.toLowerCase() === sthana.toLowerCase() ||
            sth.aliases?.some((a) => a.toLowerCase() === sthana.toLowerCase())
        )
      ) {
        inferredSamhita = opt;
        break;
      }
    }
    samhita = inferredSamhita;
  }

  // Canonical match for Sthana / Section
  const schema = CLASSICAL_SAMHITA_SCHEMA[samhita];
  if (schema && schema.sthanas.length > 0) {
    const matchedSth = schema.sthanas.find(
      (s) =>
        s.name.toLowerCase() === sthana.toLowerCase() ||
        sthana.toLowerCase().includes(s.name.toLowerCase()) ||
        s.aliases?.some((a) => sthana.toLowerCase().includes(a.toLowerCase()))
    );
    if (matchedSth) {
      sthana = matchedSth.name;
    } else {
      sthana = schema.sthanas[0].name;
    }
  }

  const isClassical = isClassicalSamhitaSubject(samhita);
  // Format numeric chapters as "Chapter N"; preserve custom topic names on non-Samhita subjects
  if (/^\d+$/.test(chapter)) {
    chapter = `Chapter ${chapter}`;
  } else if (
    isClassical &&
    !chapter.toLowerCase().startsWith('chapter') &&
    !chapter.toLowerCase().includes('general')
  ) {
    const num = chapter.match(/\d+/)?.[0];
    if (num) {
      chapter = `Chapter ${num}`;
    }
  }

  return { samhita, sthana, chapter: chapter || 'Chapter 1' };
}

/**
 * Returns the canonical Sthana definition if it validly belongs to the given Samhita,
 * or null if the Sthana is impossible for that Samhita (e.g. Uttarasthana on Charaka).
 */
export function getCanonicalSthana(samhitaName: string, sthanaName: string): SthanaDefinition | null {
  const canonicalSubj = findTaxonomySubject(samhitaName);
  const resolvedName = canonicalSubj?.name || samhitaName;
  const samhitaDef = CLASSICAL_SAMHITA_SCHEMA[resolvedName];
  if (!samhitaDef) return null;
  const cleanSth = (sthanaName || '').trim().toLowerCase();
  for (const sth of samhitaDef.sthanas) {
    if (sth.name.toLowerCase() === cleanSth) return sth;
    if (cleanSth.includes(sth.name.toLowerCase())) return sth;
    if (sth.aliases?.some((alias) => cleanSth.includes(alias.toLowerCase()))) {
      return sth;
    }
  }
  return null;
}

/**
 * Verifies if a chapter tag is valid:
 * - Must be formatted as "Subject > Sthana > Chapter/Topic"
 * - Classical Samhitas: must use a valid classical Sthana & chapter number <= maxChapters
 * - Non-Samhita BAMS Subjects: allows valid section + Chapter 1–30 OR custom topic name (e.g. "Osteology / Asthi Sharir")
 */
export function isValidClassicalTag(tag?: string): boolean {
  if (!tag || !tag.includes('>')) return false;
  const parts = tag.split('>').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return false;

  const samhita = parts[0];
  const isClassical = isClassicalSamhitaSubject(samhita);
  if (!isClassical) {
    // Allow 2-level (Subject > Topic) or 3-level non-Samhita BAMS tags
    return parts.length >= 2 && Boolean(parts[parts.length - 1]);
  }

  // Minor Samhita 2-level custom topic (e.g. "Bhavaprakasha > Guduchyadi Varga")
  const subj = findTaxonomySubject(samhita);
  if (subj && subj.groupIndex === 1 && parts.length === 2) {
    return Boolean(parts[1]);
  }

  if (parts.length < 3) return false;
  const sthana = parts[1];
  const chapterStr = parts[2];
  const chMatch = chapterStr.match(/(\d+)/);
  if (!chMatch) {
    // Allow non-numeric custom topics inside minor Samhitas
    return Boolean(subj && subj.groupIndex === 1 && chapterStr);
  }
  const chNum = parseInt(chMatch[1], 10);
  if (chNum < 1) return false;

  const canonical = getCanonicalSthana(samhita, sthana);
  if (!canonical) return false;
  if (chNum > canonical.maxChapters) return false;
  return true;
}

export function isUncategorizedQuestion(q: Question | any): boolean {
  if (!q) return false;
  const tag = String(q.chapter_mapping || q.chapterName || q.ch || '').toLowerCase();
  return tag.includes('uncategorized') || tag.includes('needs review');
}

/**
 * Checks whether a question has been manually edited or verified by an administrator.
 * Manually verified questions are authoritative and excluded from automated heuristic issue detectors.
 */
export function isQuestionManuallyVerified(q: Question | any): boolean {
  if (!q) return false;
  return (
    q.is_manually_verified === true ||
    q.isManuallyVerified === true ||
    q.manually_edited === true ||
    String(q.is_manually_verified) === 'true' ||
    String(q.isManuallyVerified) === 'true' ||
    String(q.manually_edited) === 'true' ||
    q.is_manually_verified === 1 ||
    q.isManuallyVerified === 1 ||
    q.manually_edited === 1
  );
}

/**
 * Detects whether a question has:
 * 1. A Samhita conflict (e.g. citation mentions Sushruta/su.su while Question Text or Chapter Tag mentions Charaka)
 * 2. An impossible Sthana for that Samhita (e.g. Charaka Samhita > Uttarasthana / Uttaratantra)
 * 3. An impossible chapter number for that Samhita/Sthana (e.g. Charaka Sutra > 30, Charaka Nidana > 8, Sushruta Sutra > 46).
 */
export function detectSamhitaMismatch(q: Question): SamhitaMismatchResult {
  // If the question has been manually edited or verified by admin, permanently skip mismatch check
  if (isQuestionManuallyVerified(q)) {
    return {
      hasMismatch: false,
      type: 'none',
    };
  }

  const stem = String(q.stem || '');
  const ref = String(q.r || '');
  const exp = String(q.explanation || '');
  const tag = String(q.chapterName || q.ch || '').trim();

  // Extract prefix and normalize
  const prefixRaw = extractCitationPrefix(ref, exp, stem);
  const normalizedPrefix = normalizeCitationText(prefixRaw);
  const fullNormalized = normalizeCitationText(`${ref} ${exp} ${stem.slice(0, 100)}`);

  // 1. Detect which Samhita the citation actually points to
  let citationSamhita: 'Sushruta Samhita' | 'Charaka Samhita' | 'Ashtanga Hridaya' | null = null;
  let citationEvidence = '';

  const searchSamhita = `${normalizedPrefix} ${fullNormalized}`;

  if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:su|ss|सु)\s*[-–.0०\u0970]?\s*(?:su|ni|sha|sar|ci|chi|ka|ut|सूत्र|सू|नि|शा|चि|क|उ)\s*[-–.0०\u0970]?(?:[^a-zA-Z0-9\u0900-\u097F]|$)/i.test(
      searchSamhita
    ) ||
    /\b(?:sushrut\w*|susruta\w*|suśruta\w*|सुश्रुत)\b/i.test(searchSamhita)
  ) {
    citationSamhita = 'Sushruta Samhita';
    citationEvidence = 'Sushruta (su.su / सु.सू)';
  } else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:ca|cha|cs|च)\s*[-–.0०\u0970]?\s*(?:su|ni|vi|sha|sar|in|ci|chi|ka|si|sutra|सूत्र|सू|नि|वि|शा|इन्|इ|चि|क|सि)\s*[-–.0०\u0970]?(?:[^a-zA-Z0-9\u0900-\u097F]|$)/i.test(
      searchSamhita
    ) ||
    /\b(?:charak\w*|caraka\w*|चरक)\b/i.test(searchSamhita)
  ) {
    citationSamhita = 'Charaka Samhita';
    citationEvidence = 'Charaka (ca.su / च.सू / cha sutra)';
  } else if (
    /(?:^|[^a-zA-Z0-9\u0900-\u097F])(?:अ\s*[-–.0०\u0970]?\s*हृ|अ\s*[-–.0०\u0970]?\s*सं|a\s*\.\s*h\.?|a\s*\.\s*s\.?|(?:ah|as)\s*[-–.0०\u0970]?\s*(?:sutra|sutrasthana|su|ni|sha|sar|ci|chi|ka|ut|सू|सूत्र|नि|शा|चि|क|उ|\d{1,3}\s*[\/:]\s*\d+))\b/i.test(
      searchSamhita
    ) ||
    /\b(?:ashtang\w*|astanga\w*|aṣṭāṅga\w*|अष्टाङ्ग|अष्टांग|vagbhat\w*|vāgbhaṭa\w*|वाग्भट)\b/i.test(
      searchSamhita
    )
  ) {
    citationSamhita = 'Ashtanga Hridaya';
    citationEvidence = 'Ashtanga (A.H. / अ.हृ)';
  }

  // 2. Detect which Samhita is claimed by Chapter Tag and Question Text
  const tagNormalized = normalizeCitationText(tag);
  const stemNormalized = normalizeCitationText(stem);

  let claimedSamhita: 'Charaka Samhita' | 'Sushruta Samhita' | 'Ashtanga Hridaya' | null = null;
  if (
    tagNormalized.includes('charak') ||
    stemNormalized.includes('acharya charak') ||
    stemNormalized.includes('चरक के मतानुसार') ||
    stemNormalized.includes('charaka samhita')
  ) {
    claimedSamhita = 'Charaka Samhita';
  } else if (
    tagNormalized.includes('sushrut') ||
    stemNormalized.includes('sushruta') ||
    stemNormalized.includes('सुश्रुत')
  ) {
    claimedSamhita = 'Sushruta Samhita';
  } else if (
    tagNormalized.includes('ashtang') ||
    stemNormalized.includes('ashtanga') ||
    stemNormalized.includes('अष्टाङ्ग')
  ) {
    claimedSamhita = 'Ashtanga Hridaya';
  }

  // Auto-detect best target tag using detectChapterInfo (inspecting citation prefix + stem + explanation)
  const detectedTarget = detectChapterInfo(ref, exp, { existingChapter: tag }, stem);

  // Check Condition 1: Samhita conflict between Citation vs Tag / Question text
  if (citationSamhita && claimedSamhita && citationSamhita !== claimedSamhita) {
    const citationShort = citationSamhita.replace(' Samhita', '');
    const claimedShort = claimedSamhita.replace(' Samhita', '');

    let candidateTag = detectedTarget.fullChapterName;
    if (!candidateTag.startsWith(citationSamhita)) {
      candidateTag = `${citationSamhita} > ${detectedTarget.sthana} > ${detectedTarget.chapter}`;
    }

    const validSuggestedTag =
      candidateTag !== tag && isValidClassicalTag(candidateTag) ? candidateTag : undefined;

    return {
      hasMismatch: true,
      type: 'samhita_conflict',
      citationSamhita,
      claimedSamhita,
      badgeLabel: `⚠️ Samhita Mismatch: Citation is ${citationShort}, Tag/Text says ${claimedShort}`,
      detailedMessage: `Citation points to ${citationSamhita} (${citationEvidence}), but the question is tagged or worded as ${claimedSamhita}.`,
      suggestedTag: validSuggestedTag,
    };
  }

  // Check Condition 2 & 3: Impossible Sthana or Impossible Chapter Number
  if (tag.includes('>')) {
    const tagParts = tag.split('>').map((s) => s.trim());
    const samhitaName = tagParts[0];
    const sthanaName = tagParts[1];
    const chStr = tagParts[2] || '';
    const chMatch = chStr.match(/(\d+)/);
    const chNum = chMatch ? parseInt(chMatch[1], 10) : 1;

    if (samhitaName && sthanaName) {
      const classicalSchema = CLASSICAL_SAMHITA_SCHEMA[samhitaName];

      if (classicalSchema) {
        const canonicalSthana = getCanonicalSthana(samhitaName, sthanaName);

        // A. Impossible Sthana (e.g. Charaka Samhita with Uttarasthana / Uttaratantra)
        if (!canonicalSthana) {
          let targetSubject = 'Sushruta Samhita';
          let targetSthana = 'Uttaratantra';
          if (/ashtang|astanga|vagbhat|वाग्भट|a\.h\.|ah\./i.test(fullNormalized)) {
            targetSubject = 'Ashtanga Hridaya';
            targetSthana = 'Uttarasthana';
          }
          if (chNum > 40) {
            targetSubject = 'Sushruta Samhita';
            targetSthana = 'Uttaratantra';
          }
          const candidateTag = `${targetSubject} > ${targetSthana} > Chapter ${chNum}`;
          const validSuggestedTag =
            candidateTag !== tag && isValidClassicalTag(candidateTag) ? candidateTag : undefined;

          return {
            hasMismatch: true,
            type: 'impossible_sthana',
            citationSamhita: citationSamhita || targetSubject,
            claimedSamhita: samhitaName,
            badgeLabel: `⚠️ Impossible Sthana: ${samhitaName} has no ${sthanaName}`,
            detailedMessage: `${samhitaName} strictly contains 8 classical Sthanas and has no ${sthanaName}. Auto-reassign to ${candidateTag}.`,
            suggestedTag: validSuggestedTag,
          };
        }

        // B. Impossible Chapter Number (e.g. Charaka Sutra > 30, Charaka Nidana > 8)
        if (chNum > canonicalSthana.maxChapters) {
          let candidateTag = detectedTarget.fullChapterName;
          if (candidateTag === tag || !isValidClassicalTag(candidateTag)) {
            if (samhitaName === 'Charaka Samhita' && canonicalSthana.name === 'Sutrasthana' && chNum <= 46) {
              candidateTag = `Sushruta Samhita > Sutrasthana > Chapter ${chNum}`;
            } else {
              candidateTag = `${samhitaName} > ${canonicalSthana.name} > Chapter ${canonicalSthana.maxChapters}`;
            }
          }
          const validSuggestedTag =
            candidateTag !== tag && isValidClassicalTag(candidateTag) ? candidateTag : undefined;

          return {
            hasMismatch: true,
            type: 'impossible_chapter',
            citationSamhita: citationSamhita || undefined,
            claimedSamhita: samhitaName,
            badgeLabel: `⚠️ Impossible Chapter: ${samhitaName} ${canonicalSthana.name} has max ${canonicalSthana.maxChapters} chapters (Tagged as Ch ${chNum})`,
            detailedMessage: `${samhitaName} ${canonicalSthana.name} only contains ${canonicalSthana.maxChapters} chapters. Tagging as Chapter ${chNum} is invalid.`,
            suggestedTag: validSuggestedTag,
          };
        }
      }
    }
  }

  return {
    hasMismatch: false,
    type: 'none',
  };
}

/**
 * Checks if a question has an outdated, generic or shifted chapter tag
 * and returns the suggested auto-remap target based on its citation and explanation.
 */
export function checkQuestionRemap(q: Question): {
  needsRemap: boolean;
  currentTag: string;
  suggestedTag: string;
  detectedInfo: DetectedChapterInfo;
} {
  const currentTag = String(q.chapterName || q.ch || '').trim();
  const detected = detectChapterInfo(
    q.r,
    q.explanation,
    { existingChapter: currentTag },
    q.stem
  );

  // If question is manually verified, never suggest automated remap
  if (isQuestionManuallyVerified(q)) {
    return {
      needsRemap: false,
      currentTag,
      suggestedTag: currentTag,
      detectedInfo: detected,
    };
  }

  // Check if Samhita mismatch exists
  const mismatch = detectSamhitaMismatch(q);
  if (
    mismatch.hasMismatch &&
    mismatch.suggestedTag &&
    mismatch.suggestedTag !== currentTag &&
    isValidClassicalTag(mismatch.suggestedTag)
  ) {
    return {
      needsRemap: true,
      currentTag,
      suggestedTag: mismatch.suggestedTag,
      detectedInfo: detected,
    };
  }

  const isCurrentGeneric =
    !currentTag ||
    currentTag === 'Charaka Samhita > Sutrasthana > Chapter 1' ||
    currentTag === 'Chapter 1' ||
    currentTag === '1' ||
    currentTag.startsWith('Uncategorized');

  // If currently generic and detected is a specific valid tag
  if (
    isCurrentGeneric &&
    detected.fullChapterName !== currentTag &&
    detected.fullChapterName !== 'Charaka Samhita > Sutrasthana > Chapter 1' &&
    isValidClassicalTag(detected.fullChapterName)
  ) {
    return {
      needsRemap: true,
      currentTag: currentTag || 'Charaka Samhita > Sutrasthana > Chapter 1',
      suggestedTag: detected.fullChapterName,
      detectedInfo: detected,
    };
  }

  // If citation specifically points to Sushruta or Ashtanga while current is Charaka
  if (
    detected.subject !== 'Charaka Samhita' &&
    currentTag.startsWith('Charaka Samhita') &&
    detected.source === 'citation' &&
    detected.fullChapterName !== currentTag &&
    isValidClassicalTag(detected.fullChapterName)
  ) {
    return {
      needsRemap: true,
      currentTag,
      suggestedTag: detected.fullChapterName,
      detectedInfo: detected,
    };
  }

  // If chapter number in citation is different from currently tagged chapter
  const currentChMatch = currentTag.match(/chapter\s*(\d+)/i);
  const detectedChMatch = detected.chapter.match(/chapter\s*(\d+)/i);
  if (
    currentChMatch &&
    detectedChMatch &&
    currentChMatch[1] !== detectedChMatch[1] &&
    detected.source === 'citation' &&
    detected.confidence === 'high' &&
    detected.fullChapterName !== currentTag &&
    isValidClassicalTag(detected.fullChapterName)
  ) {
    return {
      needsRemap: true,
      currentTag,
      suggestedTag: detected.fullChapterName,
      detectedInfo: detected,
    };
  }

  return {
    needsRemap: false,
    currentTag,
    suggestedTag: currentTag,
    detectedInfo: detected,
  };
}

export interface QuestionAuditResult {
  isValid: boolean;
  issueReason?: string;
  isShifted?: boolean;
  isMalformedStem?: boolean;
  isMissingOptions?: boolean;
  isInvalidAnswerKey?: boolean;
  isSamhitaMismatch?: boolean;
  mismatchDetails?: SamhitaMismatchResult;
}

/**
 * Full Chapter Health & Accuracy Audit for a question:
 * Validates format, stem integrity, 4 options present, valid answer key, and Samhita citation matching.
 */
export function getQuestionAuditStatus(q: Question): QuestionAuditResult {
  // If explicitly verified or manually edited by admin, always treat as valid
  if (isQuestionManuallyVerified(q)) {
    return { isValid: true };
  }

  const stem = String(q.stem || '').trim();

  // 1. Shifted column / numeric stem check
  if (/^\d+\.?$/.test(stem) || stem.length < 5) {
    return {
      isValid: false,
      issueReason: 'Numeric serial number in stem',
      isMalformedStem: true,
    };
  }
  const optA = String((q.o && q.o[0]) || (q as any).options?.[0] || '').trim();
  if (optA.length > 25 && stem.length < 10) {
    return {
      isValid: false,
      issueReason: 'Shifted row (Stem in Option A)',
      isShifted: true,
    };
  }

  // 2. Options validation (must have 4 non-empty options for standard MCQs)
  const validOpts = (q.o || []).filter((opt) => String(opt || '').trim().length > 0);
  if (validOpts.length < 4) {
    return {
      isValid: false,
      issueReason: `Missing options (${validOpts.length}/4 present)`,
      isMissingOptions: true,
    };
  }

  // 3. Answer key validation (must be 0, 1, 2, or 3)
  if (typeof q.c !== 'number' || q.c < 0 || q.c > 3) {
    return {
      isValid: false,
      issueReason: 'Invalid answer key (not Option A–D)',
      isInvalidAnswerKey: true,
    };
  }

  // 4. Samhita & Citation Mismatch
  const mismatch = detectSamhitaMismatch(q);
  if (mismatch.hasMismatch) {
    return {
      isValid: false,
      issueReason: mismatch.badgeLabel ? mismatch.badgeLabel.replace(/^⚠️\s*/, '') : 'Samhita / Citation Mismatch',
      isSamhitaMismatch: true,
      mismatchDetails: mismatch,
    };
  }

  return { isValid: true };
}

/**
 * Helper to determine if a question is malformed / invalid for student tests
 */
export function isQuestionMalformed(q: Question): boolean {
  if (isQuestionManuallyVerified(q)) return false;
  return !getQuestionAuditStatus(q).isValid;
}

/**
 * Returns true if the question passes all validation checks (correct format, options, valid key).
 * If the question has been explicitly marked as Chapter-Verified by an Admin, the Admin's verification
 * is authoritative over automated heuristic citation-mismatch warnings.
 */
export function isValidQuestion(q: Question | any): boolean {
  if (!q) return false;
  if (isQuestionManuallyVerified(q)) return true;
  const stem = String(q.stem || q.question || q.question_text || '').trim();
  if (!stem || /^\d+\.?$/.test(stem) || stem.length < 3) return false;

  const rawOpts = q.o || q.options || [];
  const validOpts = Array.isArray(rawOpts)
    ? rawOpts.filter((opt: any) => String(opt || '').trim().length > 0)
    : [];
  if (validOpts.length < 2) return false;

  const rawAns = q.c ?? q.correctAnswer ?? q.answer ?? q.key;
  if (rawAns === undefined || rawAns === null) return false;
  if (typeof rawAns === 'number') {
    if (rawAns < 0 || rawAns > 3) return false;
  } else {
    const cleanStr = String(rawAns).trim().toUpperCase();
    if (!['0', '1', '2', '3', 'A', 'B', 'C', 'D'].includes(cleanStr)) {
      return false;
    }
  }

  // If verified by Admin, Admin verification is authoritative over heuristic citation mismatch checks
  if (isQuestionChapterVerified(q)) {
    return true;
  }

  const optA = String(validOpts[0] || '').trim();
  if (optA.length > 25 && stem.length < 10) return false;

  return getQuestionAuditStatus(q).isValid;
}

/**
 * Checks whether a question is explicitly marked as Chapter-Verified.
 * Accepts boolean true, string 'true', number 1, or variants across properties.
 */
export function isQuestionChapterVerified(q: Question | any): boolean {
  if (!q) return false;
  if (
    q.is_chapter_verified === false ||
    q.isChapterVerified === false ||
    String(q.is_chapter_verified) === 'false' ||
    String(q.isChapterVerified) === 'false' ||
    q.is_chapter_verified === 0 ||
    q.isChapterVerified === 0
  ) {
    return false;
  }
  return (
    isQuestionManuallyVerified(q) ||
    q.is_chapter_verified === true ||
    q.isChapterVerified === true ||
    q.verified === true ||
    q.is_verified === true ||
    q.isVerified === true ||
    String(q.is_chapter_verified) === 'true' ||
    String(q.isChapterVerified) === 'true' ||
    String(q.verified) === 'true' ||
    String(q.is_verified) === 'true' ||
    q.is_chapter_verified === 1 ||
    q.isChapterVerified === 1 ||
    q.verified === 1 ||
    q.is_verified === 1
  );
}

/**
 * Checks whether a citation string is just a placeholder (e.g. contains ">", matches chapter tag, or is bare ">").
 * In student practice and mock tests, placeholder citations must be hidden.
 */
export function isPlaceholderCitation(ref?: string, chapterName?: string): boolean {
  if (!ref || !ref.trim()) return true;
  const clean = ref.trim();
  if (clean === '>' || clean === '-' || clean === '--' || clean === '.' || clean === '---') return true;
  if (clean.includes('>')) return true;
  if (chapterName && clean.toLowerCase() === chapterName.trim().toLowerCase()) return true;
  if (
    clean.toLowerCase().startsWith('charaka samhita >') ||
    clean.toLowerCase().startsWith('sushruta samhita >') ||
    clean.toLowerCase().startsWith('ashtanga hridaya >') ||
    clean.toLowerCase().startsWith('uncategorized')
  ) {
    return true;
  }
  if (/^chapter\s*\d+$/i.test(clean)) return true;
  return false;
}

export interface ChapterSummaryItem {
  id: string; // e.g. "Charaka Samhita > Sutrasthana > Chapter 1"
  name: string; // "Chapter 1"
  sthana: string; // "Sutrasthana"
  subject: string; // "Charaka Samhita"
  fullBreadcrumb: string;
  total: number;
  valid: number;
  malformed: number;
  verified: number;
}

export interface SthanaSummaryItem {
  name: string; // "Sutrasthana"
  subject: string;
  fullBreadcrumb: string; // "Charaka Samhita > Sutrasthana"
  total: number;
  valid: number;
  malformed: number;
  verified: number;
  chapters: ChapterSummaryItem[];
}

export interface SubjectSummaryItem {
  name: string; // "Charaka Samhita"
  total: number;
  valid: number;
  malformed: number;
  verified: number;
  sthanas: SthanaSummaryItem[];
}

/**
 * Groups all questions into a clean Subject -> Sthana -> Chapter hierarchy
 * with counts for Total, Valid (Live in Tests), and Malformed (Hidden).
 */
export function buildChapterHierarchy(questions: Question[]): SubjectSummaryItem[] {
  const subjectMap: Record<
    string,
    {
      total: number;
      valid: number;
      malformed: number;
      verified: number;
      sthanaMap: Record<
        string,
        {
          total: number;
          valid: number;
          malformed: number;
          verified: number;
          chapterMap: Record<
            string,
            {
              total: number;
              valid: number;
              malformed: number;
              verified: number;
              fullBreadcrumb: string;
            }
          >;
        }
      >;
    }
  > = {};

  questions.forEach((q) => {
    const rawTag = String(q.chapterName || q.ch || 'Uncategorized / Needs Review > General > Chapter 1').trim();
    const parts = rawTag.split('>').map((s) => s.trim());

    let subject = parts[0] || 'Uncategorized / Needs Review';
    let sthana = parts[1] || (subject.includes('Uncategorized') ? 'General' : 'Sutrasthana');
    let chapter = parts[2] || (parts[1] && parts[1].toLowerCase().includes('chapter') ? parts[1] : 'Chapter 1');

    if (!parts[1] && !parts[2]) {
      subject = 'Uncategorized / Needs Review';
      sthana = 'General';
      chapter = rawTag || 'Chapter 1';
    }

    if (!subjectMap[subject]) {
      subjectMap[subject] = { total: 0, valid: 0, malformed: 0, verified: 0, sthanaMap: {} };
    }
    if (!subjectMap[subject].sthanaMap[sthana]) {
      subjectMap[subject].sthanaMap[sthana] = { total: 0, valid: 0, malformed: 0, verified: 0, chapterMap: {} };
    }
    if (!subjectMap[subject].sthanaMap[sthana].chapterMap[chapter]) {
      subjectMap[subject].sthanaMap[sthana].chapterMap[chapter] = {
        total: 0,
        valid: 0,
        malformed: 0,
        verified: 0,
        fullBreadcrumb: `${subject} > ${sthana} > ${chapter}`,
      };
    }

    const malformed = isQuestionMalformed(q);
    const verified = isQuestionChapterVerified(q);

    subjectMap[subject].total += 1;
    subjectMap[subject].sthanaMap[sthana].total += 1;
    subjectMap[subject].sthanaMap[sthana].chapterMap[chapter].total += 1;

    if (verified && !malformed) {
      subjectMap[subject].verified += 1;
      subjectMap[subject].sthanaMap[sthana].verified += 1;
      subjectMap[subject].sthanaMap[sthana].chapterMap[chapter].verified += 1;
    }

    if (malformed) {
      subjectMap[subject].malformed += 1;
      subjectMap[subject].sthanaMap[sthana].malformed += 1;
      subjectMap[subject].sthanaMap[sthana].chapterMap[chapter].malformed += 1;
    } else {
      subjectMap[subject].valid += 1;
      subjectMap[subject].sthanaMap[sthana].valid += 1;
      subjectMap[subject].sthanaMap[sthana].chapterMap[chapter].valid += 1;
    }
  });

  // Convert map to sorted hierarchy
  const subjects: SubjectSummaryItem[] = Object.keys(subjectMap)
    .sort((a, b) => subjectMap[b].total - subjectMap[a].total)
    .map((subjKey) => {
      const subjData = subjectMap[subjKey];
      const sthanas: SthanaSummaryItem[] = Object.keys(subjData.sthanaMap)
        .sort((a, b) => subjData.sthanaMap[b].total - subjData.sthanaMap[a].total)
        .map((sthKey) => {
          const sthData = subjData.sthanaMap[sthKey];
          const chapters: ChapterSummaryItem[] = Object.keys(sthData.chapterMap)
            .sort((a, b) => {
              // Natural chapter number sort (Chapter 1, Chapter 2, ... Chapter 10)
              const numA = parseInt(a.replace(/\D/g, '') || '0', 10);
              const numB = parseInt(b.replace(/\D/g, '') || '0', 10);
              if (numA !== numB) return numA - numB;
              return a.localeCompare(b);
            })
            .map((chKey) => {
              const chData = sthData.chapterMap[chKey];
              return {
                id: chData.fullBreadcrumb,
                name: chKey,
                sthana: sthKey,
                subject: subjKey,
                fullBreadcrumb: chData.fullBreadcrumb,
                total: chData.total,
                valid: chData.valid,
                malformed: chData.malformed,
                verified: chData.verified,
              };
            });

          return {
            name: sthKey,
            subject: subjKey,
            fullBreadcrumb: `${subjKey} > ${sthKey}`,
            total: sthData.total,
            valid: sthData.valid,
            malformed: sthData.malformed,
            verified: sthData.verified,
            chapters,
          };
        });

      return {
        name: subjKey,
        total: subjData.total,
        valid: subjData.valid,
        malformed: subjData.malformed,
        verified: subjData.verified,
        sthanas,
      };
    });

  return subjects;
}

/**
 * Resolves any chapter identifier (syllabus ID, short display label with › or Ch, or partial tag)
 * into the exact canonical `chapter_mapping` string stored in Cloud DB
 * (e.g. "Charaka Samhita > Sutrasthana > Chapter 16").
 */
export function resolveExactChapterMapping(
  identifier: string | number,
  allChapters: Chapter[] = ALL_CHAPTERS
): string {
  if (identifier === undefined || identifier === null) return '';
  const strId = String(identifier).trim();
  if (!strId) return '';

  // 1. Check against provided or syllabus ALL_CHAPTERS
  const chapterList = allChapters && allChapters.length > 0 ? allChapters : ALL_CHAPTERS;
  const numId = typeof identifier === 'number' ? identifier : (!isNaN(Number(strId)) ? Number(strId) : null);

  const matchedCh = chapterList.find((c) => {
    if (numId !== null && c.id === numId) return true;
    if (String(c.id).toLowerCase() === strId.toLowerCase()) return true;
    if (c.name && c.name.toLowerCase() === strId.toLowerCase()) return true;
    return false;
  });

  if (matchedCh) {
    if (matchedCh.exactMapping) {
      return matchedCh.exactMapping;
    }
    const chNum = typeof matchedCh.n === 'number'
      ? matchedCh.n
      : (String(matchedCh.n).match(/\d+/) ? String(matchedCh.n).match(/\d+/)![0] : null);
    if (chNum) {
      return `${matchedCh.sam} > ${matchedCh.sth} > Chapter ${chNum}`;
    }
    if (matchedCh.sth === matchedCh.name) {
      return `${matchedCh.sam} > ${matchedCh.name}`;
    }
    return `${matchedCh.sam} > ${matchedCh.sth} > ${matchedCh.name}`;
  }

  // 2. Normalize display strings like 'Charaka Samhita › Sutrasthana › Ch 16' (never split on '/' inside topic names!)
  const normalized = strId.replace(/[›→]/g, '>').replace(/\s*>\s*/g, ' > ').trim();
  const parts = normalized.split('>').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    const sam = parts[0];
    const sth = parts[1];
    let chPart = parts.slice(2).join(' > ').trim();
    const numMatch = chPart.match(/^(?:ch\.?|chapter)?\s*(\d+)$/i);
    if (numMatch) {
      chPart = `Chapter ${numMatch[1]}`;
    }
    return `${sam} > ${sth} > ${chPart}`;
  }
  if (parts.length === 2) {
    return `${parts[0]} > ${parts[1]}`;
  }

  return strId;
}

