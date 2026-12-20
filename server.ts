import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  hashSecret,
  parseStudentId,
  sanitizeHttpUrl,
  signSessionToken,
  timingSafeEqualText,
  verifySecret,
} from './server/security.ts';
import {
  bootstrapAdminAccount,
  createNoticeRow,
  createUserRow,
  defaultClassBoardConfig,
  deleteNoticeRow,
  deleteUserRow,
  ensureSchoolSettings,
  findActiveUserById,
  findActiveUserByLoginId,
  findAnyUserByLoginId,
  findNoticeById,
  getClassBoardRow,
  hasActiveAdmin,
  listActiveUsers,
  listAllNotices,
  listPublishedBoardNotices,
  mapDbClassBoard,
  mapDbNotice,
  mapDbSettings,
  mapDbUser,
  updateNoticeRow,
  updateSchoolSettingsRow,
  updateUserPasswordHash,
  upsertClassBoardRow,
} from './src/db/repository.ts';
import {
  requireAuth,
  requireRoles,
  type AuthedRequest,
} from './src/middleware/auth.ts';
import {
  NOTICE_CATEGORIES,
  SMARTBOARD_THEMES,
  type NoticeCategory,
  type PortalUser,
  type SmartboardThemeId,
  type UserRole,
} from './src/types/portal.ts';

const VALID_BOARD_THEMES = new Set<SmartboardThemeId>(
  SMARTBOARD_THEMES.map((t) => t.id)
);

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

function handleServerError(res: Response, label: string, error: unknown): void {
  console.error(`[API] ${label}:`, error);
  const message =
    error instanceof Error && error.message
      ? error.message
      : '서버 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  res.status(500).json({ error: message });
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'hicampus' });
});

app.get('/api/bootstrap/status', async (_req, res) => {
  try {
    const [settingsRow, initialized] = await Promise.all([
      ensureSchoolSettings(),
      hasActiveAdmin(),
    ]);
    const settings = mapDbSettings(settingsRow);
    res.json({
      initialized,
      schoolName: settings.schoolName,
      academicYear: settings.academicYear,
      semester: settings.semester,
      hasEnvAdminOverride: settings.hasEnvAdminOverride,
      hasDeptCode: settings.hasDeptCode,
    });
  } catch (error) {
    handleServerError(res, 'GET /api/bootstrap/status', error);
  }
});

app.post('/api/auth/bootstrap-admin', async (req, res) => {
  try {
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

    const result = await bootstrapAdminAccount({
      schoolName: cleanSchool,
      adminId: cleanAdminId,
      adminName: cleanAdminName,
      password: cleanPassword,
      deptCode: cleanDeptCode,
      seedSamples: seedSamples === true,
    });

    if (!result) {
      res.status(409).json({
        error: '이미 총괄 관리자 계정이 설정되어 있습니다. 로그인 화면을 이용해 주세요.',
      });
      return;
    }

    const user = mapDbUser(result.admin);
    const token = signSessionToken(
      {
        userId: user.id,
        role: user.role,
        loginId: user.loginId,
      },
      result.settings.sessionSecret
    );
    res.setHeader('Set-Cookie', buildSessionCookie(token, isHttpsRequest(req)));
    res.status(201).json({
      token,
      user,
      settings: mapDbSettings(result.settings),
    });
  } catch (error) {
    handleServerError(res, 'POST /api/auth/bootstrap-admin', error);
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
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

    const [row, settingsRow] = await Promise.all([
      findActiveUserByLoginId(cleanId),
      ensureSchoolSettings(),
    ]);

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
      passwordValid = verifySecret(cleanPass, row.passwordHash);
    }

    if (!passwordValid) {
      res
        .status(401)
        .json({ error: '학번(아이디), 이름 또는 비밀번호가 일치하지 않습니다.' });
      return;
    }

    const user = mapDbUser(row);
    const token = signSessionToken(
      {
        userId: user.id,
        role: user.role,
        loginId: user.loginId,
      },
      settingsRow.sessionSecret
    );
    res.setHeader('Set-Cookie', buildSessionCookie(token, isHttpsRequest(req)));
    res.json({ token, user, settings: mapDbSettings(settingsRow) });
  } catch (error) {
    handleServerError(res, 'POST /api/auth/login', error);
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', buildClearSessionCookie(isHttpsRequest(req)));
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const settingsRow = await ensureSchoolSettings();
    res.json({
      token: req.authToken,
      user: req.authUser,
      settings: mapDbSettings(settingsRow),
    });
  } catch (error) {
    handleServerError(res, 'GET /api/auth/me', error);
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  try {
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

    const row = await findActiveUserById(user.id);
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

    if (!verifySecret(cleanCurrent, row.passwordHash)) {
      res.status(400).json({ error: '현재 비밀번호가 일치하지 않습니다.' });
      return;
    }

    await updateUserPasswordHash(user.id, hashSecret(cleanNew));
    res.json({ ok: true });
  } catch (error) {
    handleServerError(res, 'POST /api/auth/change-password', error);
  }
});

app.get('/api/settings', requireAuth, async (_req, res) => {
  try {
    const settingsRow = await ensureSchoolSettings();
    res.json({ settings: mapDbSettings(settingsRow) });
  } catch (error) {
    handleServerError(res, 'GET /api/settings', error);
  }
});

app.patch(
  '/api/settings',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res) => {
    try {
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

      const current = await ensureSchoolSettings();
      const patch: Parameters<typeof updateSchoolSettingsRow>[0] = {};

      if (typeof schoolName === 'string' && schoolName.trim().length >= 2) {
        patch.schoolName = schoolName.trim().slice(0, 40);
      }
      if (
        typeof academicYear === 'number' &&
        academicYear >= 2024 &&
        academicYear <= 2040
      ) {
        patch.academicYear = Math.floor(academicYear);
      }
      if (semester === '1학기' || semester === '2학기' || semester === '방학중') {
        patch.semester = semester;
      }
      if (typeof ddayTitle === 'string' && ddayTitle.trim().length >= 1) {
        patch.ddayTitle = ddayTitle.trim().slice(0, 60);
      }
      if (isValidIsoDate(ddayDate)) {
        patch.ddayDate = ddayDate.trim();
      }
      if (gradeDdays && typeof gradeDdays === 'object') {
        const nextGradeDdays = { ...current.gradeDdays };
        for (const gk of ['1', '2', '3'] as const) {
          const entry = (gradeDdays as Record<string, unknown>)[gk];
          if (entry && typeof entry === 'object') {
            const rec = entry as Record<string, unknown>;
            const nextTitle =
              typeof rec.title === 'string' && rec.title.trim().length >= 1
                ? rec.title.trim().slice(0, 60)
                : nextGradeDdays[gk].title;
            const nextDate = isValidIsoDate(rec.date)
              ? rec.date.trim()
              : nextGradeDdays[gk].date;
            nextGradeDdays[gk] = { title: nextTitle, date: nextDate };
          }
        }
        patch.gradeDdays = nextGradeDdays;
        patch.ddayTitle = nextGradeDdays['3'].title;
        patch.ddayDate = nextGradeDdays['3'].date;
      }
      if (typeof lunchMenu === 'string') {
        patch.lunchMenu = lunchMenu.trim().slice(0, 260);
      }
      if (typeof smartboardBanner === 'string') {
        patch.smartboardBanner = smartboardBanner.trim().slice(0, 140);
      }
      if (typeof newDeptCode === 'string' && newDeptCode.trim().length > 0) {
        if (newDeptCode.trim().length < 4 || newDeptCode.trim().length > 32) {
          res.status(400).json({ error: '부서 확인코드는 4~32자로 입력해 주세요.' });
          return;
        }
        patch.deptCodeHash = hashSecret(newDeptCode.trim());
      }

      const updated = await updateSchoolSettingsRow(patch);
      res.json({ settings: mapDbSettings(updated) });
    } catch (error) {
      handleServerError(res, 'PATCH /api/settings', error);
    }
  }
);

app.get('/api/notices', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const statusQuery =
      typeof req.query.status === 'string' ? req.query.status : 'published';
    const categoryQuery =
      typeof req.query.category === 'string' ? req.query.category : '';
    const searchQuery =
      typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const allNotices = await listAllNotices();
    const filtered = allNotices.filter((n) => {
      if (user.role === 'student') {
        if (n.status !== 'published') return false;
        const matchesTarget =
          n.targetGrade === 0 ||
          (n.targetGrade === user.grade &&
            (n.targetClass === 0 || n.targetClass === user.classNum));
        if (!matchesTarget) return false;
      } else if (user.role === 'homeroom') {
        if (n.status !== 'published') return false;
        const matchesTarget =
          n.targetGrade === 0 ||
          (n.targetGrade === user.grade &&
            (n.targetClass === 0 || n.targetClass === user.classNum)) ||
          n.authorUserId === user.id;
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
          `${n.title} ${n.content} ${n.department} ${n.authorName}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }

      return true;
    });

    const pendingCount =
      user.role === 'admin'
        ? allNotices.filter((n) => n.status === 'pending').length
        : 0;

    res.json({
      notices: filtered.slice(0, 100).map(mapDbNotice),
      pendingCount,
    });
  } catch (error) {
    handleServerError(res, 'GET /api/notices', error);
  }
});

app.post(
  '/api/notices',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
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

      const created = await createNoticeRow({
        title: cleanTitle,
        content: cleanContent,
        category: cleanCategory,
        department: cleanDept,
        authorName: user.name,
        authorUserId: user.id,
        targetGrade: finalGrade,
        targetClass: finalClass,
        isPinned: Boolean(isPinned),
        isUrgent: Boolean(isUrgent),
        showOnBoard: showOnBoard !== false,
        dueDate: cleanDue,
        attachmentLabel: cleanAttachLabel,
        attachmentUrl: safeUrl,
        status: 'published',
      });

      res.status(201).json({ notice: mapDbNotice(created) });
    } catch (error) {
      handleServerError(res, 'POST /api/notices', error);
    }
  }
);

app.patch(
  '/api/notices/:id',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const noticeId = Number(req.params.id);
      if (!Number.isInteger(noticeId) || noticeId <= 0) {
        res.status(400).json({ error: '잘못된 공지 번호입니다.' });
        return;
      }

      const existing = await findNoticeById(noticeId);
      if (!existing) {
        res.status(404).json({ error: '공지를 찾을 수 없습니다.' });
        return;
      }

      if (user.role === 'homeroom' && existing.authorUserId !== user.id) {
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

      const patch: Parameters<typeof updateNoticeRow>[1] = {};

      if (typeof title === 'string' && title.trim().length >= 2) {
        patch.title = title.trim().slice(0, 120);
      }
      if (typeof content === 'string' && content.trim().length >= 2) {
        patch.content = content.trim().slice(0, 4000);
      }
      if (NOTICE_CATEGORIES.includes(category)) {
        patch.category = category;
      }
      if (typeof isPinned === 'boolean') patch.isPinned = isPinned;
      if (typeof isUrgent === 'boolean') patch.isUrgent = isUrgent;
      if (typeof showOnBoard === 'boolean') patch.showOnBoard = showOnBoard;

      if (
        user.role === 'admin' &&
        (status === 'published' ||
          status === 'pending' ||
          status === 'rejected' ||
          status === 'archived')
      ) {
        patch.status = status;
      }

      if (user.role === 'admin') {
        let nextGrade = existing.targetGrade;
        if (
          Number.isInteger(targetGrade) &&
          targetGrade >= 0 &&
          targetGrade <= 3
        ) {
          nextGrade = targetGrade;
          patch.targetGrade = targetGrade;
        }
        if (nextGrade === 0) {
          patch.targetClass = 0;
        } else if (
          Number.isInteger(targetClass) &&
          targetClass >= 0 &&
          targetClass <= 20
        ) {
          patch.targetClass = targetClass;
        }
      }

      if (dueDate === null || dueDate === '') {
        patch.dueDate = null;
      } else if (isValidIsoDate(dueDate)) {
        patch.dueDate = dueDate.trim();
      }

      const updated = await updateNoticeRow(noticeId, patch);
      if (!updated) {
        res.status(404).json({ error: '공지를 찾을 수 없습니다.' });
        return;
      }
      res.json({ notice: mapDbNotice(updated) });
    } catch (error) {
      handleServerError(res, 'PATCH /api/notices/:id', error);
    }
  }
);

app.delete(
  '/api/notices/:id',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const noticeId = Number(req.params.id);
      if (!Number.isInteger(noticeId) || noticeId <= 0) {
        res.status(400).json({ error: '잘못된 공지 번호입니다.' });
        return;
      }

      const existing = await findNoticeById(noticeId);
      if (!existing) {
        res.status(404).json({ error: '공지를 찾을 수 없습니다.' });
        return;
      }
      if (user.role === 'homeroom' && existing.authorUserId !== user.id) {
        res
          .status(403)
          .json({ error: '본인이 작성한 학급 공지만 삭제할 수 있습니다.' });
        return;
      }
      await deleteNoticeRow(noticeId);
      res.json({ ok: true });
    } catch (error) {
      handleServerError(res, 'DELETE /api/notices/:id', error);
    }
  }
);

app.post('/api/department-requests', async (req, res) => {
  try {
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

    const settings = await ensureSchoolSettings();
    const envDeptCode = process.env.DEPT_SUBMIT_CODE?.trim();
    const providedCode = typeof deptCode === 'string' ? deptCode.trim() : '';

    if (!providedCode) {
      res.status(401).json({ error: '부서 확인코드를 입력해 주세요.' });
      return;
    }

    let codeOk = false;
    if (envDeptCode) {
      codeOk = timingSafeEqualText(providedCode, envDeptCode);
    } else if (settings.deptCodeHash) {
      codeOk = verifySecret(providedCode, settings.deptCodeHash);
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

    const created = await createNoticeRow({
      title: cleanTitle,
      content: cleanContent,
      category: allowedCategory,
      department: cleanDept,
      authorName: cleanAuthor,
      authorUserId: null,
      targetGrade: finalGrade,
      targetClass: finalClass,
      isPinned: false,
      isUrgent: Boolean(isUrgent),
      showOnBoard: showOnBoard !== false,
      dueDate: cleanDue,
      attachmentLabel: cleanAttachLabel,
      attachmentUrl: safeUrl,
      status: 'pending',
    });

    res.status(201).json({
      ok: true,
      requestId: created.id,
      message:
        '안내 요청이 접수되었습니다. 총괄 교사 승인 후 학생 앱과 전자칠판에 게시됩니다.',
    });
  } catch (error) {
    handleServerError(res, 'POST /api/department-requests', error);
  }
});

app.get(
  '/api/users',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const activeUsers = await listActiveUsers();

      if (user.role === 'homeroom') {
        const classStudents = activeUsers
          .filter(
            (u) =>
              u.role === 'student' &&
              u.grade === user.grade &&
              u.classNum === user.classNum
          )
          .sort((a, b) => (a.studentNum ?? 0) - (b.studentNum ?? 0));
        res.json({ users: classStudents.map(mapDbUser) });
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
          const ra = roleOrder[a.role as UserRole] ?? 9;
          const rb = roleOrder[b.role as UserRole] ?? 9;
          if (ra !== rb) return ra - rb;
          if ((a.grade ?? 0) !== (b.grade ?? 0)) {
            return (a.grade ?? 0) - (b.grade ?? 0);
          }
          if ((a.classNum ?? 0) !== (b.classNum ?? 0)) {
            return (a.classNum ?? 0) - (b.classNum ?? 0);
          }
          if ((a.studentNum ?? 0) !== (b.studentNum ?? 0)) {
            return (a.studentNum ?? 0) - (b.studentNum ?? 0);
          }
          return a.loginId.localeCompare(b.loginId);
        });

      res.json({ users: filtered.slice(0, 500).map(mapDbUser) });
    } catch (error) {
      handleServerError(res, 'GET /api/users', error);
    }
  }
);

app.post(
  '/api/users/students/bulk',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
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

      const existingUsers = await listActiveUsers();
      const existingLoginIds = new Set(existingUsers.map((u) => u.loginId));
      const inserted: PortalUser[] = [];
      const skipped: Array<{ line: string; reason: string }> = [];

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
        if (
          existingLoginIds.has(parsed.studentId) ||
          (await findAnyUserByLoginId(parsed.studentId))
        ) {
          skipped.push({
            line: `${parsed.studentId} ${rawName}`.trim(),
            reason: '이미 등록된 학번입니다.',
          });
          continue;
        }

        const created = await createUserRow({
          role: 'student',
          loginId: parsed.studentId,
          name: rawName,
          passwordHash: hashSecret(rawPass),
          grade: parsed.grade,
          classNum: parsed.classNum,
          studentNum: parsed.studentNum,
          department: '학생',
        });
        existingLoginIds.add(parsed.studentId);
        inserted.push(mapDbUser(created));
      }

      res.status(201).json({
        insertedCount: inserted.length,
        skipped,
        users: inserted,
      });
    } catch (error) {
      handleServerError(res, 'POST /api/users/students/bulk', error);
    }
  }
);

app.post(
  '/api/users/teacher',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res) => {
    try {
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

      const duplicate = await findAnyUserByLoginId(cleanId);
      if (duplicate) {
        res.status(409).json({ error: '이미 사용 중인 교사 아이디입니다.' });
        return;
      }

      const created = await createUserRow({
        role: 'homeroom',
        loginId: cleanId,
        name: cleanName,
        passwordHash: hashSecret(cleanPass),
        grade: g,
        classNum: c,
        studentNum: null,
        department: `${g}학년 ${c}반 담임`,
      });

      res.status(201).json({ user: mapDbUser(created) });
    } catch (error) {
      handleServerError(res, 'POST /api/users/teacher', error);
    }
  }
);

app.post(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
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

      const target = await findActiveUserById(targetId);
      if (!target) {
        res.status(404).json({ error: '대상 계정을 찾을 수 없습니다.' });
        return;
      }

      if (actor.role === 'homeroom') {
        if (
          target.role !== 'student' ||
          target.grade !== actor.grade ||
          target.classNum !== actor.classNum
        ) {
          res
            .status(403)
            .json({ error: '담당 학급 학생의 비밀번호만 초기화할 수 있습니다.' });
          return;
        }
      }

      await updateUserPasswordHash(targetId, hashSecret(cleanNew));
      res.json({ ok: true });
    } catch (error) {
      handleServerError(res, 'POST /api/users/:id/reset-password', error);
    }
  }
);

app.delete(
  '/api/users/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res) => {
    try {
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
      await deleteUserRow(targetId);
      res.json({ ok: true });
    } catch (error) {
      handleServerError(res, 'DELETE /api/users/:id', error);
    }
  }
);

app.get(
  '/api/smartboard-config',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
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

      const existing = await getClassBoardRow(grade, classNum);
      res.json({
        config: existing
          ? mapDbClassBoard(existing)
          : defaultClassBoardConfig(grade, classNum),
      });
    } catch (error) {
      handleServerError(res, 'GET /api/smartboard-config', error);
    }
  }
);

app.patch(
  '/api/smartboard-config',
  requireAuth,
  requireRoles('admin', 'homeroom'),
  async (req: AuthedRequest, res) => {
    try {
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

      const existingRow = await getClassBoardRow(grade, classNum);
      const existing = existingRow
        ? mapDbClassBoard(existingRow)
        : defaultClassBoardConfig(grade, classNum);

      let nextTheme = existing.theme;
      if (typeof body.theme === 'string') {
        if (!VALID_BOARD_THEMES.has(body.theme as SmartboardThemeId)) {
          res.status(400).json({ error: '지원하지 않는 전자칠판 테마입니다.' });
          return;
        }
        nextTheme = body.theme as SmartboardThemeId;
      }

      const saved = await upsertClassBoardRow({
        grade,
        classNum,
        theme: nextTheme,
        homeroomBanner:
          typeof body.homeroomBanner === 'string'
            ? body.homeroomBanner.trim().slice(0, 140)
            : existing.homeroomBanner,
        dutyNumbers:
          typeof body.dutyNumbers === 'string'
            ? body.dutyNumbers.trim().slice(0, 120)
            : existing.dutyNumbers,
        timetableText:
          typeof body.timetableText === 'string'
            ? body.timetableText.trim().slice(0, 300)
            : existing.timetableText,
      });

      res.json({ config: mapDbClassBoard(saved) });
    } catch (error) {
      handleServerError(res, 'PATCH /api/smartboard-config', error);
    }
  }
);

app.get('/api/smartboard', async (req, res) => {
  try {
    const grade = Number(req.query.grade);
    const classNum = Number(req.query.classNum);
    const safeGrade =
      Number.isInteger(grade) && grade >= 1 && grade <= 3 ? grade : 3;
    const safeClass =
      Number.isInteger(classNum) && classNum >= 1 && classNum <= 20
        ? classNum
        : 1;

    const [settingsRow, boardRow, publishedBoard] = await Promise.all([
      ensureSchoolSettings(),
      getClassBoardRow(safeGrade, safeClass),
      listPublishedBoardNotices(),
    ]);

    const classBoard = boardRow
      ? mapDbClassBoard(boardRow)
      : defaultClassBoardConfig(safeGrade, safeClass);
    const gradeKey = String(safeGrade) as '1' | '2' | '3';
    const resolvedDday = settingsRow.gradeDdays?.[gradeKey] ?? {
      title: settingsRow.ddayTitle,
      date: settingsRow.ddayDate,
    };

    const mapBoardNotice = (r: (typeof publishedBoard)[number]) => {
      const mapped = mapDbNotice(r);
      return {
        id: mapped.id,
        title: mapped.title,
        content: mapped.content,
        category: mapped.category,
        department: mapped.department,
        authorName: mapped.authorName,
        targetGrade: mapped.targetGrade,
        targetClass: mapped.targetClass,
        isPinned: mapped.isPinned,
        isUrgent: mapped.isUrgent,
        dueDate: mapped.dueDate,
        attachmentLabel: mapped.attachmentLabel,
        attachmentUrl: mapped.attachmentUrl,
        createdAt: mapped.createdAt,
      };
    };

    const schoolNotices = publishedBoard
      .filter(
        (n) =>
          n.targetGrade === 0 ||
          (n.targetGrade === safeGrade && n.targetClass === 0)
      )
      .slice(0, 12)
      .map(mapBoardNotice);

    const classNotices = publishedBoard
      .filter(
        (n) => n.targetGrade === safeGrade && n.targetClass === safeClass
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
      schoolName: settingsRow.schoolName,
      academicYear: settingsRow.academicYear,
      semester: settingsRow.semester,
      grade: safeGrade,
      classNum: safeClass,
      theme: classBoard.theme,
      ddayTitle: resolvedDday.title,
      ddayDate: resolvedDday.date,
      lunchMenu: settingsRow.lunchMenu,
      smartboardBanner: settingsRow.smartboardBanner,
      homeroomBanner: classBoard.homeroomBanner,
      dutyNumbers: classBoard.dutyNumbers,
      timetableText: classBoard.timetableText,
      generatedAt: new Date().toISOString(),
      schoolNotices,
      classNotices,
      upcomingDeadlines,
      notices: combinedNotices,
    });
  } catch (error) {
    handleServerError(res, 'GET /api/smartboard', error);
  }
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
