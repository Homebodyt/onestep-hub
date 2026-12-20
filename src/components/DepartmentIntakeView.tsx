import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Send } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { SCHOOL_DEPARTMENTS, type NoticeCategory } from '../types/portal.ts';

interface DepartmentIntakeViewProps {
  schoolName: string;
  onBack: () => void;
}

const INTAKE_CATEGORIES: NoticeCategory[] = [
  '부서안내',
  '입시안내',
  '수합안내',
  '학사일정',
  '일반공지',
];

export function DepartmentIntakeView({
  schoolName,
  onBack,
}: DepartmentIntakeViewProps) {
  const [deptCode, setDeptCode] = useState('');
  const [department, setDepartment] = useState(SCHOOL_DEPARTMENTS[0]);
  const [authorName, setAuthorName] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('부서안내');
  const [targetGrade, setTargetGrade] = useState(0);
  const [targetClass, setTargetClass] = useState(0);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [showOnBoard, setShowOnBoard] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/api/department-requests',
        {
          method: 'POST',
          body: {
            deptCode,
            department,
            authorName,
            category,
            targetGrade,
            targetClass: targetGrade === 0 ? 0 : targetClass,
            title,
            content,
            dueDate: dueDate || null,
            attachmentLabel: attachmentLabel || null,
            attachmentUrl: attachmentUrl || null,
            isUrgent,
            showOnBoard,
          },
        }
      );
      setSuccessMsg(res.message);
      setTitle('');
      setContent('');
      setDueDate('');
      setAttachmentLabel('');
      setAttachmentUrl('');
      setIsUrgent(false);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : '안내 접수에 실패했습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 pb-24">
      {/* Compact Native App Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="뒤로가기"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="text-center min-w-0">
          <h1 className="text-base font-bold text-slate-900 truncate">
            타 부서 공지 접수
          </h1>
          <p className="text-[11px] text-slate-500 truncate">{schoolName}</p>
        </div>
        <div className="w-11" aria-hidden="true" />
      </header>

      <main className="max-w-xl mx-auto px-4 py-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <p className="font-semibold">접수 완료</p>
                <p className="mt-0.5 text-xs text-emerald-700">{successMsg}</p>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">작성자 인증</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  부서 확인코드
                </label>
                <input
                  type="password"
                  required
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  placeholder="확인코드"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  소속 부서
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {SCHOOL_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  교사 성함
                </label>
                <input
                  type="text"
                  required
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="예: 이진학"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">안내 내용</h2>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  분류
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                  className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium"
                >
                  {INTAKE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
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
                  className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium"
                >
                  <option value={0}>전교생</option>
                  <option value={1}>1학년</option>
                  <option value={2}>2학년</option>
                  <option value={3}>3학년</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  대상 반
                </label>
                <select
                  value={targetClass}
                  disabled={targetGrade === 0}
                  onChange={(e) => setTargetClass(Number(e.target.value))}
                  className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium disabled:opacity-40"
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
                placeholder="학생에게 전달할 안내 제목"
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
                placeholder="일시, 장소, 준비물 등을 적어 주세요."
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
                  placeholder="예: 안내문 보기"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnBoard}
                  onChange={(e) => setShowOnBoard(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                학급 전자칠판 표시
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isUrgent}
                  onChange={(e) => setIsUrgent(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-red-600"
                />
                긴급 강조
              </label>
            </div>
          </div>

          {/* Sticky Bottom Primary CTA */}
          <div className="fixed bottom-0 left-0 right-0 z-30 p-4 pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200">
            <div className="max-w-xl mx-auto">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold transition-transform cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                {submitting ? '접수 중...' : '게시 승인 요청하기'}
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
