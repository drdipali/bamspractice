import { QuizMode } from './index';

export interface QuizAttemptRecord {
  id: string;
  timestamp: string;
  score: number;
  maxScore: number;
  scorePercent: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  mode: QuizMode;
  chapterCount: number;
}

export interface UserRecord {
  id: string;
  email: string;
  phone?: string;
  name?: string;
  username?: string;
  role?: 'admin' | 'super_admin' | 'question_editor' | 'student';
  createdAt: string;
  lastActive: string;
  quizCount: number;
  quizzes: QuizAttemptRecord[];
  // Subscription & 24h Auto-Lock trial fields
  trial_starts_at?: string;
  trialStartsAt?: string;
  subscription_expires_at?: string | null;
  subscriptionExpiresAt?: string | null;
  access_status?: 'trial' | 'active' | 'pending' | 'requested' | 'locked';
  accessStatus?: 'trial' | 'active' | 'pending' | 'requested' | 'locked';
  access_requested_at?: string | null;
  accessRequestedAt?: string | null;
  payment_note?: string | null;
  paymentNote?: string | null;
  access_request_note?: string | null;
  accessRequestNote?: string | null;
}

export interface StaffAccount {
  id: string;
  name: string;
  username: string;
  passcode: string;
  role: 'super_admin' | 'question_editor';
  is_active: boolean;
  created_at: string;
}
