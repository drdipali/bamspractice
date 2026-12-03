import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  BAMS_CLINICAL_SUBJECTS,
  CLASSICAL_SAMHITA_SUBJECTS,
  CUSTOM_TOPIC_VALUE,
  findTaxonomySubject,
  getChapterDropdownOptions,
  getSthanasForSubject,
  isCustomTopicChapterValue,
} from '../../data/syllabusTaxonomy';
import { THEME } from '../../constants/theme';
import { backend } from '../../services/backend';
import { SyllabusTopic } from '../../types';

interface TaxonomyTargetSelectorProps {
  samhita: string;
  sthana: string;
  chapter: string;
  onChangeSamhita: (samhita: string, defaultSthana: string, defaultChapter: string) => void;
  onChangeSthana: (sthana: string, defaultChapter: string) => void;
  onChangeChapter: (chapter: string) => void;
  variant?: 'default' | 'green' | 'stacked';
  samhitaLabel?: string;
  sthanaLabel?: string;
  chapterLabel?: string;
  customTopics?: SyllabusTopic[];
}

export const TaxonomyTargetSelector: React.FC<TaxonomyTargetSelectorProps> = ({
  samhita,
  sthana,
  chapter,
  onChangeSamhita,
  onChangeSthana,
  onChangeChapter,
  variant = 'default',
  samhitaLabel = 'Samhita / Subject',
  sthanaLabel = 'Sthana / Section',
  chapterLabel = 'Chapter / Topic',
  customTopics,
}) => {
  const [loadedTopics, setLoadedTopics] = useState<SyllabusTopic[]>([]);

  useEffect(() => {
    if (customTopics) return;
    let mounted = true;
    backend
      .getSyllabusTopics()
      .then((topics) => {
        if (mounted) setLoadedTopics(topics);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [customTopics]);

  const effectiveTopicsList = customTopics || loadedTopics;
  const resolvedSubject = findTaxonomySubject(samhita);
  const effectiveSamhita = resolvedSubject?.name || samhita;
  const isNonSamhita = resolvedSubject ? !resolvedSubject.isClassicalSamhita : true;
  const sthanas = getSthanasForSubject(effectiveSamhita);
  const effectiveSthana =
    sthanas.find((s) => s.name.toLowerCase() === String(sthana || '').toLowerCase())?.name ||
    sthanas[0]?.name ||
    'General / Full Subject';

  const subjectTopicNames = effectiveTopicsList
    .filter(
      (t) =>
        t.parent_subject.toLowerCase() === effectiveSamhita.toLowerCase() ||
        findTaxonomySubject(t.parent_subject)?.name === effectiveSamhita
    )
    .map((t) => t.topic_name);

  const chapterOptions = getChapterDropdownOptions(
    effectiveSamhita,
    effectiveSthana,
    subjectTopicNames
  );
  const isCustomVal = isCustomTopicChapterValue(
    effectiveSamhita,
    effectiveSthana,
    chapter,
    subjectTopicNames
  );
  const [customMode, setCustomMode] = useState<boolean>(
    chapter === CUSTOM_TOPIC_VALUE || isCustomVal
  );

  useEffect(() => {
    if (chapter === CUSTOM_TOPIC_VALUE || isCustomVal) {
      setCustomMode(true);
    } else if (chapterOptions.includes(chapter)) {
      setCustomMode(false);
    }
  }, [chapter, isCustomVal, effectiveSamhita, effectiveSthana]);

  const usingCustomTopic = customMode || chapter === CUSTOM_TOPIC_VALUE || isCustomVal;
  const selectChapterValue = usingCustomTopic
    ? CUSTOM_TOPIC_VALUE
    : chapter || chapterOptions[0] || 'Chapter 1';

  const borderStyle = variant === 'green' ? '1.5px solid #86EFAC' : '1px solid #CBD5E1';
  const selectHeight = variant === 'stacked' ? 42 : 38;

  const baseSelectStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px',
    borderRadius: 6,
    border: borderStyle,
    backgroundColor: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    outline: 'none',
    cursor: 'pointer',
    height: selectHeight,
  };

  return (
    <View style={variant === 'stacked' ? styles.stackedWrap : styles.rowWrap}>
      {/* 1. Samhita / Subject */}
      <View style={variant === 'stacked' ? styles.stackedCol : styles.col}>
        <Text style={styles.label}>{samhitaLabel}</Text>
        <select
          aria-label="Samhita or Subject"
          value={effectiveSamhita}
          onChange={(e: any) => {
            const nextSamhita = e.target.value;
            const nextSthanas = getSthanasForSubject(nextSamhita);
            const firstSthana = nextSthanas[0]?.name || 'General / Full Subject';
            const nextCustomNames = effectiveTopicsList
              .filter((t) => t.parent_subject.toLowerCase() === nextSamhita.toLowerCase() || findTaxonomySubject(t.parent_subject)?.name === nextSamhita)
              .map((t) => t.topic_name);
            const nextChapters = getChapterDropdownOptions(nextSamhita, firstSthana, nextCustomNames);
            const defaultCh = nextChapters.includes('Chapter 1') ? 'Chapter 1' : nextChapters[0] || 'Chapter 1';
            onChangeSamhita(nextSamhita, firstSthana, defaultCh);
          }}
          style={baseSelectStyle}
        >
          <optgroup label={`Classical Samhitas (${CLASSICAL_SAMHITA_SUBJECTS.length})`}>
            {CLASSICAL_SAMHITA_SUBJECTS.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={`BAMS 1st–4th Year & Clinical Subjects (${BAMS_CLINICAL_SUBJECTS.length})`}>
            {BAMS_CLINICAL_SUBJECTS.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </optgroup>
        </select>
      </View>

      {/* 2. Sthana / Section */}
      <View style={variant === 'stacked' ? styles.stackedCol : styles.col}>
        <Text style={styles.label}>{sthanaLabel}</Text>
        <select
          aria-label="Sthana or Section"
          value={effectiveSthana}
          onChange={(e: any) => {
            const nextSthana = e.target.value;
            const nextChapters = getChapterDropdownOptions(effectiveSamhita, nextSthana, subjectTopicNames);
            const defaultCh = nextChapters.includes('Chapter 1') ? 'Chapter 1' : nextChapters[0] || 'Chapter 1';
            onChangeSthana(nextSthana, defaultCh);
          }}
          style={baseSelectStyle}
        >
          {sthanas.map((sth) => (
            <option key={sth.name} value={sth.name}>
              {isNonSamhita ? sth.name : `${sth.name} (${sth.maxChapters} Chs)`}
            </option>
          ))}
        </select>
      </View>

      {/* 3. Chapter / Custom Topic */}
      <View style={variant === 'stacked' ? styles.stackedCol : styles.col}>
        <Text style={styles.label}>{chapterLabel}</Text>
        <select
          aria-label="Chapter"
          value={selectChapterValue}
          onChange={(e: any) => {
            const val = e.target.value;
            if (val === CUSTOM_TOPIC_VALUE) {
              setCustomMode(true);
              if (!isCustomVal) {
                onChangeChapter('');
              }
            } else {
              setCustomMode(false);
              onChangeChapter(val);
            }
          }}
          style={baseSelectStyle}
        >
          {chapterOptions.map((ch) => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
          <option value={CUSTOM_TOPIC_VALUE}>✏️ Custom Topic Name...</option>
        </select>

        {usingCustomTopic && (
          <TextInput
            style={styles.customTopicInput}
            value={chapter === CUSTOM_TOPIC_VALUE ? '' : chapter}
            onChangeText={(txt) => onChangeChapter(txt)}
            placeholder="Type topic, e.g. Osteology / Asthi Sharir"
            placeholderTextColor={THEME.colors.muted}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    width: '100%',
  },
  stackedWrap: {
    gap: 12,
    width: '100%',
  },
  col: {
    flex: 1,
    minWidth: 180,
    gap: 4,
  },
  stackedCol: {
    width: '100%',
    gap: 4,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 2,
  },
  customTopicInput: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#047857',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '600',
  },
});
