import { createContext, useContext, type ReactNode } from 'react';
import type { PageId } from '../content/help';

export const STEPS: { id: PageId; n: number; label: string; short: string }[] = [
  { id: 'prep', n: 1, label: '준비', short: '준비' },
  { id: 'eye', n: 2, label: '눈 분석', short: '눈 분석' },
  { id: 'lake', n: 3, label: '장면 이동 / 다시 찾기', short: '다시 찾기' },
  { id: 'countdown', n: 4, label: '카운트다운', short: '카운트다운' },
  { id: 'result', n: 5, label: '결과 입력', short: '결과 입력' },
];

export const EXTRA_PAGES: { id: PageId; label: string; advancedOnly?: boolean }[] = [
  { id: 'blinkHelp', label: '👁️ 깜빡임 구분법' },
  { id: 'aButton', label: '🅰️ A 버튼 타이밍' },
  { id: 'guide', label: '📖 전체 가이드' },
  { id: 'pc', label: '🖥 PC 웹캠' },
  { id: 'log', label: '🗂 기록' },
  { id: 'settings', label: '⚙️ 설정' },
];

const NavCtx = createContext<{ page: PageId; go: (p: PageId) => void } | null>(null);

export function NavProvider({ page, go, children }: { page: PageId; go: (p: PageId) => void; children: ReactNode }) {
  return <NavCtx.Provider value={{ page, go }}>{children}</NavCtx.Provider>;
}

export function useNav() {
  const c = useContext(NavCtx);
  if (!c) throw new Error('NavProvider missing');
  return c;
}
