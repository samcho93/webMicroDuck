# microDuck Web Simulator

<p align="center"><img src="src/img/microduck.png" alt="microDuck" width="180"><br><sub>시뮬레이터로 렌더링한 microDuck · 메시 CC BY-NC-SA 4.0 © Pollen Robotics</sub></p>

브라우저에서 돌아가는 Pollen Robotics **microDuck** 이족 로봇 시뮬레이터. 실제 로봇과 같은 MJCF/메시, 같은 ONNX 강화학습 정책, 같은 50 Hz 제어 루프(robotd)를 재현하고, XL330 서보는 Rhoban BAM M6 모델로, 배터리·버스·전류는 전기 모델로 시뮬레이션한다.

## 실행

```powershell
npm install
npm run dev
```

브라우저에서 http://localhost:5173 을 연다. 설치 없이 바로 써 보려면 GitHub Pages 배포본: https://samcho93.github.io/webMicroDuck/ (`main` 에 push 할 때마다 `.github/workflows/pages.yml` 이 다시 빌드·배포). 배포용 빌드는 `npm run build` → `dist/` (상대 경로이므로 아무 정적 호스트에 올려도 된다).

## 무엇이 들어 있나

| 탭 | 내용 |
|---|---|
| 🎮 조작 | robotd 상태 머신(Start 1회 토크 ON+홈 램프, 2회 정책 ON), walk 슬롯(velstand / alpha 쌍 / 사용자 정책), 가상 게임패드(실제 패드 매핑), 스킬(앉기·ground pick·킥·roulade), 감정 표현, limp-fall |
| 🌍 시나리오 | 평지·요철·경사 8°·계단·빙판·축구공·장애물·지진·시소, 6개 로봇 변형(walk/groundcontact/rollers × backlash), 외란 push, 도메인 랜덤화 |
| 🦿 관절·기구학 | 15개 서보 상태, 수동 goal position, FK, 다리 IK(DLS), 머리 look-at IK, ToF 8×8 |
| ⚡ 회로·버스 | 배터리(OCV·내부저항·SOC), 서보 전류·발열, Dynamixel Protocol 2.0 패킷(sync write / fast sync read, CRC16)과 1 Mbps 버스 타이밍 |
| 📈 텔레메트리 | 명령 vs 실제 속도, 자세, 관절 응답·토크, gait diagram, obs[61]/action[14] 실시간, CSV 기록 |
| 💻 프로그래밍 | 스크립트 API와 예제, JSON-RPC 콘솔 |
| 🧠 강화학습 | Velocity 태스크 보상항 실시간 분해, 공식 학습 레시피, **Web Worker 안의 순수 JS PPO 학습** → 시뮬레이터에 즉시 배포, 사용자 ONNX 업로드 |
| 📖 기술 문서 | 하드웨어·회로·BAM·기구학·robotd·RL·소프트웨어 구조 해설 (한국어 10장) |

키보드:

| 키 | 동작 |
|---|---|
| `W`/`S` (↑/↓) | 전진/후진 |
| `A`/`D` (←/→) | 좌/우 회전 |
| `Q`/`E` | 좌/우 옆걸음 |
| `Y/H`, `I/K`, `J/L`, `U/O` | 목 pitch, 머리 pitch, 머리 yaw, 머리 roll |
| `T`/`B` | 몸통 앞뒤 이동 |
| `Enter` / `Backspace` | Start 버튼 / 토크 OFF |
| `1`–`5` | 앉기·서기, ground pick, 왼발 킥, 오른발 킥, roulade |
| `6`–`8` | 감정: excited, yes, no |
| `F` / `G` | 앞으로 push / 랜덤 방향 push |
| `R` / `P` | 리셋 / 일시정지 |
| `C` / `V` / `M` | 카메라 따라가기 / 헤드 카메라 PiP / 입 열기·닫기 |
| `Space` | 머리·몸통 오프셋 초기화 |

실제 USB/블루투스 게임패드도 Gamepad API로 동작한다. 뷰포트에서 **Shift+드래그**로 로봇을 손으로 밀 수 있다.

## 구조

```
src/sim/       MuJoCo 엔진 래퍼, BAM M6 서보 모델, 장면/시나리오, 전기·버스 모델, 기구학
src/control/   ONNX 정책 뱅크, robotd 에뮬레이터(Controller)
src/rl/        보상 모니터, PPO(MLP/Adam/GAE), 학습 환경, 트레이너, Web Worker
src/render/    three.js 뷰어(메시, 오버레이, 헤드 카메라 PiP)
src/ui/        탭 패널들
src/docs/      기술 문서 본문
tools/         에셋 변환(prepare_assets.py → stl_to_json.mjs, visual_meshes.py, onnx_to_json.py), Node 헤드리스 테스트/학습 스크립트
public/        MJCF, 물리용 감량 메시(JSON → 로드 시 STL 복원), 렌더링용 원본 해상도 메시(visual/), 정책 가중치(JSON), 감정 데이터, 사전 학습 JS 정책
```

Node에서 헤드리스로 검증: `node tools/headless.mjs` (정책 주행), `node tools/train_test.mjs balance 400` (PPO 학습, 결과는 `tools/policy_balance.json`).

## 검증한 것

- 공식 Python BAM 레퍼런스와 같은 조건(vx 0.3, 6 s)에서 이동거리 0.89 m vs 본 JS 포트 0.85 m.
- velstand로 보행·회전·앉기/서기·ground pick·킥·roulade·낙상 후 기립, 9개 시나리오와 6개 로봇 변형에서 서 있기.
- 브라우저 PPO: 균형 태스크 400 iter(약 15만 step)에서 평균 에피소드 길이 1.2 s → 약 6 s, 배포 후 0.2 m/s push 견딤.

## 한계

- 실물 질량은 약 800 g, MJCF 합계는 0.737 kg(입 서보 등 단순화).
- 브라우저 PPO는 CPU 16환경이라 보행까지 학습하긴 어렵다. 진짜 보행 정책은 microduck_rl(GPU 4096환경)로 학습해 ONNX로 올리면 된다.
- 전기·발열 모델 일부 상수는 추정값이다(코드 주석에 표시).

## 라이선스

이 저장소의 코드는 Apache-2.0 ([LICENSE](LICENSE)). 포함된 STL 메시는 **CC BY-NC-SA 4.0 © Pollen Robotics**(비상업 전용)이며, 그 외 서드파티 자료는 [ATTRIBUTION.md](ATTRIBUTION.md) 참고.
