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
import { AlertCircle, Check, MessageSquareHeart, Star, X } from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { backend } from '../../services/backend';
import { StudentFeedback } from '../../types';
import { Portal } from '../common/Portal';

interface FeedbackModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmitted?: (feedback: StudentFeedback) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs Work',
  2: 'Fair',
  3: 'Helpful',
  4: 'Very Good',
  5: 'Excellent',
};

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  visible,
  onClose,
  onSubmitted,
}) => {
  const { currentUser } = useApp();
  const [rating, setRating] = useState<number>(5);
  const [studentName, setStudentName] = useState<string>('');
  const [collegeOrYear, setCollegeOrYear] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const defaultName =
      currentUser?.name?.trim() ||
      (currentUser?.email ? currentUser.email.split('@')[0] : '') ||
      '';
    setStudentName(defaultName);
    setCollegeOrYear('');
    setRating(5);
    setMessage('');
    setErrorMsg(null);
  }, [visible, currentUser]);

  if (!visible) return null;

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!studentName.trim()) {
      setErrorMsg('Please enter your name.');
      return;
    }
    if (!message.trim()) {
      setErrorMsg('Please write a short feedback message.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await backend.submitStudentFeedback({
        student_name: studentName.trim(),
        college_or_year: collegeOrYear.trim() || undefined,
        rating,
        message: message.trim(),
      });
      if (onSubmitted) onSubmitted(saved);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Portal>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIconBox}>
                <MessageSquareHeart size={18} color="#047857" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title}>Share Your Feedback</Text>
                <Text style={styles.subtitle}>
                  Help us improve Vedabhyas for your AIAPGET prep
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={onClose}
              disabled={submitting}
              accessibilityLabel="Close Feedback Modal"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={20} color={THEME.colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {errorMsg ? (
              <View style={styles.errorBox}>
                <AlertCircle size={15} color="#DC2626" style={{ flexShrink: 0 }} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* 1-5 Star Rating Selector */}
            <View style={styles.fieldGroup}>
              <View style={styles.ratingLabelRow}>
                <Text style={styles.label}>Overall Rating *</Text>
                <Text style={styles.ratingCaption}>
                  {rating}/5 • {RATING_LABELS[rating]}
                </Text>
              </View>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const active = starValue <= rating;
                  return (
                    <TouchableOpacity
                      key={starValue}
                      style={[styles.starBtn, active && styles.starBtnActive]}
                      onPress={() => setRating(starValue)}
                      activeOpacity={0.75}
                      accessibilityLabel={`Rate ${starValue} star${starValue > 1 ? 's' : ''}`}
                    >
                      <Star
                        size={22}
                        color={active ? '#D97706' : '#CBD5E1'}
                        fill={active ? '#F59E0B' : 'transparent'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Student Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Student Name *</Text>
              <TextInput
                style={styles.input}
                value={studentName}
                onChangeText={setStudentName}
                placeholder="Enter your name"
                placeholderTextColor={THEME.colors.muted}
                editable={!submitting}
              />
            </View>

            {/* Optional College / BAMS Year */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>College / BAMS Year (Optional)</Text>
              <TextInput
                style={styles.input}
                value={collegeOrYear}
                onChangeText={setCollegeOrYear}
                placeholder="e.g., Final Year BAMS, Pune"
                placeholderTextColor={THEME.colors.muted}
                editable={!submitting}
              />
            </View>

            {/* Feedback Textarea */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Your Feedback *</Text>
              <TextInput
                style={[styles.input, styles.textarea]}
                value={message}
                onChangeText={setMessage}
                placeholder="How is Vedabhyas helping your AIAPGET prep?"
                placeholderTextColor={THEME.colors.muted}
                multiline
                editable={!submitting}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={submitting}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.65 }]}
              onPress={handleSubmit}
              disabled={submitting}
              activeOpacity={0.8}
              accessibilityLabel="Submit Feedback"
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Check size={15} color="#FFFFFF" strokeWidth={2.5} />
              )}
              <Text style={styles.submitBtnText}>
                {submitting ? 'Submitting...' : 'Submit Feedback'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Portal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100vw' as any,
    height: '100vh' as any,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    zIndex: 99999,
    display: 'flex' as any,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90vh' as any,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 1,
  },
  body: {
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  fieldGroup: {
    marginBottom: 14,
    gap: 6,
  },
  ratingLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  ratingCaption: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  starsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  starBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  starBtnActive: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: THEME.colors.ink,
  },
  textarea: {
    height: 92,
    textAlignVertical: 'top',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    backgroundColor: '#F8FAFC',
  },
  cancelBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#FFFFFF',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
