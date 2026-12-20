import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'inline',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass =
    variant === 'sidebar'
      ? 'w-full h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap'
      : 'inline-flex items-center gap-2 font-medium text-slate-700 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={baseClass}>
        {isInstallable ? (
          <>
            <Download className="w-3.5 h-3.5" />
            홈 화면에 앱 설치
          </>
        ) : (
          <>
            <Smartphone className="w-3.5 h-3.5" />
            홈 화면 앱 설치 안내
          </>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="홈 화면에 앱 설치 안내"
        >
          <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="하이캠퍼스 앱 아이콘"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    홈 화면에 앱 설치
                  </h3>
                  <p className="text-xs text-slate-500">
                    일반 앱처럼 아이콘으로 바로 실행
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-700 space-y-2 leading-relaxed list-decimal list-inside">
                <li>
                  Safari 하단의 <strong>공유</strong> 버튼을 누릅니다.
                </li>
                <li>
                  아래로 내려 <strong>홈 화면에 추가</strong>를 선택합니다.
                </li>
                <li>
                  오른쪽 상단 <strong>추가</strong>를 누르면 바탕화면에 앱 아이콘이 생성됩니다.
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-700 space-y-2 leading-relaxed list-decimal list-inside">
                <li>
                  Chrome/Edge 브라우저 주소창 오른쪽의 <strong>설치(앱 설치)</strong> 아이콘 또는 메뉴(⋮)를 누릅니다.
                </li>
                <li>
                  <strong>앱 설치</strong> 또는 <strong>홈 화면에 추가</strong>를 선택하면 바탕화면에 앱 아이콘이 생성됩니다.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>오프라인 상태입니다 — 네트워크 연결을 확인해 주세요.</span>
    </div>
  );
};
