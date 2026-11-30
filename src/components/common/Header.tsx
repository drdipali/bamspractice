import React from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { LogOut, Shield, User } from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { Language } from '../../types';
import { isUserAdmin } from '../../services/backend';
import { SegmentedControl } from './SegmentedControl';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({
  title = 'Build a practice test',
  subtitle = 'Tick chapters from any Samhita or subject.',
  rightAction,
}) => {
  const { language, setLanguage, currentUser, logOut, navigateToAdmin, view } = useApp();
  const { width } = useWindowDimensions();
  const isMobile = width < 640;

  const langOptions: { value: Language; label: string }[] = [
    { value: 'en', label: 'En' },
    { value: 'hi', label: 'हिन्दी' },
    { value: 'both', label: 'Both' },
  ];

  const isAdmin = isUserAdmin(currentUser);

  const renderUserBadge = (compact = false) => {
    if (!currentUser) return null;
    return (
      <View style={[styles.userBadgeRow, compact && styles.userBadgeRowCompact]}>
        {isAdmin && view !== 'admin' && (
          <TouchableOpacity
            style={[styles.adminBadgeBtn, compact && styles.adminBadgeBtnCompact]}
            onPress={navigateToAdmin}
            activeOpacity={0.7}
            accessibilityLabel="Open Admin Dashboard"
          >
            <Shield size={compact ? 11 : 12} color={THEME.colors.brandInk} />
            <Text style={[styles.adminBadgeBtnText, compact && styles.adminBadgeBtnTextCompact]}>
              {compact ? 'Admin' : 'Admin Panel'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={[styles.userPill, compact && styles.userPillCompact]}>
          <User size={compact ? 11 : 12} color={THEME.colors.muted} />
          <Text style={[styles.userPillText, compact && styles.userPillTextCompact]} numberOfLines={1}>
            {isAdmin ? 'Admin' : (currentUser.phone ? `+91 ${currentUser.phone}` : currentUser.email)}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.logoutBtn, compact && styles.logoutBtnCompact]}
          onPress={logOut}
          activeOpacity={0.7}
          accessibilityLabel="Log Out"
        >
          <LogOut size={compact ? 12 : 13} color={THEME.colors.bad} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={[styles.headerContainer, isMobile && styles.headerContainerMobile]}>
      {isMobile ? (
        <View style={styles.mobileContainer}>
          {/* Row 1: Title & User Info */}
          <View style={styles.mobileRow1}>
            <View style={styles.titleAreaMobile}>
              <Text style={styles.titleMobile} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitleMobile} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>

            {renderUserBadge(true)}
          </View>

          {/* Row 2: En | हिन्दी | Both toggle & Optional Right Action */}
          <View style={styles.mobileRow2}>
            <View style={styles.langAreaMobile}>
              <SegmentedControl
                options={langOptions}
                value={language}
                onChange={setLanguage}
                style={styles.langSegment}
              />
            </View>

            {rightAction ? (
              <View style={styles.rightActionAreaMobile}>{rightAction}</View>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.topRow}>
          <View style={styles.titleArea}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>

          <View style={styles.rightCluster}>
            {renderUserBadge(false)}

            <View style={styles.actionAndLangRow}>
              <View style={styles.langArea}>
                <SegmentedControl
                  options={langOptions}
                  value={language}
                  onChange={setLanguage}
                  style={styles.langSegment}
                />
              </View>

              {rightAction ? (
                <View style={styles.rightActionArea}>{rightAction}</View>
              ) : null}
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: THEME.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
    width: '100%',
    maxWidth: '100%',
  },
  headerContainerMobile: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
  },
  mobileContainer: {
    width: '100%',
    maxWidth: '100%',
    gap: 8,
  },
  mobileRow1: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    maxWidth: '100%',
  },
  titleAreaMobile: {
    flex: 1,
    minWidth: 0,
  },
  titleMobile: {
    fontFamily: THEME.fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.ink,
    letterSpacing: -0.2,
  },
  subtitleMobile: {
    fontSize: 11,
    color: THEME.colors.muted,
    marginTop: 1,
  },
  mobileRow2: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    maxWidth: '100%',
    flexWrap: 'nowrap',
  },
  langAreaMobile: {
    flex: 1,
    minWidth: 135,
    maxWidth: 165,
  },
  rightActionAreaMobile: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    width: '100%',
  },
  titleArea: {
    flex: 1,
    minWidth: 180,
  },
  title: {
    fontFamily: THEME.fonts.serif,
    fontSize: 22,
    fontWeight: '700',
    color: THEME.colors.ink,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.muted,
    marginTop: 2,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  userBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.bg,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  userBadgeRowCompact: {
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  adminBadgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.colors.brand,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: THEME.radius.sm,
  },
  adminBadgeBtnCompact: {
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  adminBadgeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.brandInk,
  },
  adminBadgeBtnTextCompact: {
    fontSize: 10,
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 160,
  },
  userPillCompact: {
    maxWidth: 100,
  },
  userPillText: {
    fontSize: 11,
    color: THEME.colors.ink,
    fontWeight: '500',
  },
  userPillTextCompact: {
    fontSize: 10,
  },
  logoutBtn: {
    padding: 4,
  },
  logoutBtnCompact: {
    padding: 2,
  },
  actionAndLangRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  langArea: {
    minWidth: 150,
  },
  langSegment: {
    width: '100%',
  },
  rightActionArea: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
