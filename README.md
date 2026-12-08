# BDSP Shiny Finder — 포켓몬스터 브릴리언트 다이아몬드·샤이닝 펄 난수 조정 PWA

아이폰 한 대만으로(PC·맥·캡처보드 없이) **순정 닌텐도 스위치**의 BDSP 난수를 조정하기 위한 웹앱입니다.
아이폰 후면 카메라로 TV 속 캐릭터의 눈 깜빡임을 관측해 Xorshift128 내부 상태(시드)를 복원하고,
**이로치 스타팅 포켓몬(모부기·불꽃숭이·팽도리)** 을 얻기 위한 2단계 A 입력 타이밍을 밀리초 단위로 알려 줍니다.

- 한국어 UI, 처음 사용 안내(온보딩), 5단계 진행 화면, 초보자/고급 모드, 큰 글씨·큰 버튼, 화면별 ? 도움말
- 서버·AI API·유료 서비스 없음. 모든 계산은 아이폰 안(Web Worker)에서 실행
- Safari ‘홈 화면에 추가’로 설치, 오프라인 동작(Service Worker)

> ⚠️ **검증 상태를 정확히 밝힙니다.** 계산 엔진은 원본 Project_Xs·PokeFinder를 **실제로 실행한 결과**와
> 자동 테스트로 비교해 일치합니다. 그러나 **실제 스위치에서 이로치를 얻는 데 성공했는지는 이 프로젝트가 아직 검증하지 못했습니다.**
> 타이밍 지연값(41/48)은 Project_Xs 커뮤니티 값이며, 첫 시도 뒤 5단계 ‘결과 입력’으로 보정하도록 설계했습니다.

## 검증 현황

| 기능 | 계산 검증 (자동 테스트) | 실기(스위치) |
|---|---|---|
| Xorshift128 생성·역방향 | ✅ PokeFinder `Xorshift.cpp` 원본 출력·PokemonRNGTools 테스트 벡터와 일치 | 미검증 |
| GF(2) 시드 복원 | ✅ 원본 Project_Xs `recov()`와 정상 데이터 129건 동일·참값 일치 / 36회 관측 31건 참값 일치(원본은 40회 미만 불가) / 오염 데이터 40건 오답 0건 | 미검증 |
| 재식별 (간격/유형) | ✅ 원본 `reidentifyByIntervals/ByBlinks` 70건 동일 advance·state | 미검증 |
| 모부기·불꽃숭이·팽도리 생성 | ✅ 원본 PokeFinder `StaticGenerator8` 하네스와 90,030행 전 필드(이로치·PID·EC·성격·개체값·성별·특성·키·몸무게) 일치, 20만 난수 이로치 298건(별 277·마름모 21) 동일 | 미검증 |
| 스타팅 3종 검색(필터) | ✅ PokeFinder 결과에 같은 필터를 적용한 것과 150건 동일, 실제 화면 검색 결과 3종 일치 | 미검증 |
| 스타팅 2단계 타임라인 | ✅ Project_Xs 타임라인 로직 전사본과 8개 사례 일치 (지연 41/48은 커뮤니티 값 — 실기 보정 필요) | 미검증 |
| 눈 깜빡임 감지 | ✅ 합성 영상 단위 테스트 + 잡음 시뮬레이션(60/30fps, ±25ms 흔들림, 프레임 5% 누락) 75건 오답 0 + 가짜 카메라 E2E | 미검증 |
| 오검출 자동 보정 | ✅ 오염 데이터 40건 전부 참값 복구 (전체 재현 검증 통과 시에만 채택) | 미검증 |
| 대기 모션 제외·측정 연장 | ✅ 깜빡임 사이 대기 모션 20건 전부 참값 / 깜빡임을 가린 대기 모션: 연장 없이 30건 모두 실패(오답 0) → 자동 연장 후 20건 전부 참값 | 미검증 |
| 화면 품질 경고(흔들림·어두움·눈 이탈·프레임·여유) | ✅ 합성 입력 단위 테스트 | 미검증 |
| iPhone Safari·PWA | ⚠️ Chromium으로만 확인(권한 거부·HTTPS 안내·manifest·아이콘·오프라인) — Safari 실기 미확인 | 미검증 |
| 전설·야생·화석·알·TID/SID | ❌ 미구현 — UI에서 비활성화 | — |

실기 검증 결과는 이 표에 직접 기록해 주세요(성공/실패, 오차, 기기·TV 정보, 로그 JSON).

### 대량 비교(stress) 테스트

```bash
python3 tools/reference/gen_projectxs_stress.py Project_Xs/src /tmp/stress.json        # 원본 recov와 참값 비교 데이터
python3 tools/reference/gen_pokefinder_stress.py ./pf-harness /tmp/pfstress.json       # PokeFinder 9만 행
STRESS_FIXTURE=/tmp/stress.json PF_STRESS_FIXTURE=/tmp/pfstress.json npx vitest run tests/stress.test.ts
```

발견 사항: 원본 Project_Xs는 깜빡임 40회 미만이면 동작하지 않고(IndexError), 오염된 관측에서 **틀린 시드 2건을 통과**시켰습니다.
이 앱은 같은 데이터에서 틀린 시드 0건(전부 거부 후 보정해 참값 복구)입니다.

## iPhone Safari 호환성 메모 (코드 기준, 실기 미확인)

- iOS 15 이상 필요 (모듈 Web Worker). 빌드 대상 `safari15`, 번들에 ES2021+ 문법 없음 확인
- `requestVideoFrameCallback`은 iOS 15.4+, 없으면 `requestAnimationFrame`으로 대체
- 화면 꺼짐 방지(Wake Lock)는 iOS 16.4+ (홈 화면 앱 모드는 더 최신 iOS가 필요할 수 있음) — 미지원 시 경고 표시, 설정에서 자동 잠금 "안 함" 권장
- **무음 스위치가 켜져 있으면 알림음이 들리지 않습니다** — 측정 전 무음 해제
- 홈 화면 앱에서는 카메라 권한을 처음에 다시 물을 수 있습니다
- 카메라 화면 외 탭에서도 영상이 멈추지 않도록 화면 밖 1px로 유지 (Chromium 확인, Safari 미확인)

## 🚀 초보자 빠른 시작 가이드

처음 앱을 열면 단계별 안내 카드(7장)가 나오고, **초보자 모드 / 고급 모드**를 고릅니다. 처음이라면 초보자 모드를 고르세요.
화면 위에는 항상 지금 단계(예: `3 / 5 단계 · 장면 이동 / 다시 찾기`)와 **지금 해야 할 것 · 하지 말아야 할 것 · 성공 기준** 상자가 보입니다.
모르는 화면에서는 오른쪽 위 **?** 버튼을 누르세요.

1. **준비** — 게임 자동 저장 끄기 → 주인공 집 2층 방에서 저장 → 아이폰 거치대 고정 → 무음 해제·자동 잠금 끄기 → ‘추천 설정 적용’
2. **눈 분석** — 방에서 가만히 서서 카메라로 주인공 눈을 네모로 지정 → 40번 측정 → 시드 자동 계산
3. **장면 이동 / 다시 찾기** — 마음호수 대화 장면에서 멈춤 → 용식 눈을 네모로 지정 → 8번 측정 → 가장 가까운 이로치 자동 선택
4. **카운트다운** — ‘카운트다운 시작(알림 켜기)’ → 긴 삐 소리에 1차 A → 긴 삐 소리에 2차 A → 모부기 고르고 ‘예’
5. **결과 입력** — 이로치였는지, 성격은 무엇인지 답하기 → 빗나갔으면 ‘보정 적용’ → 2단계부터 다시

### 처음에는 이 설정으로 (추천 기본값)

| 항목 | 값 |
|---|---|
| 목표 | 모부기, 이로치만 |
| 성격·개체값 조건 | 끔 (초보자 모드에서는 숨김) |
| 지연값 | 1차 41 · 2차 48 (Project_Xs `config_starter.json` — 실제 스위치 검증 필요) |
| 알림음 / 화면 플래시 | 켬 / 켬 |

## 🗺 전체 사용 순서

| 단계 | 장면 | 하는 일 | 성공 기준 |
|---|---|---|---|
| 1 준비 | — | 체크리스트 6개, 추천 설정 | 체크리스트 완료 |
| 2 눈 분석 | 주인공 집 2층 방 | 카메라 켜기 → 눈 네모 → 기준 이미지 저장 → 40번 측정 | 40/40 기록 + 시드 검증 통과 (기록한 깜빡임을 전부 재현) |
| 3 장면 이동 / 다시 찾기 | 마음호수, 용식과 대화 중 | 용식 눈 네모 → 8번 측정 → 다시 찾기 → 목표·타이밍 계산 | 후보 1개 + 타이밍 계산 완료 |
| 4 카운트다운 | 마음호수 → 찌르꼬 장면 | 알림 켜기 → 1차 A → 2차 A → 모부기 선택 | 두 번 모두 입력 |
| 5 결과 입력 | 포켓몬 정보 화면 | 포켓몬·이로치·성격 질문에 답하기 → 보정 | 결과 기록 (+ JSON 내보내기) |

- 눈 네모와 기준 이미지는 **방(주인공)과 호수(용식)에 따로 저장**됩니다. 카메라 위치가 같으면 다음 시도에서 다시 그리지 않아도 됩니다.
- 측정이 끝나면 시드 계산·다시 찾기는 자동으로 실행됩니다.
- 측정 중이나 카운트다운 중에 다른 화면으로 가도 계속 진행되고, 위쪽 띠를 누르면 돌아옵니다. 누를 순간에는 어느 화면에서든 ‘지금 누르세요!’가 크게 뜹니다(플래시 켬일 때).

## 👁️ 눈 깜빡임 vs 대기 모션 구분법

앱은 ‘눈 일치도’(기준 이미지와 얼마나 같은지)를 봅니다. **짧게 떨어지면 깜빡임, 오래 떨어져 있으면 깜빡임이 아닙니다.**

| 구분 | 모습 | 앱의 처리 | 사용자가 할 일 |
|---|---|---|---|
| ✅ 한 번 깜빡임 | 아주 잠깐 한 번 감김 | ‘한 번’으로 기록 | 그대로 둠 |
| ✅ 두 번 깜빡임 | 짧게 두 번 감김 | ‘두 번’으로 기록 | 그대로 둠 |
| ⛔ 기지개 | 팔을 올리며 눈이 가려지거나 네모 밖으로 | 0.6초 넘게 안 보이면 그 구간을 지우고 빨간 경고 | 경고가 잦으면 측정을 멈추고, 캐릭터를 잠깐 움직였다가 다시 세운 뒤 처음부터 |
| ⛔ 다리 만지기 | 몸을 숙여 얼굴 위치가 바뀜 | 위와 같음 | 위와 같음 |
| ⛔ 얼굴 크게 움직임 | 눈이 네모를 벗어남 | 3초 넘게 못 찾으면 ‘눈 영역에서 벗어났습니다’ | 네모와 기준 이미지를 다시 지정 |
| ⛔ 카메라 흔들림 | 그래프가 들쭉날쭉 | 눈 위치가 흔들리면 ‘카메라가 흔들립니다’ | 거치대 고정 후 처음부터 |

추가 경고: **화면이 너무 어두움/흐림**, **카메라 프레임 부족(초당 20 미만)**, **판정 여유 작음(신뢰도 낮음)**.

대기 모션이 있었던 측정은 자동으로 **연장**됩니다. 대기 모션이 진짜 깜빡임을 가렸을 수 있어서, 대기 모션 뒤에 깨끗한 기록이 충분히(40번) 모이거나 그 전에 기록이 검증을 통과하면 끝납니다.
어떤 경우에도 기록 전체를 재현하는지 검증한 시드만 보여 줍니다.

## 🅰️ A 버튼 타이밍 (1차 / 2차 / 마지막)

모두 **3·2·1 짧은 삐 소리 뒤 긴 삐 소리**에 누릅니다. 그 순간 화면이 번쩍이고 ‘지금 누르세요!’가 뜹니다.

| 순서 | 장면 | 무엇을 보고 누르나 |
|---|---|---|
| 1차 A | 마음호수, 용식과 대화 중 (다시 찾기를 한 대사 창) | 대사를 넘기지 않고 기다리다 긴 삐 소리에. 누르면 다음 대사(영문판 기준 “I heard them say professor…”)가 나옴 |
| 2차 A | 찌르꼬 2마리가 나타나는 장면의 대사 창 (원본 도구 영문 표기 “What's going on?!” 부근) | 두 번째 카운트다운의 긴 삐 소리에. 앱이 찌르꼬 깜빡임(난수 소비)으로 시각을 계산 |
| 마지막 | 가방에서 스타팅 선택 → ‘예’ | 반드시 모부기를 고를 것. 원본 도구 계산에서는 2차 A 뒤 소비를 고정값(48)으로 처리하므로 **서두를 필요 없음** |

> 장면·대사는 원본 도구(Project_Xs)의 영문 설명 기준입니다. 한국어판의 정확한 대사 창, 마지막 선택 타이밍이 정말 무관한지는 **실제 스위치 검증이 필요**합니다.

### 장면 사진과 한국어 대사 (A 버튼 타이밍 · 다시 찾기 · 카운트다운 화면)

- 모든 장면 카드에 역할 표시가 크게 붙습니다: **👁 눈 측정 장면 · 여기서는 A를 누르지 않습니다** / **🅰 A 입력 장면 · 긴 삐 소리에 A 1번** / **🅰 마지막 선택**.
  - 카운트다운 화면은 1차 A 전 → 1차 A 장면, 1차와 2차 사이 → 2차 A 장면, 끝난 뒤 → 스타팅 선택 장면을 자동으로 보여 줍니다. 눈 측정 장면은 나오지 않습니다(테스트로 확인).
- **사진 우선순위:** ① 내가 등록한 스위치 캡처 (이 기기에만 저장) → ② 한국어판 공략 블로그(포포로그)의 참고 캡처 (외부 링크, 앱에 포함·캐시되지 않음) → ③ 설명용 모식도.
  - 외부 참고 링크는 2026-12-31(UTC)에 만료되는 서명 주소입니다. 만료되거나 열리지 않으면 자동으로 모식도로 바뀝니다. 2차 A(찌르꼬) 장면은 참고 캡처가 없어 모식도와 내 캡처만 씁니다.
  - 참고 캡처가 정확히 그 입력 순간의 화면인지는 **검증되지 않았습니다**. 특히 1차 A 참고 사진은 박사를 언급하는 대사 장면이고, 원본 도구 기준으로 그 대사는 1차 A를 **누른 뒤** 나옵니다.
- **한국어 대사:** 확인할 수 있는 출처가 없어 앱이 한국어 대사를 지어 넣지 않습니다. ‘A 버튼 타이밍’ 페이지에서 내 화면에 보이는 대사를 적어 두면 카운트다운 화면에도 함께 표시됩니다. 영문판 대사 안내(Project_Xs)는 참고로만 보여 줍니다.
- **혼동 방지:** 같은 사진을 눈 측정 칸과 A 입력 칸에 함께 넣으려 하면 경고하고 기본으로 저장하지 않습니다.
- 내 캡처를 넣는 방법: 스위치 캡처 버튼 → 앨범에서 스마트폰으로 보내기(QR) → A 버튼 타이밍 페이지의 각 칸에서 ‘내 게임 캡처 등록’.

## 🔁 실패 시 결과 입력과 지연 보정

5단계에서 질문에 답하면 됩니다: ① 어떤 포켓몬? ② 이로치? ③ 성격(가능하면 성별) ④ JSON 기록 내보냈나요? ⑤ 보정을 적용할까요?

- 앱이 목표 주변 ±300 난수에서 같은 결과가 나오는 위치를 찾아 **얼마나 어긋났는지** 계산합니다.
- 목표보다 **늦게** 결정됨 → “다음 시도에서는 타이밍을 조금 앞당겨야 합니다” / **일찍** 결정됨 → “조금 늦춰야 합니다”.
- ‘보정 적용’을 누르면 2차 지연값(`advance_delay_2`)이 어긋난 만큼 바뀌어 다음 알림이 자동으로 앞당겨지거나 늦춰집니다. 사용자가 직접 일찍/늦게 누를 필요는 없습니다.
- 같은 방향으로 비슷하게 어긋날 때 보정이 효과적입니다. 한 번만 크게 빗나갔다면 누르는 타이밍 실수일 수 있습니다.
- 후보가 하나도 없으면 시드·다시 찾기가 틀렸을 가능성이 크므로 **보정하지 말고** 2단계부터 다시 합니다.

## ⚠️ 아직 실제 스위치 검증이 필요한 부분

| 항목 | 현재 상태 |
|---|---|
| 이 앱으로 이로치 스타팅을 실제로 얻는 것 | 성공 기록 없음 |
| 지연값 41/48, 찌르꼬 11번째(짝수 맞춤 시 12번째) 깜빡임에 2차 A | Project_Xs 커뮤니티 값 그대로 |
| 마지막 선택(‘예’) 타이밍이 결과에 영향 없음 | Project_Xs 계산 방식에서 나온 해석 |
| 한국어판에서 1차·2차 A를 누를 정확한 대사 창 | 영문판 대사 순서로 안내. 참고 캡처·한국어 대사는 미검증 (내 캡처·대사 직접 등록 가능) |
| 게임의 자동 저장 메뉴 이름, 방에서 저장 가능 여부 | 한국어판 화면 미확인 |
| 대기 모션 판정 기준 0.6초, 경고 기준값(흔들림·어두움·여유) | 합성 데이터로만 조정 |
| 실제 TV를 아이폰으로 찍었을 때의 감지율 | 가짜 카메라 영상으로만 확인 |
| iPhone Safari·홈 화면 앱에서의 카메라·소리·화면 꺼짐 방지 | Chromium으로만 확인 |

실기 결과(성공/실패, 어긋남, 기기·TV, JSON 기록)를 이 표에 남겨 주세요.

## 참고 소스 조사 결과

| 저장소 | 라이선스 | 사용한 부분 |
|---|---|---|
| [papajefe/Project_Xs](https://github.com/papajefe/Project_Xs) (원본 [Lincoln-LM/Project_Xs](https://github.com/Lincoln-LM/Project_Xs), niart120) | MIT | Xorshift, GF(2) 역산(`calc.py`), `recov`/`reidentify*`(`rngtool.py`), 깜빡임 상태기계, 스타팅 타임라인·`config_starter.json` |
| [Admiral-Fish/PokeFinder](https://github.com/Admiral-Fish/PokeFinder) (commit 68db0ea) | GPL-3.0 | `Xorshift.cpp`, `StaticGenerator8.cpp`, `RNGList.hpp`, 스타팅 템플릿(EncounterTableGenerator), 성비(personal_bdsp.bin), 한국어 성격·특성 이름 |
| [ShinySylveon04/PokemonRNGTools](https://github.com/ShinySylveon04/PokemonRNGTools) | GPL-3.0 | BDSP stationary 생성기·xorshift 교차 검증(테스트 벡터) |
| [YouTube FBnNWCy7-es](https://www.youtube.com/watch?v=FBnNWCy7-es) | — | **접근 실패**: 개발 환경 네트워크에서 youtube.com이 차단되어 내용을 확인하지 못했습니다. 영상 내용에 근거한 값은 사용하지 않았습니다. |

PokeFinder·PokemonRNGTools(GPL-3.0) 코드를 이식했으므로 이 프로젝트도 **GPL-3.0-or-later** 입니다. 자세한 고지: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### 조사 중 확인한 사항 (중요)

- **스타팅 생성 알고리즘** (PokeFinder `generateNonRoamer`, 템플릿 `Shiny::Random`, ability 255, ivCount 0):
  모든 값은 `(next() % 0xFFFFFFFF) + 0x80000000` 으로 뽑습니다. 순서: EC → 가짜 TID/SID → PID → 이로치 판정(가짜 TSV, 16 미만) → IV 6개 `%32` → 특성 `%2` → 성별 `%253+1 < 31` 이면 ♀ → 성격 `%25` → 키·몸무게.
  이로치 여부는 가짜 ID로 결정되고, 내 TSV는 PID 재작성에만 쓰입니다. PokemonRNGTools는 PID 재작성을 하지 않지만 이로치·IV·성격·특성은 같습니다.
- **Project_Xs 타임라인의 카운터 불일치**: `player_blink_gui.py`는 1차 A 직후 `rng.next()` 1회와 찌르꼬 2마리 초기 판정 2회를 내부 난수에서는 소비하지만 화면의 advances 카운터에는 더하지 않습니다(총 3 차이).
  지연값 41/48은 이 카운터 기준으로 측정된 값이므로, 이 앱은 **카운터(목표 비교용)와 내부 난수(찌르꼬 예측용)를 Project_Xs와 똑같이** 재현합니다. 실제 게임과의 차이는 실기 결과로 보정해야 합니다.
- **의도적인 차이**: Project_Xs는 시드 계산이 끝난 시각을 기준으로 틱을 다시 시작해 위상이 최대 ±0.5초 어긋날 수 있습니다. 이 앱은 마지막 깜빡임 관측 시각(카메라 지연 보정)에 틱을 고정합니다. 난수 계산 자체는 동일합니다.
- npc=1(용식)일 때 카운터가 틱마다 2씩 증가하므로 목표의 절반은 11번째 찌르꼬 입력으로 맞출 수 없습니다. 이때는 12번째 깜빡임에 2차 A를 누르도록 계산합니다(게임은 A 입력을 계속 기다림). 이 처리도 실기 미검증입니다.
- upstream Lincoln-LM `xorshift.py`의 `prev()`는 대입 순서 버그가 있어, 정상 동작하는 papajefe 판의 `prev()`를 이식했습니다.

## 영상 분석 엔진

OpenCV.js(약 8MB)를 아이폰에서 내려받지 않도록, Project_Xs와 같은 지표(`TM_CCOEFF_NORMED` 최대값)를 직접 구현했습니다.

- 눈 영역만 최대 56px로 축소해 처리 → 60fps에서도 프레임당 1ms 미만
- `requestVideoFrameCallback`(Safari 15.4+)으로 프레임 시각 사용, 지원하지 않으면 `requestAnimationFrame`
- 동일 프레임 건너뛰기, 프레임 누락 집계, 누락이 큰 깜빡임은 ‘유형?’ 표시
- 간격 반올림이 애매한 깜빡임(|x−round(x)| ≥ 0.2)은 ‘간격?’ 표시 → 시드 계산 실패 시 해당 간격·유형 뒤집기, 오검출 1회 제거를 자동 시도(전체 검증 통과 시에만 채택, 적용 내용 표시)
- 수동 탭 모드(Project_Xs `tracking_blink_manual` 동일 규칙) 제공
- **Project_Xs에 없는 추가 규칙**: 눈이 0.6초 넘게 계속 안 보이면 대기 모션으로 보고 그 구간의 기록을 지운 뒤, 눈이 0.3초 다시 보일 때까지 세지 않음.
  다음 기록은 ‘대기 모션 뒤’로 표시하고, 측정을 자동 연장하며, 실패 시 대기 모션 뒤 기록만으로 다시 계산
- 화면 품질 경고(`src/vision/quality.ts`): 눈 가림(0.6초)·눈 이탈(3초)·흔들림(눈 위치 표준편차 1.5px 초과)·어두움(평균 밝기 30 미만 또는 대비 5 미만)·프레임 부족(초당 20 미만)·판정 여유 부족(눈 뜬 일치도 − 기준 < 0.03). 기준값은 합성 데이터로 정한 값이며 실기 조정 필요

## 개발

```bash
npm install
npm run dev        # 개발 서버 (카메라는 https 또는 localhost에서만 동작)
npm test           # 단위 테스트 (vitest)
npm run build      # 타입 검사 + 프로덕션 빌드 → dist/
```

### 참조 구현 픽스처 다시 만들기

테스트 픽스처(`tests/fixtures/*.json`)는 **원본 코드를 직접 실행**해 만들었습니다.

```bash
git clone https://github.com/papajefe/Project_Xs
git clone --recursive https://github.com/Admiral-Fish/PokeFinder
python3 tools/reference/gen_projectxs_fixtures.py Project_Xs/src tests/fixtures/projectxs.json   # numpy 필요
python3 tools/reference/gen_timeline_fixtures.py  Project_Xs/src tests/fixtures/timeline.json
tools/reference/pokefinder-harness/build.sh PokeFinder ./pf-harness                              # g++ (C++23)
python3 tools/reference/gen_pokefinder_fixtures.py ./pf-harness tests/fixtures/pokefinder.json
```

- `gen_projectxs_fixtures.py`: 원본 `rngtool.py`/`calc.py`를 import(OpenCV는 스텁)해 `recov`·`reidentify*` 결과 저장
- `pokefinder-harness`: PokeFinder 원본 `Xorshift.cpp`·`StaticGenerator8.cpp`를 링크한 CLI (GF(2) 점프 다항식만 스텁, 256 미만 advance만 사용)
- `gen_timeline_fixtures.py`: GUI 의존성 때문에 `player_blink_gui.py` 타임라인 루프를 줄 단위로 옮긴 **전사본**(원본 Xorshift 사용) — 직접 실행이 아님을 밝힙니다

### 가짜 카메라 E2E

```bash
python3 tools/e2e/make_fake_camera.py /tmp/fake.y4m /tmp/truth.json 900   # 알려진 시드로 깜빡이는 눈 영상
npm run build && npx vite preview --port 4173 &
node tools/e2e/fake-camera-e2e.cjs http://localhost:4173/ /tmp/fake.y4m /tmp/truth.json /tmp
```

Chromium 가짜 카메라 장치로 **초보자 모드 화면을 사용자처럼 조작**합니다: 처음 안내 7장 → 1단계 체크리스트·추천 설정 → 2단계 카메라 켜기·눈 네모·기준 이미지·40번 측정·시드 자동 계산(참값과 비교) →
3단계 용식 눈 네모·8번 측정·다시 찾기·목표 자동 선택 → 4단계 카운트다운 → 도움말·깜빡임 구분·A 버튼 화면 → 5단계 질문 입력. 가짜 영상은 깜빡이는 캐릭터가 1명이라 설정에서 ‘다른 캐릭터 수’를 0으로 둡니다.
스위치의 실제 타이밍을 증명하지는 않습니다.

PWA·카메라 권한 화면 점검: `node tools/e2e/pwa-ui-check.cjs http://localhost:4173/ http://<LAN-IP>:4173/ tests/fixtures/pokefinder.json <출력 폴더>`
(고급 모드 화면 검색 3종 vs PokeFinder, 권한 거부/카메라 없음/HTTP 접속 메시지, manifest·아이콘, 서비스 워커 오프라인 재실행)

최근 실행 결과(2026-12-06, 헤드리스 Chromium, 160×120 30fps 가짜 카메라): 템플릿 일치도 0.999 → 40회 측정 5분 35초 →
복원 시드 `2F762102 F4426DD8 E8C72D46 6206C232` = 참값 스트림 329번째 상태와 **정확히 일치** → 재식별(간격 8회) 후보 1개 → 타임라인 카운트다운 표시, 페이지 오류 0건.

## Vercel 배포

1. Node 22.12 이상 (`package.json` engines). Vercel에서 이 GitHub 저장소를 Import → Framework: **Vite** (자동 인식), Build `npm run build`, Output `dist` (`vercel.json`에 지정됨)
2. 배포된 `https://…vercel.app` 주소를 아이폰 Safari로 열기 (카메라는 HTTPS 필수)
3. `vercel.json`: `sw.js` 캐시 금지, 해시 자산 장기 캐시, `Permissions-Policy: camera=(self)`, SPA rewrite

CLI: `npx vercel --prod`

## 프로젝트 구조

```
src/core/        xorshift.ts recover.ts robust.ts static8.ts species.ts starterTimeline.ts verification.ts
src/vision/      match.ts(템플릿 매칭) blinkDetector.ts(깜빡임·대기 모션) quality.ts(화면 품질 경고) camera.ts
src/worker/      rng.worker.ts (시드 복원·다시 찾기·검색)
src/state/       store.tsx(IndexedDB 저장·모드·장면별 눈 네모) capture.tsx(카메라·감지 제어) nav.tsx(5단계)
src/components/  steps/(1 준비 · 2 눈 분석 · 3 다시 찾기 · 4 카운트다운 · 5 결과 입력), Onboarding, ui(행동 상자·도움말·경고),
                 BlinkHelp(깜빡임 구분), AButtonGuide(A 버튼 타이밍), TimingScene(장면 사진·대사 카드), GuidePanel, SettingsPanel, LogPanel, Illust(설명 그림)
src/content/     help.ts (화면별 ? 도움말 문구)
src/lib/         audio.ts(Web Audio 알림) alarm.ts(단계 이동에도 유지되는 알림) db.ts(IndexedDB) exportLog.ts time.ts rpc.ts
public/          manifest, 아이콘 (sw.js는 빌드 시 src/sw-template.js에서 생성, 자산 목록 자동 포함)
tests/           vitest + 원본 참조 픽스처
tools/           참조 픽스처 생성기, E2E
```

## 한계와 다음 단계

- 실기 검증 전. 실패 시 로그 JSON과 오차를 이슈로 남겨 주세요.
- 마음호수 장면의 정확한 관측 시점·대사(한국어판)는 Project_Xs 설명(영문) 기준으로 안내합니다.
- 설명 그림은 개념도입니다(게임 화면·게임 그래픽은 쓰지 않음). 실제 화면 사진은 실기 검증 때 추가할 예정입니다.
- 다음 목표(검증 후 활성화): TID/SID(먹고자 깜빡임), 고정 심볼 전설, 야생, 알.

포켓몬스터는 Nintendo·Creatures·GAME FREAK의 상표입니다. 이 앱은 비공식 팬 도구입니다.
