import { useState } from 'react';
import { StoreProvider, useStore } from './state/store';
import { CaptureProvider, useCapture } from './state/capture';
import { StatusBar } from './components/StatusBar';
import { GuidePanel } from './components/GuidePanel';
import { CameraPanel } from './components/CameraPanel';
import { CameraView } from './components/CameraView';
import { SeedPanel } from './components/SeedPanel';
import { TargetPanel } from './components/TargetPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { ResultPanel } from './components/ResultPanel';
import { LogPanel } from './components/LogPanel';

const CAMERA_TABS = ['camera', 'seed', 'timeline'];

const TABS = [
  { id: 'guide', label: '가이드' },
  { id: 'camera', label: '카메라' },
  { id: 'seed', label: '시드' },
  { id: 'target', label: '목표' },
  { id: 'timeline', label: '타임라인' },
  { id: 'result', label: '결과' },
  { id: 'log', label: '로그' },
];

function Shell() {
  const { loaded } = useStore();
  const cap = useCapture();
  const [tab, setTab] = useState('guide');
  const onCameraTab = CAMERA_TABS.includes(tab);
  const capturing = cap.capture.running && cap.capture.mode === 'camera';
  if (!loaded) return <div className="loading">불러오는 중…</div>;
  return (
    <div className="app">
      <header>
        <h1>BDSP 난수 조정 <span className="badge">이로치 스타팅 MVP</span></h1>
        <StatusBar />
      </header>
      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {/* The camera <video> stays mounted so the stream survives tab switches */}
        {/* Safari may stop delivering frames for a display:none <video>, so on other tabs the
            camera is kept rendered as a 2px box instead of being hidden */}
        <div className={onCameraTab ? '' : 'cam-offscreen'} aria-hidden={!onCameraTab}>
          <CameraView compact={tab !== 'camera'} />
        </div>
        {capturing && !onCameraTab && (
          <p className="banner">깜빡임 측정 중입니다. 정확도를 위해 ‘시드’ 또는 ‘타임라인’ 탭으로 돌아가 화면을 켜 두세요.</p>
        )}
        {tab === 'guide' && <GuidePanel go={setTab} />}
        {tab === 'camera' && <CameraPanel />}
        {tab === 'seed' && <SeedPanel />}
        {tab === 'target' && <TargetPanel />}
        {tab === 'timeline' && <TimelinePanel />}
        {tab === 'result' && <ResultPanel />}
        {tab === 'log' && <LogPanel />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <CaptureProvider>
        <Shell />
      </CaptureProvider>
    </StoreProvider>
  );
}
