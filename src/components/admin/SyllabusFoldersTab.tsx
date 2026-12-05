import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  Home,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { Question, SyllabusTopic } from '../../types';
import {
  findTaxonomySubject,
  isMajorSamhitaSubject,
  SYLLABUS_GROUPS,
  SYLLABUS_TAXONOMY,
  TaxonomySubject,
} from '../../data/syllabusTaxonomy';
import { backend, isQuestionEditor } from '../../services/backend';
import { useApp } from '../../context/AppContext';
import { isQuestionChapterVerified, isUncategorizedQuestion } from '../../utils/chapterMapper';
import { matchesQuestionSearch } from '../../utils/questionSearch';
import { parseSpreadsheetBuffer, SpreadsheetParseResult } from '../../utils/spreadsheetHelper';
import { Portal } from '../common/Portal';
import { TaxonomyTargetSelector } from './TaxonomyTargetSelector';
import { QuestionEditorModal } from './QuestionEditorModal';

interface FolderTarget {
  label: string;
  exactMapping: string;
  parentSubject: string;
  topicName?: string;
  topicId?: string;
  isUncategorized?: boolean;
  isMajorSamhita?: boolean;
  isCustomTopic?: boolean;
}

interface TopicCardItem {
  key: string;
  topicName: string;
  displayLabel: string;
  exactMapping: string;
  totalCount: number;
  unverifiedCount: number;
  topicId?: string;
  isCustomSaved: boolean;
}

export const SyllabusFoldersTab: React.FC = () => {
  const { currentUser, refreshQuestions } = useApp();
  const { width } = useWindowDimensions();
  const isEditor = isQuestionEditor(currentUser);

  const gridColumns = width >= 1024 ? 3 : width >= 640 ? 2 : 1;

  const [questions, setQuestions] = useState<Question[]>([]);
  const [syllabusTopics, setSyllabusTopics] = useState<SyllabusTopic[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Folder navigation state (with breadcrumb trail)
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [selectedSthana, setSelectedSthana] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<FolderTarget | null>(null);

  // Add New Topic state
  const [isAddTopicOpen, setIsAddTopicOpen] = useState<boolean>(false);
  const [newTopicName, setNewTopicName] = useState<string>('');
  const [savingTopic, setSavingTopic] = useState<boolean>(false);

  // Rename Topic modal state
  const [renamingTopic, setRenamingTopic] = useState<TopicCardItem | null>(null);
  const [renameTopicValue, setRenameTopicValue] = useState<string>('');
  const [isRenamingTopic, setIsRenamingTopic] = useState<boolean>(false);
  const [deletingTopicKey, setDeletingTopicKey] = useState<string | null>(null);

  // Upload Excel into Current Folder modal state
  const [isFolderUploadOpen, setIsFolderUploadOpen] = useState<boolean>(false);
  const [uploadFileName, setUploadFileName] = useState<string>('');
  const [uploadParseResult, setUploadParseResult] = useState<SpreadsheetParseResult | null>(null);
  const [uploadMarkVerified, setUploadMarkVerified] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // Bulk Verify & Move state inside Folder view
  const [selectedQIds, setSelectedQIds] = useState<Set<string>>(new Set());
  const [folderSearchInput, setFolderSearchInput] = useState<string>('');
  const [folderSearchQuery, setFolderSearchQuery] = useState<string>('');
  const [folderSearchScope, setFolderSearchScope] = useState<'folder' | 'all'>('folder');
  const [rootSearchInput, setRootSearchInput] = useState<string>('');
  const [rootSearchQuery, setRootSearchQuery] = useState<string>('');
  const [isVerifyingFolder, setIsVerifyingFolder] = useState<boolean>(false);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false);
  const [moveSamhita, setMoveSamhita] = useState<string>('Rachana Sharir (Anatomy)');
  const [moveSthana, setMoveSthana] = useState<string>('Topic-Wise');
  const [moveChapter, setMoveChapter] = useState<string>('Chapter 1');
  const [isMovingQuestions, setIsMovingQuestions] = useState<boolean>(false);

  // Add / Edit / Delete individual or bulk questions inside Folder view
  const [isEditorModalOpen, setIsEditorModalOpen] = useState<boolean>(false);
  const [editorModalQuestion, setEditorModalQuestion] = useState<Question | null>(null);
  const [editorQuestionNumber, setEditorQuestionNumber] = useState<number | undefined>(undefined);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [isBulkDeletingFolder, setIsBulkDeletingFolder] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const loadFolderData = async () => {
    const cached = await backend.getCachedAdminQuestions().catch(() => []);
    if (cached.length > 0) {
      setQuestions(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setErrorBanner(null);
    try {
      const [allQs, topics] = await Promise.all([
        backend.getQuestions(true),
        backend.getSyllabusTopics(true),
      ]);
      setQuestions(allQs);
      setSyllabusTopics(topics);
    } catch (err: any) {
      const msg = err?.message || 'Failed to load syllabus folders from Cloud DB.';
      setErrorBanner(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFolderData();
  }, []);

  // Reset per-folder selection & search whenever changing folders
  useEffect(() => {
    setSelectedQIds(new Set());
    setFolderSearchInput('');
    setFolderSearchQuery('');
    setFolderSearchScope('folder');
  }, [selectedFolder?.exactMapping]);

  const getQuestionRawMapping = (q: Question): string => {
    return String(q.chapterName || (q as any).chapter_mapping || q.ch || '').trim();
  };

  // Uncategorized questions bucket
  const uncategorizedQuestions = useMemo(() => {
    return questions.filter((q) => isUncategorizedQuestion(q));
  }, [questions]);

  // Subject-level stats keyed by canonical subject name
  const subjectStatsMap = useMemo(() => {
    const map: Record<
      string,
      { total: number; unverified: number; topicCount: number; qs: Question[] }
    > = {};

    SYLLABUS_TAXONOMY.forEach((subj) => {
      map[subj.name] = { total: 0, unverified: 0, topicCount: 0, qs: [] };
    });

    questions.forEach((q) => {
      if (isUncategorizedQuestion(q)) return;
      const raw = getQuestionRawMapping(q);
      const firstPart = raw.split('>')[0]?.trim() || '';
      const matched = findTaxonomySubject(firstPart);
      if (!matched) return;
      const bucket = map[matched.name];
      if (!bucket) return;
      bucket.total += 1;
      if (!isQuestionChapterVerified(q)) {
        bucket.unverified += 1;
      }
      bucket.qs.push(q);
    });

    // Count saved custom topics per subject
    syllabusTopics.forEach((t) => {
      const matched = findTaxonomySubject(t.parent_subject);
      const key = matched?.name || t.parent_subject;
      if (map[key]) {
        map[key].topicCount += 1;
      }
    });

    return map;
  }, [questions, syllabusTopics]);

  const activeSubjectDef: TaxonomySubject | null = useMemo(() => {
    if (!selectedSubject) return null;
    return findTaxonomySubject(selectedSubject);
  }, [selectedSubject]);

  // Major Samhita Level 2: Sthana cards
  const majorSthanaCards = useMemo(() => {
    if (!selectedSubject || !activeSubjectDef || !activeSubjectDef.isClassicalSamhita) return [];
    const subjQs = subjectStatsMap[activeSubjectDef.name]?.qs || [];
    const canonicalNames = activeSubjectDef.sthanas.map((s) => s.name);

    const dynamicNames = Array.from(
      new Set(
        subjQs
          .map((q) => {
            const parts = getQuestionRawMapping(q).split('>').map((p) => p.trim());
            return parts[1] || '';
          })
          .filter((sth) => sth && !canonicalNames.some((c) => c.toLowerCase() === sth.toLowerCase()))
      )
    );

    const allNames = [...canonicalNames, ...dynamicNames];
    return allNames.map((sthName) => {
      const schemaSth = activeSubjectDef.sthanas.find(
        (s) => s.name.toLowerCase() === sthName.toLowerCase()
      );
      const matching = subjQs.filter((q) => {
        const parts = getQuestionRawMapping(q).split('>').map((p) => p.trim());
        const qSth = (parts[1] || '').toLowerCase();
        return (
          qSth === sthName.toLowerCase() ||
          Boolean(schemaSth?.aliases?.some((a) => qSth === a.toLowerCase()))
        );
      });
      return {
        name: sthName,
        maxChapters: schemaSth?.maxChapters || 30,
        totalCount: matching.length,
        unverifiedCount: matching.filter((q) => !isQuestionChapterVerified(q)).length,
      };
    });
  }, [selectedSubject, activeSubjectDef, subjectStatsMap]);

  // Major Samhita Level 3: Chapter cards inside selectedSthana
  const majorChapterCards = useMemo(() => {
    if (!selectedSubject || !selectedSthana || !activeSubjectDef) return [];
    const subjQs = subjectStatsMap[activeSubjectDef.name]?.qs || [];
    const sthDef = activeSubjectDef.sthanas.find(
      (s) => s.name.toLowerCase() === selectedSthana.toLowerCase()
    );
    const maxCh = sthDef?.maxChapters || 30;

    const list: { label: string; exactMapping: string; totalCount: number; unverifiedCount: number }[] = [];
    const seenLabels = new Set<string>();

    for (let i = 1; i <= maxCh; i++) {
      const chLabel = `Chapter ${i}`;
      seenLabels.add(chLabel.toLowerCase());
      const exactMapping = `${activeSubjectDef.name} > ${selectedSthana} > ${chLabel}`;
      const matching = subjQs.filter(
        (q) => getQuestionRawMapping(q).toLowerCase() === exactMapping.toLowerCase()
      );
      list.push({
        label: chLabel,
        exactMapping,
        totalCount: matching.length,
        unverifiedCount: matching.filter((q) => !isQuestionChapterVerified(q)).length,
      });
    }

    // Merge any non-standard chapter mappings inside this Sthana
    subjQs.forEach((q) => {
      const raw = getQuestionRawMapping(q);
      const parts = raw.split('>').map((p) => p.trim());
      if ((parts[1] || '').toLowerCase() !== selectedSthana.toLowerCase()) return;
      const chLabel = parts.slice(2).join(' > ') || 'Chapter 1';
      if (!seenLabels.has(chLabel.toLowerCase())) {
        seenLabels.add(chLabel.toLowerCase());
        const matching = subjQs.filter((x) => getQuestionRawMapping(x).toLowerCase() === raw.toLowerCase());
        list.push({
          label: chLabel,
          exactMapping: raw,
          totalCount: matching.length,
          unverifiedCount: matching.filter((x) => !isQuestionChapterVerified(x)).length,
        });
      }
    });

    return list;
  }, [selectedSubject, selectedSthana, activeSubjectDef, subjectStatsMap]);

  // 2-Level Topic cards for BAMS Subjects & Minor Samhitas
  const twoLevelTopicCards: TopicCardItem[] = useMemo(() => {
    if (!selectedSubject || !activeSubjectDef || isMajorSamhitaSubject(activeSubjectDef.name)) {
      return [];
    }

    const canonicalSubject = activeSubjectDef.name;
    const subjQs = subjectStatsMap[canonicalSubject]?.qs || [];
    const map = new Map<string, TopicCardItem>();

    // 1. Saved custom topics from syllabus_topics
    syllabusTopics
      .filter(
        (t) =>
          t.parent_subject.toLowerCase() === canonicalSubject.toLowerCase() ||
          findTaxonomySubject(t.parent_subject)?.name === canonicalSubject
      )
      .forEach((t) => {
        const cleanTopic = t.topic_name.trim();
        const exactMapping = `${canonicalSubject} > ${cleanTopic}`;
        const key = exactMapping.toLowerCase();
        map.set(key, {
          key,
          topicName: cleanTopic,
          displayLabel: cleanTopic,
          exactMapping,
          totalCount: 0,
          unverifiedCount: 0,
          topicId: t.id,
          isCustomSaved: true,
        });
      });

    // 2. Merge existing topics/mappings present in questions so zero questions are hidden
    subjQs.forEach((q) => {
      const raw = getQuestionRawMapping(q);
      const parts = raw.split('>').map((p) => p.trim()).filter(Boolean);
      const topicPart =
        parts.length >= 3
          ? `${parts[1]} › ${parts.slice(2).join(' > ')}`
          : parts[1] || 'General';
      const topicName = parts.length >= 3 ? parts.slice(2).join(' > ') : parts[1] || 'General';
      const key = raw.toLowerCase();

      const existing = map.get(key);
      if (existing) {
        existing.totalCount += 1;
        if (!isQuestionChapterVerified(q)) existing.unverifiedCount += 1;
      } else {
        map.set(key, {
          key,
          topicName,
          displayLabel: topicPart,
          exactMapping: raw,
          totalCount: 1,
          unverifiedCount: isQuestionChapterVerified(q) ? 0 : 1,
          isCustomSaved: false,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      return a.displayLabel.localeCompare(b.displayLabel);
    });
  }, [selectedSubject, activeSubjectDef, syllabusTopics, subjectStatsMap]);

  // Questions currently inside selectedFolder
  const folderQuestions = useMemo(() => {
    if (!selectedFolder) return [];
    if (selectedFolder.isUncategorized) {
      return uncategorizedQuestions;
    }
    const targetLower = selectedFolder.exactMapping.toLowerCase();
    return questions.filter((q) => getQuestionRawMapping(q).toLowerCase() === targetLower);
  }, [selectedFolder, questions, uncategorizedQuestions]);

  // Filtered entries inside Folder View (respecting Search inside this folder vs Search all subjects)
  const filteredFolderEntries = useMemo(() => {
    const trimmed = folderSearchQuery.trim();
    if (folderSearchScope === 'all') {
      if (!trimmed) {
        return folderQuestions.map((q, idx) => ({ q, displayNum: idx + 1 }));
      }
      const matches: { q: Question; displayNum: number }[] = [];
      questions.forEach((q, idx) => {
        if (matchesQuestionSearch(q, trimmed, idx + 1)) {
          matches.push({ q, displayNum: idx + 1 });
        }
      });
      return matches;
    }

    const base = folderQuestions.map((q, idx) => ({ q, displayNum: idx + 1 }));
    if (!trimmed) return base;
    return base.filter(({ q, displayNum }) => matchesQuestionSearch(q, trimmed, displayNum));
  }, [folderQuestions, questions, folderSearchQuery, folderSearchScope]);

  const visibleFolderEntries = useMemo(() => {
    if (folderSearchScope === 'all' && folderSearchQuery.trim().length > 0) {
      return filteredFolderEntries.slice(0, 100);
    }
    return filteredFolderEntries;
  }, [filteredFolderEntries, folderSearchScope, folderSearchQuery]);

  // Global search entries when browsing Drive View root / subject folders
  const rootSearchMatches = useMemo(() => {
    const trimmed = rootSearchQuery.trim();
    if (!trimmed || selectedFolder) return [];
    const matches: { q: Question; displayNum: number }[] = [];
    questions.forEach((q, idx) => {
      if (matchesQuestionSearch(q, trimmed, idx + 1)) {
        matches.push({ q, displayNum: idx + 1 });
      }
    });
    return matches;
  }, [questions, rootSearchQuery, selectedFolder]);

  const folderUnverifiedQuestions = useMemo(() => {
    return folderQuestions.filter((q) => !isQuestionChapterVerified(q));
  }, [folderQuestions]);

  // Handlers
  const handleNavigateRoot = () => {
    setSelectedSubject(null);
    setSelectedSthana(null);
    setSelectedFolder(null);
    setIsAddTopicOpen(false);
  };

  const handleSelectSubjectFolder = (subjectName: string) => {
    setSelectedSubject(subjectName);
    setSelectedSthana(null);
    setSelectedFolder(null);
    setIsAddTopicOpen(false);
    setNewTopicName('');
  };

  const handleOpenUncategorized = () => {
    setSelectedSubject('⚠️ Uncategorized / Needs Review');
    setSelectedSthana(null);
    setSelectedFolder({
      label: 'Uncategorized Questions',
      exactMapping: 'Uncategorized / Needs Review > General > Chapter 1',
      parentSubject: 'Uncategorized / Needs Review',
      isUncategorized: true,
    });
  };

  const handleAddCustomTopic = async () => {
    if (!selectedSubject || !newTopicName.trim()) {
      setErrorBanner('Please enter a topic name before saving.');
      return;
    }
    setSavingTopic(true);
    setErrorBanner(null);
    try {
      const created = await backend.addSyllabusTopic(selectedSubject, newTopicName.trim());
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();
      setNewTopicName('');
      setIsAddTopicOpen(false);
      showToast(`✓ Added topic "${created.topic_name}" under ${selectedSubject}`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to add topic.';
      setErrorBanner(msg);
      showToast(`⚠️ ${msg}`);
    } finally {
      setSavingTopic(false);
    }
  };

  const handleConfirmRenameTopic = async () => {
    if (!renamingTopic || !selectedSubject || !renameTopicValue.trim()) return;
    setIsRenamingTopic(true);
    setErrorBanner(null);
    try {
      const updatedCount = await backend.renameSyllabusTopic({
        id: renamingTopic.topicId,
        parentSubject: selectedSubject,
        oldTopicName: renamingTopic.topicName,
        newTopicName: renameTopicValue.trim(),
        exactOldMapping: renamingTopic.exactMapping,
      });
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();
      setRenamingTopic(null);
      setRenameTopicValue('');
      showToast(
        `✓ Renamed topic to "${renameTopicValue.trim()}" (${updatedCount} question(s) updated)`
      );
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to rename topic.');
    } finally {
      setIsRenamingTopic(false);
    }
  };

  const handleDeleteEmptyTopic = async (topic: TopicCardItem) => {
    if (!selectedSubject) return;
    setDeletingTopicKey(topic.key);
    setErrorBanner(null);
    try {
      await backend.deleteSyllabusTopic({
        id: topic.topicId,
        parentSubject: selectedSubject,
        topicName: topic.topicName,
        exactMapping: topic.exactMapping,
      });
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();
      showToast(`🗑️ Deleted empty topic "${topic.topicName}"`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to delete topic.');
    } finally {
      setDeletingTopicKey(null);
    }
  };

  // Upload Excel into Current Folder
  const handleOpenFolderUpload = () => {
    setUploadFileName('');
    setUploadParseResult(null);
    setUploadMarkVerified(true);
    setIsFolderUploadOpen(true);
  };

  const handlePickUploadFile = (event: any) => {
    const file = event.target?.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const buffer = e.target?.result as ArrayBuffer;
      if (!buffer) return;
      try {
        const result = parseSpreadsheetBuffer(buffer, { fileName: file.name });
        setUploadParseResult(result);
      } catch (err: any) {
        setErrorBanner(err?.message || 'Failed to parse spreadsheet.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmFolderUpload = async () => {
    if (!selectedFolder || !uploadParseResult || uploadParseResult.validQuestions.length === 0) {
      setErrorBanner('Please select an Excel/CSV file containing valid questions.');
      return;
    }
    setIsUploading(true);
    setErrorBanner(null);
    try {
      const targetTag = selectedFolder.exactMapping;
      const shouldVerify = uploadMarkVerified;
      const payload = uploadParseResult.validQuestions.map((q) => ({
        ...q,
        ch: targetTag,
        chapterName: targetTag,
        is_chapter_verified: shouldVerify,
        isChapterVerified: shouldVerify,
        created_by: isEditor ? currentUser?.name || currentUser?.username || 'Editor' : undefined,
        createdBy: isEditor ? currentUser?.name || currentUser?.username || 'Editor' : undefined,
      }));

      const res = await backend.batchAddQuestions(payload);
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();

      setIsFolderUploadOpen(false);
      setUploadParseResult(null);
      setUploadFileName('');
      showToast(
        `✓ Uploaded ${res.added} question(s) into "${selectedFolder.label}"${
          shouldVerify ? ' (Verified & Live)' : ''
        }!`
      );
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to upload questions into folder.');
    } finally {
      setIsUploading(false);
    }
  };

  // Verify All in Folder
  const handleVerifyAllInFolder = async () => {
    if (!selectedFolder) return;
    if (selectedFolder.isUncategorized) {
      showToast('Skipped uncategorized questions — move them to a Samhita/Subject folder first.');
      return;
    }
    if (folderUnverifiedQuestions.length === 0) {
      showToast('All questions in this folder are already Chapter-Verified.');
      return;
    }
    setIsVerifyingFolder(true);
    setErrorBanner(null);
    try {
      const updates = folderUnverifiedQuestions.map((q) => ({
        id: q.id,
        patch: {
          is_chapter_verified: true,
          isChapterVerified: true,
          is_manually_verified: true,
          isManuallyVerified: true,
          manually_edited: true,
        },
      }));
      const count = await backend.updateQuestionsBatch(updates);
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();
      showToast(`✓ Verified ${count} question(s) in "${selectedFolder.label}" — now live in Student Portal!`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to verify folder questions.');
    } finally {
      setIsVerifyingFolder(false);
    }
  };

  // Move Questions to Another Folder
  const handleOpenMoveModal = () => {
    setMoveSamhita('Rachana Sharir (Anatomy)');
    setMoveSthana('Topic-Wise');
    const firstTopic = syllabusTopics.find(
      (t) => t.parent_subject.toLowerCase() === 'rachana sharir (anatomy)'
    );
    setMoveChapter(firstTopic?.topic_name || 'Chapter 1');
    setIsMoveModalOpen(true);
  };

  const resolvedMoveTargetTag = useMemo(() => {
    const cleanCh = (moveChapter || '').trim() || 'General / All';
    // Use clean 2-level mapping when moving into BAMS Subject / Minor Samhita with Topic-Wise or custom topic
    if (!isMajorSamhitaSubject(moveSamhita) && (moveSthana === 'Topic-Wise' || moveSthana === 'General / Full Subject')) {
      return `${moveSamhita} > ${cleanCh}`;
    }
    return `${moveSamhita} > ${moveSthana} > ${cleanCh}`;
  }, [moveSamhita, moveSthana, moveChapter]);

  const handleConfirmMoveQuestions = async () => {
    const targetIds =
      selectedQIds.size > 0
        ? Array.from(selectedQIds)
        : folderQuestions.map((q) => String(q.id));

    if (targetIds.length === 0) {
      setIsMoveModalOpen(false);
      return;
    }

    setIsMovingQuestions(true);
    setErrorBanner(null);
    try {
      const targetTag = resolvedMoveTargetTag;

      // Ensure custom topic is saved in syllabus_topics if moving into 2-level BAMS/Minor Samhita
      if (!isMajorSamhitaSubject(moveSamhita)) {
        const cleanTopic = (moveChapter || '').trim();
        if (cleanTopic && cleanTopic !== 'General / All') {
          await backend.addSyllabusTopic(moveSamhita, cleanTopic).catch(() => {});
        }
      }

      const updates = targetIds.map((id) => ({
        id,
        patch: {
          ch: targetTag,
          chapterName: targetTag,
          chapter_mapping: targetTag,
          is_manually_verified: true,
          isManuallyVerified: true,
          manually_edited: true,
        } as any,
      }));

      const count = await backend.updateQuestionsBatch(updates);
      setSelectedQIds(new Set());
      setIsMoveModalOpen(false);
      await loadFolderData();
      if (refreshQuestions) await refreshQuestions();
      showToast(`📦 Moved ${count} question(s) to "${targetTag}"!`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to move questions.');
    } finally {
      setIsMovingQuestions(false);
    }
  };

  const toggleSelectQuestion = (id: string | number) => {
    const strId = String(id);
    setSelectedQIds((prev) => {
      const next = new Set(prev);
      if (next.has(strId)) next.delete(strId);
      else next.add(strId);
      return next;
    });
  };

  const toggleSelectAllFolderQuestions = () => {
    const visibleIds = visibleFolderEntries.map(({ q }) => String(q.id));
    if (visibleIds.length > 0 && visibleIds.every((id) => selectedQIds.has(id))) {
      setSelectedQIds(new Set());
    } else {
      setSelectedQIds(new Set(visibleIds));
    }
  };

  const handleOpenAddQuestionHere = () => {
    setEditorModalQuestion(null);
    setEditorQuestionNumber(undefined);
    setIsEditorModalOpen(true);
  };

  const handleOpenEditFolderQuestion = (e: any, q: Question, idx1Based: number) => {
    e?.stopPropagation?.();
    setEditorModalQuestion(q);
    setEditorQuestionNumber(idx1Based);
    setIsEditorModalOpen(true);
  };

  const handleDeleteFolderQuestion = async (e: any, q: Question) => {
    e?.stopPropagation?.();
    if (isEditor) return;

    const confirmed =
      Platform.OS === 'web'
        ? window.confirm('Are you sure you want to delete this question from Cloud DB?')
        : true;
    if (!confirmed) return;

    const strId = String(q.id);
    setDeletingQuestionId(strId);
    setErrorBanner(null);
    try {
      await backend.deleteQuestion(q.id);
      setQuestions((prev) => prev.filter((item) => String(item.id) !== strId));
      setSelectedQIds((prev) => {
        if (!prev.has(strId)) return prev;
        const next = new Set(prev);
        next.delete(strId);
        return next;
      });
      if (refreshQuestions) await refreshQuestions();
      showToast('🗑️ Question deleted from Cloud DB.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to delete question from Cloud DB.');
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleBulkDeleteSelectedFolderQuestions = async () => {
    if (isEditor || selectedQIds.size === 0) return;

    const targetIds = Array.from(selectedQIds);
    const folderTitle = selectedFolder?.label || 'this folder';
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm(
            `Are you sure you want to permanently delete ${targetIds.length} selected question(s) from "${folderTitle}" in Cloud DB?\n\nThis action cannot be undone.`
          )
        : true;
    if (!confirmed) return;

    setIsBulkDeletingFolder(true);
    setErrorBanner(null);
    try {
      const deletedCount = await backend.deleteQuestions(targetIds);
      const idSet = new Set(targetIds);
      setQuestions((prev) => prev.filter((item) => !idSet.has(String(item.id))));
      setSelectedQIds(new Set());
      if (refreshQuestions) await refreshQuestions();
      showToast(`Deleted ${deletedCount} selected question(s) from Cloud DB.`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to bulk delete selected questions.');
    } finally {
      setIsBulkDeletingFolder(false);
    }
  };

  const getCardFlexStyle = () => {
    if (gridColumns === 3) {
      return { flexBasis: '31.5%' as any, maxWidth: '33%' as any, minWidth: 230 };
    }
    if (gridColumns === 2) {
      return { flexBasis: '48%' as any, maxWidth: '49.5%' as any, minWidth: 230 };
    }
    return { flexBasis: '100%' as any, maxWidth: '100%' as any, width: '100%' as any };
  };

  return (
    <View style={styles.container}>
      {/* Floating Toast */}
      {toastMessage ? (
        <View style={styles.toast}>
          <CheckCircle2 size={16} color="#FFFFFF" />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}

      {/* Error Alert Banner */}
      {errorBanner ? (
        <View style={styles.errorBanner}>
          <AlertTriangle size={16} color="#B91C1C" />
          <Text style={styles.errorBannerText}>{errorBanner}</Text>
          <TouchableOpacity onPress={() => setErrorBanner(null)}>
            <X size={15} color="#B91C1C" />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Top Breadcrumb Bar */}
      <View style={styles.breadcrumbBar}>
        <View style={styles.breadcrumbTrail}>
          <TouchableOpacity
            style={styles.breadcrumbChip}
            onPress={handleNavigateRoot}
            activeOpacity={0.7}
          >
            <Home size={13} color={THEME.colors.brand} />
            <Text style={styles.breadcrumbChipText}>All Folders</Text>
          </TouchableOpacity>

          {selectedSubject && (
            <>
              <ChevronRight size={14} color={THEME.colors.muted} />
              <TouchableOpacity
                style={styles.breadcrumbChip}
                onPress={() => {
                  if (selectedFolder?.isUncategorized) {
                    handleNavigateRoot();
                  } else {
                    setSelectedSthana(null);
                    setSelectedFolder(null);
                  }
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.breadcrumbChipText} numberOfLines={1}>
                  {selectedSubject}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {selectedSthana && (
            <>
              <ChevronRight size={14} color={THEME.colors.muted} />
              <TouchableOpacity
                style={styles.breadcrumbChip}
                onPress={() => setSelectedFolder(null)}
                activeOpacity={0.7}
              >
                <Text style={styles.breadcrumbChipText}>{selectedSthana}</Text>
              </TouchableOpacity>
            </>
          )}

          {selectedFolder && !selectedFolder.isUncategorized && (
            <>
              <ChevronRight size={14} color={THEME.colors.muted} />
              <View style={[styles.breadcrumbChip, styles.breadcrumbChipActive]}>
                <FolderOpen size={13} color="#065F46" />
                <Text style={styles.breadcrumbChipTextActive} numberOfLines={1}>
                  {selectedFolder.label}
                </Text>
              </View>
            </>
          )}
        </View>

        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={loadFolderData}
          disabled={loading}
          activeOpacity={0.7}
        >
          {loading ? (
            <ActivityIndicator size="small" color={THEME.colors.brand} />
          ) : (
            <RefreshCw size={13} color={THEME.colors.brand} />
          )}
          <Text style={styles.refreshBtnText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {loading && questions.length === 0 ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator size="large" color={THEME.colors.brand} />
          <Text style={styles.loadingText}>Loading Google-Drive-style syllabus folders...</Text>
        </View>
      ) : selectedFolder ? (
        /* ============================================================== */
        /* INSIDE A CHAPTER OR TOPIC FOLDER                               */
        /* ============================================================== */
        <View style={styles.folderViewCard}>
          <View style={styles.folderHeader}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <Text style={styles.folderViewTitle}>
                📁 {selectedFolder.label} ({folderQuestions.length} Qs)
              </Text>
              <Text style={styles.folderViewSubtitle}>
                Mapping: <Text style={{ fontWeight: '700' }}>{selectedFolder.exactMapping}</Text>
                {folderUnverifiedQuestions.length > 0
                  ? ` • ${folderUnverifiedQuestions.length} Unverified`
                  : ' • All Verified'}
              </Text>
            </View>

            <View style={styles.folderActionsRow}>
              {!selectedFolder.isUncategorized && (
                <>
                  <TouchableOpacity
                    style={styles.btnUploadHere}
                    onPress={handleOpenFolderUpload}
                    activeOpacity={0.8}
                  >
                    <Upload size={15} color="#FFFFFF" />
                    <Text style={styles.btnUploadHereText}>Upload Excel / CSV Here</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.btnAddQuestionHere}
                    onPress={handleOpenAddQuestionHere}
                    activeOpacity={0.8}
                    accessibilityLabel="Add Question to Current Folder"
                  >
                    <Plus size={15} color="#065F46" />
                    <Text style={styles.btnAddQuestionHereText}>Add Question</Text>
                  </TouchableOpacity>
                </>
              )}

              {!isEditor && !selectedFolder.isUncategorized && folderUnverifiedQuestions.length > 0 && (
                <TouchableOpacity
                  style={styles.btnVerifyFolder}
                  onPress={handleVerifyAllInFolder}
                  disabled={isVerifyingFolder}
                  activeOpacity={0.8}
                >
                  {isVerifyingFolder ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Check size={15} color="#FFFFFF" strokeWidth={3} />
                      <Text style={styles.btnVerifyFolderText}>
                        Verify All in Folder ({folderUnverifiedQuestions.length})
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {folderQuestions.length > 0 && (
                <TouchableOpacity
                  style={styles.btnMoveFolder}
                  onPress={handleOpenMoveModal}
                  activeOpacity={0.8}
                >
                  <FolderInput size={15} color="#1D4ED8" />
                  <Text style={styles.btnMoveFolderText}>
                    Move to Another Folder ({selectedQIds.size > 0 ? selectedQIds.size : 'All'})
                  </Text>
                </TouchableOpacity>
              )}

              {!isEditor && selectedQIds.size > 0 && (
                <TouchableOpacity
                  style={[styles.btnBulkDeleteFolder, isBulkDeletingFolder && { opacity: 0.65 }]}
                  onPress={handleBulkDeleteSelectedFolderQuestions}
                  disabled={isBulkDeletingFolder}
                  activeOpacity={0.8}
                  accessibilityLabel="Delete Selected Folder Questions"
                >
                  {isBulkDeletingFolder ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Trash2 size={15} color="#FFFFFF" />
                      <Text style={styles.btnBulkDeleteFolderText}>
                        Delete Selected ({selectedQIds.size})
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Sticky Search Bar inside Folder View */}
          <View style={styles.stickySearchWrapper}>
            <View style={styles.searchBarRow}>
              <View style={styles.searchInputWrap}>
                <Search size={15} color={THEME.colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  value={folderSearchInput}
                  onChangeText={(txt) => {
                    setFolderSearchInput(txt);
                    setFolderSearchQuery(txt);
                  }}
                  onSubmitEditing={() => setFolderSearchQuery(folderSearchInput)}
                  placeholder={
                    folderSearchScope === 'all'
                      ? 'Search #num, ID, English/Hindi, options, explanation across all subjects...'
                      : 'Search #num (e.g. #193), English/Hindi text, options, explanation...'
                  }
                  placeholderTextColor={THEME.colors.muted}
                  returnKeyType="search"
                  accessibilityLabel="Search Folder Questions Input"
                />
              </View>

              <TouchableOpacity
                style={styles.btnSearchAction}
                onPress={() => setFolderSearchQuery(folderSearchInput)}
                activeOpacity={0.8}
                accessibilityLabel="Search Folder Questions"
              >
                <Search size={13} color="#FFFFFF" />
                <Text style={styles.btnSearchActionText}>Search</Text>
              </TouchableOpacity>

              {folderSearchInput.length > 0 && (
                <TouchableOpacity
                  style={styles.btnClearSearchAction}
                  onPress={() => {
                    setFolderSearchInput('');
                    setFolderSearchQuery('');
                  }}
                  activeOpacity={0.8}
                  accessibilityLabel="Clear Folder Search"
                >
                  <X size={13} color="#475569" />
                  <Text style={styles.btnClearSearchActionText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.searchMetaRow}>
              <View style={styles.searchScopeGroup}>
                <TouchableOpacity
                  style={[
                    styles.scopePill,
                    folderSearchScope === 'folder' && styles.scopePillActive,
                  ]}
                  onPress={() => setFolderSearchScope('folder')}
                  activeOpacity={0.75}
                  accessibilityLabel="Search inside this folder"
                >
                  <FolderOpen
                    size={12}
                    color={folderSearchScope === 'folder' ? '#065F46' : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.scopePillText,
                      folderSearchScope === 'folder' && styles.scopePillTextActive,
                    ]}
                  >
                    Search inside this folder
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.scopePill,
                    folderSearchScope === 'all' && styles.scopePillActiveGlobal,
                  ]}
                  onPress={() => setFolderSearchScope('all')}
                  activeOpacity={0.75}
                  accessibilityLabel="Search all subjects"
                >
                  <Globe
                    size={12}
                    color={folderSearchScope === 'all' ? '#1D4ED8' : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.scopePillText,
                      folderSearchScope === 'all' && styles.scopePillTextActiveGlobal,
                    ]}
                  >
                    Search all subjects
                  </Text>
                </TouchableOpacity>
              </View>

              {folderSearchQuery.trim().length > 0 && (
                <View style={styles.searchCountBadge}>
                  <Text style={styles.searchCountBadgeText}>
                    Showing {filteredFolderEntries.length.toLocaleString()}{' '}
                    {filteredFolderEntries.length === 1 ? 'match' : 'matches'} out of{' '}
                    {(folderSearchScope === 'all'
                      ? questions.length
                      : folderQuestions.length
                    ).toLocaleString()}{' '}
                    Qs
                  </Text>
                </View>
              )}
            </View>
          </View>

          {folderQuestions.length === 0 && !(folderSearchScope === 'all' && folderSearchQuery.trim().length > 0) ? (
            <View style={styles.emptyFolderBox}>
              <FolderOpen size={36} color={THEME.colors.muted} />
              <Text style={styles.emptyFolderTitle}>This folder is empty yet</Text>
              <Text style={styles.emptyFolderSub}>
                Click &quot;Add Question&quot; or &quot;Upload Excel / CSV Here&quot; above to add questions directly into{' '}
                {selectedFolder.exactMapping}.
              </Text>
            </View>
          ) : visibleFolderEntries.length === 0 ? (
            <View style={styles.emptyFolderBox}>
              <Search size={32} color={THEME.colors.muted} />
              <Text style={styles.emptyFolderTitle}>
                No matching questions for &quot;{folderSearchQuery.trim()}&quot;
              </Text>
              <Text style={styles.emptyFolderSub}>
                {folderSearchScope === 'folder'
                  ? 'Try switching to "Search all subjects" above or click Clear to view all questions in this folder.'
                  : 'Try searching by a different keyword, Hindi phrase, option text, or question #number.'}
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.selectionStrip}>
                <TouchableOpacity
                  style={styles.selectAllBtn}
                  onPress={toggleSelectAllFolderQuestions}
                  activeOpacity={0.7}
                >
                  <Text style={styles.selectAllBtnText}>
                    {visibleFolderEntries.length > 0 &&
                    visibleFolderEntries.every(({ q }) => selectedQIds.has(String(q.id)))
                      ? '☑ Deselect All'
                      : `☐ Select All (${visibleFolderEntries.length})`}
                  </Text>
                </TouchableOpacity>
                {selectedQIds.size > 0 && (
                  <Text style={styles.selectedHintText}>
                    {selectedQIds.size} selected — click &quot;Move to Another Folder&quot;
                    {!isEditor ? ' or "Delete Selected"' : ''} above
                  </Text>
                )}
                {folderSearchScope === 'all' && filteredFolderEntries.length > 100 && (
                  <Text style={styles.searchCapNote}>
                    Showing first 100 matches — refine your search to narrow results
                  </Text>
                )}
              </View>

              <View style={styles.questionsList}>
                {visibleFolderEntries.map(({ q, displayNum }) => {
                  const isSel = selectedQIds.has(String(q.id));
                  const isVerified = isQuestionChapterVerified(q);
                  const isDeletingThis = deletingQuestionId === String(q.id);
                  return (
                    <TouchableOpacity
                      key={String(q.id)}
                      style={[styles.qRowCard, isSel && styles.qRowCardSelected]}
                      onPress={() => toggleSelectQuestion(q.id)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.qRowTop}>
                        <View style={styles.qRowBadges}>
                          <View style={[styles.qCheckbox, isSel && styles.qCheckboxActive]}>
                            {isSel && <Check size={11} color="#FFFFFF" strokeWidth={3} />}
                          </View>
                          <Text style={styles.qIndexBadge}>#{displayNum}</Text>
                          <View style={[styles.statusPill, isVerified ? styles.statusPillOk : styles.statusPillWarn]}>
                            <Text style={[styles.statusPillText, isVerified ? styles.statusPillOkText : styles.statusPillWarnText]}>
                              {isVerified ? '✓ Verified' : '⏳ Unverified'}
                            </Text>
                          </View>
                          <Text style={styles.qMappingTag} numberOfLines={1}>
                            {getQuestionRawMapping(q)}
                          </Text>
                        </View>

                        <View style={styles.qRowActions}>
                          <TouchableOpacity
                            style={styles.btnEditQuestionCard}
                            onPress={(e) => handleOpenEditFolderQuestion(e, q, displayNum)}
                            activeOpacity={0.75}
                            accessibilityLabel={`Edit Folder Question #${displayNum}`}
                          >
                            <Pencil size={12} color="#1E40AF" />
                            <Text style={styles.btnEditQuestionCardText}>Edit</Text>
                          </TouchableOpacity>

                          {!isEditor && (
                            <TouchableOpacity
                              style={[
                                styles.btnDeleteQuestionCard,
                                isDeletingThis && { opacity: 0.6 },
                              ]}
                              onPress={(e) => handleDeleteFolderQuestion(e, q)}
                              disabled={isDeletingThis}
                              activeOpacity={0.75}
                              accessibilityLabel={`Delete Folder Question #${displayNum}`}
                            >
                              {isDeletingThis ? (
                                <ActivityIndicator size="small" color="#DC2626" />
                              ) : (
                                <>
                                  <Trash2 size={12} color="#DC2626" />
                                  <Text style={styles.btnDeleteQuestionCardText}>Delete</Text>
                                </>
                              )}
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                      <Text style={styles.qStemText} numberOfLines={3}>
                        {q.stem}
                      </Text>
                      {q.hi?.stem ? (
                        <Text style={styles.qHindiStemText} numberOfLines={2}>
                          {q.hi.stem}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}
        </View>
      ) : (
        <>
          {/* Global Search Bar on Drive View Root / Subject / Sthana levels */}
          <View style={styles.rootSearchCard}>
            <View style={styles.searchBarRow}>
              <View style={styles.searchInputWrap}>
                <Search size={15} color={THEME.colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  value={rootSearchInput}
                  onChangeText={(txt) => {
                    setRootSearchInput(txt);
                    setRootSearchQuery(txt);
                  }}
                  onSubmitEditing={() => setRootSearchQuery(rootSearchInput)}
                  placeholder={`Search all ${questions.length.toLocaleString()} questions across all subjects (#num, English/Hindi, options, ref)...`}
                  placeholderTextColor={THEME.colors.muted}
                  returnKeyType="search"
                  accessibilityLabel="Search All Subjects Questions Input"
                />
              </View>

              <TouchableOpacity
                style={styles.btnSearchAction}
                onPress={() => setRootSearchQuery(rootSearchInput)}
                activeOpacity={0.8}
                accessibilityLabel="Search All Subjects Questions"
              >
                <Search size={13} color="#FFFFFF" />
                <Text style={styles.btnSearchActionText}>Search</Text>
              </TouchableOpacity>

              {rootSearchInput.length > 0 && (
                <TouchableOpacity
                  style={styles.btnClearSearchAction}
                  onPress={() => {
                    setRootSearchInput('');
                    setRootSearchQuery('');
                  }}
                  activeOpacity={0.8}
                  accessibilityLabel="Clear Global Folder Search"
                >
                  <X size={13} color="#475569" />
                  <Text style={styles.btnClearSearchActionText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>

            {rootSearchQuery.trim().length > 0 && (
              <View style={styles.searchMetaRow}>
                <View style={styles.searchCountBadge}>
                  <Text style={styles.searchCountBadgeText}>
                    Showing {rootSearchMatches.length.toLocaleString()}{' '}
                    {rootSearchMatches.length === 1 ? 'match' : 'matches'} out of{' '}
                    {questions.length.toLocaleString()} Qs across all subjects
                  </Text>
                </View>
                {rootSearchMatches.length > 100 && (
                  <Text style={styles.searchCapNote}>Showing first 100 matches</Text>
                )}
              </View>
            )}
          </View>

          {rootSearchQuery.trim().length > 0 ? (
            <View style={styles.folderViewCard}>
              {rootSearchMatches.length === 0 ? (
                <View style={styles.emptyFolderBox}>
                  <Search size={32} color={THEME.colors.muted} />
                  <Text style={styles.emptyFolderTitle}>
                    No matching questions across all subjects for &quot;{rootSearchQuery.trim()}&quot;
                  </Text>
                  <Text style={styles.emptyFolderSub}>
                    Try another keyword, Hindi term, option text, or click Clear to browse folders.
                  </Text>
                </View>
              ) : (
                <View style={styles.questionsList}>
                  {rootSearchMatches.slice(0, 100).map(({ q, displayNum }) => {
                    const isVerified = isQuestionChapterVerified(q);
                    const isDeletingThis = deletingQuestionId === String(q.id);
                    return (
                      <View key={String(q.id)} style={styles.qRowCard}>
                        <View style={styles.qRowTop}>
                          <View style={styles.qRowBadges}>
                            <Text style={styles.qIndexBadge}>#{displayNum}</Text>
                            <View style={[styles.statusPill, isVerified ? styles.statusPillOk : styles.statusPillWarn]}>
                              <Text style={[styles.statusPillText, isVerified ? styles.statusPillOkText : styles.statusPillWarnText]}>
                                {isVerified ? '✓ Verified' : '⏳ Unverified'}
                              </Text>
                            </View>
                            <Text style={styles.qMappingTag} numberOfLines={1}>
                              {getQuestionRawMapping(q)}
                            </Text>
                          </View>

                          <View style={styles.qRowActions}>
                            <TouchableOpacity
                              style={styles.btnEditQuestionCard}
                              onPress={(e) => handleOpenEditFolderQuestion(e, q, displayNum)}
                              activeOpacity={0.75}
                              accessibilityLabel={`Edit Global Search Question #${displayNum}`}
                            >
                              <Pencil size={12} color="#1E40AF" />
                              <Text style={styles.btnEditQuestionCardText}>Edit</Text>
                            </TouchableOpacity>

                            {!isEditor && (
                              <TouchableOpacity
                                style={[
                                  styles.btnDeleteQuestionCard,
                                  isDeletingThis && { opacity: 0.6 },
                                ]}
                                onPress={(e) => handleDeleteFolderQuestion(e, q)}
                                disabled={isDeletingThis}
                                activeOpacity={0.75}
                                accessibilityLabel={`Delete Global Search Question #${displayNum}`}
                              >
                                {isDeletingThis ? (
                                  <ActivityIndicator size="small" color="#DC2626" />
                                ) : (
                                  <>
                                    <Trash2 size={12} color="#DC2626" />
                                    <Text style={styles.btnDeleteQuestionCardText}>Delete</Text>
                                  </>
                                )}
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                        <Text style={styles.qStemText} numberOfLines={3}>
                          {q.stem}
                        </Text>
                        {q.hi?.stem ? (
                          <Text style={styles.qHindiStemText} numberOfLines={2}>
                            {q.hi.stem}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          ) : selectedSubject && activeSubjectDef ? (
        /* ============================================================== */
        /* LEVEL 2/3: INSIDE A SAMHITA OR BAMS SUBJECT FOLDER             */
        /* ============================================================== */
        isMajorSamhitaSubject(activeSubjectDef.name) ? (
          selectedSthana ? (
            /* MAJOR SAMHITA LEVEL 3: CHAPTER CARDS */
            <View style={styles.sectionContainer}>
              <Text style={styles.sectionTitle}>
                {activeSubjectDef.name} › {selectedSthana} ({majorChapterCards.length} Chapters)
              </Text>
              <View style={styles.folderGrid}>
                {majorChapterCards.map((ch) => (
                  <TouchableOpacity
                    key={ch.exactMapping}
                    style={[styles.folderCard, getCardFlexStyle()]}
                    onPress={() =>
                      setSelectedFolder({
                        label: ch.label,
                        exactMapping: ch.exactMapping,
                        parentSubject: activeSubjectDef.name,
                        isMajorSamhita: true,
                      })
                    }
                    activeOpacity={0.75}
                  >
                    <View style={styles.folderCardTop}>
                      <Folder size={20} color="#047857" />
                      <ArrowRight size={15} color={THEME.colors.muted} />
                    </View>
                    <Text style={styles.folderCardTitle}>{ch.label}</Text>
                    <View style={styles.folderCardCounts}>
                      <View style={styles.countBadgeNeutral}>
                        <Text style={styles.countBadgeNeutralText}>{ch.totalCount} Qs</Text>
                      </View>
                      {ch.unverifiedCount > 0 && (
                        <View style={styles.countBadgeWarn}>
                          <Text style={styles.countBadgeWarnText}>
                            {ch.unverifiedCount} Unverified
                          </Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : (
            /* MAJOR SAMHITA LEVEL 2: STHANA CARDS */
            <View style={styles.sectionContainer}>
              <Text style={styles.sectionTitle}>
                {activeSubjectDef.name} — Select Sthana ({majorSthanaCards.length})
              </Text>
              <View style={styles.folderGrid}>
                {majorSthanaCards.map((sth) => (
                  <TouchableOpacity
                    key={sth.name}
                    style={[styles.folderCard, getCardFlexStyle()]}
                    onPress={() => setSelectedSthana(sth.name)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.folderCardTop}>
                      <Folder size={22} color="#047857" />
                      <ArrowRight size={15} color={THEME.colors.muted} />
                    </View>
                    <Text style={styles.folderCardTitle}>{sth.name}</Text>
                    <Text style={styles.folderCardSub}>{sth.maxChapters} Classical Chapters</Text>
                    <View style={styles.folderCardCounts}>
                      <View style={styles.countBadgeNeutral}>
                        <Text style={styles.countBadgeNeutralText}>{sth.totalCount} Qs</Text>
                      </View>
                      {sth.unverifiedCount > 0 && (
                        <View style={styles.countBadgeWarn}>
                          <Text style={styles.countBadgeWarnText}>
                            {sth.unverifiedCount} Unverified
                          </Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )
        ) : (
          /* BAMS SUBJECT & MINOR SAMHITA LEVEL 2: TOPIC CARDS + ADD NEW TOPIC */
          <View style={styles.sectionContainer}>
            <View style={styles.subjectHeaderBar}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <Text style={styles.sectionTitle}>{activeSubjectDef.name} — Topics</Text>
                <Text style={styles.sectionSubtitle}>
                  Create custom topics or click an existing topic folder to upload Excel/CSV questions directly.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.btnAddTopic}
                onPress={() => setIsAddTopicOpen((prev) => !prev)}
                activeOpacity={0.8}
              >
                <FolderPlus size={15} color="#FFFFFF" />
                <Text style={styles.btnAddTopicText}>+ Add New Topic</Text>
              </TouchableOpacity>
            </View>

            {/* Inline + Add New Topic Form */}
            {isAddTopicOpen && (
              <View style={styles.addTopicCard}>
                <Text style={styles.addTopicLabel}>New Custom Topic under {activeSubjectDef.name}</Text>
                <View style={styles.addTopicInputRow}>
                  <TextInput
                    style={styles.addTopicInput}
                    value={newTopicName}
                    onChangeText={setNewTopicName}
                    placeholder="Enter topic name, e.g. Osteology / Asthi Sharir"
                    placeholderTextColor={THEME.colors.muted}
                  />
                  <TouchableOpacity
                    style={[styles.btnSaveTopic, savingTopic && { opacity: 0.7 }]}
                    onPress={handleAddCustomTopic}
                    disabled={savingTopic}
                    activeOpacity={0.8}
                  >
                    {savingTopic ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.btnSaveTopicText}>Create Folder</Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.btnCancelTopic}
                    onPress={() => {
                      setIsAddTopicOpen(false);
                      setNewTopicName('');
                    }}
                  >
                    <Text style={styles.btnCancelTopicText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {twoLevelTopicCards.length === 0 ? (
              <View style={styles.emptyFolderBox}>
                <FolderPlus size={34} color={THEME.colors.muted} />
                <Text style={styles.emptyFolderTitle}>No topics in {activeSubjectDef.name} yet</Text>
                <Text style={styles.emptyFolderSub}>
                  Tap &quot;+ Add New Topic&quot; above (e.g., Osteology / Asthi Sharir) to create your first topic folder.
                </Text>
              </View>
            ) : (
              <View style={styles.folderGrid}>
                {twoLevelTopicCards.map((topic) => (
                  <View key={topic.key} style={[styles.folderCard, getCardFlexStyle()]}>
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() =>
                        setSelectedFolder({
                          label: topic.displayLabel,
                          exactMapping: topic.exactMapping,
                          parentSubject: activeSubjectDef.name,
                          topicName: topic.topicName,
                          topicId: topic.topicId,
                          isCustomTopic: true,
                        })
                      }
                      activeOpacity={0.75}
                    >
                      <View style={styles.folderCardTop}>
                        <Folder size={21} color="#047857" />
                        <ArrowRight size={15} color={THEME.colors.muted} />
                      </View>
                      <Text style={styles.folderCardTitle}>{topic.displayLabel}</Text>
                      <View style={styles.folderCardCounts}>
                        <View style={styles.countBadgeNeutral}>
                          <Text style={styles.countBadgeNeutralText}>{topic.totalCount} Qs</Text>
                        </View>
                        {topic.unverifiedCount > 0 && (
                          <View style={styles.countBadgeWarn}>
                            <Text style={styles.countBadgeWarnText}>
                              {topic.unverifiedCount} Unverified
                            </Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>

                    <View style={styles.topicActionsRow}>
                      <TouchableOpacity
                        style={styles.topicMiniBtn}
                        onPress={() => {
                          setRenamingTopic(topic);
                          setRenameTopicValue(topic.topicName);
                        }}
                        activeOpacity={0.75}
                      >
                        <Edit3 size={12} color="#1E40AF" />
                        <Text style={styles.topicMiniBtnText}>Rename</Text>
                      </TouchableOpacity>

                      {topic.totalCount === 0 && (
                        <TouchableOpacity
                          style={[styles.topicMiniBtn, styles.topicMiniDeleteBtn]}
                          onPress={() => handleDeleteEmptyTopic(topic)}
                          disabled={deletingTopicKey === topic.key}
                          activeOpacity={0.75}
                        >
                          {deletingTopicKey === topic.key ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : (
                            <>
                              <Trash2 size={12} color="#DC2626" />
                              <Text style={styles.topicMiniDeleteText}>Delete</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )
      ) : (
        /* ============================================================== */
        /* LEVEL 1: ROOT GRID (ALL SAMHITAS & BAMS SUBJECTS)              */
        /* ============================================================== */
        <View style={styles.sectionContainer}>
          {/* Highlighted Uncategorized / Needs Review Folder at Very Top */}
          {uncategorizedQuestions.length > 0 && (
            <TouchableOpacity
              style={styles.uncatAlertCard}
              onPress={handleOpenUncategorized}
              activeOpacity={0.8}
            >
              <View style={styles.uncatAlertLeft}>
                <AlertTriangle size={22} color="#B45309" />
                <View style={{ flex: 1, minWidth: 180 }}>
                  <Text style={styles.uncatAlertTitle}>
                    ⚠️ Uncategorized / Needs Review ({uncategorizedQuestions.length} Questions)
                  </Text>
                  <Text style={styles.uncatAlertSub}>
                    Open this folder to review misplaced questions and move them into Rachana Sharir (Anatomy) or any Samhita in one click.
                  </Text>
                </View>
              </View>
              <View style={styles.uncatAlertBtn}>
                <Text style={styles.uncatAlertBtnText}>Open Folder →</Text>
              </View>
            </TouchableOpacity>
          )}

          {SYLLABUS_GROUPS.map((groupLabel, groupIdx) => {
            const subjects = SYLLABUS_TAXONOMY.filter((s) => s.groupIndex === groupIdx);
            return (
              <View key={groupLabel} style={styles.groupSection}>
                <Text style={styles.groupHeading}>{groupLabel.toUpperCase()}</Text>
                <View style={styles.folderGrid}>
                  {subjects.map((subj) => {
                    const stats = subjectStatsMap[subj.name] || {
                      total: 0,
                      unverified: 0,
                      topicCount: 0,
                    };
                    return (
                      <TouchableOpacity
                        key={subj.name}
                        style={[styles.folderCard, getCardFlexStyle()]}
                        onPress={() => handleSelectSubjectFolder(subj.name)}
                        activeOpacity={0.75}
                      >
                        <View style={styles.folderCardTop}>
                          <Folder size={22} color={subj.isClassicalSamhita ? '#047857' : '#1D4ED8'} />
                          <View style={styles.structureTag}>
                            <Text style={styles.structureTagText}>
                              {subj.groupIndex === 0 ? '3-Level' : '2-Level'}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.folderCardTitle}>{subj.name}</Text>
                        <View style={styles.folderCardCounts}>
                          <View style={styles.countBadgeNeutral}>
                            <Text style={styles.countBadgeNeutralText}>
                              {stats.total.toLocaleString()} Total Qs
                            </Text>
                          </View>
                          {stats.unverified > 0 && (
                            <View style={styles.countBadgeWarn}>
                              <Text style={styles.countBadgeWarnText}>
                                {stats.unverified.toLocaleString()} Unverified
                              </Text>
                            </View>
                          )}
                          {stats.topicCount > 0 && (
                            <View style={styles.countBadgeTopic}>
                              <Text style={styles.countBadgeTopicText}>
                                {stats.topicCount} Topics
                              </Text>
                            </View>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
          )}
        </>
      )}

      {/* ============================================================== */}
      {/* MODAL 1: UPLOAD EXCEL / CSV INTO CURRENT FOLDER (PRE-LOCKED)   */}
      {/* ============================================================== */}
      {isFolderUploadOpen && selectedFolder && (
        <Portal>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalDialog}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>📤 Upload Excel / CSV Into Folder</Text>
                <TouchableOpacity
                  onPress={() => !isUploading && setIsFolderUploadOpen(false)}
                  style={styles.modalCloseBtn}
                >
                  <X size={18} color={THEME.colors.muted} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalBody}>
                <View style={styles.lockedTargetBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Lock size={14} color="#065F46" />
                    <Text style={styles.lockedTargetLabel}>Pre-Locked Target Folder Mapping:</Text>
                  </View>
                  <Text style={styles.lockedTargetValue}>{selectedFolder.exactMapping}</Text>
                </View>

                {isEditor ? (
                  <View style={styles.editorHoldBox}>
                    <Text style={styles.editorHoldText}>
                      ⏳ Uploaded questions will be held as unverified for Super Admin review.
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.verifyCheckRow}
                    onPress={() => setUploadMarkVerified((v) => !v)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.checkboxBox, uploadMarkVerified && styles.checkboxBoxChecked]}>
                      {uploadMarkVerified && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.verifyCheckTitle}>
                        Mark uploaded questions as Chapter-Verified (is_chapter_verified = true)
                      </Text>
                      <Text style={styles.verifyCheckSub}>
                        Checked by default so questions go live immediately in the Student Portal.
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}

                <View style={styles.fileDropBox}>
                  <Text style={styles.fileDropTitle}>Choose .xlsx, .xls, or .csv Spreadsheet</Text>
                  {Platform.OS === 'web' && (
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handlePickUploadFile}
                      style={{ marginTop: 8, maxWidth: '100%' }}
                    />
                  )}
                  {uploadFileName ? (
                    <Text style={styles.fileSelectedText}>Selected: {uploadFileName}</Text>
                  ) : null}
                </View>

                {uploadParseResult && (
                  <View style={styles.parsePreviewBox}>
                    <Text style={styles.parsePreviewTitle}>
                      ✓ Ready to upload {uploadParseResult.validQuestions.length} valid question(s)
                    </Text>
                    {uploadParseResult.errors.length > 0 && (
                      <Text style={styles.parsePreviewWarn}>
                        {uploadParseResult.errors.length} row(s) had formatting warnings.
                      </Text>
                    )}
                  </View>
                )}
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.btnCancel}
                  onPress={() => setIsFolderUploadOpen(false)}
                  disabled={isUploading}
                >
                  <Text style={styles.btnCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.btnPrimarySave,
                    (!uploadParseResult || uploadParseResult.validQuestions.length === 0 || isUploading) && {
                      opacity: 0.55,
                    },
                  ]}
                  onPress={handleConfirmFolderUpload}
                  disabled={!uploadParseResult || uploadParseResult.validQuestions.length === 0 || isUploading}
                >
                  {isUploading ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.btnPrimarySaveText}>Uploading...</Text>
                    </View>
                  ) : (
                    <Text style={styles.btnPrimarySaveText}>
                      Confirm &amp; Upload ({uploadParseResult?.validQuestions.length || 0})
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Portal>
      )}

      {/* ============================================================== */}
      {/* MODAL 2: MOVE QUESTIONS TO ANOTHER FOLDER                      */}
      {/* ============================================================== */}
      {isMoveModalOpen && selectedFolder && (
        <Portal>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalDialog}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>📦 Move Questions to Another Folder</Text>
                <TouchableOpacity
                  onPress={() => !isMovingQuestions && setIsMoveModalOpen(false)}
                  style={styles.modalCloseBtn}
                >
                  <X size={18} color={THEME.colors.muted} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalBody}>
                <Text style={styles.moveSubtitle}>
                  Moving{' '}
                  <Text style={{ fontWeight: '700' }}>
                    {selectedQIds.size > 0 ? selectedQIds.size : folderQuestions.length}
                  </Text>{' '}
                  question(s) from &quot;{selectedFolder.label}&quot;:
                </Text>

                <TaxonomyTargetSelector
                  samhita={moveSamhita}
                  sthana={moveSthana}
                  chapter={moveChapter}
                  variant="stacked"
                  customTopics={syllabusTopics}
                  samhitaLabel="Target Samhita / Subject"
                  sthanaLabel="Target Sthana / Section"
                  chapterLabel="Target Chapter / Custom Topic"
                  onChangeSamhita={(nextSam, nextSth, nextCh) => {
                    setMoveSamhita(nextSam);
                    setMoveSthana(nextSth);
                    setMoveChapter(nextCh);
                  }}
                  onChangeSthana={(nextSth, nextCh) => {
                    setMoveSthana(nextSth);
                    setMoveChapter(nextCh);
                  }}
                  onChangeChapter={(nextCh) => setMoveChapter(nextCh)}
                />

                <View style={styles.lockedTargetBox}>
                  <Text style={styles.lockedTargetLabel}>New Destination Mapping:</Text>
                  <Text style={styles.lockedTargetValue}>{resolvedMoveTargetTag}</Text>
                </View>
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.btnCancel}
                  onPress={() => setIsMoveModalOpen(false)}
                  disabled={isMovingQuestions}
                >
                  <Text style={styles.btnCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnPrimarySave, isMovingQuestions && { opacity: 0.65 }]}
                  onPress={handleConfirmMoveQuestions}
                  disabled={isMovingQuestions}
                >
                  {isMovingQuestions ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.btnPrimarySaveText}>Moving...</Text>
                    </View>
                  ) : (
                    <Text style={styles.btnPrimarySaveText}>Confirm Move</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Portal>
      )}

      {/* ============================================================== */}
      {/* MODAL 3: RENAME TOPIC                                          */}
      {/* ============================================================== */}
      {renamingTopic && (
        <Portal>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalDialog, { maxWidth: 440 }]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>✏️ Rename Topic</Text>
                <TouchableOpacity
                  onPress={() => !isRenamingTopic && setRenamingTopic(null)}
                  style={styles.modalCloseBtn}
                >
                  <X size={18} color={THEME.colors.muted} />
                </TouchableOpacity>
              </View>

              <View style={styles.modalBody}>
                <Text style={styles.addTopicLabel}>
                  Rename &quot;{renamingTopic.topicName}&quot; (updates all {renamingTopic.totalCount} question(s) in this folder):
                </Text>
                <TextInput
                  style={styles.addTopicInput}
                  value={renameTopicValue}
                  onChangeText={setRenameTopicValue}
                  placeholder="Enter new topic name"
                  placeholderTextColor={THEME.colors.muted}
                />
              </View>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.btnCancel}
                  onPress={() => setRenamingTopic(null)}
                  disabled={isRenamingTopic}
                >
                  <Text style={styles.btnCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.btnPrimarySave,
                    (!renameTopicValue.trim() || isRenamingTopic) && { opacity: 0.6 },
                  ]}
                  onPress={handleConfirmRenameTopic}
                  disabled={!renameTopicValue.trim() || isRenamingTopic}
                >
                  {isRenamingTopic ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.btnPrimarySaveText}>Save Name</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Portal>
      )}

      {/* Shared Add / Edit Question Modal */}
      <QuestionEditorModal
        visible={isEditorModalOpen}
        editingQuestion={editorModalQuestion}
        questionNumber={editorQuestionNumber}
        defaultChapterMapping={
          selectedFolder && !selectedFolder.isUncategorized
            ? selectedFolder.exactMapping
            : undefined
        }
        defaultVerified={Boolean(selectedFolder && !selectedFolder.isUncategorized)}
        onClose={() => {
          setIsEditorModalOpen(false);
          setEditorModalQuestion(null);
        }}
        onSaved={(savedQ, isNew) => {
          const strId = String(savedQ.id);
          if (isNew) {
            setQuestions((prev) => [savedQ, ...prev]);
          } else {
            setQuestions((prev) =>
              prev.map((item) => (String(item.id) === strId ? { ...item, ...savedQ } : item))
            );
          }
        }}
        onShowToast={showToast}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: '100%',
    paddingBottom: 40,
    gap: 14,
  },
  toast: {
    position: 'fixed' as any,
    top: 16,
    alignSelf: 'center',
    zIndex: 99999,
    backgroundColor: '#065F46',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '90%',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 10,
    padding: 12,
    width: '100%',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#B91C1C',
  },
  breadcrumbBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 12,
    width: '100%',
  },
  breadcrumbTrail: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  breadcrumbChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  breadcrumbChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#86EFAC',
  },
  breadcrumbChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.colors.ink,
    flexShrink: 1,
  },
  breadcrumbChipTextActive: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#065F46',
    flexShrink: 1,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#FFFFFF',
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  loadingCard: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  loadingText: {
    fontSize: 13,
    color: THEME.colors.muted,
  },
  sectionContainer: {
    gap: 16,
    width: '100%',
  },
  groupSection: {
    gap: 10,
    width: '100%',
  },
  groupHeading: {
    fontSize: 11.5,
    fontWeight: '800',
    color: THEME.colors.brandInk,
    letterSpacing: 0.6,
  },
  folderGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    width: '100%',
  },
  folderCard: {
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 14,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  folderCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  structureTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  structureTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  folderCardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  folderCardSub: {
    fontSize: 12,
    color: THEME.colors.muted,
  },
  folderCardCounts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  countBadgeNeutral: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countBadgeNeutralText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
  },
  countBadgeWarn: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countBadgeWarnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  countBadgeTopic: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countBadgeTopicText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  uncatAlertCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FCD34D',
    borderRadius: 12,
    padding: 14,
    width: '100%',
  },
  uncatAlertLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    flex: 1,
    minWidth: 220,
  },
  uncatAlertTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
  },
  uncatAlertSub: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 17,
  },
  uncatAlertBtn: {
    backgroundColor: '#D97706',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  uncatAlertBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  subjectHeaderBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 14,
  },
  sectionTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  btnAddTopic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  btnAddTopicText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  addTopicCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  addTopicLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#065F46',
    marginBottom: 4,
  },
  addTopicInputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  addTopicInput: {
    flex: 1,
    minWidth: 200,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.colors.ink,
  },
  btnSaveTopic: {
    backgroundColor: '#047857',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  btnSaveTopicText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnCancelTopic: {
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#FFFFFF',
  },
  btnCancelTopicText: {
    color: THEME.colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  topicActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    marginTop: 4,
  },
  topicMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  topicMiniBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#1E40AF',
  },
  topicMiniDeleteBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  topicMiniDeleteText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  folderViewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 16,
    gap: 14,
    width: '100%',
  },
  folderHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    paddingBottom: 12,
  },
  folderViewTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  folderViewSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 3,
  },
  folderActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  btnUploadHere: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    maxWidth: '100%',
  },
  btnUploadHereText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnAddQuestionHere: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#059669',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    maxWidth: '100%',
  },
  btnAddQuestionHereText: {
    color: '#065F46',
    fontSize: 13,
    fontWeight: '700',
  },
  btnVerifyFolder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#15803D',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    maxWidth: '100%',
  },
  btnVerifyFolderText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnMoveFolder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    maxWidth: '100%',
  },
  btnMoveFolderText: {
    color: '#1D4ED8',
    fontSize: 12.5,
    fontWeight: '700',
  },
  btnBulkDeleteFolder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#B91C1C',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    maxWidth: '100%',
  },
  btnBulkDeleteFolderText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyFolderBox: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
  },
  emptyFolderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.ink,
    textAlign: 'center',
  },
  emptyFolderSub: {
    fontSize: 12.5,
    color: THEME.colors.muted,
    textAlign: 'center',
    maxWidth: 460,
  },
  selectionStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  selectAllBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  selectAllBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  selectedHintText: {
    fontSize: 12,
    color: '#1D4ED8',
    fontWeight: '600',
  },
  questionsList: {
    gap: 10,
  },
  qRowCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  qRowCardSelected: {
    borderColor: '#3B82F6',
    backgroundColor: '#EFF6FF',
  },
  qRowTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    width: '100%',
  },
  qRowBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 160,
  },
  qRowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  btnEditQuestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    maxWidth: '100%',
  },
  btnEditQuestionCardText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E40AF',
  },
  btnDeleteQuestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    maxWidth: '100%',
  },
  btnDeleteQuestionCardText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  qCheckbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  qCheckboxActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  qIndexBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusPillOk: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  statusPillWarn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  statusPillOkText: {
    color: '#15803D',
  },
  statusPillWarnText: {
    color: '#B45309',
  },
  qMappingTag: {
    fontSize: 11,
    color: '#047857',
    fontWeight: '600',
    flexShrink: 1,
  },
  qStemText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.colors.ink,
    lineHeight: 19,
  },
  qHindiStemText: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
  modalBackdrop: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    zIndex: 99999,
  },
  modalDialog: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '90vh' as any,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: '#F8FAFC',
  },
  modalTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalBody: {
    padding: 18,
    gap: 14,
  },
  modalFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    backgroundColor: '#F8FAFC',
  },
  btnCancel: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#FFFFFF',
  },
  btnCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  btnPrimarySave: {
    backgroundColor: THEME.colors.brand,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  btnPrimarySaveText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  lockedTargetBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    gap: 4,
  },
  lockedTargetLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
  },
  lockedTargetValue: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#047857',
  },
  editorHoldBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  editorHoldText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  verifyCheckRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#047857',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    marginTop: 2,
  },
  checkboxBoxChecked: {
    backgroundColor: '#047857',
  },
  verifyCheckTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
  },
  verifyCheckSub: {
    fontSize: 11.5,
    color: '#15803D',
    marginTop: 2,
  },
  fileDropBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 10,
    padding: 16,
    marginBottom: 12,
  },
  fileDropTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  fileSelectedText: {
    fontSize: 12,
    color: '#047857',
    fontWeight: '600',
    marginTop: 8,
  },
  parsePreviewBox: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 8,
    padding: 10,
  },
  parsePreviewTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#15803D',
  },
  parsePreviewWarn: {
    fontSize: 11.5,
    color: '#B45309',
    marginTop: 2,
  },
  moveSubtitle: {
    fontSize: 13,
    color: THEME.colors.ink,
    marginBottom: 12,
  },
  stickySearchWrapper: {
    ...(Platform.OS === 'web'
      ? ({
          position: 'sticky',
          top: 0,
          zIndex: 20,
        } as any)
      : {}),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    gap: 8,
    width: '100%',
  },
  rootSearchCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    width: '100%',
  },
  searchBarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  searchInputWrap: {
    flex: 1,
    minWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: THEME.colors.ink,
    height: '100%',
    minWidth: 0,
  },
  btnSearchAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.colors.brand,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 8,
  },
  btnSearchActionText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  btnClearSearchAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 11,
    height: 40,
    borderRadius: 8,
  },
  btnClearSearchActionText: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '700',
  },
  searchMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
  },
  searchScopeGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  scopePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  scopePillActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
  },
  scopePillActiveGlobal: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  scopePillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  scopePillTextActive: {
    color: '#065F46',
    fontWeight: '700',
  },
  scopePillTextActiveGlobal: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  searchCountBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  searchCountBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
  },
  searchCapNote: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
});
