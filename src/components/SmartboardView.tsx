import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Maximize2,
  Minimize2,
  Pin,
  RefreshCw,
} from 'lucide-react';
import { apiFetch, computeDday, formatShortDate } from '../lib/api.ts';
import {
  formatTargetAudience,
  type SmartboardPayload,
} from '../types/portal.ts';

interface SmartboardViewProps {
  initialGrade: number;
  initialClassNum: number;
  onExit: () => void;
}

function formatKoreanClock(now: Date): { time: string; date: string } {
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const day = days[now.getDay()];
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return {
    time: `${hh}:${mm}:${ss}`,
    date: `${y}년 ${m}월 ${d}일 (${day})`,
  };
}

export function SmartboardView({
  initialGrade,
  initialClassNum,
  onExit,
}: SmartboardViewProps) {
  const [grade, setGrade] = useState(initialGrade);
  const [classNum, setClassNum] = useState(initialClassNum);
  const [board, setBoard] = useState<SmartboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadBoard = useCallback(async () => {
    setErrorMsg(null);
    try {
      const data = await apiFetch<SmartboardPayload>(
        `/api/smartboard?grade=${grade}&classNum=${classNum}`
      );
      setBoard(data);
    } catch {
      setErrorMsg('전자칠판 공지를 불러오지 못했습니다. 잠시 후 다시 시도합니다.');
    } finally {
      setLoading(false);
    }
  }, [grade, classNum]);

  useEffect(() => {
    setLoading(true);
    void loadBoard();
    const interval = window.setInterval(() => {
      void loadBoard();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [loadBoard]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'board');
    url.searchParams.set('grade', String(grade));
    url.searchParams.set('class', String(classNum));
    window.history.replaceState({}, '', url.toString());
  }, [grade, classNum]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside nested frames; ignore silently.
    }
  }

  const clock = formatKoreanClock(now);
  const dday = board ? computeDday(board.ddayDate) : null;
  const urgentOrPinned =
    board?.notices.filter((n) => n.isUrgent || n.isPinned).slice(0, 3) ?? [];
  const regularNotices =
    board?.notices.filter((n) => !n.isUrgent && !n.isPinned) ?? [];

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Smartboard Top Bar */}
      <header className="border-b border-slate-800 bg-[#0F172A] px-6 lg:px-10 h-18 flex items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <span className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            {board?.schoolName || '학급 전자칠판'}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <div className="flex items-center gap-2">
            <select
              aria-label="학년 선택"
              value={grade}
              onChange={(e) => setGrade(Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-slate-800 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value={1}>1학년</option>
              <option value={2}>2학년</option>
              <option value={3}>3학년</option>
            </select>
            <select
              aria-label="반 선택"
              value={classNum}
              onChange={(e) => setClassNum(Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-slate-800 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {Array.from({ length: 15 }, (_, idx) => idx + 1).map((c) => (
                <option key={c} value={c}>
                  {c}반
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            새로고침
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                전체화면 종료
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                전체화면
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            포털로
          </button>
        </div>
      </header>

      {/* Main 16:9 Classroom Display Body */}
      <main className="flex-1 px-6 lg:px-10 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-[1600px] w-full mx-auto">
        {/* Left column: Clock, D-Day, Urgent/Pinned Focus */}
        <section className="lg:col-span-4 flex flex-col gap-6">
          <div className="bg-[#131C31] border border-slate-800 rounded-xl p-6 space-y-2">
            <p className="text-sm font-medium text-slate-400 tracking-wide">
              {clock.date}
            </p>
            <p className="text-5xl xl:text-6xl font-semibold text-white font-mono-tabular tracking-tight">
              {clock.time}
            </p>
            <p className="pt-2 text-sm text-slate-300">
              {grade}학년 {classNum}반 안내 보드 · 개인정보 비노출 모드
            </p>
          </div>

          {board && dday && (
            <div className="bg-[#131C31] border border-slate-800 rounded-xl p-6 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400">주요 일정 카운트다운</p>
                <p className="mt-1 text-lg font-semibold text-white truncate">
                  {board.ddayTitle}
                </p>
                <p className="mt-1 text-xs text-slate-400 font-mono-tabular">
                  {formatShortDate(board.ddayDate)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span className="text-3xl xl:text-4xl font-bold text-blue-400 font-mono-tabular">
                  {dday.label}
                </span>
              </div>
            </div>
          )}

          <div className="bg-[#131C31] border border-slate-800 rounded-xl p-6 flex-1 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white tracking-wide">
                필독 · 긴급 안내
              </h2>
              <span className="text-xs text-slate-400 font-mono-tabular">
                {urgentOrPinned.length}건
              </span>
            </div>

            {urgentOrPinned.length === 0 ? (
              <p className="text-sm text-slate-400 leading-relaxed">
                현재 등록된 긴급·상단 고정 안내가 없습니다.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {urgentOrPinned.map((item) => (
                  <article key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      {item.isUrgent ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          긴급
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                          <Pin className="w-3.5 h-3.5" />
                          필독
                        </span>
                      )}
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-300">{item.department}</span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-400">
                        {formatTargetAudience(item.targetGrade, item.targetClass)}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed line-clamp-3">
                      {item.content}
                    </p>
                    {item.dueDate && (
                      <p className="text-xs text-amber-300 font-mono-tabular">
                        마감 {formatShortDate(item.dueDate)}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right column: Full classroom & school notice feed */}
        <section className="lg:col-span-8 flex flex-col gap-6">
          <div className="bg-[#131C31] border border-slate-800 rounded-xl p-6 lg:p-8 flex-1 flex flex-col">
            <div className="flex items-center justify-between pb-5 border-b border-slate-800">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  {grade}학년 {classNum}반 오늘의 안내사항
                </h1>
                {board?.smartboardBanner && (
                  <p className="mt-1 text-sm text-slate-300">{board.smartboardBanner}</p>
                )}
              </div>
              <span className="text-sm text-slate-400 font-mono-tabular whitespace-nowrap">
                총 {board?.notices.length ?? 0}건 게시 중
              </span>
            </div>

            {errorMsg && (
              <div className="mt-5 p-4 rounded-lg bg-red-950/60 border border-red-800 text-sm text-red-200">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="mt-6 space-y-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-lg bg-slate-800/60 border border-slate-800"
                  />
                ))}
              </div>
            ) : board && board.notices.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
                <p className="text-lg font-semibold text-slate-200">
                  현재 전자칠판에 게시된 안내사항이 없습니다.
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  총괄 교사 또는 담임 선생님이 공지를 등록하면 자동으로 여기에 표시됩니다.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-800">
                {(regularNotices.length > 0 ? regularNotices : board?.notices ?? []).map(
                  (notice) => (
                    <article key={notice.id} className="py-5 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-semibold text-blue-300">
                          {notice.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-300">{notice.department}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatTargetAudience(notice.targetGrade, notice.targetClass)}
                        </span>
                        {notice.dueDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-mono-tabular">
                              기한 {formatShortDate(notice.dueDate)}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-xl font-bold text-white leading-snug">
                        {notice.title}
                      </h3>
                      <p className="text-base text-slate-300 leading-relaxed whitespace-pre-line">
                        {notice.content}
                      </p>
                    </article>
                  )
                )}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
