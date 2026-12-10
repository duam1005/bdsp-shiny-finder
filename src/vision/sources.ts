/**
 * Video input sources for the PC mode: the iPhone films the TV and sends the picture to a Windows PC through a
 * virtual webcam (Camo, Iriun Webcam or OBS Virtual Camera). The PC browser (Chrome/Edge) sees it as an ordinary
 * camera; all analysis and RNG work stays in this app, on the PC. The phone only films.
 *
 * Everything here is pure (no DOM) so it can be unit-tested. Label patterns come from the names these programs give
 * their DirectShow devices on Windows; browsers may append a USB id such as " (046d:0825)".
 */

import type { DeviceLike } from './cameraController';

export type SourceKind = 'camo' | 'iriun' | 'obs' | 'iphone' | 'builtin' | 'other';

export interface SourceInfo {
  name: string;
  /** a virtual camera fed by another program (the phone picture arrives over USB/Wi-Fi) */
  virtual: boolean;
  /** short setup notes shown next to the device menu */
  tips: string[];
}

export const SOURCE_INFO: Record<SourceKind, SourceInfo> = {
  camo: {
    name: 'Camo Camera',
    virtual: true,
    tips: [
      '아이폰에 Camo 앱, PC에 Camo Studio를 설치하고 USB 케이블로 연결하는 것을 권장합니다 (Wi-Fi는 지연·끊김이 더 큽니다).',
      'Camo Studio에서 해상도·프레임(가능하면 1080p·60fps)을 고르세요. 무료 버전은 해상도 제한이 있을 수 있습니다.',
      '브라우저에서는 아이폰의 초점·노출을 고정할 수 없습니다. Camo Studio(또는 아이폰 Camo 앱)에서 고정하고, 보정 효과·자동 프레이밍은 끄세요.',
    ],
  },
  iriun: {
    name: 'Iriun Webcam',
    virtual: true,
    tips: [
      '아이폰과 PC에 Iriun Webcam을 설치하고 같은 Wi-Fi(또는 USB)로 연결합니다. 아이폰 앱이 화면에 켜져 있어야 영상이 나옵니다.',
      'PC의 Iriun 창에서 해상도를 고르세요. Wi-Fi가 불안정하면 프레임이 빠지거나 영상이 잠깐 멈춥니다 — 5GHz Wi-Fi 또는 USB를 권장합니다.',
      '아이폰 앱이 꺼지면 Iriun 장치는 ‘연결 대기’ 정지 화면을 보낼 수 있습니다. 앱이 정지 화면을 감지하면 경고합니다.',
    ],
  },
  obs: {
    name: 'OBS Virtual Camera',
    virtual: true,
    tips: [
      'OBS에서 아이폰 영상(예: Camo·Iriun·캡처 소스)을 장면에 넣고 ‘가상 카메라 시작’을 누르세요. 시작하지 않으면 정지 화면이 나옵니다.',
      'OBS 설정 › 비디오의 출력 해상도·FPS가 이 앱에 들어오는 값입니다 (60fps 권장). 필터·지연(렌더 지연) 효과는 끄세요.',
      'OBS를 거치면 한 단계가 더 늘어나 지연이 커질 수 있습니다. 아래 ‘영상 지연 보정’을 꼭 맞추세요.',
    ],
  },
  iphone: {
    name: '아이폰 카메라 (Safari)',
    virtual: false,
    tips: ['아이폰 Safari에서 직접 쓰는 기본 방식입니다.'],
  },
  builtin: {
    name: 'PC 내장/USB 웹캠',
    virtual: false,
    tips: ['노트북 내장 웹캠 같은 PC 카메라입니다. 아이폰 영상을 쓰려면 위 메뉴에서 Camo·Iriun·OBS 장치를 고르세요.'],
  },
  other: {
    name: '기타 카메라',
    virtual: false,
    tips: ['이 앱이 따로 확인하지 않은 카메라입니다. 해상도·실제 fps·프레임 누락 표시를 보고 판단하세요.'],
  },
};

const RE: [SourceKind, RegExp][] = [
  ['camo', /\bcamo\b/i],
  ['iriun', /iriun/i],
  ['obs', /\bobs\b|obs[- ]?(virtual|camera)/i],
  ['iphone', /^(back camera|front camera|후면 카메라|전면 카메라)|(back|front) (dual|triple|ultra wide|telephoto)|후면 (듀얼|트리플|울트라|망원)/i],
  ['builtin', /integrated|built-?in|facetime|hd (web)?cam|usb (video|camera)|webcam|내장/i],
];

/** What kind of camera a device label names. */
export function classifySource(label: string | null | undefined): SourceKind {
  const l = (label ?? '').trim();
  if (!l) return 'other';
  for (const [k, re] of RE) if (re.test(l)) return k;
  return 'other';
}

/** Label without the " (xxxx:xxxx)" USB id that Chrome adds on some systems, for matching across sessions. */
export function baseLabel(label: string): string {
  return label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
}

/** Virtual phone cameras in order of preference when the user has not chosen one. */
const VIRTUAL_ORDER: SourceKind[] = ['camo', 'iriun', 'obs'];

/**
 * Camera to use when nothing is forced:
 *  - iPhone Safari: the single wide rear lens (multi-lens virtual cameras switch lenses by themselves)
 *  - PC: a phone virtual camera (Camo → Iriun → OBS) rather than the laptop's own webcam
 */
export function pickPreferredCamera(devices: DeviceLike[]): string | null {
  const vids = devices.filter((d) => d.kind === 'videoinput' && d.label);
  const exact = vids.find((d) => /^(back camera|후면 카메라)$/i.test(d.label.trim()));
  if (exact) return exact.deviceId;
  const back = vids.find((d) => /back|rear|후면/i.test(d.label) && !/ultra|울트라|tele|망원|dual|듀얼|triple|트리플|front|전면/i.test(d.label));
  if (back) return back.deviceId;
  for (const k of VIRTUAL_ORDER) {
    const v = vids.find((d) => classifySource(d.label) === k);
    if (v) return v.deviceId;
  }
  return null;
}

/**
 * The device the user forced, found again: by id first, then by label (Chrome gives a device a new id after
 * site data is cleared, and a reinstalled virtual camera driver can change it too).
 * Returns null when the device is not in the list. Without labels (no permission yet) the id is trusted.
 */
export function findForcedDevice(devices: DeviceLike[], id: string, label: string | null): string | null {
  const vids = devices.filter((d) => d.kind === 'videoinput');
  if (vids.some((d) => d.deviceId === id)) return id;
  if (!vids.some((d) => d.label)) return id;
  if (label) {
    const want = baseLabel(label).toLowerCase();
    const m = vids.find((d) => baseLabel(d.label).toLowerCase() === want);
    if (m) return m.deviceId;
  }
  return null;
}

// ------------------------------------------------------------------------------------------- platform / compatibility

export type OsName = 'windows' | 'mac' | 'ios' | 'android' | 'linux' | 'other';
export type BrowserName = 'chrome' | 'edge' | 'safari' | 'firefox' | 'samsung' | 'other';

export interface Platform {
  os: OsName;
  browser: BrowserName;
  /** major version, 0 if unknown */
  version: number;
  desktop: boolean;
}

interface UaData {
  platform?: string;
  mobile?: boolean;
  brands?: { brand: string; version: string }[];
}

/** Browser + OS from the user agent (and UA client hints where the browser has them: Chrome/Edge). */
export function detectPlatform(ua: string, uaData?: UaData | null, maxTouchPoints = 0): Platform {
  let os: OsName = 'other';
  const p = uaData?.platform?.toLowerCase() ?? '';
  if (p === 'windows' || /windows nt/i.test(ua)) os = 'windows';
  else if (/iphone|ipod/i.test(ua) || (/ipad/i.test(ua))) os = 'ios';
  else if (p === 'android' || /android/i.test(ua)) os = 'android';
  else if (p === 'macos' || /mac os x|macintosh/i.test(ua)) os = maxTouchPoints > 1 ? 'ios' : 'mac'; // iPadOS reports a Mac UA
  else if (p === 'linux' || p === 'chrome os' || /linux|cros/i.test(ua)) os = 'linux';

  let browser: BrowserName = 'other';
  let version = 0;
  const brand = (name: RegExp) => uaData?.brands?.find((b) => name.test(b.brand));
  const edgeB = brand(/microsoft edge/i);
  const chromeB = brand(/google chrome/i);
  let m: RegExpMatchArray | null;
  if (edgeB) { browser = 'edge'; version = parseInt(edgeB.version, 10); }
  else if ((m = ua.match(/Edg(?:A|iOS)?\/(\d+)/))) { browser = 'edge'; version = +m[1]; }
  else if ((m = ua.match(/SamsungBrowser\/(\d+)/))) { browser = 'samsung'; version = +m[1]; }
  else if ((m = ua.match(/(?:Firefox|FxiOS)\/(\d+)/))) { browser = 'firefox'; version = +m[1]; }
  else if (chromeB) { browser = 'chrome'; version = parseInt(chromeB.version, 10); }
  else if ((m = ua.match(/(?:Chrome|CriOS)\/(\d+)/))) { browser = 'chrome'; version = +m[1]; }
  else if ((m = ua.match(/Version\/(\d+).*Safari/))) { browser = 'safari'; version = +m[1]; }
  const desktop = os === 'windows' || os === 'mac' || os === 'linux';
  return { os, browser, version: version || 0, desktop: uaData?.mobile === true ? false : desktop };
}

export type CheckStatus = 'ok' | 'warn' | 'fail';
export interface CompatCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

/** Feature flags read from the real browser (see readFeatures in the UI) — passed in so this stays testable. */
export interface Features {
  secure: boolean;
  getUserMedia: boolean;
  enumerateDevices: boolean;
  rvfc: boolean;
  moduleWorker: boolean;
  wakeLock: boolean;
  playbackQuality: boolean;
  trackStats: boolean;
  audio: boolean;
  /** 'granted' | 'denied' | 'prompt' | 'unknown' */
  cameraPermission: string;
  /** video inputs with labels (after permission) */
  devices: DeviceLike[];
}

/** Chromium 116+ has every API this app uses on Windows (requestVideoFrameCallback since 83, module workers 80). */
export const MIN_CHROMIUM = 116;

/** Is this browser + OS a supported way to run the PC mode, and is everything it needs there? */
export function compatChecks(pl: Platform, f: Features): CompatCheck[] {
  const out: CompatCheck[] = [];
  const add = (id: string, label: string, status: CheckStatus, detail: string) => out.push({ id, label, status, detail });
  const chromium = pl.browser === 'chrome' || pl.browser === 'edge';
  const bName = { chrome: 'Chrome', edge: 'Edge', safari: 'Safari', firefox: 'Firefox', samsung: '삼성 인터넷', other: '알 수 없는 브라우저' }[pl.browser];
  const osName = { windows: 'Windows', mac: 'macOS', ios: 'iOS', android: 'Android', linux: 'Linux', other: '알 수 없는 OS' }[pl.os];

  if (pl.os === 'windows' && chromium) {
    add('browser', '브라우저', pl.version && pl.version < MIN_CHROMIUM ? 'warn' : 'ok',
      `${osName} · ${bName} ${pl.version || ''}${pl.version && pl.version < MIN_CHROMIUM ? ` — ${MIN_CHROMIUM} 이상으로 업데이트하세요` : ' — PC 모드 지원 대상'}`);
  } else if (pl.os === 'ios') {
    add('browser', '브라우저', pl.browser === 'safari' ? 'ok' : 'warn', `${osName} · ${bName} — 아이폰 단독 모드 (PC 모드가 아님)`);
  } else if (pl.desktop && chromium) {
    add('browser', '브라우저', 'warn', `${osName} · ${bName} ${pl.version || ''} — 동작은 하겠지만 PC 모드는 Windows Chrome·Edge 기준으로 만들었습니다`);
  } else {
    add('browser', '브라우저', 'warn', `${osName} · ${bName} ${pl.version || ''} — PC 모드는 Windows의 Chrome 또는 Edge를 쓰세요`);
  }
  add('secure', 'HTTPS 연결', f.secure ? 'ok' : 'fail', f.secure ? '카메라 사용 가능' : 'http:// 주소에서는 카메라가 막힙니다. https:// 배포 주소(또는 localhost)로 여세요');
  add('gum', '카메라 API (getUserMedia)', f.getUserMedia ? 'ok' : 'fail', f.getUserMedia ? '지원' : '이 브라우저는 카메라 API가 없습니다');
  add('enum', '카메라 목록 (enumerateDevices)', f.enumerateDevices ? 'ok' : 'warn', f.enumerateDevices ? '지원 — 입력 장치 선택 가능' : '미지원 — 장치를 고를 수 없고 기본 카메라만 씁니다');
  add('perm', '카메라 권한', f.cameraPermission === 'granted' ? 'ok' : f.cameraPermission === 'denied' ? 'fail' : 'warn',
    f.cameraPermission === 'granted' ? '허용됨'
      : f.cameraPermission === 'denied' ? '차단됨 — 주소창 왼쪽 자물쇠(사이트 정보) › 카메라 › 허용 후 새로고침'
        : '아직 묻지 않음 — ‘카메라 켜기’를 누르면 허용 창이 뜹니다');
  add('rvfc', '프레임 단위 시각 (requestVideoFrameCallback)', f.rvfc ? 'ok' : 'warn', f.rvfc ? '지원 — 프레임마다 정확한 시각' : '미지원 — 화면 갱신 주기로 대신 측정해 정확도가 떨어집니다');
  add('worker', '백그라운드 계산 (모듈 Web Worker)', f.moduleWorker ? 'ok' : 'fail', f.moduleWorker ? '지원 — 난수 계산을 PC에서 별도 스레드로 실행' : '미지원 — 시드 계산이 동작하지 않습니다');
  add('drops', '프레임 누락 통계', f.playbackQuality || f.trackStats ? 'ok' : 'warn',
    [f.trackStats ? '카메라 트랙 통계' : '', f.playbackQuality ? '재생 품질 통계' : ''].filter(Boolean).join(' · ') + (f.playbackQuality || f.trackStats ? ' 사용' : '브라우저 통계 없음 — 프레임 간격으로만 판단'));
  add('wake', '화면 꺼짐 방지', f.wakeLock ? 'ok' : 'warn', f.wakeLock ? '지원' : '미지원 — Windows 전원 설정에서 화면 끄기를 ‘안 함’으로');
  add('audio', '알림음 (Web Audio)', f.audio ? 'ok' : 'fail', f.audio ? '지원 — 카운트다운 소리는 PC 스피커로 나옵니다' : '미지원');
  const vids = f.devices.filter((d) => d.kind === 'videoinput');
  const kinds = vids.map((d) => classifySource(d.label));
  const virt = vids.filter((_, i) => SOURCE_INFO[kinds[i]].virtual).map((d) => baseLabel(d.label));
  if (!vids.length) add('devices', '영상 입력 장치', 'warn', '목록 없음 — 카메라를 한 번 켜서 권한을 허용하면 보입니다');
  else if (!vids.some((d) => d.label)) add('devices', '영상 입력 장치', 'warn', `${vids.length}개 (이름은 권한 허용 후 표시)`);
  else add('devices', '영상 입력 장치', virt.length ? 'ok' : pl.desktop ? 'warn' : 'ok',
    virt.length ? `가상 카메라: ${virt.join(', ')}` : `${vids.length}개 — Camo·Iriun·OBS 가상 카메라를 찾지 못했습니다${pl.desktop ? ' (프로그램을 켠 뒤 ‘목록 새로고침’)' : ''}`);
  return out;
}

// ------------------------------------------------------------------------------------------- still picture

/** Full-frame comparison of consecutive frames (tiny nearest-neighbour samples, so sensor noise is kept). */
export function frameDiff(a: Uint8ClampedArray | number[] | null, b: Uint8ClampedArray | number[]): { changed: number; mean: number } {
  let mean = 0;
  for (let i = 0; i < b.length; i++) mean += b[i];
  mean = b.length ? mean / b.length : 0;
  if (!a || a.length !== b.length) return { changed: b.length, mean };
  let changed = 0;
  for (let i = 0; i < b.length; i++) if (Math.abs(a[i] - b[i]) > 2) changed++;
  return { changed, mean };
}

/** a live camera never delivers this long a run of pixel-identical pictures; a placeholder or frozen feed does */
export const STILL_MS = 4000;

/**
 * Frames keep arriving but the picture does not change at all: the virtual camera lost the phone (Iriun shows a
 * waiting screen, OBS a placeholder when the virtual camera is not started, a dropped Wi-Fi link repeats the last
 * picture). The stall watchdog cannot see this because frames still come.
 */
export class StillDetector {
  private since: number | null = null;
  still = false;
  dupes = 0;
  frames = 0;
  reset() {
    this.since = null;
    this.still = false;
    this.dupes = 0;
    this.frames = 0;
  }
  /** returns 'start' when the picture just became still, 'end' when it moves again */
  push(t: number, changed: number): 'start' | 'end' | null {
    this.frames++;
    if (changed > 0) {
      this.since = null;
      if (this.still) {
        this.still = false;
        return 'end';
      }
      return null;
    }
    this.dupes++;
    this.since ??= t;
    if (!this.still && t - this.since >= STILL_MS) {
      this.still = true;
      return 'start';
    }
    return null;
  }
}
