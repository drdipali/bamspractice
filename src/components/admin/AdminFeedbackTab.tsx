import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { backend } from '../../services/backend';
import { StudentFeedback } from '../../types';

export const AdminFeedbackTab: React.FC = () => {
  const [feedbackList, setFeedbackList] = useState<StudentFeedback[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const loadFeedback = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await backend.getAllStudentFeedback();
      setFeedbackList(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load student feedback from Cloud DB.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeedback();
  }, []);

  const handleToggleShowOnLogin = async (item: StudentFeedback) => {
    const nextValue = !item.show_on_login;
    setTogglingId(item.id);
    setErrorMsg(null);
    try {
      const updated = await backend.toggleFeedbackShowOnLogin(item.id, nextValue);
      setFeedbackList((prev) => prev.map((f) => (f.id === item.id ? updated : f)));
      showToast(
        nextValue
          ? 'Approved: Testimonial is now visible on the Login Page.'
          : 'Hidden from Login Page.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update testimonial visibility.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (item: StudentFeedback) => {
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm(`Delete feedback from "${item.student_name}" permanently?`)
        : true;
    if (!confirmed) return;

    setDeletingId(item.id);
    setErrorMsg(null);
    try {
      await backend.deleteStudentFeedback(item.id);
      setFeedbackList((prev) => prev.filter((f) => f.id !== item.id));
      showToast('Feedback deleted.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete feedback.');
    } finally {
      setDeletingId(null);
    }
  };

  const formatDateTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const approvedCount = feedbackList.filter((f) => f.show_on_login).length;

  return (
    <View style={styles.container}>
      {toastMsg ? (
        <View style={styles.toast}>
          <CheckCircle2 size={15} color="#FFFFFF" />
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <AlertCircle size={16} color="#B91C1C" style={{ flexShrink: 0 }} />
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity onPress={() => setErrorMsg(null)}>
            <X size={15} color="#B91C1C" />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Top Header Card */}
      <View style={styles.headerCard}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text style={styles.headerTitle}>⭐ Student Feedback &amp; Reviews</Text>
          <Text style={styles.headerSub}>
            {feedbackList.length} total submission(s) • {approvedCount} approved to appear on the Login Page
          </Text>
        </View>

        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={loadFeedback}
          disabled={loading}
          activeOpacity={0.75}
        >
          {loading ? (
            <ActivityIndicator size="small" color={THEME.colors.brand} />
          ) : (
            <RefreshCw size={14} color={THEME.colors.brand} />
          )}
          <Text style={styles.refreshBtnText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {loading && feedbackList.length === 0 ? (
        <View style={styles.emptyBox}>
          <ActivityIndicator size="large" color={THEME.colors.brand} />
          <Text style={styles.emptyText}>Loading student feedback...</Text>
        </View>
      ) : feedbackList.length === 0 ? (
        <View style={styles.emptyBox}>
          <MessageSquare size={32} color={THEME.colors.muted} />
          <Text style={styles.emptyTitle}>No Student Feedback Yet</Text>
          <Text style={styles.emptyText}>
            Reviews submitted by students via the 💬 Feedback button will appear here for approval.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {feedbackList.map((item) => {
            const isToggling = togglingId === item.id;
            const isDeleting = deletingId === item.id;

            return (
              <View
                key={item.id}
                style={[styles.card, item.show_on_login && styles.cardApproved]}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.identityCluster}>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          size={14}
                          color={s <= item.rating ? '#D97706' : '#CBD5E1'}
                          fill={s <= item.rating ? '#F59E0B' : 'transparent'}
                        />
                      ))}
                    </View>
                    <Text style={styles.studentName}>{item.student_name}</Text>
                    {item.college_or_year ? (
                      <View style={styles.collegePill}>
                        <Text style={styles.collegePillText}>{item.college_or_year}</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.dateText}>{formatDateTime(item.created_at)}</Text>
                </View>

                <Text style={styles.messageText}>&ldquo;{item.message}&rdquo;</Text>

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.toggleRow}
                    onPress={() => handleToggleShowOnLogin(item)}
                    disabled={isToggling || isDeleting}
                    activeOpacity={0.8}
                    accessibilityLabel={`Show on Login Page for ${item.student_name}`}
                  >
                    {isToggling ? (
                      <ActivityIndicator size="small" color="#047857" />
                    ) : (
                      <Switch
                        value={Boolean(item.show_on_login)}
                        onValueChange={() => handleToggleShowOnLogin(item)}
                        disabled={isToggling || isDeleting}
                        trackColor={{ false: '#CBD5E1', true: '#6EE7B7' }}
                        thumbColor={item.show_on_login ? '#059669' : '#FFFFFF'}
                      />
                    )}
                    <Text
                      style={[
                        styles.toggleLabel,
                        item.show_on_login && styles.toggleLabelActive,
                      ]}
                    >
                      Show on Login Page
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.deleteBtn, isDeleting && { opacity: 0.6 }]}
                    onPress={() => handleDelete(item)}
                    disabled={isDeleting || isToggling}
                    activeOpacity={0.75}
                    accessibilityLabel={`Delete feedback from ${item.student_name}`}
                  >
                    {isDeleting ? (
                      <ActivityIndicator size="small" color="#DC2626" />
                    ) : (
                      <>
                        <Trash2 size={13} color="#DC2626" />
                        <Text style={styles.deleteBtnText}>Delete</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: '100%',
    gap: 12,
    paddingBottom: 32,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#065F46',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  toastText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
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
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#B91C1C',
  },
  headerCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 14,
  },
  headerTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  headerSub: {
    fontSize: 12.5,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: '#F8FAFC',
  },
  refreshBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  emptyText: {
    fontSize: 13,
    color: THEME.colors.muted,
    textAlign: 'center',
    maxWidth: 400,
  },
  list: {
    gap: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 14,
    gap: 10,
  },
  cardApproved: {
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
  },
  cardTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  identityCluster: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 180,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  collegePill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  collegePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1E40AF',
  },
  dateText: {
    fontSize: 11.5,
    color: THEME.colors.muted,
  },
  messageText: {
    fontSize: 13.5,
    color: THEME.colors.ink,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(15, 23, 42, 0.08)',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  toggleLabelActive: {
    color: '#047857',
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
});
