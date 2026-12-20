import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Monitor,
  Plus,
  QrCode,
  Save,
  Trash2,
  Utensils,
} from 'lucide-react';
import { apiFetch, ApiError, isSafeHttpUrl } from '../lib/api.ts';
import {
  SMARTBOARD_THEMES,
  type ClassBoardConfig,
  type GradeDdaysMap,
  type NoticeItem,
  type PortalUser,
  type SchoolSettings,
  type SmartboardPayload,
  type SmartboardThemeId,
} from '../types/portal.ts';
import {
  buildDemoSmartboardPayload,
  SmartboardCanvas,
} from './SmartboardCanvas.tsx';

interface SmartboardManagerPanelProps {
  token: string;
  user: PortalUser;
  settings: SchoolSettings;
  notices: NoticeItem[];
  onSettingsUpdated: (settings: SchoolSettings) => void;
  onNoticesChanged: () => Promise<void>;
  onOpenSmartboard: (grade: number, classNum: number, demo?: boolean) => void;
  onOpenGlobalCompose: () => void;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function SmartboardManagerPanel({
  token,
  user,
  settings,
  notices,
  onSettingsUpdated,
  onNoticesChanged,
  onOpenSmartboard,
  onOpenGlobalCompose,
  onFeedback,
}: SmartboardManagerPanelProps) {
  const isAdmin = user.role === 'admin';

  // Target class being configured
  const [grade, setGrade] = useState<number>(user.grade ?? 3);
  const [classNum, setClassNum] = useState<number>(user.classNum ?? 2);

  // Per-class config state
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingClass, setSavingClass] = useState(false);
  const [theme, setTheme] = useState<SmartboardThemeId>('clean-white');
  const [timetableText, setTimetableText] = useState('');
  const [dutyNumbers, setDutyNumbers] = useState('');
  const [homeroomBanner, setHomeroomBanner] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Inline 16:9 live preview toggle (defaults to Demo when class has no notices yet so layout is immediately clear)
  const [previewMode, setPreviewMode] = useState<'demo' | 'live'>('demo');
  const [now, setNow] = useState(() => new Date());

  // Quick class-specific notice form
  const [classTitle, setClassTitle] = useState('');
  const [classContent, setClassContent] = useState('');
  const [classDueDate, setClassDueDate] = useState('');
  const [classFormLabel, setClassFormLabel] = useState('');
  const [classFormUrl, setClassFormUrl] = useState('');
  const [classUrgent, setClassUrgent] = useState(false);
  const [postingClassNotice, setPostingClassNotice] = useState(false);

  // School-wide smartboard settings (admin only)
  const [gradeDdays, setGradeDdays] = useState<GradeDdaysMap>(settings.gradeDdays);
  const [lunchMenu, setLunchMenu] = useState(settings.lunchMenu);
  const [schoolBanner, setSchoolBanner] = useState(settings.smartboardBanner);
  const [savingGlobal, setSavingGlobal] = useState(false);

  useEffect(() => {
    setGradeDdays(settings.gradeDdays);
    setLunchMenu(settings.lunchMenu);
    setSchoolBanner(settings.smartboardBanner);
  }, [settings]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadClassConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await apiFetch<{ config: ClassBoardConfig }>(
        `/api/smartboard-config?grade=${grade}&classNum=${classNum}`,
        { token }
      );
      setTheme(res.config.theme);
      setTimetableText(res.config.timetableText);
      setDutyNumbers(res.config.dutyNumbers);
      setHomeroomBanner(res.config.homeroomBanner);
    } catch (err) {
      onFeedback(
        'err',
        err instanceof ApiError
          ? err.message
          : '학급 전자칠판 설정을 불러오지 못했습니다.'
      );
    } finally {
      setLoadingConfig(false);
    }
  }, [grade, classNum, token, onFeedback]);

  useEffect(() => {
    void loadClassConfig();
  }, [loadClassConfig]);

  const boardUrl = useMemo(() => {
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set('mode', 'board');
    url.searchParams.set('grade', String(grade));
    url.searchParams.set('class', String(classNum));
    return url.toString();
  }, [grade, classNum]);

  const classBoardNotices = useMemo(
    () =>
      notices.filter(
        (n) =>
          n.status === 'published' &&
          n.showOnBoard &&
          n.targetGrade === grade &&
          n.targetClass === classNum
      ),
    [notices, grade, classNum]
  );

  const schoolBoardNotices = useMemo(
    () =>
      notices.filter(
        (n) =>
          n.status === 'published' &&
          n.showOnBoard &&
          (n.targetGrade === 0 || (n.targetGrade === grade && n.targetClass === 0))
      ),
    [notices, grade]
  );

  // Live 16:9 preview payload reflecting current edits immediately
  const previewPayload: SmartboardPayload = useMemo(() => {
    if (previewMode === 'demo') {
      const base = buildDemoSmartboardPayload(
        grade,
        classNum,
        settings.schoolName,
        theme
      );
      return {
        ...base,
        timetableText: timetableText.trim() || base.timetableText,
        dutyNumbers: dutyNumbers.trim() || base.dutyNumbers,
        homeroomBanner: homeroomBanner.trim() || base.homeroomBanner,
        lunchMenu: lunchMenu.trim() || base.lunchMenu,
      };
    }

    const gradeKey = String(grade) as '1' | '2' | '3';
    const dday = gradeDdays[gradeKey] ?? {
      title: settings.ddayTitle,
      date: settings.ddayDate,
    };
    const combined = [...classBoardNotices, ...schoolBoardNotices];
    const upcomingDeadlines = combined
      .filter((n) => Boolean(n.dueDate))
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));

    return {
      schoolName: settings.schoolName,
      academicYear: settings.academicYear,
      semester: settings.semester,
      grade,
      classNum,
      theme,
      ddayTitle: dday.title,
      ddayDate: dday.date,
      lunchMenu,
      smartboardBanner: schoolBanner,
      homeroomBanner,
      dutyNumbers,
      timetableText,
      generatedAt: now.toISOString(),
      schoolNotices: schoolBoardNotices,
      classNotices: classBoardNotices,
      upcomingDeadlines,
      notices: combined,
    };
  }, [
    previewMode,
    grade,
    classNum,
    settings,
    theme,
    timetableText,
    dutyNumbers,
    homeroomBanner,
    lunchMenu,
    schoolBanner,
    gradeDdays,
    classBoardNotices,
    schoolBoardNotices,
    now,
  ]);

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(boardUrl);
      setCopiedUrl(true);
      onFeedback('ok', `${grade}학년 ${classNum}반 전자칠판 주소를 복사했습니다.`);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onFeedback('err', '주소 복사에 실패했습니다. 직접 선택해 복사해 주세요.');
    }
  }

  async function handleSaveClassBoard(e: React.FormEvent) {
    e.preventDefault();
    setSavingClass(true);
    try {
      await apiFetch<{ config: ClassBoardConfig }>('/api/smartboard-config', {
        method: 'PATCH',
        token,
        body: {
          grade,
          classNum,
          theme,
          timetableText,
          dutyNumbers,
          homeroomBanner,
        },
      });
      onFeedback('ok', `${grade}학년 ${classNum}반 전자칠판 디자인·구성을 저장했습니다.`);
    } catch (err) {
      onFeedback(
        'err',
        err instanceof ApiError
          ? err.message
          : '학급 전자칠판 저장에 실패했습니다.'
      );
    } finally {
      setSavingClass(false);
    }
  }

  async function handleCreateClassNotice(e: React.FormEvent) {
    e.preventDefault();
    setPostingClassNotice(true);
    try {
      await apiFetch('/api/notices', {
        method: 'POST',
        token,
        body: {
          title: classTitle,
          content: classContent,
          category: '학급공지',
          department: `${grade}학년 ${classNum}반 담임`,
          targetGrade: grade,
          targetClass: classNum,
          isPinned: true,
          isUrgent: classUrgent,
          showOnBoard: true,
          dueDate: classDueDate || null,
          attachmentLabel: classFormLabel || (classFormUrl ? '신청서 작성' : null),
          attachmentUrl: classFormUrl || null,
        },
      });
      setClassTitle('');
      setClassContent('');
      setClassDueDate('');
      setClassFormLabel('');
      setClassFormUrl('');
      setClassUrgent(false);
      await onNoticesChanged();
      setPreviewMode('live');
      onFeedback('ok', `${grade}학년 ${classNum}반 전자칠판 안내를 등록했습니다.`);
    } catch (err) {
      onFeedback(
        'err',
        err instanceof ApiError ? err.message : '반 안내 등록에 실패했습니다.'
      );
    } finally {
      setPostingClassNotice(false);
    }
  }

  async function handleDeleteNotice(noticeId: number) {
    try {
      await apiFetch(`/api/notices/${noticeId}`, {
        method: 'DELETE',
        token,
      });
      await onNoticesChanged();
      onFeedback('ok', '안내를 삭제했습니다.');
    } catch (err) {
      onFeedback(
        'err',
        err instanceof ApiError ? err.message : '안내 삭제에 실패했습니다.'
      );
    }
  }

  async function handleSaveGlobalBoard(e: React.FormEvent) {
    e.preventDefault();
    setSavingGlobal(true);
    try {
      const res = await apiFetch<{ settings: SchoolSettings }>('/api/settings', {
        method: 'PATCH',
        token,
        body: {
          gradeDdays,
          lunchMenu,
          smartboardBanner: schoolBanner,
        },
      });
      onSettingsUpdated(res.settings);
      onFeedback('ok', '학교 전체 전자칠판 공통 설정을 저장했습니다.');
    } catch (err) {
      onFeedback(
        'err',
        err instanceof ApiError ? err.message : '공통 설정 저장에 실패했습니다.'
      );
    } finally {
      setSavingGlobal(false);
    }
  }

  function updateGradeDday(
    gk: '1' | '2' | '3',
    field: 'title' | 'date',
    value: string
  ) {
    setGradeDdays((prev) => ({
      ...prev,
      [gk]: {
        ...prev[gk],
        [field]: value,
      },
    }));
  }

  return (
    <div className="space-y-5">
      {/* 1. Real 16:9 Horizontal Classroom Smartboard Live Preview */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {grade}학년 {classNum}반 전자칠판 16:9 가로 미리보기
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              실제 교실 전자칠판에 뜨는 가로 비율 그대로입니다. 공지를 터치하면 QR 팝업도 바로 테스트할 수 있습니다.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-2 shrink-0">
            {isAdmin && (
              <>
                <select
                  aria-label="관리할 학년"
                  value={grade}
                  onChange={(e) => setGrade(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
                >
                  <option value={1}>1학년</option>
                  <option value={2}>2학년</option>
                  <option value={3}>3학년</option>
                </select>
                <select
                  aria-label="관리할 반"
                  value={classNum}
                  onChange={(e) => setClassNum(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
                >
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((c) => (
                    <option key={c} value={c}>
                      {c}반
                    </option>
                  ))}
                </select>
              </>
            )}

            <div className="inline-flex p-0.5 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setPreviewMode('demo')}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  previewMode === 'demo'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                예시 채움
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('live')}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  previewMode === 'live'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                실제 입력
              </button>
            </div>
          </div>
        </div>

        {/* True 16:9 Scaled Horizontal Monitor Frame */}
        <div className="rounded-xl overflow-hidden border-2 border-slate-800 shadow-md bg-slate-900">
          <SmartboardCanvas
            data={previewPayload}
            themeId={theme}
            now={now}
            isDemo={previewMode === 'demo'}
            fitMode="width"
          />
        </div>

        {/* Quick Actions & Classroom Display Guide */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500">
                교실 전자칠판 전용 주소 (로그인 불필요 · 1분 자동 갱신)
              </p>
              <p className="text-xs font-mono-tabular text-slate-800 truncate mt-0.5">
                {boardUrl}
              </p>
            </div>
            <div className="flex items-center flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedUrl ? '복사됨' : '주소 복사'}
              </button>
              <button
                type="button"
                onClick={() => onOpenSmartboard(grade, classNum, previewMode === 'demo')}
                className="h-9 px-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                크게 보기 (전체화면)
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/70 text-[11px] text-slate-600 leading-relaxed flex items-start gap-2">
            <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              <strong>교실 칠판에 띄우는 방법:</strong> 교실 PC 또는 전자칠판 크롬 브라우저에 위 반 전용 주소를 북마크·시작페이지로 등록해 두고 <strong className="font-mono-tabular">F11</strong>(전체화면)만 누르시면 로그인 없이 하루 종일 자동 표시됩니다.
            </span>
          </div>
        </div>
      </section>

      {/* 2. Per-Class Design Theme & Info Form */}
      <form
        onSubmit={handleSaveClassBoard}
        className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {grade}학년 {classNum}반 화면 테마 · 시간표 · 주번
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              테마를 누르면 위 16:9 가로 미리보기 화면이 즉시 바뀝니다.
            </p>
          </div>
          {loadingConfig && (
            <span className="text-xs text-slate-400">불러오는 중...</span>
          )}
        </div>

        {/* 4 Visual Theme Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {SMARTBOARD_THEMES.map((item) => {
            const active = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTheme(item.id)}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-2.5 ${
                  active
                    ? 'border-blue-700 ring-2 ring-blue-600/20 bg-blue-50/30'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className="h-12 rounded-xl border border-black/10 p-2 flex flex-col justify-between"
                  style={{ backgroundColor: item.previewBg }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="h-2.5 w-10 rounded-xs"
                      style={{ backgroundColor: item.previewAccent }}
                    />
                    <span
                      className="h-2 w-6 rounded-xs opacity-60"
                      style={{ backgroundColor: item.previewText }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <span
                      className="h-3.5 rounded-xs"
                      style={{ backgroundColor: item.previewCard }}
                    />
                    <span
                      className="h-3.5 rounded-xs"
                      style={{ backgroundColor: item.previewCard }}
                    />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">{item.name}</p>
                  <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              오늘의 시간표 (쉼표로 구분)
            </label>
            <input
              type="text"
              value={timetableText}
              onChange={(e) => setTimetableText(e.target.value)}
              placeholder="예: 1 문학, 2 미적분, 3 영어, 4 물리, 5 화학, 6 체육, 7 자율"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              오늘의 주번 · 청소 번호 (개인정보 보호를 위해 번호만 입력)
            </label>
            <input
              type="text"
              value={dutyNumbers}
              onChange={(e) => setDutyNumbers(e.target.value)}
              placeholder="예: 주번 15·16번 / 청소 7·8번"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            우리 반 담임 한 줄 알림 (전자칠판 하단 강조 바)
          </label>
          <input
            type="text"
            value={homeroomBanner}
            onChange={(e) => setHomeroomBanner(e.target.value)}
            placeholder="비워두면 학교 공통 하단 알림이 표시됩니다."
            className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <button
          type="submit"
          disabled={savingClass}
          className="h-11 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {savingClass ? '저장 중...' : `${grade}학년 ${classNum}반 설정 저장`}
        </button>
      </form>

      {/* 3. Split 2-Column Management: Class-Only Notices vs School-Wide Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: 우리 반 담임 전용 안내 등록 및 목록 */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {grade}학년 {classNum}반 담임 안내 등록
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              전자칠판 우측 &apos;우리 반 담임 안내&apos; 영역에 즉시 표시됩니다. 신청서 링크를 넣으면 터치 시 대형 QR코드가 뜹니다.
            </p>
          </div>

          <form onSubmit={handleCreateClassNotice} className="space-y-3">
            <input
              type="text"
              required
              value={classTitle}
              onChange={(e) => setClassTitle(e.target.value)}
              placeholder="안내 제목 (예: 야간자율학습 신청서 제출)"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <textarea
              required
              rows={3}
              value={classContent}
              onChange={(e) => setClassContent(e.target.value)}
              placeholder="전자칠판에 띄울 핵심 내용을 입력하세요."
              className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  마감일 (선택)
                </label>
                <input
                  type="date"
                  value={classDueDate}
                  onChange={(e) => setClassDueDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono-tabular text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  QR 버튼 이름 (선택)
                </label>
                <input
                  type="text"
                  value={classFormLabel}
                  onChange={(e) => setClassFormLabel(e.target.value)}
                  placeholder="예: 신청서 바로가기"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1 inline-flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-blue-700" />
                제출 · 신청서 링크 URL (입력 시 전자칠판 터치 QR 자동 생성)
              </label>
              <input
                type="url"
                value={classFormUrl}
                onChange={(e) => setClassFormUrl(e.target.value)}
                placeholder="https://forms.gle/..."
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono-tabular text-slate-900"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={classUrgent}
                  onChange={(e) => setClassUrgent(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                긴급 강조 표시
              </label>
              <button
                type="submit"
                disabled={postingClassNotice}
                className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {postingClassNotice ? '등록 중...' : '우리 반 안내 올리기'}
              </button>
            </div>
          </form>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-xs font-bold text-slate-600">
              현재 {grade}학년 {classNum}반 칠판 표시 중 ({classBoardNotices.length}건)
            </p>
            {classBoardNotices.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                등록된 반 전용 전자칠판 안내가 없습니다.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                {classBoardNotices.map((n) => (
                  <div
                    key={n.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {n.dueDate ? `마감 ${n.dueDate}` : '상시 안내'}
                        {isSafeHttpUrl(n.attachmentUrl) ? ' · QR 연결됨' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNotice(n.id)}
                      aria-label="삭제"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: 학교·학년 전체 공통 전자칠판 안내 현황 */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                학교 · {grade}학년 공통 안내 (칠판 좌측)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                전교생 또는 {grade}학년 전체 전자칠판에 동시에 송출되는 공지입니다.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenGlobalCompose}
                className="h-9 px-3 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                전체 안내 작성
              </button>
            )}
          </div>

          {schoolBoardNotices.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              현재 표시 중인 학교·학년 공통 안내가 없습니다.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
              {schoolBoardNotices.map((n) => (
                <div
                  key={n.id}
                  className="px-3.5 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {n.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {n.department} · {n.targetGrade === 0 ? '전교생' : `${n.targetGrade}학년 전체`}
                      {n.dueDate ? ` · 마감 ${n.dueDate}` : ''}
                      {isSafeHttpUrl(n.attachmentUrl) ? ' · QR 연결됨' : ''}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteNotice(n.id)}
                      aria-label="삭제"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4. Admin-Only: Grade-Specific D-days & School Lunch Menu & Global Banner */}
      {isAdmin && (
        <form
          onSubmit={handleSaveGlobalBoard}
          className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              학교 전체 전자칠판 공통 설정 (학년별 디데이 · 급식 · 하단 알림)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              각 학년 전자칠판에 해당 학년 디데이와 오늘의 급식 메뉴가 자동으로 표시됩니다.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['1', '2', '3'] as const).map((gk) => (
              <div
                key={gk}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
              >
                <p className="text-xs font-bold text-slate-800">{gk}학년 디데이</p>
                <input
                  type="text"
                  required
                  value={gradeDdays[gk].title}
                  onChange={(e) => updateGradeDday(gk, 'title', e.target.value)}
                  placeholder="예: 1학기 중간고사"
                  className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
                />
                <input
                  type="date"
                  required
                  value={gradeDdays[gk].date}
                  onChange={(e) => updateGradeDday(gk, 'date', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono-tabular text-slate-900"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 inline-flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-slate-500" />
              오늘의 급식 메뉴 (전 학급 전자칠판 공통 표시)
            </label>
            <input
              type="text"
              value={lunchMenu}
              onChange={(e) => setLunchMenu(e.target.value)}
              placeholder="예: 현미밥 · 소고기미역국 · 제육볶음 · 계란말이 · 배추김치"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              학교 전체 전자칠판 하단 한 줄 알림
            </label>
            <input
              type="text"
              value={schoolBanner}
              onChange={(e) => setSchoolBanner(e.target.value)}
              placeholder="예: 우천 시 체육 수업은 강당으로 이동합니다."
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={savingGlobal}
            className="h-11 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingGlobal ? '저장 중...' : '전체 전자칠판 공통 설정 저장'}
          </button>
        </form>
      )}
    </div>
  );
}
