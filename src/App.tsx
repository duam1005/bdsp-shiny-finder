import { useState } from 'react';
import { StoreProvider, useStore } from './state/store';
import { CaptureProvider } from './state/capture';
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
  const [tab, setTab] = useState('guide');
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
        <div style={{ display: CAMERA_TABS.includes(tab) ? 'block' : 'none' }}>
          <CameraView compact={tab !== 'camera'} />
        </div>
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
