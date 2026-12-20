import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  ExternalLink,
  Home,
  Inbox,
  KeyRound,
  LogOut,
  Monitor,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  apiFetch,
  ApiError,
  computeDday,
  formatShortDate,
  isSafeHttpUrl,
} from '../lib/api.ts';
import {
  formatStudentClassLabel,
  formatTargetAudience,
  NOTICE_CATEGORIES,
  type NoticeCategory,
  type NoticeItem,
  type PortalUser,
  type SchoolSettings,
} from '../types/portal.ts';
import { NoticeComposeModal } from './NoticeComposeModal.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SmartboardManagerPanel } from './SmartboardManagerPanel.tsx';

type WorkspaceTab =
  | 'home'
  | 'notices'
  | 'smartboard'
  | 'approvals'
  | 'roster'
  | 'settings'
  | 'account';

interface PortalWorkspaceProps {
  token: string;
  user: PortalUser;
  settings: SchoolSettings;
  onSettingsUpdated: (settings: SchoolSettings) => void;
  onOpenSmartboard: (grade?: number, classNum?: number, demo?: boolean) => void;
  onLogout: () => void;
}

export function PortalWorkspace({
  token,
  user,
  settings,
  onSettingsUpdated,
  onOpenSmartboard,
  onLogout,
}: PortalWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [pendingNotices, setPendingNotices] = useState<NoticeItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingNotices, setLoadingNotices] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | NoticeCategory>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNotice, setSelectedNotice] = useState<NoticeItem | null>(null);
  const [showCompose, setShowCompose] = useState(false);

  // Roster state
  const [roster, setRoster] = useState<PortalUser[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [defaultStudentPass, setDefaultStudentPass] = useState('1234');
  const [bulkResult, setBulkResult] = useState<string | null>(null);
  const [teacherId, setTeacherId] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherPass, setTeacherPass] = useState('1234');
  const [teacherGrade, setTeacherGrade] = useState(3);
  const [teacherClass, setTeacherClass] = useState(1);
  const [resetTarget, setResetTarget] = useState<PortalUser | null>(null);
  const [resetPassValue, setResetPassValue] = useState('1234');

  // Settings state (admin)
  const [editSchoolName, setEditSchoolName] = useState(settings.schoolName);
  const [editYear, setEditYear] = useState(settings.academicYear);
  const [editSemester, setEditSemester] = useState(settings.semester);
  const [editDdayTitle, setEditDdayTitle] = useState(settings.ddayTitle);
  const [editDdayDate, setEditDdayDate] = useState(settings.ddayDate);
  const [editBanner, setEditBanner] = useState(settings.smartboardBanner);
  const [editDeptCode, setEditDeptCode] = useState('');

  // Account password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [bannerMessage, setBannerMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Sync in-app tabs & modals with browser history so Android Back button steps back instead of exiting the app
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const st = event.state as { hicampus?: string; tab?: WorkspaceTab } | null;
      if (st?.hicampus === 'smartboard' || st?.hicampus === 'department') {
        return;
      }
      if (showCompose) {
        setShowCompose(false);
        return;
      }
      if (resetTarget) {
        setResetTarget(null);
        return;
      }
      if (selectedNotice) {
        setSelectedNotice(null);
        return;
      }
      if (st?.hicampus === 'workspace-tab' && st.tab) {
        setActiveTab(st.tab);
        return;
      }
      if (activeTab !== 'home') {
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeTab, selectedNotice, showCompose, resetTarget]);

  const navigateTab = useCallback(
    (nextTab: WorkspaceTab) => {
      if (nextTab === activeTab) return;
      setActiveTab(nextTab);
      if (nextTab !== 'home') {
        window.history.pushState(
          { hicampus: 'workspace-tab', tab: nextTab },
          '',
          window.location.href
        );
      }
    },
    [activeTab]
  );

  const openNoticeDetail = useCallback((notice: NoticeItem) => {
    setSelectedNotice(notice);
    window.history.pushState(
      { hicampus: 'workspace-modal', modal: 'notice' },
      '',
      window.location.href
    );
  }, []);

  const openComposeModal = useCallback(() => {
    setShowCompose(true);
    window.history.pushState(
      { hicampus: 'workspace-modal', modal: 'compose' },
      '',
      window.location.href
    );
  }, []);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setBannerMessage({ type, text });
  };

  const loadNotices = useCallback(async () => {
    setLoadingNotices(true);
    try {
      const pubRes = await apiFetch<{
        notices: NoticeItem[];
        pendingCount: number;
      }>('/api/notices?status=published', { token });
      setNotices(pubRes.notices);
      setPendingCount(pubRes.pendingCount);

      if (user.role === 'admin') {
        const pendRes = await apiFetch<{
          notices: NoticeItem[];
          pendingCount: number;
        }>('/api/notices?status=pending', { token });
        setPendingNotices(pendRes.notices);
        setPendingCount(pendRes.pendingCount);
      }
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '공지를 불러오지 못했습니다.'
      );
    } finally {
      setLoadingNotices(false);
    }
  }, [token, user.role]);

  const loadRoster = useCallback(async () => {
    if (user.role === 'student') return;
    setLoadingRoster(true);
    try {
      const res = await apiFetch<{ users: PortalUser[] }>('/api/users', { token });
      setRoster(res.users);
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '명단을 불러오지 못했습니다.'
      );
    } finally {
      setLoadingRoster(false);
    }
  }, [token, user.role]);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  useEffect(() => {
    if (activeTab === 'roster') {
      void loadRoster();
    }
  }, [activeTab, loadRoster]);

  const filteredNotices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notices.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q)
      );
    });
  }, [notices, categoryFilter, searchTerm]);

  const featuredNotices = useMemo(
    () => notices.slice(0, 5),
    [notices]
  );

  const urgentCount = useMemo(
    () => notices.filter((n) => n.isUrgent || n.isPinned).length,
    [notices]
  );

  const userGradeKey =
    user.grade && (user.grade === 1 || user.grade === 2 || user.grade === 3)
      ? (String(user.grade) as '1' | '2' | '3')
      : null;
  const activeDdayConfig =
    userGradeKey && settings.gradeDdays?.[userGradeKey]
      ? settings.gradeDdays[userGradeKey]
      : { title: settings.ddayTitle, date: settings.ddayDate };
  const dday = computeDday(activeDdayConfig.date);

  async function handleApproveNotice(
    noticeId: number,
    status: 'published' | 'rejected'
  ) {
    try {
      await apiFetch(`/api/notices/${noticeId}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      showFeedback(
        'ok',
        status === 'published'
          ? '부서 안내를 승인하여 학생 앱과 전자칠판에 게시했습니다.'
          : '부서 안내 요청을 반려했습니다.'
      );
      await loadNotices();
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '처리에 실패했습니다.'
      );
    }
  }

  async function handleToggleBoard(notice: NoticeItem) {
    try {
      await apiFetch(`/api/notices/${notice.id}`, {
        method: 'PATCH',
        token,
        body: { showOnBoard: !notice.showOnBoard },
      });
      await loadNotices();
      if (selectedNotice?.id === notice.id) {
        setSelectedNotice({ ...notice, showOnBoard: !notice.showOnBoard });
      }
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '전자칠판 표시 변경에 실패했습니다.'
      );
    }
  }

  async function handleDeleteNotice(noticeId: number) {
    try {
      await apiFetch(`/api/notices/${noticeId}`, {
        method: 'DELETE',
        token,
      });
      if (selectedNotice?.id === noticeId) {
        setSelectedNotice(null);
      }
      showFeedback('ok', '공지를 삭제했습니다.');
      await loadNotices();
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '공지 삭제에 실패했습니다.'
      );
    }
  }

  async function handleBulkStudents(e: React.FormEvent) {
    e.preventDefault();
    setBulkResult(null);
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const entries = lines.map((line) => {
      const parts = line.split(/[\s,\t]+/).filter(Boolean);
      return {
        studentId: parts[0] || '',
        name: parts[1] || '',
        password: parts[2] || defaultStudentPass,
      };
    });
    try {
      const res = await apiFetch<{
        insertedCount: number;
        skipped: Array<{ line: string; reason: string }>;
      }>('/api/users/students/bulk', {
        method: 'POST',
        token,
        body: { entries, defaultPassword: defaultStudentPass },
      });
      const skippedText =
        res.skipped.length > 0
          ? ` / 건너뜀 ${res.skipped.length}건`
          : '';
      setBulkResult(`학생 ${res.insertedCount}명 등록 완료${skippedText}`);
      setBulkText('');
      await loadRoster();
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '학생 일괄 등록에 실패했습니다.'
      );
    }
  }

  async function handleCreateTeacher(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/users/teacher', {
        method: 'POST',
        token,
        body: {
          loginId: teacherId,
          name: teacherName,
          password: teacherPass,
          grade: teacherGrade,
          classNum: teacherClass,
        },
      });
      setTeacherId('');
      setTeacherName('');
      showFeedback(
        'ok',
        `${teacherGrade}학년 ${teacherClass}반 담임 계정을 등록했습니다.`
      );
      await loadRoster();
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '담임 계정 등록에 실패했습니다.'
      );
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiFetch(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        token,
        body: { newPassword: resetPassValue },
      });
      showFeedback('ok', `${resetTarget.name} 계정의 비밀번호를 초기화했습니다.`);
      setResetTarget(null);
      setResetPassValue('1234');
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '비밀번호 초기화에 실패했습니다.'
      );
    }
  }

  async function handleDeleteUser(target: PortalUser) {
    try {
      await apiFetch(`/api/users/${target.id}`, {
        method: 'DELETE',
        token,
      });
      showFeedback('ok', `${target.name} 계정을 삭제했습니다.`);
      await loadRoster();
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '계정 삭제에 실패했습니다.'
      );
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ settings: SchoolSettings }>('/api/settings', {
        method: 'PATCH',
        token,
        body: {
          schoolName: editSchoolName,
          academicYear: editYear,
          semester: editSemester,
          ddayTitle: editDdayTitle,
          ddayDate: editDdayDate,
          smartboardBanner: editBanner,
          newDeptCode: editDeptCode || undefined,
        },
      });
      onSettingsUpdated(res.settings);
      setEditDeptCode('');
      showFeedback('ok', '학교 및 전자칠판 설정을 저장했습니다.');
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '설정 저장에 실패했습니다.'
      );
    }
  }

  async function handleSelfPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showFeedback('err', '새 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showFeedback('ok', '비밀번호를 변경했습니다.');
    } catch (err) {
      showFeedback(
        'err',
        err instanceof ApiError ? err.message : '비밀번호 변경에 실패했습니다.'
      );
    }
  }

  const roleLabel =
    user.role === 'admin'
      ? '총괄 교사'
      : user.role === 'homeroom'
      ? `${user.grade}학년 ${user.classNum}반 담임`
      : formatStudentClassLabel(user.grade, user.classNum, user.studentNum);

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'home', label: '홈', shortLabel: '홈', icon: Home },
    { id: 'notices', label: '공지 · 안내', shortLabel: '공지', icon: Bell },
    ...(user.role !== 'student'
      ? [
          {
            id: 'smartboard' as const,
            label: '전자칠판 관리',
            shortLabel: '전자칠판',
            icon: Monitor,
          },
        ]
      : []),
    ...(user.role === 'admin'
      ? [
          {
            id: 'approvals' as const,
            label: '부서 접수 승인',
            shortLabel: '승인',
            icon: Inbox,
            badge: pendingCount,
          },
        ]
      : []),
    ...(user.role !== 'student'
      ? [
          {
            id: 'roster' as const,
            label: user.role === 'homeroom' ? '우리 반 명단' : '학생 · 담임',
            shortLabel: user.role === 'homeroom' ? '우리반' : '명단',
            icon: Users,
          },
        ]
      : []),
    ...(user.role === 'admin'
      ? [
          {
            id: 'settings' as const,
            label: '학교 설정',
            shortLabel: '설정',
            icon: Settings,
          },
        ]
      : []),
    { id: 'account', label: '내 정보', shortLabel: '내정보', icon: User },
  ];

  // Mobile bottom bar uses up to 5 crisp thumb-zone tabs
  const mobileBottomTabs =
    user.role === 'admin'
      ? navItems.filter((i) => i.id !== 'account' && i.id !== 'roster')
      : navItems;

  const activeNavTitle =
    navItems.find((item) => item.id === activeTab)?.label ?? '홈';

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 flex">
      {/* Desktop Sidebar (md+) */}
      <aside className="hidden md:flex md:flex-col w-60 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <img
            src="/pwa-192x192.png"
            alt=""
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-lg shrink-0"
          />
          <span className="text-base font-bold tracking-tight text-slate-900 truncate">
            {settings.schoolName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateTab(item.id);
                  setBannerMessage(null);
                }}
                className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`text-xs font-mono-tabular font-bold ${
                      active ? 'text-blue-100' : 'text-blue-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {user.name}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {roleLabel} ·{' '}
              <span className="font-mono-tabular">{user.loginId}</span>
            </p>
          </div>
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center gap-2">
            {user.role !== 'student' ? (
              <button
                type="button"
                onClick={() =>
                  onOpenSmartboard(user.grade ?? 3, user.classNum ?? 1)
                }
                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Monitor className="w-3.5 h-3.5" />
                전자칠판 열기
              </button>
            ) : (
              <button
                type="button"
                onClick={onLogout}
                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                로그아웃
              </button>
            )}
            {user.role !== 'student' && (
              <button
                type="button"
                onClick={onLogout}
                aria-label="로그아웃"
                className="h-10 w-10 rounded-xl border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-center"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main App Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Native App Top Bar (56px mobile, 64px desktop) */}
        <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt=""
              referrerPolicy="no-referrer"
              className="md:hidden w-7 h-7 rounded-lg shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 truncate leading-tight">
                {activeTab === 'home' ? settings.schoolName : activeNavTitle}
              </h1>
              <p className="md:hidden text-[11px] text-slate-500 truncate">
                {user.name} · {roleLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user.role !== 'student' && (
              <button
                type="button"
                onClick={openComposeModal}
                className="h-10 px-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.98] text-white text-xs font-semibold transition-transform cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                공지 작성
              </button>
            )}

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigateTab('account')}
                aria-label="내 계정"
                className="md:hidden min-w-[44px] min-h-[44px] rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <User className="w-5 h-5" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable App Content (pb-24 on mobile to stay above bottom tab bar) */}
        <main className="flex-1 px-4 py-5 md:px-8 md:py-7 pb-24 md:pb-10 max-w-6xl w-full mx-auto space-y-5">
          {bannerMessage && (
            <div
              role="status"
              className={`px-4 py-3 rounded-2xl border text-sm flex items-center justify-between gap-3 ${
                bannerMessage.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{bannerMessage.text}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                aria-label="알림 닫기"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB: HOME (Native Mobile App Dashboard) */}
          {activeTab === 'home' && (
            <div className="space-y-5">
              {/* Top 2-Column App Summary Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-blue-700 text-white rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[112px]">
                  <p className="text-xs font-medium text-blue-100 truncate">
                    {activeDdayConfig.title}
                  </p>
                  <div>
                    <p className="text-3xl font-bold font-mono-tabular tracking-tight">
                      {dday.label}
                    </p>
                    <p className="text-[11px] text-blue-200 font-mono-tabular mt-0.5">
                      {formatShortDate(activeDdayConfig.date)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigateTab('notices')}
                  className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px] hover:border-slate-300 active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-500">전체 공지</p>
                  <div>
                    <p className="text-3xl font-bold text-slate-900 font-mono-tabular">
                      {notices.length}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      필독 · 긴급 {urgentCount}건
                    </p>
                  </div>
                </button>

                {user.role === 'admin' ? (
                  <button
                    type="button"
                    onClick={() => navigateTab('smartboard')}
                    className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px] hover:border-slate-300 active:scale-[0.99] transition-transform cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-500">
                      학급 전자칠판 관리
                    </p>
                    <div>
                      <p className="text-lg font-bold text-slate-900">
                        전체 · 학급별
                      </p>
                      <p className="text-[11px] text-blue-700 font-semibold mt-0.5">
                        테마 · 급식 · 디데이 설정 →
                      </p>
                    </div>
                  </button>
                ) : user.role === 'homeroom' ? (
                  <button
                    type="button"
                    onClick={() => navigateTab('smartboard')}
                    className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px] hover:border-slate-300 active:scale-[0.99] transition-transform cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-500">
                      우리 반 전자칠판
                    </p>
                    <div>
                      <p className="text-lg font-bold text-slate-900">
                        {user.grade}학년 {user.classNum}반
                      </p>
                      <p className="text-[11px] text-blue-700 font-semibold mt-0.5">
                        안내 · 테마 관리 →
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px]">
                    <p className="text-xs font-medium text-slate-500">
                      오늘의 급식
                    </p>
                    <p className="text-xs font-medium text-slate-800 line-clamp-3 leading-relaxed">
                      {settings.lunchMenu || '등록된 급식 메뉴가 없습니다.'}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    user.role !== 'student'
                      ? navigateTab('roster')
                      : navigateTab('account')
                  }
                  className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px] hover:border-slate-300 active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-500">
                    {user.role !== 'student' ? '학생 · 담임 관리' : '내 계정'}
                  </p>
                  <div>
                    <p className="text-lg font-bold text-slate-900 truncate">
                      {user.name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {user.role !== 'student'
                        ? '명단 등록 · 비번 초기화'
                        : '비밀번호 변경'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Latest Notices Tap List */}
              <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    최근 안내사항
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigateTab('notices')}
                    className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    전체보기
                  </button>
                </div>

                {loadingNotices ? (
                  <div className="p-5 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-14 rounded-xl bg-slate-100" />
                    ))}
                  </div>
                ) : featuredNotices.length === 0 ? (
                  <div className="py-12 px-5 text-center text-sm text-slate-500">
                    아직 등록된 안내사항이 없습니다.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {featuredNotices.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openNoticeDetail(item)}
                        className="w-full min-h-[68px] px-5 py-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {item.isUrgent && (
                              <span className="font-bold text-red-600">긴급</span>
                            )}
                            {!item.isUrgent && item.isPinned && (
                              <span className="font-bold text-amber-700">필독</span>
                            )}
                            <span className="font-semibold text-blue-700">
                              {item.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.department}</span>
                            {item.dueDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-amber-700">
                                  ~{formatShortDate(item.dueDate)}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {item.title}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Quick Actions Row on Mobile */}
              <div className="md:hidden bg-white border border-slate-200/90 rounded-2xl p-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onOpenSmartboard(user.grade ?? 3, user.classNum ?? 1)
                  }
                  className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  전자칠판 모드
                </button>
                <div className="shrink-0">
                  <PWAInstallButton variant="inline" />
                </div>
              </div>
            </div>
          )}

          {/* TAB: NOTICES */}
          {activeTab === 'notices' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="제목, 내용, 부서 검색"
                    className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('ALL')}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  전체 ({notices.length})
                </button>
                {NOTICE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {loadingNotices ? (
                  <div className="p-5 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-16 rounded-xl bg-slate-100" />
                    ))}
                  </div>
                ) : filteredNotices.length === 0 ? (
                  <div className="py-14 px-5 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-700">
                      표시할 안내사항이 없습니다.
                    </p>
                    <p className="text-xs text-slate-500">
                      검색 조건을 바꾸거나 새 공지를 등록해 보세요.
                    </p>
                  </div>
                ) : (
                  filteredNotices.map((item) => {
                    const canManage =
                      user.role === 'admin' ||
                      (user.role === 'homeroom' && item.authorUserId === user.id);
                    return (
                      <div
                        key={item.id}
                        className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => openNoticeDetail(item)}
                          className="text-left flex-1 min-w-0 space-y-1.5 cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            {item.isUrgent && (
                              <span className="inline-flex items-center gap-1 font-bold text-red-600">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                긴급
                              </span>
                            )}
                            {item.isPinned && (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                                <Pin className="w-3.5 h-3.5" />
                                고정
                              </span>
                            )}
                            <span className="font-semibold text-blue-700">
                              {item.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.department}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatTargetAudience(
                                item.targetGrade,
                                item.targetClass
                              )}
                            </span>
                          </div>

                          <h3 className="text-base font-semibold text-slate-900 leading-snug">
                            {item.title}
                          </h3>

                          <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                            {item.content}
                          </p>

                          <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span>{item.authorName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {formatShortDate(item.createdAt)}
                            </span>
                            {item.dueDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-amber-700 font-medium">
                                  마감 {formatShortDate(item.dueDate)}
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        {canManage && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleBoard(item)}
                              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer whitespace-nowrap"
                            >
                              {item.showOnBoard ? '칠판 숨김' : '칠판 표시'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteNotice(item.id)}
                              aria-label="공지 삭제"
                              className="min-w-[36px] min-h-[36px] rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB: APPROVALS (Admin) */}
          {activeTab === 'approvals' && user.role === 'admin' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  부서 접수 대기열
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {pendingNotices.length}건 대기
                </span>
              </div>

              <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {pendingNotices.length === 0 ? (
                  <div className="py-14 px-5 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-700">
                      승인 대기 중인 부서 공지가 없습니다.
                    </p>
                    <p className="text-xs text-slate-500">
                      다른 부서 선생님이 접수하면 이곳에 표시됩니다.
                    </p>
                  </div>
                ) : (
                  pendingNotices.map((reqItem) => (
                    <article key={reqItem.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-bold text-amber-700">승인 대기</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-800">
                          {reqItem.department}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{reqItem.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatTargetAudience(
                            reqItem.targetGrade,
                            reqItem.targetClass
                          )}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900">
                        {reqItem.title}
                      </h3>
                      <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                        {reqItem.content}
                      </p>

                      <div className="pt-2 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleApproveNotice(reqItem.id, 'published')
                          }
                          className="flex-1 sm:flex-none h-11 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          승인 · 게시
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleApproveNotice(reqItem.id, 'rejected')
                          }
                          className="h-11 px-5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          반려
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB: ROSTER */}
          {activeTab === 'roster' && user.role !== 'student' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <form
                  onSubmit={handleBulkStudents}
                  className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3.5"
                >
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      학생 일괄 등록 (5자리 학번)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      한 줄에{' '}
                      <span className="font-mono-tabular text-slate-800">
                        학번 이름 [초기비번]
                      </span>{' '}
                      형식으로 붙여넣으세요.
                    </p>
                  </div>

                  <textarea
                    rows={4}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={`30203 김지훈\n30204 이수아 2468`}
                    className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                        기본 비번
                      </label>
                      <input
                        type="text"
                        value={defaultStudentPass}
                        onChange={(e) => setDefaultStudentPass(e.target.value)}
                        className="w-20 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      일괄 등록
                    </button>
                  </div>
                  {bulkResult && (
                    <p className="text-xs font-semibold text-emerald-700">
                      {bulkResult}
                    </p>
                  )}
                </form>

                {user.role === 'admin' && (
                  <form
                    onSubmit={handleCreateTeacher}
                    className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3.5"
                  >
                    <h2 className="text-sm font-bold text-slate-900">
                      담임 교사 계정 추가
                    </h2>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        value={teacherId}
                        onChange={(e) => setTeacherId(e.target.value)}
                        placeholder="아이디 (t301)"
                        className="h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                      />
                      <input
                        type="text"
                        required
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        placeholder="성함"
                        className="h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <select
                        value={teacherGrade}
                        onChange={(e) => setTeacherGrade(Number(e.target.value))}
                        className="h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                      >
                        <option value={1}>1학년</option>
                        <option value={2}>2학년</option>
                        <option value={3}>3학년</option>
                      </select>
                      <select
                        value={teacherClass}
                        onChange={(e) => setTeacherClass(Number(e.target.value))}
                        className="h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                      >
                        {Array.from({ length: 15 }, (_, idx) => idx + 1).map((c) => (
                          <option key={c} value={c}>
                            {c}반
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        minLength={4}
                        value={teacherPass}
                        onChange={(e) => setTeacherPass(e.target.value)}
                        placeholder="비번"
                        className="h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      담임 계정 생성
                    </button>
                  </form>
                )}
              </div>

              <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    등록 명단 ({roster.length}명)
                  </h2>
                </div>

                {loadingRoster ? (
                  <div className="p-5 text-sm text-slate-500">불러오는 중...</div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {roster.map((member) => (
                      <div
                        key={member.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {member.name}
                            </span>
                            <span className="text-xs font-mono-tabular text-slate-500">
                              {member.loginId}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {member.role === 'student'
                              ? formatStudentClassLabel(
                                  member.grade,
                                  member.classNum,
                                  member.studentNum
                                )
                              : member.department}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {member.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(member);
                                setResetPassValue('1234');
                              }}
                              className="h-9 px-3 rounded-xl bg-slate-100 text-xs font-semibold text-blue-700 cursor-pointer"
                            >
                              초기화
                            </button>
                          )}
                          {user.role === 'admin' && member.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(member)}
                              className="h-9 px-2.5 rounded-xl text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              삭제
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: SMARTBOARD MANAGER (Admin & Homeroom Teachers Only) */}
          {activeTab === 'smartboard' && user.role !== 'student' && (
            <SmartboardManagerPanel
              token={token}
              user={user}
              settings={settings}
              notices={notices}
              onSettingsUpdated={onSettingsUpdated}
              onNoticesChanged={loadNotices}
              onOpenSmartboard={(g, c, demo) => onOpenSmartboard(g, c, demo)}
              onOpenGlobalCompose={openComposeModal}
              onFeedback={showFeedback}
            />
          )}

          {/* TAB: SETTINGS (Admin) */}
          {activeTab === 'settings' && user.role === 'admin' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 max-w-xl space-y-5"
            >
              <h2 className="text-base font-bold text-slate-900">
                학교 · 전자칠판 설정
              </h2>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    학교 이름
                  </label>
                  <input
                    type="text"
                    required
                    value={editSchoolName}
                    onChange={(e) => setEditSchoolName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      학년도
                    </label>
                    <input
                      type="number"
                      min={2024}
                      max={2040}
                      value={editYear}
                      onChange={(e) => setEditYear(Number(e.target.value))}
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      학기
                    </label>
                    <select
                      value={editSemester}
                      onChange={(e) => setEditSemester(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    >
                      <option value="1학기">1학기</option>
                      <option value="2학기">2학기</option>
                      <option value="방학중">방학중</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    주요 D-day 제목
                  </label>
                  <input
                    type="text"
                    value={editDdayTitle}
                    onChange={(e) => setEditDdayTitle(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    D-day 날짜
                  </label>
                  <input
                    type="date"
                    value={editDdayDate}
                    onChange={(e) => setEditDdayDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    전자칠판 한 줄 안내
                  </label>
                  <input
                    type="text"
                    value={editBanner}
                    onChange={(e) => setEditBanner(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    부서 확인코드 변경 (선택)
                  </label>
                  <input
                    type="text"
                    minLength={4}
                    value={editDeptCode}
                    onChange={(e) => setEditDeptCode(e.target.value)}
                    placeholder="비워두면 기존 코드 유지"
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                설정 저장하기
              </button>
            </form>
          )}

          {/* TAB: ACCOUNT */}
          {activeTab === 'account' && (
            <div className="space-y-4 max-w-xl">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {user.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {roleLabel} ·{' '}
                      <span className="font-mono-tabular">{user.loginId}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="h-10 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    로그아웃
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleSelfPasswordChange}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">
                    비밀번호 변경
                  </h2>
                </div>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="현재 비밀번호"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="새 비밀번호 (4자 이상)"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="새 비밀번호 확인"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
                <button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                >
                  비밀번호 변경
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Fixed Native Mobile Bottom Tab Bar */}
      <nav
        aria-label="하단 메뉴"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div
          className={`grid h-16 items-center ${
            mobileBottomTabs.length === 5
              ? 'grid-cols-5'
              : mobileBottomTabs.length === 4
              ? 'grid-cols-4'
              : 'grid-cols-3'
          }`}
        >
          {mobileBottomTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateTab(item.id);
                  setBannerMessage(null);
                }}
                className={`relative h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-blue-700' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold tracking-tight leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notice Detail Bottom Sheet (mobile) / Modal (desktop) */}
      {selectedNotice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-2xl w-full max-w-xl max-h-[88vh] overflow-y-auto p-5 sm:p-7 pb-safe space-y-4">
            <div className="sm:hidden flex justify-center -mt-2 mb-1">
              <div className="w-10 h-1.5 rounded-full bg-slate-300" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-semibold text-blue-700">
                    {selectedNotice.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedNotice.department}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatTargetAudience(
                      selectedNotice.targetGrade,
                      selectedNotice.targetClass
                    )}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  {selectedNotice.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                aria-label="닫기"
                className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-500 pb-3 border-b border-slate-100 flex flex-wrap items-center gap-2">
              <span>{selectedNotice.authorName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {formatShortDate(selectedNotice.createdAt)}
              </span>
              {selectedNotice.dueDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-semibold text-amber-700">
                    마감 {formatShortDate(selectedNotice.dueDate)}
                  </span>
                </>
              )}
            </div>

            <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {selectedNotice.content}
            </div>

            {selectedNotice.attachmentUrl &&
              isSafeHttpUrl(selectedNotice.attachmentUrl) && (
                <a
                  href={selectedNotice.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-xl bg-blue-50 text-blue-700 text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  {selectedNotice.attachmentLabel || '첨부 자료 열기'}
                </a>
              )}
          </div>
        </div>
      )}

      {/* Password Reset Bottom Sheet / Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleResetPassword}
            className="bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-2xl w-full max-w-sm p-6 pb-safe space-y-4"
          >
            <div className="sm:hidden flex justify-center -mt-3 mb-1">
              <div className="w-10 h-1.5 rounded-full bg-slate-300" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              {resetTarget.name} 비밀번호 초기화
            </h3>
            <p className="text-xs text-slate-500">
              <span className="font-mono-tabular">{resetTarget.loginId}</span>의 새
              비밀번호를 입력해 주세요.
            </p>
            <input
              type="text"
              required
              minLength={4}
              value={resetPassValue}
              onChange={(e) => setResetPassValue(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono-tabular"
            />
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                초기화
              </button>
            </div>
          </form>
        </div>
      )}

      {showCompose && (
        <NoticeComposeModal
          token={token}
          user={user}
          onClose={() => setShowCompose(false)}
          onCreated={() => {
            setShowCompose(false);
            showFeedback('ok', '새 공지를 게시했습니다.');
            void loadNotices();
          }}
        />
      )}
    </div>
  );
}
