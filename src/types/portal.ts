export type UserRole = 'admin' | 'homeroom' | 'student';

export type NoticeCategory =
  | '일반공지'
  | '입시안내'
  | '수합안내'
  | '학사일정'
  | '학급공지'
  | '부서안내';

export type NoticeStatus = 'published' | 'pending' | 'rejected' | 'archived';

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
  smartboardBanner: string;
  hasDeptCode: boolean;
  hasEnvAdminOverride: boolean;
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

export interface SmartboardPayload {
  schoolName: string;
  academicYear: number;
  semester: string;
  ddayTitle: string;
  ddayDate: string;
  smartboardBanner: string;
  grade: number;
  classNum: number;
  generatedAt: string;
  notices: Array<{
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
    createdAt: string;
  }>;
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
