import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { Difficulty, MatchPair, Question, QuestionType } from '../../types';
import { backend, isQuestionEditor } from '../../services/backend';
import { GeminiService, AIProvider } from '../../services/gemini';
import { useApp } from '../../context/AppContext';
import {
  detectChapterInfo,
  isQuestionChapterVerified,
  isUncategorizedQuestion,
  parseChapterMappingString,
} from '../../utils/chapterMapper';
import {
  parseAssertionReason,
  parseStatementType,
} from '../../utils/spreadsheetHelper';
import {
  findTaxonomySubject,
  getChapterDropdownOptions,
  getSthanasForSubject,
  isMajorSamhitaSubject,
} from '../../data/syllabusTaxonomy';
import { Portal } from '../common/Portal';
import { TaxonomyTargetSelector } from './TaxonomyTargetSelector';
import { AISettingsModal } from './AISettingsModal';

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  standard: 'Standard MCQ',
  assertion_reason: 'Assertion / Reason',
  match_the_pair: 'Match the Pair',
  statement_type: 'Statement Type',
};

const AI_QUICK_CHIPS = [
  {
    label: 'Convert to Statement I & II',
    instruction:
      'Convert this question into NTA AIAPGET Statement I & Statement II format. DO NOT cut or shorten the question concepts. Formulate Statement I and Statement II with full bilingual text in BOTH English and Devanagari Hindi. NEVER label as A: or R:. Provide a full bilingual explanation in BOTH English and natural Hindi (हिंदी व्याख्या:) with classical Shloka citations explaining why Statement I and Statement II are true or false.',
    actionName: 'Statement I & II Conversion',
  },
  {
    label: 'Convert to Assertion–Reason',
    instruction:
      'Convert this question into NTA AIAPGET Assertion (A) and Reason (R) format. DO NOT cut the core question concepts. Formulate Assertion (A) and Reason (R) with full bilingual text in BOTH English and Devanagari Hindi. Provide a full bilingual explanation in BOTH English and natural Hindi (हिंदी व्याख्या:) with classical Shloka citations.',
    actionName: 'Assertion–Reason Conversion',
  },
  {
    label: 'Convert to Direct MCQ',
    instruction:
      'Convert this question into a direct single-best-answer standard MCQ with 4 plausible choices A-D in English and Devanagari Hindi. Provide a full bilingual explanation in BOTH English and natural Hindi (हिंदी व्याख्या:).',
    actionName: 'Direct MCQ Conversion',
  },
  {
    label: 'Fix Bilingual Hindi',
    instruction:
      'Fix and polish bilingual English and Devanagari Hindi for Question Text, all Options A-D, and provide a full bilingual explanation in English and natural Hindi (हिंदी व्याख्या:). Keep the correct answer index unchanged.',
    actionName: 'Bilingual Hindi Polishing',
  },
];

const STANDARD_AR_OPTIONS = [
  'Both (A) and (R) are true and (R) is the correct explanation of (A) / (A) और (R) दोनों सही हैं और (R), (A) की सही व्याख्या है',
  'Both (A) and (R) are true but (R) is NOT the correct explanation of (A) / (A) और (R) दोनों सही हैं परंतु (R), (A) की सही व्याख्या नहीं है',
  '(A) is true but (R) is false / (A) सही है परंतु (R) सही नहीं है',
  '(A) is false but (R) is true / (A) सही नहीं है परंतु (R) सही है',
];

const STANDARD_STATEMENT_OPTIONS = [
  'Both Statement I and Statement II are correct / दोनों कथन I और II सही हैं',
  'Both Statement I and Statement II are incorrect / दोनों कथन I और II गलत हैं',
  'Statement I is correct but Statement II is incorrect / कथन I सही है परंतु कथन II गलत है',
  'Statement I is incorrect but Statement II is correct / कथन I गलत है परंतु कथन II सही है',
];

export interface QuestionEditorModalProps {
  visible: boolean;
  editingQuestion: Question | null;
  questionNumber?: number;
  defaultChapterMapping?: string;
  defaultVerified?: boolean;
  onClose: () => void;
  onSaved: (savedQuestion: Question, isNew: boolean) => void;
  onOpenAISettings?: () => void;
  onShowToast?: (msg: string) => void;
}

const buildMappingFromDropdowns = (samhita: string, sthana: string, chapter: string): string => {
  const cleanCh = (chapter || '').trim() || 'General / All';
  if (
    !isMajorSamhitaSubject(samhita) &&
    (sthana === 'Topic-Wise' || sthana === 'General / Full Subject')
  ) {
    return `${samhita} > ${cleanCh}`;
  }
  return `${samhita} > ${sthana} > ${cleanCh}`;
};

const parseDropdownValuesFromTag = (
  tag: string
): { samhita: string; sthana: string; chapter: string } => {
  const parsed = parseChapterMappingString(tag);
  const subj = findTaxonomySubject(parsed.samhita);
  if (
    !subj ||
    parsed.samhita.toLowerCase().includes('uncategorized') ||
    parsed.samhita.toLowerCase().includes('needs review')
  ) {
    const defaultSam = 'Charaka Samhita';
    const sthanas = getSthanasForSubject(defaultSam);
    const sthMatch = sthanas.find((s) => s.name.toLowerCase() === parsed.sthana.toLowerCase());
    const resolvedSthana = sthMatch ? sthMatch.name : sthanas[0]?.name || 'Sutrasthana';
    const resolvedChapter =
      !parsed.chapter || parsed.chapter.toLowerCase().includes('general')
        ? 'Chapter 1'
        : parsed.chapter;
    return { samhita: defaultSam, sthana: resolvedSthana, chapter: resolvedChapter };
  }

  const sthanas = getSthanasForSubject(subj.name);
  const sthMatch = sthanas.find((s) => s.name.toLowerCase() === parsed.sthana.toLowerCase());
  const resolvedSthana =
    sthMatch?.name ||
    (!subj.isClassicalSamhita && sthanas.find((s) => s.name === 'Topic-Wise')?.name) ||
    sthanas[0]?.name ||
    'General / Full Subject';

  return {
    samhita: subj.name,
    sthana: resolvedSthana,
    chapter: parsed.chapter || 'Chapter 1',
  };
};

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  visible,
  editingQuestion,
  questionNumber,
  defaultChapterMapping,
  defaultVerified = true,
  onClose,
  onSaved,
  onOpenAISettings,
  onShowToast,
}) => {
  const { currentUser, refreshQuestions } = useApp();
  const isEditor = isQuestionEditor(currentUser);

  // Form fields
  const [qType, setQType] = useState<QuestionType>('standard');
  const [chapterName, setChapterName] = useState<string>(
    'Uncategorized / Needs Review > General > Chapter 1'
  );
  const [refSource, setRefSource] = useState<string>('');
  const [difficulty, setDifficulty] = useState<Difficulty>(1);
  const [stem, setStem] = useState<string>('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctAnswer, setCorrectAnswer] = useState<number>(0);
  const [explanation, setExplanation] = useState<string>('');

  // Conditional fields
  const [assertionText, setAssertionText] = useState<string>('');
  const [reasonText, setReasonText] = useState<string>('');
  const [statement1, setStatement1] = useState<string>('');
  const [statement2, setStatement2] = useState<string>('');
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>([
    { left: 'A. Item 1', right: 'I. Value 1' },
    { left: 'B. Item 2', right: 'II. Value 2' },
    { left: 'C. Item 3', right: 'III. Value 3' },
    { left: 'D. Item 4', right: 'IV. Value 4' },
  ]);

  // Verification & Chapter mapping editor state
  const [isChapterVerifiedField, setIsChapterVerifiedField] = useState<boolean>(false);
  const [isEditingChapterMapping, setIsEditingChapterMapping] = useState<boolean>(false);
  const [editDropdownSamhita, setEditDropdownSamhita] = useState<string>('Charaka Samhita');
  const [editDropdownSthana, setEditDropdownSthana] = useState<string>('Sutrasthana');
  const [editDropdownChapter, setEditDropdownChapter] = useState<string>('Chapter 1');

  // Submit & Validation state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // AI Assistant state
  const [activeAIProvider, setActiveAIProvider] = useState<AIProvider>('gemini');
  const [isAiRephrasing, setIsAiRephrasing] = useState<boolean>(false);
  const [isAiRephrased, setIsAiRephrased] = useState<boolean>(false);
  const [aiCustomInstruction, setAiCustomInstruction] = useState<string>('');
  const [aiActionLabel, setAiActionLabel] = useState<string>('AI Rephrased');
  const [aiError, setAiError] = useState<string | null>(null);
  const [originalBeforeAI, setOriginalBeforeAI] = useState<{
    qType: QuestionType;
    stem: string;
    options: string[];
    correctAnswer: number;
    explanation: string;
    assertionText: string;
    reasonText: string;
    statement1: string;
    statement2: string;
  } | null>(null);
  const [internalAISettingsOpen, setInternalAISettingsOpen] = useState<boolean>(false);

  const notifyToast = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  const refreshAIProvider = async () => {
    try {
      const p = await GeminiService.getProvider();
      setActiveAIProvider(p);
    } catch {
      // Ignore provider read errors
    }
  };

  useEffect(() => {
    if (!visible) return;
    refreshAIProvider();
    setSaveError(null);
    setOriginalBeforeAI(null);
    setIsAiRephrased(false);
    setIsAiRephrasing(false);
    setAiCustomInstruction('');
    setAiActionLabel('AI Rephrased');
    setAiError(null);
    setIsEditingChapterMapping(false);

    if (editingQuestion) {
      const q = editingQuestion;
      setQType(q.questionType || 'standard');
      const existingTag =
        q.chapterName ||
        (q as any).chapter_mapping ||
        String(q.ch || 'Charaka Samhita > Sutrasthana > Chapter 1');
      setChapterName(existingTag);
      setRefSource(q.r || '');
      setDifficulty((q.d ?? 1) as Difficulty);
      setOptions(
        q.o && q.o.length >= 4
          ? [...q.o]
          : [q.o?.[0] || '', q.o?.[1] || '', q.o?.[2] || '', q.o?.[3] || '']
      );
      setCorrectAnswer(q.c ?? 0);
      setExplanation(q.explanation || (q as any).exp || '');

      let aText = q.assertionText || '';
      let rText = q.reasonText || '';
      let initialStem = q.stem || '';
      if (initialStem && (q.questionType === 'assertion_reason' || !aText || !rText)) {
        const extracted = parseAssertionReason(initialStem);
        if (!aText && extracted.assertion) aText = extracted.assertion;
        if (!rText && extracted.reason) rText = extracted.reason;
        if (extracted.cleanedStem && (extracted.assertion || extracted.reason)) {
          initialStem = extracted.cleanedStem;
        }
      }
      setAssertionText(aText);
      setReasonText(rText);

      let s1 = q.statement1 || '';
      let s2 = q.statement2 || '';
      if (initialStem && (q.questionType === 'statement_type' || !s1 || !s2)) {
        const extracted = parseStatementType(initialStem);
        if (!s1 && extracted.statement1) s1 = extracted.statement1;
        if (!s2 && extracted.statement2) s2 = extracted.statement2;
        if (extracted.cleanedStem && (extracted.statement1 || extracted.statement2)) {
          initialStem = extracted.cleanedStem;
        }
      }
      setStatement1(s1);
      setStatement2(s2);
      setStem(initialStem);

      const isUncat = isUncategorizedQuestion(q);
      setIsChapterVerifiedField(isUncat ? false : isQuestionChapterVerified(q));

      let effectiveTag = existingTag;
      if (isUncat && (q.r || q.explanation || q.stem)) {
        const detected = detectChapterInfo(q.r, q.explanation, {}, q.stem);
        if (detected.subject && !detected.subject.toLowerCase().includes('uncategorized')) {
          effectiveTag = detected.fullChapterName;
        }
      }
      const parsed = parseDropdownValuesFromTag(effectiveTag);
      setEditDropdownSamhita(parsed.samhita);
      setEditDropdownSthana(parsed.sthana);
      setEditDropdownChapter(parsed.chapter);

      if (q.matchPairs && q.matchPairs.length > 0) {
        setMatchPairs(q.matchPairs);
      } else {
        setMatchPairs([
          { left: 'A. Item 1', right: 'I. Value 1' },
          { left: 'B. Item 2', right: 'II. Value 2' },
          { left: 'C. Item 3', right: 'III. Value 3' },
          { left: 'D. Item 4', right: 'IV. Value 4' },
        ]);
      }
    } else {
      const initialTag =
        defaultChapterMapping || 'Uncategorized / Needs Review > General > Chapter 1';
      setQType('standard');
      setChapterName(initialTag);
      setRefSource('');
      setDifficulty(1);
      setStem('');
      setOptions(['', '', '', '']);
      setCorrectAnswer(0);
      setExplanation('');
      setAssertionText('');
      setReasonText('');
      setStatement1('');
      setStatement2('');
      setMatchPairs([
        { left: 'A. Item 1', right: 'I. Value 1' },
        { left: 'B. Item 2', right: 'II. Value 2' },
        { left: 'C. Item 3', right: 'III. Value 3' },
        { left: 'D. Item 4', right: 'IV. Value 4' },
      ]);
      const isUncat = isUncategorizedQuestion({ chapterName: initialTag });
      setIsChapterVerifiedField(!isUncat && Boolean(defaultVerified));

      const parsed = parseDropdownValuesFromTag(initialTag);
      setEditDropdownSamhita(parsed.samhita);
      setEditDropdownSthana(parsed.sthana);
      setEditDropdownChapter(parsed.chapter);
    }
  }, [visible, editingQuestion, defaultChapterMapping, defaultVerified, isEditor]);

  if (!visible) return null;

  const handleStartEditChapterMapping = () => {
    let effectiveTag = chapterName;
    if (
      (!effectiveTag ||
        effectiveTag.toLowerCase().includes('uncategorized') ||
        effectiveTag.toLowerCase().includes('needs review')) &&
      refSource
    ) {
      const detected = detectChapterInfo(refSource, explanation, {}, stem);
      if (detected.subject && !detected.subject.toLowerCase().includes('uncategorized')) {
        effectiveTag = detected.fullChapterName;
      }
    }
    const parsed = parseDropdownValuesFromTag(effectiveTag);
    setEditDropdownSamhita(parsed.samhita);
    setEditDropdownSthana(parsed.sthana);
    setEditDropdownChapter(parsed.chapter);
    setIsEditingChapterMapping(true);
  };

  const handleFinishEditChapterMapping = () => {
    const updated = buildMappingFromDropdowns(
      editDropdownSamhita,
      editDropdownSthana,
      editDropdownChapter
    );
    setChapterName(updated);
    setIsEditingChapterMapping(false);
  };

  const handleSelectQuestionType = (type: QuestionType) => {
    setQType(type);
    if (type === 'statement_type') {
      let curS1 = statement1.trim();
      let curS2 = statement2.trim();
      if (!curS1 || !curS2) {
        const ext = parseStatementType(stem);
        if (!curS1 && ext.statement1) {
          curS1 = ext.statement1;
          setStatement1(curS1);
        }
        if (!curS2 && ext.statement2) {
          curS2 = ext.statement2;
          setStatement2(curS2);
        }
        if (ext.cleanedStem && (ext.statement1 || ext.statement2)) {
          setStem(ext.cleanedStem);
        }
      }
      const isOptionsEmpty = options.every((o) => !o.trim());
      const isOptionsStandardMCQ = options.every(
        (o) => !o.includes('Statement') && !o.includes('कथन')
      );
      if (isOptionsEmpty || isOptionsStandardMCQ) {
        setOptions([...STANDARD_STATEMENT_OPTIONS]);
      }
    } else if (type === 'assertion_reason') {
      let curA = assertionText.trim();
      let curR = reasonText.trim();
      if (!curA || !curR) {
        const ext = parseAssertionReason(stem);
        if (!curA && ext.assertion) {
          curA = ext.assertion;
          setAssertionText(curA);
        }
        if (!curR && ext.reason) {
          curR = ext.reason;
          setReasonText(curR);
        }
        if (ext.cleanedStem && (ext.assertion || ext.reason)) {
          setStem(ext.cleanedStem);
        }
      }
      const isOptionsEmpty = options.every((o) => !o.trim());
      const isOptionsStandardMCQ = options.every(
        (o) => !o.includes('(A)') && !o.includes('(R)')
      );
      if (isOptionsEmpty || isOptionsStandardMCQ) {
        setOptions([...STANDARD_AR_OPTIONS]);
      }
    }
  };

  const handleAutoSplitARFromStem = () => {
    if (!stem.trim()) {
      alert('Question stem is empty. Please enter or paste question text first.');
      return;
    }
    const ext = parseAssertionReason(stem);
    if (ext.assertion || ext.reason) {
      if (ext.assertion) setAssertionText(ext.assertion);
      if (ext.reason) setReasonText(ext.reason);
      if (ext.cleanedStem) setStem(ext.cleanedStem);
      notifyToast('⚡ Auto-split Assertion (A) & Reason (R) from stem!');
    } else {
      alert('Could not detect Assertion (A) or Reason (R) labels in the Question Stem.');
    }
  };

  const handleAutoSplitStatementsFromStem = () => {
    if (!stem.trim()) {
      alert('Question stem is empty. Please enter or paste question text first.');
      return;
    }
    const ext = parseStatementType(stem);
    if (ext.statement1 || ext.statement2) {
      if (ext.statement1) setStatement1(ext.statement1);
      if (ext.statement2) setStatement2(ext.statement2);
      if (ext.cleanedStem) setStem(ext.cleanedStem);
      notifyToast('⚡ Auto-split Statement I & Statement II from stem!');
    } else {
      alert('Could not detect Statement I or Statement II labels in the Question Stem.');
    }
  };

  const handleRunAI = async (customInstruction?: string, actionName?: string) => {
    setAiError(null);
    const provider = await GeminiService.getProvider();
    setActiveAIProvider(provider);
    const providerLabel = provider === 'groq' ? 'Groq Free' : 'Google Gemini';
    const key = await GeminiService.getApiKey();
    if (!key) {
      const msg = `${providerLabel} API Key missing. Please click "AI Settings" in the header to paste your ${providerLabel} API key.`;
      setAiError(msg);
      const openSettings = confirm(
        `${providerLabel} API Key is not configured.\n\nWould you like to open AI Settings now to paste your free ${providerLabel} API key?`
      );
      if (openSettings) {
        if (onOpenAISettings) {
          onOpenAISettings();
        } else {
          setInternalAISettingsOpen(true);
        }
      }
      return;
    }

    if (!stem.trim()) {
      setAiError('Please enter question stem text before running AI.');
      return;
    }

    const instructionToUse =
      customInstruction !== undefined ? customInstruction.trim() : aiCustomInstruction.trim();

    setIsAiRephrasing(true);

    try {
      if (!originalBeforeAI) {
        setOriginalBeforeAI({
          qType,
          stem,
          options: [...options],
          correctAnswer,
          explanation,
          assertionText,
          reasonText,
          statement1,
          statement2,
        });
      }

      const result = await GeminiService.transformQuestion({
        questionType: qType,
        questionText: stem,
        optionA: options[0] || '',
        optionB: options[1] || '',
        optionC: options[2] || '',
        optionD: options[3] || '',
        correctAnswer: correctAnswer,
        explanation: explanation,
        reference: refSource,
        chapter: chapterName,
        assertionText: assertionText,
        reasonText: reasonText,
        statement1: statement1,
        statement2: statement2,
        customInstruction: instructionToUse,
      });

      if (
        result.questionType &&
        ['standard', 'assertion_reason', 'match_the_pair', 'statement_type'].includes(
          result.questionType
        )
      ) {
        setQType(result.questionType as QuestionType);
      }

      let finalStem = result.questionText;
      let finalA =
        result.assertionText && result.assertionText.trim() ? result.assertionText.trim() : '';
      let finalR =
        result.reasonText && result.reasonText.trim() ? result.reasonText.trim() : '';
      if (result.questionType === 'assertion_reason' || (!finalA && !finalR && finalStem)) {
        const ext = parseAssertionReason(finalStem);
        if (!finalA && ext.assertion) finalA = ext.assertion;
        if (!finalR && ext.reason) finalR = ext.reason;
        if (ext.cleanedStem && (finalA || finalR)) finalStem = ext.cleanedStem;
      }
      setAssertionText(finalA);
      setReasonText(finalR);

      let finalS1 =
        result.statement1 && result.statement1.trim() ? result.statement1.trim() : '';
      let finalS2 =
        result.statement2 && result.statement2.trim() ? result.statement2.trim() : '';
      if (result.questionType === 'statement_type' || (!finalS1 && !finalS2 && finalStem)) {
        const ext = parseStatementType(finalStem);
        if (!finalS1 && ext.statement1) finalS1 = ext.statement1;
        if (!finalS2 && ext.statement2) finalS2 = ext.statement2;
        if (ext.cleanedStem && (finalS1 || finalS2)) finalStem = ext.cleanedStem;
      }
      setStatement1(finalS1);
      setStatement2(finalS2);
      setStem(finalStem);

      setOptions([result.optionA, result.optionB, result.optionC, result.optionD]);

      if (
        typeof result.correctAnswer === 'number' &&
        result.correctAnswer >= 0 &&
        result.correctAnswer <= 3
      ) {
        setCorrectAnswer(result.correctAnswer);
      }

      if (result.explanation !== undefined) {
        setExplanation(result.explanation);
      }
      if (result.suggestedChapterTag && result.suggestedChapterTag.trim()) {
        setChapterName(result.suggestedChapterTag.trim());
      }

      setIsAiRephrased(true);
      setAiActionLabel(
        actionName ||
          (instructionToUse ? `AI: "${instructionToUse.slice(0, 22)}..."` : 'AI Rephrased')
      );
      setAiCustomInstruction('');
      setAiError(null);
      notifyToast('✨ Question transformed with AI! Review and click Save Changes.');
    } catch (err: any) {
      console.warn('AI Transformation error:', err);
      const errMsg = err.message || 'Unknown error occurred while contacting AI API.';
      setAiError(errMsg);
    } finally {
      setIsAiRephrasing(false);
    }
  };

  const handleUndoAI = () => {
    if (originalBeforeAI) {
      setQType(originalBeforeAI.qType);
      setStem(originalBeforeAI.stem);
      setOptions(originalBeforeAI.options);
      setCorrectAnswer(originalBeforeAI.correctAnswer);
      setExplanation(originalBeforeAI.explanation);
      setAssertionText(originalBeforeAI.assertionText);
      setReasonText(originalBeforeAI.reasonText);
      setStatement1(originalBeforeAI.statement1);
      setStatement2(originalBeforeAI.statement2);
      setOriginalBeforeAI(null);
      setIsAiRephrased(false);
      setAiActionLabel('AI Rephrased');
      notifyToast('Reverted back to original question data.');
    }
  };

  const handleQuickConversion = async (chip: (typeof AI_QUICK_CHIPS)[0]) => {
    if (chip.label === 'Convert to Statement I & II') {
      setQType('statement_type');
      let extractedS1 = statement1.trim();
      let extractedS2 = statement2.trim();
      let cleaned = '';
      if (!extractedS1 || !extractedS2) {
        const extracted = parseStatementType(stem);
        extractedS1 = extractedS1 || extracted.statement1;
        extractedS2 = extractedS2 || extracted.statement2;
        cleaned = extracted.cleanedStem;
      }
      if (extractedS1) setStatement1(extractedS1);
      if (extractedS2) setStatement2(extractedS2);
      setOptions([...STANDARD_STATEMENT_OPTIONS]);

      const intro =
        cleaned ||
        'Given below are two statements: One is labelled as Statement I and the other is labelled as Statement II. / नीचे दो कथन दिए गए हैं: एक को कथन I और दूसरे को कथन II कहा गया है।';
      setStem(intro);

      notifyToast('Converted to Statement I & II format! Review fields below.');

      try {
        const key = await GeminiService.getApiKey();
        if (key) {
          handleRunAI(chip.instruction, chip.actionName);
        }
      } catch {
        // AI refinement optional
      }
      return;
    }

    if (chip.label === 'Convert to Assertion–Reason') {
      setQType('assertion_reason');
      let extractedA = assertionText.trim();
      let extractedR = reasonText.trim();
      let cleaned = '';
      if (!extractedA || !extractedR) {
        const extracted = parseAssertionReason(stem);
        extractedA = extractedA || extracted.assertion;
        extractedR = extractedR || extracted.reason;
        cleaned = extracted.cleanedStem;
      }
      if (extractedA) setAssertionText(extractedA);
      if (extractedR) setReasonText(extractedR);
      setOptions([...STANDARD_AR_OPTIONS]);

      const intro =
        cleaned ||
        'Given below are two statements: One is labelled as Assertion (A) and the other is labelled as Reason (R). / नीचे दो कथन दिए गए हैं: एक को अभिकथन (A) और दूसरे को कारण (R) कहा गया है।';
      setStem(intro);

      notifyToast('Converted to Assertion–Reason format! Review fields below.');

      try {
        const key = await GeminiService.getApiKey();
        if (key) {
          handleRunAI(chip.instruction, chip.actionName);
        }
      } catch {
        // AI refinement optional
      }
      return;
    }

    if (chip.label === 'Convert to Direct MCQ') {
      setQType('standard');
      notifyToast('Converted to Standard MCQ format!');
      try {
        const key = await GeminiService.getApiKey();
        if (key) {
          handleRunAI(chip.instruction, chip.actionName);
        }
      } catch {
        // AI refinement optional
      }
      return;
    }

    handleRunAI(chip.instruction, chip.actionName);
  };

  const handleSaveQuestion = async () => {
    setSaveError(null);
    if (!stem.trim()) {
      setSaveError('Please enter Question Text / Stem.');
      return;
    }
    if (!chapterName.trim()) {
      setSaveError('Please enter Chapter Mapping (e.g. Charaka Samhita > Sutrasthana > Chapter 1).');
      return;
    }

    let finalA = assertionText.trim();
    let finalR = reasonText.trim();
    let effectiveStemToSave = stem.trim();
    if (qType === 'assertion_reason') {
      if ((!finalA || !finalR) && effectiveStemToSave) {
        const ext = parseAssertionReason(effectiveStemToSave);
        if (!finalA && ext.assertion) {
          finalA = ext.assertion;
          setAssertionText(finalA);
        }
        if (!finalR && ext.reason) {
          finalR = ext.reason;
          setReasonText(finalR);
        }
        if (ext.cleanedStem && (ext.assertion || ext.reason)) {
          effectiveStemToSave = ext.cleanedStem;
          setStem(effectiveStemToSave);
        }
      }
      if (!finalA && !effectiveStemToSave.includes('A:')) {
        setSaveError('Please enter the Assertion (A) text.');
        return;
      }
    }

    let finalS1 = statement1.trim();
    let finalS2 = statement2.trim();
    if (qType === 'statement_type') {
      if ((!finalS1 || !finalS2) && effectiveStemToSave) {
        const ext = parseStatementType(effectiveStemToSave);
        if (!finalS1 && ext.statement1) {
          finalS1 = ext.statement1;
          setStatement1(finalS1);
        }
        if (!finalS2 && ext.statement2) {
          finalS2 = ext.statement2;
          setStatement2(finalS2);
        }
        if (ext.cleanedStem && (ext.statement1 || ext.statement2)) {
          effectiveStemToSave = ext.cleanedStem;
          setStem(effectiveStemToSave);
        }
      }
      if (!finalS1 && !finalS2 && !effectiveStemToSave.includes('Statement I')) {
        setSaveError('Please enter Statement I and Statement II.');
        return;
      }
    }

    const cleanOptions = options.map((o) => o.trim());
    if (cleanOptions.filter(Boolean).length < 2) {
      setSaveError('Please provide at least options A and B.');
      return;
    }

    setSubmitting(true);
    try {
      const effectiveChapterName = (
        isEditingChapterMapping
          ? buildMappingFromDropdowns(
              editDropdownSamhita,
              editDropdownSthana,
              editDropdownChapter
            )
          : chapterName
      ).trim();

      const payload: Omit<Question, 'id'> = {
        ch: effectiveChapterName,
        chapterName: effectiveChapterName,
        ...({ chapter_mapping: effectiveChapterName } as any),
        questionType: qType,
        d: difficulty,
        c: correctAnswer,
        stem: effectiveStemToSave,
        o: cleanOptions,
        r: refSource.trim() || undefined,
        explanation: explanation.trim() || undefined,
        assertionText: qType === 'assertion_reason' ? finalA || undefined : undefined,
        reasonText: qType === 'assertion_reason' ? finalR || undefined : undefined,
        statement1: qType === 'statement_type' ? finalS1 || undefined : undefined,
        statement2: qType === 'statement_type' ? finalS2 || undefined : undefined,
        matchPairs: qType === 'match_the_pair' ? matchPairs : undefined,
        is_chapter_verified:
          isUncategorizedQuestion({ chapterName: effectiveChapterName })
            ? false
            : editingQuestion
            ? isChapterVerifiedField
            : true,
        isChapterVerified:
          isUncategorizedQuestion({ chapterName: effectiveChapterName })
            ? false
            : editingQuestion
            ? isChapterVerifiedField
            : true,
        is_manually_verified: true,
        isManuallyVerified: true,
        manually_edited: true,
        created_by: isEditor
          ? currentUser?.name || currentUser?.username || 'Editor'
          : editingQuestion?.created_by || editingQuestion?.createdBy,
        createdBy: isEditor
          ? currentUser?.name || currentUser?.username || 'Editor'
          : editingQuestion?.created_by || editingQuestion?.createdBy,
      };

      if (editingQuestion) {
        const updated = await backend.updateQuestion(editingQuestion.id, payload);
        const enriched: Question = {
          ...editingQuestion,
          ...updated,
          is_manually_verified: true,
          isManuallyVerified: true,
          manually_edited: true,
        };
        if (
          isChapterVerifiedField &&
          isUncategorizedQuestion({ chapterName: effectiveChapterName })
        ) {
          notifyToast('Question saved! Skipped verification: assign a Samhita before verifying.');
        } else {
          notifyToast('Question updated successfully in Cloud DB!');
        }
        onSaved(enriched, false);
      } else {
        const created = await backend.addQuestion(payload);
        const enriched: Question = {
          ...created,
          is_manually_verified: true,
          isManuallyVerified: true,
          manually_edited: true,
        };
        if (
          isChapterVerifiedField &&
          isUncategorizedQuestion({ chapterName: effectiveChapterName })
        ) {
          notifyToast('Question created! Skipped verification: assign a Samhita before verifying.');
        } else {
          notifyToast('New question created and saved to Cloud DB!');
        }
        onSaved(enriched, true);
      }

      if (refreshQuestions) refreshQuestions();
      onClose();
    } catch (e: any) {
      const msg = e?.message || 'Failed to save question.';
      setSaveError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const currentChapterPreview = isEditingChapterMapping
    ? buildMappingFromDropdowns(editDropdownSamhita, editDropdownSthana, editDropdownChapter)
    : chapterName;

  return (
    <Portal>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalDialog}>
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
              {editingQuestion ? (
                <Pencil size={20} color={THEME.colors.brand} />
              ) : (
                <Plus size={20} color={THEME.colors.brand} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.modalTitle}>
                  {editingQuestion
                    ? `Edit Question${questionNumber ? ` #${questionNumber}` : ''}`
                    : 'Add New Question to Cloud DB'}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {editingQuestion
                    ? 'Changes will be saved directly to Cloud DB and reflected on the card immediately.'
                    : 'Fill details below to add a new question to the cloud database.'}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close Question Modal">
              <X size={20} color={THEME.colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={true}>
            {saveError && (
              <View style={styles.aiErrorBox}>
                <AlertCircle size={15} color="#DC2626" style={{ marginTop: 2, flexShrink: 0 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.aiErrorTitle}>Unable to Save Question</Text>
                  <Text style={styles.aiErrorText}>{saveError}</Text>
                </View>
                <TouchableOpacity onPress={() => setSaveError(null)} style={styles.aiErrorCloseBtn}>
                  <X size={14} color="#DC2626" />
                </TouchableOpacity>
              </View>
            )}

            {/* Question Type Selector */}
            <Text style={styles.label}>Question Type</Text>
            <View style={styles.pillRow}>
              {(['standard', 'assertion_reason', 'match_the_pair', 'statement_type'] as QuestionType[]).map(
                (type) => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.typePill, qType === type && styles.typePillActive]}
                    onPress={() => handleSelectQuestionType(type)}
                  >
                    <Text style={[styles.typePillText, qType === type && styles.typePillTextActive]}>
                      {QUESTION_TYPE_LABELS[type]}
                    </Text>
                  </TouchableOpacity>
                )
              )}
            </View>

            {/* Chapter & Reference */}
            <View style={styles.row2}>
              <View style={{ flex: 1, minWidth: 220, maxWidth: '100%' }}>
                <Text style={styles.label}>Chapter Mapping (Subject &gt; Sthana &gt; Chapter) *</Text>
                <View style={styles.mappingPillRow}>
                  <View style={styles.mappingPill}>
                    <Compass size={14} color="#047857" style={{ flexShrink: 0 }} />
                    <Text style={styles.mappingPillText} numberOfLines={1}>
                      {chapterName || 'Charaka Samhita > Sutrasthana > Chapter 1'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.btnEditMapping}
                    onPress={handleStartEditChapterMapping}
                    activeOpacity={0.8}
                    accessibilityLabel="Edit Chapter Mapping"
                  >
                    <Pencil size={13} color="#047857" />
                    <Text style={styles.btnEditMappingText}>Edit</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ flex: 1, minWidth: 220, maxWidth: '100%' }}>
                <Text style={styles.label}>Reference / Shloka Citation</Text>
                <TextInput
                  style={styles.textInput}
                  value={refSource}
                  onChangeText={setRefSource}
                  placeholder="e.g. Charaka Sutra 1/46, सत्त्वमात्मा शरीरं च..."
                  placeholderTextColor={THEME.colors.muted}
                />
              </View>
            </View>

            {/* Cascading 3-Step Dropdowns */}
            {isEditingChapterMapping && (
              <View style={styles.cascadingEditorCard}>
                <View style={styles.cascadingEditorHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <Compass size={15} color="#047857" />
                    <Text style={styles.cascadingEditorTitle}>
                      Select Classical Samhita, Sthana &amp; Chapter
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.btnDoneMapping}
                    onPress={handleFinishEditChapterMapping}
                    activeOpacity={0.8}
                  >
                    <Check size={14} color="#FFF" />
                    <Text style={styles.btnDoneMappingText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.cascadingDropdownsRow}>
                  <TaxonomyTargetSelector
                    samhita={editDropdownSamhita}
                    sthana={editDropdownSthana}
                    chapter={editDropdownChapter}
                    variant="green"
                    samhitaLabel="1. Samhita / Subject"
                    sthanaLabel="2. Sthana / Section"
                    chapterLabel="3. Chapter / Topic"
                    onChangeSamhita={(nextSam, nextSth, nextCh) => {
                      setEditDropdownSamhita(nextSam);
                      setEditDropdownSthana(nextSth);
                      setEditDropdownChapter(nextCh);
                    }}
                    onChangeSthana={(nextSth, nextCh) => {
                      setEditDropdownSthana(nextSth);
                      setEditDropdownChapter(nextCh);
                    }}
                    onChangeChapter={(nextCh) => setEditDropdownChapter(nextCh)}
                  />
                </View>

                <View style={styles.cascadingPreviewRow}>
                  <Text style={styles.cascadingPreviewLabel}>Target Chapter:</Text>
                  <Text style={styles.cascadingPreviewText}>
                    {editDropdownSamhita} › {editDropdownSthana} › {editDropdownChapter}
                  </Text>
                </View>
              </View>
            )}

            {/* Chapter-Verified Toggle */}
            {isEditor ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 6,
                  marginBottom: 12,
                  padding: 10,
                  borderRadius: 6,
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}
              >
                <Clock size={16} color="#64748B" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155' }}>
                    ⏳ Held for Super Admin Approval
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                    Questions saved by Question Editors are reviewed and verified by Super Admin before going live to students.
                  </Text>
                </View>
              </View>
            ) : isUncategorizedQuestion({ chapterName: currentChapterPreview }) ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 6,
                  marginBottom: 12,
                  padding: 10,
                  borderRadius: 6,
                  backgroundColor: '#FFFBEB',
                  borderWidth: 1,
                  borderColor: '#FDE68A',
                }}
              >
                <AlertTriangle size={16} color="#D97706" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309' }}>
                    ⚠️ Cannot Verify Uncategorized Question
                  </Text>
                  <Text style={{ fontSize: 11, color: '#92400E', marginTop: 2 }}>
                    Assign a classical Samhita (e.g. Charaka Samhita) using the Chapter Editor above before marking as Chapter-Verified.
                  </Text>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 6,
                  marginBottom: 12,
                  padding: 9,
                  borderRadius: 6,
                  backgroundColor: isChapterVerifiedField ? '#ECFDF5' : '#F8FAFC',
                  borderWidth: 1,
                  borderColor: isChapterVerifiedField ? '#A7F3D0' : '#E2E8F0',
                }}
                onPress={() => setIsChapterVerifiedField(!isChapterVerifiedField)}
                activeOpacity={0.8}
                accessibilityLabel="Mark as Chapter-Verified"
              >
                <View
                  style={[
                    styles.checkboxBoxSmall,
                    isChapterVerifiedField && { backgroundColor: '#059669', borderColor: '#059669' },
                  ]}
                >
                  {isChapterVerifiedField && <Check size={11} color="#FFF" strokeWidth={3} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: isChapterVerifiedField ? '#047857' : '#334155',
                    }}
                  >
                    {isChapterVerifiedField ? '✓ Marked as Chapter-Verified' : 'Mark as Chapter-Verified'}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B' }}>
                    Verified questions appear in Student Chapter-Wise Practice Mode.
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            {/* Difficulty & Correct Answer */}
            <View style={styles.row2}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <Text style={styles.label}>Difficulty Level</Text>
                <View style={styles.pillRow}>
                  {[
                    { val: 0, label: 'Easy' },
                    { val: 1, label: 'Medium' },
                    { val: 2, label: 'Hard' },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.val}
                      style={[styles.typePill, difficulty === item.val && styles.typePillActive]}
                      onPress={() => setDifficulty(item.val as Difficulty)}
                    >
                      <Text
                        style={[styles.typePillText, difficulty === item.val && styles.typePillTextActive]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={{ flex: 1, minWidth: 200 }}>
                <Text style={styles.label}>Correct Answer Option *</Text>
                <View style={styles.pillRow}>
                  {['A', 'B', 'C', 'D'].map((letter, idx) => (
                    <TouchableOpacity
                      key={letter}
                      style={[styles.typePill, correctAnswer === idx && styles.correctPillActive]}
                      onPress={() => setCorrectAnswer(idx)}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          correctAnswer === idx && styles.correctPillTextActive,
                        ]}
                      >
                        Option {letter}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            {/* Interactive AI Assistant Container */}
            <View style={styles.aiAssistantContainer}>
              <View style={styles.aiAssistantHeader}>
                <View style={styles.aiAssistantHeaderLeft}>
                  <Sparkles size={16} color="#1F5A4D" />
                  <Text style={styles.aiAssistantTitle}>
                    Interactive AI Assistant ({activeAIProvider === 'groq' ? 'Groq Free' : 'Gemini'})
                  </Text>
                  {isAiRephrased && (
                    <View style={styles.aiRephrasedBadge}>
                      <CheckCircle2 size={13} color="#15803D" />
                      <Text style={styles.aiRephrasedBadgeText}>
                        {aiActionLabel} — Review &amp; Save
                      </Text>
                    </View>
                  )}
                </View>

                {originalBeforeAI && (
                  <TouchableOpacity
                    style={styles.btnUndoAI}
                    onPress={handleUndoAI}
                    activeOpacity={0.7}
                    accessibilityLabel="Undo AI changes"
                  >
                    <RotateCcw size={12} color="#1F5A4D" />
                    <Text style={styles.btnUndoAIText}>Undo AI</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.aiInputRow}>
                <View style={styles.aiInputWrapper}>
                  <TextInput
                    style={styles.aiTextInput}
                    value={aiCustomInstruction}
                    onChangeText={setAiCustomInstruction}
                    placeholder="Tell AI what to change, e.g., 'Convert to Statement I & II type' or 'Fix Hindi translation'..."
                    placeholderTextColor="#94A3B8"
                    onSubmitEditing={() => {
                      if (aiCustomInstruction.trim() && !isAiRephrasing) {
                        handleRunAI(aiCustomInstruction);
                      }
                    }}
                    editable={!isAiRephrasing}
                  />
                  {aiCustomInstruction.trim() ? (
                    <TouchableOpacity
                      style={styles.aiInputClearBtn}
                      onPress={() => setAiCustomInstruction('')}
                    >
                      <X size={14} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : null}
                </View>

                <TouchableOpacity
                  style={[
                    styles.btnAiSend,
                    (!aiCustomInstruction.trim() || isAiRephrasing) && styles.btnAiSendDisabled,
                  ]}
                  onPress={() => handleRunAI(aiCustomInstruction)}
                  disabled={!aiCustomInstruction.trim() || isAiRephrasing}
                  activeOpacity={0.8}
                >
                  <Send size={13} color="#FFF" />
                  <Text style={styles.btnAiSendText}>Send</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.btnRephraseAI, isAiRephrasing && styles.btnRephraseAIDisabled]}
                  onPress={() => handleRunAI('', 'AI Polished')}
                  disabled={isAiRephrasing}
                  activeOpacity={0.8}
                >
                  {isAiRephrasing ? (
                    <>
                      <ActivityIndicator size="small" color="#FFF" />
                      <Text style={styles.btnRephraseAIText}>Processing...</Text>
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} color="#FFF" />
                      <Text style={styles.btnRephraseAIText}>✨ Rephrase with AI</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.aiChipsRow}>
                <Text style={styles.aiChipsLabel}>Quick AIAPGET Conversions:</Text>
                {AI_QUICK_CHIPS.map((chip) => (
                  <TouchableOpacity
                    key={chip.label}
                    style={[styles.aiQuickChip, isAiRephrasing && { opacity: 0.5 }]}
                    onPress={() => handleQuickConversion(chip)}
                    disabled={isAiRephrasing}
                    activeOpacity={0.7}
                  >
                    <Sparkles size={11} color="#1F5A4D" />
                    <Text style={styles.aiQuickChipText}>{chip.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {aiError && (
                <View style={styles.aiErrorBox}>
                  <AlertCircle size={15} color="#DC2626" style={{ marginTop: 2, flexShrink: 0 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.aiErrorTitle}>AI Assistant Error</Text>
                    <Text style={styles.aiErrorText}>{aiError}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setAiError(null)} style={styles.aiErrorCloseBtn}>
                    <X size={14} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Question Stem */}
            <Text style={styles.label}>Question Stem / Text (Bilingual English + Devanagari/Hindi) *</Text>
            <TextInput
              style={[styles.textInput, styles.textareaStem]}
              value={stem}
              onChangeText={setStem}
              placeholder="Enter question text in English and Hindi/Sanskrit..."
              placeholderTextColor={THEME.colors.muted}
              multiline
            />

            {/* Assertion / Reason Fields */}
            {qType === 'assertion_reason' && (
              <View style={styles.conditionalCard}>
                <View style={styles.conditionalHeaderRow}>
                  <Text style={styles.conditionalTitle}>Assertion &amp; Reason Text</Text>
                  <TouchableOpacity
                    onPress={handleAutoSplitARFromStem}
                    style={styles.btnAutoSplit}
                    activeOpacity={0.7}
                  >
                    <Sparkles size={12} color="#854D0E" />
                    <Text style={styles.btnAutoSplitText}>⚡ Auto-Split from Stem</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.subLabel}>Assertion (A):</Text>
                <TextInput
                  style={[styles.textInput, styles.textareaSmall]}
                  value={assertionText}
                  onChangeText={setAssertionText}
                  placeholder="Assertion (A) statement in English and Hindi..."
                  placeholderTextColor={THEME.colors.muted}
                  multiline
                />
                <Text style={[styles.subLabel, { marginTop: 8 }]}>Reason (R):</Text>
                <TextInput
                  style={[styles.textInput, styles.textareaSmall]}
                  value={reasonText}
                  onChangeText={setReasonText}
                  placeholder="Reason (R) statement in English and Hindi..."
                  placeholderTextColor={THEME.colors.muted}
                  multiline
                />
              </View>
            )}

            {/* Statement I & II Fields */}
            {qType === 'statement_type' && (
              <View style={[styles.conditionalCard, { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' }]}>
                <View style={styles.conditionalHeaderRow}>
                  <Text style={[styles.conditionalTitle, { color: '#5B21B6' }]}>
                    Statement I &amp; Statement II (Bilingual)
                  </Text>
                  <TouchableOpacity
                    onPress={handleAutoSplitStatementsFromStem}
                    style={[styles.btnAutoSplit, { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' }]}
                    activeOpacity={0.7}
                  >
                    <Sparkles size={12} color="#6B21A8" />
                    <Text style={[styles.btnAutoSplitText, { color: '#6B21A8' }]}>⚡ Auto-Split from Stem</Text>
                  </TouchableOpacity>
                </View>
                <Text style={[styles.subLabel, { color: '#4C1D95' }]}>
                  Statement I / कथन I (English + Devanagari Hindi):
                </Text>
                <TextInput
                  style={[styles.textInput, styles.textareaSmall]}
                  value={statement1}
                  onChangeText={setStatement1}
                  placeholder="Statement I in English and Devanagari Hindi..."
                  placeholderTextColor={THEME.colors.muted}
                  multiline
                />
                <Text style={[styles.subLabel, { marginTop: 8, color: '#4C1D95' }]}>
                  Statement II / कथन II (English + Devanagari Hindi):
                </Text>
                <TextInput
                  style={[styles.textInput, styles.textareaSmall]}
                  value={statement2}
                  onChangeText={setStatement2}
                  placeholder="Statement II in English and Devanagari Hindi..."
                  placeholderTextColor={THEME.colors.muted}
                  multiline
                />
              </View>
            )}

            {/* Options A, B, C, D */}
            <Text style={styles.label}>Options (A, B, C, D)</Text>
            {['A', 'B', 'C', 'D'].map((letter, idx) => (
              <View key={letter} style={styles.optionInputRow}>
                <View style={[styles.optionPrefixBadge, correctAnswer === idx && styles.optionPrefixActive]}>
                  <Text style={[styles.optionPrefixText, correctAnswer === idx && styles.optionPrefixTextActive]}>
                    {letter}
                  </Text>
                </View>
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  value={options[idx] || ''}
                  onChangeText={(val) => {
                    const copy = [...options];
                    copy[idx] = val;
                    setOptions(copy);
                  }}
                  placeholder={`Option ${letter} text...`}
                  placeholderTextColor={THEME.colors.muted}
                />
              </View>
            ))}

            {/* Explanation */}
            <Text style={styles.label}>Detailed Explanation &amp; Rationale</Text>
            <TextInput
              style={[styles.textInput, styles.textareaSmall]}
              value={explanation}
              onChangeText={setExplanation}
              placeholder="Detailed explanation, commentary (e.g. Chakrapanidatta), or mnemonic..."
              placeholderTextColor={THEME.colors.muted}
              multiline
            />
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.btnCancel} onPress={onClose}>
              <Text style={styles.btnCancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btnSave, submitting && { opacity: 0.6 }]}
              onPress={handleSaveQuestion}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Check size={16} color="#FFF" />
              )}
              <Text style={styles.btnSaveText}>
                {editingQuestion ? 'Save Changes' : 'Save & Publish to Cloud DB'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {internalAISettingsOpen && (
        <AISettingsModal
          isOpen={internalAISettingsOpen}
          onClose={() => {
            setInternalAISettingsOpen(false);
            refreshAIProvider();
          }}
          onKeySaved={refreshAIProvider}
        />
      )}
    </Portal>
  );
};

const styles = StyleSheet.create({
  modalBackdrop: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100vw' as any,
    height: '100vh' as any,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    zIndex: 99999,
    display: 'flex' as any,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalDialog: {
    width: '100%',
    maxWidth: 780,
    maxHeight: '90vh' as any,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 16,
    display: 'flex' as any,
    flexDirection: 'column',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: '#FAFAFA',
    flexShrink: 0,
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  modalSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  modalBody: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    flex: 1,
    maxHeight: 'calc(90vh - 130px)' as any,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    gap: 10,
    backgroundColor: '#F8FAFC',
    flexShrink: 0,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.ink,
    marginBottom: 6,
    marginTop: 10,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.muted,
    marginBottom: 4,
  },
  mappingPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
  },
  mappingPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 42,
    minWidth: 140,
  },
  mappingPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
    flex: 1,
  },
  btnEditMapping: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#059669',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 42,
  },
  btnEditMappingText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  cascadingEditorCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    borderRadius: 10,
    padding: 14,
    marginTop: 10,
    marginBottom: 8,
    width: '100%',
  },
  cascadingEditorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    flexWrap: 'wrap',
    gap: 8,
  },
  cascadingEditorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
  },
  btnDoneMapping: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#059669',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  btnDoneMappingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cascadingDropdownsRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  cascadingPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#BBF7D0',
    flexWrap: 'wrap',
  },
  cascadingPreviewLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#15803D',
  },
  cascadingPreviewText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  checkboxBoxSmall: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiAssistantContainer: {
    marginTop: 14,
    marginBottom: 8,
    padding: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 10,
    gap: 10,
  },
  aiAssistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  aiAssistantHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  aiAssistantTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F5A4D',
  },
  aiRephrasedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  aiRephrasedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  btnUndoAI: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  btnUndoAIText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.colors.ink,
  },
  aiInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  aiInputWrapper: {
    flex: 1,
    minWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
  },
  aiTextInput: {
    flex: 1,
    fontSize: 12,
    color: THEME.colors.ink,
    height: '100%',
  },
  aiInputClearBtn: {
    padding: 4,
  },
  btnAiSend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    height: 38,
  },
  btnAiSendDisabled: {
    opacity: 0.5,
  },
  btnAiSendText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  btnRephraseAI: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#166534',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    height: 38,
  },
  btnRephraseAIDisabled: {
    opacity: 0.65,
  },
  btnRephraseAIText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  aiChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  aiChipsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
    marginRight: 2,
  },
  aiQuickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#86EFAC',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  aiQuickChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1F5A4D',
  },
  aiErrorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  aiErrorTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
    marginBottom: 2,
  },
  aiErrorText: {
    fontSize: 11,
    color: '#B91C1C',
    lineHeight: 15,
  },
  aiErrorCloseBtn: {
    padding: 2,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  typePill: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#F8F9FA',
  },
  typePillActive: {
    backgroundColor: THEME.colors.brand,
    borderColor: THEME.colors.brand,
  },
  typePillText: {
    fontSize: 12,
    color: THEME.colors.ink,
    fontWeight: '600',
  },
  typePillTextActive: {
    color: '#FFF',
  },
  correctPillActive: {
    backgroundColor: '#15803D',
    borderColor: '#15803D',
  },
  correctPillTextActive: {
    color: '#FFF',
  },
  row2: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  textInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: THEME.colors.ink,
  },
  textareaStem: {
    height: 75,
    textAlignVertical: 'top',
  },
  textareaSmall: {
    height: 60,
    textAlignVertical: 'top',
  },
  conditionalCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    marginTop: 10,
  },
  conditionalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    flexWrap: 'wrap',
    gap: 6,
  },
  conditionalTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.brand,
  },
  btnAutoSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF9C3',
    borderWidth: 1,
    borderColor: '#FDE047',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  btnAutoSplitText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#854D0E',
  },
  optionInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  optionPrefixBadge: {
    width: 32,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  optionPrefixActive: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  optionPrefixText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  optionPrefixTextActive: {
    color: '#15803D',
  },
  btnCancel: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  btnCancelText: {
    fontSize: 13,
    color: THEME.colors.muted,
    fontWeight: '600',
  },
  btnSave: {
    backgroundColor: THEME.colors.brand,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  btnSaveText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
