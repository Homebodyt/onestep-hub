import { and, desc, eq } from 'drizzle-orm';
import { generateRandomSecret, hashSecret } from '../../server/security.ts';
import type {
  ClassBoardConfig,
  GradeDdaysMap,
  NoticeCategory,
  NoticeItem,
  NoticeStatus,
  PortalUser,
  SchoolSettings,
  SmartboardThemeId,
  UserRole,
} from '../types/portal.ts';
import { SMARTBOARD_THEMES } from '../types/portal.ts';
import { db } from './index.ts';
import {
  classBoards,
  notices,
  schoolSettings,
  users,
  type DbClassBoard,
  type DbNotice,
  type DbSchoolSettings,
  type DbUser,
} from './schema.ts';

const VALID_BOARD_THEMES = new Set<SmartboardThemeId>(
  SMARTBOARD_THEMES.map((t) => t.id)
);

function formatTs(d: Date): string {
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function wrapDbError(context: string, error: unknown): Error {
  console.error(`[DB] ${context}:`, error);
  return new Error(
    '데이터베이스 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    { cause: error }
  );
}

export function defaultGradeDdays(
  fallbackTitle = '1학기 중간고사',
  fallbackDate = '2026-04-28'
): GradeDdaysMap {
  return {
    '1': { title: fallbackTitle, date: fallbackDate },
    '2': { title: fallbackTitle, date: fallbackDate },
    '3': { title: '2027학년도 대학수학능력시험', date: '2026-11-19' },
  };
}

export function mapDbUser(row: DbUser): PortalUser {
  return {
    id: row.id,
    role: row.role as UserRole,
    loginId: row.loginId,
    name: row.name,
    grade: row.grade,
    classNum: row.classNum,
    studentNum: row.studentNum,
    department: row.department,
    isActive: row.isActive,
    createdAt: formatTs(row.createdAt),
  };
}

export function mapDbSettings(row: DbSchoolSettings): SchoolSettings {
  const envAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const envDept = Boolean(process.env.DEPT_SUBMIT_CODE?.trim());
  const gd = row.gradeDdays ?? defaultGradeDdays();
  return {
    schoolName: row.schoolName,
    academicYear: row.academicYear,
    semester: row.semester,
    ddayTitle: row.ddayTitle,
    ddayDate: row.ddayDate,
    gradeDdays: {
      '1': gd['1'] ?? defaultGradeDdays()['1'],
      '2': gd['2'] ?? defaultGradeDdays()['2'],
      '3': gd['3'] ?? defaultGradeDdays()['3'],
    },
    lunchMenu: row.lunchMenu,
    smartboardBanner: row.smartboardBanner,
    hasDeptCode: envDept || Boolean(row.deptCodeHash),
    hasEnvAdminOverride: envAdmin,
  };
}

export function mapDbClassBoard(row: DbClassBoard): ClassBoardConfig {
  return {
    grade: row.grade,
    classNum: row.classNum,
    theme: VALID_BOARD_THEMES.has(row.theme as SmartboardThemeId)
      ? (row.theme as SmartboardThemeId)
      : 'clean-white',
    homeroomBanner: row.homeroomBanner,
    dutyNumbers: row.dutyNumbers,
    timetableText: row.timetableText,
    updatedAt: formatTs(row.updatedAt),
  };
}

export function defaultClassBoardConfig(
  grade: number,
  classNum: number
): ClassBoardConfig {
  return {
    grade,
    classNum,
    theme: 'clean-white',
    homeroomBanner: '',
    dutyNumbers: '',
    timetableText: '',
    updatedAt: formatTs(new Date()),
  };
}

export function mapDbNotice(row: DbNotice): NoticeItem {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category as NoticeCategory,
    department: row.department,
    authorName: row.authorName,
    authorUserId: row.authorUserId,
    targetGrade: row.targetGrade,
    targetClass: row.targetClass,
    isPinned: row.isPinned,
    isUrgent: row.isUrgent,
    showOnBoard: row.showOnBoard,
    dueDate: row.dueDate,
    attachmentLabel: row.attachmentLabel,
    attachmentUrl: row.attachmentUrl,
    status: row.status as NoticeStatus,
    createdAt: formatTs(row.createdAt),
    updatedAt: formatTs(row.updatedAt),
  };
}

export async function ensureSchoolSettings(): Promise<DbSchoolSettings> {
  try {
    const existing = await db
      .select()
      .from(schoolSettings)
      .where(eq(schoolSettings.id, 1))
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    const defaults = {
      id: 1,
      schoolName: '하이캠퍼스 고등학교',
      academicYear: 2026,
      semester: '1학기',
      deptCodeHash: null,
      ddayTitle: '2027학년도 대학수학능력시험',
      ddayDate: '2026-11-19',
      gradeDdays: defaultGradeDdays(),
      lunchMenu: '현미밥 · 소고기미역국 · 제육볶음 · 계란말이 · 배추김치 · 제철과일',
      smartboardBanner: '오늘의 주요 안내와 마감 임박 수합물을 확인하세요.',
      sessionSecret: generateRandomSecret(),
    };

    await db.insert(schoolSettings).values(defaults).onConflictDoNothing();

    const rows = await db
      .select()
      .from(schoolSettings)
      .where(eq(schoolSettings.id, 1))
      .limit(1);
    return rows[0];
  } catch (error) {
    throw wrapDbError('ensureSchoolSettings', error);
  }
}

export async function hasActiveAdmin(): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    throw wrapDbError('hasActiveAdmin', error);
  }
}

export async function bootstrapAdminAccount(input: {
  schoolName: string;
  adminId: string;
  adminName: string;
  password: string;
  deptCode: string;
  seedSamples: boolean;
}): Promise<{ admin: DbUser; settings: DbSchoolSettings } | null> {
  try {
    await ensureSchoolSettings();

    return await db.transaction(async (tx) => {
      const existingAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(1);

      if (existingAdmins.length > 0) {
        return null;
      }

      const [updatedSettings] = await tx
        .update(schoolSettings)
        .set({
          schoolName: input.schoolName,
          deptCodeHash: hashSecret(input.deptCode),
          updatedAt: new Date(),
        })
        .where(eq(schoolSettings.id, 1))
        .returning();

      const [adminUser] = await tx
        .insert(users)
        .values({
          role: 'admin',
          loginId: input.adminId,
          name: input.adminName,
          passwordHash: hashSecret(input.password),
          grade: null,
          classNum: null,
          studentNum: null,
          department: '총괄 관리자',
          isActive: true,
        })
        .returning();

      if (input.seedSamples) {
        const samplePassHash = hashSecret('1234');
        const [homeroomUser] = await tx
          .insert(users)
          .values({
            role: 'homeroom',
            loginId: 't302',
            name: '김담임',
            passwordHash: samplePassHash,
            grade: 3,
            classNum: 2,
            studentNum: null,
            department: '3학년 2반 담임',
            isActive: true,
          })
          .returning();

        await tx.insert(users).values([
          {
            role: 'student',
            loginId: '30201',
            name: '강민서',
            passwordHash: samplePassHash,
            grade: 3,
            classNum: 2,
            studentNum: 1,
            department: '학생',
            isActive: true,
          },
          {
            role: 'student',
            loginId: '30202',
            name: '박준호',
            passwordHash: samplePassHash,
            grade: 3,
            classNum: 2,
            studentNum: 2,
            department: '학생',
            isActive: true,
          },
          {
            role: 'student',
            loginId: '20105',
            name: '이서연',
            passwordHash: samplePassHash,
            grade: 2,
            classNum: 1,
            studentNum: 5,
            department: '학생',
            isActive: true,
          },
        ]);

        await tx.insert(notices).values([
          {
            title: '2026학년도 1학기 학사·수행평가 안내 및 포털 사용 시작',
            content:
              '학생 안내 포털에서 학교 전체 공지, 학급 공지, 입시 일정 및 수합 사항을 한눈에 확인할 수 있습니다. 최초 로그인 후 내 정보에서 비밀번호를 변경해 주세요.',
            category: '일반공지',
            department: '교무기획부',
            authorName: input.adminName,
            authorUserId: adminUser.id,
            targetGrade: 0,
            targetClass: 0,
            isPinned: true,
            isUrgent: false,
            showOnBoard: true,
            dueDate: null,
            attachmentLabel: null,
            attachmentUrl: null,
            status: 'published',
          },
          {
            title: '[3학년 필독] 수시 학생부종합전형 모의면접 참가 희망 조사',
            content:
              '진로진학부에서 3학년 전체를 대상으로 1차 모의면접 희망자를 파악합니다. 희망 계열과 지원 예정 학과를 담임 선생님께 기한 내 제출해 주세요.',
            category: '입시안내',
            department: '진로진학부',
            authorName: input.adminName,
            authorUserId: adminUser.id,
            targetGrade: 3,
            targetClass: 0,
            isPinned: true,
            isUrgent: true,
            showOnBoard: true,
            dueDate: '2026-04-10',
            attachmentLabel: '진로진학부 안내문',
            attachmentUrl: 'https://www.adiga.kr',
            status: 'published',
          },
          {
            title: '3학년 2반 자습실 좌석 배치 및 야간자율학습 신청 확인',
            content:
              '오늘 종례 전까지 야간자율학습 참여 요일 변경 사항이 있는 학생은 QR 신청서로 제출해 주세요.',
            category: '학급공지',
            department: '3학년 2반 담임',
            authorName: '김담임',
            authorUserId: homeroomUser.id,
            targetGrade: 3,
            targetClass: 2,
            isPinned: true,
            isUrgent: false,
            showOnBoard: true,
            dueDate: '2026-04-08',
            attachmentLabel: '야간자율학습 신청서 작성',
            attachmentUrl: 'https://forms.gle',
            status: 'published',
          },
          {
            title: '[승인 대기 예시] 봄철 현장체험학습 안전수칙 및 동의서 안내',
            content:
              '학생생활안전부 요청 공지입니다. 학부모 동의서 마감일 전까지 각 반 반장이 취합해 2층 교무실로 제출해 주세요.',
            category: '부서안내',
            department: '학생생활안전부',
            authorName: '최안전 선생님',
            authorUserId: null,
            targetGrade: 0,
            targetClass: 0,
            isPinned: false,
            isUrgent: false,
            showOnBoard: true,
            dueDate: '2026-04-03',
            attachmentLabel: null,
            attachmentUrl: null,
            status: 'pending',
          },
        ]);

        await tx
          .insert(classBoards)
          .values({
            classKey: '3-2',
            grade: 3,
            classNum: 2,
            theme: 'clean-white',
            homeroomBanner: '오늘 5교시 수학 수행평가 준비물(검정 볼펜) 꼭 챙기세요.',
            dutyNumbers: '주번 15·16번 / 청소 7·8번',
            timetableText: '1 문학, 2 미적분, 3 영어독해, 4 물리학Ⅱ, 5 화학Ⅱ, 6 체육, 7 자율',
          })
          .onConflictDoNothing();
      }

      return { admin: adminUser, settings: updatedSettings };
    });
  } catch (error) {
    throw wrapDbError('bootstrapAdminAccount', error);
  }
}

export async function findActiveUserByLoginId(loginId: string): Promise<DbUser | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.loginId, loginId), eq(users.isActive, true)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw wrapDbError('findActiveUserByLoginId', error);
  }
}

export async function findActiveUserById(id: number): Promise<DbUser | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.isActive, true)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw wrapDbError('findActiveUserById', error);
  }
}

export async function upsertFirebaseUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<DbUser> {
  try {
    const safeName = displayName?.trim() || email.split('@')[0] || '사용자';
    const [row] = await db
      .insert(users)
      .values({
        uid,
        email,
        role: 'student',
        loginId: `g_${uid.slice(0, 20)}`,
        name: safeName,
        passwordHash: hashSecret(generateRandomSecret()),
        grade: null,
        classNum: null,
        studentNum: null,
        department: '외부 계정',
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    throw wrapDbError('upsertFirebaseUser', error);
  }
}

export async function updateUserPasswordHash(
  userId: number,
  passwordHash: string
): Promise<void> {
  try {
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId));
  } catch (error) {
    throw wrapDbError('updateUserPasswordHash', error);
  }
}

export async function updateSchoolSettingsRow(
  patch: Partial<{
    schoolName: string;
    academicYear: number;
    semester: string;
    ddayTitle: string;
    ddayDate: string;
    gradeDdays: GradeDdaysMap;
    lunchMenu: string;
    smartboardBanner: string;
    deptCodeHash: string;
  }>
): Promise<DbSchoolSettings> {
  try {
    await ensureSchoolSettings();
    const [updated] = await db
      .update(schoolSettings)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(schoolSettings.id, 1))
      .returning();
    return updated;
  } catch (error) {
    throw wrapDbError('updateSchoolSettingsRow', error);
  }
}

export async function listAllNotices(): Promise<DbNotice[]> {
  try {
    return await db
      .select()
      .from(notices)
      .orderBy(desc(notices.isPinned), desc(notices.isUrgent), desc(notices.createdAt), desc(notices.id));
  } catch (error) {
    throw wrapDbError('listAllNotices', error);
  }
}

export async function createNoticeRow(input: {
  title: string;
  content: string;
  category: NoticeCategory;
  department: string;
  authorName: string;
  authorUserId: number | null;
  targetGrade: number;
  targetClass: number;
  isPinned: boolean;
  isUrgent: boolean;
  showOnBoard: boolean;
  dueDate: string | null;
  attachmentLabel: string | null;
  attachmentUrl: string | null;
  status: NoticeStatus;
}): Promise<DbNotice> {
  try {
    const [created] = await db.insert(notices).values(input).returning();
    return created;
  } catch (error) {
    throw wrapDbError('createNoticeRow', error);
  }
}

export async function findNoticeById(id: number): Promise<DbNotice | null> {
  try {
    const rows = await db
      .select()
      .from(notices)
      .where(eq(notices.id, id))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw wrapDbError('findNoticeById', error);
  }
}

export async function updateNoticeRow(
  id: number,
  patch: Partial<{
    title: string;
    content: string;
    category: NoticeCategory;
    isPinned: boolean;
    isUrgent: boolean;
    showOnBoard: boolean;
    status: NoticeStatus;
    targetGrade: number;
    targetClass: number;
    dueDate: string | null;
  }>
): Promise<DbNotice | null> {
  try {
    const [updated] = await db
      .update(notices)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(notices.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    throw wrapDbError('updateNoticeRow', error);
  }
}

export async function deleteNoticeRow(id: number): Promise<void> {
  try {
    await db.delete(notices).where(eq(notices.id, id));
  } catch (error) {
    throw wrapDbError('deleteNoticeRow', error);
  }
}

export async function listActiveUsers(): Promise<DbUser[]> {
  try {
    return await db.select().from(users).where(eq(users.isActive, true));
  } catch (error) {
    throw wrapDbError('listActiveUsers', error);
  }
}

export async function createUserRow(input: {
  role: UserRole;
  loginId: string;
  name: string;
  passwordHash: string;
  grade: number | null;
  classNum: number | null;
  studentNum: number | null;
  department: string;
}): Promise<DbUser> {
  try {
    const [created] = await db
      .insert(users)
      .values({ ...input, isActive: true })
      .returning();
    return created;
  } catch (error) {
    throw wrapDbError('createUserRow', error);
  }
}

export async function findAnyUserByLoginId(loginId: string): Promise<DbUser | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.loginId, loginId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw wrapDbError('findAnyUserByLoginId', error);
  }
}

export async function deleteUserRow(id: number): Promise<void> {
  try {
    await db.delete(users).where(eq(users.id, id));
  } catch (error) {
    throw wrapDbError('deleteUserRow', error);
  }
}

export async function getClassBoardRow(
  grade: number,
  classNum: number
): Promise<DbClassBoard | null> {
  try {
    const key = `${grade}-${classNum}`;
    const rows = await db
      .select()
      .from(classBoards)
      .where(eq(classBoards.classKey, key))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw wrapDbError('getClassBoardRow', error);
  }
}

export async function upsertClassBoardRow(input: {
  grade: number;
  classNum: number;
  theme: SmartboardThemeId;
  homeroomBanner: string;
  dutyNumbers: string;
  timetableText: string;
}): Promise<DbClassBoard> {
  try {
    const classKey = `${input.grade}-${input.classNum}`;
    const now = new Date();
    const [row] = await db
      .insert(classBoards)
      .values({
        classKey,
        grade: input.grade,
        classNum: input.classNum,
        theme: input.theme,
        homeroomBanner: input.homeroomBanner,
        dutyNumbers: input.dutyNumbers,
        timetableText: input.timetableText,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: classBoards.classKey,
        set: {
          theme: input.theme,
          homeroomBanner: input.homeroomBanner,
          dutyNumbers: input.dutyNumbers,
          timetableText: input.timetableText,
          updatedAt: now,
        },
      })
      .returning();
    return row;
  } catch (error) {
    throw wrapDbError('upsertClassBoardRow', error);
  }
}

export async function listPublishedBoardNotices(): Promise<DbNotice[]> {
  try {
    return await db
      .select()
      .from(notices)
      .where(and(eq(notices.status, 'published'), eq(notices.showOnBoard, true)))
      .orderBy(desc(notices.isUrgent), desc(notices.isPinned), desc(notices.createdAt), desc(notices.id));
  } catch (error) {
    throw wrapDbError('listPublishedBoardNotices', error);
  }
}
