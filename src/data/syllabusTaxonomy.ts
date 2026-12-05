import { SamhitaDef } from '../types';

export interface TaxonomySthana {
  name: string;
  maxChapters: number;
  aliases?: string[];
}

export interface TaxonomySubject {
  name: string;
  groupIndex: 0 | 1 | 2;
  isClassicalSamhita: boolean;
  aliases?: string[];
  sthanas: TaxonomySthana[];
}

export const SYLLABUS_GROUPS = ['Major Samhitas', 'Minor Samhitas', 'BAMS Subjects'] as const;

export const CUSTOM_TOPIC_VALUE = '__CUSTOM_TOPIC__';

export const NON_SAMHITA_SECTIONS: TaxonomySthana[] = [
  {
    name: 'General / Full Subject',
    maxChapters: 30,
    aliases: [
      'general / full subject',
      'general / other',
      'general',
      'full subject',
      'सामान्य',
      'samanya siddhanta',
      'aushadhi dravya',
      'rasashastra',
      'bhaishajya kalpana',
      'modern medicine',
      'research methodology',
    ],
  },
  {
    name: 'Paper 1',
    maxChapters: 30,
    aliases: ['paper 1', 'paper-1', 'paper i', 'part 1'],
  },
  {
    name: 'Paper 2',
    maxChapters: 30,
    aliases: ['paper 2', 'paper-2', 'paper ii', 'part 2'],
  },
  {
    name: 'Topic-Wise',
    maxChapters: 30,
    aliases: ['topic-wise', 'topic wise', 'topics', 'topic', 'unit-wise'],
  },
];

const cloneNonSamhitaSections = (): TaxonomySthana[] =>
  NON_SAMHITA_SECTIONS.map((s) => ({
    ...s,
    aliases: s.aliases ? [...s.aliases] : undefined,
  }));

export const SYLLABUS_TAXONOMY: TaxonomySubject[] = [
  // =========================================================================
  // 1. MAJOR CLASSICAL SAMHITAS (Brihat Trayi + Kashyapa)
  // =========================================================================
  {
    name: 'Charaka Samhita',
    groupIndex: 0,
    isClassicalSamhita: true,
    aliases: ['charak samhita', 'charaka', 'charak', 'चरक संहिता', 'चरक'],
    sthanas: [
      { name: 'Sutrasthana', maxChapters: 30, aliases: ['sutra', 'sūtra', 'सूत्रस्थान', 'सूत्र', 'सू'] },
      { name: 'Nidanasthana', maxChapters: 8, aliases: ['nidana', 'nidāna', 'निदानस्थान', 'निदान', 'नि'] },
      { name: 'Vimanasthana', maxChapters: 8, aliases: ['vimana', 'vimāna', 'विमानस्थान', 'विमान', 'वि'] },
      { name: 'Sharirasthana', maxChapters: 8, aliases: ['sharira', 'śārīra', 'शारीरस्थान', 'शारीर', 'शा'] },
      { name: 'Indriyasthana', maxChapters: 12, aliases: ['indriya', 'इन्द्रियस्थान', 'इन्द्रिय', 'इन्'] },
      { name: 'Chikitsasthana', maxChapters: 30, aliases: ['chikitsa', 'cikitsā', 'चिकित्सास्थान', 'चिकित्सा', 'चि'] },
      { name: 'Kalpasthana', maxChapters: 12, aliases: ['kalpa', 'कल्पस्थान', 'कल्प', 'क'] },
      { name: 'Siddhisthana', maxChapters: 12, aliases: ['siddhi', 'सिद्धिस्थान', 'सिद्धि', 'सि'] },
    ],
  },
  {
    name: 'Sushruta Samhita',
    groupIndex: 0,
    isClassicalSamhita: true,
    aliases: ['sushrut samhita', 'sushruta', 'sushrut', 'सुश्रुत संहिता', 'सुश्रुत'],
    sthanas: [
      { name: 'Sutrasthana', maxChapters: 46, aliases: ['sutra', 'sūtra', 'सूत्रस्थान', 'सूत्र', 'सू'] },
      { name: 'Nidanasthana', maxChapters: 16, aliases: ['nidana', 'nidāna', 'निदानस्थान', 'निदान', 'नि'] },
      { name: 'Sharirasthana', maxChapters: 10, aliases: ['sharira', 'śārīra', 'शारीरस्थान', 'शारीर', 'शा'] },
      { name: 'Chikitsasthana', maxChapters: 40, aliases: ['chikitsa', 'cikitsā', 'चिकित्सास्थान', 'चिकित्सा', 'चि'] },
      { name: 'Kalpasthana', maxChapters: 8, aliases: ['kalpa', 'कल्पस्थान', 'कल्प', 'क'] },
      { name: 'Uttaratantra', maxChapters: 66, aliases: ['uttaratantra', 'uttara', 'uttar', 'उत्तरतन्त्र', 'उत्तरस्थान', 'उत्तर', 'उ'] },
    ],
  },
  {
    name: 'Ashtanga Hridaya',
    groupIndex: 0,
    isClassicalSamhita: true,
    aliases: ['ashtanga hridayam', 'astanga hridaya', 'vagbhata', 'अष्टाङ्ग हृदय', 'अष्टांग हृदय'],
    sthanas: [
      { name: 'Sutrasthana', maxChapters: 30, aliases: ['sutra', 'sūtra', 'सूत्रस्थान', 'सूत्र', 'सू'] },
      { name: 'Sharirasthana', maxChapters: 6, aliases: ['sharira', 'śārīra', 'शारीरस्थान', 'शारीर', 'शा'] },
      { name: 'Nidanasthana', maxChapters: 16, aliases: ['nidana', 'nidāna', 'निदानस्थान', 'निदान', 'नि'] },
      { name: 'Chikitsasthana', maxChapters: 22, aliases: ['chikitsa', 'cikitsā', 'चिकित्सास्थान', 'चिकित्सा', 'चि'] },
      { name: 'Kalpasiddhisthana', maxChapters: 6, aliases: ['kalpasiddhi', 'kalpasiddhisthana', 'kalpa', 'kalpasthana', 'कल्पसिद्धि', 'कल्प', 'क'] },
      { name: 'Uttarasthana', maxChapters: 40, aliases: ['uttarasthana', 'uttara', 'uttar', 'उत्तरस्थान', 'उत्तरतन्त्र', 'उत्तर', 'उ'] },
    ],
  },
  {
    name: 'Ashtanga Sangraha',
    groupIndex: 0,
    isClassicalSamhita: true,
    aliases: ['astanga sangraha', 'अष्टाङ्ग संग्रह', 'अष्टांग संग्रह'],
    sthanas: [
      { name: 'Sutrasthana', maxChapters: 40, aliases: ['sutra', 'sūtra', 'सूत्रस्थान', 'सूत्र', 'सू'] },
      { name: 'Sharirasthana', maxChapters: 12, aliases: ['sharira', 'śārīra', 'शारीरस्थान', 'शारीर', 'शा'] },
      { name: 'Nidanasthana', maxChapters: 16, aliases: ['nidana', 'nidāna', 'निदानस्थान', 'निदान', 'नि'] },
      { name: 'Chikitsasthana', maxChapters: 24, aliases: ['chikitsa', 'cikitsā', 'चिकित्सास्थान', 'चिकित्सा', 'चि'] },
      { name: 'Kalpasthana', maxChapters: 8, aliases: ['kalpa', 'कल्पस्थान', 'कल्प', 'क'] },
      { name: 'Uttaratantra', maxChapters: 50, aliases: ['uttaratantra', 'uttara', 'uttar', 'उत्तरतन्त्र', 'उत्तरस्थान', 'उत्तर', 'उ'] },
    ],
  },

  // =========================================================================
  // 2. MINOR & CLASSICAL SAMHITAS
  // =========================================================================
  {
    name: 'Kashyapa Samhita',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['kashyap samhita', 'kashyapa', 'काश्यप संहिता', 'काश्यप'],
    sthanas: [
      { name: 'Sutrasthana', maxChapters: 30, aliases: ['sutra', 'sūtra', 'सूत्रस्थान', 'सूत्र', 'सू'] },
      { name: 'Nidanasthana', maxChapters: 8, aliases: ['nidana', 'nidāna', 'निदानस्थान', 'निदान', 'नि'] },
      { name: 'Vimanasthana', maxChapters: 8, aliases: ['vimana', 'vimāna', 'विमानस्थान', 'विमान', 'वि'] },
      { name: 'Sharirasthana', maxChapters: 8, aliases: ['sharira', 'śārīra', 'शारीरस्थान', 'शारीर', 'शा'] },
      { name: 'Indriyasthana', maxChapters: 12, aliases: ['indriya', 'इन्द्रियस्थान', 'इन्द्रिय', 'इन्'] },
      { name: 'Chikitsasthana', maxChapters: 30, aliases: ['chikitsa', 'cikitsā', 'चिकित्सास्थान', 'चिकित्सा', 'चि'] },
      { name: 'Siddhisthana', maxChapters: 12, aliases: ['siddhi', 'सिद्धिस्थान', 'सिद्धि', 'सि'] },
      { name: 'Kalpasthana', maxChapters: 12, aliases: ['kalpa', 'कल्पस्थान', 'कल्प', 'क'] },
      { name: 'Khilasthana', maxChapters: 80, aliases: ['khila', 'खिलस्थान', 'खिल', 'खि'] },
    ],
  },
  {
    name: 'Madhava Nidana',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['madhav nidana', 'madhava', 'माधव निदान'],
    sthanas: [
      { name: 'Nidana chapters', maxChapters: 69, aliases: ['nidana', 'rogavinishchaya', 'निदान'] },
    ],
  },
  {
    name: 'Sharangadhara Samhita',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['sharngadhara samhita', 'sharangadhara', 'sarangadhara', 'शार्ङ्गधर संहिता'],
    sthanas: [
      { name: 'Purva Khanda', maxChapters: 7, aliases: ['purva', 'पूर्वखण्ड', 'पूर्व'] },
      { name: 'Madhyama Khanda', maxChapters: 12, aliases: ['madhyama', 'मध्यमखण्ड', 'मध्यम'] },
      { name: 'Uttara Khanda', maxChapters: 13, aliases: ['uttara', 'उत्तरखण्ड', 'उत्तर'] },
    ],
  },
  {
    name: 'Bhavaprakasha',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['bhavprakash', 'bhava prakasha', 'भावप्रकाश'],
    sthanas: [
      { name: 'Purva Khanda', maxChapters: 6, aliases: ['purva', 'पूर्वखण्ड', 'पूर्व'] },
      { name: 'Madhyama Khanda', maxChapters: 80, aliases: ['madhyama', 'मध्यमखण्ड', 'मध्यम'] },
      { name: 'Uttara Khanda', maxChapters: 10, aliases: ['uttara', 'उत्तरखण्ड', 'उत्तर'] },
    ],
  },
  {
    name: 'Yogaratnakara',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['yoga ratnakara', 'yogaratnakar', 'योगरत्नाकर'],
    sthanas: [
      { name: 'Purvardha', maxChapters: 50, aliases: ['purva', 'purvardha', 'पूर्वार्ध'] },
      { name: 'Uttarardha', maxChapters: 30, aliases: ['uttara', 'uttarardha', 'उत्तरार्ध'] },
    ],
  },
  {
    name: 'Bhaishajya Ratnavali',
    groupIndex: 1,
    isClassicalSamhita: true,
    aliases: ['bhaishajya ratnawali', 'bhaisajya ratnavali', 'भैषज्य रत्नावली'],
    sthanas: [
      { name: 'Prakarana / Chapters', maxChapters: 80, aliases: ['prakarana', 'chapter', 'general'] },
      { name: 'General / Full Subject', maxChapters: 30, aliases: ['general', 'full subject'] },
      { name: 'Topic-Wise', maxChapters: 30, aliases: ['topic-wise', 'topic'] },
    ],
  },

  // =========================================================================
  // 3. BAMS 1st–4th YEAR & CLINICAL SUBJECTS
  // =========================================================================
  {
    name: 'Rachana Sharir (Anatomy)',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['rachana sharir', 'rachna sharir', 'anatomy', 'osteology', 'asthi sharir', 'शारीर रचना', 'रचना शारीर'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Kriya Sharir (Physiology)',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['kriya sharir', 'physiology', 'क्रिया शारीर'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Padartha Vigyan & Ayurveda Itihas',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['padartha vigyan', 'padartha vijnana', 'ayurveda itihas', 'padartha', 'पदार्थ विज्ञान'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Sanskrit',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['sanskrit', 'vyakarana', 'संस्कृत'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Dravyaguna',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['dravyaguna', 'dravyaguna vigyan', 'dravyaguna vijnana', 'द्रव्यगुण'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Rasashastra & Bhaishajya Kalpana',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['rasashastra', 'rasa shastra', 'bhaishajya kalpana', 'रसशास्त्र', 'भैषज्य कल्पना'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Roga Nidana & Vikriti Vigyan',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['roga nidana', 'vikriti vigyan', 'roganidana', 'रोग निदान', 'विकृति विज्ञान'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Swasthavritta & Yoga',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['swasthavritta', 'swastha vritta', 'yoga', 'स्वस्थवृत्त'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Agada Tantra & Vyavahara Ayurveda',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['agada tantra', 'agadatantra', 'vyavahara ayurveda', 'toxicology', 'अगदतन्त्र'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Kayachikitsa',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['kayachikitsa', 'kaya chikitsa', 'कायचिकित्सा'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Panchakarma',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['panchakarma', 'pancha karma', 'पञ्चकर्म', 'पंचकर्म'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Shalya Tantra',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['shalya tantra', 'shalya', 'surgery', 'शल्यतन्त्र'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Shalakya Tantra',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['shalakya tantra', 'shalakya', 'शालाक्यतन्त्र'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Prasuti Tantra & Stri Roga',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['prasuti tantra', 'prasuti & stri roga', 'stri roga', 'prasuti', 'प्रसूति तन्त्र'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Kaumarbhritya',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['kaumarbhritya', 'kaumarabhritya', 'balaroga', 'pediatrics', 'कौमारभृत्य'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Research Methodology & Medical Statistics',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['research methodology', 'medical statistics', 'biostatistics', 'research', 'statistics', 'अनुसंधान'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'GK (General Knowledge)',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['gk', 'g.k.', 'general knowledge', 'current affairs', 'सामान्य ज्ञान'],
    sthanas: cloneNonSamhitaSections(),
  },
  {
    name: 'Modern Medicine / Other',
    groupIndex: 2,
    isClassicalSamhita: false,
    aliases: ['modern medicine', 'modern / other', 'modern', 'allopathy', 'general / other', 'other'],
    sthanas: cloneNonSamhitaSections(),
  },
];

export const ALL_SAMHITA_AND_SUBJECT_NAMES: string[] = SYLLABUS_TAXONOMY.map((s) => s.name);

export const CLASSICAL_SAMHITA_SUBJECTS: TaxonomySubject[] = SYLLABUS_TAXONOMY.filter(
  (s) => s.isClassicalSamhita
);

export const BAMS_CLINICAL_SUBJECTS: TaxonomySubject[] = SYLLABUS_TAXONOMY.filter(
  (s) => !s.isClassicalSamhita
);

export const SYLLABUS_SCHEMA_MAP: Record<
  string,
  { name: string; totalChapters: number; sthanas: TaxonomySthana[]; isClassicalSamhita: boolean }
> = SYLLABUS_TAXONOMY.reduce(
  (acc, item) => {
    const totalChapters = item.sthanas.reduce((sum, s) => sum + s.maxChapters, 0);
    acc[item.name] = {
      name: item.name,
      totalChapters,
      sthanas: item.sthanas,
      isClassicalSamhita: item.isClassicalSamhita,
    };
    return acc;
  },
  {} as Record<
    string,
    { name: string; totalChapters: number; sthanas: TaxonomySthana[]; isClassicalSamhita: boolean }
  >
);

export const SAMHITA_MAX_CHAPTERS_MAP: Record<string, Record<string, number>> = SYLLABUS_TAXONOMY.reduce(
  (acc, item) => {
    const inner: Record<string, number> = {};
    item.sthanas.forEach((st) => {
      inner[st.name] = st.maxChapters;
    });
    acc[item.name] = inner;
    return acc;
  },
  {} as Record<string, Record<string, number>>
);

export const RAW_TREE_DEFINITIONS: SamhitaDef[] = SYLLABUS_TAXONOMY.map((item) => ({
  name: item.name,
  groupIndex: item.groupIndex,
  sthanas: item.sthanas.map((st): [string, number] => [st.name, st.maxChapters]),
}));

export function findTaxonomySubject(nameOrAlias?: string | null): TaxonomySubject | null {
  const clean = String(nameOrAlias || '').trim().toLowerCase();
  if (!clean) return null;
  const flatClean = clean.replace(/[^a-z0-9]/g, '');

  // 1. Exact canonical match (or normalized space/punctuation match)
  const exact = SYLLABUS_TAXONOMY.find(
    (s) =>
      s.name.toLowerCase() === clean ||
      (flatClean.length >= 3 && s.name.toLowerCase().replace(/[^a-z0-9]/g, '') === flatClean)
  );
  if (exact) return exact;

  // 2. Canonical partial or alias match
  for (const subj of SYLLABUS_TAXONOMY) {
    if (
      subj.aliases?.some((a) => {
        const lowerA = a.toLowerCase();
        if (lowerA.length <= 3) {
          const escaped = lowerA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(clean);
        }
        const flatA = lowerA.replace(/[^a-z0-9]/g, '');
        return (
          clean === lowerA ||
          clean.includes(lowerA) ||
          (flatA.length >= 4 && flatClean.includes(flatA))
        );
      })
    ) {
      return subj;
    }
    const flatSubj = subj.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (
      clean.includes(subj.name.toLowerCase()) ||
      subj.name.toLowerCase().includes(clean) ||
      (flatSubj.length >= 4 && flatClean.includes(flatSubj))
    ) {
      return subj;
    }
  }
  return null;
}

export function isClassicalSamhitaSubject(subjectName?: string | null): boolean {
  const subj = findTaxonomySubject(subjectName);
  return subj ? subj.isClassicalSamhita : false;
}

/**
 * Major Brihattrayi + Sangraha Samhitas use the 3-level structure: Samhita > Sthana > Chapter.
 * Minor Samhitas and BAMS Subjects use the 2-level structure: Subject / Minor Samhita > Topic.
 */
export const MAJOR_SAMHITA_NAMES: string[] = [
  'Charaka Samhita',
  'Sushruta Samhita',
  'Ashtanga Hridaya',
  'Ashtanga Sangraha',
];

export function isMajorSamhitaSubject(subjectName?: string | null): boolean {
  const subj = findTaxonomySubject(subjectName);
  return subj ? subj.groupIndex === 0 : false;
}

export function getSthanasForSubject(subjectName?: string | null): TaxonomySthana[] {
  const subj = findTaxonomySubject(subjectName);
  if (subj && subj.sthanas.length > 0) return subj.sthanas;
  return cloneNonSamhitaSections();
}

export function getChapterDropdownOptions(
  subjectName: string,
  sthanaName: string,
  customTopicNames: string[] = []
): string[] {
  const subj = findTaxonomySubject(subjectName);
  const sthanas = getSthanasForSubject(subjectName);
  const sth =
    sthanas.find((s) => s.name.toLowerCase() === String(sthanaName || '').toLowerCase()) ||
    sthanas[0];
  const isNonSamhita = subj ? !subj.isClassicalSamhita : true;
  const maxCh = isNonSamhita ? Math.max(sth?.maxChapters || 30, 30) : sth?.maxChapters || 30;

  const options: string[] = [];
  const seen = new Set<string>();
  const addUnique = (opt: string) => {
    const clean = (opt || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      options.push(clean);
    }
  };

  customTopicNames.forEach(addUnique);

  if (isNonSamhita) {
    addUnique('General / All');
  }
  for (let i = 1; i <= maxCh; i++) {
    addUnique(`Chapter ${i}`);
  }
  return options;
}

export function isCustomTopicChapterValue(
  subjectName: string,
  sthanaName: string,
  chapterValue?: string | null,
  customTopicNames: string[] = []
): boolean {
  const val = String(chapterValue || '').trim();
  if (!val) return false;
  const options = getChapterDropdownOptions(subjectName, sthanaName, customTopicNames);
  return !options.includes(val);
}
