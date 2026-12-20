import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  hashSecret,
  parseStudentId,
  sanitizeHttpUrl,
  signSessionToken,
  timingSafeEqualText,
  verifySecret,
  verifySessionToken,
} from './server/security.ts';
import {
  defaultClassBoard,
  store,
  type StoredClassBoard,
  type StoredNotice,
  type StoredSettings,
  type StoredUser,
} from './server/store.ts';
import {
  NOTICE_CATEGORIES,
  SMARTBOARD_THEMES,
  type ClassBoardConfig,
  type NoticeCategory,
  type NoticeItem,
  type PortalUser,
  type SchoolSettings,
  type SmartboardThemeId,
  type UserRole,
} from './src/types/portal.ts';

interface AuthedRequest extends Request {
  authUser?: PortalUser;
}

function mapUser(row: StoredUser): PortalUser {
  return {
    id: row.id,
    role: row.role,
    loginId: row.login_id,
    name: row.name,
    grade: row.grade,
    classNum: row.class_num,
    studentNum: row.student_num,
    department: row.department,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
  };
}

const VALID_BOARD_THEMES = new Set<SmartboardThemeId>(
  SMARTBOARD_THEMES.map((t) => t.id)
);

function mapSettings(row: StoredSettings): SchoolSettings {
  const envAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const envDept = Boolean(process.env.DEPT_SUBMIT_CODE?.trim());
  return {
    schoolName: row.school_name,
    academicYear: row.academic_year,
    semester: row.semester,
    ddayTitle: row.dday_title,
    ddayDate: row.dday_date,
    gradeDdays: row.grade_ddays,
    lunchMenu: row.lunch_menu,
    smartboardBanner: row.smartboard_banner,
    hasDeptCode: envDept || Boolean(row.dept_code_hash),
    hasEnvAdminOverride: envAdmin,
  };
}

function mapClassBoard(row: StoredClassBoard): ClassBoardConfig {
  return {
    grade: row.grade,
    classNum: row.class_num,
    theme: VALID_BOARD_THEMES.has(row.theme) ? row.theme : 'clean-white',
    homeroomBanner: row.homeroom_banner,
    dutyNumbers: row.duty_numbers,
    timetableText: row.timetable_text,
    updatedAt: row.updated_at,
  };
}

function mapNotice(row: StoredNotice): NoticeItem {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category,
    department: row.department,
    authorName: row.author_name,
    authorUserId: row.author_user_id,
    targetGrade: row.target_grade,
    targetClass: row.target_class,
    isPinned: row.is_pinned === 1,
    isUrgent: row.is_urgent === 1,
    showOnBoard: row.show_on_board === 1,
    dueDate: row.due_date,
    attachmentLabel: row.attachment_label,
    attachmentUrl: row.attachment_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: '로그인이 필요합니다.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: '세션이 만료되었습니다. 다시 로그인해 주세요.' });
    return;
  }
  const row = store
    .getState()
    .users.find((u) => u.id === payload.userId && u.is_active === 1);
  if (!row) {
    res.status(401).json({ error: '계정 정보를 찾을 수 없습니다.' });
    return;
  }
  req.authUser = mapUser(row);
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: '접근 권한이 없습니다.' });
      return;
    }
    next();
  };
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'hicampus' });
});

app.get('/api/bootstrap/status', (_req, res) => {
  const state = store.getState();
  const hasAdmin = state.users.some(
    (u) => u.role === 'admin' && u.is_active === 1
  );
  const settings = mapSettings(state.settings);
  res.json({
    initialized: hasAdmin,
    schoolName: settings.schoolName,
    academicYear: settings.academicYear,
    semester: settings.semester,
    hasEnvAdminOverride: settings.hasEnvAdminOverride,
    hasDeptCode: settings.hasDeptCode,
  });
});

app.post('/api/auth/bootstrap-admin', (req, res) => {
  const { schoolName, adminId, adminName, password, deptCode, seedSamples } =
    req.body ?? {};

  const cleanSchool =
    typeof schoolName === 'string' && schoolName.trim().length >= 2
      ? schoolName.trim().slice(0, 40)
      : '하이캠퍼스 고등학교';
  const cleanAdminId =
    typeof adminId === 'string' ? adminId.trim().slice(0, 32) : '';
  const cleanAdminName =
    typeof adminName === 'string' ? adminName.trim().slice(0, 32) : '';
  const cleanPassword = typeof password === 'string' ? password.trim() : '';
  const cleanDeptCode = typeof deptCode === 'string' ? deptCode.trim() : '';

  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanAdminId)) {
    res.status(400).json({
      error: '교사 아이디는 영문·숫자 3~32자로 입력해 주세요. (예: admin)',
    });
    return;
  }
  if (cleanAdminName.length < 2) {
    res.status(400).json({ error: '총괄 교사 이름을 2자 이상 입력해 주세요.' });
    return;
  }
  if (cleanPassword.length < 4 || cleanPassword.length > 64) {
    res.status(400).json({ error: '비밀번호는 4자 이상 입력해 주세요.' });
    return;
  }
  if (cleanDeptCode.length < 4 || cleanDeptCode.length > 32) {
    res.status(400).json({
      error: '타 부서 공지 접수용 확인코드는 4자 이상 입력해 주세요.',
    });
    return;
  }

  const state = store.getState();
  if (state.users.some((u) => u.role === 'admin')) {
    res.status(409).json({
      error: '이미 총괄 관리자 계정이 설정되어 있습니다. 로그인 화면을 이용해 주세요.',
    });
    return;
  }

  const ts = store.now();
  state.settings.school_name = cleanSchool;
  state.settings.dept_code_hash = hashSecret(cleanDeptCode);
  state.settings.updated_at = ts;

  const adminUser: StoredUser = {
    id: state.nextUserId++,
    role: 'admin',
    login_id: cleanAdminId,
    name: cleanAdminName,
    password_hash: hashSecret(cleanPassword),
    grade: null,
    class_num: null,
    student_num: null,
    department: '총괄 관리자',
    is_active: 1,
    created_at: ts,
    updated_at: ts,
  };
  state.users.push(adminUser);

  if (seedSamples === true) {
    const samplePassHash = hashSecret('1234');
    const homeroomUser: StoredUser = {
      id: state.nextUserId++,
      role: 'homeroom',
      login_id: 't302',
      name: '김담임',
      password_hash: samplePassHash,
      grade: 3,
      class_num: 2,
      student_num: null,
      department: '3학년 2반 담임',
      is_active: 1,
      created_at: ts,
      updated_at: ts,
    };
    state.users.push(homeroomUser);

    const sampleStudents: Array<[string, string, number, number, number]> = [
      ['30201', '강민서', 3, 2, 1],
      ['30202', '박준호', 3, 2, 2],
      ['20105', '이서연', 2, 1, 5],
    ];
    for (const [sid, sname, g, c, n] of sampleStudents) {
      state.users.push({
        id: state.nextUserId++,
        role: 'student',
        login_id: sid,
        name: sname,
        password_hash: samplePassHash,
        grade: g,
        class_num: c,
        student_num: n,
        department: '학생',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      });
    }

    const seedNotices: Array<Omit<StoredNotice, 'id' | 'created_at' | 'updated_at'>> = [
      {
        title: '2026학년도 1학기 학사·수행평가 안내 및 포털 사용 시작',
        content:
          '학생 안내 포털에서 학교 전체 공지, 학급 공지, 입시 일정 및 수합 사항을 한눈에 확인할 수 있습니다. 최초 로그인 후 내 정보에서 비밀번호를 변경해 주세요.',
        category: '일반공지',
        department: '교무기획부',
        author_name: cleanAdminName,
        author_user_id: adminUser.id,
        target_grade: 0,
        target_class: 0,
        is_pinned: 1,
        is_urgent: 0,
        show_on_board: 1,
        due_date: null,
        attachment_label: null,
        attachment_url: null,
        status: 'published',
      },
      {
        title: '[3학년 필독] 수시 학생부종합전형 모의면접 참가 희망 조사',
        content:
          '진로진학부에서 3학년 전체를 대상으로 1차 모의면접 희망자를 파악합니다. 희망 계열과 지원 예정 학과를 담임 선생님께 기한 내 제출해 주세요.',
        category: '입시안내',
        department: '진로진학부',
        author_name: cleanAdminName,
        author_user_id: adminUser.id,
        target_grade: 3,
        target_class: 0,
        is_pinned: 1,
        is_urgent: 1,
        show_on_board: 1,
        due_date: '2026-04-10',
        attachment_label: '진로진학부 안내문',
        attachment_url: 'https://www.adiga.kr',
        status: 'published',
      },
      {
        title: '3학년 2반 자습실 좌석 배치 및 야간자율학습 신청 확인',
        content:
          '오늘 종례 전까지 야간자율학습 참여 요일 변경 사항이 있는 학생은 QR 신청서로 제출해 주세요.',
        category: '학급공지',
        department: '3학년 2반 담임',
        author_name: '김담임',
        author_user_id: homeroomUser.id,
        target_grade: 3,
        target_class: 2,
        is_pinned: 1,
        is_urgent: 0,
        show_on_board: 1,
        due_date: '2026-04-08',
        attachment_label: '야간자율학습 신청서 작성',
        attachment_url: 'https://forms.gle',
        status: 'published',
      },
      {
        title: '[승인 대기 예시] 봄철 현장체험학습 안전수칙 및 동의서 안내',
        content:
          '학생생활안전부 요청 공지입니다. 학부모 동의서 마감일 전까지 각 반 반장이 취합해 2층 교무실로 제출해 주세요.',
        category: '부서안내',
        department: '학생생활안전부',
        author_name: '최안전 선생님',
        author_user_id: null,
        target_grade: 0,
        target_class: 0,
        is_pinned: 0,
        is_urgent: 0,
        show_on_board: 1,
        due_date: '2026-04-03',
        attachment_label: null,
        attachment_url: null,
        status: 'pending',
      },
    ];

    for (const item of seedNotices) {
      state.notices.push({
        ...item,
        id: state.nextNoticeId++,
        created_at: ts,
        updated_at: ts,
      });
    }

    state.classBoards['3-2'] = {
      grade: 3,
      class_num: 2,
      theme: 'clean-white',
      homeroom_banner: '오늘 5교시 수학 수행평가 준비물(검정 볼펜) 꼭 챙기세요.',
      duty_numbers: '주번 15·16번 / 청소 7·8번',
      timetable_text: '1 문학, 2 미적분, 3 영어독해, 4 물리학Ⅱ, 5 화학Ⅱ, 6 체육, 7 자율',
      updated_at: ts,
    };
  }

  store.save();

  const user = mapUser(adminUser);
  const token = signSessionToken({
    userId: user.id,
    role: user.role,
    loginId: user.loginId,
  });
  res.status(201).json({ token, user, settings: mapSettings(state.settings) });
});

app.post('/api/auth/login', (req, res) => {
  const { loginType, loginId, name, password } = req.body ?? {};
  const cleanId = typeof loginId === 'string' ? loginId.trim() : '';
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanPass = typeof password === 'string' ? password.trim() : '';

  if (!cleanId || !cleanName || !cleanPass) {
    res
      .status(400)
      .json({ error: '학번(아이디), 이름, 비밀번호를 모두 입력해 주세요.' });
    return;
  }

  if (loginType === 'student') {
    const parsed = parseStudentId(cleanId);
    if (!parsed) {
      res.status(400).json({
        error: '학번은 5자리 숫자(학년1+반2+번호2, 예: 30215)로 입력해 주세요.',
      });
      return;
    }
  }

  const state = store.getState();
  const row = state.users.find(
    (u) => u.login_id === cleanId && u.is_active === 1
  );
  if (!row) {
    res.status(401).json({ error: '입력하신 정보와 일치하는 계정이 없습니다.' });
    return;
  }

  if (loginType === 'student' && row.role !== 'student') {
    res.status(401).json({ error: '학생 계정 정보를 다시 확인해 주세요.' });
    return;
  }
  if (loginType === 'teacher' && row.role === 'student') {
    res.status(401).json({ error: '교사 계정으로 로그인해 주세요.' });
    return;
  }

  if (row.name.trim() !== cleanName) {
    res
      .status(401)
      .json({ error: '학번(아이디), 이름 또는 비밀번호가 일치하지 않습니다.' });
    return;
  }

  let passwordValid = false;
  const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
  if (row.role === 'admin' && envAdminPass) {
    passwordValid = timingSafeEqualText(cleanPass, envAdminPass);
  } else {
    passwordValid = verifySecret(cleanPass, row.password_hash);
  }

  if (!passwordValid) {
    res
      .status(401)
      .json({ error: '학번(아이디), 이름 또는 비밀번호가 일치하지 않습니다.' });
    return;
  }

  const user = mapUser(row);
  const token = signSessionToken({
    userId: user.id,
    role: user.role,
    loginId: user.loginId,
  });
  res.json({ token, user, settings: mapSettings(state.settings) });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.authUser,
    settings: mapSettings(store.getState().settings),
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { currentPassword, newPassword } = req.body ?? {};
  const cleanCurrent =
    typeof currentPassword === 'string' ? currentPassword.trim() : '';
  const cleanNew = typeof newPassword === 'string' ? newPassword.trim() : '';

  if (cleanNew.length < 4 || cleanNew.length > 64) {
    res
      .status(400)
      .json({ error: '새 비밀번호는 4자 이상 64자 이하로 입력해 주세요.' });
    return;
  }

  const row = store.getState().users.find((u) => u.id === user.id);
  if (!row) {
    res.status(404).json({ error: '계정을 찾을 수 없습니다.' });
    return;
  }

  if (row.role === 'admin' && process.env.ADMIN_PASSCODE?.trim()) {
    res.status(400).json({
      error:
        '환경변수(ADMIN_PASSCODE)로 관리자 비밀번호가 고정되어 있어 여기서 변경할 수 없습니다.',
    });
    return;
  }

  if (!verifySecret(cleanCurrent, row.password_hash)) {
    res.status(400).json({ error: '현재 비밀번호가 일치하지 않습니다.' });
    return;
  }

  row.password_hash = hashSecret(cleanNew);
  row.updated_at = store.now();
  store.save();
  res.json({ ok: true });
});

app.get('/api/settings', requireAuth, (_req, res) => {
  res.json({ settings: mapSettings(store.getState().settings) });
});

app.patch(
  '/api/settings',
  requireAuth,
  requireRoles('admin'),
  (req: AuthedRequest, res) => {
    const {
      schoolName,
      academicYear,
      semester,
      ddayTitle,
      ddayDate,
      gradeDdays,
      lunchMenu,
      smartboardBanner,
      newDeptCode,
    } = req.body ?? {};

    const current = store.getState().settings;
    if (typeof schoolName === 'string' && schoolName.trim().length >= 2) {
      current.school_name = schoolName.trim().slice(0, 40);
    }
    if (
      typeof academicYear === 'number' &&
      academicYear >= 2024 &&
      academicYear <= 2040
    ) {
      current.academic_year = Math.floor(academicYear);
    }
    if (semester === '1학기' || semester === '2학기' || semester === '방학중') {
      current.semester = semester;
    }
    if (typeof ddayTitle === 'string' && ddayTitle.trim().length >= 1) {
      current.dday_title = ddayTitle.trim().slice(0, 60);
    }
    if (isValidIsoDate(ddayDate)) {
      current.dday_date = ddayDate.trim();
    }
    if (gradeDdays && typeof gradeDdays === 'object') {
      for (const gk of ['1', '2', '3'] as const) {
        const entry = (gradeDdays as Record<string, unknown>)[gk];
        if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const nextTitle =
            typeof rec.title === 'string' && rec.title.trim().length >= 1
              ? rec.title.trim().slice(0, 60)
              : current.grade_ddays[gk].title;
          const nextDate = isValidIsoDate(rec.date)
            ? rec.date.trim()
            : current.grade_ddays[gk].date;
          current.grade_ddays[gk] = { title: nextTitle, date: nextDate };
        }
      }
      current.dday_title = current.grade_ddays['3'].title;
      current.dday_date = current.grade_ddays['3'].date;
    }
    if (typeof lunchMenu === 'string') {
      current.lunch_menu = lunchMenu.trim().slice(0, 260);
    }
    if (typeof smartboardBanner === 'string') {
      current.smartboard_banner = smartboardBanner.trim().slice(0, 140);
    }
    if (typeof newDeptCode === 'string' && newDeptCode.trim().length > 0) {
      if (newDeptCode.trim().length < 4 || newDeptCode.trim().length > 32) {
        res.status(400).json({ error: '부서 확인코드는 4~32자로 입력해 주세요.' });
        return;
      }
      current.dept_code_hash = hashSecret(newDeptCode.trim());
    }
    current.updated_at = store.now();
    store.save();

    res.json({ settings: mapSettings(current) });
  }
);

app.get('/api/notices', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const statusQuery =
    typeof req.query.status === 'string' ? req.query.status : 'published';
  const categoryQuery =
    typeof req.query.category === 'string' ? req.query.category : '';
  const searchQuery =
    typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const allNotices = store.getState().notices;
  const filtered = allNotices.filter((n) => {
    if (user.role === 'student') {
      if (n.status !== 'published') return false;
      const matchesTarget =
        n.target_grade === 0 ||
        (n.target_grade === user.grade &&
          (n.target_class === 0 || n.target_class === user.classNum));
      if (!matchesTarget) return false;
    } else if (user.role === 'homeroom') {
      if (n.status !== 'published') return false;
      const matchesTarget =
        n.target_grade === 0 ||
        (n.target_grade === user.grade &&
          (n.target_class === 0 || n.target_class === user.classNum)) ||
        n.author_user_id === user.id;
      if (!matchesTarget) return false;
    } else {
      if (
        statusQuery === 'published' ||
        statusQuery === 'pending' ||
        statusQuery === 'rejected' ||
        statusQuery === 'archived'
      ) {
        if (n.status !== statusQuery) return false;
      }
    }

    if (
      categoryQuery &&
      NOTICE_CATEGORIES.includes(categoryQuery as NoticeCategory) &&
      n.category !== categoryQuery
    ) {
      return false;
    }

    if (searchQuery) {
      const hay =
        `${n.title} ${n.content} ${n.department} ${n.author_name}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (b.is_pinned !== a.is_pinned) return b.is_pinned - a.is_pinned;
    if (b.is_urgent !== a.is_urgent) return b.is_urgent - a.is_urgent;
    if (b.created_at !== a.created_at) {
      return b.created_at.localeCompare(a.created_at);
    }
    return b.id - a.id;
  });

  const pendingCount =
    user.role === 'admin'
      ? allNotices.filter((n) => n.status === 'pending').length
      : 0;

  res.json({
    notices: filtered.slice(0, 100).map(mapNotice),
    pendingCount,
  });
});

app.post(
  '/api/notices',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      title,
      content,
      category,
      department,
      targetGrade,
      targetClass,
      isPinned,
      isUrgent,
      showOnBoard,
      dueDate,
      attachmentLabel,
      attachmentUrl,
    } = req.body ?? {};

    const cleanTitle =
      typeof title === 'string' ? title.trim().slice(0, 120) : '';
    const cleanContent =
      typeof content === 'string' ? content.trim().slice(0, 4000) : '';
    if (cleanTitle.length < 2 || cleanContent.length < 2) {
      res.status(400).json({ error: '제목과 내용을 2자 이상 입력해 주세요.' });
      return;
    }

    const cleanCategory: NoticeCategory = NOTICE_CATEGORIES.includes(category)
      ? category
      : user.role === 'homeroom'
      ? '학급공지'
      : '일반공지';

    let finalGrade = Number.isInteger(targetGrade) ? Number(targetGrade) : 0;
    let finalClass = Number.isInteger(targetClass) ? Number(targetClass) : 0;

    if (user.role === 'homeroom') {
      if (!user.grade || !user.classNum) {
        res.status(400).json({ error: '담당 학급 정보가 설정되지 않았습니다.' });
        return;
      }
      finalGrade = user.grade;
      finalClass = user.classNum;
    } else {
      if (finalGrade < 0 || finalGrade > 3) finalGrade = 0;
      if (finalGrade === 0) finalClass = 0;
      if (finalClass < 0 || finalClass > 20) finalClass = 0;
    }

    const cleanDept =
      typeof department === 'string' && department.trim().length > 0
        ? department.trim().slice(0, 40)
        : user.department || '교무기획부';

    const cleanDue = isValidIsoDate(dueDate) ? dueDate.trim() : null;
    const safeUrl = sanitizeHttpUrl(attachmentUrl);
    if (
      typeof attachmentUrl === 'string' &&
      attachmentUrl.trim().length > 0 &&
      !safeUrl
    ) {
      res.status(400).json({
        error: '첨부 링크는 http:// 또는 https://로 시작하는 올바른 주소여야 합니다.',
      });
      return;
    }
    const cleanAttachLabel =
      safeUrl && typeof attachmentLabel === 'string' && attachmentLabel.trim()
        ? attachmentLabel.trim().slice(0, 60)
        : safeUrl
        ? '첨부 링크 열기'
        : null;

    const state = store.getState();
    const ts = store.now();
    const created: StoredNotice = {
      id: state.nextNoticeId++,
      title: cleanTitle,
      content: cleanContent,
      category: cleanCategory,
      department: cleanDept,
      author_name: user.name,
      author_user_id: user.id,
      target_grade: finalGrade,
      target_class: finalClass,
      is_pinned: isPinned ? 1 : 0,
      is_urgent: isUrgent ? 1 : 0,
      show_on_board: showOnBoard === false ? 0 : 1,
      due_date: cleanDue,
      attachment_label: cleanAttachLabel,
      attachment_url: safeUrl,
      status: 'published',
      created_at: ts,
      updated_at: ts,
    };
    state.notices.push(created);
    store.save();

    res.status(201).json({ notice: mapNotice(created) });
  }
);

app.patch(
  '/api/notices/:id',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      res.status(400).json({ error: '잘못된 공지 번호입니다.' });
      return;
    }

    const existing = store.getState().notices.find((n) => n.id === noticeId);
    if (!existing) {
      res.status(404).json({ error: '공지를 찾을 수 없습니다.' });
      return;
    }

    if (user.role === 'homeroom' && existing.author_user_id !== user.id) {
      res
        .status(403)
        .json({ error: '본인이 작성한 학급 공지만 수정할 수 있습니다.' });
      return;
    }

    const {
      title,
      content,
      category,
      isPinned,
      isUrgent,
      showOnBoard,
      status,
      targetGrade,
      targetClass,
      dueDate,
    } = req.body ?? {};

    if (typeof title === 'string' && title.trim().length >= 2) {
      existing.title = title.trim().slice(0, 120);
    }
    if (typeof content === 'string' && content.trim().length >= 2) {
      existing.content = content.trim().slice(0, 4000);
    }
    if (NOTICE_CATEGORIES.includes(category)) {
      existing.category = category;
    }
    if (typeof isPinned === 'boolean') existing.is_pinned = isPinned ? 1 : 0;
    if (typeof isUrgent === 'boolean') existing.is_urgent = isUrgent ? 1 : 0;
    if (typeof showOnBoard === 'boolean') {
      existing.show_on_board = showOnBoard ? 1 : 0;
    }

    if (
      user.role === 'admin' &&
      (status === 'published' ||
        status === 'pending' ||
        status === 'rejected' ||
        status === 'archived')
    ) {
      existing.status = status;
    }

    if (user.role === 'admin') {
      if (
        Number.isInteger(targetGrade) &&
        targetGrade >= 0 &&
        targetGrade <= 3
      ) {
        existing.target_grade = targetGrade;
      }
      if (existing.target_grade === 0) {
        existing.target_class = 0;
      } else if (
        Number.isInteger(targetClass) &&
        targetClass >= 0 &&
        targetClass <= 20
      ) {
        existing.target_class = targetClass;
      }
    }

    if (dueDate === null || dueDate === '') {
      existing.due_date = null;
    } else if (isValidIsoDate(dueDate)) {
      existing.due_date = dueDate.trim();
    }

    existing.updated_at = store.now();
    store.save();
    res.json({ notice: mapNotice(existing) });
  }
);

app.delete(
  '/api/notices/:id',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      res.status(400).json({ error: '잘못된 공지 번호입니다.' });
      return;
    }

    const state = store.getState();
    const idx = state.notices.findIndex((n) => n.id === noticeId);
    if (idx === -1) {
      res.status(404).json({ error: '공지를 찾을 수 없습니다.' });
      return;
    }
    if (
      user.role === 'homeroom' &&
      state.notices[idx].author_user_id !== user.id
    ) {
      res
        .status(403)
        .json({ error: '본인이 작성한 학급 공지만 삭제할 수 있습니다.' });
      return;
    }
    state.notices.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  }
);

app.post('/api/department-requests', (req, res) => {
  const {
    deptCode,
    department,
    authorName,
    title,
    content,
    category,
    targetGrade,
    targetClass,
    isUrgent,
    showOnBoard,
    dueDate,
    attachmentLabel,
    attachmentUrl,
  } = req.body ?? {};

  const state = store.getState();
  const envDeptCode = process.env.DEPT_SUBMIT_CODE?.trim();
  const providedCode = typeof deptCode === 'string' ? deptCode.trim() : '';

  if (!providedCode) {
    res.status(401).json({ error: '부서 확인코드를 입력해 주세요.' });
    return;
  }

  let codeOk = false;
  if (envDeptCode) {
    codeOk = timingSafeEqualText(providedCode, envDeptCode);
  } else if (state.settings.dept_code_hash) {
    codeOk = verifySecret(providedCode, state.settings.dept_code_hash);
  } else {
    res.status(503).json({
      error: '아직 총괄 교사가 부서 확인코드를 설정하지 않았습니다.',
    });
    return;
  }

  if (!codeOk) {
    res.status(401).json({ error: '부서 확인코드가 올바르지 않습니다.' });
    return;
  }

  const cleanDept =
    typeof department === 'string' && department.trim().length >= 2
      ? department.trim().slice(0, 40)
      : '';
  const cleanAuthor =
    typeof authorName === 'string' && authorName.trim().length >= 2
      ? authorName.trim().slice(0, 32)
      : '';
  const cleanTitle =
    typeof title === 'string' && title.trim().length >= 2
      ? title.trim().slice(0, 120)
      : '';
  const cleanContent =
    typeof content === 'string' && content.trim().length >= 2
      ? content.trim().slice(0, 4000)
      : '';

  if (!cleanDept || !cleanAuthor || !cleanTitle || !cleanContent) {
    res
      .status(400)
      .json({ error: '부서명, 작성 교사명, 제목, 내용을 모두 입력해 주세요.' });
    return;
  }

  const allowedCategory: NoticeCategory =
    category === '입시안내' ||
    category === '수합안내' ||
    category === '학사일정' ||
    category === '일반공지' ||
    category === '부서안내'
      ? category
      : '부서안내';

  let finalGrade = Number.isInteger(targetGrade) ? Number(targetGrade) : 0;
  let finalClass = Number.isInteger(targetClass) ? Number(targetClass) : 0;
  if (finalGrade < 0 || finalGrade > 3) finalGrade = 0;
  if (finalGrade === 0) finalClass = 0;
  if (finalClass < 0 || finalClass > 20) finalClass = 0;

  const cleanDue = isValidIsoDate(dueDate) ? dueDate.trim() : null;
  const safeUrl = sanitizeHttpUrl(attachmentUrl);
  if (
    typeof attachmentUrl === 'string' &&
    attachmentUrl.trim().length > 0 &&
    !safeUrl
  ) {
    res.status(400).json({
      error: '첨부 링크는 http:// 또는 https://로 시작해야 합니다.',
    });
    return;
  }
  const cleanAttachLabel =
    safeUrl && typeof attachmentLabel === 'string' && attachmentLabel.trim()
      ? attachmentLabel.trim().slice(0, 60)
      : safeUrl
      ? '관련 자료 보기'
      : null;

  const ts = store.now();
  const created: StoredNotice = {
    id: state.nextNoticeId++,
    title: cleanTitle,
    content: cleanContent,
    category: allowedCategory,
    department: cleanDept,
    author_name: cleanAuthor,
    author_user_id: null,
    target_grade: finalGrade,
    target_class: finalClass,
    is_pinned: 0,
    is_urgent: isUrgent ? 1 : 0,
    show_on_board: showOnBoard === false ? 0 : 1,
    due_date: cleanDue,
    attachment_label: cleanAttachLabel,
    attachment_url: safeUrl,
    status: 'pending',
    created_at: ts,
    updated_at: ts,
  };
  state.notices.push(created);
  store.save();

  res.status(201).json({
    ok: true,
    requestId: created.id,
    message:
      '안내 요청이 접수되었습니다. 총괄 교사 승인 후 학생 앱과 전자칠판에 게시됩니다.',
  });
});

app.get(
  '/api/users',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const activeUsers = store
      .getState()
      .users.filter((u) => u.is_active === 1);

    if (user.role === 'homeroom') {
      const classStudents = activeUsers
        .filter(
          (u) =>
            u.role === 'student' &&
            u.grade === user.grade &&
            u.class_num === user.classNum
        )
        .sort((a, b) => (a.student_num ?? 0) - (b.student_num ?? 0));
      res.json({ users: classStudents.map(mapUser) });
      return;
    }

    const roleFilter = typeof req.query.role === 'string' ? req.query.role : '';
    const roleOrder: Record<UserRole, number> = {
      admin: 0,
      homeroom: 1,
      student: 2,
    };

    const filtered = activeUsers
      .filter((u) =>
        roleFilter === 'student' ||
        roleFilter === 'homeroom' ||
        roleFilter === 'admin'
          ? u.role === roleFilter
          : true
      )
      .sort((a, b) => {
        if (roleOrder[a.role] !== roleOrder[b.role]) {
          return roleOrder[a.role] - roleOrder[b.role];
        }
        if ((a.grade ?? 0) !== (b.grade ?? 0)) {
          return (a.grade ?? 0) - (b.grade ?? 0);
        }
        if ((a.class_num ?? 0) !== (b.class_num ?? 0)) {
          return (a.class_num ?? 0) - (b.class_num ?? 0);
        }
        if ((a.student_num ?? 0) !== (b.student_num ?? 0)) {
          return (a.student_num ?? 0) - (b.student_num ?? 0);
        }
        return a.login_id.localeCompare(b.login_id);
      });

    res.json({ users: filtered.slice(0, 500).map(mapUser) });
  }
);

app.post(
  '/api/users/students/bulk',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { entries, defaultPassword } = req.body ?? {};
    const fallbackPass =
      typeof defaultPassword === 'string' && defaultPassword.trim().length >= 4
        ? defaultPassword.trim().slice(0, 32)
        : '1234';

    if (!Array.isArray(entries) || entries.length === 0 || entries.length > 200) {
      res
        .status(400)
        .json({ error: '등록할 학생 목록(1~200명)을 입력해 주세요.' });
      return;
    }

    const state = store.getState();
    const inserted: PortalUser[] = [];
    const skipped: Array<{ line: string; reason: string }> = [];
    const ts = store.now();

    for (const item of entries) {
      const rawId =
        typeof item?.studentId === 'string' ? item.studentId.trim() : '';
      const rawName =
        typeof item?.name === 'string' ? item.name.trim().slice(0, 32) : '';
      const rawPass =
        typeof item?.password === 'string' && item.password.trim().length >= 4
          ? item.password.trim().slice(0, 32)
          : fallbackPass;

      const parsed = parseStudentId(rawId);
      if (!parsed) {
        skipped.push({
          line: `${rawId} ${rawName}`.trim(),
          reason: '5자리 학번 형식 오류 (예: 30215)',
        });
        continue;
      }
      if (rawName.length < 2) {
        skipped.push({
          line: `${rawId} ${rawName}`.trim(),
          reason: '이름은 2자 이상이어야 합니다.',
        });
        continue;
      }
      if (
        user.role === 'homeroom' &&
        (parsed.grade !== user.grade || parsed.classNum !== user.classNum)
      ) {
        skipped.push({
          line: `${rawId} ${rawName}`.trim(),
          reason: `담당 학급(${user.grade}학년 ${user.classNum}반) 학생만 등록 가능합니다.`,
        });
        continue;
      }
      if (state.users.some((u) => u.login_id === parsed.studentId)) {
        skipped.push({
          line: `${parsed.studentId} ${rawName}`.trim(),
          reason: '이미 등록된 학번입니다.',
        });
        continue;
      }

      const created: StoredUser = {
        id: state.nextUserId++,
        role: 'student',
        login_id: parsed.studentId,
        name: rawName,
        password_hash: hashSecret(rawPass),
        grade: parsed.grade,
        class_num: parsed.classNum,
        student_num: parsed.studentNum,
        department: '학생',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      };
      state.users.push(created);
      inserted.push(mapUser(created));
    }

    if (inserted.length > 0) {
      store.save();
    }

    res.status(201).json({
      insertedCount: inserted.length,
      skipped,
      users: inserted,
    });
  }
);

app.post(
  '/api/users/teacher',
  requireAuth,
  requireRoles('admin'),
  (req: AuthedRequest, res) => {
    const { loginId, name, password, grade, classNum } = req.body ?? {};
    const cleanId = typeof loginId === 'string' ? loginId.trim() : '';
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
    const cleanPass = typeof password === 'string' ? password.trim() : '';
    const g = Number(grade);
    const c = Number(classNum);

    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanId)) {
      res
        .status(400)
        .json({ error: '교사 아이디는 영문·숫자 3~32자로 입력해 주세요.' });
      return;
    }
    if (cleanName.length < 2) {
      res.status(400).json({ error: '교사 이름을 2자 이상 입력해 주세요.' });
      return;
    }
    if (cleanPass.length < 4 || cleanPass.length > 64) {
      res.status(400).json({ error: '초기 비밀번호는 4자 이상 입력해 주세요.' });
      return;
    }
    if (
      !Number.isInteger(g) ||
      g < 1 ||
      g > 3 ||
      !Number.isInteger(c) ||
      c < 1 ||
      c > 20
    ) {
      res
        .status(400)
        .json({ error: '담당 학년(1~3)과 반(1~20)을 올바르게 선택해 주세요.' });
      return;
    }

    const state = store.getState();
    if (state.users.some((u) => u.login_id === cleanId)) {
      res.status(409).json({ error: '이미 사용 중인 교사 아이디입니다.' });
      return;
    }

    const ts = store.now();
    const created: StoredUser = {
      id: state.nextUserId++,
      role: 'homeroom',
      login_id: cleanId,
      name: cleanName,
      password_hash: hashSecret(cleanPass),
      grade: g,
      class_num: c,
      student_num: null,
      department: `${g}학년 ${c}반 담임`,
      is_active: 1,
      created_at: ts,
      updated_at: ts,
    };
    state.users.push(created);
    store.save();

    res.status(201).json({ user: mapUser(created) });
  }
);

app.post(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetId = Number(req.params.id);
    const { newPassword } = req.body ?? {};
    const cleanNew =
      typeof newPassword === 'string' && newPassword.trim().length >= 4
        ? newPassword.trim().slice(0, 64)
        : '';

    if (!Number.isInteger(targetId) || targetId <= 0 || !cleanNew) {
      res
        .status(400)
        .json({ error: '초기화할 새 비밀번호(4자 이상)를 입력해 주세요.' });
      return;
    }

    const target = store
      .getState()
      .users.find((u) => u.id === targetId && u.is_active === 1);
    if (!target) {
      res.status(404).json({ error: '대상 계정을 찾을 수 없습니다.' });
      return;
    }

    if (actor.role === 'homeroom') {
      if (
        target.role !== 'student' ||
        target.grade !== actor.grade ||
        target.class_num !== actor.classNum
      ) {
        res
          .status(403)
          .json({ error: '담당 학급 학생의 비밀번호만 초기화할 수 있습니다.' });
        return;
      }
    }

    target.password_hash = hashSecret(cleanNew);
    target.updated_at = store.now();
    store.save();
    res.json({ ok: true });
  }
);

app.delete(
  '/api/users/:id',
  requireAuth,
  requireRoles('admin'),
  (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: '잘못된 계정 번호입니다.' });
      return;
    }
    if (targetId === actor.id) {
      res
        .status(400)
        .json({ error: '현재 로그인된 총괄 관리자 계정은 삭제할 수 없습니다.' });
      return;
    }
    const state = store.getState();
    const idx = state.users.findIndex((u) => u.id === targetId);
    if (idx !== -1) {
      state.users.splice(idx, 1);
      store.save();
    }
    res.json({ ok: true });
  }
);

app.get(
  '/api/smartboard-config',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    let grade = Number(req.query.grade);
    let classNum = Number(req.query.classNum);

    if (actor.role === 'homeroom') {
      grade = actor.grade ?? 3;
      classNum = actor.classNum ?? 1;
    } else {
      grade = Number.isInteger(grade) && grade >= 1 && grade <= 3 ? grade : 3;
      classNum =
        Number.isInteger(classNum) && classNum >= 1 && classNum <= 20
          ? classNum
          : 1;
    }

    const key = `${grade}-${classNum}`;
    const state = store.getState();
    const existing = state.classBoards[key] ?? defaultClassBoard(grade, classNum);
    res.json({ config: mapClassBoard(existing) });
  }
);

app.patch(
  '/api/smartboard-config',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = req.body ?? {};
    let grade = Number(body.grade);
    let classNum = Number(body.classNum);

    if (actor.role === 'homeroom') {
      if (!actor.grade || !actor.classNum) {
        res.status(403).json({ error: '담당 학급 정보가 없는 교사 계정입니다.' });
        return;
      }
      if (
        (Number.isInteger(grade) && grade !== actor.grade) ||
        (Number.isInteger(classNum) && classNum !== actor.classNum)
      ) {
        res
          .status(403)
          .json({ error: '담당 학급의 전자칠판 설정만 수정할 수 있습니다.' });
        return;
      }
      grade = actor.grade;
      classNum = actor.classNum;
    } else {
      if (
        !Number.isInteger(grade) ||
        grade < 1 ||
        grade > 3 ||
        !Number.isInteger(classNum) ||
        classNum < 1 ||
        classNum > 20
      ) {
        res.status(400).json({ error: '올바른 학년(1~3)·반(1~20)을 선택해 주세요.' });
        return;
      }
    }

    const state = store.getState();
    const key = `${grade}-${classNum}`;
    const existing = state.classBoards[key] ?? defaultClassBoard(grade, classNum);

    if (typeof body.theme === 'string') {
      if (!VALID_BOARD_THEMES.has(body.theme as SmartboardThemeId)) {
        res.status(400).json({ error: '지원하지 않는 전자칠판 테마입니다.' });
        return;
      }
      existing.theme = body.theme as SmartboardThemeId;
    }
    if (typeof body.homeroomBanner === 'string') {
      existing.homeroom_banner = body.homeroomBanner.trim().slice(0, 140);
    }
    if (typeof body.dutyNumbers === 'string') {
      existing.duty_numbers = body.dutyNumbers.trim().slice(0, 120);
    }
    if (typeof body.timetableText === 'string') {
      existing.timetable_text = body.timetableText.trim().slice(0, 300);
    }
    existing.updated_at = store.now();
    state.classBoards[key] = existing;
    store.save();

    res.json({ config: mapClassBoard(existing) });
  }
);

app.get('/api/smartboard', (req, res) => {
  const grade = Number(req.query.grade);
  const classNum = Number(req.query.classNum);
  const safeGrade =
    Number.isInteger(grade) && grade >= 1 && grade <= 3 ? grade : 3;
  const safeClass =
    Number.isInteger(classNum) && classNum >= 1 && classNum <= 20
      ? classNum
      : 1;

  const state = store.getState();
  const settings = state.settings;
  const classKey = `${safeGrade}-${safeClass}`;
  const classBoard = mapClassBoard(
    state.classBoards[classKey] ?? defaultClassBoard(safeGrade, safeClass)
  );
  const gradeKey = String(safeGrade) as '1' | '2' | '3';
  const resolvedDday = settings.grade_ddays?.[gradeKey] ?? {
    title: settings.dday_title,
    date: settings.dday_date,
  };

  const sortNotices = (list: StoredNotice[]) =>
    list.sort((a, b) => {
      if (b.is_urgent !== a.is_urgent) return b.is_urgent - a.is_urgent;
      if (b.is_pinned !== a.is_pinned) return b.is_pinned - a.is_pinned;
      if (b.created_at !== a.created_at) {
        return b.created_at.localeCompare(a.created_at);
      }
      return b.id - a.id;
    });

  const mapBoardNotice = (r: StoredNotice) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    category: r.category,
    department: r.department,
    authorName: r.author_name,
    targetGrade: r.target_grade,
    targetClass: r.target_class,
    isPinned: r.is_pinned === 1,
    isUrgent: r.is_urgent === 1,
    dueDate: r.due_date,
    attachmentLabel: r.attachment_label,
    attachmentUrl: r.attachment_url,
    createdAt: r.created_at,
  });

  const publishedBoard = state.notices.filter(
    (n) => n.status === 'published' && n.show_on_board === 1
  );

  const schoolNotices = sortNotices(
    publishedBoard.filter(
      (n) =>
        n.target_grade === 0 ||
        (n.target_grade === safeGrade && n.target_class === 0)
    )
  )
    .slice(0, 12)
    .map(mapBoardNotice);

  const classNotices = sortNotices(
    publishedBoard.filter(
      (n) => n.target_grade === safeGrade && n.target_class === safeClass
    )
  )
    .slice(0, 12)
    .map(mapBoardNotice);

  const combinedNotices = [...classNotices, ...schoolNotices];

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingDeadlines = combinedNotices
    .filter((n) => n.dueDate && n.dueDate >= todayIso)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
    .slice(0, 6);

  res.json({
    schoolName: settings.school_name,
    academicYear: settings.academic_year,
    semester: settings.semester,
    grade: safeGrade,
    classNum: safeClass,
    theme: classBoard.theme,
    ddayTitle: resolvedDday.title,
    ddayDate: resolvedDday.date,
    lunchMenu: settings.lunch_menu,
    smartboardBanner: settings.smartboard_banner,
    homeroomBanner: classBoard.homeroomBanner,
    dutyNumbers: classBoard.dutyNumbers,
    timetableText: classBoard.timetableText,
    generatedAt: new Date().toISOString(),
    schoolNotices,
    classNotices,
    upcomingDeadlines,
    notices: combinedNotices,
  });
});

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;
  return 3000;
}

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const isDev =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev' ||
    !hasDistBuild;

  if (isDev) {
    // Clear any previously installed dev service worker so mobile browsers
    // immediately drop stale caches and show live updates on reload.
    const cleanupSwScript = `
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => client.navigate(client.url));
      })
  );
});
`.trim();
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
      res.send(cleanupSwScript);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js')
          ) {
            res.setHeader('Cache-Control', 'no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = resolvePort();
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `HiCampus server listening on http://0.0.0.0:${port} (${isDev ? 'dev' : 'prod'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
