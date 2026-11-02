import { useEffect, useState } from 'react';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export default function MobileFullscreenSetting() {
  const [fullscreen, setFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [error, setError] = useState('');

  useEffect(() => {
    const update = () => {
      setFullscreen(Boolean(document.fullscreenElement));
      setError('');
    };
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  if (!isMobileBrowser()) return null;

  const supported = typeof document.documentElement.requestFullscreen === 'function' &&
    typeof document.exitFullscreen === 'function';
  const toggle = async () => {
    try {
      setError('');
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setError('전체화면 전환에 실패했습니다. 브라우저 설정을 확인해 주세요.');
    }
  };

  return (
    <section className="settings-row" aria-label="전체화면 설정">
      <span className="settings-row__copy">
        <strong>전체화면</strong>
        <small>{supported ? '브라우저 화면을 가득 채웁니다.' : '이 브라우저는 전체화면을 지원하지 않습니다.'}</small>
        {error && <small role="alert">{error}</small>}
      </span>
      <button type="button" className="mobile-layout-open" disabled={!supported}
        aria-pressed={fullscreen} onClick={toggle}>{fullscreen ? '끄기' : '켜기'}</button>
    </section>
  );
}
