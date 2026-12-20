import { useCallback, useEffect, useState } from 'react';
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

  const fetchBootstrap = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiFetch<BootstrapStatus>('/api/bootstrap/status');
      setBootstrap(data);
    } catch {
      setLoadError('학교 포털 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  function openSmartboard(grade = 3, classNum = 2) {
    setBoardGrade(grade);
    setBoardClassNum(classNum);
    setPublicScreen('smartboard');
  }

  function exitSmartboard() {
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('grade');
    url.searchParams.delete('class');
    window.history.replaceState({}, '', url.toString());
    setPublicScreen('auth');
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setSettings(null);
    setPublicScreen('auth');
    void fetchBootstrap();
  }

  if (publicScreen === 'smartboard') {
    return (
      <SmartboardView
        initialGrade={boardGrade}
        initialClassNum={boardClassNum}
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
        onBack={() => setPublicScreen('auth')}
      />
    );
  }

  if (token && user && settings) {
    return (
      <>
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
          onOpenSmartboard={(g, c) => openSmartboard(g ?? 3, c ?? 2)}
          onLogout={handleLogout}
        />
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
        }}
        onOpenDepartmentIntake={() => setPublicScreen('department')}
        onOpenSmartboard={() => openSmartboard(3, 2)}
      />
      <OfflineIndicator />
    </>
  );
}
