import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  ExternalLink,
  Pin,
  QrCode,
  Utensils,
  X,
} from 'lucide-react';
import { computeDday, formatShortDate, isSafeHttpUrl } from '../lib/api.ts';
import {
  formatTargetAudience,
  type SmartboardNoticeItem,
  type SmartboardPayload,
  type SmartboardThemeId,
} from '../types/portal.ts';

export const SMARTBOARD_BASE_WIDTH = 1600;
export const SMARTBOARD_BASE_HEIGHT = 900;

export interface SmartboardThemeTokens {
  canvas: string;
  canvasHex: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  divider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentText: string;
  accentBg: string;
  urgentBg: string;
  urgentText: string;
  hoverRow: string;
  ddayBg: string;
  ddayText: string;
  tickerBg: string;
}

export const SMARTBOARD_THEME_TOKENS: Record<SmartboardThemeId, SmartboardThemeTokens> = {
  'clean-white': {
    canvas: 'bg-[#F2F4F8] text-slate-900',
    canvasHex: '#F2F4F8',
    surface: 'bg-white',
    surfaceSubtle: 'bg-slate-50',
    border: 'border-slate-200/90',
    divider: 'divide-slate-100',
    textPrimary: 'text-slate-900',
    textSecondary: 'text-slate-700',
    textMuted: 'text-slate-500',
    accentText: 'text-blue-700',
    accentBg: 'bg-blue-700 text-white',
    urgentBg: 'bg-red-50/90',
    urgentText: 'text-red-700',
    hoverRow: 'hover:bg-slate-50 active:bg-slate-100',
    ddayBg: 'bg-blue-50 border-blue-200/80',
    ddayText: 'text-blue-800',
    tickerBg: 'bg-slate-900 text-white',
  },
  'deep-slate': {
    canvas: 'bg-[#0A101D] text-slate-100',
    canvasHex: '#0A101D',
    surface: 'bg-[#121B2E]',
    surfaceSubtle: 'bg-[#18233A]',
    border: 'border-slate-800',
    divider: 'divide-slate-800/80',
    textPrimary: 'text-slate-50',
    textSecondary: 'text-slate-200',
    textMuted: 'text-slate-400',
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-500 text-slate-950',
    urgentBg: 'bg-red-950/50',
    urgentText: 'text-red-300',
    hoverRow: 'hover:bg-slate-800/60 active:bg-slate-800',
    ddayBg: 'bg-sky-500/15 border-sky-400/30',
    ddayText: 'text-sky-300',
    tickerBg: 'bg-[#162238] text-slate-100',
  },
  'classic-chalk': {
    canvas: 'bg-[#102820] text-[#F4FAF7]',
    canvasHex: '#102820',
    surface: 'bg-[#16362C]',
    surfaceSubtle: 'bg-[#1C4236]',
    border: 'border-emerald-200/15',
    divider: 'divide-emerald-200/10',
    textPrimary: 'text-[#F6FBF9]',
    textSecondary: 'text-emerald-50/90',
    textMuted: 'text-emerald-200/70',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-400 text-emerald-950',
    urgentBg: 'bg-rose-950/45',
    urgentText: 'text-rose-200',
    hoverRow: 'hover:bg-emerald-900/50 active:bg-emerald-900/80',
    ddayBg: 'bg-amber-400/15 border-amber-300/30',
    ddayText: 'text-amber-200',
    tickerBg: 'bg-[#0C2019] text-[#F6FBF9]',
  },
  'warm-ivory': {
    canvas: 'bg-[#F4F0E6] text-stone-900',
    canvasHex: '#F4F0E6',
    surface: 'bg-[#FFFDF8]',
    surfaceSubtle: 'bg-[#F8F4EB]',
    border: 'border-stone-300/75',
    divider: 'divide-stone-200/70',
    textPrimary: 'text-stone-900',
    textSecondary: 'text-stone-700',
    textMuted: 'text-stone-500',
    accentText: 'text-indigo-800',
    accentBg: 'bg-indigo-800 text-white',
    urgentBg: 'bg-red-50/90',
    urgentText: 'text-red-700',
    hoverRow: 'hover:bg-stone-100/70 active:bg-stone-200/60',
    ddayBg: 'bg-indigo-50 border-indigo-200/80',
    ddayText: 'text-indigo-900',
    tickerBg: 'bg-stone-900 text-stone-50',
  },
};

function offsetDateIso(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildDemoSmartboardPayload(
  grade: number,
  classNum: number,
  schoolName = '하이캠퍼스 고등학교',
  theme: SmartboardThemeId = 'clean-white'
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
    theme,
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

function parseTimetableSlots(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[\n,/|]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
}

interface SmartboardCanvasProps {
  data: SmartboardPayload;
  themeId: SmartboardThemeId;
  now: Date;
  isDemo?: boolean;
  /** Fit mode: 'contain' centers 16:9 inside a full viewport; 'width' fills container width at 16:9 aspect */
  fitMode?: 'contain' | 'width';
}

export function SmartboardCanvas({
  data,
  themeId,
  now,
  isDemo = false,
  fitMode = 'width',
}: SmartboardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [activeNotice, setActiveNotice] = useState<SmartboardNoticeItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      if (fitMode === 'contain' && rect.height > 0) {
        setScale(
          Math.min(
            rect.width / SMARTBOARD_BASE_WIDTH,
            rect.height / SMARTBOARD_BASE_HEIGHT
          )
        );
      } else {
        setScale(rect.width / SMARTBOARD_BASE_WIDTH);
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitMode]);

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
      width: 340,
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

  const theme = SMARTBOARD_THEME_TOKENS[themeId];
  const ddayLabel = computeDday(data.ddayDate).label;
  const timetableSlots = useMemo(
    () => parseTimetableSlots(data.timetableText),
    [data.timetableText]
  );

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

  const renderNoticeRow = (item: SmartboardNoticeItem) => {
    const hasQr = isSafeHttpUrl(item.attachmentUrl);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveNotice(item)}
        className={`w-full text-left px-7 py-5 transition-colors cursor-pointer flex items-center justify-between gap-5 ${
          item.isUrgent ? theme.urgentBg : theme.hoverRow
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2.5 text-[15px] font-medium">
            {item.isUrgent && (
              <span className={`inline-flex items-center gap-1 font-bold ${theme.urgentText}`}>
                <AlertTriangle className="w-4 h-4" />
                긴급
              </span>
            )}
            {!item.isUrgent && item.isPinned && (
              <span className={`inline-flex items-center gap-1 font-semibold ${theme.accentText}`}>
                <Pin className="w-4 h-4" />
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
                <span className={`font-bold font-mono-tabular ${theme.accentText}`}>
                  마감 {item.dueDate}
                </span>
              </>
            )}
          </div>
          <h3 className={`text-[23px] font-bold leading-snug truncate ${theme.textPrimary}`}>
            {item.title}
          </h3>
          <p className={`text-[16px] line-clamp-2 leading-relaxed ${theme.textSecondary}`}>
            {item.content}
          </p>
        </div>

        {hasQr && (
          <div
            className={`shrink-0 flex flex-col items-center justify-center px-4 py-3 rounded-2xl border ${theme.border} ${theme.surfaceSubtle}`}
          >
            <QrCode className={`w-7 h-7 ${theme.accentText}`} />
            <span className={`text-[13px] font-bold mt-1 whitespace-nowrap ${theme.accentText}`}>
              QR 신청
            </span>
          </div>
        )}
      </button>
    );
  };

  const scaledWidth = SMARTBOARD_BASE_WIDTH * scale;
  const scaledHeight = SMARTBOARD_BASE_HEIGHT * scale;

  return (
    <div
      ref={containerRef}
      className={
        fitMode === 'contain'
          ? 'w-full h-full flex items-center justify-center overflow-hidden select-none'
          : 'w-full aspect-video relative overflow-hidden select-none'
      }
      style={{ backgroundColor: theme.canvasHex }}
    >
      <div
        className="relative shrink-0 overflow-hidden"
        style={{
          width: `${scaledWidth}px`,
          height: `${scaledHeight}px`,
        }}
      >
        <div
          className={`flex flex-col overflow-hidden transition-colors duration-200 ${theme.canvas}`}
          style={{
            width: `${SMARTBOARD_BASE_WIDTH}px`,
            height: `${SMARTBOARD_BASE_HEIGHT}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          {/* Clean 1-Row Top Header Bar (Zero Admin Clutter) */}
          <header
            className={`h-[96px] shrink-0 px-9 border-b ${theme.border} ${theme.surface} flex items-center justify-between gap-6`}
          >
            <div className="flex items-center gap-5 min-w-0">
              <div
                className={`px-6 py-2.5 rounded-2xl font-bold text-[30px] leading-none tracking-tight font-mono-tabular whitespace-nowrap ${theme.accentBg}`}
              >
                {data.grade}학년 {data.classNum}반
              </div>
              <div className="min-w-0">
                <h1 className={`text-[24px] font-bold tracking-tight truncate ${theme.textPrimary}`}>
                  {data.schoolName}
                </h1>
                <p className={`text-[15px] font-medium mt-0.5 ${theme.textMuted}`}>
                  {dateText}
                  {isDemo ? ' · 예시 미리보기' : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-7 shrink-0">
              <div
                className={`px-5 py-2.5 rounded-2xl border flex items-center gap-4 ${theme.ddayBg}`}
              >
                <div className="text-left">
                  <p className={`text-[13px] font-semibold leading-tight ${theme.textMuted}`}>
                    {data.grade}학년 주요 일정
                  </p>
                  <p className={`text-[17px] font-bold leading-snug ${theme.textPrimary}`}>
                    {data.ddayTitle}
                  </p>
                </div>
                <span
                  className={`text-[36px] leading-none font-bold font-mono-tabular whitespace-nowrap ${theme.ddayText}`}
                >
                  {ddayLabel}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <Clock className={`w-7 h-7 ${theme.textMuted}`} />
                <span
                  className={`text-[46px] leading-none font-bold font-mono-tabular tracking-tight ${theme.textPrimary}`}
                >
                  {timeText}
                </span>
              </div>
            </div>
          </header>

          {/* Main 16:9 Content Body */}
          <main className="flex-1 min-h-0 px-9 py-5 flex flex-col gap-5 overflow-hidden">
            {/* Top Split: Left School/Grade Common (6 cols) vs Right Homeroom + Deadlines (6 cols) */}
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-5">
              {/* Left 6 cols: 학교 · 학년 공통 안내 */}
              <section
                className={`col-span-6 min-h-0 rounded-3xl border flex flex-col overflow-hidden ${theme.surface} ${theme.border}`}
              >
                <div
                  className={`h-[60px] shrink-0 px-7 border-b ${theme.border} flex items-center justify-between`}
                >
                  <div className="flex items-baseline gap-3">
                    <h2 className={`text-[21px] font-bold ${theme.textPrimary}`}>
                      학교 · {data.grade}학년 공통 안내
                    </h2>
                    <span className={`text-[14px] font-medium ${theme.textMuted}`}>
                      터치하면 상세 내용 · QR 신청 확인
                    </span>
                  </div>
                  <span className={`text-[15px] font-bold font-mono-tabular ${theme.textMuted}`}>
                    {data.schoolNotices.length}건
                  </span>
                </div>

                <div className={`flex-1 overflow-hidden divide-y ${theme.divider}`}>
                  {data.schoolNotices.length === 0 ? (
                    <div className={`h-full flex items-center justify-center p-10 text-[18px] ${theme.textMuted}`}>
                      표시할 학교·학년 공통 안내가 없습니다.
                    </div>
                  ) : (
                    data.schoolNotices.slice(0, 4).map(renderNoticeRow)
                  )}
                </div>
              </section>

              {/* Right 6 cols: 우리 반 담임 안내 + 마감 임박 일정 */}
              <div className="col-span-6 min-h-0 flex flex-col gap-5">
                <section
                  className={`flex-1 min-h-0 rounded-3xl border flex flex-col overflow-hidden ${theme.surface} ${theme.border}`}
                >
                  <div
                    className={`h-[60px] shrink-0 px-7 border-b ${theme.border} flex items-center justify-between`}
                  >
                    <div className="flex items-baseline gap-3">
                      <h2 className={`text-[21px] font-bold ${theme.textPrimary}`}>
                        {data.grade}학년 {data.classNum}반 담임 안내
                      </h2>
                      <span className={`text-[14px] font-medium ${theme.textMuted}`}>
                        우리 반 전용 전달사항
                      </span>
                    </div>
                    <span className={`text-[15px] font-bold font-mono-tabular ${theme.textMuted}`}>
                      {data.classNotices.length}건
                    </span>
                  </div>

                  <div className={`flex-1 overflow-hidden divide-y ${theme.divider}`}>
                    {data.classNotices.length === 0 ? (
                      <div className={`h-full flex items-center justify-center p-10 text-[18px] ${theme.textMuted}`}>
                        담임 선생님이 등록한 우리 반 전자칠판 안내가 아직 없습니다.
                      </div>
                    ) : (
                      data.classNotices.slice(0, 3).map(renderNoticeRow)
                    )}
                  </div>
                </section>

                {/* Upcoming Deadlines 2x2 Strip */}
                <section
                  className={`h-[156px] shrink-0 rounded-3xl border px-7 py-4 flex flex-col justify-between ${theme.surface} ${theme.border}`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className={`text-[17px] font-bold inline-flex items-center gap-2 ${theme.textPrimary}`}>
                      <CalendarClock className={`w-5 h-5 ${theme.accentText}`} />
                      마감 임박 · 주요 일정
                    </h2>
                    <span className={`text-[13px] font-medium ${theme.textMuted}`}>
                      터치해 바로 확인
                    </span>
                  </div>
                  {data.upcomingDeadlines.length === 0 ? (
                    <p className={`text-[15px] my-auto ${theme.textMuted}`}>
                      예정된 마감 일정이 없습니다.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {data.upcomingDeadlines.slice(0, 4).map((item) => (
                        <button
                          key={`due-${item.id}`}
                          type="button"
                          onClick={() => setActiveNotice(item)}
                          className={`h-[44px] text-left px-4 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${theme.surfaceSubtle} ${theme.border} ${theme.hoverRow}`}
                        >
                          <span className={`text-[15px] font-semibold truncate ${theme.textPrimary}`}>
                            {item.title}
                          </span>
                          <span
                            className={`text-[15px] font-bold font-mono-tabular shrink-0 ${theme.accentText}`}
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

            {/* Bottom 3-Column Strip: Timetable · Lunch · Duty Numbers */}
            <div className="h-[110px] shrink-0 grid grid-cols-12 gap-5">
              {/* 오늘의 시간표 */}
              <div
                className={`col-span-5 rounded-3xl border px-6 py-4 flex flex-col justify-between ${theme.surface} ${theme.border}`}
              >
                <p className={`text-[14px] font-bold ${theme.textMuted}`}>오늘의 시간표</p>
                {timetableSlots.length === 0 ? (
                  <p className={`text-[15px] ${theme.textMuted}`}>
                    교사 전자칠판 관리에서 우리 반 시간표를 입력하세요.
                  </p>
                ) : (
                  <div className="flex items-center gap-2 overflow-hidden">
                    {timetableSlots.map((slot, idx) => (
                      <span
                        key={`${slot}-${idx}`}
                        className={`px-3 py-1.5 rounded-xl border text-[15px] font-bold whitespace-nowrap ${theme.surfaceSubtle} ${theme.border} ${theme.textPrimary}`}
                      >
                        {slot}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 오늘의 급식 */}
              <div
                className={`col-span-4 rounded-3xl border px-6 py-4 flex flex-col justify-between ${theme.surface} ${theme.border}`}
              >
                <p className={`text-[14px] font-bold inline-flex items-center gap-1.5 ${theme.textMuted}`}>
                  <Utensils className="w-4 h-4" />
                  오늘의 급식
                </p>
                <p className={`text-[16px] font-semibold leading-snug line-clamp-2 ${theme.textPrimary}`}>
                  {data.lunchMenu?.trim()
                    ? data.lunchMenu
                    : '오늘의 급식 메뉴가 아직 등록되지 않았습니다.'}
                </p>
              </div>

              {/* 오늘의 주번 · 청소 번호 (이름 없음) */}
              <div
                className={`col-span-3 rounded-3xl border px-6 py-4 flex flex-col justify-between ${theme.surface} ${theme.border}`}
              >
                <p className={`text-[14px] font-bold ${theme.textMuted}`}>
                  오늘의 주번 · 청소 번호
                </p>
                <p className={`text-[21px] font-bold font-mono-tabular truncate ${theme.textPrimary}`}>
                  {data.dutyNumbers?.trim() ? data.dutyNumbers : '미지정 (번호만 표시)'}
                </p>
              </div>
            </div>
          </main>

          {/* Bottom One-Line Highlight Bar */}
          <footer
            className={`h-[54px] shrink-0 px-9 flex items-center justify-between gap-6 text-[17px] ${theme.tickerBg}`}
          >
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <span className="text-[14px] font-bold opacity-85 shrink-0">
                {data.homeroomBanner?.trim() ? '담임 한마디' : '학교 알림'}
              </span>
              <span aria-hidden="true" className="opacity-40">
                |
              </span>
              <p className="font-semibold truncate">
                {data.homeroomBanner?.trim() ||
                  data.smartboardBanner?.trim() ||
                  '오늘의 공지와 마감 일정을 확인하세요.'}
              </p>
            </div>
            <span className="text-[14px] opacity-75 font-mono-tabular shrink-0 pr-10">
              {isDemo ? '예시 미리보기 · ' : '자동 갱신 · '}
              {new Intl.DateTimeFormat('ko-KR', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).format(new Date(data.generatedAt))}
            </span>
          </footer>

          {/* Touch-to-Detail + Large Scannable QR Modal (Scoped inside 1600x900 Canvas) */}
          {activeNotice && (
            <div
              className="absolute inset-0 z-40 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-12"
              onClick={() => setActiveNotice(null)}
            >
              <div
                className="bg-white text-slate-900 rounded-3xl shadow-2xl w-full max-w-[1160px] max-h-[760px] overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-8 py-5 border-b border-slate-200 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 text-[16px] font-medium text-slate-500">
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
                    className="w-11 h-11 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <X className="w-7 h-7" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-9 grid grid-cols-12 gap-8 items-start">
                  <div className={qrDataUrl ? 'col-span-7 space-y-5' : 'col-span-12 space-y-5'}>
                    <h2 className="text-[32px] font-bold text-slate-900 leading-snug">
                      {activeNotice.title}
                    </h2>
                    <p className="text-[22px] text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {activeNotice.content}
                    </p>
                    <p className="text-[15px] text-slate-400 pt-2">
                      작성: {activeNotice.authorName} · {formatShortDate(activeNotice.createdAt)}
                    </p>
                  </div>

                  {qrDataUrl && isSafeHttpUrl(activeNotice.attachmentUrl) && (
                    <div className="col-span-5 bg-slate-50 border border-slate-200 rounded-3xl p-7 flex flex-col items-center text-center space-y-4">
                      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                        <img
                          src={qrDataUrl}
                          alt="제출 및 신청서 QR코드"
                          className="w-[260px] h-[260px] object-contain"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[20px] font-bold text-slate-900">
                          {activeNotice.attachmentLabel || '제출 · 신청서 바로가기'}
                        </p>
                        <p className="text-[15px] text-slate-500 leading-relaxed">
                          스마트폰 카메라로 QR코드를 비추면 신청서 페이지로 바로 이동합니다.
                        </p>
                      </div>
                      <a
                        href={activeNotice.attachmentUrl ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-blue-700 hover:underline"
                      >
                        <ExternalLink className="w-4 h-4" />
                        링크 직접 열기
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
