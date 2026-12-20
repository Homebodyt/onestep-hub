import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Clock,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pin,
  QrCode,
  RefreshCw,
  Utensils,
  X,
} from 'lucide-react';
import { apiFetch, computeDday, formatShortDate, isSafeHttpUrl } from '../lib/api.ts';
import {
  formatTargetAudience,
  SMARTBOARD_THEMES,
  type SmartboardNoticeItem,
  type SmartboardPayload,
  type SmartboardThemeId,
} from '../types/portal.ts';

interface SmartboardViewProps {
  initialGrade: number;
  initialClassNum: number;
  onExit: () => void;
}

interface ThemeStyleTokens {
  canvas: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  divider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  urgentBg: string;
  urgentText: string;
  urgentBorder: string;
  hoverRow: string;
  controlBg: string;
  ddayBg: string;
  ddayText: string;
  tickerBg: string;
}

const THEME_TOKENS: Record<SmartboardThemeId, ThemeStyleTokens> = {
  'clean-white': {
    canvas: 'bg-[#F3F5F9] text-slate-900',
    surface: 'bg-white',
    surfaceSubtle: 'bg-slate-50',
    border: 'border-slate-200/90',
    divider: 'divide-slate-100',
    textPrimary: 'text-slate-900',
    textSecondary: 'text-slate-700',
    textMuted: 'text-slate-500',
    accentText: 'text-blue-700',
    accentBg: 'bg-blue-700 text-white',
    accentBorder: 'border-blue-200',
    urgentBg: 'bg-red-50/90',
    urgentText: 'text-red-700',
    urgentBorder: 'border-red-200',
    hoverRow: 'hover:bg-slate-50 active:bg-slate-100',
    controlBg: 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50',
    ddayBg: 'bg-blue-50 border-blue-200/80',
    ddayText: 'text-blue-800',
    tickerBg: 'bg-slate-900 text-white',
  },
  'deep-slate': {
    canvas: 'bg-[#0A101D] text-slate-100',
    surface: 'bg-[#121B2E]',
    surfaceSubtle: 'bg-[#18233A]',
    border: 'border-slate-800',
    divider: 'divide-slate-800/80',
    textPrimary: 'text-slate-50',
    textSecondary: 'text-slate-200',
    textMuted: 'text-slate-400',
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-500 text-slate-950',
    accentBorder: 'border-sky-500/30',
    urgentBg: 'bg-red-950/50',
    urgentText: 'text-red-300',
    urgentBorder: 'border-red-500/40',
    hoverRow: 'hover:bg-slate-800/60 active:bg-slate-800',
    controlBg: 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800',
    ddayBg: 'bg-sky-500/15 border-sky-400/30',
    ddayText: 'text-sky-300',
    tickerBg: 'bg-[#162238] text-slate-100',
  },
  'classic-chalk': {
    canvas: 'bg-[#102820] text-[#F4FAF7]',
    surface: 'bg-[#16362C]',
    surfaceSubtle: 'bg-[#1C4236]',
    border: 'border-emerald-200/15',
    divider: 'divide-emerald-200/10',
    textPrimary: 'text-[#F6FBF9]',
    textSecondary: 'text-emerald-50/90',
    textMuted: 'text-emerald-200/70',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-400 text-emerald-950',
    accentBorder: 'border-amber-300/30',
    urgentBg: 'bg-rose-950/45',
    urgentText: 'text-rose-200',
    urgentBorder: 'border-rose-400/40',
    hoverRow: 'hover:bg-emerald-900/50 active:bg-emerald-900/80',
    controlBg:
      'bg-[#1B4034] border-emerald-200/20 text-emerald-50 hover:bg-emerald-900/60',
    ddayBg: 'bg-amber-400/15 border-amber-300/30',
    ddayText: 'text-amber-200',
    tickerBg: 'bg-[#0C2019] text-[#F6FBF9]',
  },
  'warm-ivory': {
    canvas: 'bg-[#F4F0E6] text-stone-900',
    surface: 'bg-[#FFFDF8]',
    surfaceSubtle: 'bg-[#F8F4EB]',
    border: 'border-stone-300/75',
    divider: 'divide-stone-200/70',
    textPrimary: 'text-stone-900',
    textSecondary: 'text-stone-700',
    textMuted: 'text-stone-500',
    accentText: 'text-indigo-800',
    accentBg: 'bg-indigo-800 text-white',
    accentBorder: 'border-indigo-200',
    urgentBg: 'bg-red-50/90',
    urgentText: 'text-red-700',
    urgentBorder: 'border-red-200',
    hoverRow: 'hover:bg-stone-100/70 active:bg-stone-200/60',
    controlBg: 'bg-[#FFFDF8] border-stone-300 text-stone-700 hover:bg-stone-100',
    ddayBg: 'bg-indigo-50 border-indigo-200/80',
    ddayText: 'text-indigo-900',
    tickerBg: 'bg-stone-900 text-stone-50',
  },
};

function parseTimetableSlots(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[\n,/|]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function offsetDateIso(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildDemoPayload(
  grade: number,
  classNum: number,
  schoolName = '하이캠퍼스 고등학교'
): SmartboardPayload {
  const todayStr = new Date().toISOString();
  const ddayTitle =
    grade === 3 ? '2027학년도 대학수학능력시험' : '1학기 중간고사';
  const ddayDate = grade === 3 ? offsetDateIso(180) : offsetDateIso(18);

  const schoolNotices: SmartboardNoticeItem[] = [
    {
      id: 9001,
      title: `[${grade}학년 필독] 진로진학부 모의면접 · 입시설명회 참가 신청`,
      content:
        '희망 계열과 지원 예정 학과를 선택해 기한 내 온라인 신청서를 제출해 주세요.\n\n• 대상: 전 학급 희망 학생\n• 장소: 본관 4층 시청각실\n• 제출 방법: 우측 QR코드를 스마트폰으로 스캔해 신청서 작성',
      category: '입시안내',
      department: '진로진학부',
      authorName: '진로진학부장',
      targetGrade: grade,
      targetClass: 0,
      isPinned: true,
      isUrgent: true,
      dueDate: offsetDateIso(2),
      attachmentLabel: '입시설명회 참가 신청서',
      attachmentUrl: 'https://www.adiga.kr',
      createdAt: todayStr,
    },
    {
      id: 9002,
      title: '1학기 정기고사 시간표 및 부정행위 예방 유의사항 안내',
      content:
        '시험 시작 10분 전까지 지정 좌석에 착석해야 하며, 스마트워치·휴대폰 등 모든 전자기기는 1교시 전 담임 교사에게 일괄 제출합니다.',
      category: '학사일정',
      department: '교무기획부',
      authorName: '교무기획부',
      targetGrade: 0,
      targetClass: 0,
      isPinned: true,
      isUrgent: false,
      dueDate: offsetDateIso(7),
      attachmentLabel: null,
      attachmentUrl: null,
      createdAt: todayStr,
    },
    {
      id: 9003,
      title: '봄철 현장체험학습 학부모 동의서 · 차량 탑승 희망 조사',
      content:
        '안전한 체험학습 운영을 위해 학부모 동의서 제출과 탑승 조사를 진행합니다. 기한 내 QR 신청서로 응답해 주세요.',
      category: '수합안내',
      department: '학생생활안전부',
      authorName: '학생생활안전부',
      targetGrade: 0,
      targetClass: 0,
      isPinned: false,
      isUrgent: false,
      dueDate: offsetDateIso(4),
      attachmentLabel: '체험학습 동의·조사 제출',
      attachmentUrl: 'https://forms.gle',
      createdAt: todayStr,
    },
    {
      id: 9004,
      title: '교내 방과후학교 2기 수강 신청 및 교재 배부 일정',
      content:
        '수강을 희망하는 학생은 신청 기간 내 과목별 정원을 확인해 접수해 주세요. 교재는 다음 주 월요일 학급별로 배부됩니다.',
      category: '부서안내',
      department: '교육과정부',
      authorName: '교육과정부',
      targetGrade: 0,
      targetClass: 0,
      isPinned: false,
      isUrgent: false,
      dueDate: null,
      attachmentLabel: null,
      attachmentUrl: null,
      createdAt: todayStr,
    },
  ];

  const classNotices: SmartboardNoticeItem[] = [
    {
      id: 9101,
      title: `${grade}학년 ${classNum}반 야간자율학습 참여 요일 변경 신청`,
      content:
        '이번 주 야간자율학습 참여 요일이나 학원 사유로 변경이 필요한 학생은 오늘 종례 전까지 QR 신청서에 입력해 주세요.',
      category: '학급공지',
      department: `${grade}학년 ${classNum}반 담임`,
      authorName: '담임 교사',
      targetGrade: grade,
      targetClass: classNum,
      isPinned: true,
      isUrgent: false,
      dueDate: offsetDateIso(1),
      attachmentLabel: '야간자율학습 변경 신청서',
      attachmentUrl: 'https://forms.gle',
      createdAt: todayStr,
    },
    {
      id: 9102,
      title: '오늘 5교시 수학 수행평가 준비물 지참 안내',
      content:
        '검정 볼펜, 자, 계산 과정 정리용 필기구를 미리 책상 위에 준비해 주세요. 수정테이프 사용은 불가합니다.',
      category: '학급공지',
      department: `${grade}학년 ${classNum}반 담임`,
      authorName: '담임 교사',
      targetGrade: grade,
      targetClass: classNum,
      isPinned: false,
      isUrgent: false,
      dueDate: null,
      attachmentLabel: null,
      attachmentUrl: null,
      createdAt: todayStr,
    },
    {
      id: 9103,
      title: '금요일 종례 후 학급 자리 배치 및 사물함 정리',
      content:
        '금요일 7교시 종례 후 새 자리 배치를 진행합니다. 개인 교재와 사물함 물품을 미리 정리해 주세요.',
      category: '학급공지',
      department: `${grade}학년 ${classNum}반 담임`,
      authorName: '담임 교사',
      targetGrade: grade,
      targetClass: classNum,
      isPinned: false,
      isUrgent: false,
      dueDate: offsetDateIso(3),
      attachmentLabel: null,
      attachmentUrl: null,
      createdAt: todayStr,
    },
  ];

  const combined = [...classNotices, ...schoolNotices];
  const upcomingDeadlines = combined
    .filter((n) => n.dueDate)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));

  return {
    schoolName,
    academicYear: 2026,
    semester: '1학기',
    grade,
    classNum,
    theme: 'clean-white',
    ddayTitle,
    ddayDate,
    lunchMenu: '현미밥 · 소고기미역국 · 제육볶음 · 계란말이 · 시금치나물 · 배추김치 · 딸기',
    smartboardBanner: '우천 시 5교시 체육 수업은 강당으로 이동합니다.',
    homeroomBanner:
      '오늘 5교시 수학 수행평가 준비물 꼭 챙기고, 야자 변경 학생은 QR로 종례 전까지 제출하세요.',
    dutyNumbers: '주번 15·16번 / 청소 7·8번',
    timetableText: '1 문학, 2 미적분, 3 영어독해, 4 물리학Ⅱ, 5 화학Ⅱ, 6 체육, 7 자율',
    generatedAt: todayStr,
    schoolNotices,
    classNotices,
    upcomingDeadlines,
    notices: combined,
  };
}

export function SmartboardView({
  initialGrade,
  initialClassNum,
  onExit,
}: SmartboardViewProps) {
  const [grade, setGrade] = useState(initialGrade);
  const [classNum, setClassNum] = useState(initialClassNum);
  const [demoMode, setDemoMode] = useState(
    () => new URLSearchParams(window.location.search).get('demo') === '1'
  );
  const [data, setData] = useState<SmartboardPayload | null>(null);
  const [themeOverride, setThemeOverride] = useState<SmartboardThemeId | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Selected notice modal (Touch -> Detail + Large QR Code)
  const [activeNotice, setActiveNotice] = useState<SmartboardNoticeItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SmartboardPayload>(
        `/api/smartboard?grade=${grade}&classNum=${classNum}`
      );
      setData(res);
    } catch {
      setError('전자칠판 안내 데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [grade, classNum]);

  useEffect(() => {
    void loadBoard();
    const refreshId = window.setInterval(() => {
      void loadBoard();
    }, 60_000);
    return () => window.clearInterval(refreshId);
  }, [loadBoard]);

  useEffect(() => {
    const clockId = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(clockId);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'board');
    url.searchParams.set('grade', String(grade));
    url.searchParams.set('class', String(classNum));
    if (demoMode) {
      url.searchParams.set('demo', '1');
    } else {
      url.searchParams.delete('demo');
    }
    window.history.replaceState({}, '', url.toString());
    setThemeOverride(null);
  }, [grade, classNum, demoMode]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Generate local scannable QR image whenever a notice with a safe URL is opened
  useEffect(() => {
    let cancelled = false;
    const safeUrl =
      activeNotice && isSafeHttpUrl(activeNotice.attachmentUrl)
        ? activeNotice.attachmentUrl
        : null;

    if (!safeUrl) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(safeUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeNotice]);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen outside user gesture
    }
  }

  const displayData: SmartboardPayload | null = useMemo(() => {
    if (demoMode) {
      return buildDemoPayload(grade, classNum, data?.schoolName || '하이캠퍼스 고등학교');
    }
    return data;
  }, [demoMode, grade, classNum, data]);

  const activeThemeId: SmartboardThemeId =
    themeOverride ?? displayData?.theme ?? 'clean-white';
  const theme = THEME_TOKENS[activeThemeId];

  const dateText = useMemo(
    () =>
      new Intl.DateTimeFormat('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short',
      }).format(now),
    [now]
  );

  const timeText = useMemo(
    () =>
      new Intl.DateTimeFormat('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now),
    [now]
  );

  const ddayLabel = displayData ? computeDday(displayData.ddayDate).label : '';
  const timetableSlots = useMemo(
    () => parseTimetableSlots(displayData?.timetableText ?? ''),
    [displayData?.timetableText]
  );

  const schoolNotices = displayData?.schoolNotices ?? [];
  const classNotices = displayData?.classNotices ?? [];
  const upcomingDeadlines = displayData?.upcomingDeadlines ?? [];

  const renderNoticeRow = (item: SmartboardNoticeItem) => {
    const hasQr = isSafeHttpUrl(item.attachmentUrl);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveNotice(item)}
        className={`w-full text-left px-5 py-4 transition-colors cursor-pointer flex items-start justify-between gap-4 ${
          item.isUrgent ? theme.urgentBg : theme.hoverRow
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs font-medium">
            {item.isUrgent && (
              <span className={`inline-flex items-center gap-1 font-bold ${theme.urgentText}`}>
                <AlertTriangle className="w-3.5 h-3.5" />
                긴급
              </span>
            )}
            {!item.isUrgent && item.isPinned && (
              <span className={`inline-flex items-center gap-1 font-semibold ${theme.accentText}`}>
                <Pin className="w-3.5 h-3.5" />
                고정
              </span>
            )}
            <span className={theme.textMuted}>{item.department}</span>
            <span aria-hidden="true" className={theme.textMuted}>
              ·
            </span>
            <span className={theme.textMuted}>
              {formatTargetAudience(item.targetGrade, item.targetClass)}
            </span>
            {item.dueDate && (
              <>
                <span aria-hidden="true" className={theme.textMuted}>
                  ·
                </span>
                <span className={`font-semibold font-mono-tabular ${theme.accentText}`}>
                  마감 {item.dueDate}
                </span>
              </>
            )}
          </div>
          <h3 className={`text-lg xl:text-xl font-bold leading-snug ${theme.textPrimary}`}>
            {item.title}
          </h3>
          <p className={`text-sm xl:text-base line-clamp-2 leading-relaxed ${theme.textSecondary}`}>
            {item.content}
          </p>
        </div>

        {hasQr && (
          <div
            className={`shrink-0 self-center flex flex-col items-center justify-center px-3 py-2 rounded-xl border ${theme.border} ${theme.surfaceSubtle}`}
          >
            <QrCode className={`w-5 h-5 ${theme.accentText}`} />
            <span className={`text-[11px] font-bold mt-1 whitespace-nowrap ${theme.accentText}`}>
              QR 신청
            </span>
          </div>
        )}
      </button>
    );
  };

  return (
    <div
      className={`min-h-screen lg:h-screen lg:overflow-hidden flex flex-col transition-colors duration-200 ${theme.canvas}`}
    >
      {/* Top Header Bar */}
      <header
        className={`shrink-0 px-5 lg:px-7 py-3.5 border-b ${theme.border} ${theme.surface} flex flex-wrap items-center justify-between gap-4`}
      >
        {/* Class Identity */}
        <div className="flex items-center gap-4 min-w-0">
          <div
            className={`px-4 py-2 rounded-2xl font-bold text-xl lg:text-2xl tracking-tight font-mono-tabular whitespace-nowrap ${theme.accentBg}`}
          >
            {grade}학년 {classNum}반
          </div>
          <div className="min-w-0">
            <h1 className={`text-lg lg:text-xl font-bold tracking-tight truncate ${theme.textPrimary}`}>
              {displayData?.schoolName ?? '하이캠퍼스 고등학교'}
            </h1>
            <p className={`text-xs lg:text-sm font-medium ${theme.textMuted}`}>
              {dateText}
              {demoMode ? ' · 예시 미리보기' : ''}
            </p>
          </div>
        </div>

        {/* Center-Right: Grade D-day + Live Clock */}
        <div className="flex items-center gap-4 lg:gap-6 flex-wrap">
          {displayData && (
            <div
              className={`px-4 py-2 rounded-2xl border flex items-center gap-3 ${theme.ddayBg}`}
            >
              <div className="text-left">
                <p className={`text-[11px] font-semibold leading-tight ${theme.textMuted}`}>
                  {grade}학년 주요 일정
                </p>
                <p className={`text-sm font-bold leading-snug ${theme.textPrimary}`}>
                  {displayData.ddayTitle}
                </p>
              </div>
              <span
                className={`text-2xl lg:text-3xl font-bold font-mono-tabular whitespace-nowrap ${theme.ddayText}`}
              >
                {ddayLabel}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Clock className={`w-5 h-5 ${theme.textMuted}`} />
            <span className={`text-3xl lg:text-4xl font-bold font-mono-tabular tracking-tight ${theme.textPrimary}`}>
              {timeText}
            </span>
          </div>

          {/* Subtle Classroom Utility Controls */}
          <div className="flex items-center flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setDemoMode((prev) => !prev)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                demoMode ? theme.accentBg + ' border-transparent' : theme.controlBg
              }`}
            >
              {demoMode ? '실제 화면 보기' : '예시 채워보기'}
            </button>
            <select
              aria-label="학년 선택"
              value={grade}
              onChange={(e) => setGrade(Number(e.target.value))}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${theme.controlBg}`}
            >
              <option value={1}>1학년</option>
              <option value={2}>2학년</option>
              <option value={3}>3학년</option>
            </select>
            <select
              aria-label="반 선택"
              value={classNum}
              onChange={(e) => setClassNum(Number(e.target.value))}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${theme.controlBg}`}
            >
              {Array.from({ length: 15 }, (_, i) => i + 1).map((c) => (
                <option key={c} value={c}>
                  {c}반
                </option>
              ))}
            </select>
            <select
              aria-label="테마 미리보기"
              value={activeThemeId}
              onChange={(e) => setThemeOverride(e.target.value as SmartboardThemeId)}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${theme.controlBg}`}
            >
              {SMARTBOARD_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadBoard()}
              aria-label="새로고침"
              className={`h-9 w-9 rounded-xl border flex items-center justify-center cursor-pointer ${theme.controlBg}`}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label="전체화면 전환"
              className={`h-9 w-9 rounded-xl border flex items-center justify-center cursor-pointer ${theme.controlBg}`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onExit}
              aria-label="닫기"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${theme.controlBg}`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">닫기</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 px-5 lg:px-7 py-4 flex flex-col gap-4 overflow-y-auto lg:overflow-hidden">
        {error && (
          <div
            role="alert"
            className={`px-4 py-3 rounded-2xl border text-sm font-medium ${theme.urgentBg} ${theme.urgentBorder} ${theme.urgentText}`}
          >
            {error}
          </div>
        )}

        {/* Primary 2-Column Split: School/Grade Common vs Homeroom Class */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 6 cols: 학교 · 학년 전체 안내 */}
          <section
            className={`lg:col-span-6 min-h-[260px] lg:min-h-0 rounded-2xl border flex flex-col overflow-hidden ${theme.surface} ${theme.border}`}
          >
            <div
              className={`shrink-0 px-5 py-3.5 border-b ${theme.border} flex items-center justify-between`}
            >
              <div className="flex items-baseline gap-2.5">
                <h2 className={`text-base lg:text-lg font-bold ${theme.textPrimary}`}>
                  학교 · {grade}학년 공통 안내
                </h2>
                <span className={`text-xs font-medium ${theme.textMuted}`}>
                  터치하면 상세 내용 · QR 신청 확인
                </span>
              </div>
              <span className={`text-xs font-semibold font-mono-tabular ${theme.textMuted}`}>
                {schoolNotices.length}건
              </span>
            </div>

            <div className={`flex-1 overflow-y-auto divide-y ${theme.divider}`}>
              {schoolNotices.length === 0 ? (
                <div className={`h-full flex items-center justify-center p-8 text-sm ${theme.textMuted}`}>
                  표시할 학교·학년 공통 안내가 없습니다.
                </div>
              ) : (
                schoolNotices.map(renderNoticeRow)
              )}
            </div>
          </section>

          {/* Right 6 cols: 우리 반 담임 안내 + 마감 임박 */}
          <div className="lg:col-span-6 min-h-0 flex flex-col gap-4">
            <section
              className={`flex-1 min-h-[220px] lg:min-h-0 rounded-2xl border flex flex-col overflow-hidden ${theme.surface} ${theme.border}`}
            >
              <div
                className={`shrink-0 px-5 py-3.5 border-b ${theme.border} flex items-center justify-between`}
              >
                <div className="flex items-baseline gap-2.5">
                  <h2 className={`text-base lg:text-lg font-bold ${theme.textPrimary}`}>
                    {grade}학년 {classNum}반 담임 안내
                  </h2>
                  <span className={`text-xs font-medium ${theme.textMuted}`}>
                    우리 반 전용 전달사항
                  </span>
                </div>
                <span className={`text-xs font-semibold font-mono-tabular ${theme.textMuted}`}>
                  {classNotices.length}건
                </span>
              </div>

              <div className={`flex-1 overflow-y-auto divide-y ${theme.divider}`}>
                {classNotices.length === 0 ? (
                  <div className={`h-full flex items-center justify-center p-8 text-sm ${theme.textMuted}`}>
                    담임 선생님이 등록한 우리 반 전자칠판 안내가 아직 없습니다.
                  </div>
                ) : (
                  classNotices.map(renderNoticeRow)
                )}
              </div>
            </section>

            {/* Upcoming Deadlines Compact Card */}
            <section
              className={`shrink-0 rounded-2xl border px-5 py-3.5 ${theme.surface} ${theme.border}`}
            >
              <div className="flex items-center justify-between mb-2">
                <h2 className={`text-sm font-bold inline-flex items-center gap-1.5 ${theme.textPrimary}`}>
                  <CalendarClock className={`w-4 h-4 ${theme.accentText}`} />
                  마감 임박 · 주요 일정
                </h2>
                <span className={`text-xs ${theme.textMuted}`}>터치해 바로 확인</span>
              </div>
              {upcomingDeadlines.length === 0 ? (
                <p className={`text-xs ${theme.textMuted}`}>
                  예정된 마감 일정이 없습니다.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {upcomingDeadlines.slice(0, 4).map((item) => (
                    <button
                      key={`due-${item.id}`}
                      type="button"
                      onClick={() => setActiveNotice(item)}
                      className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${theme.surfaceSubtle} ${theme.border} ${theme.hoverRow}`}
                    >
                      <span className={`text-xs lg:text-sm font-semibold truncate ${theme.textPrimary}`}>
                        {item.title}
                      </span>
                      <span
                        className={`text-xs font-bold font-mono-tabular shrink-0 ${theme.accentText}`}
                      >
                        {item.dueDate ? computeDday(item.dueDate).label : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Bottom 3-Column Classroom Info Strip: Timetable · Lunch · Duty Numbers */}
        <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* A-1. 오늘의 시간표 */}
          <div
            className={`lg:col-span-5 rounded-2xl border px-4 py-3 ${theme.surface} ${theme.border}`}
          >
            <p className={`text-xs font-bold mb-2 ${theme.textMuted}`}>
              오늘의 시간표
            </p>
            {timetableSlots.length === 0 ? (
              <p className={`text-xs ${theme.textMuted}`}>
                교사 전자칠판 관리에서 우리 반 시간표를 입력할 수 있습니다.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {timetableSlots.map((slot, idx) => (
                  <span
                    key={`${slot}-${idx}`}
                    className={`px-2.5 py-1 rounded-lg border text-xs lg:text-sm font-semibold ${theme.surfaceSubtle} ${theme.border} ${theme.textPrimary}`}
                  >
                    {slot}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* A-2. 오늘의 급식 */}
          <div
            className={`lg:col-span-4 rounded-2xl border px-4 py-3 ${theme.surface} ${theme.border}`}
          >
            <p className={`text-xs font-bold mb-1.5 inline-flex items-center gap-1.5 ${theme.textMuted}`}>
              <Utensils className="w-3.5 h-3.5" />
              오늘의 급식
            </p>
            <p className={`text-xs lg:text-sm font-medium leading-relaxed line-clamp-2 ${theme.textPrimary}`}>
              {displayData?.lunchMenu?.trim()
                ? displayData.lunchMenu
                : '오늘의 급식 메뉴가 아직 등록되지 않았습니다.'}
            </p>
          </div>

          {/* B. 오늘의 주번 · 청소 번호 (No Student Names) */}
          <div
            className={`lg:col-span-3 rounded-2xl border px-4 py-3 ${theme.surface} ${theme.border}`}
          >
            <p className={`text-xs font-bold mb-1.5 ${theme.textMuted}`}>
              오늘의 주번 · 청소 번호
            </p>
            <p className={`text-sm lg:text-base font-bold font-mono-tabular ${theme.textPrimary}`}>
              {displayData?.dutyNumbers?.trim() ? displayData.dutyNumbers : '미지정 (번호만 표시)'}
            </p>
          </div>
        </div>
      </main>

      {/* Bottom One-Line Highlight Bar */}
      <footer
        className={`shrink-0 px-5 lg:px-7 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm ${theme.tickerBg}`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="text-xs font-bold opacity-80 shrink-0">
            {displayData?.homeroomBanner?.trim() ? '담임 한마디' : '학교 알림'}
          </span>
          <span aria-hidden="true" className="opacity-40">
            |
          </span>
          <p className="font-medium truncate">
            {displayData?.homeroomBanner?.trim() ||
              displayData?.smartboardBanner?.trim() ||
              '오늘의 공지와 마감 일정을 확인하세요.'}
          </p>
        </div>
        <span className="text-xs opacity-70 font-mono-tabular shrink-0">
          {demoMode ? '예시 데이터 · ' : '자동 갱신 · '}
          {displayData
            ? new Intl.DateTimeFormat('ko-KR', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).format(new Date(displayData.generatedAt))
            : '--:--'}
        </span>
      </footer>

      {/* Touch-to-Detail + Large Scannable QR Modal */}
      {activeNotice && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 lg:p-8"
          onClick={() => setActiveNotice(null)}
        >
          <div
            className="bg-white text-slate-900 rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center flex-wrap gap-2 text-xs lg:text-sm font-medium text-slate-500">
                {activeNotice.isUrgent && (
                  <span className="font-bold text-red-600">긴급</span>
                )}
                <span>{activeNotice.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activeNotice.department}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {formatTargetAudience(
                    activeNotice.targetGrade,
                    activeNotice.targetClass
                  )}
                </span>
                {activeNotice.dueDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-blue-700 font-mono-tabular">
                      마감 {activeNotice.dueDate} ({computeDday(activeNotice.dueDate).label})
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveNotice(null)}
                aria-label="닫기"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Large Classroom-Readable Notice Body */}
              <div
                className={
                  qrDataUrl ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4'
                }
              >
                <h2 className="text-2xl lg:text-3xl font-bold text-slate-900 leading-snug">
                  {activeNotice.title}
                </h2>
                <p className="text-base lg:text-xl text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {activeNotice.content}
                </p>
                <p className="text-xs text-slate-400 pt-2">
                  작성: {activeNotice.authorName} · {formatShortDate(activeNotice.createdAt)}
                </p>
              </div>

              {/* Right: Large Scannable QR Code for Submission/Form Link */}
              {qrDataUrl && isSafeHttpUrl(activeNotice.attachmentUrl) && (
                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
                  <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                    <img
                      src={qrDataUrl}
                      alt="제출 및 신청서 QR코드"
                      className="w-52 h-52 lg:w-60 lg:h-60 object-contain"
                    />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-bold text-slate-900">
                      {activeNotice.attachmentLabel || '제출 · 신청서 바로가기'}
                    </p>
                    <p className="text-xs lg:text-sm text-slate-500 leading-relaxed">
                      스마트폰 카메라로 QR코드를 비추면 신청서 페이지로 바로 이동합니다.
                    </p>
                  </div>
                  <a
                    href={activeNotice.attachmentUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    링크 직접 열기
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
