import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import {
  NOTICE_CATEGORIES,
  SCHOOL_DEPARTMENTS,
  type NoticeCategory,
  type NoticeItem,
  type PortalUser,
} from '../types/portal.ts';

interface NoticeComposeModalProps {
  token: string;
  user: PortalUser;
  onClose: () => void;
  onCreated: (notice: NoticeItem) => void;
}

export function NoticeComposeModal({
  token,
  user,
  onClose,
  onCreated,
}: NoticeComposeModalProps) {
  const isHomeroom = user.role === 'homeroom';
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoticeCategory>(
    isHomeroom ? '학급공지' : '일반공지'
  );
  const [department, setDepartment] = useState(
    isHomeroom ? user.department : SCHOOL_DEPARTMENTS[0]
  );
  const [targetGrade, setTargetGrade] = useState(
    isHomeroom ? user.grade ?? 1 : 0
  );
  const [targetClass, setTargetClass] = useState(
    isHomeroom ? user.classNum ?? 1 : 0
  );
  const [dueDate, setDueDate] = useState('');
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isUrgent, setIsUrgent] = useState(false);
  const [showOnBoard, setShowOnBoard] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ notice: NoticeItem }>('/api/notices', {
        method: 'POST',
        token,
        body: {
          title,
          content,
          category,
          department,
          targetGrade: isHomeroom ? user.grade : targetGrade,
          targetClass: isHomeroom
            ? user.classNum
            : targetGrade === 0
            ? 0
            : targetClass,
          dueDate: dueDate || null,
          attachmentLabel: attachmentLabel || null,
          attachmentUrl: attachmentUrl || null,
          isPinned,
          isUrgent,
          showOnBoard,
        },
      });
      onCreated(res.notice);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : '공지 등록에 실패했습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="새 안내사항 작성"
    >
      <div className="bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Bottom-sheet drag handle on mobile */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">새 안내 작성</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isHomeroom
                ? `${user.grade}학년 ${user.classNum}반 학생 앱 · 전자칠판 즉시 게시`
                : '선택한 학년·반 학생 앱과 전자칠판에 즉시 게시'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4 pb-safe"
        >
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                분류
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {NOTICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                발신 부서
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                disabled={isHomeroom}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm disabled:opacity-60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {!isHomeroom && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  대상 학년
                </label>
                <select
                  value={targetGrade}
                  onChange={(e) => {
                    const g = Number(e.target.value);
                    setTargetGrade(g);
                    if (g === 0) setTargetClass(0);
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                >
                  <option value={0}>전교생</option>
                  <option value={1}>1학년</option>
                  <option value={2}>2학년</option>
                  <option value={3}>3학년</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  대상 학급
                </label>
                <select
                  value={targetClass}
                  disabled={targetGrade === 0}
                  onChange={(e) => setTargetClass(Number(e.target.value))}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm disabled:opacity-40"
                >
                  <option value={0}>전체 반</option>
                  {Array.from({ length: 15 }, (_, idx) => idx + 1).map((c) => (
                    <option key={c} value={c}>
                      {c}반
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              제목
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="공지 제목을 입력하세요"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              내용
            </label>
            <textarea
              required
              rows={4}
              maxLength={4000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="안내 내용을 입력하세요"
              className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                마감일 (선택)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                첨부 링크 URL (선택)
              </label>
              <input
                type="url"
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>
          </div>

          {attachmentUrl.trim().length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                첨부 링크 표시 이름 (선택)
              </label>
              <input
                type="text"
                value={attachmentLabel}
                onChange={(e) => setAttachmentLabel(e.target.value)}
                placeholder="예: 가정통신문 보기"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showOnBoard}
                onChange={(e) => setShowOnBoard(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              전자칠판 표시
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              상단 고정
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-red-600"
              />
              긴급
            </label>
          </div>

          <div className="pt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-[2] h-12 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold transition-transform cursor-pointer"
            >
              {submitting ? '게시 중...' : '공지 게시하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
