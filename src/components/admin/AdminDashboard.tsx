import React, { useState, useEffect, useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Shield,
  Search,
  RefreshCw,
  Users,
  Award,
  BookOpen,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  CheckCircle2,
  Calendar,
  Phone,
  X,
  Sparkles,
  Layers,
  Lock,
  Unlock,
  Bell,
  Check,
  UserCheck,
  UserPlus,
  Folder,
  Star,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { UserRecord } from '../../types/auth';
import { backend, isQuestionEditor, isSuperAdmin, isUserAdmin } from '../../services/backend';
import { useApp } from '../../context/AppContext';
import { QuestionManagement } from './QuestionManagement';
import { SyllabusFoldersTab } from './SyllabusFoldersTab';
import { AdminMockBlueprint } from './AdminMockBlueprint';
import { AdminFeedbackTab } from './AdminFeedbackTab';
import { AISettingsModal } from './AISettingsModal';
import { ManageEditorsModal } from './ManageEditorsModal';
import { GeminiService } from '../../services/gemini';

export const AdminDashboard: React.FC = () => {
  const { setView, currentUser, refreshQuestions } = useApp();
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [activeTab, setActiveTab] = useState<'users' | 'cms' | 'folders' | 'blueprint' | 'feedback'>('cms');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [isAISettingsOpen, setIsAISettingsOpen] = useState(false);
  const [isManageEditorsOpen, setIsManageEditorsOpen] = useState(false);
  const [hasAIKey, setHasAIKey] = useState(false);
  const [serverTime, setServerTime] = useState<number>(Date.now());
  const [userFilter, setUserFilter] = useState<'all' | 'pending'>('all');
  const [selectedDurations, setSelectedDurations] = useState<Record<string, number>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [approvalModalUser, setApprovalModalUser] = useState<UserRecord | null>(null);
  const [approvalUpiId, setApprovalUpiId] = useState('');
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  const isEditor = isQuestionEditor(currentUser);
  const isSuper = isSuperAdmin(currentUser);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const checkAIKey = async () => {
    try {
      const key = await GeminiService.getApiKey();
      setHasAIKey(!!key);
    } catch {}
  };

  const loadData = async () => {
    setLoading(true);
    setUsersError(null);
    try {
      const sTime = await backend.getServerTime();
      setServerTime(sTime);
      const [all, pendingRemote] = await Promise.all([
        backend.getAllUsers(),
        !isEditor ? backend.getPendingAccessRequests() : Promise.resolve([]),
      ]);

      // Merge pending requests queried directly from Supabase so none are ever missed
      const byId = new Map<string, UserRecord>();
      all.forEach((u) => byId.set(u.id, u));
      pendingRemote.forEach((p) => {
        const existing = byId.get(p.id);
        byId.set(p.id, existing ? { ...existing, ...p } : p);
      });

      setUsers(Array.from(byId.values()));
    } catch (e: any) {
      const msg = e?.message || 'Failed to load user records from Supabase.';
      console.warn('Failed to load admin users:', e);
      setUsersError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    checkAIKey();
  }, []);

  const isPendingStatus = (u: UserRecord) =>
    u.access_status === 'pending' || u.access_status === 'requested';

  const getRequestedAtMs = (u: UserRecord) =>
    u.access_requested_at ? new Date(u.access_requested_at).getTime() || 0 : 0;

  // Pending access requests sorted newest first
  const pendingUsers = useMemo(() => {
    return users
      .filter(isPendingStatus)
      .sort((a, b) => getRequestedAtMs(b) - getRequestedAtMs(a));
  }, [users]);

  // Filtered users by query & pending tab, always sorting pending requests to the very top
  const filteredUsers = useMemo(() => {
    let list = userFilter === 'pending' ? [...pendingUsers] : [...users];
    if (userFilter !== 'pending') {
      list.sort((a, b) => {
        const aPend = isPendingStatus(a) ? 1 : 0;
        const bPend = isPendingStatus(b) ? 1 : 0;
        if (aPend !== bPend) return bPend - aPend;
        if (aPend && bPend) return getRequestedAtMs(b) - getRequestedAtMs(a);
        return 0;
      });
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.name && u.name.toLowerCase().includes(q)) ||
        (u.phone && u.phone.includes(q)) ||
        (u.payment_note && u.payment_note.toLowerCase().includes(q)) ||
        (u.access_request_note && u.access_request_note.toLowerCase().includes(q))
    );
  }, [users, pendingUsers, userFilter, query]);

  // Open Super Admin Approval Modal (enforcing mandatory UPI ID verification)
  const openApprovalModal = (user: UserRecord) => {
    setApprovalModalUser(user);
    setApprovalUpiId('');
  };

  // Handle granting / extending subscription (1 - 12 months) after UPI verification
  const handleConfirmApproval = async () => {
    if (!approvalModalUser) return;
    const cleanUpi = approvalUpiId.trim();
    if (!cleanUpi) return;

    const months = selectedDurations[approvalModalUser.id] || 1;
    setApprovalSaving(true);
    try {
      const updated = await backend.grantSubscription(approvalModalUser.id, months, cleanUpi);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(`✓ Granted ${months} month(s) subscription to ${updated.email}!`);
      setApprovalModalUser(null);
      setApprovalUpiId('');
    } catch (err: any) {
      alert(`Failed to grant subscription: ${err.message}`);
    } finally {
      setApprovalSaving(false);
    }
  };

  // Handle revoking / locking access
  const handleRevokeAccess = async (userId: string) => {
    const user = users.find((u) => u.id === userId);
    if (!user) return;
    const confirmed = confirm(`Are you sure you want to lock and revoke access for ${user.email}?`);
    if (!confirmed) return;

    try {
      const updated = await backend.revokeAccess(userId);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(`🔒 Access locked for ${updated.email}.`);
    } catch (err: any) {
      alert(`Failed to revoke access: ${err.message}`);
    }
  };

  // High-level analytics metrics
  const metrics = useMemo(() => {
    const totalUsers = users.length;
    let totalQuizzes = 0;
    let totalScoreSum = 0;
    let totalMaxScoreSum = 0;

    users.forEach((u) => {
      totalQuizzes += u.quizCount || 0;
      u.quizzes.forEach((q) => {
        totalScoreSum += q.score;
        totalMaxScoreSum += q.maxScore;
      });
    });

    const avgScorePercent =
      totalMaxScoreSum > 0
        ? Math.round((totalScoreSum / totalMaxScoreSum) * 100)
        : 0;

    return {
      totalUsers,
      totalQuizzes,
      avgScorePercent,
    };
  }, [users]);

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoString;
    }
  };

  const formatTime = (isoString?: string | null) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <View style={styles.container}>
      {/* Admin Header */}
      <View style={[styles.header, isMobile && styles.headerMobile]}>
        <View style={[styles.headerLeft, isMobile && styles.headerLeftMobile]}>
          <View style={styles.shieldBadge}>
            <Shield size={20} color={THEME.colors.brandInk} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, width: '100%' }}>
              <Text style={styles.headerTitle}>BAMS Cloud Admin Console</Text>
              <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#166534' }}>v1.2.3 Online</Text>
              </View>
            </View>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              Logged in as <Text style={{ fontWeight: '700' }}>{currentUser?.email}</Text>
            </Text>
          </View>
        </View>

        <View style={[styles.headerActions, isMobile && styles.headerActionsMobile]}>
          {isSuper && (
            <TouchableOpacity
              style={styles.manageEditorsBtn}
              onPress={() => setIsManageEditorsOpen(true)}
              activeOpacity={0.7}
            >
              <Users size={14} color="#047857" />
              <Text style={styles.manageEditorsBtnText}>👥 Manage Editors</Text>
            </TouchableOpacity>
          )}

          {!isEditor && (
            <TouchableOpacity
              style={styles.aiSettingsBtn}
              onPress={() => setIsAISettingsOpen(true)}
              activeOpacity={0.7}
            >
              <Sparkles size={14} color="#D97706" />
              <Text style={styles.aiSettingsBtnText}>AI Settings</Text>
              {hasAIKey ? (
                <View style={styles.aiKeyDotActive} />
              ) : (
                <View style={styles.aiKeyDotInactive} />
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={loadData}
            activeOpacity={0.7}
          >
            <RefreshCw size={14} color={THEME.colors.brand} />
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.backBtn}
            onPress={async () => {
              if (refreshQuestions) {
                await refreshQuestions(false, true);
              }
              setView('build');
            }}
            activeOpacity={0.7}
          >
            <ArrowLeft size={14} color={THEME.colors.brandInk} />
            <Text style={styles.backBtnText}>Back to App</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Floating Toast Message */}
      {toastMessage && (
        <View style={styles.toastContainer}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}

      {/* Admin Tab Switcher */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.navTabsScroll}
        contentContainerStyle={styles.navTabsBar}
      >
        <TouchableOpacity
          style={[styles.navTab, activeTab === 'cms' && styles.navTabActive]}
          onPress={() => setActiveTab('cms')}
          activeOpacity={0.7}
        >
          <BookOpen size={15} color={activeTab === 'cms' ? THEME.colors.brand : THEME.colors.muted} />
          <Text
            style={[styles.navTabText, activeTab === 'cms' && styles.navTabTextActive]}
            numberOfLines={1}
          >
            Question Management (CMS)
          </Text>
          <View style={styles.tabBadge}>
            <Text style={styles.tabBadgeText} numberOfLines={1}>Cloud DB</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTab, activeTab === 'folders' && styles.navTabActive]}
          onPress={() => setActiveTab('folders')}
          activeOpacity={0.7}
        >
          <Folder size={15} color={activeTab === 'folders' ? THEME.colors.brand : THEME.colors.muted} />
          <Text
            style={[styles.navTabText, activeTab === 'folders' && styles.navTabTextActive]}
            numberOfLines={1}
          >
            📁 Syllabus Folders
          </Text>
          <View style={[styles.tabBadge, { backgroundColor: '#DCFCE7' }]}>
            <Text style={[styles.tabBadgeText, { color: '#166534' }]} numberOfLines={1}>Drive View</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTab, activeTab === 'blueprint' && styles.navTabActive]}
          onPress={() => setActiveTab('blueprint')}
          activeOpacity={0.7}
        >
          <Layers size={15} color={activeTab === 'blueprint' ? THEME.colors.brand : THEME.colors.muted} />
          <Text
            style={[styles.navTabText, activeTab === 'blueprint' && styles.navTabTextActive]}
            numberOfLines={1}
          >
            Mock Blueprint
          </Text>
          <View style={styles.tabBadge}>
            <Text style={styles.tabBadgeText} numberOfLines={1}>120 Qs</Text>
          </View>
        </TouchableOpacity>

        {!isEditor && (
          <TouchableOpacity
            style={[styles.navTab, activeTab === 'users' && styles.navTabActive]}
            onPress={() => setActiveTab('users')}
            activeOpacity={0.7}
          >
            <Users size={15} color={activeTab === 'users' ? THEME.colors.brand : THEME.colors.muted} />
            <Text
              style={[styles.navTabText, activeTab === 'users' && styles.navTabTextActive]}
              numberOfLines={1}
            >
              User Directory &amp; Activity ({users.length})
            </Text>
            {pendingUsers.length > 0 && (
              <View style={styles.pendingTabBadge}>
                <Text style={styles.pendingTabBadgeText} numberOfLines={1}>
                  🔴 {pendingUsers.length} Pending
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {!isEditor && (
          <TouchableOpacity
            style={[styles.navTab, activeTab === 'feedback' && styles.navTabActive]}
            onPress={() => setActiveTab('feedback')}
            activeOpacity={0.7}
          >
            <Star size={15} color={activeTab === 'feedback' ? THEME.colors.brand : THEME.colors.muted} />
            <Text
              style={[styles.navTabText, activeTab === 'feedback' && styles.navTabTextActive]}
              numberOfLines={1}
            >
              ⭐ Feedback &amp; Reviews
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Super Admin Live Pending Access Requests Banner + Sync Error Alert */}
      {!isEditor && (usersError || pendingUsers.length > 0) && (
        <View style={styles.topAlertsWrapper}>
          {usersError ? (
            <View style={styles.usersErrorBanner}>
              <Text style={styles.usersErrorText}>⚠️ {usersError}</Text>
            </View>
          ) : null}

          {pendingUsers.length > 0 && (
            <View style={styles.pendingTopBanner}>
              <View style={styles.pendingTopBannerHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 180 }}>
                  <Bell size={16} color="#B91C1C" />
                  <Text style={styles.pendingTopBannerTitle}>
                    🔔 Pending Access Requests ({pendingUsers.length})
                  </Text>
                </View>

                {activeTab !== 'users' || userFilter !== 'pending' ? (
                  <TouchableOpacity
                    style={styles.pendingTopBannerBtn}
                    onPress={() => {
                      setActiveTab('users');
                      setUserFilter('pending');
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.pendingTopBannerBtnText}>Review & Approve →</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.pendingTopBannerList}>
                {pendingUsers.slice(0, 3).map((pu) => {
                  const refNote = pu.payment_note || pu.access_request_note || 'None provided';
                  const reqTime = pu.access_requested_at
                    ? `${formatDate(pu.access_requested_at)} ${formatTime(pu.access_requested_at)}`
                    : 'Just now';
                  return (
                    <TouchableOpacity
                      key={pu.id}
                      style={styles.pendingTopBannerItem}
                      onPress={() => {
                        setActiveTab('users');
                        setUserFilter('pending');
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.pendingTopItemStudent} numberOfLines={2}>
                        <Text style={{ fontWeight: '700' }}>{pu.name || 'Student'}</Text> ({pu.email}
                        {pu.phone ? ` • +91 ${pu.phone}` : ''})
                      </Text>
                      <Text style={styles.pendingTopItemMeta} numberOfLines={2}>
                        UPI/Ref: <Text style={{ fontWeight: '700' }}>{refNote}</Text> • Requested: {reqTime}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      )}

      <ScrollView style={styles.mainScroll} contentContainerStyle={styles.scrollContent}>
        {activeTab === 'cms' ? (
          <QuestionManagement onOpenAISettings={() => setIsAISettingsOpen(true)} />
        ) : activeTab === 'folders' ? (
          <SyllabusFoldersTab />
        ) : activeTab === 'blueprint' ? (
          <AdminMockBlueprint />
        ) : activeTab === 'feedback' && !isEditor ? (
          <AdminFeedbackTab />
        ) : (
          <>
            {/* Metric Summary Cards */}
            <View style={styles.metricsGrid}>
          <View style={styles.metricCard}>
            <View style={styles.metricIconBox}>
              <Users size={18} color={THEME.colors.brand} />
            </View>
            <Text style={styles.metricNumber}>{metrics.totalUsers}</Text>
            <Text style={styles.metricLabel}>Registered Users</Text>
          </View>

          <View style={styles.metricCard}>
            <View style={styles.metricIconBox}>
              <BookOpen size={18} color={THEME.colors.accent} />
            </View>
            <Text style={styles.metricNumber}>{metrics.totalQuizzes}</Text>
            <Text style={styles.metricLabel}>Total Quizzes Taken</Text>
          </View>

          <View style={styles.metricCard}>
            <View style={styles.metricIconBox}>
              <Award size={18} color={THEME.colors.ok} />
            </View>
            <Text style={styles.metricNumber}>{metrics.avgScorePercent}%</Text>
            <Text style={styles.metricLabel}>Avg. Student Accuracy</Text>
          </View>
        </View>

        {/* Search Bar & Requests Filter */}
        <View style={styles.searchSection}>
          <View style={styles.searchBar}>
            <Search size={18} color={THEME.colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search registered users by email or mobile..."
              placeholderTextColor={THEME.colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')}>
                <X size={16} color={THEME.colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* User Directory Filter Pills */}
          <View style={styles.userFilterRow}>
            <TouchableOpacity
              style={[styles.userFilterPill, userFilter === 'all' && styles.userFilterPillActive]}
              onPress={() => setUserFilter('all')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.userFilterPillText,
                  userFilter === 'all' && styles.userFilterPillTextActive,
                ]}
              >
                All Users ({users.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.userFilterPill,
                userFilter === 'pending' && styles.userFilterPillPendingActive,
                pendingUsers.length > 0 && styles.userFilterPillPendingAlert,
              ]}
              onPress={() => setUserFilter('pending')}
              activeOpacity={0.7}
            >
              <Bell
                size={13}
                color={userFilter === 'pending' || pendingUsers.length > 0 ? '#C2410C' : THEME.colors.muted}
              />
              <Text
                style={[
                  styles.userFilterPillText,
                  (userFilter === 'pending' || pendingUsers.length > 0) && {
                    color: '#C2410C',
                    fontWeight: '700',
                  },
                ]}
              >
                🔔 Pending Requests ({pendingUsers.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Users Table / List */}
        <View style={styles.tableCard}>
          <View style={styles.tableHeaderRow}>
            <Text style={styles.tableTitle}>
              {userFilter === 'pending' ? '🔔 Pending Student Access Requests' : 'All Registered Users'} ({filteredUsers.length})
            </Text>
            <Text style={styles.tableSubtitle}>
              {userFilter === 'pending'
                ? 'Review payment references and grant 1–12 month access passes'
                : 'Cloud database live user synchronization & subscription controls'}
            </Text>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={THEME.colors.brand} />
              <Text style={styles.loadingText}>Fetching cloud user database...</Text>
            </View>
          ) : filteredUsers.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                {userFilter === 'pending'
                  ? 'No pending student access requests. All students are active or in trial!'
                  : `No users found matching "${query}".`}
              </Text>
            </View>
          ) : (
            <View style={styles.userList}>
              {filteredUsers.map((user) => {
                const isExpanded = expandedUserId === user.id;
                const isAdmin = user.email.toLowerCase() === 'admin@bams.com' || user.role === 'admin' || user.role === 'super_admin';
                const isEditorUser = user.role === 'question_editor';
                const isStudent = !isAdmin && !isEditorUser;
                const access = backend.checkStudentAccess(user, serverTime);
                const curMonths = selectedDurations[user.id] || 1;

                return (
                  <View key={user.id} style={styles.userItem}>
                    <View style={styles.userCardContent}>
                      <TouchableOpacity
                        style={styles.userRow}
                        onPress={() =>
                          setExpandedUserId(isExpanded ? null : user.id)
                        }
                        activeOpacity={0.7}
                      >
                        <View style={styles.userMainCol}>
                          <View style={styles.userEmailRow}>
                            <Text style={styles.userEmail}>{user.name ? `${user.name} (${user.email})` : user.email}</Text>
                            {user.phone ? (
                              <View style={styles.phoneTag}>
                                <Phone size={10} color="#1E40AF" />
                                <Text style={styles.phoneTagText}>+91 {user.phone}</Text>
                              </View>
                            ) : null}

                            {/* Role & Subscription Status Badges */}
                            {isAdmin ? (
                              <View style={styles.adminTag}>
                                <Text style={styles.adminTagText}>SUPER ADMIN</Text>
                              </View>
                            ) : isEditorUser ? (
                              <View style={styles.editorTag}>
                                <Text style={styles.editorTagText}>QUESTION EDITOR</Text>
                              </View>
                            ) : (
                              <>
                                {user.subscription_expires_at && access.status === 'active' ? (
                                  <View style={styles.badgeSubActive}>
                                    <Check size={10} color="#15803D" strokeWidth={3} />
                                    <Text style={styles.badgeSubActiveText}>
                                      Active until {formatDate(user.subscription_expires_at)}
                                    </Text>
                                  </View>
                                ) : isPendingStatus(user) ? (
                                  <View style={styles.badgeSubRequested}>
                                    <Bell size={10} color="#B91C1C" />
                                    <Text style={styles.badgeSubRequestedText}>
                                      🔴 Pending Approval
                                    </Text>
                                  </View>
                                ) : access.status === 'trial' ? (
                                  <View style={styles.badgeSubTrial}>
                                    <Clock size={10} color="#B45309" />
                                    <Text style={styles.badgeSubTrialText}>
                                      Trial ({Math.max(1, Math.round(access.remainingMs / 3600000))}h left)
                                    </Text>
                                  </View>
                                ) : (
                                  <View style={styles.badgeSubLocked}>
                                    <Lock size={10} color="#DC2626" />
                                    <Text style={styles.badgeSubLockedText}>
                                      Locked / Expired
                                    </Text>
                                  </View>
                                )}
                              </>
                            )}
                          </View>

                          <View style={styles.userMetaRow}>
                            <View style={styles.metaBadge}>
                              <Calendar size={11} color={THEME.colors.muted} />
                              <Text style={styles.metaText}>
                                Joined: {formatDate(user.createdAt)}
                              </Text>
                            </View>
                            <View style={styles.metaBadge}>
                              <Clock size={11} color={THEME.colors.muted} />
                              <Text style={styles.metaText}>
                                Active: {formatDate(user.lastActive)}
                              </Text>
                            </View>
                          </View>
                        </View>

                        <View style={styles.userRightCol}>
                          <View style={styles.quizCountBadge}>
                            <Text style={styles.quizCountNumber}>
                              {user.quizCount || 0}
                            </Text>
                            <Text style={styles.quizCountLabel}>
                              {user.quizCount === 1 ? 'Quiz' : 'Quizzes'}
                            </Text>
                          </View>

                          {isExpanded ? (
                            <ChevronDown size={18} color={THEME.colors.muted} />
                          ) : (
                            <ChevronRight size={18} color={THEME.colors.muted} />
                          )}
                        </View>
                      </TouchableOpacity>

                      {/* Payment Reference / Request Note Box */}
                      {isPendingStatus(user) || user.payment_note || user.access_request_note ? (
                        <View style={styles.noteCard}>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                            <Bell size={12} color="#C2410C" />
                            <Text style={styles.noteCardLabel}>Payment Reference / UPI Note:</Text>
                            {user.access_requested_at && (
                              <Text style={styles.noteCardTime}>
                                Requested: {formatDate(user.access_requested_at)} {formatTime(user.access_requested_at)}
                              </Text>
                            )}
                          </View>
                          <Text style={styles.noteCardContent}>
                            "{user.payment_note || user.access_request_note || 'None provided'}"
                          </Text>
                        </View>
                      ) : null}

                      {/* 1–12 Month Subscription Controls (For Student Accounts) */}
                      {isStudent && (
                        <View style={styles.subActionRow}>
                          <View style={styles.durationSelector}>
                            <Text style={styles.durationLabel}>Duration:</Text>
                            {[1, 2, 3, 6, 12].map((m) => (
                              <TouchableOpacity
                                key={m}
                                style={[
                                  styles.durationChip,
                                  curMonths === m && styles.durationChipActive,
                                ]}
                                onPress={() => setSelectedDurations((prev) => ({ ...prev, [user.id]: m }))}
                                activeOpacity={0.7}
                              >
                                <Text
                                  style={[
                                    styles.durationChipText,
                                    curMonths === m && styles.durationChipTextActive,
                                  ]}
                                >
                                  {m} Mo
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>

                          <View style={styles.subButtons}>
                            <TouchableOpacity
                              style={styles.btnGrant}
                              onPress={() => openApprovalModal(user)}
                              activeOpacity={0.8}
                            >
                              <Check size={12} color="#FFFFFF" strokeWidth={3} style={{ marginRight: 4 }} />
                              <Text style={styles.btnGrantText}>✓ Grant / Extend</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={styles.btnLock}
                              onPress={() => handleRevokeAccess(user.id)}
                              activeOpacity={0.8}
                            >
                              <Lock size={12} color="#DC2626" style={{ marginRight: 4 }} />
                              <Text style={styles.btnLockText}>🔒 Lock / Revoke</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}

                      {/* Expandable Quiz Attempts History */}
                      {isExpanded && (
                        <View style={styles.expandedSection}>
                          <Text style={styles.historyHeading}>
                            Recent Quiz Scores &amp; Activity:
                          </Text>
                          {user.quizzes.length === 0 ? (
                            <Text style={styles.noQuizzesText}>
                              No quizzes completed yet.
                            </Text>
                          ) : (
                            <View style={styles.historyList}>
                              {user.quizzes.map((q) => (
                                <View key={q.id} style={styles.historyRow}>
                                  <View style={styles.historyLeft}>
                                    <CheckCircle2
                                      size={14}
                                      color={THEME.colors.ok}
                                    />
                                    <Text style={styles.historyDate}>
                                      {formatDate(q.timestamp)} {formatTime(q.timestamp)}
                                    </Text>
                                    <View style={styles.modeTag}>
                                      <Text style={styles.modeTagText}>
                                        {q.mode.toUpperCase()}
                                      </Text>
                                    </View>
                                  </View>

                                  <View style={styles.historyScoreBox}>
                                    <Text style={styles.historyScoreText}>
                                      Score: {q.score} / {q.maxScore} ({q.scorePercent}%)
                                    </Text>
                                    <Text style={styles.historyDetailText}>
                                      +{q.correct} / -{q.incorrect} / {q.unattempted} blank
                                    </Text>
                                  </View>
                                </View>
                              ))}
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
          </>
        )}
      </ScrollView>

      <AISettingsModal
        isOpen={isAISettingsOpen}
        onClose={() => {
          setIsAISettingsOpen(false);
          checkAIKey();
        }}
        onKeySaved={checkAIKey}
      />

      <ManageEditorsModal
        isOpen={isManageEditorsOpen}
        onClose={() => {
          setIsManageEditorsOpen(false);
          loadData();
        }}
      />

      {/* Super Admin Subscription Approval Modal with Mandatory UPI ID Guardrail */}
      <Modal
        visible={!!approvalModalUser}
        transparent
        animationType="fade"
        onRequestClose={() => !approvalSaving && setApprovalModalUser(null)}
      >
        <View style={styles.approvalBackdrop}>
          <View style={styles.approvalCard}>
            <View style={styles.approvalHeader}>
              <Text style={styles.approvalTitle}>Approve Subscription Access</Text>
              <TouchableOpacity
                onPress={() => !approvalSaving && setApprovalModalUser(null)}
                style={styles.approvalCloseBtn}
                accessibilityLabel="Close Approval Modal"
              >
                <X size={18} color={THEME.colors.muted} />
              </TouchableOpacity>
            </View>

            {approvalModalUser && (
              <View style={styles.approvalBody}>
                <View style={styles.approvalSummaryBox}>
                  <Text style={styles.approvalSummaryText}>
                    Student: <Text style={{ fontWeight: '700' }}>{approvalModalUser.email}</Text>
                    {approvalModalUser.phone ? ` (+91 ${approvalModalUser.phone})` : ''}
                  </Text>
                  <Text style={styles.approvalSummaryText}>
                    Duration:{' '}
                    <Text style={{ fontWeight: '700', color: THEME.colors.brand }}>
                      {selectedDurations[approvalModalUser.id] || 1} Month(s)
                    </Text>
                  </Text>
                  {(approvalModalUser.payment_note || approvalModalUser.access_request_note) ? (
                    <Text style={styles.approvalStudentNote}>
                      Student Note: "{approvalModalUser.payment_note || approvalModalUser.access_request_note}"
                    </Text>
                  ) : null}
                </View>

                <View style={styles.approvalField}>
                  <Text style={styles.approvalFieldLabel}>
                    Verified UPI ID / Transaction Reference *
                  </Text>
                  <TextInput
                    style={styles.approvalInput}
                    value={approvalUpiId}
                    onChangeText={setApprovalUpiId}
                    placeholder="Enter verified UPI ID or UTR number"
                    placeholderTextColor={THEME.colors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {!approvalUpiId.trim() && (
                    <Text style={styles.approvalHint}>
                      Please enter a verified UPI ID or UTR reference before confirming access.
                    </Text>
                  )}
                </View>

                <View style={styles.approvalActions}>
                  <TouchableOpacity
                    style={styles.approvalCancelBtn}
                    onPress={() => setApprovalModalUser(null)}
                    disabled={approvalSaving}
                  >
                    <Text style={styles.approvalCancelText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.approvalConfirmBtn,
                      (!approvalUpiId.trim() || approvalSaving) && styles.approvalConfirmBtnDisabled,
                    ]}
                    onPress={handleConfirmApproval}
                    disabled={!approvalUpiId.trim() || approvalSaving}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !approvalUpiId.trim() || approvalSaving }}
                  >
                    {approvalSaving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.approvalConfirmText}>Confirm &amp; Activate</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  header: {
    backgroundColor: THEME.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    width: '100%',
    maxWidth: '100%',
  },
  headerMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 240,
  },
  headerLeftMobile: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    width: '100%',
    minWidth: 0,
  },
  shieldBadge: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: THEME.colors.brand,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  headerTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
    flexShrink: 1,
  },
  headerSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    maxWidth: '100%',
  },
  headerActionsMobile: {
    width: '100%',
  },
  aiSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  aiSettingsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  aiKeyDotActive: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#15803D',
  },
  aiKeyDotInactive: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#D97706',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: THEME.colors.surface,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: THEME.radius.sm,
    backgroundColor: THEME.colors.brand,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.brandInk,
  },
  navTabsScroll: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    width: '100%',
    maxWidth: '100%',
  },
  navTabsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    paddingHorizontal: 14,
    gap: 8,
  },
  navTab: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  navTabActive: {
    borderBottomColor: THEME.colors.brand,
  },
  navTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  navTabTextActive: {
    color: THEME.colors.brand,
    fontWeight: '700',
  },
  tabBadge: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
    flexShrink: 0,
  },
  tabBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
  },
  mainScroll: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
  },
  scrollContent: {
    padding: 12,
    maxWidth: 1000,
    width: '100%',
    minWidth: 0,
    alignSelf: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    flexWrap: 'wrap',
  },
  metricCard: {
    flex: 1,
    minWidth: 140,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  metricIconBox: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: THEME.colors.soft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  metricNumber: {
    fontFamily: THEME.fonts.serif,
    fontSize: 22,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  metricLabel: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  searchSection: {
    marginBottom: 16,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: THEME.colors.ink,
  },
  tableCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    overflow: 'hidden',
  },
  tableHeaderRow: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: THEME.colors.soft,
  },
  tableTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  tableSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  loadingBox: {
    padding: 40,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: THEME.colors.muted,
  },
  emptyBox: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: THEME.colors.muted,
  },
  userList: {
    width: '100%',
  },
  userItem: {
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
  },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  userMainCol: {
    flex: 1,
    gap: 4,
  },
  userEmailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  userEmail: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.ink,
  },
  phoneTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  phoneTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1E40AF',
  },
  adminTag: {
    backgroundColor: THEME.colors.brand,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  adminTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: THEME.colors.brandInk,
    letterSpacing: 0.5,
  },
  userMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 11,
    color: THEME.colors.muted,
  },
  userRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  quizCountBadge: {
    alignItems: 'center',
    backgroundColor: THEME.colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: THEME.radius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  quizCountNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  quizCountLabel: {
    fontSize: 9,
    color: THEME.colors.muted,
    textTransform: 'uppercase',
  },
  expandedSection: {
    backgroundColor: THEME.colors.bg,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    gap: 8,
  },
  historyHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  noQuizzesText: {
    fontSize: 12,
    color: THEME.colors.muted,
    fontStyle: 'italic',
  },
  historyList: {
    gap: 6,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: THEME.colors.surface,
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  historyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  historyDate: {
    fontSize: 11,
    color: THEME.colors.ink,
  },
  modeTag: {
    backgroundColor: THEME.colors.soft,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  modeTagText: {
    fontSize: 9,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  historyScoreBox: {
    alignItems: 'flex-end',
  },
  historyScoreText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  historyDetailText: {
    fontSize: 10,
    color: THEME.colors.muted,
  },
  manageEditorsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: THEME.radius.md,
  },
  manageEditorsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#047857',
  },
  toastContainer: {
    backgroundColor: '#065F46',
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  pendingTabBadge: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#B91C1C',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
    marginLeft: 4,
  },
  pendingTabBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  topAlertsWrapper: {
    width: '100%',
    maxWidth: 1000,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
  },
  usersErrorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    width: '100%',
  },
  usersErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  pendingTopBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    borderRadius: 10,
    padding: 12,
    width: '100%',
    gap: 8,
  },
  pendingTopBannerHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pendingTopBannerTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#991B1B',
    flexShrink: 1,
  },
  pendingTopBannerBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  pendingTopBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  pendingTopBannerList: {
    gap: 6,
  },
  pendingTopBannerItem: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    gap: 2,
  },
  pendingTopItemStudent: {
    fontSize: 12,
    color: '#111827',
  },
  pendingTopItemMeta: {
    fontSize: 11.5,
    color: '#9A3412',
  },
  userFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  userFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  userFilterPillActive: {
    backgroundColor: THEME.colors.brand,
    borderColor: THEME.colors.brand,
  },
  userFilterPillPendingActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#F87171',
  },
  userFilterPillPendingAlert: {
    borderColor: '#FCA5A5',
  },
  userFilterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.ink,
  },
  userFilterPillTextActive: {
    color: '#FFFFFF',
  },
  userCardContent: {
    width: '100%',
  },
  editorTag: {
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  editorTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.5,
  },
  badgeSubActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeSubActiveText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#15803D',
  },
  badgeSubRequested: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeSubRequestedText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#C2410C',
  },
  badgeSubTrial: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeSubTrialText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  badgeSubLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeSubLockedText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  noteCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    padding: 10,
    marginHorizontal: 12,
    marginBottom: 10,
  },
  noteCardLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  noteCardTime: {
    fontSize: 10.5,
    color: '#B45309',
  },
  noteCardContent: {
    fontSize: 12.5,
    color: '#78350F',
    fontWeight: '500',
  },
  subActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  durationSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  durationLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
    marginRight: 2,
  },
  durationChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  durationChipActive: {
    backgroundColor: THEME.colors.brand,
    borderColor: THEME.colors.brand,
  },
  durationChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  durationChipTextActive: {
    color: '#FFFFFF',
  },
  subButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  btnGrant: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#15803D',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnGrantText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnLock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnLockText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  approvalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  approvalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 10,
  },
  approvalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    backgroundColor: THEME.colors.soft,
  },
  approvalTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  approvalCloseBtn: {
    padding: 4,
  },
  approvalBody: {
    padding: 16,
    gap: 14,
  },
  approvalSummaryBox: {
    backgroundColor: THEME.colors.bg,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 12,
    gap: 4,
  },
  approvalSummaryText: {
    fontSize: 13,
    color: THEME.colors.ink,
  },
  approvalStudentNote: {
    fontSize: 12,
    color: '#9A3412',
    fontStyle: 'italic',
    marginTop: 2,
  },
  approvalField: {
    gap: 6,
  },
  approvalFieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  approvalInput: {
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: THEME.colors.bg,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: THEME.colors.ink,
  },
  approvalHint: {
    fontSize: 11.5,
    color: '#B45309',
  },
  approvalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  approvalCancelBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  approvalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.muted,
  },
  approvalConfirmBtn: {
    backgroundColor: '#15803D',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.md,
    minWidth: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approvalConfirmBtnDisabled: {
    opacity: 0.45,
  },
  approvalConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
