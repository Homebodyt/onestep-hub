import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, ApiError, previewStudentId } from '../lib/api.ts';
import type { BootstrapStatus, PortalUser, SchoolSettings } from '../types/portal.ts';

interface AuthGateProps {
  bootstrap: BootstrapStatus;
  onAuthenticated: (payload: {
    token: string;
    user: PortalUser;
    settings: SchoolSettings;
  }) => void;
  onOpenDepartmentIntake: () => void;
}

export function AuthGate({
  bootstrap,
  onAuthenticated,
  onOpenDepartmentIntake,
}: AuthGateProps) {
  const [loginTab, setLoginTab] = useState<'student' | 'teacher'>('student');
  const [loginId, setLoginId] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // One-time admin initialization sheet (opened only when requested)
  const [showSetupSheet, setShowSetupSheet] = useState(false);
  const [schoolName, setSchoolName] = useState(
    bootstrap.schoolName || '하이캠퍼스 고등학교'
  );
  const [adminId, setAdminId] = useState('admin');
  const [adminName, setAdminName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [seedSamples, setSeedSamples] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupSubmitting, setSetupSubmitting] = useState(false);

  React.useEffect(() => {
    const onPopState = () => {
      if (showSetupSheet) {
        setShowSetupSheet(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showSetupSheet]);

  function openSetupSheet() {
    setSetupError(null);
    setShowSetupSheet(true);
    window.history.pushState({ hicampus: 'setup-sheet' }, '', window.location.href);
  }

  const studentPreview = loginTab === 'student' ? previewStudentId(loginId) : null;

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!bootstrap.initialized) {
      setErrorMsg('아직 관리자 초기 설정이 완료되지 않았습니다. 아래에서 최초 설정을 진행해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: PortalUser;
        settings: SchoolSettings;
      }>('/api/auth/login', {
        method: 'POST',
        body: {
          loginType: loginTab,
          loginId,
          name,
          password,
        },
      });
      onAuthenticated(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '로그인에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBootstrapSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSetupError(null);
    setSetupSubmitting(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: PortalUser;
        settings: SchoolSettings;
      }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          schoolName,
          adminId,
          adminName,
          password: adminPassword,
          deptCode,
          seedSamples,
        },
      });
      onAuthenticated(res);
    } catch (err) {
      setSetupError(
        err instanceof ApiError ? err.message : '초기 설정에 실패했습니다.'
      );
    } finally {
      setSetupSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-white sm:bg-[#F4F6FA] text-slate-900 flex flex-col justify-between sm:items-center sm:justify-center sm:p-6">
      <div className="w-full max-w-[400px] mx-auto flex-1 sm:flex-none flex flex-col justify-between sm:justify-center bg-white sm:border sm:border-slate-200/80 sm:rounded-3xl sm:shadow-xs px-6 pt-14 pb-8 sm:p-8">
        {/* Top + Center: Pure Native App Login */}
        <div className="flex-1 flex flex-col justify-center space-y-8">
          {/* App Icon & Name */}
          <div className="flex flex-col items-center text-center space-y-3">
            <img
              src="/pwa-192x192.png"
              alt="하이캠퍼스"
              referrerPolicy="no-referrer"
              className="w-[72px] h-[72px] rounded-[20px] shadow-xs border border-slate-100"
            />
            <div className="space-y-0.5">
              <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
                {bootstrap.schoolName}
              </h1>
              <p className="text-xs font-medium text-slate-400">
                {bootstrap.academicYear}학년도 · {bootstrap.semester}
              </p>
            </div>
          </div>

          {/* Segmented Role Switch */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('student');
                  setErrorMsg(null);
                }}
                className={`h-11 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  loginTab === 'student'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                학생
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('teacher');
                  setErrorMsg(null);
                }}
                className={`h-11 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  loginTab === 'teacher'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                교사
              </button>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-3">
              {errorMsg && (
                <div
                  role="alert"
                  className="px-3.5 py-3 rounded-2xl bg-red-50 text-xs font-medium text-red-700 leading-relaxed"
                >
                  {errorMsg}
                </div>
              )}

              <div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    aria-label={loginTab === 'student' ? '학번 5자리' : '교사 아이디'}
                    inputMode={loginTab === 'student' ? 'numeric' : 'text'}
                    maxLength={loginTab === 'student' ? 5 : 32}
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder={
                      loginTab === 'student' ? '학번 5자리 (예: 30201)' : '교사 아이디'
                    }
                    className="w-full h-[52px] px-4 rounded-2xl bg-slate-100/80 text-[15px] font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors"
                  />
                  {studentPreview && (
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-blue-700">
                      {studentPreview}
                    </span>
                  )}
                </div>
              </div>

              <input
                type="text"
                required
                aria-label="이름"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={loginTab === 'student' ? '이름' : '교사 성함'}
                className="w-full h-[52px] px-4 rounded-2xl bg-slate-100/80 text-[15px] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors"
              />

              <input
                type="password"
                required
                aria-label="비밀번호"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호"
                className="w-full h-[52px] px-4 rounded-2xl bg-slate-100/80 text-[15px] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors"
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-[52px] mt-2 rounded-2xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50 text-white text-[15px] font-semibold transition-transform cursor-pointer"
              >
                {submitting ? '로그인 중...' : '로그인'}
              </button>
            </form>

            {!bootstrap.initialized && (
              <div className="pt-2 space-y-2">
                <div className="rounded-2xl bg-blue-50 border border-blue-200/80 px-4 py-3 text-center space-y-2">
                  <p className="text-xs text-blue-900 leading-relaxed">
                    새 데이터베이스에 아직 계정이 없습니다. 아래 버튼으로 <strong>관리자 계정을 1회 생성</strong>하시면 이후부터 영구 저장됩니다.
                  </p>
                  <button
                    type="button"
                    onClick={openSetupSheet}
                    className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    최초 1회 관리자 계정 만들기
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Minimal Footer Utility Link */}
        <div className="pt-8 sm:pt-6 flex items-center justify-center text-xs text-slate-400">
          <button
            type="button"
            onClick={onOpenDepartmentIntake}
            className="py-1.5 px-2 hover:text-slate-600 transition-colors cursor-pointer"
          >
            타 부서 선생님 공지 접수
          </button>
        </div>
      </div>

      {/* Bottom Sheet: First-Run Admin Setup */}
      {showSetupSheet && !bootstrap.initialized && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setShowSetupSheet(false)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[90dvh] overflow-y-auto p-6 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                관리자 초기 설정
              </h2>
              <button
                type="button"
                onClick={() => setShowSetupSheet(false)}
                aria-label="닫기"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBootstrapSubmit} className="space-y-3">
              {setupError && (
                <div
                  role="alert"
                  className="px-3.5 py-3 rounded-2xl bg-red-50 text-xs font-medium text-red-700"
                >
                  {setupError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  학교 이름
                </label>
                <input
                  type="text"
                  required
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="예: 한빛고등학교"
                  className="w-full h-12 px-4 rounded-2xl bg-slate-100/80 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    관리자 아이디
                  </label>
                  <input
                    type="text"
                    required
                    value={adminId}
                    onChange={(e) => setAdminId(e.target.value)}
                    placeholder="admin"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-100/80 text-sm font-mono-tabular text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    교사 성함
                  </label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-100/80 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    비밀번호 (4자+)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="4자리 이상"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-100/80 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    부서 확인코드
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="예: 2026"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-100/80 text-sm font-mono-tabular text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={seedSamples}
                  onChange={(e) => setSeedSamples(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span className="text-xs text-slate-500 leading-relaxed">
                  테스트용 담임(<span className="font-mono-tabular">t302</span>)·학생(
                  <span className="font-mono-tabular">30201</span>, 비번{' '}
                  <span className="font-mono-tabular">1234</span>) 및 예시 공지 함께 생성
                </span>
              </label>

              <button
                type="submit"
                disabled={setupSubmitting}
                className="w-full h-[52px] mt-1 rounded-2xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold transition-transform cursor-pointer"
              >
                {setupSubmitting ? '설정 중...' : '설정 완료 후 시작'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
