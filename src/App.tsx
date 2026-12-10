import { useEffect, useState } from 'react';
import { StoreProvider, useStore, type Session, type Settings } from './state/store';
import { CaptureProvider, useCapture } from './state/capture';
import { NavProvider, STEPS, EXTRA_PAGES } from './state/nav';
import type { PageId } from './content/help';
import { StatusBar } from './components/StatusBar';
import { GuidePanel } from './components/GuidePanel';
import { CameraView } from './components/CameraView';
import { LogPanel } from './components/LogPanel';
import { Onboarding } from './components/Onboarding';
import { BlinkHelp } from './components/BlinkHelp';
import { AButtonGuide } from './components/AButtonGuide';
import { SettingsPanel } from './components/SettingsPanel';
import { HelpButton, QualityAlerts } from './components/ui';
import { PrepGuide, PrepStep, PREP_ITEMS } from './components/steps/PrepStep';
import { EyeGuide, EyeStep } from './components/steps/EyeStep';
import { LakeGuide, LakeStep } from './components/steps/LakeStep';
import { CountdownGuide, CountdownStep, useLivePlan } from './components/steps/CountdownStep';
import { ResultGuide, ResultStep } from './components/steps/ResultStep';
import { fmtCountdown } from './lib/time';
import { syncAlarms } from './lib/alarm';
import { ConfirmProvider } from './components/ConfirmDialog';
import { PcWebcamPage } from './components/PcWebcamPage';

/** pages that show the live camera; elsewhere it stays running off-screen */
const CAMERA_PAGES: PageId[] = ['eye', 'lake'];

function stepDone(id: PageId, settings: Settings, session: Session, now: number): boolean {
  switch (id) {
    case 'prep':
      return PREP_ITEMS.filter((p) => !p.optional).every((p) => settings.prep[p.id]);
    case 'eye':
      return !!session.seed;
    case 'lake':
      return session.anchor?.source === 'lake' && !!session.plan;
    case 'countdown':
      return !!session.plan && !session.plan.stoppedAt && now > session.plan.plan.press2Time + 1500;
    case 'result': {
      const last = session.outcomes[session.outcomes.length - 1];
      return !!last && (!session.plan || last.time > session.plan.createdAt);
    }
    default:
      return false;
  }
}

function firstPage(session: Session): PageId {
  if (session.plan && Date.now() < session.plan.plan.press2Time + 60_000) return 'countdown';
  if (session.seed) return 'lake';
  return 'prep';
}

function StepBar({ page, go }: { page: PageId; go: (p: PageId) => void }) {
  const { settings, session } = useStore();
  const now = Date.now();
  const cur = STEPS.find((s) => s.id === page);
  return (
    <nav className="stepbar" aria-label="단계">
      <div className="stepnow">
        {cur ? <><b>{cur.n} / {STEPS.length} 단계</b> · {cur.label}</> : <>도움말 · {EXTRA_PAGES.find((p) => p.id === page)?.label}</>}
      </div>
      <ol className="steppills">
        {STEPS.map((s) => {
          const done = stepDone(s.id, settings, session, now);
          return (
            <li key={s.id}>
              <button className={`pill ${page === s.id ? 'current' : done ? 'done' : ''}`} aria-current={page === s.id ? 'step' : undefined} onClick={() => go(s.id)}>
                <span className="pn">{done && page !== s.id ? '✓' : s.n}</span>
                <span className="pl">{s.short}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="extranav">
        {EXTRA_PAGES.map((p) => (
          <button key={p.id} className={`chip ${page === p.id ? 'on' : ''}`} onClick={() => go(p.id)}>{p.label}</button>
        ))}
      </div>
    </nav>
  );
}

/** Countdown banner + full-screen "press now" flash while the user is on another screen. */
function PlanBanner({ page, go }: { page: PageId; go: (p: PageId) => void }) {
  const live = useLivePlan();
  const { settings } = useStore();
  if (!live || live.stopped || live.phase === 'done' || page === 'countdown') return null;
  return (
    <>
      <button className="banner plan-banner" onClick={() => go('countdown')}>
        ⏱ {live.phase === 'before1' ? '1차 A' : '2차 A'}까지 <b className="mono">{fmtCountdown(live.next - live.now)}</b> — 눌러서 카운트다운 화면으로
      </button>
      {live.pressNow && settings.flash && <div className="press-overlay" aria-live="assertive">지금 누르세요!</div>}
    </>
  );
}

function Shell() {
  const { loaded, settings, session } = useStore();
  const cap = useCapture();
  const [page, setPage] = useState<PageId>('prep');
  const [intro, setIntro] = useState<boolean | null>(null);
  useEffect(() => {
    if (loaded) setPage(firstPage(session));
    // only once, when stored data has been loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  const go = (p: PageId) => {
    setPage(p);
    window.scrollTo({ top: 0 });
  };
  const camPage = CAMERA_PAGES.includes(page);
  useEffect(() => cap.setActive(camPage), [camPage, cap.setActive]);
  // alarms belong to exactly one running plan: a reset, stop or new plan cancels the old beeps
  useEffect(() => syncAlarms(session.plan?.createdAt ?? null, !!session.plan?.stoppedAt), [session.plan]);
  if (!loaded) return <div className="loading">불러오는 중…</div>;
  const showIntro = intro ?? !settings.onboardingDone;
  if (showIntro) return <Onboarding onDone={() => { setIntro(false); go('prep'); }} />;
  const onCamera = CAMERA_PAGES.includes(page);
  const capturing = cap.capture.running && cap.capture.mode === 'camera';
  const adv = settings.mode === 'advanced';
  return (
    <NavProvider page={page} go={go}>
      <div className={`app mode-${settings.mode}${settings.wideLayout ? ' wide' : ''}`}>
        <header>
          <div className="titlebar">
            <h1>BDSP 이로치 도우미</h1>
            <span className={`badge mode-badge ${adv ? 'adv' : ''}`}>{adv ? '고급 모드' : '초보자 모드'}</span>
            <HelpButton page={page} />
          </div>
          <StepBar page={page} go={go} />
          {adv && <StatusBar />}
        </header>
        <main>
          <PlanBanner page={page} go={go} />
          {capturing && !onCamera && (
            <button className="banner" onClick={() => go(cap.capture.purpose === 'seed' ? 'eye' : 'lake')}>
              깜빡임 측정 중입니다 ({cap.capture.blinks.length}/{cap.capture.goal}) — 눌러서 측정 화면으로
            </button>
          )}
          {page === 'prep' && <PrepGuide />}
          {page === 'eye' && <EyeGuide />}
          {page === 'lake' && <LakeGuide />}
          {page === 'countdown' && <CountdownGuide />}
          {page === 'result' && <ResultGuide />}
          {onCamera && <QualityAlerts />}
          {/* The camera <video> stays mounted so the stream survives page switches. Safari may stop
              delivering frames for a display:none <video>, so off-page it is kept as a 2px box. */}
          <div className={onCamera ? '' : 'cam-offscreen'} aria-hidden={!onCamera}>
            <CameraView />
          </div>
          {page === 'prep' && <PrepStep />}
          {page === 'eye' && <EyeStep />}
          {page === 'lake' && <LakeStep />}
          {page === 'countdown' && <CountdownStep />}
          {page === 'result' && <ResultStep />}
          {page === 'blinkHelp' && <BlinkHelp />}
          {page === 'aButton' && <AButtonGuide />}
          {page === 'guide' && <GuidePanel />}
          {page === 'pc' && <PcWebcamPage />}
          {page === 'log' && <LogPanel />}
          {page === 'settings' && <SettingsPanel onReplayIntro={() => setIntro(true)} />}
        </main>
      </div>
    </NavProvider>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <CaptureProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </CaptureProvider>
    </StoreProvider>
  );
}
