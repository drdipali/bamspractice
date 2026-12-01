import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  Target,
  Flame,
  Award,
  RefreshCw,
  BookOpen,
  Layers,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronRight,
} from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { backend } from '../../services/backend';
import { StudentProgressLog } from '../../types';

export const MyGrowthDashboard: React.FC = () => {
  const { currentUser, setPracticeMode } = useApp();
  const { width } = useWindowDimensions();
  const isTablet = width >= 800;

  const [logs, setLogs] = useState<StudentProgressLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [metric, setMetric] = useState<'accuracy' | 'score'>('accuracy');

  const studentIdentifier =
    currentUser?.phone || currentUser?.email || currentUser?.id || 'guest_student';

  const fetchLogs = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const data = await backend.getStudentProgressLogs(studentIdentifier, 100);
      setLogs(data);
    } catch (err) {
      console.warn('Error loading progress logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [studentIdentifier]);

  // Shared accuracy formula across all KPIs, charts, and Recent Sessions:
  // accuracy = correct_count / (correct_count + wrong_count), ignoring skipped/unattempted questions.
  const computeAttemptedAccuracy = (correct?: number, wrong?: number) => {
    const c = correct || 0;
    const w = wrong || 0;
    const attempted = c + w;
    return attempted > 0 ? Math.round((c / attempted) * 100) : 0;
  };

  // 1. Calculate Top KPI Cards
  const { totalQuestions, totalAttempted, overallAccuracy, totalCorrect, totalTests, dailyStreak } =
    useMemo(() => {
      if (!logs || logs.length === 0) {
        return {
          totalQuestions: 0,
          totalAttempted: 0,
          overallAccuracy: 0,
          totalCorrect: 0,
          totalTests: 0,
          dailyStreak: 0,
        };
      }

      let qSum = 0;
      let cSum = 0;
      let wSum = 0;

      logs.forEach((log) => {
        qSum += log.total_questions || 0;
        cSum += log.correct_count || 0;
        wSum += log.wrong_count || 0;
      });

      const attemptedSum = cSum + wSum;
      const accuracy = computeAttemptedAccuracy(cSum, wSum);

      // Calculate Daily Streak
      const activeDates = new Set<string>();
      logs.forEach((log) => {
        if (log.created_at) {
          const d = new Date(log.created_at);
          if (!isNaN(d.getTime())) {
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            activeDates.add(ymd);
          }
        }
      });

      const now = new Date();
      const formatYMD = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      const todayStr = formatYMD(now);
      const yesterday = new Date(now.getTime() - 86400000);
      const yesterdayStr = formatYMD(yesterday);

      let streak = 0;
      let checkDate: Date | null = null;
      if (activeDates.has(todayStr)) {
        checkDate = now;
      } else if (activeDates.has(yesterdayStr)) {
        checkDate = yesterday;
      }

      if (checkDate) {
        while (true) {
          const ymd = formatYMD(checkDate);
          if (activeDates.has(ymd)) {
            streak++;
            checkDate = new Date(checkDate.getTime() - 86400000);
          } else {
            break;
          }
        }
      }

      return {
        totalQuestions: qSum,
        totalAttempted: attemptedSum,
        overallAccuracy: accuracy,
        totalCorrect: cSum,
        totalTests: logs.length,
        dailyStreak: streak,
      };
    }, [logs]);

  // 2. Filter & format data for Growth Line / Area Chart
  const growthChartData = useMemo(() => {
    if (!logs || logs.length === 0) return [];

    const now = Date.now();
    const filtered = logs.filter((log) => {
      if (timeRange === 'all') return true;
      if (!log.created_at) return true;
      const logTime = new Date(log.created_at).getTime();
      const diffDays = (now - logTime) / (1000 * 60 * 60 * 24);
      if (timeRange === '7d') return diffDays <= 7;
      if (timeRange === '30d') return diffDays <= 30;
      return true;
    });

    // Sort chronologically ascending
    const sorted = [...filtered].sort((a, b) => {
      const ta = new Date(a.created_at || 0).getTime();
      const tb = new Date(b.created_at || 0).getTime();
      return ta - tb;
    });

    return sorted.map((log, idx) => {
      const d = new Date(log.created_at || Date.now());
      const formattedDate = d.toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      });
      const correctCount = log.correct_count || 0;
      const wrongCount = log.wrong_count || 0;
      const attemptedCount = correctCount + wrongCount;
      return {
        index: idx + 1,
        date: log.created_at,
        formattedDate,
        accuracy_pct: computeAttemptedAccuracy(correctCount, wrongCount),
        score: log.score || 0,
        mode: log.mode,
        samhita: log.samhita,
        chapter_mapping: log.chapter_mapping,
        total_questions: log.total_questions || 0,
        attempted_count: attemptedCount,
        correct_count: correctCount,
        wrong_count: wrongCount,
      };
    });
  }, [logs, timeRange]);

  // 3. Aggregate data for Samhita-Wise Mastery Bar Chart
  const samhitaMasteryData = useMemo(() => {
    if (!logs || logs.length === 0) return [];

    const samhitaMap: Record<
      string,
      { totalQs: number; correctQs: number; wrongQs: number; scoreSum: number; sessions: number }
    > = {};

    logs.forEach((log) => {
      let rawSam = log.samhita || 'Other';
      if (rawSam.includes('>')) rawSam = rawSam.split('>')[0].trim();
      if (!rawSam || rawSam === 'All') rawSam = 'AIAPGET Mixed';

      if (!samhitaMap[rawSam]) {
        samhitaMap[rawSam] = { totalQs: 0, correctQs: 0, wrongQs: 0, scoreSum: 0, sessions: 0 };
      }
      samhitaMap[rawSam].totalQs += log.total_questions || 0;
      samhitaMap[rawSam].correctQs += log.correct_count || 0;
      samhitaMap[rawSam].wrongQs += log.wrong_count || 0;
      samhitaMap[rawSam].scoreSum += log.score || 0;
      samhitaMap[rawSam].sessions++;
    });

    return Object.entries(samhitaMap)
      .map(([samhita, stats]) => {
        const attemptedQs = stats.correctQs + stats.wrongQs;
        const accuracy = computeAttemptedAccuracy(stats.correctQs, stats.wrongQs);

        let color = '#DC2626'; // < 50% Red
        let tierLabel = 'Needs Focus (<50%)';
        if (accuracy >= 75) {
          color = '#15803D'; // >= 75% Green
          tierLabel = 'Mastered (75%+)';
        } else if (accuracy >= 50) {
          color = '#D97706'; // 50-74% Amber
          tierLabel = 'Moderate (50–74%)';
        }

        return {
          samhita,
          accuracy,
          attemptedQuestions: attemptedQs,
          totalQuestions: stats.totalQs,
          correctCount: stats.correctQs,
          sessions: stats.sessions,
          color,
          tierLabel,
        };
      })
      .sort((a, b) => b.accuracy - a.accuracy);
  }, [logs]);

  // Custom Tooltip for Growth Area Chart
  const renderGrowthTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div
          style={{
            backgroundColor: '#16241F',
            color: '#FFFFFF',
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
            border: '1px solid #2C7D6B',
            maxWidth: '100%',
            whiteSpace: 'normal',
            wordBreak: 'break-word',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: '700', color: '#A7F3D0', marginBottom: 4 }}>
            {data.formattedDate}
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#D1D5DB',
              marginBottom: 6,
              whiteSpace: 'normal',
              wordBreak: 'break-word',
            }}
          >
            {data.chapter_mapping || data.samhita || 'Practice Test'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 2 }}>
            <span style={{ color: '#9CA3AF' }}>Accuracy:</span>
            <span
              style={{
                fontWeight: '700',
                color:
                  data.accuracy_pct >= 75
                    ? '#34D399'
                    : data.accuracy_pct >= 50
                    ? '#FBBF24'
                    : '#F87171',
              }}
            >
              {data.accuracy_pct}%
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 2 }}>
            <span style={{ color: '#9CA3AF' }}>Score:</span>
            <span style={{ fontWeight: '700', color: '#60A5FA' }}>
              {data.score > 0 ? `+${data.score}` : data.score} marks
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 10, color: '#9CA3AF' }}>
            <span>Result:</span>
            <span>
              {data.correct_count}/{data.attempted_count} answered
              {data.attempted_count < data.total_questions ? ` (${data.total_questions} total)` : ''}
            </span>
          </div>
        </div>
      );
    }
    return null;
  };

  // Custom Tooltip for Samhita Mastery Bar Chart
  const renderSamhitaTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div
          style={{
            backgroundColor: '#16241F',
            color: '#FFFFFF',
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
            border: '1px solid #374151',
            maxWidth: '100%',
            whiteSpace: 'normal',
            wordBreak: 'break-word',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: '700', color: '#FFFFFF', marginBottom: 4 }}>
            {data.samhita}
          </div>
          <div style={{ color: data.color, fontWeight: '700', marginBottom: 4 }}>
            {data.accuracy}% Accuracy ({data.tierLabel})
          </div>
          <div style={{ color: '#9CA3AF', fontSize: 11, whiteSpace: 'normal', wordBreak: 'break-word' }}>
            {data.correctCount}/{data.attemptedQuestions} answered
            {data.attemptedQuestions < data.totalQuestions ? ` (${data.totalQuestions} total)` : ''} across {data.sessions} test{data.sessions === 1 ? '' : 's'}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <View style={styles.container}>
      {/* Top Header Card */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.titleWithIcon}>
            <TrendingUp size={22} color={THEME.colors.brand} />
            <Text style={styles.headerTitle}>My Growth Analytics</Text>
          </View>
          <Text style={styles.headerSubtitle}>
            Continuous performance trajectory across classical Samhitas & mock tests.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={() => fetchLogs(true)}
          disabled={refreshing}
          activeOpacity={0.7}
        >
          <RefreshCw size={14} color={THEME.colors.brand} />
          <Text style={styles.refreshBtnText}>
            {refreshing ? 'Syncing...' : 'Refresh'}
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={THEME.colors.brand} />
          <Text style={styles.loadingText}>Fetching your progress logs...</Text>
        </View>
      ) : logs.length === 0 ? (
        /* Empty State */
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Sparkles size={36} color={THEME.colors.brand} />
          </View>
          <Text style={styles.emptyTitle}>Your Growth Journey Starts Here</Text>
          <Text style={styles.emptySubtitle}>
            Complete your first chapter or mock test to unlock your growth graph!
          </Text>

          <View style={styles.emptyActionButtons}>
            <TouchableOpacity
              style={styles.emptyPrimaryBtn}
              onPress={() => setPracticeMode('chapter_verified')}
              activeOpacity={0.8}
            >
              <BookOpen size={16} color="#FFFFFF" />
              <Text style={styles.emptyPrimaryBtnText}>Start Chapter Practice</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.emptySecondaryBtn}
              onPress={() => setPracticeMode('mixed_mock')}
              activeOpacity={0.8}
            >
              <Layers size={16} color={THEME.colors.brand} />
              <Text style={styles.emptySecondaryBtnText}>Take AIAPGET Mock Test</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* Full Analytics Content */
        <View style={styles.dashboardContent}>
          {/* Top 3 KPI Cards */}
          <View style={styles.kpiRow}>
            {/* KPI 1: Questions Practiced */}
            <View style={styles.kpiCard}>
              <View style={styles.kpiHeader}>
                <Text style={styles.kpiLabel}>Total Practiced</Text>
                <View style={[styles.kpiIconBadge, { backgroundColor: '#E0F2FE' }]}>
                  <Target size={16} color="#0284C7" />
                </View>
              </View>
              <Text style={styles.kpiValue}>{totalQuestions.toLocaleString()}</Text>
              <Text style={styles.kpiSub}>Across {totalTests} practice sessions</Text>
            </View>

            {/* KPI 2: Overall Accuracy */}
            <View style={styles.kpiCard}>
              <View style={styles.kpiHeader}>
                <Text style={styles.kpiLabel}>Overall Accuracy</Text>
                <View style={[styles.kpiIconBadge, { backgroundColor: '#ECFDF5' }]}>
                  <Award size={16} color="#059669" />
                </View>
              </View>
              <View style={styles.kpiValueWithPill}>
                <Text style={styles.kpiValue}>{overallAccuracy}%</Text>
                <View
                  style={[
                    styles.accuracyPill,
                    {
                      backgroundColor:
                        overallAccuracy >= 75
                          ? '#DCFCE7'
                          : overallAccuracy >= 50
                          ? '#FEF3C7'
                          : '#FEE2E2',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.accuracyPillText,
                      {
                        color:
                          overallAccuracy >= 75
                            ? '#15803D'
                            : overallAccuracy >= 50
                            ? '#B45309'
                            : '#B91C1C',
                      },
                    ]}
                  >
                    {overallAccuracy >= 75
                      ? 'Mastery'
                      : overallAccuracy >= 50
                      ? 'Moderate'
                      : 'Needs Focus'}
                  </Text>
                </View>
              </View>
              <Text style={styles.kpiSub}>
                {totalCorrect} / {totalAttempted} answered
                {totalAttempted < totalQuestions ? ` (${totalQuestions} total)` : ''}
              </Text>
            </View>

            {/* KPI 3: Daily Streak */}
            <View style={styles.kpiCard}>
              <View style={styles.kpiHeader}>
                <Text style={styles.kpiLabel}>Daily Streak</Text>
                <View style={[styles.kpiIconBadge, { backgroundColor: '#FFF7ED' }]}>
                  <Flame size={16} color="#EA580C" />
                </View>
              </View>
              <Text style={[styles.kpiValue, { color: '#C2410C' }]}>
                {dailyStreak} {dailyStreak === 1 ? 'Day' : 'Days'} 🔥
              </Text>
              <Text style={styles.kpiSub}>
                {dailyStreak > 0 ? 'Active streak maintained' : 'Practice today to begin!'}
              </Text>
            </View>
          </View>

          {/* Section 1: Interactive Growth Line / Area Chart */}
          <View style={styles.chartPanel}>
            <View style={styles.chartPanelHeader}>
              <View>
                <Text style={styles.chartTitle}>Progress & Score Trajectory</Text>
                <Text style={styles.chartSubtitle}>
                  {metric === 'accuracy'
                    ? 'Accuracy percentage trajectory per session'
                    : 'Competitive score marks (+4 / -1)'}
                </Text>
              </View>

              {/* Filter & Metric Toggles */}
              <View style={styles.chartControlsRow}>
                {/* Metric Selector: Accuracy % vs Mock Score */}
                <View style={styles.toggleSegment}>
                  <TouchableOpacity
                    style={[
                      styles.toggleBtn,
                      metric === 'accuracy' && styles.toggleBtnActive,
                    ]}
                    onPress={() => setMetric('accuracy')}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        metric === 'accuracy' && styles.toggleBtnTextActive,
                      ]}
                    >
                      Accuracy %
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.toggleBtn,
                      metric === 'score' && styles.toggleBtnActive,
                    ]}
                    onPress={() => setMetric('score')}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        metric === 'score' && styles.toggleBtnTextActive,
                      ]}
                    >
                      Mock Score
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Range Filter: 7 Days | 30 Days | All Time */}
                <View style={styles.toggleSegment}>
                  <TouchableOpacity
                    style={[
                      styles.toggleBtn,
                      timeRange === '7d' && styles.toggleBtnActive,
                    ]}
                    onPress={() => setTimeRange('7d')}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        timeRange === '7d' && styles.toggleBtnTextActive,
                      ]}
                    >
                      7D
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.toggleBtn,
                      timeRange === '30d' && styles.toggleBtnActive,
                    ]}
                    onPress={() => setTimeRange('30d')}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        timeRange === '30d' && styles.toggleBtnTextActive,
                      ]}
                    >
                      30D
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.toggleBtn,
                      timeRange === 'all' && styles.toggleBtnActive,
                    ]}
                    onPress={() => setTimeRange('all')}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        timeRange === 'all' && styles.toggleBtnTextActive,
                      ]}
                    >
                      All Time
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Recharts Area / Line Chart */}
            <View style={styles.rechartsWrapper}>
              {growthChartData.length === 0 ? (
                <View style={styles.emptyChartBox}>
                  <Text style={styles.emptyChartText}>
                    No tests recorded for the selected time range.
                  </Text>
                </View>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart
                    data={growthChartData}
                    margin={{ top: 10, right: 15, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="accuracyGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1F5A4D" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#1F5A4D" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis
                      dataKey="formattedDate"
                      stroke="#9CA3AF"
                      fontSize={11}
                      tickLine={false}
                    />
                    <YAxis
                      domain={metric === 'accuracy' ? [0, 100] : ['auto', 'auto']}
                      stroke="#9CA3AF"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(v) => (metric === 'accuracy' ? `${v}%` : `${v}`)}
                    />
                    <Tooltip
                      content={renderGrowthTooltip}
                      wrapperStyle={{ maxWidth: '85vw', whiteSpace: 'normal', zIndex: 50 }}
                      allowEscapeViewBox={{ x: false, y: true }}
                    />
                    <Area
                      type="monotone"
                      dataKey={metric === 'accuracy' ? 'accuracy_pct' : 'score'}
                      stroke={metric === 'accuracy' ? '#1F5A4D' : '#2563EB'}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill={`url(#${metric === 'accuracy' ? 'accuracyGrad' : 'scoreGrad'})`}
                      dot={{ r: 3, fill: metric === 'accuracy' ? '#1F5A4D' : '#2563EB' }}
                      activeDot={{ r: 6 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </View>
          </View>

          {/* Section 2: Samhita-Wise Mastery Bar Chart */}
          <View style={styles.chartPanel}>
            <View style={styles.chartPanelHeader}>
              <View style={styles.masteryHeaderTextCol}>
                <Text style={styles.chartTitle}>Classical Samhita Mastery</Text>
                <Text style={styles.chartSubtitle}>Average accuracy % (correct / attempted):</Text>
                <View style={styles.masteryLegendRow}>
                  <View style={styles.masteryLegendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#15803D' }]} />
                    <Text style={styles.masteryLegendText}>≥75% Mastered</Text>
                  </View>
                  <View style={styles.masteryLegendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#D97706' }]} />
                    <Text style={styles.masteryLegendText}>50–74% Moderate</Text>
                  </View>
                  <View style={styles.masteryLegendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#DC2626' }]} />
                    <Text style={styles.masteryLegendText}>&lt;50% Weak Area</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.rechartsWrapper}>
              {samhitaMasteryData.length === 0 ? (
                <View style={styles.emptyChartBox}>
                  <Text style={styles.emptyChartText}>No Samhita practice data available yet.</Text>
                </View>
              ) : (
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(220, samhitaMasteryData.length * 48)}
                >
                  <BarChart
                    layout="vertical"
                    data={samhitaMasteryData}
                    margin={{ top: 10, right: 20, left: isTablet ? 30 : 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      stroke="#9CA3AF"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <YAxis
                      type="category"
                      dataKey="samhita"
                      stroke="#4B5563"
                      fontSize={11}
                      tickLine={false}
                      width={isTablet ? 140 : 100}
                    />
                    <Tooltip
                      content={renderSamhitaTooltip}
                      wrapperStyle={{ maxWidth: '85vw', whiteSpace: 'normal', zIndex: 50 }}
                      allowEscapeViewBox={{ x: false, y: true }}
                    />
                    <Bar dataKey="accuracy" radius={[0, 4, 4, 0]} barSize={18}>
                      {samhitaMasteryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </View>
          </View>

          {/* Section 3: Recent Test Logs List */}
          <View style={styles.chartPanel}>
            <Text style={styles.chartTitle}>Recent Practice Sessions</Text>
            <Text style={styles.chartSubtitle}>
              Last {Math.min(10, logs.length)} sessions recorded on Cloud DB
            </Text>

            <View style={styles.logsList}>
              {logs.slice(0, 10).map((log, index) => {
                const dateStr = log.created_at
                  ? new Date(log.created_at).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Recent';

                const correctCount = log.correct_count || 0;
                const wrongCount = log.wrong_count || 0;
                const attemptedCount = correctCount + wrongCount;
                const totalQs = log.total_questions || 0;
                const accPct = computeAttemptedAccuracy(correctCount, wrongCount);

                const badgeBg =
                  accPct >= 75
                    ? '#DCFCE7'
                    : accPct >= 50
                    ? '#FEF3C7'
                    : '#FEE2E2';
                const badgeColor =
                  accPct >= 75
                    ? '#15803D'
                    : accPct >= 50
                    ? '#B45309'
                    : '#B91C1C';

                return (
                  <View key={log.id || `log_${index}`} style={styles.logRow}>
                    <View style={styles.logLeftCol}>
                      <View style={styles.logModeRow}>
                        <View
                          style={[
                            styles.modeBadge,
                            log.mode === 'mock'
                              ? styles.modeBadgeMock
                              : styles.modeBadgeChapter,
                          ]}
                        >
                          <Text
                            style={[
                              styles.modeBadgeText,
                              log.mode === 'mock'
                                ? styles.modeBadgeTextMock
                                : styles.modeBadgeTextChapter,
                            ]}
                          >
                            {log.mode === 'mock'
                              ? 'Full Mock'
                              : log.mode === 'custom'
                              ? 'Custom Test'
                              : 'Chapter Practice'}
                          </Text>
                        </View>
                        <Text style={styles.logDateText}>{dateStr}</Text>
                      </View>

                      <Text style={styles.logChapterText} numberOfLines={1}>
                        {log.chapter_mapping || log.samhita || 'Practice'}
                      </Text>
                    </View>

                    <View style={styles.logRightCol}>
                      <View style={[styles.accuracyBadge, { backgroundColor: badgeBg }]}>
                        <Text style={[styles.accuracyBadgeText, { color: badgeColor }]}>
                          {accPct}%
                        </Text>
                      </View>
                      <Text style={styles.logScoreText}>
                        {log.score > 0 ? `+${log.score}` : log.score} pts ·{' '}
                        {attemptedCount < totalQs
                          ? `${correctCount}/${attemptedCount} answered (${totalQs} total)`
                          : `${correctCount}/${totalQs} answered`}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    minWidth: 240,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 22,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  headerSubtitle: {
    fontSize: 13,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: THEME.colors.soft,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.brand,
  },
  loadingBox: {
    padding: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: THEME.colors.muted,
  },
  emptyContainer: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    marginVertical: 12,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#E6F4EA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 20,
    fontWeight: '700',
    color: THEME.colors.ink,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    color: THEME.colors.muted,
    textAlign: 'center',
    maxWidth: 420,
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyActionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.md,
  },
  emptyPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  emptySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.colors.soft,
    borderWidth: 1,
    borderColor: THEME.colors.brand,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.md,
  },
  emptySecondaryBtnText: {
    color: THEME.colors.brand,
    fontWeight: '600',
    fontSize: 13,
  },
  dashboardContent: {
    gap: 16,
  },
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  kpiCard: {
    flex: 1,
    minWidth: 150,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  kpiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontFamily: THEME.fonts.serif,
    fontSize: 24,
    fontWeight: '700',
    color: THEME.colors.ink,
    lineHeight: 28,
  },
  kpiValueWithPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accuracyPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  accuracyPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kpiSub: {
    fontSize: 11,
    color: THEME.colors.muted,
    marginTop: 4,
  },
  chartPanel: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    width: '100%',
    maxWidth: '100%',
  },
  chartPanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 12,
    width: '100%',
  },
  masteryHeaderTextCol: {
    width: '100%',
    maxWidth: '100%',
  },
  masteryLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 6,
    marginTop: 6,
    width: '100%',
  },
  masteryLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  masteryLegendText: {
    fontSize: 12,
    color: THEME.colors.muted,
    fontWeight: '500',
  },
  chartTitle: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
  },
  chartSubtitle: {
    fontSize: 12,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  chartControlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  toggleSegment: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.bg,
    borderRadius: THEME.radius.sm,
    padding: 2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  toggleBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  toggleBtnActive: {
    backgroundColor: THEME.colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '500',
    color: THEME.colors.muted,
  },
  toggleBtnTextActive: {
    fontWeight: '700',
    color: THEME.colors.brand,
  },
  rechartsWrapper: {
    width: '100%',
    maxWidth: '100%',
    overflow: 'visible',
  },
  emptyChartBox: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChartText: {
    fontSize: 12,
    color: THEME.colors.muted,
  },
  logsList: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    width: '100%',
  },
  logRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 10,
    width: '100%',
  },
  logLeftCol: {
    flex: 1,
    minWidth: 110,
  },
  logModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 3,
  },
  modeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  modeBadgeChapter: {
    backgroundColor: '#ECFDF5',
  },
  modeBadgeMock: {
    backgroundColor: '#EFF6FF',
  },
  modeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  modeBadgeTextChapter: {
    color: '#047857',
  },
  modeBadgeTextMock: {
    color: '#1D4ED8',
  },
  logDateText: {
    fontSize: 11,
    color: THEME.colors.muted,
  },
  logChapterText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.ink,
  },
  logRightCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '54%',
  },
  accuracyBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    marginBottom: 2,
  },
  accuracyBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  logScoreText: {
    fontSize: 11,
    color: THEME.colors.muted,
    textAlign: 'right',
  },
});
