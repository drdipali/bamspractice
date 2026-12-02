import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Lock,
  Clock,
  Send,
  RefreshCw,
  LogOut,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { backend } from '../../services/backend';

export const SubscriptionLockScreen: React.FC = () => {
  const { currentUser, logOut, setCurrentUser } = useApp();
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const isRequested =
    currentUser?.access_status === 'pending' || currentUser?.access_status === 'requested';
  const savedPaymentNote = currentUser?.payment_note || currentUser?.access_request_note;

  const handleRequestAccess = async () => {
    if (!currentUser) return;
    setSubmitting(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const updated = await backend.requestStudentAccess(currentUser.id, note);
      setCurrentUser(updated);
      const okMsg = 'Request sent to Admin!';
      setStatusMessage(okMsg);
      showToast('success', okMsg);
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to save access request. Please try again.';
      setErrorMessage(errMsg);
      showToast('error', errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (!currentUser) return;
    setRefreshing(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const updated = await backend.refreshUserProfile(currentUser.id);
      setCurrentUser(updated);
      const serverTime = await backend.getServerTime();
      const access = backend.checkStudentAccess(updated, serverTime);
      if (access.hasAccess) {
        const msg = '✓ Your subscription is active! Unlocking practice builder...';
        setStatusMessage(msg);
        showToast('success', msg);
      } else if (updated.access_status === 'pending' || updated.access_status === 'requested') {
        setStatusMessage('Your request is still pending Super Admin approval. Please check back shortly.');
      } else {
        setStatusMessage('Account is locked. Please request access below.');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to refresh status. Please check your internet connection.';
      setErrorMessage(errMsg);
      showToast('error', errMsg);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Floating Toast Alert */}
      {toast ? (
        <View
          style={[
            styles.floatingToast,
            toast.type === 'error' ? styles.floatingToastError : styles.floatingToastSuccess,
          ]}
        >
          {toast.type === 'error' ? (
            <ShieldAlert size={16} color="#FFFFFF" />
          ) : (
            <CheckCircle2 size={16} color="#FFFFFF" />
          )}
          <Text style={styles.floatingToastText}>{toast.text}</Text>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Brand Lock Card */}
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Lock size={36} color="#DC2626" />
          </View>

          <Text style={styles.title}>Account Locked / Subscription Required</Text>
          <Text style={styles.subtitle}>
            Your 24-hour free trial has ended. To continue practicing all 6,950+ AIAPGET Samhita questions, full mock tests, and chapter quizzes, please request an access pass from the Administrator.
          </Text>

          {/* User ID / Phone Badge */}
          <View style={styles.userInfoBadge}>
            <Text style={styles.userEmailText}>{currentUser?.email}</Text>
            {currentUser?.phone ? (
              <Text style={styles.userPhoneText}>• +91 {currentUser.phone}</Text>
            ) : null}
          </View>

          {/* Error Banner (No Silent Failures) */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <ShieldAlert size={16} color="#DC2626" />
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Success / Status Message Banner */}
          {statusMessage ? (
            <View style={styles.statusBanner}>
              <Text style={styles.statusBannerText}>{statusMessage}</Text>
            </View>
          ) : null}

          {/* PENDING APPROVAL VIEW */}
          {isRequested ? (
            <View style={styles.pendingBox}>
              <View style={styles.pendingHeader}>
                <CheckCircle2 size={20} color="#15803D" />
                <Text style={styles.pendingTitle}>Request Sent! Waiting for Admin Approval</Text>
              </View>
              <Text style={styles.pendingDesc}>
                Your access request has been sent to the Super Admin. Once approved, your account will unlock automatically.
              </Text>
              {savedPaymentNote ? (
                <View style={styles.noteReviewBox}>
                  <Text style={styles.noteReviewLabel}>Your Payment Reference / Note:</Text>
                  <Text style={styles.noteReviewText}>{savedPaymentNote}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.btnRefresh}
                onPress={handleRefreshStatus}
                disabled={refreshing}
                activeOpacity={0.8}
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <RefreshCw size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.btnRefreshText}>Refresh Status</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* REQUEST ACCESS FORM VIEW */
            <View style={styles.formSection}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Payment Reference / Note (Optional)</Text>
                <TextInput
                  style={styles.textInput}
                  value={note}
                  onChangeText={setNote}
                  placeholder="e.g. UPI Ref / GPay Transaction ID / Batch Name"
                  placeholderTextColor={THEME.colors.muted}
                />
              </View>

              <TouchableOpacity
                style={[styles.btnRequest, submitting && { opacity: 0.75 }]}
                onPress={handleRequestAccess}
                disabled={submitting}
                activeOpacity={0.8}
              >
                {submitting ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.btnRequestText}>Submitting request...</Text>
                  </View>
                ) : (
                  <>
                    <Send size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.btnRequestText}>📩 Request Access from Admin</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Features Reminder */}
          <View style={styles.featureBox}>
            <View style={styles.featureRow}>
              <Sparkles size={14} color={THEME.colors.brand} />
              <Text style={styles.featureText}>Full access to 6,950+ Classical Samhita Questions</Text>
            </View>
            <View style={styles.featureRow}>
              <Sparkles size={14} color={THEME.colors.brand} />
              <Text style={styles.featureText}>120-Question Timed AIAPGET Mock Simulations</Text>
            </View>
            <View style={styles.featureRow}>
              <Sparkles size={14} color={THEME.colors.brand} />
              <Text style={styles.featureText}>Bilingual English + Hindi Shloka Explanations</Text>
            </View>
          </View>

          {/* Log Out */}
          <TouchableOpacity style={styles.btnLogout} onPress={logOut} activeOpacity={0.7}>
            <LogOut size={15} color="#DC2626" style={{ marginRight: 6 }} />
            <Text style={styles.btnLogoutText}>Log Out / Switch Account</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 480,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13.5,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  userInfoBadge: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginBottom: 16,
    gap: 6,
    maxWidth: '100%',
  },
  floatingToast: {
    position: 'fixed' as any,
    top: 16,
    alignSelf: 'center',
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    maxWidth: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  floatingToastSuccess: {
    backgroundColor: '#15803D',
  },
  floatingToastError: {
    backgroundColor: '#DC2626',
  },
  floatingToastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
    width: '100%',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    color: '#B91C1C',
    fontWeight: '600',
  },
  userEmailText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  userPhoneText: {
    fontSize: 12,
    color: '#6B7280',
  },
  statusBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 14,
    width: '100%',
  },
  statusBannerText: {
    fontSize: 12.5,
    color: '#065F46',
    textAlign: 'center',
    fontWeight: '500',
  },
  formSection: {
    width: '100%',
    marginBottom: 16,
  },
  fieldGroup: {
    marginBottom: 12,
    width: '100%',
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#111827',
  },
  btnRequest: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.brand,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  btnRequestText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  pendingBox: {
    width: '100%',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    alignItems: 'center',
  },
  pendingHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#15803D',
  },
  pendingDesc: {
    fontSize: 12.5,
    color: '#166534',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 12,
  },
  noteReviewBox: {
    backgroundColor: '#DCFCE7',
    borderRadius: 8,
    padding: 10,
    width: '100%',
    marginBottom: 12,
  },
  noteReviewLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#14532D',
    marginBottom: 2,
  },
  noteReviewText: {
    fontSize: 12,
    color: '#166534',
  },
  btnRefresh: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#15803D',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 20,
    width: '100%',
  },
  btnRefreshText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  featureBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featureText: {
    fontSize: 12,
    color: '#475569',
  },
  btnLogout: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  btnLogoutText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '500',
  },
});
