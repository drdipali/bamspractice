import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Layers, HelpCircle, Columns } from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { Language, Question } from '../../types';
import {
  extractStatementsFromStem,
  extractARFromStem,
  parseBilingualParts,
} from '../../utils/spreadsheetHelper';

interface QuestionStemProps {
  question: Question;
  language: Language;
}

export const QuestionStem: React.FC<QuestionStemProps> = ({ question, language }) => {
  const enStem = question.stem;
  const hiStem = question.hi?.stem;
  const qType = question.questionType || 'standard';

  const renderBadge = (label: string, bg: string, color: string) => (
    <View style={[styles.typeBadge, { backgroundColor: bg }]}>
      <Layers size={13} color={color} />
      <Text style={[styles.typeBadgeText, { color }]}>{label.toUpperCase()}</Text>
    </View>
  );

  // Assertion / Reason Rendering
  if (qType === 'assertion_reason') {
    let aText = question.assertionText;
    let rText = question.reasonText;
    let effectiveStem = enStem;
    if (question.stem) {
      const extracted = extractARFromStem(question.stem);
      aText = aText || extracted.assertion;
      rText = rText || extracted.reason;
      if (extracted.cleanedStem && (extracted.assertion || extracted.reason)) {
        effectiveStem = extracted.cleanedStem;
      }
    }

    const parsedStem = parseBilingualParts(effectiveStem, hiStem);
    const parsedA = parseBilingualParts(aText || '', question.hi?.assertionText);
    const parsedR = parseBilingualParts(rText || '', question.hi?.reasonText);

    return (
      <View style={styles.container}>
        {renderBadge('Assertion & Reason', '#FEF9C3', '#854D0E')}

        {/* Stem Prompt */}
        {language === 'both' && parsedStem.hi ? (
          <View style={styles.bilingualContainer}>
            <Text style={styles.enStemText}>{parsedStem.en}</Text>
            <View style={styles.divider} />
            <Text style={styles.hiSubStemText}>{parsedStem.hi}</Text>
          </View>
        ) : (
          <Text style={styles.promptText}>
            {language === 'hi' ? parsedStem.hi || parsedStem.en : parsedStem.en}
          </Text>
        )}

        {/* Assertion Box */}
        <View style={styles.assertionCard}>
          <View style={styles.statementBadgeA}>
            <Text style={styles.statementBadgeTextA}>Assertion (A)</Text>
          </View>
          {language === 'both' && parsedA.hi ? (
            <View>
              <Text style={styles.statementContent}>{parsedA.en}</Text>
              <Text style={[styles.statementContent, styles.statementContentHi]}>{parsedA.hi}</Text>
            </View>
          ) : (
            <Text style={styles.statementContent}>
              {(language === 'hi' ? parsedA.hi || parsedA.en : parsedA.en) || 'Assertion statement not specified.'}
            </Text>
          )}
        </View>

        {/* Reason Box */}
        <View style={styles.reasonCard}>
          <View style={styles.statementBadgeR}>
            <Text style={styles.statementBadgeTextR}>Reason (R)</Text>
          </View>
          {language === 'both' && parsedR.hi ? (
            <View>
              <Text style={styles.statementContent}>{parsedR.en}</Text>
              <Text style={[styles.statementContent, styles.statementContentHi]}>{parsedR.hi}</Text>
            </View>
          ) : (
            <Text style={styles.statementContent}>
              {(language === 'hi' ? parsedR.hi || parsedR.en : parsedR.en) || 'Reason statement not specified.'}
            </Text>
          )}
        </View>

        <Text style={styles.subPromptText}>
          {language === 'hi'
            ? 'उपर्युक्त कथनों के आलोक में, नीचे दिए गए विकल्पों में से सबसे उपयुक्त उत्तर चुनें:'
            : language === 'both'
            ? 'In light of the above statements, choose the most appropriate answer from the options below: / उपर्युक्त कथनों के आलोक में, नीचे दिए गए विकल्पों में से सबसे उपयुक्त उत्तर चुनें:'
            : 'In light of the above statements, choose the most appropriate answer from the options below:'}
        </Text>
      </View>
    );
  }

  // Match the Pair Rendering
  if (qType === 'match_the_pair') {
    const pairs = question.matchPairs || [];
    const parsedStem = parseBilingualParts(enStem, hiStem);
    return (
      <View style={styles.container}>
        {renderBadge('Match the Pair', '#DBEAFE', '#1E40AF')}

        {language === 'both' && parsedStem.hi ? (
          <View style={styles.bilingualContainer}>
            <Text style={styles.enStemText}>{parsedStem.en}</Text>
            <View style={styles.divider} />
            <Text style={styles.hiSubStemText}>{parsedStem.hi}</Text>
          </View>
        ) : (
          <Text style={styles.promptText}>
            {language === 'hi' ? parsedStem.hi || parsedStem.en : parsedStem.en}
          </Text>
        )}

        {/* 2-Column Matching Table */}
        <View style={styles.matchTable}>
          <View style={styles.matchTableHeader}>
            <Text style={styles.matchTableColHeader}>List - I (Concepts)</Text>
            <View style={{ width: 24 }} />
            <Text style={styles.matchTableColHeader}>List - II (Correlations)</Text>
          </View>

          {pairs.map((pair, idx) => (
            <View key={idx} style={[styles.matchTableRow, idx % 2 === 1 && styles.matchTableRowAlt]}>
              <View style={styles.matchColLeft}>
                <Text style={styles.matchPairText}>{pair.left}</Text>
              </View>

              <View style={styles.matchArrowBox}>
                <ArrowRight size={14} color={THEME.colors.muted} />
              </View>

              <View style={styles.matchColRight}>
                <Text style={styles.matchPairText}>{pair.right}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.subPromptText}>
          {language === 'hi'
            ? 'नीचे दिए गए विकल्पों में से सही सुमेलन कोड का चयन करें:'
            : language === 'both'
            ? 'Choose the correct matching code from the options given below: / नीचे दिए गए विकल्पों में से सही सुमेलन कोड का चयन करें:'
            : 'Choose the correct matching code from the options given below:'}
        </Text>
      </View>
    );
  }

  // Statement Type Rendering
  if (qType === 'statement_type') {
    let s1 = question.statement1;
    let s2 = question.statement2;
    let effectiveStem = enStem;
    if (question.stem) {
      const extracted = extractStatementsFromStem(question.stem);
      s1 = s1 || extracted.statement1;
      s2 = s2 || extracted.statement2;
      if (extracted.cleanedStem && (extracted.statement1 || extracted.statement2)) {
        effectiveStem = extracted.cleanedStem;
      }
    }

    const parsedStem = parseBilingualParts(effectiveStem, hiStem);
    const parsedS1 = parseBilingualParts(s1 || '', question.hi?.statement1);
    const parsedS2 = parseBilingualParts(s2 || '', question.hi?.statement2);

    return (
      <View style={styles.container}>
        {renderBadge('Statement Type', '#E0E7FF', '#4338CA')}

        {language === 'both' && parsedStem.hi ? (
          <View style={styles.bilingualContainer}>
            <Text style={styles.enStemText}>{parsedStem.en}</Text>
            <View style={styles.divider} />
            <Text style={styles.hiSubStemText}>{parsedStem.hi}</Text>
          </View>
        ) : (
          <Text style={styles.promptText}>
            {language === 'hi' ? parsedStem.hi || parsedStem.en : parsedStem.en}
          </Text>
        )}

        <View style={styles.assertionCard}>
          <View style={[styles.statementBadgeA, { backgroundColor: '#E0E7FF' }]}>
            <Text style={[styles.statementBadgeTextA, { color: '#3730A3' }]}>Statement I</Text>
          </View>
          {language === 'both' && parsedS1.hi ? (
            <View>
              <Text style={styles.statementContent}>{parsedS1.en}</Text>
              <Text style={[styles.statementContent, styles.statementContentHi]}>{parsedS1.hi}</Text>
            </View>
          ) : (
            <Text style={styles.statementContent}>
              {(language === 'hi' ? parsedS1.hi || parsedS1.en : parsedS1.en) || 'Statement I not specified.'}
            </Text>
          )}
        </View>

        <View style={[styles.reasonCard, { borderLeftColor: '#4338CA' }]}>
          <View style={[styles.statementBadgeR, { backgroundColor: '#EEF2FF' }]}>
            <Text style={[styles.statementBadgeTextR, { color: '#4338CA' }]}>Statement II</Text>
          </View>
          {language === 'both' && parsedS2.hi ? (
            <View>
              <Text style={styles.statementContent}>{parsedS2.en}</Text>
              <Text style={[styles.statementContent, styles.statementContentHi]}>{parsedS2.hi}</Text>
            </View>
          ) : (
            <Text style={styles.statementContent}>
              {(language === 'hi' ? parsedS2.hi || parsedS2.en : parsedS2.en) || 'Statement II not specified.'}
            </Text>
          )}
        </View>

        <Text style={styles.subPromptText}>
          {language === 'hi'
            ? 'उपर्युक्त कथनों के आलोक में, सबसे उपयुक्त उत्तर चुनें:'
            : language === 'both'
            ? 'In light of the above statements, choose the most appropriate answer: / उपर्युक्त कथनों के आलोक में, सबसे उपयुक्त उत्तर चुनें:'
            : 'In light of the above statements, choose the most appropriate answer:'}
        </Text>
      </View>
    );
  }

  // Standard MCQ
  const parsed = parseBilingualParts(question.stem, question.hi?.stem);

  if (language === 'hi') {
    return (
      <View style={styles.container}>
        <Text style={styles.hiStemText}>{parsed.hi || parsed.en}</Text>
      </View>
    );
  }

  if (language === 'both' && parsed.hi) {
    return (
      <View style={styles.container}>
        <View style={styles.bilingualContainer}>
          <Text style={styles.enStemText}>{parsed.en}</Text>
          <View style={styles.divider} />
          <Text style={styles.hiSubStemText}>{parsed.hi}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.enStemText}>{parsed.en}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 10,
    gap: 10,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 4,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  promptText: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    color: THEME.colors.ink,
    width: '100%',
    maxWidth: '100%',
  },
  subPromptText: {
    fontSize: 13,
    color: THEME.colors.muted,
    fontStyle: 'italic',
    marginTop: 4,
    width: '100%',
    maxWidth: '100%',
  },
  assertionCard: {
    backgroundColor: '#FFFDF5',
    borderWidth: 1,
    borderColor: '#FEF08A',
    borderLeftWidth: 4,
    borderLeftColor: '#CA8A04',
    borderRadius: 8,
    padding: 12,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  reasonCard: {
    backgroundColor: '#FAFAF9',
    borderWidth: 1,
    borderColor: '#E7E5E4',
    borderLeftWidth: 4,
    borderLeftColor: '#78716C',
    borderRadius: 8,
    padding: 12,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  statementBadgeA: {
    backgroundColor: '#FEF08A',
    alignSelf: 'flex-start',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 4,
    marginBottom: 6,
  },
  statementBadgeTextA: {
    fontSize: 11,
    fontWeight: '700',
    color: '#854D0E',
  },
  statementBadgeR: {
    backgroundColor: '#E7E5E4',
    alignSelf: 'flex-start',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 4,
    marginBottom: 6,
  },
  statementBadgeTextR: {
    fontSize: 11,
    fontWeight: '700',
    color: '#44403C',
  },
  statementContent: {
    fontSize: 15,
    lineHeight: 22,
    color: THEME.colors.ink,
    fontWeight: '500',
    width: '100%',
    maxWidth: '100%',
  },
  statementContentHi: {
    color: '#334155',
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 4,
    width: '100%',
    maxWidth: '100%',
  },
  matchTable: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    overflow: 'hidden',
    width: '100%',
    maxWidth: '100%',
  },
  matchTableHeader: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    width: '100%',
    maxWidth: '100%',
  },
  matchTableColHeader: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  matchTableRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    width: '100%',
    maxWidth: '100%',
  },
  matchTableRowAlt: {
    backgroundColor: '#FFFFFF',
  },
  matchColLeft: {
    flex: 1,
    minWidth: 0,
  },
  matchColRight: {
    flex: 1,
    minWidth: 0,
  },
  matchArrowBox: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchPairText: {
    fontSize: 14,
    color: THEME.colors.ink,
    fontWeight: '500',
    width: '100%',
    maxWidth: '100%',
  },
  enStemText: {
    fontFamily: THEME.fonts.serif,
    fontSize: 18,
    lineHeight: 26,
    color: THEME.colors.ink,
    fontWeight: '600',
    width: '100%',
    maxWidth: '100%',
  },
  hiStemText: {
    fontSize: 17,
    lineHeight: 26,
    color: THEME.colors.ink,
    fontWeight: '500',
    width: '100%',
    maxWidth: '100%',
  },
  bilingualContainer: {
    gap: 8,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.line,
    marginVertical: 4,
    width: '100%',
  },
  hiSubStemText: {
    fontSize: 15,
    lineHeight: 22,
    color: THEME.colors.muted,
    width: '100%',
    maxWidth: '100%',
  },
});
