/**
 * Verification status shown in the app and README. "계산 검증" entries are backed by automated
 * tests in /tests that compare with the ORIGINAL reference implementations. "실기 검증" means
 * confirmed on a real Switch by this project — currently nothing is, and the app says so.
 */
export interface VerificationItem {
  feature: string;
  calc: 'pass' | 'n/a' | 'none';
  calcNote: string;
  hardware: 'unverified' | 'verified';
}

export const VERIFICATION: VerificationItem[] = [
  { feature: 'Xorshift128 난수 생성·역방향', calc: 'pass', calcNote: 'PokeFinder Xorshift.cpp 출력, PokemonRNGTools 테스트 벡터와 일치', hardware: 'unverified' },
  { feature: 'GF(2) 시드 복원 (깜빡임 40회)', calc: 'pass', calcNote: '원본 Project_Xs recov()와 12개 사례 동일 결과', hardware: 'unverified' },
  { feature: '재식별 (간격/유형)', calc: 'pass', calcNote: '원본 Project_Xs reidentifyByIntervals/ByBlinks와 10개 사례 동일', hardware: 'unverified' },
  { feature: '모부기·불꽃숭이·팽도리 생성', calc: 'pass', calcNote: '원본 PokeFinder StaticGenerator8과 이로치 40건 포함 전 항목 일치', hardware: 'unverified' },
  { feature: '스타팅 2단계 타임라인', calc: 'pass', calcNote: 'Project_Xs player_blink_gui 타임라인 전사본과 8개 사례 일치 (지연값은 커뮤니티 값)', hardware: 'unverified' },
  { feature: '눈 깜빡임 감지 (템플릿 매칭)', calc: 'pass', calcNote: '합성 60fps 영상으로 유형·간격·시드 복원 테스트', hardware: 'unverified' },
  { feature: '오검출 자동 보정', calc: 'pass', calcNote: '오검출 1회·간격 반올림 오류 복구 테스트 (검증 통과 시에만 채택)', hardware: 'unverified' },
  { feature: '전설·야생·화석·알·TID/SID', calc: 'none', calcNote: '미구현 — 비활성화', hardware: 'unverified' },
];
