import fs from 'node:fs';
import path from 'node:path';
import type {
  GradeDdaysMap,
  NoticeCategory,
  NoticeStatus,
  SmartboardThemeId,
  UserRole,
} from '../src/types/portal.ts';

export interface StoredSettings {
  school_name: string;
  academic_year: number;
  semester: string;
  dept_code_hash: string | null;
  dday_title: string;
  dday_date: string;
  grade_ddays: GradeDdaysMap;
  lunch_menu: string;
  smartboard_banner: string;
  updated_at: string;
}

export interface StoredClassBoard {
  grade: number;
  class_num: number;
  theme: SmartboardThemeId;
  homeroom_banner: string;
  duty_numbers: string;
  timetable_text: string;
  updated_at: string;
}

export interface StoredUser {
  id: number;
  role: UserRole;
  login_id: string;
  name: string;
  password_hash: string;
  grade: number | null;
  class_num: number | null;
  student_num: number | null;
  department: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface StoredNotice {
  id: number;
  title: string;
  content: string;
  category: NoticeCategory;
  department: string;
  author_name: string;
  author_user_id: number | null;
  target_grade: number;
  target_class: number;
  is_pinned: number;
  is_urgent: number;
  show_on_board: number;
  due_date: string | null;
  attachment_label: string | null;
  attachment_url: string | null;
  status: NoticeStatus;
  created_at: string;
  updated_at: string;
}

export interface StoreSchema {
  nextUserId: number;
  nextNoticeId: number;
  settings: StoredSettings;
  classBoards: Record<string, StoredClassBoard>;
  users: StoredUser[];
  notices: StoredNotice[];
}

function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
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

export function defaultClassBoard(
  grade: number,
  classNum: number,
  ts = nowIso()
): StoredClassBoard {
  return {
    grade,
    class_num: classNum,
    theme: 'clean-white',
    homeroom_banner: '',
    duty_numbers: '',
    timetable_text: '',
    updated_at: ts,
  };
}

function defaultStore(): StoreSchema {
  const ts = nowIso();
  return {
    nextUserId: 1,
    nextNoticeId: 1,
    settings: {
      school_name: '하이캠퍼스 고등학교',
      academic_year: 2026,
      semester: '1학기',
      dept_code_hash: null,
      dday_title: '2027학년도 대학수학능력시험',
      dday_date: '2026-11-19',
      grade_ddays: defaultGradeDdays(),
      lunch_menu: '현미밥 · 소고기미역국 · 제육볶음 · 계란말이 · 배추김치 · 제철과일',
      smartboard_banner: '오늘의 주요 안내와 마감 임박 수합물을 확인하세요.',
      updated_at: ts,
    },
    classBoards: {},
    users: [],
    notices: [],
  };
}

function resolveDataDir(): string {
  const preferred = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join('/tmp', 'hicampus-data');
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}

const DATA_DIR = resolveDataDir();
const STORE_PATH = path.join(DATA_DIR, 'hicampus-store.json');

function normalizeSettings(raw: Partial<StoredSettings>): StoredSettings {
  const base = defaultStore().settings;
  const fallbackDdays = defaultGradeDdays();
  const gd = raw.grade_ddays;
  return {
    school_name: raw.school_name ?? base.school_name,
    academic_year: raw.academic_year ?? base.academic_year,
    semester: raw.semester ?? base.semester,
    dept_code_hash: raw.dept_code_hash ?? null,
    dday_title: raw.dday_title ?? base.dday_title,
    dday_date: raw.dday_date ?? base.dday_date,
    grade_ddays: {
      '1':
        gd && gd['1'] && gd['1'].title && gd['1'].date
          ? gd['1']
          : fallbackDdays['1'],
      '2':
        gd && gd['2'] && gd['2'].title && gd['2'].date
          ? gd['2']
          : fallbackDdays['2'],
      '3':
        gd && gd['3'] && gd['3'].title && gd['3'].date
          ? gd['3']
          : {
              title: raw.dday_title ?? fallbackDdays['3'].title,
              date: raw.dday_date ?? fallbackDdays['3'].date,
            },
    },
    lunch_menu: typeof raw.lunch_menu === 'string' ? raw.lunch_menu : base.lunch_menu,
    smartboard_banner: raw.smartboard_banner ?? base.smartboard_banner,
    updated_at: raw.updated_at ?? base.updated_at,
  };
}

function loadInitialStore(): StoreSchema {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      if (
        parsed &&
        parsed.settings &&
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.notices)
      ) {
        return {
          nextUserId:
            typeof parsed.nextUserId === 'number'
              ? parsed.nextUserId
              : parsed.users.reduce((m, u) => Math.max(m, u.id), 0) + 1,
          nextNoticeId:
            typeof parsed.nextNoticeId === 'number'
              ? parsed.nextNoticeId
              : parsed.notices.reduce((m, n) => Math.max(m, n.id), 0) + 1,
          settings: normalizeSettings(parsed.settings),
          classBoards:
            parsed.classBoards && typeof parsed.classBoards === 'object'
              ? parsed.classBoards
              : {},
          users: parsed.users,
          notices: parsed.notices,
        };
      }
    }
  } catch {
    // Fall back to fresh default store if file is unreadable
  }
  const fresh = defaultStore();
  persistStore(fresh);
  return fresh;
}

function persistStore(data: StoreSchema): void {
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

const state: StoreSchema = loadInitialStore();

export const store = {
  now(): string {
    return nowIso();
  },
  getState(): StoreSchema {
    return state;
  },
  save(): void {
    persistStore(state);
  },
};
