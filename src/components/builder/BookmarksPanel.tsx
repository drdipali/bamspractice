import React, { useState, useMemo } from 'react';
import {
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Bookmark,
  Play,
  Trash2,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Check,
  RotateCcw,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { Chapter, QuizMode } from '../../types';
import { useApp } from '../../context/AppContext';
import { SegmentedControl } from '../common/SegmentedControl';
import { getChapterPath } from '../../constants/syllabusData';

interface ChapterBookmarkGroup {
  chapter: Chapter;
  ids: (string | number)[];
}

export const BookmarksPanel: React.FC = () => {
  const {
    chapters,
    allQuestions,
    bookmarkedIds,
    clearAllBookmarks,
    clearChapterBookmarks,
    startQuiz,
    setPracticeMode,
  } = useApp();

  const [revisionMode, setRevisionMode] = useState<QuizMode>('learning');
  const [showChapterBreakdown, setShowChapterBreakdown] = useState(true);
  const [selectedChapterIds, setSelectedChapterIds] = useState<(string | number)[]>([]);

  const totalCount = bookmarkedIds.length;

  // Group bookmarked questions chapter-wise
  const chapterGroups = useMemo<ChapterBookmarkGroup[]>(() => {
    const map: Record<string, ChapterBookmarkGroup> = {};
    bookmarkedIds.forEach((id) => {
      const q = allQuestions[id];
      if (q) {
        const chKey = q.chapterName || q.ch;
        const ch = chapters.find((c) => c.id === chKey || c.name === chKey || c.id === q.ch) || {
          id: chKey,
          name: q.chapterName || String(q.ch),
          sam: 'Ayurveda',
          sth: 'Syllabus',
          n: q.chapterName || String(q.ch),
          key: String(chKey),
          qs: [],
        };
        if (!map[String(ch.id)]) {
          map[String(ch.id)] = { chapter: ch, ids: [] };
        }
        map[String(ch.id)].ids.push(id);
      }
    });
    return Object.values(map);
  }, [bookmarkedIds, allQuestions, chapters]);

  // Which questions are targeted by current chapter selection filter
  const targetQuestions = useMemo(() => {
    if (selectedChapterIds.length === 0) {
      return bookmarkedIds;
    }
    return bookmarkedIds.filter((id) => {
      const q = allQuestions[id];
      return q && (selectedChapterIds.includes(q.ch) || selectedChapterIds.includes(q.chapterName));
    });
  }, [bookmarkedIds, selectedChapterIds, allQuestions]);

  const toggleChapterFilter = (chId: string | number) => {
    setSelectedChapterIds((prev) =>
      prev.includes(chId) ? prev.filter((id) => id !== chId) : [...prev, chId]
    );
  };

  const handleClearAll = () => {
    if (totalCount === 0) return;
    const msg = `Are you sure you want to clear all ${totalCount} bookmarked question${totalCount > 1 ? 's' : ''}?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(msg)) {
        setSelectedChapterIds([]);
        clearAllBookmarks();
      }
      return;
    }
    Alert.alert(
      'Clear All Revision Bookmarks',
      msg,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => {
            setSelectedChapterIds([]);
            clearAllBookmarks();
          },
        },
      ]
    );
  };

  const handleClearChapter = (group: ChapterBookmarkGroup) => {
    const msg = `Remove ${group.ids.length} bookmark${group.ids.length > 1 ? 's' : ''} from "${getChapterPath(group.chapter)}"?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(msg)) {
        clearChapterBookmarks(group.chapter.id);
        setSelectedChapterIds((prev) =>
          prev.filter((id) => id !== group.chapter.id)
        );
      }
      return;
    }
    Alert.alert(
      'Clear Chapter Bookmarks',
      msg,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            clearChapterBookmarks(group.chapter.id);
            setSelectedChapterIds((prev) =>
              prev.filter((id) => id !== group.chapter.id)
            );
          },
        },
      ]
    );
  };

  const handleStartRevision = (idsToUse?: (string | number)[]) => {
    const ids = idsToUse || targetQuestions;
    if (ids.length === 0) return;
    startQuiz(ids, revisionMode);
  };

  const modeOptions: { value: QuizMode; label: string }[] = [
    { value: 'learning', label: 'Learning' },
    { value: 'test', label: 'Competitive' },
  ];

  return (
    <View style={styles.card}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleContainer}>
          <Bookmark
            size={18}
            color={THEME.colors.accent}
            fill={THEME.colors.accent}
          />
          <Text style={styles.title}>My Bookmarks &amp; Revision</Text>
        </View>
        <View style={[styles.badge, totalCount > 0 && styles.badgeActive]}>
          <Text
            style={[styles.badgeText, totalCount > 0 && styles.badgeTextActive]}
          >
            {totalCount} {totalCount === 1 ? 'MCQ' : 'MCQs'} in{' '}
            {chapterGroups.length}{' '}
            {chapterGroups.length === 1 ? 'Chapter' : 'Chapters'}
          </Text>
        </View>
      </View>

      {totalCount === 0 ? (
        <View style={styles.emptyBox}>
          <View style={styles.emptyIconCircle}>
            <Bookmark size={28} color="#B45309" />
          </View>
          <Text style={styles.emptyTitle}>No Bookmarked Questions Yet</Text>
          <Text style={styles.emptyText}>
            No bookmarked questions yet. Tap the Bookmark icon during any quiz to save tricky questions for revision.
          </Text>
          <TouchableOpacity
            style={styles.emptyActionBtn}
            onPress={() => setPracticeMode('chapter_verified')}
            activeOpacity={0.8}
          >
            <BookOpen size={15} color={THEME.colors.brandInk} />
            <Text style={styles.emptyActionBtnText}>Explore Chapter Practice</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.activeContainer}>
          <Text style={styles.descText}>
            Saved questions are automatically organized by chapter. Practice all
            saved questions or drill down into a single chapter.
          </Text>

          {/* Mode Selector */}
          <View style={styles.modeSection}>
            <Text style={styles.modeLabel}>Revision Mode</Text>
            <SegmentedControl
              options={modeOptions}
              value={revisionMode}
              onChange={(m) => setRevisionMode(m)}
            />
          </View>

          {/* Chapter-wise Breakdown Accordion */}
          <View style={styles.chapterSection}>
            <TouchableOpacity
              style={styles.chapterSectionHeader}
              onPress={() => setShowChapterBreakdown((prev) => !prev)}
              activeOpacity={0.7}
            >
              <View style={styles.chapterSectionTitleRow}>
                {showChapterBreakdown ? (
                  <ChevronDown size={16} color={THEME.colors.ink} />
                ) : (
                  <ChevronRight size={16} color={THEME.colors.ink} />
                )}
                <Text style={styles.chapterSectionTitle}>
                  Chapter-wise Bookmarks ({chapterGroups.length})
                </Text>
              </View>
              {selectedChapterIds.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSelectedChapterIds([])}
                  style={styles.resetFilterBtn}
                >
                  <RotateCcw size={11} color={THEME.colors.brand} />
                  <Text style={styles.resetFilterText}>Select All</Text>
                </TouchableOpacity>
              )}
            </TouchableOpacity>

            {showChapterBreakdown && (
              <View style={styles.chapterList}>
                {chapterGroups.map((group) => {
                  const isFiltered = selectedChapterIds.includes(
                    group.chapter.id
                  );
                  const isSelectActive =
                    selectedChapterIds.length === 0 || isFiltered;

                  return (
                    <View key={group.chapter.id} style={styles.chapterCard}>
                      <TouchableOpacity
                        style={styles.chapterCardLeft}
                        onPress={() => toggleChapterFilter(group.chapter.id)}
                        activeOpacity={0.7}
                      >
                        <View
                          style={[
                            styles.checkboxSmall,
                            isSelectActive && styles.checkboxSmallActive,
                          ]}
                        >
                          {isSelectActive && (
                            <Check size={11} color={THEME.colors.brandInk} />
                          )}
                        </View>
                        <View style={styles.chapterTextCol}>
                          <Text
                            style={styles.chapterPathText}
                            numberOfLines={1}
                          >
                            {getChapterPath(group.chapter)}
                          </Text>
                          <Text style={styles.chapterCountSub}>
                            {group.ids.length}{' '}
                            {group.ids.length === 1 ? 'MCQ' : 'MCQs'} saved
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <View style={styles.chapterCardActions}>
                        <TouchableOpacity
                          style={styles.singleReviseBtn}
                          onPress={() => handleStartRevision(group.ids)}
                          activeOpacity={0.8}
                          accessibilityLabel={`Revise ${group.chapter.n}`}
                        >
                          <Play size={11} color="#16241F" />
                          <Text style={styles.singleReviseText}>
                            Revise ({group.ids.length})
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.chapterDeleteBtn}
                          onPress={() => handleClearChapter(group)}
                          activeOpacity={0.7}
                          accessibilityLabel="Delete chapter bookmarks"
                        >
                          <Trash2 size={13} color={THEME.colors.bad} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Main Action Buttons */}
          <View style={styles.btnRow}>
            <TouchableOpacity
              style={styles.startBtn}
              onPress={() => handleStartRevision()}
              accessibilityLabel="Start revision quiz"
            >
              <Play size={16} color={THEME.colors.brandInk} />
              <Text style={styles.startBtnText}>
                {selectedChapterIds.length > 0
                  ? `Start Revision Quiz (${targetQuestions.length} Selected)`
                  : `Start Revision Quiz (${totalCount})`}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clearBtn}
              onPress={handleClearAll}
              accessibilityLabel="Clear all bookmarks"
            >
              <Trash2 size={16} color={THEME.colors.bad} />
              <Text style={styles.clearBtnText}>Clear All</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    marginBottom: 16,
    width: '100%',
    maxWidth: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: THEME.fonts.serif,
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.radius.pill,
    backgroundColor: THEME.colors.bg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  badgeActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  badgeTextActive: {
    color: '#78350F',
    fontWeight: '700',
  },
  emptyBox: {
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bg,
    gap: 8,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: THEME.colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 400,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.md,
    marginTop: 6,
  },
  emptyActionBtnText: {
    color: THEME.colors.brandInk,
    fontSize: 13,
    fontWeight: '600',
  },
  activeContainer: {
    gap: 12,
  },
  descText: {
    fontSize: 13,
    color: THEME.colors.ink,
    lineHeight: 18,
  },
  modeSection: {
    gap: 6,
  },
  modeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  chapterSection: {
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.bg,
    overflow: 'hidden',
  },
  chapterSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: THEME.colors.soft,
  },
  chapterSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chapterSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  resetFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: THEME.colors.surface,
  },
  resetFilterText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  chapterList: {
    padding: 8,
    gap: 6,
  },
  chapterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.surface,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    gap: 8,
  },
  chapterCardLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkboxSmall: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: THEME.colors.line,
    backgroundColor: THEME.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxSmallActive: {
    backgroundColor: THEME.colors.brand,
    borderColor: THEME.colors.brand,
  },
  chapterTextCol: {
    flex: 1,
  },
  chapterPathText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.ink,
  },
  chapterCountSub: {
    fontSize: 11,
    color: THEME.colors.muted,
    marginTop: 1,
  },
  chapterCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  singleReviseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.colors.accent,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  singleReviseText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#16241F',
  },
  chapterDeleteBtn: {
    padding: 6,
    borderRadius: 4,
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  startBtn: {
    flex: 1,
    minWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.md,
  },
  startBtnText: {
    color: THEME.colors.brandInk,
    fontWeight: '700',
    fontSize: 13,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.bad,
    backgroundColor: 'transparent',
  },
  clearBtnText: {
    color: THEME.colors.bad,
    fontWeight: '600',
    fontSize: 13,
  },
});
