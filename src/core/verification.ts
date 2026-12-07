/**
 * Verification status shown in the app and README. "계산 검증" entries are backed by automated
 * tests in /tests that compare with the ORIGINAL reference implementations (or with the known
 * true seed). "실기 검증" means confirmed on a real Switch + iPhone by this project — currently
 * nothing is, and the app says so.
 */
export interface VerificationItem {
  feature: string;
  calc: 'pass' | 'n/a' | 'none';
  calcNote: string;
  hardware: 'unverified' | 'verified';
}

export const VERIFICATION: VerificationItem[] = [
  { feature: 'Xorshift128 난수 생성·역방향', calc: 'pass', calcNote: 'PokeFinder Xorshift.cpp 원본 출력, PokemonRNGTools 테스트 벡터와 일치', hardware: 'unverified' },
  { feature: 'GF(2) 시드 복원', calc: 'pass', calcNote: '원본 Project_Xs와 정상 데이터 129건 동일·참값 일치, 36회 관측 31건 참값, 오염 데이터 40건 오답 0건', hardware: 'unverified' },
  { feature: '재식별 (간격/유형)', calc: 'pass', calcNote: '원본 Project_Xs와 70건 동일', hardware: 'unverified' },
  { feature: '모부기·불꽃숭이·팽도리 생성', calc: 'pass', calcNote: '원본 PokeFinder와 90,030행 전 항목 일치, 이로치 298건(별 277·마름모 21)', hardware: 'unverified' },
  { feature: '스타팅 3종 검색 (필터 포함)', calc: 'pass', calcNote: 'PokeFinder 결과에 같은 필터를 적용한 것과 150건 동일, 실제 화면 검색 3종 일치', hardware: 'unverified' },
  { feature: '스타팅 2단계 타임라인', calc: 'pass', calcNote: 'Project_Xs 타임라인 전사본과 8건 일치 (지연값 41/48·마지막 선택 타이밍 무관은 원본 계산 기준)', hardware: 'unverified' },
  { feature: '눈 깜빡임 감지', calc: 'pass', calcNote: '합성 영상 + 잡음 시뮬레이션(30fps·±25ms·프레임 5% 누락) 75건 성공·오답 0, 가짜 카메라 E2E 참값 일치', hardware: 'unverified' },
  { feature: '오검출 자동 보정', calc: 'pass', calcNote: '오염 데이터 40건 전부 참값으로 복구 (전체 재현 검증 통과 시에만 채택)', hardware: 'unverified' },
  { feature: '대기 모션 제외·측정 자동 연장', calc: 'pass', calcNote: '깜빡임 사이 대기 모션 20건 전부 참값, 깜빡임을 가린 대기 모션은 자동 연장 후 20건 전부 참값 (오답 0). 0.6초 기준은 실기 조정 필요', hardware: 'unverified' },
  { feature: '화면 품질 경고 (흔들림·어두움·눈 이탈·프레임·여유)', calc: 'pass', calcNote: '합성 입력 단위 테스트. 경고 기준값은 실기 조정 필요', hardware: 'unverified' },
  { feature: 'iPhone Safari 카메라·PWA', calc: 'n/a', calcNote: 'Chromium으로 권한 거부·HTTPS·오프라인·설치 정보 확인. Safari 실기 미확인', hardware: 'unverified' },
  { feature: '전설·야생·화석·알·TID/SID', calc: 'none', calcNote: '미구현 — 비활성화', hardware: 'unverified' },
];
