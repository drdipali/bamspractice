import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Clock } from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { backend, isUserAdmin } from '../../services/backend';

export const TrialBanner: React.FC = () => {
  const { currentUser } = useApp();
  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number } | null>(null);

  useEffect(() => {
    if (!currentUser || isUserAdmin(currentUser)) {
      setTimeLeft(null);
      return;
    }

    const updateTimer = async () => {
      const serverTime = await backend.getServerTime();
      const access = backend.checkStudentAccess(currentUser, serverTime);

      if (access.hasAccess && access.status === 'trial' && access.remainingMs > 0) {
        const totalMinutes = Math.floor(access.remainingMs / (1000 * 60));
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        setTimeLeft({ hours, minutes });
      } else {
        setTimeLeft(null);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [currentUser]);

  if (!timeLeft) return null;

  return (
    <View style={styles.banner}>
      <Clock size={14} color="#B45309" style={{ marginRight: 6 }} />
      <Text style={styles.bannerText}>
        Free Trial Active:{' '}
        <Text style={styles.boldTime}>
          {timeLeft.hours}h {timeLeft.minutes}m remaining
        </Text>
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingVertical: 7,
    paddingHorizontal: 16,
  },
  bannerText: {
    fontSize: 12.5,
    color: '#92400E',
    fontWeight: '500',
  },
  boldTime: {
    fontWeight: '700',
    color: '#78350F',
  },
});
