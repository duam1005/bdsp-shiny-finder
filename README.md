# BDSP Shiny Finder — 포켓몬스터 브릴리언트 다이아몬드·샤이닝 펄 난수 조정 PWA

아이폰 한 대만으로(PC·맥·캡처보드 없이) **순정 닌텐도 스위치**의 BDSP 난수를 조정하기 위한 웹앱입니다.
아이폰 후면 카메라로 TV 속 캐릭터의 눈 깜빡임을 관측해 Xorshift128 내부 상태(시드)를 복원하고,
**이로치 스타팅 포켓몬(모부기·불꽃숭이·팽도리)** 을 얻기 위한 2단계 A 입력 타이밍을 밀리초 단위로 알려 줍니다.

- 한국어 UI, 다크 모드, 세로/가로 모드, 큰 버튼
- 서버·AI API·유료 서비스 없음. 모든 계산은 아이폰 안(Web Worker)에서 실행
- Safari ‘홈 화면에 추가’로 설치, 오프라인 동작(Service Worker)

> ⚠️ **검증 상태를 정확히 밝힙니다.** 계산 엔진은 원본 Project_Xs·PokeFinder를 **실제로 실행한 결과**와
> 자동 테스트로 비교해 일치합니다. 그러나 **실제 스위치에서 이로치를 얻는 데 성공했는지는 이 프로젝트가 아직 검증하지 못했습니다.**
> 타임라인 지연값(41/48)은 Project_Xs 커뮤니티 값이며, 첫 시도 뒤 ‘결과’ 탭으로 보정하도록 설계했습니다.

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

## 사용 방법 (이로치 모부기)

1. Vercel 배포 주소(https)를 아이폰 Safari로 열고 **공유 › 홈 화면에 추가**.
2. **카메라** 탭: 거치대에 고정한 아이폰으로 TV를 찍고, 화면에서 **주인공 눈 주위를 드래그** → 눈을 뜬 상태에서 **눈 템플릿 저장** → 일치도 그래프를 보며 기준값 조정.
3. **시드** 탭: 주인공 방에서 가만히 서서 깜빡임 **40회** 측정(약 5~7분) → **시드 계산**.
   복원된 시드는 관측한 40회 깜빡임(유형·간격)과 그 사이 ‘깜빡이지 않음’까지 모두 재현해야만 표시됩니다.
4. **목표** 탭: 모부기 + ‘이로치만’으로 검색 → 목표 난수 선택. (스타팅 이로치 판정은 내 TID/SID와 무관)
5. 게임을 진행해 용식과 마음호수로 이동 → **타임라인** 탭에서 카메라 눈 영역을 **용식의 눈**으로 다시 지정하고 재식별(간격 8회 또는 유형 20회).
   후보가 1개면 신뢰도 ‘높음’, 여러 개면 더 측정하라고 경고합니다.
6. **목표에 맞춰 계산** → **소리 알림 켜기**. 3·2·1 삐 소리 후 긴 소리에 맞춰 1차 A(대사 넘김), 이어서 찌르꼬 11번째(또는 12번째) 깜빡임 시점의 긴 소리에 2차 A.
7. 받은 포켓몬의 성격·성별을 **결과** 탭에 입력 → 실제로 맞춘 난수와 오차를 계산하고 `advance_delay_2`를 자동 보정.
8. **로그** 탭에서 전체 분석 기록을 JSON으로 내보내기(공유 시트).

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

Chromium 가짜 카메라 장치로 실제 UI를 조작합니다: 카메라 켜기 → 눈 영역 드래그 → 템플릿 저장 → 40회 측정 → 시드 계산(참값과 비교) → 목표 검색 → 재식별 → 타임라인 계산.
스위치의 실제 타이밍을 증명하지는 않습니다.

PWA·카메라 권한 화면 점검: `node tools/e2e/pwa-ui-check.cjs http://localhost:4173/` (권한 거부/카메라 없음/HTTP 접속 메시지, manifest·아이콘, 서비스 워커 오프라인 재실행)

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
src/vision/      match.ts(템플릿 매칭) blinkDetector.ts camera.ts
src/worker/      rng.worker.ts (시드 복원·재식별·검색)
src/state/       store.tsx(IndexedDB 저장) capture.tsx(카메라·감지 제어)
src/components/  화면 (가이드/카메라/시드/목표/타임라인/결과/로그)
src/lib/         audio.ts(Web Audio 알림) db.ts(IndexedDB) time.ts rpc.ts
public/          manifest, 아이콘 (sw.js는 빌드 시 src/sw-template.js에서 생성, 자산 목록 자동 포함)
tests/           vitest + 원본 참조 픽스처
tools/           참조 픽스처 생성기, E2E
```

## 한계와 다음 단계

- 실기 검증 전. 실패 시 로그 JSON과 오차를 이슈로 남겨 주세요.
- 마음호수 장면의 정확한 관측 시점·대사(한국어판)는 Project_Xs 설명(영문) 기준으로 안내합니다.
- 다음 목표(검증 후 활성화): TID/SID(먹고자 깜빡임), 고정 심볼 전설, 야생, 알.

포켓몬스터는 Nintendo·Creatures·GAME FREAK의 상표입니다. 이 앱은 비공식 팬 도구입니다.
