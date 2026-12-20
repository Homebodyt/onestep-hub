import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate.tsx';
import { DepartmentIntakeView } from './components/DepartmentIntakeView.tsx';
import { PortalWorkspace } from './components/PortalWorkspace.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { SmartboardView } from './components/SmartboardView.tsx';
import { apiFetch } from './lib/api.ts';
import type { BootstrapStatus, PortalUser, SchoolSettings } from './types/portal.ts';

type PublicScreen = 'auth' | 'department' | 'smartboard';

function readInitialRouteParams(): {
  initialScreen: PublicScreen;
  grade: number;
  classNum: number;
  demo: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const initialScreen: PublicScreen =
    mode === 'board' ? 'smartboard' : mode === 'dept' ? 'department' : 'auth';
  const g = Number(params.get('grade'));
  const c = Number(params.get('class'));
  return {
    initialScreen,
    grade: Number.isInteger(g) && g >= 1 && g <= 3 ? g : 3,
    classNum: Number.isInteger(c) && c >= 1 && c <= 20 ? c : 2,
    demo: params.get('demo') === '1',
  };
}

export default function App() {
  const initialRoute = readInitialRouteParams();
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Auth token kept strictly in React memory (never persisted to localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);

  const [publicScreen, setPublicScreen] = useState<PublicScreen>(
    initialRoute.initialScreen
  );
  const [boardGrade, setBoardGrade] = useState(initialRoute.grade);
  const [boardClassNum, setBoardClassNum] = useState(initialRoute.classNum);
  const [boardDemo, setBoardDemo] = useState(initialRoute.demo);

  // Track whether sub-screen was pushed onto history from inside the app
  const pushedSubscreenRef = useRef(false);

  const fetchBootstrap = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiFetch<BootstrapStatus>('/api/bootstrap/status');
      setBootstrap(data);

      // Silently restore active HttpOnly cookie session if present
      try {
        const me = await apiFetch<{
          token: string;
          user: PortalUser;
          settings: SchoolSettings;
        }>('/api/auth/me');
        if (me.user && me.settings) {
          setToken(me.token || '__cookie__');
          setUser(me.user);
          setSettings(me.settings);
        }
      } catch {
        // Not signed in yet — stay on AuthGate
      }
    } catch {
      setLoadError('학교 포털 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  // Handle Android / browser Back button cleanly instead of closing the app
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const st = event.state as {
        hicampus?: string;
        grade?: number;
        classNum?: number;
        demo?: boolean;
      } | null;

      if (st?.hicampus === 'smartboard') {
        setBoardGrade(st.grade ?? 3);
        setBoardClassNum(st.classNum ?? 2);
        setBoardDemo(Boolean(st.demo));
        setPublicScreen('smartboard');
        return;
      }
      if (st?.hicampus === 'department') {
        setPublicScreen('department');
        return;
      }

      pushedSubscreenRef.current = false;
      setPublicScreen('auth');
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function openSmartboard(grade = 3, classNum = 2, demo = false) {
    setBoardGrade(grade);
    setBoardClassNum(classNum);
    setBoardDemo(demo);
    setPublicScreen('smartboard');
    pushedSubscreenRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'board');
    url.searchParams.set('grade', String(grade));
    url.searchParams.set('class', String(classNum));
    if (demo) {
      url.searchParams.set('demo', '1');
    } else {
      url.searchParams.delete('demo');
    }
    window.history.pushState(
      { hicampus: 'smartboard', grade, classNum, demo },
      '',
      url.toString()
    );
  }

  function exitSmartboard() {
    if (pushedSubscreenRef.current) {
      pushedSubscreenRef.current = false;
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('grade');
    url.searchParams.delete('class');
    url.searchParams.delete('demo');
    window.history.replaceState({ hicampus: 'home' }, '', url.toString());
    setPublicScreen('auth');
  }

  function openDepartmentIntake() {
    setPublicScreen('department');
    pushedSubscreenRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'dept');
    window.history.pushState({ hicampus: 'department' }, '', url.toString());
  }

  function exitDepartmentIntake() {
    if (pushedSubscreenRef.current) {
      pushedSubscreenRef.current = false;
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    window.history.replaceState({ hicampus: 'home' }, '', url.toString());
    setPublicScreen('auth');
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors when clearing cookie
    }
    setToken(null);
    setUser(null);
    setSettings(null);
    pushedSubscreenRef.current = false;
    setPublicScreen('auth');
    void fetchBootstrap();
  }

  // Standalone unauthenticated smartboard mode (classroom PC direct URL)
  if (publicScreen === 'smartboard' && !(token && user && settings)) {
    return (
      <SmartboardView
        initialGrade={boardGrade}
        initialClassNum={boardClassNum}
        initialDemo={boardDemo}
        onExit={exitSmartboard}
      />
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <p className="text-base font-bold text-slate-900">연결 오류</p>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => void fetchBootstrap()}
            className="h-10 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            다시 연결
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-500">포털을 불러오는 중...</p>
      </div>
    );
  }

  if (publicScreen === 'department') {
    return (
      <DepartmentIntakeView
        schoolName={bootstrap.schoolName}
        onBack={exitDepartmentIntake}
      />
    );
  }

  if (token && user && settings) {
    return (
      <>
        <div className={publicScreen === 'smartboard' ? 'hidden' : 'block'}>
          <PortalWorkspace
            token={token}
            user={user}
            settings={settings}
            onSettingsUpdated={(next) => {
              setSettings(next);
              setBootstrap((prev) =>
                prev
                  ? {
                      ...prev,
                      schoolName: next.schoolName,
                      academicYear: next.academicYear,
                      semester: next.semester,
                    }
                  : prev
              );
            }}
            onOpenSmartboard={(g, c, demo) =>
              openSmartboard(g ?? 3, c ?? 2, demo ?? false)
            }
            onLogout={handleLogout}
          />
        </div>
        {publicScreen === 'smartboard' && (
          <SmartboardView
            initialGrade={boardGrade}
            initialClassNum={boardClassNum}
            initialDemo={boardDemo}
            onExit={exitSmartboard}
          />
        )}
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <AuthGate
        bootstrap={bootstrap}
        onAuthenticated={(payload) => {
          setToken(payload.token);
          setUser(payload.user);
          setSettings(payload.settings);
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  initialized: true,
                  schoolName: payload.settings.schoolName,
                }
              : prev
          );
          // Push a clean workspace entry so pressing Android Back doesn't exit immediately
          window.history.pushState({ hicampus: 'workspace' }, '', window.location.pathname);
        }}
        onOpenDepartmentIntake={openDepartmentIntake}
      />
      <OfflineIndicator />
    </>
  );
}
