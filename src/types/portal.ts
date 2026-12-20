export type UserRole = 'admin' | 'homeroom' | 'student';

export type NoticeCategory =
  | '일반공지'
  | '입시안내'
  | '수합안내'
  | '학사일정'
  | '학급공지'
  | '부서안내';

export type NoticeStatus = 'published' | 'pending' | 'rejected' | 'archived';

export type SmartboardThemeId =
  | 'clean-white'
  | 'deep-slate'
  | 'classic-chalk'
  | 'warm-ivory';

export interface SmartboardThemeMeta {
  id: SmartboardThemeId;
  name: string;
  description: string;
  previewBg: string;
  previewCard: string;
  previewAccent: string;
  previewText: string;
}

export const SMARTBOARD_THEMES: SmartboardThemeMeta[] = [
  {
    id: 'clean-white',
    name: '클린 화이트',
    description: '기본 깔끔 보드 · 밝은 교실용',
    previewBg: '#F4F6FA',
    previewCard: '#FFFFFF',
    previewAccent: '#1D4ED8',
    previewText: '#0F172A',
  },
  {
    id: 'deep-slate',
    name: '딥 슬레이트',
    description: '어두운 고대비 · 눈 피로 감소',
    previewBg: '#0B1220',
    previewCard: '#141E33',
    previewAccent: '#38BDF8',
    previewText: '#F8FAFC',
  },
  {
    id: 'classic-chalk',
    name: '클래식 칠판',
    description: '차분한 짙은 그린 교실 칠판',
    previewBg: '#112A22',
    previewCard: '#17382D',
    previewAccent: '#FBBF24',
    previewText: '#F4FAF7',
  },
  {
    id: 'warm-ivory',
    name: '웜 아이보리',
    description: '부드러운 종이 톤 · 빛 반사 완화',
    previewBg: '#F7F4EC',
    previewCard: '#FFFDF8',
    previewAccent: '#1E40AF',
    previewText: '#1C1917',
  },
];

export interface GradeDdayConfig {
  title: string;
  date: string;
}

export interface GradeDdaysMap {
  '1': GradeDdayConfig;
  '2': GradeDdayConfig;
  '3': GradeDdayConfig;
}

export interface PortalUser {
  id: number;
  role: UserRole;
  loginId: string;
  name: string;
  grade: number | null;
  classNum: number | null;
  studentNum: number | null;
  department: string;
  isActive: boolean;
  createdAt: string;
}

export interface SchoolSettings {
  schoolName: string;
  academicYear: number;
  semester: string;
  ddayTitle: string;
  ddayDate: string;
  gradeDdays: GradeDdaysMap;
  lunchMenu: string;
  smartboardBanner: string;
  hasDeptCode: boolean;
  hasEnvAdminOverride: boolean;
}

export interface ClassBoardConfig {
  grade: number;
  classNum: number;
  theme: SmartboardThemeId;
  homeroomBanner: string;
  dutyNumbers: string;
  timetableText: string;
  updatedAt: string;
}

export interface BootstrapStatus {
  initialized: boolean;
  schoolName: string;
  academicYear: number;
  semester: string;
  hasEnvAdminOverride: boolean;
  hasDeptCode: boolean;
}

export interface NoticeItem {
  id: number;
  title: string;
  content: string;
  category: NoticeCategory;
  department: string;
  authorName: string;
  authorUserId: number | null;
  targetGrade: number; // 0 = 전체, 1..3 = 특정 학년
  targetClass: number; // 0 = 해당 학년 전체 반, 1..20 = 특정 반
  isPinned: boolean;
  isUrgent: boolean;
  showOnBoard: boolean;
  dueDate: string | null;
  attachmentLabel: string | null;
  attachmentUrl: string | null;
  status: NoticeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SmartboardNoticeItem {
  id: number;
  title: string;
  content: string;
  category: NoticeCategory;
  department: string;
  authorName: string;
  targetGrade: number;
  targetClass: number;
  isPinned: boolean;
  isUrgent: boolean;
  dueDate: string | null;
  attachmentLabel: string | null;
  attachmentUrl: string | null;
  createdAt: string;
}

export interface SmartboardPayload {
  schoolName: string;
  academicYear: number;
  semester: string;
  grade: number;
  classNum: number;
  theme: SmartboardThemeId;
  ddayTitle: string;
  ddayDate: string;
  lunchMenu: string;
  smartboardBanner: string;
  homeroomBanner: string;
  dutyNumbers: string;
  timetableText: string;
  generatedAt: string;
  schoolNotices: SmartboardNoticeItem[];
  classNotices: SmartboardNoticeItem[];
  upcomingDeadlines: SmartboardNoticeItem[];
  notices: SmartboardNoticeItem[];
}

export const NOTICE_CATEGORIES: NoticeCategory[] = [
  '일반공지',
  '부서안내',
  '학급공지',
  '입시안내',
  '수합안내',
  '학사일정',
];

export const SCHOOL_DEPARTMENTS = [
  '교무기획부',
  '진로진학부',
  '학생생활안전부',
  '창의체험부',
  '연구정보부',
  '교육과정부',
  '행정실',
  '학년부',
];

export function formatTargetAudience(grade: number, classNum: number): string {
  if (grade === 0) return '전교생';
  if (classNum === 0) return `${grade}학년 전체`;
  return `${grade}학년 ${classNum}반`;
}

export function formatStudentClassLabel(
  grade: number | null,
  classNum: number | null,
  studentNum: number | null
): string {
  if (!grade || !classNum) return '';
  if (!studentNum) return `${grade}학년 ${classNum}반`;
  return `${grade}학년 ${classNum}반 ${studentNum}번`;
}
