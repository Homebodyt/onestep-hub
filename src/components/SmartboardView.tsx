import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  SMARTBOARD_THEMES,
  type SmartboardPayload,
  type SmartboardThemeId,
} from '../types/portal.ts';
import {
  buildDemoSmartboardPayload,
  SMARTBOARD_THEME_TOKENS,
  SmartboardCanvas,
} from './SmartboardCanvas.tsx';

interface SmartboardViewProps {
  initialGrade: number;
  initialClassNum: number;
  initialDemo?: boolean;
  onExit: () => void;
}

export function SmartboardView({
  initialGrade,
  initialClassNum,
  initialDemo,
  onExit,
}: SmartboardViewProps) {
  const [grade, setGrade] = useState(initialGrade);
  const [classNum, setClassNum] = useState(initialClassNum);
  const [demoMode, setDemoMode] = useState(
    () =>
      initialDemo ??
      new URLSearchParams(window.location.search).get('demo') === '1'
  );
  const [data, setData] = useState<SmartboardPayload | null>(null);
  const [themeOverride, setThemeOverride] = useState<SmartboardThemeId | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsHint, setFsHint] = useState<string | null>(null);
  const [showControls, setShowControls] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(
    () => window.innerHeight > window.innerWidth && window.innerWidth < 900
  );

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
    const onResize = () => {
      setIsPortraitMobile(
        window.innerHeight > window.innerWidth && window.innerWidth < 900
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      if (document.fullscreenElement) setFsHint(null);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    setFsHint(null);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setFsHint('현재 브라우저에서는 자동 전체화면이 제한됩니다. PC에서는 F11, 휴대폰에서는 가로로 돌려 확인해 주세요.');
    }
  }

  const activeThemeId: SmartboardThemeId =
    themeOverride ?? data?.theme ?? 'clean-white';

  const displayData: SmartboardPayload = useMemo(() => {
    if (demoMode) {
      return buildDemoSmartboardPayload(
        grade,
        classNum,
        data?.schoolName || '하이캠퍼스 고등학교',
        activeThemeId
      );
    }
    if (data) return data;
    return {
      schoolName: '하이캠퍼스 고등학교',
      academicYear: 2026,
      semester: '1학기',
      grade,
      classNum,
      theme: activeThemeId,
      ddayTitle: grade === 3 ? '대학수학능력시험' : '학사 주요 일정',
      ddayDate: new Date().toISOString().slice(0, 10),
      lunchMenu: '',
      smartboardBanner: '안내 데이터를 불러오는 중입니다.',
      homeroomBanner: '',
      dutyNumbers: '',
      timetableText: '',
      generatedAt: now.toISOString(),
      schoolNotices: [],
      classNotices: [],
      upcomingDeadlines: [],
      notices: [],
    };
  }, [demoMode, grade, classNum, data, activeThemeId, now]);

  const themeTokens = SMARTBOARD_THEME_TOKENS[activeThemeId];

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-hidden"
      style={{ backgroundColor: themeTokens.canvasHex }}
    >
      {/* Portrait Phone Helper Bar: keeps horizontal 16:9 ratio intact + obvious Back button */}
      {isPortraitMobile && (
        <div className="shrink-0 px-3 py-2 bg-slate-950/90 text-white flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onExit}
            className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1 font-semibold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            돌아가기
          </button>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 truncate">
            <RotateCw className="w-3.5 h-3.5 shrink-0" />
            가로로 돌리면 16:9 전체화면으로 커집니다
          </span>
          <button
            type="button"
            onClick={() => setDemoMode((prev) => !prev)}
            className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 font-semibold cursor-pointer shrink-0"
          >
            {demoMode ? '실제 보기' : '예시 보기'}
          </button>
        </div>
      )}

      {error && !demoMode && (
        <div
          role="alert"
          className="shrink-0 px-4 py-2 bg-red-600 text-white text-xs font-medium text-center"
        >
          {error}
        </div>
      )}

      {/* True 16:9 Classroom Smartboard Viewport (Zero Header Clutter) */}
      <div className="flex-1 min-h-0 relative">
        <SmartboardCanvas
          data={displayData}
          themeId={activeThemeId}
          now={now}
          isDemo={demoMode}
          fitMode="contain"
        />

        {/* Single Discreet Floating Control Trigger (Bottom-Right Corner) */}
        <button
          type="button"
          onClick={() => setShowControls(true)}
          aria-label="전자칠판 설정 열기"
          className="fixed right-3 bottom-2.5 z-40 h-9 px-3 rounded-full bg-slate-950/55 hover:bg-slate-950/85 text-white/90 text-xs font-semibold backdrop-blur-xs border border-white/15 inline-flex items-center gap-1.5 transition-opacity cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">설정</span>
        </button>
      </div>

      {/* Floating Settings Drawer (Hidden During Normal Classroom Display) */}
      {showControls && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowControls(false)}
        >
          <div
            className="bg-white text-slate-900 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">전자칠판 화면 설정</h2>
                <p className="text-xs text-slate-500">
                  평소에는 닫아두면 16:9 칠판 화면만 깔끔하게 보입니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowControls(false)}
                aria-label="설정 닫기"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Grade & Class */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  학년
                </label>
                <select
                  value={grade}
                  onChange={(e) => {
                    setGrade(Number(e.target.value));
                    setThemeOverride(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                >
                  <option value={1}>1학년</option>
                  <option value={2}>2학년</option>
                  <option value={3}>3학년</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  반
                </label>
                <select
                  value={classNum}
                  onChange={(e) => {
                    setClassNum(Number(e.target.value));
                    setThemeOverride(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
                >
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((c) => (
                    <option key={c} value={c}>
                      {c}반
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4 Theme Quick Switcher */}
            <div>
              <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                화면 테마 미리보기
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SMARTBOARD_THEMES.map((item) => {
                  const active = activeThemeId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setThemeOverride(item.id)}
                      className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        active
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-md border border-black/15 shrink-0"
                        style={{ backgroundColor: item.previewBg }}
                      />
                      <span className="truncate">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Data Mode + Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDemoMode((prev) => !prev)}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  demoMode
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {demoMode ? '실제 학교 데이터 보기' : '예시 데이터 채워보기'}
              </button>
              <button
                type="button"
                onClick={() => void loadBoard()}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                새로고침
              </button>
            </div>

            {fsHint && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                {fsHint}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="flex-1 h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-4 h-4" />
                    전체화면 해제
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4" />
                    브라우저 전체화면
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onExit}
                className="h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                돌아가기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
