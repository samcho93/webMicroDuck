// microDuck 시뮬레이터 내장 기술 문서 (한국어).
// 출처: pollen-robotics/microduck (런타임), pollen-robotics/microduck_rl (학습),
//       Rhoban/bam (액추에이터 모델), pollen-robotics/microduck-policies (HF 정책 허브).
// 각 섹션의 html 은 앱의 CSS(.t, .note, .formula 등)로 스타일된다.

export const DOC_SECTIONS = [
  {
    id: 'overview',
    title: '1. microDuck 개요',
    html: `
<h3>1.1 microDuck 이란</h3>
<figure class="doc-fig"><img data-img="microduck" alt="microDuck 전신 렌더링"><figcaption>이 시뮬레이터가 그린 microDuck<br>메시 CC BY-NC-SA 4.0 © Pollen Robotics</figcaption></figure>
<p><b>microDuck</b>(저장소 표기는 <i>Microduck</i>)은 프랑스 Pollen Robotics 가 만든 <b>키 약 25 cm, 무게 약 800 g</b>의 소형 이족 보행 로봇이다. 런타임 저장소 README 는 이 로봇을 "강화학습 정책으로 움직이는 작은 이족 로봇"이라고 소개하며, Rockchip RK3566 보드 위에서 돌아가는 몇 개의 데몬이 <b>50 Hz 제어 루프</b>로 <b>15개의 서보</b>를 신경망 정책의 출력에 따라 구동한다. 보행 자체는 사람이 손으로 짠 보행 패턴(ZMP, CPG 등)이 아니라 MuJoCo 시뮬레이션에서 PPO 로 학습한 뒤 ONNX 로 내보낸 정책 네트워크가 직접 만든다.</p>
<p>공식 저장소가 나열하는 기능은 다음과 같다. 게임패드로 조종하는 <b>보행</b>, 발 밑에 바퀴를 달고 다른 정책을 불러오는 <b>롤러(roller) 모드</b>, 부리를 바닥까지 내려 물건을 집는 <b>ground pick</b>, 넘어진 뒤 스스로 <b>일어서기</b>, <b>앉기/서기</b>, 공 <b>차기</b>(좌/우), 앞으로 한 바퀴 구르는 <b>roulade</b>, 그리고 로봇마다 고유한 목소리로 <b>꽥꽥거리기</b>. 이 기능들은 모두 같은 관측 벡터 규약을 공유하는 별도의 ONNX 정책이며, 런타임이 상황에 따라 정책을 바꿔 끼운다(hot-swap).</p>

<div class="note"><b>질량에 대한 메모.</b> 공식 문서의 "약 800 g"은 실물 기준이다. 학습에 쓰이는 MJCF(<code>robot_walk.xml</code>)의 <code>&lt;inertial&gt;</code> 질량을 모두 더하면 몸통 0.1992 kg + 왼다리 0.1290 kg + 오른다리 0.1290 kg + 목·머리 0.2799 kg ≈ <b>0.737 kg</b> 이다(입 서보와 일부 부품은 단순화되어 있음). RL 저장소는 머리 조립체가 약 280 g 으로 <b>로봇 질량의 38 %</b>를 차지한다고 기록하는데, 이 값은 MJCF 합계와 일치한다. 머리가 이렇게 무겁다는 점이 보행 정책 설계(머리 흔들림 허용, 머리 처짐 보상 등)에 큰 영향을 준다.</div>

<h3>1.2 두 개의 저장소</h3>
<table class="t">
<thead><tr><th>저장소</th><th>언어/도구</th><th>역할</th></tr></thead>
<tbody>
<tr><td><code>pollen-robotics/microduck</code></td><td>Rust 단일 워크스페이스, 프레임워크 없음</td><td>로봇의 "뇌". 50 Hz 제어 루프와 모터 버스를 소유하는 <code>robotd</code>, 업데이트 데몬 <code>updaterd</code>, Wi-Fi·식별 정보의 <code>configd</code>, BLE 경로 <code>btd</code>, 게임패드 <code>padd</code>, 카메라 WebRTC <code>mediad</code>, ToF 센서 <code>tofd</code>, 자율 행동 <code>autod</code>, 지도 <code>mapd</code> 등. 모든 데몬은 Unix 소켓 위의 하나의 JSON-RPC 계약으로 대화한다.</td></tr>
<tr><td><code>pollen-robotics/microduck_rl</code></td><td>Python, mjlab(MuJoCo Warp) + rsl_rl PPO</td><td>정책이 만들어지는 곳. 태스크 환경, BAM 액추에이터 물리, 도메인 랜덤화, 백래시 모델, 보상 설계 교훈(AGENTS.md), ONNX 내보내기와 Hugging Face Hub 게시 도구.</td></tr>
</tbody>
</table>
<p>런타임은 원래 <code>apirrone/microduck_runtime</code> 이라는 프로토타입에서 출발했다. <code>robotd</code> 설계 문서는 이 프로토타입을 "the runtime"이라 부르며, 변환 계수·EEPROM 값·저역통과 필터 계수 등 <b>실제 하드웨어에서 맞춰진 숫자들은 프로토타입에서 그대로 빌려왔다</b>고 명시한다. 새 런타임은 알파(alpha) 변형, Radxa 보드, v2 <code>imu_to_dxl</code> 보드만 지원하며, 출시된 모든 정책 이름이 <code>alpha_*</code> 인 것도 이 때문이다.</p>
<p>두 저장소를 잇는 계약은 단 하나, <b>관측 벡터와 행동 벡터의 레이아웃</b>이다. 학습 쪽은 모든 정책이 61차원 관측(48차원 고유수용 감각 + 13차원 명령)과 14차원 행동을 갖도록 강제하고, 런타임은 정책을 불러올 때 이 모양을 검사한다. 2026-12 부터는 입(mouth) 관절까지 포함한 65→15 "mouth 패밀리"가 추가되었다(6장 참고).</p>

<h3>1.3 액추에이터 모델: BAM</h3>
<p>학습과 이 시뮬레이터에서 서보를 흉내 내는 핵심 요소는 Rhoban 의 <b>BAM(Better Actuator Models)</b> 이다. BAM 은 MuJoCo 기본의 쿨롱-점성 마찰보다 정교한 Stribeck·부하 의존·방향성·2차 마찰 모델을 기록된 궤적으로부터 식별하는 파이프라인과, 식별된 서보 모델 라이브러리(Dynamixel MX-64, MX-106, XL-320, XL330-288-T, eRob80, Feetech STS3215 등)를 제공한다. 근거 논문은 Duclusaud, Passault, Padois, Ly 의 "Extended Friction Models for the Physics Simulation of Servo Actuators"(ICRA 2025)이다. microDuck 은 그 중 <b>M6 모델</b>(Stribeck + 부하 의존 + 방향성 + 2차 항)을 사용하며, 플라스틱 기어 XL330 과 메탈 기어 XL330-M288-T(V4 펌웨어의 1 A 공급 전류 제한 포함) 두 가지 파라미터 세트를 쓴다. 자세한 수식은 4장에서 다룬다.</p>
<p>RL 저장소 README 의 표현을 빌리면 "이 크기 — 작은 서보가 약 800 g 짜리 이족 로봇을 움직이는 — 에서는 <b>액추에이터 충실도가 sim2real 격차의 대부분</b>"이다. 그래서 이상적인 PD 제어기가 아니라 서보 펌웨어의 전압 제어 법칙까지 모델링한다.</p>

<h3>1.4 정책 허브 (Hugging Face)</h3>
<p>공식 정책 세트는 Hugging Face 저장소 <code>pollen-robotics/microduck-policies</code> 에 있으며, 그 <code>manifest.json</code>(스키마 버전 2)이 세트의 목차이자 다운로드 목록이다. 매니페스트 최상위는 <code>model_api: 1</code>, <code>obs_len: 61</code>, <code>action_len: 14</code>, <code>robot: { model: "microduck", hw_rev: 1, servos: "xl330", control_hz: 50 }</code> 를 선언한다. 세트에 포함된 파일은 다음과 같다.</p>
<table class="t">
<thead><tr><th>파일</th><th>이름</th><th>kind</th><th>주요 필드</th><th>설명</th></tr></thead>
<tbody>
<tr><td><code>velstand.onnx</code></td><td>-</td><td>perpetual</td><td>slot=walk, entry_pose=standing</td><td>v5 이후 기본 보행. 명령 0 에서 제자리에 서며 별도 서기 네트워크가 없다. v7 부터 서 있는 동안 body_pose roll/pitch 로 몸통을 약 ±10° 기울일 수 있다. 학습 태스크 <code>Mjlab-VelStand-Rough-Backlash-MicroDuck</code>, commit 53fb7d1, checkpoint 1250.</td></tr>
<tr><td><code>alpha_walking.onnx</code></td><td>-</td><td>perpetual</td><td>-</td><td>이전 보행 정책</td></tr>
<tr><td><code>alpha_stand.onnx</code></td><td>-</td><td>perpetual</td><td>-</td><td>이전 서기 + 몸통 자세 네트워크</td></tr>
<tr><td><code>roller.onnx</code></td><td>-</td><td>perpetual</td><td>mode=roller, action_scale 0.8</td><td>롤러 모드 이동 정책</td></tr>
<tr><td><code>alpha_sitstand.onnx</code></td><td>sitstand</td><td>scripted</td><td>posture_flag (twist.vx: sit=1.0, stand=0.0), ramp_s 2.0, unwind_s 1.0</td><td>부드러운 앉기/서기, 앉은 상태에서 머리 조종 가능. v6 부터 앉은 채 머리를 급히 움직여도 뒤로 넘어가지 않음.</td></tr>
<tr><td><code>alpha_ground_pick.onnx</code></td><td>ground_pick</td><td>episodic</td><td>phase, period_s 4.0, end_phase 0.7, duration_s 2.8</td><td>부리를 바닥에 대는 동작</td></tr>
<tr><td><code>roller_crouch.onnx</code></td><td>crouch</td><td>episodic</td><td>mode=roller, phase, period_s 5.0, end_phase 0.7, duration_s 3.5, action_scale 0.8</td><td>롤러 위에서 웅크리기</td></tr>
<tr><td><code>roulade.onnx</code></td><td>-</td><td>episodic</td><td>duration_s 1.0, chain=true</td><td>앞구르기, 버튼을 누르고 있으면 연속</td></tr>
<tr><td><code>ball_kick_left.onnx</code></td><td>kick_left</td><td>episodic</td><td>duration_s 0.5</td><td>왼발 차기</td></tr>
<tr><td><code>ball_kick_right.onnx</code></td><td>kick_right</td><td>episodic</td><td>duration_s 0.5</td><td>오른발 차기</td></tr>
</tbody>
</table>
<p>커뮤니티 정책은 <code>&lt;user&gt;/microduck-&lt;name&gt;</code> 형식의 단일 정책 저장소(<code>policy.onnx</code> 하나 + 같은 필드의 <code>manifest.json</code>)로 게시된다. 로봇은 <code>[policy] allow_community = false</code> 가 기본값이라 pollen-robotics 바깥 저장소에서 정책을 내려받지 않는다. 정책 실행 미리보기 영상은 <code>media/preview.mp4</code> 경로 규약을 따르고, Hugging Face Space <code>pollen-robotics/microduck-policy-playground</code> 가 이를 읽는다.</p>

<h3>1.5 라이선스와 저작자 표시</h3>
<table class="t">
<thead><tr><th>대상</th><th>라이선스</th><th>비고</th></tr></thead>
<tbody>
<tr><td>런타임 코드 (<code>microduck</code>)</td><td>Apache License 2.0</td><td>저장소 LICENSE</td></tr>
<tr><td>학습 코드 (<code>microduck_rl</code>), MJCF <code>.xml</code>, <code>config_mjcf_*.json</code>, Onshape <code>.part</code> 메타데이터</td><td>Apache License 2.0</td><td>LICENSE-MODELS.md 가 STL 을 제외한 나머지를 Apache-2.0 으로 명시</td></tr>
<tr><td>3D 메시 <code>robot/microduck/assets/*.stl</code>, <code>robot/xl330_test_bench/assets/*.stl</code></td><td><b>CC BY-NC-SA 4.0</b>, Copyright Pollen Robotics</td><td>비상업적 이용, 동일조건 변경허락, 저작자 표시 필요</td></tr>
<tr><td>ONNX 정책 (<code>pollen-robotics/microduck-policies</code>)</td><td>Apache License 2.0</td><td>HF 저장소 메타데이터 <code>license: apache-2.0</code></td></tr>
<tr><td>BAM (<code>Rhoban/bam</code>)</td><td>Apache License 2.0</td><td>Copyright 2025 Marc Duclusaud &amp; Grégoire Passault</td></tr>
</tbody>
</table>
<div class="note"><b>이 시뮬레이터의 메시 저작자 표시.</b> 이 웹 시뮬레이터가 화면에 그리는 microDuck 3D 메시는 Pollen Robotics 의 STL 파일(<a href="https://github.com/pollen-robotics/microduck_rl">github.com/pollen-robotics/microduck_rl</a>)을 <b>데시메이션(폴리곤 축소) 및 형식 변환 등으로 수정한 것</b>이다. 원본 메시는 © Pollen Robotics 이며 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a> 으로 배포된다. LICENSE-MODELS.md 의 요구에 따라 (1) Pollen Robotics 를 저작자로 표시하고 원 저장소에 링크하며, (2) 라이선스에 링크하고, (3) 파일을 수정했음을 밝히고, (4) 수정본 역시 CC BY-NC-SA 4.0 으로 배포한다. 따라서 이 시뮬레이터에 포함된 메시 자산은 <b>상업적으로 이용할 수 없다</b>. MJCF 기술 파일과 코드는 Apache-2.0 이다.</div>

<h3>1.6 이 문서의 구성</h3>
<ol>
<li>개요 (이 장)</li>
<li>하드웨어 구성: 보드, 서보 15개, IMU, ToF, 카메라, 오디오, NFC, 배터리, LED</li>
<li>전기·회로 구조: 전원 경로, Dynamixel 버스, Protocol 2.0 패킷, 레지스터, 타이밍 예산</li>
<li>서보 모터 모델 (BAM M6): 펌웨어 제어 법칙, DC 모터 방정식, 마찰 예산, 식별 파라미터</li>
<li>기구학: MJCF 기구학 트리, 질량, 축, 좌우 부호 규약, FK, 머리 IK, 오도메트리</li>
<li>제어 루프 (robotd): 50 Hz 틱, 61차원 관측, 행동 매핑, 필터, 안전 장치, 스킬 인코딩</li>
<li>강화학습: mjlab, PPO, 태스크, 보상, 명령 범위, 도메인 랜덤화, 커리큘럼, sim2real 교훈</li>
<li>소프트웨어 아키텍처: 데몬, JSON-RPC, 정책 매니페스트, 공식 시뮬레이션</li>
<li>이 시뮬레이터의 구조</li>
<li>용어집과 참고 자료</li>
</ol>
<p>모든 수치는 위 저장소들의 소스 코드·설정 파일·설계 문서에서 가져왔으며, 여러 값을 조합해 계산한 경우 "계산값"이라고 표시했다. Dynamixel Protocol 2.0 의 패킷 형식처럼 저장소 바깥의 표준(ROBOTIS 사양)에서 온 내용은 그 출처를 따로 밝혔다.</p>
`
  },
  {
    id: 'hardware',
    title: '2. 하드웨어 구성',
    html: `
<h3>2.1 메인 보드 변형</h3>
<p>런타임의 <code>robotd-params::Board</code> 열거형은 세 가지 전자 보드를 구분하며, <code>/etc/robot/robotd.toml</code> 의 <code>[board] version</code> 키로 선언한다. 업데이트 데몬은 이 값을 릴리스의 하드웨어 리비전 검사에 사용하므로, 잘못 선언하면 업데이트를 받지 못할 수 있다.</p>
<table class="t">
<thead><tr><th>라벨</th><th>구성</th><th>주변 장치</th></tr></thead>
<tbody>
<tr><td><code>zero3</code> (기본값)</td><td><b>Radxa Zero 3W</b> + 프로토타입 HAT</td><td>AIC8800 무선 칩, TLV320AIC3104 오디오 코덱, IMX219 카메라(Pi Cam v2). 얼굴 LED 없음. 머리 IMU 는 HAT 의 BMI088.</td></tr>
<tr><td><code>beta</code></td><td>커스텀 보드 1차 스핀: Seeed 의 RK3566 메인 보드</td><td>첫 얼굴 보드(PCA9535 I/O 확장기로 얼굴 LED 12개 스위칭), ST25R100 NFC(SPI), ToF 는 SPI 연결, 얼굴 보드의 LSM6DSV16X 머리 IMU</td></tr>
<tr><td><code>face-board-v1</code></td><td>beta 메인 보드 + V1.0 얼굴 보드</td><td>확장기 대신 Awinic LED 드라이버 두 개(AW21009, AW2023)와 버튼</td></tr>
</tbody>
</table>
<p>세 보드 모두 <b>Rockchip RK3566</b>(Cortex-A55 쿼드코어, aarch64) 이므로 하나의 aarch64 빌드가 모든 보드에서 돈다. 현재 타깃 OS 는 Armbian 26.2.x 이다. RK3566 에는 0.8 TOPS INT8 NPU 가 있어 작은 객체 검출기(<code>duck_detector</code>, <code>person_detector</code>, RKNN 모델)를 돌린다.</p>
<div class="note"><b>열 제한.</b> 설계 문서는 Radxa Zero 3 가 95 °C 에 도달하면 열 거버너가 CPU 를 1800 MHz 중 <b>408 MHz</b>로 묶는다고 기록한다. 보행 정책이 튜닝된 CPU 성능의 4분의 1 미만이며, 그래서 <code>robotd</code> 는 매초 SoC 온도와 함께 <code>scaling_max_freq</code> 대 <code>cpuinfo_max_freq</code>, cpufreq 냉각 장치 상태를 함께 보고한다. 50 Hz 라는 제어 주기 자체도 원래 Raspberry Pi Zero 2W 에서 정해진 값으로, Radxa 에서 다시 도출된 적은 없다고 문서는 적고 있다(MJCF 에도 <code>pcb__raspberry_pi_zero_2_w</code> 메시가 남아 있다).</div>

<h3>2.2 서보 15개: Dynamixel XL330-M288-T</h3>
<p>관절은 모두 ROBOTIS <b>Dynamixel XL330-M288-T</b> 서보로 구동된다. 정책이 다루는 관절은 14개(다리 5×2, 목·머리 4)이고, 15번째 서보가 부리(mouth)를 연다. 생산형 로봇은 가장 부하가 큰 <b>5개 관절</b>(좌/우 <code>hip_pitch</code>, 좌/우 <code>knee</code>, <code>neck_pitch</code>)에 <b>메탈 기어</b> 버전을 쓰고, 나머지 10개(입 포함)는 <b>플라스틱 기어</b>다. 메탈 기어 서보는 ROBOTIS 의 V4 펌웨어를 써서 위치 제어 모드에서도 공급 전류 제한(1 A)을 강제한다.</p>
<p>아래 표의 ID 는 <code>duck_ipc_proto::JOINT_IDS</code>, 기본 자세는 <code>duck_control::model::DEFAULT_POSITION</code>(학습의 <code>HOME_FRAME</code> 과 반드시 같아야 함), 가동 범위는 학습 MJCF <code>robot_walk.xml</code> 의 <code>range</code> 속성, 휴식 자세는 <code>REST_POSITION</code> 이다.</p>
<table class="t">
<thead><tr><th>#</th><th>관절</th><th>ID</th><th>기어</th><th>기본 자세 rad (°)</th><th>MJCF 범위 (°)</th><th>REST rad</th></tr></thead>
<tbody>
<tr><td>0</td><td>left_hip_yaw</td><td>20</td><td>플라스틱</td><td>0.0 (0)</td><td>−25 … +30</td><td>0.3129</td></tr>
<tr><td>1</td><td>left_hip_roll</td><td>21</td><td>플라스틱</td><td>−0.0873 (−5.0)</td><td>−22 … +22</td><td>0.4050</td></tr>
<tr><td>2</td><td>left_hip_pitch</td><td>22</td><td><b>메탈</b></td><td>−0.4579 (−26.24)</td><td>−90 … +90</td><td>−0.2338</td></tr>
<tr><td>3</td><td>left_knee</td><td>23</td><td><b>메탈</b></td><td>−0.0049 (−0.28)</td><td>−90 … +90</td><td>1.5493</td></tr>
<tr><td>4</td><td>left_ankle</td><td>24</td><td>플라스틱</td><td>0.4530 (25.95)</td><td>−90 … +90</td><td>0.5522</td></tr>
<tr><td>5</td><td>neck_pitch</td><td>30</td><td><b>메탈</b></td><td>0.3491 (20.0)</td><td>−90 … +60</td><td>0.9572</td></tr>
<tr><td>6</td><td>head_pitch</td><td>31</td><td>플라스틱</td><td>0.3491 (20.0)</td><td>−90 … +90</td><td>1.4787</td></tr>
<tr><td>7</td><td>head_yaw</td><td>32</td><td>플라스틱</td><td>0.0 (0)</td><td>−170 … +170</td><td>−0.0129</td></tr>
<tr><td>8</td><td>head_roll</td><td>33</td><td>플라스틱</td><td>0.0 (0)</td><td>−25 … +25</td><td>−0.0522</td></tr>
<tr><td>9</td><td>mouth</td><td>34</td><td>플라스틱</td><td>0.0 (0)</td><td>보행 MJCF 에 없음 · 명령 −5 … +30</td><td>−0.0121</td></tr>
<tr><td>10</td><td>right_hip_yaw</td><td>10</td><td>플라스틱</td><td>0.0 (0)</td><td>−30 … +25</td><td>0.0353</td></tr>
<tr><td>11</td><td>right_hip_roll</td><td>11</td><td>플라스틱</td><td>0.0873 (5.0)</td><td>−22 … +22</td><td>−0.5660</td></tr>
<tr><td>12</td><td>right_hip_pitch</td><td>12</td><td><b>메탈</b></td><td>0.4579 (26.24)</td><td>−90 … +90</td><td>0.2853</td></tr>
<tr><td>13</td><td>right_knee</td><td>13</td><td><b>메탈</b></td><td>0.0049 (0.28)</td><td>−90 … +90</td><td>−1.4696</td></tr>
<tr><td>14</td><td>right_ankle</td><td>14</td><td>플라스틱</td><td>−0.4530 (−25.95)</td><td>−90 … +90</td><td>−0.4096</td></tr>
</tbody>
</table>
<p>표의 인덱스는 와이어 프로토콜(<code>JOINT_NAMES</code>)의 순서이고, 입이 인덱스 9 에 끼어 있다. 학습 쪽의 14관절 순서는 이 중 입을 뺀 것으로, 0–4 왼다리, 5–8 목·머리, 9–13 오른다리다. 런타임은 <code>const</code> 단언으로 두 테이블의 길이와 순서가 어긋나지 않음을 컴파일 시점에 보장한다.</p>
<p>기본 자세는 학습 저장소에서 "STAND2"라고 부르는 자세다. 이전 HOME 에 비해 몸통이 발 위로 약 5 mm 앞으로 옮겨져 무게중심이 발목 축 위에 오도록 했으며, 다리 피치 사슬이 앞으로 기울어졌다(hip_pitch 30°→26.24°, ankle 30°→25.95°, knee 0°→0.28°). 엉덩이 roll 은 좌우 5° 안쪽으로 모아 발바닥이 평평하게 닿게 한다.</p>
<h4>서보 관련 고정 수치</h4>
<ul>
<li>엔코더 분해능 <b>4096 counts/rev</b>, 위치 변환 <code>rad = 2π·count/4096 − π</code>. 따라서 액추에이터 자체의 이동 범위는 −π … +π(한 바퀴)이며 <code>safety</code> 의 범위 클램프가 바로 이 값이다.</li>
<li>속도 단위 <b>0.229 rev/min per count</b>, 즉 <code>rad/s = count × 0.229 × 2π/60</code> (≈ 0.02398 rad/s per count, 계산값).</li>
<li>무릎 두 개(ID 13, 23)는 EEPROM <code>homing_offset = −512</code> counts(= −45°, 계산값)를 갖는다. 모든 자세와 정책이 이 오프셋을 전제한다.</li>
<li>서보 정격 전압 <b>3.7–6.0 V</b>, 기본 <code>Max Voltage Limit</code> 7.0 V(런타임이 쓰지 않음), 공장 PWM Limit 885, 공장 Current Limit 1750 mA → microDuck 은 1000 mA 로 설정.</li>
<li>새 서보는 공장 출하 시 ID 1, 57 600 baud 로 응답한다. 런타임은 15개 중 정확히 하나가 없으면 ID 1 을 찾아 자동으로 ID·보레이트를 써 넣고 재부팅한다(3장).</li>
<li>Fast Sync Read(0x8A)를 쓰려면 XL330 펌웨어 <b>v46 이상</b>이 필요하다.</li>
</ul>

<h3>2.3 IMU: imu_to_dxl v2 보드 (LSM6DSV16X)</h3>
<p>몸통 IMU 는 별도의 I²C 센서가 아니라 <b>Dynamixel 버스에 붙은 장치</b>다. <code>imu_to_dxl</code> v2 보드가 ID <b>200</b> 으로 버스에 참여하며, ST <b>LSM6DSV16X</b> 의 온칩 센서 퓨전(SFLP)이 계산한 game-rotation 쿼터니언과 자이로 값을 서보와 <b>같은 주소(124)의 레지스터 블록</b>으로 제공한다. 그래서 IMU 는 서보와 같은 한 번의 sync read 로 읽히고, 호스트에서 별도의 필터를 돌릴 필요가 없다(칩이 자이로 바이어스도 스스로 추정한다).</p>
<table class="t">
<thead><tr><th>바이트</th><th>내용</th><th>변환</th></tr></thead>
<tbody>
<tr><td>0..6</td><td>자이로 x/y/z, <code>i16</code> 리틀엔디언 raw</td><td>±500 dps 범위, 17.5 mdps/LSB → <code>rad/s = raw × 0.0175 × π/180</code></td></tr>
<tr><td>6..12</td><td>SFLP 쿼터니언 x/y/z, IEEE 754 half-precision</td><td><code>w = √(1 − x² − y² − z²)</code></td></tr>
</tbody>
</table>
<p>보드의 전체 진단 블록은 20바이트(가속도 raw, 샘플 카운터, 상태 플래그 포함)이지만 제어 루프는 앞의 12바이트만 읽어 서보 블록과 길이를 맞춘다. 디코더(<code>SflpDecoder</code>)의 동작은 다음과 같다.</p>
<ul>
<li><b>장착 회전 보정</b>: <code>zero3</code> 로봇은 보드가 Y축으로 +90° 회전되어 장착되어 있어 trunk = [+raw_z, +raw_y, −raw_x] 이다(<code>DEFAULT_MOUNT = (1/√2, 0, 1/√2, 0)</code>). <code>beta</code> 는 보드가 평평하게 누워 있어 항등 회전이다.</li>
<li>쿼터니언 바이트가 모두 0 이면 SFLP 가 아직 테이블을 쓰지 않은 것이므로 마지막 유효값을 유지한다. 노름 제곱이 1.02 를 넘는 값은 버린다.</li>
<li>유효 쿼터니언이 <b>25개</b>(100 Hz 기준 약 0.25 초) 쌓여야 <code>ready()</code> 가 참이 된다.</li>
<li>투영 중력은 <code>g_body = q⁻¹ · (0, 0, −1) · q</code> 로 계산하며 똑바로 선 상태에서 [0, 0, −1] 이다.</li>
<li>자이로와 투영 중력 각각에 <b>3샘플 중앙값 필터</b>를 성분별로 적용해 단발성 스파이크를 제거한다(평균과 달리 지연이 거의 없다).</li>
<li>같은 블록이 연속으로 돌아오면 "stale" 로 세고, 25회(50 Hz 에서 0.5 초) 연속이면 저널에 경고한다.</li>
</ul>
<p>학습 쪽은 IMU 장착 오차를 최대 6° 의 무작위 축 회전으로 랜덤화하는데, 이는 0 중심이라 오차 크기에 대한 내성만 길러 준다. 실제 보드의 체계적인 약 5° 피치 오프셋은 런타임에서 보정한다(<code>imu-pitch-offset</code>).</p>
<p>머리에도 IMU 가 있다. <code>zero3</code> 는 HAT 의 BMI088(MJCF 의 <code>head_imu</code> 사이트), beta 는 얼굴 보드의 LSM6DSV16X 를 쓰며, 이는 패드 IMU 로 머리를 조종하는 등의 부가 기능에 쓰인다.</p>

<h3>2.4 ToF 깊이 센서: VL53L5CX / VL53L8CX</h3>
<p>머리에는 ST 의 VL53L5CX 또는 VL53L8CX 다중 영역 ToF 센서가 있어 <b>8×8 깊이 행렬</b>을 만든다. 전담 데몬 <code>tofd</code> 가 HAT 의 I²C 버스(beta 는 SPI)로 센서를 열고 <code>/run/tofd/tof.sock</code> 에 프레임을 게시한다. 센서 기동 시 약 90 KB 의 펌웨어를 I²C 로 올려야 해 수 초가 걸리며, 이 버스는 오디오 코덱과 공유된다. 센서 축 규약은 +x 광축 앞, +y 왼쪽, +z 위이고, MJCF 의 <code>tof</code> 사이트가 실제 위치(카메라에서 약 2 cm 옆)를 나타낸다. 공식 시뮬레이션의 ToF 모델은 8×8 영역, 45° 정사각 시야, 4 m 범위로 설정되어 있다. 테레민(theremin) 모드는 0.10–0.70 m 거리를 음높이로 바꾼다.</p>

<h3>2.5 카메라, 오디오, NFC</h3>
<ul>
<li><b>카메라</b>: <code>zero3</code> 는 IMX219(Raspberry Pi Camera v2) 를 device-tree overlay 로 붙인다. <code>mediad</code> 가 하드웨어 인코더로 H.264 를 만들어 WebRTC 로 송출하고, 레이저 점 추적·공 추적·오리/사람 검출 같은 인지 기능의 프레임 소스가 된다. 카메라 포즈는 MJCF 의 <code>head_camera</code> 사이트에서 머리 FK 로 계산한다.</li>
<li><b>오디오</b>: TLV320AIC3104 코덱(ALSA 장치 <code>plughw:aic3104</code>), 스피커와 마이크. 목소리는 로봇 시리얼에서 생성되는 개성 파라미터로 합성되어, 같은 이미지를 깐 로봇이라도 서로 다른 소리를 낸다.</li>
<li><b>NFC</b>: beta 보드는 ST <b>ST25R100</b> 을 <code>/dev/spidev1.0</code> 로 연결하고 두 개의 단일 종단 안테나를 쓴다. 다른 구성은 USB 시리얼의 NXP CLRC663 리더를 쓴다. Type 2(NTAG)와 Type 5(ISO 15693) 태그를 읽으며, 태그를 머리에 대면 게임패드 페어링이나 walk/roller/laser/soccer 모드 전환을 할 수 있다. <code>nfcd</code> 는 IRQ 대신 초당 5회 상태 레지스터를 폴링한다.</li>
</ul>

<h3>2.6 배터리: NP-F550, 2S</h3>
<p>전원은 카메라용 규격인 <b>NP-F550 리튬 이온 2S 팩</b>이다. 런타임은 <b>8.2 V 를 완충(부하 상태), 6.6 V 를 방전 완료</b>로 정의하고 그 사이를 선형으로 0–100 % 에 대응시킨다(<code>battery_percent</code>; 7.4 V 가 50 %). 별도의 연료계(fuel gauge)는 없고, 측정값은 서보들이 보고하는 자기 공급 전압이므로 부하가 걸리면 처지고 쉬면 회복된다. 자세한 전기적 구조는 3장에서 다룬다.</p>

<h3>2.7 LED</h3>
<p>beta 와 face-board-v1 의 얼굴에는 LED 가 있으며 device tree 가 <code>face:&lt;위치&gt;:&lt;색&gt;</code> 이름으로 <code>/sys/class/leds</code> 아래에 노출한다(Zero 3W 에는 없음). <code>robotd</code> 가 소유하는 LED 는 셋이다.</p>
<table class="t">
<thead><tr><th>LED</th><th>sysfs</th><th>표시</th></tr></thead>
<tbody>
<tr><td>상태</td><td><code>gr2:{green,red}</code></td><td><code>robot.health</code>: 초록 = 정상, 초록 깜빡임 = 첫 틱 전, 빨강 깜빡임 = degraded(서보 전원 없음, 서보 빠짐), 빨강 = unhealthy</td></tr>
<tr><td>배터리 게이지</td><td><code>gr1:{green,red}</code>, <code>green2</code>, <code>green1</code></td><td>70 % 초과 초록 3개, 40 % 초과 2개, 15 % 초과 1개, 그 이하 <code>gr1</code> 빨강, 5 % 이하 빨강 깜빡임. 단계마다 3 % 히스테리시스. 첫 측정 전에는 꺼짐.</td></tr>
<tr><td>손전등</td><td>-</td><td><code>robot.flashlight</code> 요청</td></tr>
</tbody>
</table>
<p>LED 는 I²C 확장기 뒤에 있으므로 제어 루프가 아닌 별도 태스크가 초당 한 번(손전등은 즉시) 갱신한다. 각 LED 에는 쓰는 주체가 하나뿐이라는 원칙이 적용된다.</p>
`
  },
  {
    id: 'electrical',
    title: '3. 전기·회로 구조',
    html: `
<h3>3.1 전체 배선 개요</h3>
<p>microDuck 의 전기 구조는 의도적으로 단순하다. <b>버스는 하나, 포트도 하나</b>다. 15개 서보와 IMU 보드(<code>imu_to_dxl</code>, ID 200)가 모두 하나의 UART 를 공유하며, 두 번째 버스나 별도 센서 포트는 없다. 서보 전원은 배터리에서 직접 공급된다. 아래 그림은 런타임 설계 문서(<code>robotd-design.md</code> §1.1)의 버스 도식을 전원 경로와 함께 다시 그린 것이다.</p>

<svg viewBox="0 0 760 380" width="100%" xmlns="http://www.w3.org/2000/svg" font-size="12" font-family="sans-serif">
  <defs>
    <marker id="arrE" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker>
  </defs>
  <rect x="20" y="20" width="150" height="70" rx="8" fill="none" stroke="currentColor"/>
  <text x="95" y="45" text-anchor="middle" fill="currentColor" font-weight="bold">NP-F550 2S</text>
  <text x="95" y="63" text-anchor="middle" fill="currentColor">6.6 V(빈) … 8.2 V(완충)</text>
  <text x="95" y="80" text-anchor="middle" fill="currentColor" font-size="10">연료계 없음</text>
  <rect x="20" y="250" width="150" height="100" rx="8" fill="none" stroke="currentColor"/>
  <text x="95" y="275" text-anchor="middle" fill="currentColor" font-weight="bold">RK3566 보드</text>
  <text x="95" y="293" text-anchor="middle" fill="currentColor">Radxa Zero 3W / beta</text>
  <text x="95" y="311" text-anchor="middle" fill="currentColor">UART2 = /dev/ttyS2</text>
  <text x="95" y="329" text-anchor="middle" fill="currentColor">1 Mbps, 8N1</text>
  <line x1="170" y1="45" x2="720" y2="45" stroke="var(--accent)" stroke-width="3"/>
  <text x="440" y="37" text-anchor="middle" fill="var(--accent)">서보 전원 레일 = 배터리 전압 (레귤레이터 없음)</text>
  <line x1="170" y1="75" x2="720" y2="75" stroke="currentColor" stroke-width="2"/>
  <text x="440" y="90" text-anchor="middle" fill="currentColor" font-size="11">GND</text>
  <line x1="95" y1="90" x2="95" y2="250" stroke="currentColor" stroke-dasharray="5 4"/>
  <text x="102" y="175" fill="currentColor" font-size="10">보드 전원 경로</text>
  <text x="102" y="189" fill="currentColor" font-size="10">(소스에 미기재)</text>
  <line x1="170" y1="300" x2="720" y2="300" stroke="currentColor" stroke-width="2"/>
  <text x="440" y="320" text-anchor="middle" fill="currentColor">DATA (TTL 반이중 단일선) · Dynamixel Protocol 2.0</text>
  <g>
    <rect x="200" y="140" width="100" height="90" rx="6" fill="none" stroke="var(--accent)"/>
    <text x="250" y="160" text-anchor="middle" fill="currentColor" font-weight="bold">imu_to_dxl v2</text>
    <text x="250" y="178" text-anchor="middle" fill="currentColor">ID 200</text>
    <text x="250" y="196" text-anchor="middle" fill="currentColor">LSM6DSV16X</text>
    <text x="250" y="214" text-anchor="middle" fill="currentColor" font-size="10">블록 맨 앞</text>
    <line x1="250" y1="140" x2="250" y2="75" stroke="currentColor"/>
    <line x1="250" y1="230" x2="250" y2="300" stroke="currentColor"/>
  </g>
  <g>
    <rect x="320" y="140" width="120" height="90" rx="6" fill="none" stroke="currentColor"/>
    <text x="380" y="160" text-anchor="middle" fill="currentColor" font-weight="bold">왼다리</text>
    <text x="380" y="178" text-anchor="middle" fill="currentColor">ID 20–24</text>
    <text x="380" y="196" text-anchor="middle" fill="currentColor">XL330 ×5</text>
    <text x="380" y="214" text-anchor="middle" fill="currentColor" font-size="10">22,23 메탈</text>
    <line x1="380" y1="140" x2="380" y2="45" stroke="var(--accent)"/>
    <line x1="380" y1="230" x2="380" y2="300" stroke="currentColor"/>
  </g>
  <g>
    <rect x="460" y="140" width="120" height="90" rx="6" fill="none" stroke="currentColor"/>
    <text x="520" y="160" text-anchor="middle" fill="currentColor" font-weight="bold">목·머리·입</text>
    <text x="520" y="178" text-anchor="middle" fill="currentColor">ID 30–34</text>
    <text x="520" y="196" text-anchor="middle" fill="currentColor">XL330 ×5</text>
    <text x="520" y="214" text-anchor="middle" fill="currentColor" font-size="10">30 메탈</text>
    <line x1="520" y1="140" x2="520" y2="45" stroke="var(--accent)"/>
    <line x1="520" y1="230" x2="520" y2="300" stroke="currentColor"/>
  </g>
  <g>
    <rect x="600" y="140" width="120" height="90" rx="6" fill="none" stroke="currentColor"/>
    <text x="660" y="160" text-anchor="middle" fill="currentColor" font-weight="bold">오른다리</text>
    <text x="660" y="178" text-anchor="middle" fill="currentColor">ID 10–14</text>
    <text x="660" y="196" text-anchor="middle" fill="currentColor">XL330 ×5</text>
    <text x="660" y="214" text-anchor="middle" fill="currentColor" font-size="10">12,13 메탈</text>
    <line x1="660" y1="140" x2="660" y2="45" stroke="var(--accent)"/>
    <line x1="660" y1="230" x2="660" y2="300" stroke="currentColor"/>
  </g>
  <line x1="170" y1="300" x2="200" y2="300" stroke="currentColor" marker-end="url(#arrE)"/>
</svg>

<h3>3.2 전원 경로: 배터리가 곧 서보 레일</h3>
<p>설계 문서는 "레일이 곧 팩"이라고 분명히 적는다. 서보는 <b>레귤레이트된 5 V 가 아니라 2S 배터리 전압을 그대로</b> 받는다. 그 결과 정격이 3.7–6.0 V 인 서보가 6.6–8.2 V 범위에서 동작한다. 이것이 가능하도록 런타임은 두 가지를 한다.</p>
<ol>
<li>서보의 <code>Max Voltage Limit</code>(기본 7.0 V)를 <b>건드리지 않는다</b>. 완충된 2S 팩은 이 값을 넘는다.</li>
<li>EEPROM <code>shutdown</code> 레지스터를 <b>52</b>(<code>0b110100</code>)로 강제한다. 비트 5 = 과부하, 비트 4 = 전기적 충격, 비트 2 = 과열 오류에서는 토크를 끊지만, 공장값 53 에 켜져 있던 <b>비트 0(입력 전압 오류)은 끈다</b>. 이 비트가 켜져 있으면 공급 전압이 Max Voltage Limit 을 넘을 때 토크가 꺼진다. 런타임 테스트(<code>the_shutdown_mask_clears_the_input_voltage_bit</code>)가 이 조합을 고정한다.</li>
</ol>
<p>벤치 전원 5 V 로 서보를 돌리면 6.6 V 미만이므로 배터리 표시가 0 % 가 되는데, 문서는 이것을 결함이 아니라 "정의대로 동작하는 매핑"이라고 설명한다. 레귤레이터를 넣으면 다른 로봇이 되며 이 상수들도 함께 바뀌어야 한다. 보드(SoC) 쪽 전원 변환 회로는 공개된 소스에 기술되어 있지 않다.</p>

<h4>배터리 전압에 따른 Goal PWM 제한 (선택)</h4>
<p>배터리 전압이 모터에 그대로 걸리므로, 완충 상태에서는 같은 듀티라도 모터가 더 센 전압을 받는다. <code>bus.battery_voltage_based_pwm_limit</code> 를 켜면(기본 꺼짐) 10 초마다 모든 서보의 RAM 레지스터 Goal PWM(주소 100)을 다음 값으로 쓴다.</p>
<div class="formula">goal_pwm = round( min(1, 6.0 V / V_batt_EMA) × 885 )</div>
<p>8.2 V 에서 648(73 %), 6.2 V 에서 856(97 %), 6 V 이하에서 885(100 %) 이다. EEPROM 의 PWM Limit(주소 36)이 아니라 Goal PWM 을 쓰는 이유는 PWM Limit 이 부팅 때만 Goal PWM 으로 복사되기 때문이다. 꺼져 있을 때는 시작 시 885 를 한 번 써서 이전 실행의 제한이 남지 않게 한다.</p>

<h3>3.3 전압 측정과 배터리 %</h3>
<ul>
<li>전압은 각 서보의 <code>present_input_voltage</code>(주소 144, <code>u16</code>, <b>0.1 V/count</b>)를 읽어 <b>15개 평균</b>을 낸다. 모두 같은 팩에 물려 있으므로 하나만 읽는 것은 같은 측정에 잡음만 더한 것이다. 0 을 응답한 장치는 평균에서 뺀다.</li>
<li>온도는 <code>present_temperature</code>(주소 146, <code>u8</code>, °C)를 읽되 평균하지 않고, 가장 뜨거운 관절을 <b>이름과 함께</b> 보고한다(스쿼트 중인 무릎은 입보다 훨씬 뜨겁다).</li>
<li>두 값은 연속한 3바이트(144–146)이므로 <b>초당 한 번</b> 하나의 sync read(약 1 ms)로 함께 읽는다. 매 틱 읽는 블록(124–136)과 사이에 12바이트의 궤적 레지스터가 있어 한 번에 읽으면 서보당 22바이트가 되기 때문이다.</li>
<li>배터리 % = clamp((V − 6.6) / (8.2 − 6.6), 0, 1) × 100. 값은 <code>robot.state</code> 와 <code>robot.health</code> 에 볼트와 퍼센트가 함께 실려 나간다(클라이언트마다 다른 상수로 다시 계산하지 않도록).</li>
<li>전압은 약 10 초에 걸쳐 움직이는 EMA 로 평활한다. <code>safety.battery_empty_shutdown</code>(기본 켜짐)은 EMA 가 6.6 V 에 도달하면 로봇을 앉히고 보드 전원을 끈다. EMA 가 느려 순간적인 부하 처짐으로는 발동하지 않는다.</li>
<li>전압 적응(<code>policy.voltage_adapt</code>, 기본 켜짐): 서보의 실효 강성은 공급 전압에 비례하므로 행동 스케일에 <code>nominal_voltage / clamp(V_EMA, 6.0, 9.5)</code> 를 곱한다(<code>nominal_voltage = 7.4</code>). 6장 참고.</li>
</ul>

<h3>3.4 Dynamixel 버스: 물리 계층</h3>
<table class="t">
<thead><tr><th>항목</th><th>값</th><th>출처/비고</th></tr></thead>
<tbody>
<tr><td>포트</td><td><code>/dev/ttyS2</code> (RK3566 UART2)</td><td><code>[bus] port</code>. Armbian 이 기본으로 UART2 에 띄우는 <code>serial-getty@ttyS2</code> 를 설치 스크립트가 mask 한다(agetty 가 포트를 잡으면 모든 서보가 안 보인다).</td></tr>
<tr><td>속도</td><td><b>1 Mbps</b> (EEPROM <code>baud_rate = 3</code>)</td><td><code>model::BAUD_RATE = 1_000_000</code></td></tr>
<tr><td>물리층</td><td>TTL 반이중 단일 데이터선</td><td>XL330 의 TTL 인터페이스(ROBOTIS 사양). 송수신 방향 전환 회로는 HAT/보드 측이며 소스에 기술되지 않음.</td></tr>
<tr><td>장치 수</td><td>16 (IMU 1 + 서보 15)</td><td>ID 200, 20–24, 30–34, 10–14</td></tr>
<tr><td>프로토콜</td><td>Dynamixel Protocol 2.0</td><td><code>rustypot</code> 크레이트의 <code>Xl330Controller</code></td></tr>
<tr><td>배타 사용</td><td><code>TIOCEXCL</code> + 소켓별 advisory lock</td><td>root 로 도는 데몬은 TIOCEXCL 로 막히지 않으므로 <code>&lt;socket&gt;.lock</code> 파일 잠금을 함께 쓴다.</td></tr>
<tr><td>읽기 타임아웃</td><td>30 ms</td><td>빠진 장치가 루프를 무한정 세우지 않도록</td></tr>
</tbody>
</table>
<p>1 Mbps, 8N1 프레이밍이면 한 바이트(시작 비트 + 8 데이터 비트 + 정지 비트)에 10 µs 가 걸린다. 아래 타이밍 계산은 모두 이 값을 쓴다.</p>

<h3>3.5 Protocol 2.0 패킷 구조</h3>
<p>패킷 형식 자체는 런타임 저장소가 아니라 ROBOTIS 의 Protocol 2.0 사양에서 온다(런타임은 <code>rustypot</code> 가 이를 구현한다). 이 시뮬레이터의 패킷 모니터는 이 형식과 실제 CRC 로 바이트를 생성한다.</p>
<table class="t">
<thead><tr><th>필드</th><th>바이트</th><th>설명</th></tr></thead>
<tbody>
<tr><td>Header</td><td><code>FF FF FD</code></td><td>패킷 시작</td></tr>
<tr><td>Reserved</td><td><code>00</code></td><td>예약</td></tr>
<tr><td>Packet ID</td><td>1</td><td>대상 장치 ID. <code>FE</code> = 브로드캐스트</td></tr>
<tr><td>Length</td><td>2 (L, H)</td><td>Instruction 부터 CRC 까지의 바이트 수 = 파라미터 수 + 3</td></tr>
<tr><td>Instruction</td><td>1</td><td>명령 코드. 상태(응답) 패킷은 <code>55</code></td></tr>
<tr><td>(Error)</td><td>1</td><td>상태 패킷에만 있음</td></tr>
<tr><td>Parameters</td><td>N</td><td>주소·길이·데이터, 모두 리틀엔디언</td></tr>
<tr><td>CRC</td><td>2 (L, H)</td><td>Header 부터 마지막 파라미터까지의 CRC-16</td></tr>
</tbody>
</table>
<p><b>CRC-16</b>: 다항식 <b>0x8005</b>(x¹⁶ + x¹⁵ + x² + 1), 초기값 0, 비반사(MSB 우선), 최종 XOR 없음. 바이트 하나마다 <code>crc ^= byte &lt;&lt; 8</code> 후 8번 "최상위 비트가 1 이면 왼쪽 시프트 후 0x8005 XOR, 아니면 왼쪽 시프트"를 반복한다. 검증용 예: ID 1 에 대한 Ping 은 <code>FF FF FD 00 01 03 00 01 19 4E</code> 이다(CRC = 0x4E19). 또한 페이로드 안에 <code>FF FF FD</code> 가 나타나면 뒤에 <code>FD</code> 를 하나 더 넣는 바이트 스터핑 규칙이 있다.</p>
<p>이 로봇에서 쓰는 명령 코드: Ping <code>01</code>, Read <code>02</code>, Write <code>03</code>, Reboot <code>08</code>, Sync Read <code>82</code>, Sync Write <code>83</code>, <b>Fast Sync Read <code>8A</code></b>(코드값은 런타임 소스에도 명시).</p>

<h4>매 틱 쓰기: Sync Write Goal Position</h4>
<p>XL330 제어표에서 Goal Position 은 <b>주소 116, 4바이트</b>다(ROBOTIS 제어표). 브로드캐스트 Sync Write 의 파라미터는 <code>[시작 주소 2B][데이터 길이 2B]</code> 뒤에 장치마다 <code>[ID][값 4B]</code> 를 붙인다. 예를 들어 ID 20 하나에 2048 을 쓰는 패킷은 다음과 같다.</p>
<pre><code>FF FF FD 00  FE  0C 00  83  74 00  04 00  14  00 08 00 00  64 A5
header       ID  len    inst addr  len   ID  goal=2048    CRC</code></pre>
<p>15개 서보 전체라면 4 + 1 + 2 + 1 + 4 + 15×5 + 2 = <b>89바이트</b>, 즉 약 0.89 ms 다(계산값). 런타임 문서는 16개 기준 94바이트, 940 µs 로 계산하며 "버스 시간의 제약이 아니다"라고 결론짓는다. 목표 각도 θ[rad] 는 <code>count = round((θ + π) × 4096 / 2π)</code> 로 변환된다.</p>

<h4>매 틱 읽기: Fast Sync Read (0x8A), 주소 124, 12바이트</h4>
<p>틱마다 읽는 블록은 <b>주소 124 부터 12바이트</b>다. 서보에서는 다음 네 레지스터가 연속으로 놓여 있고, IMU 보드도 같은 주소에서 자이로 + 쿼터니언 12바이트를 돌려준다.</p>
<table class="t">
<thead><tr><th>오프셋</th><th>주소</th><th>레지스터</th><th>형식</th><th>런타임 변환</th></tr></thead>
<tbody>
<tr><td>0..2</td><td>124</td><td>present_pwm</td><td>i16</td><td>사용 안 함</td></tr>
<tr><td>2..4</td><td>126</td><td>present_current</td><td>i16</td><td><code>|raw|</code> mA</td></tr>
<tr><td>4..8</td><td>128</td><td>present_velocity</td><td>i32</td><td>raw × 0.229 × 2π/60 rad/s</td></tr>
<tr><td>8..12</td><td>132</td><td>present_position</td><td>i32</td><td>2π·raw/4096 − π rad</td></tr>
</tbody>
</table>
<p>요청 패킷은 일반 Sync Read 와 같고, 브로드캐스트 ID 에 <code>[주소 7C 00][길이 0C 00][ID 16개]</code> 를 싣는다. IMU 를 맨 앞에 둔 실제 요청은 30바이트다(계산값).</p>
<pre><code>FF FF FD 00 FE 17 00 8A 7C 00 0C 00 C8 14 15 16 17 18 1E 1F 20 21 22 0A 0B 0C 0D 0E 5F 95</code></pre>
<p>차이는 응답에 있다. 일반 Sync Read 는 장치마다 자기 헤더(10바이트 수준)를 가진 상태 패킷을 보내고, 각 장치가 응답하기 전에 버스 방향이 바뀐다(turnaround). Fast Sync Read 에서는 모든 장치가 <b>브로드캐스트 ID 로 된 하나의 상태 패킷</b>에 자기 블록을 이어 붙인다. 따라서 틱당 버스 방향 전환이 16번에서 1번으로 줄고 15개의 패킷 헤더가 사라진다. 블록이 하나의 패킷으로 오기 때문에 0x8A 를 구현하지 않은 장치는 응답하지 않고 읽기 전체가 타임아웃된다(그럴듯한 값이 일부만 오는 일은 없다). 그래서 <code>bus.fast_sync_read</code> 는 기본 켜짐이고, 오래된 펌웨어 로봇은 이 키를 한 번 끄면 된다. 장치마다 [오류 1B][ID 1B][데이터 12B][CRC 2B] 형태로 붙는다고 보면 응답은 약 8 + 16×16 = 264바이트, 약 2.6 ms 다(계산값, 정확한 형식은 ROBOTIS 사양 참조). 런타임 문서는 "17개 장치의 sync-read 가 약 422바이트, 4.2 ms" 로 더 보수적으로 추산하고 버스 사용률을 20 ms 틱의 약 4분의 1 로 본다.</p>
<p>어느 경우든 <code>rustypot</code> 의 sync read 는 <b>모든 ID 가 응답할 때까지 기다리며 하나라도 빠지면 트랜잭션 전체가 실패</b>한다. 호출자는 이전 샘플을 유지하고, 그 틱은 관측을 지어내지 않고 정책을 돌리지 않는다(6장의 <code>driving</code> 조건).</p>

<h3>3.6 레지스터 설정 (시작 시 검사·교정)</h3>
<p><code>robotd</code> 는 버스를 열 때 각 서보의 EEPROM 값을 읽어 기대값과 다르면 고쳐 쓴다(쓰기 후 20 ms 대기). 이 값들은 프로토타입에서 실제 하드웨어로 정해진 것이다.</p>
<table class="t">
<thead><tr><th>레지스터</th><th>값</th><th>이유</th></tr></thead>
<tbody>
<tr><td><code>return_delay_time</code></td><td><b>0</b></td><td>XL330 기본 250(2 µs 단위 → 500 µs)이면 16개 장치에 틱당 약 8 ms, 예산의 40 % 가 응답 지연으로 사라진다. 교체·초기화된 서보가 "이 로봇만 느린" 원인이 되는 것을 막는다.</td></tr>
<tr><td><code>baud_rate</code></td><td><b>3</b></td><td>1 Mbps. <code>BAUD_RATE</code> 상수와 일치해야 함</td></tr>
<tr><td><code>pwm_slope</code></td><td><b>255</b></td><td>프로토타입 값</td></tr>
<tr><td><code>shutdown</code></td><td><b>52</b></td><td>과부하·전기 충격·과열만 래치, 입력 전압 비트 해제 (3.2절)</td></tr>
<tr><td><code>homing_offset</code></td><td>무릎(13, 23) <b>−512</b>, 나머지 0</td><td>프로토타입의 플래싱 도구 값</td></tr>
<tr><td><code>current_limit</code></td><td><b>1000 mA</b> (공장 1750)</td><td>Goal Current 도 함께 씀. 위치 제어는 Goal Current 로 상한이 걸리며 Current Limit 은 부팅 때만 Goal Current 로 복사되기 때문</td></tr>
<tr><td>Impact guard (40–43, 56–59)</td><td>V3/V4 펌웨어만</td><td>아래 3.8절</td></tr>
</tbody>
</table>
<p>토크가 켜진 서보는 EEPROM 쓰기를 거부한다. 업데이트 중 서 있는 로봇에서 <code>robotd</code> 가 재시작되면 검사 결과만 알리고 쓰기는 다음 시작으로 미룬다(토크를 끊거나 루프를 멈추지 않는다).</p>
<p>RAM 레지스터로는 위치 P 게인(<code>policy.gain</code>, 기본 <b>200</b>)을 쓰고, <b>I 와 D 는 0</b> 으로 고정한다. 전원을 껐다 켜면 RAM 이 공장값으로 돌아가는데 공장 D 게인은 0 이 아니어서, 그대로 두면 같은 kP 에서도 로봇이 눈에 띄게 물렁해진다. 게인과 토크 설정은 관절마다 한 트랜잭션씩이므로 매 틱 호출하지 않는다.</p>
<p>그 밖의 주소: <code>hardware_error_status</code> 70, impact guard 상태 66, V4 의 Impact Guard Enable 67(RAM), 식별 블록 0–6(<code>model_number</code> ~ <code>firmware_version</code>, 시작 시 한 번).</p>

<h4>교체 서보 자동 채택</h4>
<p>새 XL330 은 ID 1, 57 600 baud 로 응답한다. <code>open_bus</code> 는 먼저 15개 ID 를 ping 하고, <b>정확히 하나</b>가 응답하지 않으면 ID 1 을 1 Mbps 에서, 이어 57 600 baud 로 포트를 다시 열어 찾는다. 찾으면 빠진 ID 와 버스 보레이트를 써 넣고, 1 Mbps 로 다시 열어 같은 레지스터 검사를 한 뒤 재부팅한다(재부팅 후 500 ms 대기). 재부팅은 플래시 후 남는 하드웨어 오류 경고를 지운다. 두 개 이상 빠지면 어느 자리인지 알 수 없으므로 건드리지 않는다.</p>

<h3>3.7 50 Hz 버스 타이밍 예산</h3>
<table class="t">
<thead><tr><th>트랜잭션</th><th>주기</th><th>크기/시간</th><th>비고</th></tr></thead>
<tbody>
<tr><td>Fast Sync Read (124, 12B × 16 장치)</td><td>매 틱</td><td>요청 30 B(0.3 ms) + 응답 약 264 B(약 2.6 ms) 계산값 · 문서 추산 422 B / 4.2 ms</td><td>IMU 블록이 첫 번째</td></tr>
<tr><td>Sync Write Goal Position (116, 4B × 15)</td><td>매 틱</td><td>89 B, 약 0.89 ms</td><td>값이 안 바뀌어도 항상 씀(서보가 목표를 잃는 모든 경우를 열거하지 않기 위해)</td></tr>
<tr><td>Slow read (144–146, 3B × 15)</td><td>1 초</td><td>약 1 ms</td><td>전압 + 온도</td></tr>
<tr><td>Impact guard 상태 (66)</td><td>구독자가 있을 때만</td><td>약 1 ms</td><td>쓰기 이후</td></tr>
<tr><td>Goal PWM sync write (100)</td><td>10 초 (옵션)</td><td>-</td><td>배터리 기반 PWM 제한</td></tr>
<tr><td>(가정) return delay 250 일 때 추가 지연</td><td>-</td><td>약 8 ms</td><td>그래서 0 으로 강제</td></tr>
</tbody>
</table>
<p>20 ms 틱 안에 읽기·정책 추론·쓰기가 모두 끝나야 한다. 루프는 tokio <code>interval</code> 에 <code>MissedTickBehavior::Skip</code> 을 써서 늦은 틱을 몰아서 실행하지 않고 원래 일정을 유지한다. 업데이트 건강 판정 기준은 <code>min_achieved_hz = 45.0</code>, <code>stall_periods = 25</code>, 연속 오류 <code>max_consecutive_errors = 10</code> 이다. 공식 MuJoCo 시뮬레이션에서도 데몬은 "50.0 of 50.0 Hz · 0 missed" 를 유지한다고 기록되어 있다.</p>

<h3>3.8 전류 제한과 V4 펌웨어</h3>
<p>XL330 공장 펌웨어는 <b>전류 기반 모드에서만</b> Current Limit 을 강제한다. microDuck 은 위치 제어 모드를 쓰므로, 메탈 기어 서보에는 ROBOTIS 의 커스텀 "impact guard" 펌웨어 <b>V4</b> 를 올려 위치 제어에서도 전류 제한을 걸었다. BAM 문서에 따르면 XL330 은 H-브리지의 <b>공급 측</b> 전류를 감지한다. 전력 평형에 의해 보고되는 전류는 <code>|duty| × I_phase</code> 이므로, 이를 한계 아래로 유지하는 것은 위상 전류 제한과 다르게 작동한다. 정지 상태에서도 허용 듀티가 0 으로 가지 않고 한계의 제곱근에 비례해 커진다. 수식은 4장 4.3절에 있다. BAM 은 이 한계를 "유효" 한계(식별값 1.0 A)로 다루며, 레지스터 값 1000 mA 와 정확히 같을 필요는 없다고 적는다.</p>
<p>Impact guard 펌웨어(<code>firmware_version</code> 3, 4)는 빠르게 무언가에 부딪힌 서보를 브레이크하고 부드럽게 붙잡아 기어 이빨을 보호한다. 런타임 기본값은 다음과 같지만 <b>기본적으로 꺼져 있다</b>(스트레스 테스트 로봇이 이 설정에서 훨씬 자주 넘어진 원인이 밝혀질 때까지, 2026-11-09).</p>
<table class="t">
<thead><tr><th>설정</th><th>기본(켤 때)</th><th>의미</th></tr></thead>
<tbody>
<tr><td><code>impact_guard_v_min</code></td><td>6 rad/s</td><td>목표를 향해 이 속도 이상으로 움직일 때만 충돌로 판정</td></tr>
<tr><td><code>impact_guard_decel</code></td><td>400 rad/s²</td><td>이 이상의 감속을 충돌로 판정</td></tr>
<tr><td><code>impact_guard_brake_ms</code></td><td>20 ms</td><td>H-브리지 브레이크 시간</td></tr>
<tr><td><code>impact_guard_i_hold_ma</code></td><td>32767 (= 홀드 없음)</td><td>브레이크 후 유지 전류</td></tr>
<tr><td><code>impact_guard_v_fast</code> / <code>pwm_fast</code></td><td>7 rad/s / 40 %</td><td>PWM 한계가 정지 시 100 % 에서 7 rad/s 에서 40 % 로 줄어듦</td></tr>
</tbody>
</table>
<p>ROBOTIS 공장값(V Min 1, 브레이크 50, 홀드 500 mA, 9 rad/s 에서 50 %)은 거의 매 걸음 브레이크를 걸고 홀드가 지지 다리를 무르게 해 로봇이 넘어졌다고 기록되어 있다.</p>
`
  },
  {
    id: 'servo-model',
    title: '4. 서보 모터 모델 (BAM M6)',
    html: `
<h3>4.1 왜 이상적인 PD 가 아닌가</h3>
<p>MuJoCo 의 기본 <code>&lt;position&gt;</code> 액추에이터는 <code>τ = kp(q* − q) − kv·q̇</code> 를 힘 범위로 자른 이상적인 PD 다. 실제 XL330 은 그렇게 동작하지 않는다. 펌웨어는 위치 오차에 비례하는 <b>PWM 듀티</b>를 만들고, 그 듀티가 배터리 전압을 잘라 모터 코일에 걸며, 모터는 역기전력과 코일 저항에 따라 토크를 낸다. 여기에 기어박스 마찰이 붙는데 이 마찰은 정지 근처에서 커지고(Stribeck), 부하 토크에 따라 커지며, 모터가 끌 때와 외부가 끌 때 다르다(방향성). BAM M6 는 이 모든 것을 담은 모델이며, microDuck 의 모든 학습 태스크와 CPU 리허설(<code>scripts/infer_policy.py</code>)이 이것을 쓴다. 이 시뮬레이터도 같은 모델을 관절마다 JavaScript 로 재구현한다.</p>

<svg viewBox="0 0 760 250" width="100%" xmlns="http://www.w3.org/2000/svg" font-size="12" font-family="sans-serif">
  <defs><marker id="arrB" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker></defs>
  <text x="10" y="64" fill="currentColor">q*(지연)</text>
  <line x1="62" y1="60" x2="96" y2="60" stroke="currentColor" marker-end="url(#arrB)"/>
  <rect x="98" y="30" width="130" height="60" rx="6" fill="none" stroke="currentColor"/>
  <text x="163" y="52" text-anchor="middle" fill="currentColor">펌웨어 P 루프</text>
  <text x="163" y="72" text-anchor="middle" fill="currentColor" font-size="11">d = kp·g_e·(q*−q)</text>
  <line x1="228" y1="60" x2="258" y2="60" stroke="currentColor" marker-end="url(#arrB)"/>
  <rect x="260" y="30" width="130" height="60" rx="6" fill="none" stroke="var(--accent)"/>
  <text x="325" y="52" text-anchor="middle" fill="currentColor">듀티 창 클램프</text>
  <text x="325" y="72" text-anchor="middle" fill="currentColor" font-size="11">전류 제한, ±max_pwm</text>
  <line x1="390" y1="60" x2="420" y2="60" stroke="currentColor" marker-end="url(#arrB)"/>
  <rect x="422" y="30" width="130" height="60" rx="6" fill="none" stroke="currentColor"/>
  <text x="487" y="52" text-anchor="middle" fill="currentColor">DC 모터</text>
  <text x="487" y="72" text-anchor="middle" fill="currentColor" font-size="11">τ = kt·V/R − kt²·q̇/R</text>
  <line x1="552" y1="60" x2="600" y2="60" stroke="currentColor" marker-end="url(#arrB)"/>
  <text x="560" y="52" fill="currentColor" font-size="11">ctrl</text>
  <rect x="602" y="30" width="140" height="160" rx="6" fill="none" stroke="currentColor"/>
  <text x="672" y="55" text-anchor="middle" fill="currentColor" font-weight="bold">MuJoCo</text>
  <text x="672" y="75" text-anchor="middle" fill="currentColor" font-size="11">motor 액추에이터</text>
  <text x="672" y="95" text-anchor="middle" fill="currentColor" font-size="11">dof_frictionloss</text>
  <text x="672" y="115" text-anchor="middle" fill="currentColor" font-size="11">dof_armature</text>
  <text x="672" y="135" text-anchor="middle" fill="currentColor" font-size="11">mj_step (5 ms)</text>
  <text x="672" y="165" text-anchor="middle" fill="currentColor" font-size="11">q, q̇, qfrc_*</text>
  <rect x="260" y="150" width="292" height="60" rx="6" fill="none" stroke="var(--accent)"/>
  <text x="406" y="172" text-anchor="middle" fill="currentColor">M6 마찰 예산 τ_fm</text>
  <text x="406" y="192" text-anchor="middle" fill="currentColor" font-size="11">기본 + Stribeck + 부하(모터/외부) + 2차 항</text>
  <line x1="602" y1="180" x2="554" y2="180" stroke="currentColor" marker-end="url(#arrB)"/>
  <line x1="406" y1="150" x2="406" y2="120" stroke="currentColor"/>
  <line x1="406" y1="120" x2="600" y2="105" stroke="currentColor" stroke-dasharray="4 3" marker-end="url(#arrB)"/>
  <rect x="98" y="150" width="130" height="60" rx="6" fill="none" stroke="currentColor"/>
  <text x="163" y="172" text-anchor="middle" fill="currentColor">배터리</text>
  <text x="163" y="192" text-anchor="middle" fill="currentColor" font-size="11">V = vin − k·Σ|τ_prev|</text>
  <line x1="228" y1="170" x2="300" y2="92" stroke="currentColor" stroke-dasharray="4 3" marker-end="url(#arrB)"/>
</svg>

<h3>4.2 펌웨어 위치 루프: 듀티 사이클</h3>
<p>XL330 의 펌웨어는 위치 오차에 P 게인을 곱해 PWM 듀티를 만든다. BAM 의 <code>XL330Actuator</code> 는 이를 다음과 같이 모델링한다.</p>
<div class="formula">duty_raw = kp_fw · error_gain · (q_target − q)
error_gain = (4096 / 2π) / (256 · 885) ≈ 0.0028774  [1/rad 당, kp 1 단위]</div>
<ul>
<li><b>4096</b>: 엔코더 counts/rev. (q_target − q) 를 엔코더 count 로 바꾼다.</li>
<li><b>256</b>: <code>XL330_KP_DIVISOR</code>. BAM 은 "경험적으로 관찰된 값(매뉴얼에는 128)"이라고 주석을 달았다.</li>
<li><b>885</b>: XL330 의 기본 PWM 한계(<code>XL330_PWM_LIMIT</code>). 듀티를 −1…1 로 정규화한다.</li>
<li><b>kp_fw = 200</b>: microDuck 이 보존한 펌웨어 강성(<code>robotd</code> 의 <code>policy.gain</code> 기본값과 같음). 비교로 mjlab_microban 은 125 를 쓴다. BAM 의 XL330 클래스 기본값은 400 이지만 학습 설정에서 200 으로 덮어쓴다.</li>
</ul>
<p>kp_fw = 200 이면 <code>kp·error_gain ≈ 0.5755 /rad</code> 이므로, 위치 오차 약 1.74 rad(≈ 99.6°)에서 듀티가 100 % 에 도달한다(계산값). 즉 정상 보행 범위의 오차에서는 서보가 거의 선형 영역에서 동작한다.</p>

<h3>4.3 듀티 창: 전류 제한</h3>
<p>계산된 듀티는 두 번 잘린다. 먼저 펌웨어 전류 제한이 허용하는 <b>듀티 창</b>, 그 다음 물리적인 <code>[−max_pwm, +max_pwm]</code>(XL330 은 <code>max_pwm = 1.0</code>). 마지막 클램프가 나중에 적용되므로, 역기전력이 커서 창이 물리 범위 바깥에 있으면 한계에 실제로 도달하지 못하는데 이는 실제 펌웨어와 같다.</p>
<h4>(a) 위상 전류 제한형 (일반 <code>VoltageControlledActuator</code>)</h4>
<p><code>max_current</code> 가 설정되면 모터 전류 <code>I = (d·vin − kt·q̇)/R</code> 가 ±I_max 안에 있도록 한다.</p>
<div class="formula">(kt·q̇ − R·I_max) / vin  ≤  d  ≤  (kt·q̇ + R·I_max) / vin</div>
<p>microDuck 의 <b>플라스틱 기어 관절은 전류 제한 없이</b> 모델링된다. <code>bam_servos.py</code> 는 제한이 없는 관절의 <code>current_limit</code> 을 <code>1.0e6</code> A 로 채워 리미터가 절대 걸리지 않게 하며, 이 경우 식은 순수 XL330 전압 법칙으로 환원된다.</p>
<h4>(b) 공급 전류 제한형 (메탈 기어, <code>XL330SupplyCurrentLimitedActuator</code>)</h4>
<p>V4 펌웨어는 공급 측 전류 <code>I_supply = |d| · I_phase = |d| · (d·vin − kt·q̇)/R</code> 를 한계 아래로 유지한다. <code>I_supply ≤ I_lim</code> 을 d 에 대해 풀면 2차 부등식이 된다.</p>
<div class="formula">vin·d² − kt·q̇·d − R·I_lim ≤ 0
S = √( (kt·q̇)² + 4·vin·R·I_lim )
(kt·q̇ − S) / (2·vin)  ≤  d  ≤  (kt·q̇ + S) / (2·vin)</div>
<p>메탈 기어 파라미터(<code>kt = 0.3533</code>, <code>R = 2.5238</code>, <code>I_lim = 1.0</code>)로 정지(q̇ = 0) 상태의 최대 듀티를 계산하면 6.5 V 에서 0.623, 7.4 V 에서 0.584, 8.2 V 에서 0.555 이고, 이때 낼 수 있는 정지 토크는 각각 0.567, 0.605, 0.637 N·m 이다(계산값). 전류 제한이 없을 때의 정지 토크(아래 표)보다 상당히 낮다. 즉 무릎과 hip pitch 는 펌웨어 전류 제한 때문에 실제로 "약한" 관절이며, 학습은 이 사실을 알고 있어야 한다.</p>
<p>최종 출력 전압은 <code>V = vin · d</code> 다.</p>

<h3>4.4 DC 모터 토크 방정식</h3>
<div class="formula">τ_motor = kt · V / R − kt² · q̇ / R</div>
<p>첫 항은 코일 전류에 의한 토크, 둘째 항은 역기전력에 의한 전기적 감쇠다. 전류 제한은 이 식에서 다시 적용하지 않는다(이미 듀티 창에서 반영됨). 소형 신호 근사로 보면 이 서보는 다음 강성과 감쇠를 가진 PD 와 같다(계산값).</p>
<div class="formula">K_eff = kp_fw · error_gain · vin · kt / R     [N·m/rad]
B_eff = kt² / R (+ friction_viscous)         [N·m·s/rad]</div>
<table class="t">
<thead><tr><th>vin</th><th>정지 토크 kt·vin/R (플라스틱)</th><th>정지 토크 (메탈, 제한 없을 때)</th><th>K_eff 플라스틱</th><th>K_eff 메탈</th></tr></thead>
<tbody>
<tr><td>6.5 V</td><td>0.846 N·m</td><td>0.910 N·m</td><td>0.487</td><td>0.524</td></tr>
<tr><td>7.4 V</td><td>0.963 N·m</td><td>1.036 N·m</td><td>0.554</td><td>0.596</td></tr>
<tr><td>8.2 V</td><td>1.068 N·m</td><td>1.148 N·m</td><td>0.614</td><td>0.661</td></tr>
</tbody>
</table>
<p>전기적 감쇠 kt²/R 는 플라스틱 0.0477, 메탈 0.0495 N·m·s/rad, 무부하 속도 vin/kt 는 7.4 V 에서 약 20.2 rad/s(플라스틱)다(계산값).</p>
<div class="note"><b>교차 검증.</b> 학습 MJCF 의 <code>chosen_actuator</code> 기본 클래스는 <code>kp="0.55"</code>(주석 "200 kp"), <code>damping="0.053"</code>, <code>frictionloss="0.0048"</code>, <code>armature="0.0018"</code>, <code>forcerange="±0.96"</code> 이다. 이는 BAM 의 <code>to_mujoco()</code> 변환을 플라스틱 XL330 m6 파라미터와 약 7.4 V 에 적용한 값과 일치한다: K_eff ≈ 0.554, kt²/R + friction_viscous = 0.0477 + 0.0054 ≈ 0.053, friction_base ≈ 0.0048, armature ≈ 0.0018, kt·vin/R ≈ 0.963. 즉 BAM 을 끈 "XML PD" 모드는 BAM 의 선형화 근사다. 이 시뮬레이터의 PD 폴백 모드도 이 값을 쓴다.</div>

<h3>4.5 M6 마찰 예산</h3>
<p>BAM 은 마찰을 "예산(budget)" 으로 다룬다. 매 물리 스텝 최대 저항 토크 τ_fm 을 계산해 MuJoCo 의 <code>dof_frictionloss</code> 에 쓰면, MuJoCo 의 마찰 제약이 정지 토크를 <code>[−τ_fm, +τ_fm]</code> 안에서 자른다(정적 마찰처럼 동작). 입력은 세 가지다.</p>
<ul>
<li><b>τ_m</b> (모터 토크) = <code>qfrc_actuator</code> 의 해당 DOF 값</li>
<li><b>τ_e</b> (외부 토크) = <code>−qfrc_bias + qfrc_constraint − (그 DOF 의 마찰 제약 힘)</code>. 중력·코리올리·접촉 등 모터 바깥에서 관절에 걸리는 토크다. 마찰 제약 자신의 힘은 <code>efc_type == mjCNSTR_FRICTION_DOF</code> 이고 <code>efc_id</code> 가 그 관절인 항목의 <code>efc_force</code> 합으로 구해 뺀다.</li>
<li><b>q̇</b> (관절 속도)</li>
</ul>
<div class="formula">s  = exp( −| q̇ / q̇_s |^α )                                   (Stribeck 계수: 정지 1 → 운동 0)
g₁ = | τ_e · lf_ext − τ_m · lf_mot |                         (방향성 부하 마찰)
g₂ = | τ_e · lf_ext_s − τ_m · lf_mot_s |                     (방향성 부하 Stribeck)
Q  = [sign τ_e ≠ sign τ_m] · ( [|τ_e| &lt; |τ_m|]·lf_ext_q·τ_e² + [|τ_e| &gt; |τ_m|]·lf_mot_q·τ_m² )

τ_fm = f_base + g₁ + s·f_stribeck + s·g₂ + s·Q
damping = f_viscous</div>
<p>2차 항 Q 는 모터 토크와 외부 토크의 부호가 반대일 때(서로 밀고 있을 때)만 활성화되며, 어느 쪽이 큰지에 따라 다른 계수를 쓴다(위 식의 계수 짝짓기는 BAM 소스 <code>compute_frictions</code> 그대로다). 점성 마찰 <code>f_viscous</code> 는 BAM 의 MuJoCo 컨트롤러에서 <code>dof_damping</code> 으로 쓰인다. microDuck 학습 경로에서는 BAM 이 매 스텝 <code>dof_frictionloss</code>/<code>dof_damping</code> 을 다시 쓰므로 XML 의 관절 damping·frictionloss 는 0 으로 비우고, 마찰 제약은 딱딱한 solref/solimp 로 설정한다.</p>
<div class="note">BAM 소스는 <code>frictionloss = friction_base + 0.0</code> 처럼 일부러 새 값을 만든 뒤 누적한다. 관절별 파라미터가 배열일 때 제자리(in-place) 덧셈이 원본 파라미터를 바꿔 CPU 경로에서 마찰이 매 스텝 커지는 버그가 있었기 때문이다(AGENTS.md: "BAM 파라미터를 제자리에서 수정하지 말 것").</div>

<h3>4.6 아마추어(반사 관성)</h3>
<p>모터 회전자의 관성이 감속기를 통해 관절에 반사된 값으로, <code>dof_armature</code> 에 설정된다. 플라스틱 0.0018077, 메탈 0.0016601 kg·m² 이다. 학습에서는 ±10 % 로 랜덤화하며, 마찰과 달리 BAM 하에서도 0 으로 비워지지 않으므로 실제로 효과가 있다.</p>

<h3>4.7 식별된 파라미터</h3>
<p>BAM 저장소 <code>bam/params/xl330/m6.json</code>(플라스틱 기어 XL330)과 <code>bam/params/xl330m288t-MG/m6.json</code>(메탈 기어, V4 펌웨어)의 값이다. 메탈 기어 모델은 BAM 의 <code>xl330m288t-mg-rl</code> 브랜치에서 왔다.</p>
<table class="t">
<thead><tr><th>파라미터</th><th>의미</th><th>xl330 (m6)</th><th>xl330m288t-MG (m6)</th></tr></thead>
<tbody>
<tr><td><code>kt</code></td><td>토크 상수 [N·m/A] = 역기전력 상수 [V·s/rad]</td><td>0.366013</td><td>0.353307</td></tr>
<tr><td><code>R</code></td><td>코일 저항 [Ω]</td><td>2.811392</td><td>2.523832</td></tr>
<tr><td><code>armature</code></td><td>반사 관성 [kg·m²]</td><td>0.0018077</td><td>0.0016601</td></tr>
<tr><td><code>q_offset</code></td><td>테스트벤치 오프셋 [rad] (식별용)</td><td>0.027113</td><td>0.067268</td></tr>
<tr><td><code>command_delay</code></td><td>식별된 명령 지연 [s]</td><td>-</td><td>0.0052148</td></tr>
<tr><td><code>friction_base</code></td><td>기본 쿨롱 [N·m]</td><td>0.0047712</td><td>0.0098358</td></tr>
<tr><td><code>friction_stribeck</code></td><td>Stribeck 추가분 [N·m]</td><td>0.0046763</td><td>0.0026410</td></tr>
<tr><td><code>load_friction_motor</code></td><td>lf_mot</td><td>0.266786</td><td>0.167700</td></tr>
<tr><td><code>load_friction_external</code></td><td>lf_ext</td><td>8.5159e-6</td><td>0.157074</td></tr>
<tr><td><code>load_friction_motor_stribeck</code></td><td>lf_mot_s</td><td>1.0723e-5</td><td>0.228666</td></tr>
<tr><td><code>load_friction_external_stribeck</code></td><td>lf_ext_s</td><td>0.080779</td><td>0.083209</td></tr>
<tr><td><code>load_friction_motor_quad</code></td><td>lf_mot_q</td><td>0.0099725</td><td>0.0053977</td></tr>
<tr><td><code>load_friction_external_quad</code></td><td>lf_ext_q</td><td>0.0049026</td><td>0.0034568</td></tr>
<tr><td><code>dtheta_stribeck</code></td><td>Stribeck 속도 q̇_s [rad/s]</td><td>2.890372</td><td>0.182697</td></tr>
<tr><td><code>alpha</code></td><td>Stribeck 곡률 α</td><td>8.683260</td><td>6.126071</td></tr>
<tr><td><code>friction_viscous</code></td><td>점성 [N·m·s/rad]</td><td>0.0053597</td><td>0.0051149</td></tr>
<tr><td><code>current_limit</code></td><td>유효 공급 전류 한계 [A]</td><td>(없음 → 1e6)</td><td>1.0</td></tr>
</tbody>
</table>
<p>두 기어의 성격 차이가 표에 드러난다. 플라스틱 기어는 외부 토크 방향의 부하 마찰(lf_ext ≈ 0)이 거의 없어 <b>외부에서 쉽게 역구동</b>되지만, 모터가 낼 때의 부하 마찰(lf_mot ≈ 0.27)이 크다. 메탈 기어는 양방향 부하 마찰이 비슷하고(0.168 / 0.157), Stribeck 속도가 0.18 rad/s 로 훨씬 작아 정지 마찰 영역이 좁다.</p>

<h3>4.8 배터리 전압 처짐</h3>
<p>BAM 의 <code>MujocoController</code> 는 직전 스텝의 모터 토크 합으로 실효 전압을 낮춘다.</p>
<div class="formula">V_eff = max( vin − vin_drop_gain · Σ_j |τ_motor,j(t−1)| ,  vin_min )</div>
<p>microDuck 학습 설정(<code>_BAM_ACTUATOR_KWARGS</code>)은 환경마다 <b>vin ~ U(6.5, 8.2) V</b>, <b>vin_drop_gain ~ U(0.0, 0.2) V/(N·m)</b>, <b>vin_min = 6.0 V</b> 를 쓴다. 메탈/플라스틱 관절을 <b>하나의 BAM 액추에이터 그룹</b>(관절별 파라미터 배열)으로 묶는 이유가 여기에 있다. 배터리는 액추에이터 그룹이 소유하므로, 두 그룹으로 나누면 관절들이 서로 무관한 두 배터리를 각각 일부 부하만 보는 셈이 된다.</p>

<h3>4.9 명령 지연</h3>
<p>학습은 위치 목표가 서보 모델에 <b>3–6 물리 스텝(15–30 ms) 늦게</b> 도달하게 한다(<code>delay_min_lag = 3</code>, <code>delay_max_lag = 6</code>). CPU 리허설의 <code>BamCommandDelay</code> 는 매 물리 스텝 명령을 큐에 넣고, [3, 6] 에서 균등하게 뽑은 lag 만큼 이전 명령을 컨트롤러에 준다. AGENTS.md 는 이 지연을 "정책 세계의 일부"라고 강조한다. 지연 없이 돌리면 velstand 는 0.2 m/s 명령에도 0.00 m/s 로 제자리에 서 있고, 지연을 넣으면 GPU 학습 벤치와 일치한다.</p>

<h3>4.10 MuJoCo 에의 적용 절차</h3>
<ol>
<li>각 서보 관절의 <code>&lt;position&gt;</code> 액추에이터를 <b>motor</b>(gear 1, ctrl 제한 없음)로 바꾸고, 힘 범위를 <code>±max_j(vin·kt/R)</code> 로 둔다.</li>
<li>관절 <code>damping</code> 과 <code>frictionloss</code> 를 0 으로 비우고 <code>dof_armature</code> 에 아마추어를 쓴다.</li>
<li>매 물리 스텝(5 ms): 지연된 q* 를 받아 V_eff → 듀티 → 전압 → τ_motor 를 계산해 <code>data.ctrl</code> 에 쓴다.</li>
<li>같은 스텝에서 τ_m, τ_e, q̇ 로 τ_fm 을 계산해 <code>model.dof_frictionloss</code> 에(필요하면 <code>dof_damping</code> 에 점성) 쓴다.</li>
<li><code>mj_step</code> 을 호출한다.</li>
</ol>
<p>마찰 도메인 랜덤화는 이 예산 전체에 <code>friction_scale</code>(0.9–1.1)을 곱하는 방식으로 한다(<code>FrictionDRBamActuator</code>). MuJoCo 의 <code>dof_frictionloss</code> 를 직접 랜덤화하는 것은 BAM 이 매 스텝 덮어쓰므로 아무 효과가 없다.</p>

<h3>4.11 백래시</h3>
<p>모든 주요 태스크에는 <b>Backlash</b> 쌍둥이가 있다(태스크 ID 의 <code>MicroDuck</code> 앞에 <code>-Backlash</code> 삽입). 14개 서보 관절마다 <b>±1°(총 2°)</b> 의 무동력 힌지 <code>passive_&lt;joint&gt;_backlash</code> 를 직렬로 넣는다(<code>add_backlash.py --backlash-deg 2.0</code>). 실제 엔코더는 기어 유격의 <b>출력 측</b>에 있으므로, 펌웨어 PD 에뮬레이션(<code>BacklashEncoderBamActuator</code>)과 관측 <code>joint_pos</code>/<code>joint_vel</code> 모두 <code>qpos[servo] + qpos[backlash]</code> 를 읽는다. 관측·행동 차원은 그대로이므로 ONNX 와 런타임은 바뀌지 않는다. 공식 기본 보행 velstand 는 Backlash 변형(<code>Mjlab-VelStand-Rough-Backlash-MicroDuck</code>)으로 학습되었다.</p>
`
  },
  {
    id: 'kinematics',
    title: '5. 기구학 (Kinematics)',
    html: `
<h3>5.1 기구학 모델의 출처</h3>
<p>microDuck 의 기구학은 하나의 원천에서 나온다. Onshape CAD 문서를 <code>onshape-to-robot</code>(Rhoban)으로 내보낸 MJCF 파일이다. 학습 저장소에는 충돌 구성이 다른 여러 변형이 있다.</p>
<table class="t">
<thead><tr><th>XML</th><th>사용처</th></tr></thead>
<tbody>
<tr><td><code>robot_walk.xml</code></td><td>Velocity 태스크. 몸통·머리 접촉을 걷어냄(발만 충돌)</td></tr>
<tr><td><code>robot_groundcontact.xml</code></td><td>VelStand, StandUp, SitStand, GroundPick, BallKick, Roulade. 바닥에 닿는 부품만 골라 만든 충돌 세트</td></tr>
<tr><td><code>robot_groundcontact_rollers.xml</code></td><td>롤러 태스크(발 밑 무동력 바퀴 <code>passive_*wheel</code>)</td></tr>
<tr><td><code>robot_allcollisions.xml</code></td><td>모든 부품에 충돌 형상(70개 geom, 37 메시). XL330 하우징은 <code>*_servo_collision</code> 으로 이름 붙임</td></tr>
<tr><td><code>robot_*_backlash.xml</code></td><td><code>add_backlash.py</code> 로 생성한 백래시 변형</td></tr>
</tbody>
</table>
<p>런타임의 <code>kinematics</code> 크레이트는 같은 학습 장면에서 잘라 낸 <code>robot_walk.xml</code> 을 바이너리에 내장(<code>include_str!</code>)한다. 기구가 바뀌면 이 파일을 교체하고 픽스처 생성기를 다시 돌리면 될 뿐, Rust 코드는 바뀌지 않는다. 테스트(<code>tests/fk_against_mujoco.rs</code>)는 64개의 무작위 자세에서 모든 사이트 위치를 MuJoCo 의 <code>mj_kinematics</code> 결과와 비교한다.</p>

<h3>5.2 기구학 트리</h3>
<p>모든 힌지 관절의 축은 자기 바디 좌표계의 <b>z축 (0 0 1)</b>이다. 관절 축의 실제 방향은 각 바디의 <code>quat</code> 이 정한다(onshape-to-robot 의 관례). 아래 표의 위치·쿼터니언(w x y z)·질량은 <code>robot_walk.xml</code> 의 값이다.</p>
<table class="t">
<thead><tr><th>바디</th><th>부모</th><th>pos (m)</th><th>quat</th><th>관절</th><th>범위 (rad)</th><th>질량 (kg)</th></tr></thead>
<tbody>
<tr><td><b>trunk_base</b></td><td>world</td><td>0, 0, 0.12</td><td>1 0 0 0</td><td>freejoint</td><td>-</td><td>0.199224</td></tr>
<tr><td>yaw2roll</td><td>trunk_base</td><td>0.006, 0.0175, −0.005</td><td>0 −.7071 −.7071 0</td><td>left_hip_yaw</td><td>−0.4363 … 0.5236</td><td>0.023041</td></tr>
<tr><td>hip_l</td><td>yaw2roll</td><td>0, 0.0165, 0.0125</td><td>.7071 −.7071 0 0</td><td>left_hip_roll</td><td>±0.3840</td><td>0.006189</td></tr>
<tr><td>upper_leg_left</td><td>hip_l</td><td>0.025, 0, −0.0185</td><td>.5 −.5 .5 −.5</td><td>left_hip_pitch</td><td>±1.5708</td><td>0.048207</td></tr>
<tr><td>leg</td><td>upper_leg_left</td><td>0.022, 0.035777, −0.004</td><td>0 .7071 .7071 0</td><td>left_knee</td><td>±1.5708</td><td>0.021584</td></tr>
<tr><td>ankle_left</td><td>leg</td><td>0, 0.042, −0.026</td><td>0 −1 0 0</td><td>left_ankle</td><td>±1.5708</td><td>0.030025</td></tr>
<tr><td>neck</td><td>trunk_base</td><td>0.026, 0.0145, 0.032422</td><td>0 0 .7071 −.7071</td><td>neck_pitch</td><td>−1.5708 … 1.0472</td><td>0.036841</td></tr>
<tr><td>neck_pitch</td><td>neck</td><td>0, −0.05, 0</td><td>0 1 0 0</td><td>head_pitch</td><td>±1.5708</td><td>0.005720</td></tr>
<tr><td>yaw_roll_motion</td><td>neck_pitch</td><td>0, 0.018693, −0.0145</td><td>0 0 −.7071 −.7071</td><td>head_yaw</td><td>±2.9671</td><td>0.048600</td></tr>
<tr><td>jaw_soft (머리 본체)</td><td>yaw_roll_motion</td><td>−0.0179, 0, 0.0145</td><td>.7071 0 −.7071 0</td><td>head_roll</td><td>±0.4363</td><td>0.188766</td></tr>
<tr><td>bearing_roll</td><td>trunk_base</td><td>0.006, −0.0175, −0.005</td><td>0 −.7071 −.7071 0</td><td>right_hip_yaw</td><td>−0.5236 … 0.4363</td><td>0.023041</td></tr>
<tr><td>hip_l_2</td><td>bearing_roll</td><td>0, 0.0165, 0.0125</td><td>0 0 .7071 .7071</td><td>right_hip_roll</td><td>±0.3840</td><td>0.006189</td></tr>
<tr><td>upper_leg_right</td><td>hip_l_2</td><td>0.025, 0, −0.0185</td><td>.5 −.5 .5 −.5</td><td>right_hip_pitch</td><td>±1.5708</td><td>0.048207</td></tr>
<tr><td>leg_2</td><td>upper_leg_right</td><td>−0.022, 0.035777, −0.004</td><td>0 1 0 0</td><td>right_knee</td><td>±1.5708</td><td>0.021584</td></tr>
<tr><td>ankle_right</td><td>leg_2</td><td>−0.042, 0, −0.026</td><td>0 −.7071 −.7071 0</td><td>right_ankle</td><td>±1.5708</td><td>0.030025</td></tr>
</tbody>
</table>
<p>질량 합계(계산값): 몸통 0.1992 kg, 각 다리 0.1290 kg, 목·머리 사슬 0.2799 kg, 전체 약 <b>0.737 kg</b>. 머리 본체(jaw_soft 바디) 하나가 0.189 kg 으로 가장 무겁다. 몸통 바디의 무게중심은 몸통 원점 기준 (−0.0226, −0.00003, 0.0028) m 이다. MJCF 의 <code>robot_walk.xml</code> 에는 입 관절이 없다(학습 관절은 14개). 학습 설명에 따르면 머리 roll 바디의 이름은 모델 버전에 따라 <code>bottom_head_shell</code> 또는 <code>jaw_soft</code> 다.</p>
<p>다리 사슬의 링크 길이(관절 원점 간 거리, 계산값): hip pitch → knee 약 42.2 mm, knee → ankle 약 49.4 mm, ankle → 발 사이트 약 27.7 mm. 학습 문서는 발뒤꿈치가 발목 뒤로 20 mm 밖에 나와 있지 않다고 적는데, 이 작은 지지 다각형 때문에 CoM 랜덤화 범위를 ±15 mm 로 제한했다(7장).</p>

<svg viewBox="0 0 760 330" width="100%" xmlns="http://www.w3.org/2000/svg" font-size="12" font-family="sans-serif">
  <rect x="250" y="20" width="200" height="50" rx="8" fill="none" stroke="currentColor"/>
  <text x="350" y="42" text-anchor="middle" fill="currentColor" font-weight="bold">trunk_base (freejoint)</text>
  <text x="350" y="60" text-anchor="middle" fill="currentColor" font-size="11">0.199 kg · IMU 사이트</text>
  <line x1="300" y1="70" x2="300" y2="100" stroke="currentColor"/>
  <circle cx="300" cy="108" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="318" y="112" fill="currentColor">hip_yaw (yaw2roll) · z축</text>
  <line x1="300" y1="116" x2="300" y2="138" stroke="currentColor"/>
  <circle cx="300" cy="146" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="318" y="150" fill="currentColor">hip_roll (hip_l)</text>
  <line x1="300" y1="154" x2="300" y2="172" stroke="currentColor"/>
  <circle cx="300" cy="180" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="318" y="184" fill="currentColor">hip_pitch (upper_leg) · 메탈</text>
  <line x1="300" y1="188" x2="330" y2="230" stroke="currentColor" stroke-width="3"/>
  <text x="340" y="212" fill="currentColor" font-size="11">≈ 42 mm</text>
  <circle cx="333" cy="236" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="350" y="240" fill="currentColor">knee (leg) · 메탈</text>
  <line x1="333" y1="244" x2="300" y2="282" stroke="currentColor" stroke-width="3"/>
  <text x="250" y="266" fill="currentColor" font-size="11">≈ 49 mm</text>
  <circle cx="297" cy="288" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="200" y="292" fill="currentColor">ankle</text>
  <line x1="255" y1="305" x2="340" y2="305" stroke="currentColor" stroke-width="4"/>
  <text x="350" y="310" fill="currentColor" font-size="11">발(sole) · left_foot 사이트 (≈ 28 mm 아래)</text>
  <line x1="400" y1="70" x2="560" y2="100" stroke="currentColor"/>
  <circle cx="560" cy="108" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="575" y="112" fill="currentColor">neck_pitch (neck) · 메탈</text>
  <line x1="560" y1="116" x2="560" y2="138" stroke="currentColor"/>
  <circle cx="560" cy="146" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="575" y="150" fill="currentColor">head_pitch (neck_pitch)</text>
  <line x1="560" y1="154" x2="560" y2="172" stroke="currentColor"/>
  <circle cx="560" cy="180" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="575" y="184" fill="currentColor">head_yaw (yaw_roll_motion)</text>
  <line x1="560" y1="188" x2="560" y2="206" stroke="currentColor"/>
  <circle cx="560" cy="214" r="8" fill="none" stroke="var(--accent)" stroke-width="2"/>
  <text x="575" y="218" fill="currentColor">head_roll (jaw_soft, 0.189 kg)</text>
  <text x="575" y="240" fill="currentColor" font-size="11">사이트: head_camera, tof,</text>
  <text x="575" y="256" fill="currentColor" font-size="11">head_imu, mouth_tip</text>
  <text x="20" y="40" fill="currentColor" font-size="11">왼다리 사슬(오른다리는</text>
  <text x="20" y="56" fill="currentColor" font-size="11">bearing_roll→hip_l_2→</text>
  <text x="20" y="72" fill="currentColor" font-size="11">upper_leg_right→leg_2→</text>
  <text x="20" y="88" fill="currentColor" font-size="11">ankle_right 로 대칭)</text>
</svg>

<h3>5.3 사이트</h3>
<table class="t">
<thead><tr><th>사이트</th><th>바디</th><th>pos (m)</th><th>용도</th></tr></thead>
<tbody>
<tr><td><code>imu</code></td><td>trunk_base</td><td>−0.021, 0.0000664, −0.0147</td><td>몸통 IMU. 자이로·쿼터니언·가속도 센서가 붙음</td></tr>
<tr><td><code>left_foot</code> / <code>right_foot</code></td><td>ankle_left / ankle_right</td><td>0, −0.0238, −0.0141</td><td>발 위치(보상, 발 높이 스캔, 오도메트리, 자세 판정)</td></tr>
<tr><td><code>head_camera</code></td><td>jaw_soft</td><td>0.0155, −0.00009, −0.0733</td><td>카메라 광학 중심</td></tr>
<tr><td><code>tof</code></td><td>jaw_soft</td><td>0.0135, 0.0224, −0.0733</td><td>ToF 센서</td></tr>
<tr><td><code>head_imu</code></td><td>jaw_soft</td><td>0.0152, 0.0001, −0.0511</td><td>HAT 의 BMI088</td></tr>
<tr><td><code>mouth_tip</code></td><td>jaw_soft</td><td>−0.0081, 0, −0.0777</td><td>ground pick 목표(부리 끝)</td></tr>
</tbody>
</table>
<p>MJCF 의 센서 블록은 <code>imu</code> 사이트에 <code>framequat</code>(noise 0.001), <code>gyro</code>(noise 0.005), 잡음 없는 <code>gyro</code>·<code>velocimeter</code>·<code>accelerometer</code>, 그리고 <code>trunk_base</code> 의 <code>subtreeangmom</code> 을 정의한다.</p>

<h3>5.4 좌우 대칭과 부호 규약</h3>
<p>좌우 다리는 거울상으로 조립되어 있어 <b>같은 물리적 동작이 좌우에서 반대 부호</b>가 된다. 기본 자세가 이를 잘 보여 준다. 왼쪽 hip_pitch −0.4579 / 오른쪽 +0.4579, 왼쪽 ankle +0.4530 / 오른쪽 −0.4530, 왼쪽 hip_roll −0.0873 / 오른쪽 +0.0873(둘 다 "안쪽으로 5°"). 학습 저장소의 <code>symmetry.py</code> 는 좌우 반사(시상면 기준) 규칙을 다음과 같이 정리한다.</p>
<ul>
<li>왼다리(0–4)와 오른다리(9–13)를 맞바꾸고, 중앙 관절(5–8)은 그대로 둔다.</li>
<li>맞바꾼 뒤 부호 반전: hip_yaw, hip_roll(축이 반사로 뒤집힘), hip_pitch, knee, ankle(좌우 HOME 의 부호 규약이 반대), head_yaw, head_roll.</li>
<li>neck_pitch, head_pitch 는 시상면 관절이라 부호 유지.</li>
<li>각속도: roll(x), yaw(z) 반전. 투영 중력: g_y 반전. 트위스트: v_y, ω_z 반전. 머리 명령: head_yaw, head_roll 반전. 몸통 명령: y, roll, yaw 반전.</li>
</ul>
<p>14관절 순열은 <code>[9,10,11,12,13,5,6,7,8,0,1,2,3,4]</code>, 부호는 <code>[−1,−1,−1,−1,−1,+1,+1,−1,−1,−1,−1,−1,−1,−1]</code> 이다. 이 표는 대칭 미러 손실(mirror loss)에 쓰이며 기본적으로 꺼져 있다.</p>
<p>런타임 프로토콜은 "모든 것은 라디안, 몸통 좌표계, 오른손 좌표계이며 부호는 프로토콜 정의에 고정"이라고 규정한다. 프로토타입은 이 규약이 문서화되지 않아 <code>--laser-track-yaw-sign</code> 같은 부호 플래그를 여럿 가지고 있었는데, 프로토콜에 박아 넣어 그 범주 자체를 없앴다. 몸통 좌표계는 x 앞, y 왼쪽, z 위다.</p>

<h3>5.5 기준 자세와 키프레임</h3>
<p><code>scene_walk.xml</code> 의 키프레임(qpos 는 freejoint 7개 + 관절 14개):</p>
<table class="t">
<thead><tr><th>키</th><th>몸통 z</th><th>관절 (왼다리 5 | 목·머리 4 | 오른다리 5)</th></tr></thead>
<tbody>
<tr><td>INIT</td><td>0.12</td><td>모두 0</td></tr>
<tr><td><b>STAND</b> (STAND2)</td><td>0.12</td><td>0 −0.0873 −0.4579 −0.0049 0.4530 | 0.3491 0.3491 0 0 | 0 0.0873 0.4579 0.0049 −0.4530</td></tr>
<tr><td>SIT</td><td>0.07</td><td>ctrl: 0 0 −0.5236 1.0472 0 | 0.5 1.6 0 0 | 0 0 0.5236 −1.0472 0</td></tr>
<tr><td>FOLD</td><td>0.07</td><td>ctrl: 0 0 1.57 1.57 0 | 1 1 0 0 | 0 0 −1.57 −1.57 0</td></tr>
</tbody>
</table>
<p>STAND 키프레임은 런타임의 <code>DEFAULT_POSITION</code> 및 학습의 <code>HOME_FRAME</code> 과 같다. 정책은 관절 위치를 이 자세에 대한 <b>상대값</b>으로 관측하므로, 세 값이 어긋나면 14개 관측 슬롯에 일정한 오프셋이 생긴다. 학습 리셋은 몸통 높이를 0.12–0.13 m 에서 뽑는다.</p>

<h3>5.6 순기구학 (FK)</h3>
<p>사이트 s 의 월드 자세는 루트에서 그 사이트까지의 바디 사슬을 따라 변환을 곱해서 얻는다.</p>
<div class="formula">T_world←s = T_world←trunk · ∏_{i ∈ chain(s)} [ Trans(p_i) · Rot(quat_i) · Rot_z(q_i) ] · T_body←s
T_world←trunk = ( p_trunk , q_IMU )   (실기에서는 IMU 쿼터니언으로 방향만 앎)</div>
<p>각 바디의 고정 변환 <code>(p_i, quat_i)</code> 다음에 그 바디의 힌지 관절 회전 <code>Rot_z(q_i)</code>(축 0 0 1)가 온다. 런타임 <code>kinematics::Model</code> 은 이를 <b>로드 시 한 번 컴파일</b>한다. 이름을 인덱스로 풀고, 사이트마다 루트→사이트 링크 사슬을 평탄화해 두면 질의는 그 사슬에 대한 fold 일 뿐이다. 해시도 할당도 없고, 사이트가 매달리지 않은 바디는 계산하지 않는다. 프로토타입은 사이트 하나를 물을 때마다 로봇 전체 바디를 새 <code>Vec</code> 에 다시 계산했다. 한 번의 FK 는 약 50 ns 다.</p>

<h3>5.7 머리 기구학과 시선 IK (<code>HeadFk</code>)</h3>
<p><code>HeadFk</code> 는 머리 관절 네 개(<code>neck_pitch, head_pitch, head_yaw, head_roll</code>)로 카메라·ToF·머리 IMU 사이트의 몸통 좌표계 자세를 계산한다. 비전 스택이 쓰는 좌표계로 바꾸기 위해 두 상수 쿼터니언이 있다. <code>SITE_TO_CV2 = (0.5, −0.5, 0.5, −0.5)</code>(MJCF <code>head_camera</code> 사이트 → OpenCV 카메라 축: +x 오른쪽, +y 아래, +z 앞), <code>SENSOR_IN_CV2_Q = (0.5, 0.5, −0.5, 0.5)</code>(ToF 센서 축 → cv2). 부호 고정 테스트가 MJCF 갱신으로 로봇이 반대로 끄덕이게 되는 일을 막는다.</p>
<p><code>look_at(target, neck_pitch)</code> 는 몸통 좌표계의 한 점을 카메라가 바라보게 하는 관절값을 구한다. neck_pitch 는 호출자가 정하는 자세, head_roll 은 수평으로 두고, <b>head_pitch 와 head_yaw 두 관절로 2×2 문제</b>를 푼다. head_pitch 가 head_yaw 의 상류에 있어 두 관절이 결합되어 있고, yaw ±90° 근처에서 pitch 관절의 축이 카메라 전방과 나란해져 고도 제어력을 잃기 때문에 축별 갱신으로는 멈춘다. 그래서 실제 FK 에 대한 <b>감쇠 가우스-뉴턴(Levenberg)</b>을 쓴다.</p>
<div class="formula">e(q) = [ atan2(v_x, v_z) ,  atan2(v_y, √(v_x² + v_z²)) ]    (v = 카메라 좌표계의 목표 방향)
J = ∂e/∂(head_pitch, head_yaw)   (전진 차분, h = 1e−5)
(JᵀJ + λI) Δ = −Jᵀe,   λ = 1e−3
Δ ← Δ · min(1, 0.7 / |Δ|),   q ← clamp(q + Δ, MJCF 범위)</div>
<p>허용 오차 1e−4 rad, 최대 30회 반복이며, 결과가 여전히 목표를 놓치면(관절 한계든 짐벌 기하든) <code>clamped = true</code> 로 "가능한 한 가깝게 보고 있음"을 알린다. 전체 풀이는 수 마이크로초다.</p>
<p>자세 판정(<code>robotd/src/posture.rs</code>)도 FK 를 쓴다. 발 사이트를 기구학 모델로 계산하고 IMU 로 월드 좌표계로 돌려 <b>발 위 몸통 높이</b>와 몸통 기울기를 구한다. 관절 각도는 신호가 되지 못한다. 기록된 세 가지 앉은 자세는 관절별로 공통점이 거의 없었지만 모두 서 있을 때 높이의 15–39 % 였다. 기울기가 45° 를 넘으면 누워 있는 것으로 본다.</p>

<h3>5.8 오도메트리: 가장 낮은 발바닥 모서리</h3>
<p><code>odometry</code> 크레이트는 다리와 IMU 만으로 로봇의 위치를 추정한다(Rhoban 휴머노이드의 <code>model_service</code> 에서 유래한 프로토타입 방식을 포팅).</p>
<ol>
<li>어느 순간이든 한 발바닥의 한 점이 지면과의 접촉점이다. 이 <b>앵커</b>를 월드에 고정한다(평평한 지면이므로 z = 0, x/y 는 앵커가 된 시점의 위치).</li>
<li>몸통의 방향은 IMU 로 정하고, 몸통의 월드 위치는 앵커에서 FK 를 거꾸로 따라가서 얻는다.</li>
<li>다른 발바닥 모서리가 앵커보다 아래로 내려가면(한 걸음) 앵커를 그 모서리의 <b>현재</b> 월드 x/y 로 옮긴다. 그래서 추정값이 튀지 않는다.</li>
</ol>
<p>후보 접촉점 집합은 <code>ALPHA16</code>, 즉 발바닥 메시 위의 4×4 격자다(<code>microduck_rl/scripts/odom_anchor_points.py</code> 로 샘플링). MuJoCo 쌍둥이에서 3.2 m 보행 시 표류가 9 mm 로, 예전 v1.5 바운딩 박스(17 mm, 3.7 mm 높게 섬)나 평평한 패치의 네 모서리(16 mm)보다 작았다. 후보가 앵커를 넘겨받으려면 z &lt; −10 mm(<code>SWITCH_MARGIN</code>, FK·IMU 잡음 여유)이어야 하고, 2틱(50 Hz 에서 40 ms, <code>SWITCH_CONFIRM_TICKS</code>) 연속 가장 낮아야 한다. 발마다 사슬을 틱당 한 번만 계산하고 모서리는 그 결과로 변환하므로 틱당 사슬 평가가 9번에서 2번으로 줄었다. 자력계가 없으므로 방위는 IMU 의 적분 yaw, 즉 "부팅 때 바라보던 방향"이 기준이다.</p>
`
  },
  {
    id: 'control',
    title: '6. 제어 루프 (robotd)',
    html: `
<h3>6.1 한 프로세스, 한 버스, 한 루프</h3>
<p><code>robotd</code> 는 로봇을 만지는 유일한 프로세스다. 50 Hz 루프는 자기 전용 tokio 런타임의 태스크로 돌아 IPC 작업이 그 앞을 막을 수 없다. 틱마다 버스의 16개 장치를 한 트랜잭션으로 읽고, 15개 관절 목표를 정하고, 다시 쓴다. 클라이언트·건강 상태·텔레메트리는 모두 이 루프에 매달려 있지만 루프를 막을 수는 없다. 설계 문서가 나열하는 다섯 가지 불변식은 다음과 같다.</p>
<ol>
<li><code>safety</code> 위의 어떤 것도 모터에 쓸 수 없다. <code>safety</code> 가 유일한 <code>RobotIo</code> 를 소유하며, 이는 관례가 아니라 Rust 빌림 검사기가 강제한다.</li>
<li><code>robotd</code> 는 프로세스가 시작되었다는 이유로 로봇을 움직이지 않는다. 업데이트 재시작은 서 있던 로봇을 그대로 세워 둔다.</li>
<li>제어 루프는 클라이언트를 기다리지 않는다. 의도(intent)는 원자적 로드, 텔레메트리는 지연 시 버린다.</li>
<li>건강 상태는 요청받아 계산하지 않고 게시된다.</li>
<li>릴리스 탓으로 돌릴 수 있는 것만 건강 판정에 들어간다(배터리·온도는 롤백 사유가 아님).</li>
</ol>

<svg viewBox="0 0 760 420" width="100%" xmlns="http://www.w3.org/2000/svg" font-size="12" font-family="sans-serif">
  <defs><marker id="arrC" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker></defs>
  <text x="380" y="18" text-anchor="middle" fill="var(--accent)" font-weight="bold">20 ms 틱 (50 Hz)</text>
  <rect x="20" y="30" width="160" height="56" rx="6" fill="none" stroke="currentColor"/>
  <text x="100" y="52" text-anchor="middle" fill="currentColor" font-weight="bold">1. read()</text>
  <text x="100" y="70" text-anchor="middle" fill="currentColor" font-size="11">Fast Sync Read 124/12B</text>
  <line x1="180" y1="58" x2="208" y2="58" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="210" y="30" width="160" height="56" rx="6" fill="none" stroke="currentColor"/>
  <text x="290" y="52" text-anchor="middle" fill="currentColor" font-weight="bold">2. Sensors</text>
  <text x="290" y="70" text-anchor="middle" fill="currentColor" font-size="11">q, q̇, I, gyro, g (중앙값)</text>
  <line x1="370" y1="58" x2="398" y2="58" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="400" y="30" width="160" height="56" rx="6" fill="none" stroke="currentColor"/>
  <text x="480" y="52" text-anchor="middle" fill="currentColor" font-weight="bold">3. safety.observe</text>
  <text x="480" y="70" text-anchor="middle" fill="currentColor" font-size="11">fallen? limp-fall? pickup?</text>
  <rect x="590" y="30" width="150" height="56" rx="6" fill="none" stroke="currentColor"/>
  <text x="665" y="52" text-anchor="middle" fill="currentColor" font-weight="bold">Intent 슬롯</text>
  <text x="665" y="70" text-anchor="middle" fill="currentColor" font-size="11">move · head · pose · mouth</text>
  <line x1="665" y1="86" x2="665" y2="118" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="580" y="120" width="170" height="56" rx="6" fill="none" stroke="currentColor"/>
  <text x="665" y="142" text-anchor="middle" fill="currentColor" font-weight="bold">4. Command</text>
  <text x="665" y="160" text-anchor="middle" fill="currentColor" font-size="11">deadman 500 ms · EMA α=0.2</text>
  <line x1="580" y1="148" x2="512" y2="148" stroke="currentColor" marker-end="url(#arrC)"/>
  <line x1="290" y1="86" x2="330" y2="118" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="250" y="120" width="260" height="56" rx="6" fill="none" stroke="var(--accent)"/>
  <text x="380" y="142" text-anchor="middle" fill="currentColor" font-weight="bold">5. Observation::build</text>
  <text x="380" y="160" text-anchor="middle" fill="currentColor" font-size="11">[f32; 61] 또는 [f32; 65]</text>
  <line x1="380" y1="176" x2="380" y2="204" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="200" y="206" width="360" height="56" rx="6" fill="none" stroke="var(--accent)"/>
  <text x="380" y="228" text-anchor="middle" fill="currentColor" font-weight="bold">6. Policy::infer (ONNX)</text>
  <text x="380" y="246" text-anchor="middle" fill="currentColor" font-size="11">roulade &gt; kick &gt; ground pick &gt; sit/rise &gt; stand &gt; walk</text>
  <line x1="380" y1="262" x2="380" y2="290" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="200" y="292" width="360" height="40" rx="6" fill="none" stroke="currentColor"/>
  <text x="380" y="317" text-anchor="middle" fill="currentColor">7. home + scale·action → 저역통과(머리 0.5, 다리 0.7)</text>
  <line x1="380" y1="332" x2="380" y2="352" stroke="currentColor" marker-end="url(#arrC)"/>
  <rect x="200" y="354" width="360" height="40" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>
  <text x="380" y="379" text-anchor="middle" fill="currentColor">8. safety.apply: NaN 거부 · ±π 클램프 → write() Sync Write 116</text>
  <line x1="560" y1="374" x2="600" y2="374" stroke="currentColor" marker-end="url(#arrC)"/>
  <text x="605" y="370" fill="currentColor" font-size="11">9. publish</text>
  <text x="605" y="386" fill="currentColor" font-size="11">(구독자 있을 때만 frame)</text>
  <text x="20" y="410" fill="currentColor" font-size="11">매 1 초: slow_sensors() 144–146 (전압·온도) · 게인 변경 시 set_gain (관절별 트랜잭션)</text>
</svg>

<h3>6.2 틱의 단계</h3>
<ol>
<li><b>read()</b>: IMU 보드와 15개 서보를 한 번의 Fast Sync Read 로 읽는다(레지스터 124–136). 실패하면 연속 오류 카운터를 올리고 <code>sensors = None</code> 으로 틱을 계속한다.</li>
<li><b>관찰</b>: 투영 중력으로 넘어짐 판정(보고만 함), 넘어지는 중인지 예측하는 limp-fall 검출기, 들어 올려졌는지 판단하는 pickup 분류기가 돈다.</li>
<li><b>명령</b>: 클라이언트 의도 슬롯(트위스트, 머리, 몸통 자세, 입)의 스냅샷을 deadman 으로 거르고 EMA 로 평활한다.</li>
<li><b>driving 판정</b>: <code>driving = enabled ∧ 정책 로드됨 ∧ 이번 틱 센서 있음 ∧ ¬limp-fall</code>(+ pickup 일시정지 아님). 네 조건 모두 필수다. 특히 센서가 없는 틱에 관측을 지어내면 존재하지 않는 로봇을 정책에 먹이는 셈이다.</li>
<li><b>경계 처리</b>: driving 이 시작되면 <code>controller.reset()</code>(오래된 last_action 이나 1분 전 자세에 고정된 필터가 휘청임으로 나타나지 않도록). driving 이 끝나면 현재 자세를 <code>hold</code> 로 한 번만 캡처한다(매 틱 다시 읽으면 중력에 처진다).</li>
<li><b>정책 단계</b> 또는 <b>hold</b>: driving 이면 스킬 창 갱신 → 네트워크 선택 → 관측 생성 → ONNX 추론 → 목표 생성 → 저역통과. 아니면 hold 자세와 기본 게인.</li>
<li><b>safety.apply</b>: 비유한값(NaN/Inf) 거부, 액추에이터 범위(±π) 클램프. 넘어짐 판정은 아무것도 막지 않는다.</li>
<li><b>write()</b>: 목표 위치를 Sync Write.</li>
<li><b>publish</b>: 원자 변수는 항상, <code>robot.state</code> 프레임은 구독자가 있을 때만 조립한다(아무도 구독하지 않는 것이 정상 상태이며, 제어 스레드에서 불필요한 메모리 할당을 피한다).</li>
</ol>
<p>시작 시 <code>robotd</code> 는 버스를 열고(전원이 안 들어온 보드는 기다림), <code>Safety::new(io)</code> 로 쓰기 핸들을 넘기고, 현재 자세를 읽어 <b>그 자세를 hold 로 채택</b>한다. 토크는 건드리지 않는다. Dynamixel 은 프로세스가 죽어 있는 동안에도 마지막 목표를 유지하므로 재시작해도 자세에 공백이 없다. ONNX 정책은 로드 시 모양을 검사하고 워밍업 추론을 한 번 돌려, 첫 호출 비용이 첫 틱의 마감 미스처럼 보이지 않게 한다. 추론 스레드는 1개(<code>INTRA_THREADS = 1</code>)다.</p>

<h3>6.3 관측 벡터 (61차원, legacy 패밀리)</h3>
<p>2026-12 이전의 모든 정책(보행, 서기, ground pick, 공차기, 앉기)은 <code>obs[1,61] → actions[1,14]</code> 이다. 관절 블록은 입을 제외한 14관절이며 순서는 학습 순서(0–4 왼다리, 5–8 목·머리, 9–13 오른다리)다.</p>
<table class="t">
<thead><tr><th>인덱스</th><th>폭</th><th>내용</th><th>단위·계산</th></tr></thead>
<tbody>
<tr><td>0..3</td><td>3</td><td>자이로 (몸통 좌표계 각속도)</td><td>rad/s, 장착 회전 후 3샘플 중앙값</td></tr>
<tr><td>3..6</td><td>3</td><td>투영 중력</td><td>단위 벡터, 직립 시 (0, 0, −1)</td></tr>
<tr><td>6..20</td><td>14</td><td>관절 위치 − 기본 자세</td><td>rad, <code>q − DEFAULT_POSITION</code></td></tr>
<tr><td>20..34</td><td>14</td><td>관절 속도</td><td>rad/s (서보 present_velocity)</td></tr>
<tr><td>34..48</td><td>14</td><td>직전 행동</td><td>정책의 <b>원시 출력</b> (스케일 전)</td></tr>
<tr><td>48</td><td>1</td><td>v_x</td><td>m/s, 앞 +</td></tr>
<tr><td>49</td><td>1</td><td>v_y</td><td>m/s, 왼쪽 +</td></tr>
<tr><td>50</td><td>1</td><td>ω_yaw</td><td>rad/s</td></tr>
<tr><td>51</td><td>1</td><td>neck_pitch 명령</td><td>HOME 대비 rad</td></tr>
<tr><td>52</td><td>1</td><td>head_pitch 명령</td><td>HOME 대비 rad</td></tr>
<tr><td>53</td><td>1</td><td>head_yaw 명령</td><td>HOME 대비 rad</td></tr>
<tr><td>54</td><td>1</td><td>head_roll 명령</td><td>HOME 대비 rad</td></tr>
<tr><td>55</td><td>1</td><td>body x</td><td>항상 0 (학습에서 미사용)</td></tr>
<tr><td>56</td><td>1</td><td>body y</td><td>항상 0 (학습에서 미사용)</td></tr>
<tr><td>57</td><td>1</td><td>body z</td><td>m, body-pose 모드에서만</td></tr>
<tr><td>58</td><td>1</td><td>body roll</td><td>rad</td></tr>
<tr><td>59</td><td>1</td><td>body pitch</td><td>rad</td></tr>
<tr><td>60</td><td>1</td><td>body yaw</td><td>항상 0 (학습에서 미사용)</td></tr>
</tbody>
</table>
<p>명령 블록은 프로토타입의 <code>control_step</code> 에서 읽어 낸 것이며, 설계 문서는 "각자 그럴듯하지만 틀린" 세 가지를 경고한다.</p>
<ol>
<li><b>몸통 값이 모두 0 인 것이 정상 인코딩</b>이다. 자리채움이 아니다.</li>
<li><b>머리 목표는 명령에 실려 가며 정책 출력에 더하지 않는다.</b> 프로토타입은 모드에 따라 둘 다 했는데, 둘 다 하면 머리가 두 번 꺾인다.</li>
<li><b>몸통 블록 순서는 z, roll, pitch</b> 다. pitch 와 roll 을 바꾸면 앞으로 숙이라는 명령에 옆으로 기운다.</li>
</ol>
<div class="note"><b>학습 측의 관측 처리.</b> 학습 환경은 자이로와 중력 관측에 0–1 제어 스텝 지연을, 관절 속도에 정확히 1 제어 스텝 지연을 넣는다(Dynamixel 펌웨어가 present_velocity 를 이전 위치 샘플 창의 이동 평균으로 계산하므로 실제로 약 한 주기 늦다). 학습 관측 잡음(균등): 자이로 ±0.03, 중력 ±0.01, 관절 위치 ±0.001, 관절 속도 ±0.25. 관측 정규화기는 ONNX 그래프 안에 구워져 있으므로 런타임은 원시 단위를 그대로 넣는다.</div>

<h3>6.4 mouth 패밀리 (65 → 15)</h3>
<p>2026-12 의 mouth 패밀리(<code>microduck_rl</code> 의 <code>layout.py</code>, ONNX 메타데이터 <code>layout = "mouth-v1"</code>, <code>model_api: 3</code>)는 관절을 건너뛰지 않는다. 관절 순서는 와이어 순서(<code>JOINT_NAMES</code>, 입이 인덱스 9)다.</p>
<table class="t">
<thead><tr><th>인덱스</th><th>폭</th><th>내용</th></tr></thead>
<tbody>
<tr><td>0..3</td><td>3</td><td>자이로</td></tr>
<tr><td>3..6</td><td>3</td><td>투영 중력</td></tr>
<tr><td>6..21</td><td>15</td><td>관절 위치 − home (입은 15)</td></tr>
<tr><td>21..36</td><td>15</td><td>관절 속도 (입은 30)</td></tr>
<tr><td>36..51</td><td>15</td><td>직전 행동 (입은 45)</td></tr>
<tr><td>51..64</td><td>13</td><td>명령 (legacy 의 48..61 블록을 그대로 옮김)</td></tr>
<tr><td>64</td><td>1</td><td>입 명령: home 대비 rad, −5° … +30° 로 클램프, 기본은 닫힘(−5°)</td></tr>
</tbody>
</table>
<p>패밀리는 네트워크 자신의 입출력 모양으로 판단한다. <code>(61, 14)</code> 또는 <code>(65, 15)</code> 만 허용하고 <code>(65, 14)</code> 같은 혼합은 거부한다. 패밀리는 네트워크별로 기억되므로 legacy 보행과 mouth 패밀리 스킬을 나란히 로드할 수 있다. 입 목표의 출처는 하나다(합창 > 테레민 > <code>robot.mouth</code> > 하품 순). legacy 네트워크에서는 루프가 그 값을 서보에 직접 쓰고, mouth 네트워크에서는 그 값이 다음 틱의 입 명령이 되고 서보 목표는 네트워크의 행동 9 다. 아무도 요청하지 않으면 입은 −5°, 즉 일부러 닫힘보다 더 눌러 부리가 문 것을 꽉 잡게 한다. 입 열림 정도 0–1 은 <code>−5° + open × 35°</code> 로 바뀐다.</p>

<h3>6.5 행동 → 관절 목표</h3>
<div class="formula">target_j = DEFAULT_POSITION_j + scale · action_j · m_V
m_V = nominal_voltage / clamp(V_batt_EMA, 6.0, 9.5)     (voltage_adapt 켜짐, nominal = 7.4 V)</div>
<p>legacy 네트워크의 14개 출력은 15개 모터 슬롯에 흩어지며 인덱스 9(입)는 home 에 남는다. 다음 관측의 <code>last_action</code> 에는 <b>스케일 전 원시 출력</b>이 들어간다(legacy 네트워크 뒤에 mouth 네트워크가 이어받는 경우 입 슬롯에는 <code>mouth / scale</code> 을 넣는다). 스케일과 게인은 매 틱 활성 상태에서 다시 계산한다.</p>
<table class="t">
<thead><tr><th>상태</th><th>action scale</th><th>P 게인 (kP)</th></tr></thead>
<tbody>
<tr><td>보행 (walk 모드)</td><td><b>0.9</b></td><td>200</td></tr>
<tr><td>롤러 모드</td><td>0.8</td><td>200</td></tr>
<tr><td>서기 튜닝 (stand 네트워크가 있고 |twist| ≤ 0.05)</td><td>1.0 (<code>standing_action_scale</code>)</td><td>200 × 0.8 = 160</td></tr>
<tr><td>sit/stand 네트워크</td><td>1.0 (고정)</td><td>앉기 200, 일어서기는 서기 튜닝 조건 시 160</td></tr>
<tr><td>ground pick</td><td>1.0 (매니페스트/기본)</td><td>200 × 1.0</td></tr>
<tr><td>roulade</td><td>1.0</td><td>200 × 1.0</td></tr>
<tr><td>공차기 창</td><td>서기 튜닝 조건이면 1.0</td><td>조건이면 160</td></tr>
<tr><td>limp-fall 이완</td><td>-</td><td>50 (<code>gain_limp</code>)</td></tr>
<tr><td>limp-fall 자세 복귀 램프</td><td>-</td><td>160 (<code>limp_fall_pose_gain</code>)</td></tr>
</tbody>
</table>
<p>서기 튜닝은 <code>stand</code> 네트워크가 로드되어 있을 때만 적용된다. 기본 구성(<code>walk = velstand.onnx</code>, <code>stand = "none"</code>)에서는 velstand 가 명령 0 에서도 보행 튜닝(0.9, 200)으로 그대로 서 있는다. 프로토타입에서 유래한 두 가지 미묘함도 그대로 유지된다. 공차기 창은 관측 명령이 모두 0 이라 서기 전환 조건에 걸려 서기 튜닝으로 돌고(킥이 그 상태로 튜닝됨), sitstand 의 <i>일어서기</i>도 명령이 0 이라 서기 게인이지만 <i>앉기</i>는 자세 플래그 때문에 트위스트 크기가 1 이어서 그렇지 않다.</p>
<div class="note"><b>학습과의 차이 주의.</b> 학습 환경은 <code>JointPositionActionCfg.scale = 1.0</code> 이고 CPU 리허설(<code>infer_policy.py</code>)의 기본 action scale 도 1.0 이다. 런타임 기본 0.9 는 "프로토타입의 현재 알파 기본값"이다. 또한 런타임 코드 주석은 저역통과 계수 0.5/0.7 이 "알파 정책이 학습된 값(mjlab <code>ACTION_LOW_PASS_{HEAD,LEG}_ALPHA</code>)"이라고 하지만, 현재 RL 저장소의 AGENTS.md 는 "정책은 필터 없이(UNFILTERED) 학습된다"고 적고 있으며 저장소 코드에서 행동 저역통과 구현을 찾을 수 없다. 이 시뮬레이터는 실제 로봇과 같도록 런타임 기본값(0.9, 0.5/0.7)을 쓰되 설정에서 바꿀 수 있게 한다.</div>

<h3>6.6 필터</h3>
<h4>행동 저역통과 (1차)</h4>
<div class="formula">target_j ← α · target_j + (1 − α) · target_j(이전 틱)
머리 4관절: α = 0.5 (head_lowpass) · 다리 10관절: α = 0.7 (legs_lowpass) · 입: 필터 없음</div>
<p>α = 1.0 이면 통과(꺼짐)다. 롤러 모드도 같은 값을 쓴다.</p>
<h4>명령 EMA</h4>
<div class="formula">cmd ← cmd + α · (target − cmd)    (틱마다)
cmd_alpha = 0.2 (트위스트) · head_alpha = 0.2 (머리 목표와 몸통 자세)</div>
<p>스틱을 확 꺾으면 보행이 따라갈 수 있는 램프가 된다. 롤러 모드는 여기에 축별 가속 한계를 더해 <code>accel_vx = 1.0 m/s²</code>(전진↔후진 전환에 약 1초)를 둔다. 맨 EMA 의 4분의 1초 만에 방향을 바꾼 롤러는 넘어졌다.</p>
<h4>Deadman</h4>
<p>속도 의도가 <b>500 ms</b>(<code>deadman_ms</code>) 동안 오지 않으면 속도 명령을 0 으로 만든다. <b>멈춤이지 이완(limp)이 아니다.</b> 통신을 잃은 이족 로봇의 안전 상태는 서 있는 것이다. 각 의도 슬롯에는 타임스탬프가 붙어 있어 루프는 "값이 무엇인가"보다 "얼마나 오래되었나"를 묻는다. 트위스트와 머리는 별개의 슬롯이므로 게임패드가 몸을, 다른 클라이언트가 머리를 동시에 몰아도 서로의 갱신을 덮어쓰지 않는다.</p>

<h3>6.7 안전 장치</h3>
<h4>넘어짐 판정 (보고 전용)</h4>
<p>투영 중력의 z 가 <b>−0.5</b>(<code>fall_gravity_z</code>, 직립 −1.0, 옆으로 누우면 0 근처)보다 크고 그 상태가 <b>200 ms</b> 지속되면 <code>fallen</code> 이다. 이 판정은 <b>아무것도 막지 않는다</b>. 넘어진 로봇도 enable, init, 주행, 스킬이 똑같이 된다. 넘어졌을 때가 바로 그런 호출이 필요한 때이기 때문이다. 이전 버전에 있던 <code>fall_limp</code> 게이트와 자동 일어서기는 "복구가 우회해야 하는 안전 규칙은 규칙이 아니다"라는 이유로 제거되었다.</p>
<h4>Limp-fall: 넘어지는 중을 예측</h4>
<p>중력이 −0.5 를 200 ms 넘었다면 이미 바닥에 있다. 착지를 부드럽게 하려면 더 일찍 알아야 하므로, <code>duck_control::fall</code> 은 위치가 아니라 <b>변화율</b>을 본다. 투영 중력은 몸통과 함께 회전하므로 그 시간 미분은 자이로로 정확히 계산된다.</p>
<div class="formula">ġ = −ω × g
g(t + T) ≈ g + ġ · T,   T = 300 ms (limp_fall_lookahead_ms)
발동 조건: g_z &gt; −0.90 (이미 약 26° 기울어짐, limp_fall_tilt_z)
          ∧ 회복이 아니라 계속 넘어가는 중
          ∧ 예측 g_z &gt; −0.5 (limp_fall_predict_z)
          … 3틱(60 ms, limp_fall_debounce_ms) 연속</div>
<p>SFLP 쿼터니언을 미분하면 필터 지연이 더해지므로 자이로를 쓴다. 예측기는 <b>서 있을 때만 무장</b>된다(기울기 게이트 안에 200 ms, <code>limp_fall_arm_ms</code>). 발동하면 다음 순서를 밟는다.</p>
<ol>
<li>게인을 <b>50</b> 으로 낮추고 관절이 밀리는 대로 따라가게 해 이완 상태로 착지.</li>
<li>자이로가 <b>1.0 rad/s</b> 미만으로 <b>200 ms</b> 유지되면(또는 최대 <b>1500 ms</b>) 정지로 본다.</li>
<li>게인 160 으로 <b>600 ms</b> 동안 서기 자세로 램프.</li>
<li>정책에 넘긴다. 트위스트는 계속 0 이었으므로 서기 네트워크(기본 구성에서는 명령 0 의 velstand)가 일어서기를 한다.</li>
<li>정책이 <b>3000 ms</b> 안에 세우지 못하면 자세 램프부터 다시, 최대 <b>3회</b>. 그래도 안 되면 정책을 끄고 home 자세로 "주차"했다가, 사람이 세워 1000 ms 동안 똑바로 가만히 있으면 정책이 다시 맡는다.</li>
</ol>
<p>오탐은 로봇이 <i>스스로 만든</i> 넘어짐이므로 딱딱한 착지보다 나쁘다. 그래서 기본값은 일부러 늦은 쪽에 있다.</p>
<h4>들어 올림 감지 (pickup)</h4>
<p>정책은 발이 땅에서 떨어졌는지 모른다. 작은 분류기(<code>models/pickup_detector.onnx</code>, 시뮬레이션에서만 학습)가 지난 1초의 자이로·중력·관절 위치/속도·직전 목표를 보고 손에 들려 있을 확률을 낸다. <b>0.8 초과가 100 ms</b> 이면 정책을 멈추고 300 ms 동안 "pause 자세"(보행 정책의 평균 서기 자세)로 램프한다. 멈춘 지 300 ms 가 지난 뒤 <b>0.35 미만이 80 ms</b> 이면 돌려준다. 보행/서기 네트워크에만 적용되며 롤러 모드는 감시하지 않는다.</p>
<h4>배터리 방전 종료</h4>
<p>평활 전압이 6.6 V 에 도달하면 로봇을 앉히고 보드를 끈다(3.3절).</p>

<h3>6.8 정책 우선순위와 스킬</h3>
<div class="formula">roulade &gt; kick &gt; ground pick &gt; sit/rise &gt; stand(|twist| ≤ 0.05 또는 강제) &gt; walk</div>
<p>보행과 서기는 속도 명령의 크기로 고르고(<code>DEFAULT_STANDING_THRESHOLD = 0.05</code>, stand 네트워크가 있을 때만), 스킬은 명시적 요청으로만 고른다. <b>한 번에 한 동작</b>만 허용된다. ground pick, 스킬, 앉기, 일어서기는 다른 동작이 진행 중이면(앉는 중 포함) 거부된다. 각 스킬은 학습된 시작 자세(<code>entry_pose</code>: standing 또는 seated)에서만 시작한다. 거부는 <code>robot.do</code> 가 즉시 이유와 함께 답한다.</p>
<h4>스킬 명령 인코딩</h4>
<table class="t">
<thead><tr><th>인코딩</th><th>트위스트 슬롯</th><th>사용 정책</th><th>타이밍</th></tr></thead>
<tbody>
<tr><td><code>constant</code> (기본)</td><td>창 동안 고정 트위스트(대개 [0,0,0]), 머리·몸통 0</td><td>킥, roulade, 커뮤니티 one-shot</td><td>킥 0.5 s, roulade 1.0 s(버튼 유지 시 연속; 요청이 150 ms 안에 다시 오면 "누르고 있음")</td></tr>
<tr><td><code>phase</code></td><td>[cos 2πφ, sin 2πφ, 0], φ += dt / period</td><td>ground pick, 롤러 crouch</td><td>pick: period 4.0 s, end_phase 0.7 → 2.8 s / crouch: 5.0 s, 0.7 → 3.5 s</td></tr>
<tr><td><code>posture_flag</code></td><td>v_x 슬롯 = 1(앉기) / 0(서기)</td><td>sitstand</td><td>앉기 글라이드(ramp) 2.0 s, 일어서기(unwind/rise) 1.0 s 후 보행 정책이 이어받음</td></tr>
</tbody>
</table>
<p>앉은 상태는 의도적인 정지만 견딘다. 정책을 끄면 진행 중인 동작을 끝내되 앉은 로봇은 그 자리에 유지한다(앉은 로봇이 서기 home 자세로 가려면 뒤로 넘어가야 하므로). relax 나 서보 재부팅은 앉은 상태를 잊는다. 토크를 켤 때 앉아 있는 것으로 읽히면 서기 home 이 아니라 sitstand 의 SIT 키프레임으로 램프한다.</p>

<h3>6.9 상태 출력</h3>
<pre><code>{"method":"robot.state","params":{
  "t":1234.567,
  "move":{"requested":[0.4,0,0],"applied":[0.15,0,0],"limited_by":["max_velocity"]},
  "policy":"walk", "safety":{"fallen":false,"limp":false},
  "loop":{"hz":49.8,"missed":0},
  "battery":{"volts":7.62,"percent":64}
}}</code></pre>
<p>상태 스트림은 일어난 일뿐 아니라 <b>거부된 것</b>도 보고한다(스틱은 앞인데 로봇이 서 있고 이유가 없으면 원격 조종 UI 는 쓸모가 없다). 구독자별로 서버 측에서 데시메이션하므로 10 Hz 대시보드는 50 Hz 디지털 트윈보다 로봇에 부담이 적다. 측정 관절 속도와 부하(<code>velocities</code>, <code>currents_ma</code>)도 기본으로 실린다(버스 비용 0, 프레임 크기 약 10–12 % 증가).</p>
`
  },
  {
    id: 'rl',
    title: '7. 강화학습 (RL)',
    html: `
<h3>7.1 학습 스택</h3>
<p>정책은 <code>microduck_rl</code> 에서 <b>mjlab</b>(MuJoCo Warp 기반, GPU 병렬 시뮬레이션) 위에서 <b>PPO</b>(rsl_rl)로 학습된다. 학습에는 CUDA GPU 가 필요하고, GPU 가 없으면 <code>--hf-jobs</code> 로 Hugging Face Jobs 에서 돌릴 수 있다. 표준 명령은 <code>uv run train Mjlab-Velocity-Flat-MicroDuck --env.scene.num-envs 4096</code> 이며, README 는 4096 환경에서 "쓸 만한 보행까지 약 1–2 시간"이라고 적는다.</p>
<table class="t">
<thead><tr><th>항목</th><th>값</th></tr></thead>
<tbody>
<tr><td>병렬 환경 수</td><td>4096</td></tr>
<tr><td>물리 타임스텝</td><td>0.005 s (200 Hz)</td></tr>
<tr><td>decimation</td><td>4 → 정책 50 Hz (0.02 s)</td></tr>
<tr><td>환경당 롤아웃 스텝</td><td>24 (<code>NUM_STEPS_PER_ENV</code>), 커리큘럼 스텝 = 반복 × 24</td></tr>
<tr><td>Actor / Critic</td><td>MLP (512, 256, 128), ELU, 관측 정규화 켬</td></tr>
<tr><td>행동 분포</td><td>Gaussian, init_std 1.0, scalar std</td></tr>
<tr><td>PPO</td><td>clip 0.2, value_loss_coef 1.0 (clipped), entropy 0.01, epochs 5, mini-batches 4, lr 1e−3 (adaptive, desired_kl 0.01), γ 0.99, λ 0.95, max_grad_norm 1.0</td></tr>
<tr><td>대칭</td><td>mirror loss 계수 0.5 — 기본 꺼짐(<code>ENABLE_SYMMETRY = False</code>)</td></tr>
<tr><td>저장/최대 반복</td><td>save_interval 250, max_iterations 50 000</td></tr>
<tr><td>로그</td><td>wandb 프로젝트 <code>mjlab_microduck</code></td></tr>
<tr><td>예산</td><td>단순 에피소드 기술 약 1000 반복, 보행·복구 4000–6000 반복 (4096 env)</td></tr>
</tbody>
</table>

<h3>7.2 태스크 목록</h3>
<table class="t">
<thead><tr><th>태스크 ID</th><th>지형</th><th>설명</th></tr></thead>
<tbody>
<tr><td><code>Mjlab-Velocity-{Flat,Rough}-MicroDuck</code></td><td>평지/거친 지형</td><td><b>주 태스크</b>: 속도 명령 + 머리 자세 명령 보행</td></tr>
<tr><td><code>Mjlab-VelStand-{Flat,Rough}-MicroDuck</code></td><td>평지/거친 지형</td><td>보행 + 넘어짐 보호 + 복구를 한 정책으로</td></tr>
<tr><td><code>Mjlab-StandUp-{Flat,Rough}-MicroDuck</code></td><td>평지/거친 지형</td><td>엎드림/누움/앉음에서 일어나 서기 유지 + 몸통 자세 제어</td></tr>
<tr><td><code>Mjlab-SitStand-{Flat,Rough}-MicroDuck</code></td><td>평지/거친 지형</td><td>명령에 따른 앉기 ↔ 서기, 머리 조종 가능</td></tr>
<tr><td><code>Mjlab-GroundPick-{Flat,Rough}-MicroDuck</code></td><td>평지/거친 지형</td><td>웅크려 부리 끝으로 바닥 짚고 복귀</td></tr>
<tr><td><code>Mjlab-BallKick-Flat-MicroDuck</code></td><td>평지</td><td>70 mm / 15 g 공을 앞으로 차기(actor 는 공을 보지 못함)</td></tr>
<tr><td><code>Mjlab-Roulade-Flat-MicroDuck</code></td><td>평지</td><td>머리 위로 앞구르기 후 발로 착지</td></tr>
<tr><td><code>Mjlab-Velocity-Flat-MicroDuck-Rollers</code></td><td>평지</td><td>롤러스케이트 속도 추종(발 밑 무동력 바퀴)</td></tr>
<tr><td><code>Mjlab-Velocity-Swizzle-MicroDuck</code></td><td>평지</td><td>대칭 스위즐 스케이팅</td></tr>
<tr><td><code>Mjlab-RollerCrouch-Flat-MicroDuck</code></td><td>평지</td><td>롤러로 미끄러지며 웅크리기</td></tr>
<tr><td><code>Mjlab-RollerSlope-Flat-MicroDuck</code></td><td>경사</td><td>롤러로 경사 내려가기</td></tr>
<tr><td><code>Mjlab-RollerStandUp-Flat-MicroDuck</code></td><td>평지</td><td>바닥에서 바퀴 위로 일어서기</td></tr>
<tr><td><code>Mjlab-Spin-Flat-MicroDuck</code></td><td>평지</td><td>롤러 위 제자리 빠른 회전</td></tr>
</tbody>
</table>
<p>각 주요 태스크에는 <code>-Backlash-</code> 쌍둥이가 있다(4.11절). 공식 기본 보행 <code>velstand.onnx</code>(Hub v9 = v7)는 wandb <code>j4i6yoq2</code> 의 checkpoint 1250, 태스크 <code>Mjlab-VelStand-Rough-Backlash-MicroDuck</code> 에서 나왔다. VelStand 는 배포된 보행(<code>alpha_walking.onnx</code> 의 원본, <code>441tzs6d</code> @ 3750)에서 warm start 했다.</p>

<h3>7.3 관측과 행동</h3>
<p>actor 관측은 61차원(6장의 표와 동일)이고, critic 은 여기에 특권 정보(기저 선속도, 발 접촉 힘, 발 높이, 체공 시간 등)를 더한다. 학습 기본 템플릿이 넣는 지형 높이 스캔(<code>height_scan</code>)은 로봇에 그런 센서가 없으므로 양쪽 모두에서 지운다. 행동은 14차원 관절 위치 오프셋이며 학습에서 <code>scale = 1.0</code> 이다. 명령 슬롯을 쓰지 않는 환경도 슬롯을 지우지 않고 0 으로 채운다(작은 범위로 샘플링). 이 공통 레이아웃이 런타임 정책 교체를 가능하게 한다.</p>
<table class="t">
<thead><tr><th>관측 항</th><th>잡음 (균등)</th><th>지연</th><th>비고</th></tr></thead>
<tbody>
<tr><td>base_ang_vel</td><td>±0.03 (이전 0.2)</td><td>0–1 스텝, 64 스텝마다 재추첨</td><td>IMU 장착 오차 회전 적용</td></tr>
<tr><td>projected_gravity</td><td>±0.01 (이전 0.15)</td><td>0–1 스텝</td><td>IMU 장착 오차 회전 적용</td></tr>
<tr><td>joint_pos (rel)</td><td>±0.001 (이전 0.05)</td><td>-</td><td>엔코더 바이어스 포함(actor 만)</td></tr>
<tr><td>joint_vel</td><td>±0.25 (이전 2.0)</td><td>정확히 1 스텝</td><td>펌웨어 이동평균 반영</td></tr>
<tr><td>last_action, 명령</td><td>-</td><td>-</td><td>-</td></tr>
</tbody>
</table>
<p>"was 3(=60 ms 최악)"이던 IMU 지연은 2026-07 감사에서 "실제 dxl IMU 경로는 빠르다, ±20 ms" 로 줄였다. 관절 관측에서는 <code>passive_*</code> 관절(백래시 힌지, 바퀴, 턱 링크)을 제외해 차원을 14로 맞춘다.</p>

<h3>7.4 명령 분포</h3>
<table class="t">
<thead><tr><th>명령</th><th>범위</th><th>비고</th></tr></thead>
<tbody>
<tr><td>v_x</td><td>−0.4 … +0.4 m/s</td><td>고정 범위(넓히는 커리큘럼 없음)</td></tr>
<tr><td>v_y</td><td>−0.3 … +0.3 m/s</td><td>-</td></tr>
<tr><td>ω_z</td><td>−1.0 … +1.0 rad/s</td><td>±2.0 까지 넓히던 램프가 로봇 능력을 넘어서 1000 반복 이후 성능이 떨어짐 → ±1.0 으로 고정해 회전을 학습 가능하게 함</td></tr>
<tr><td>제자리 회전 버킷</td><td>환경의 15 %</td><td>선속도 0, |ω| ∈ [0.4, 1.0]. 독립 균등 샘플링으로는 제자리 회전이 데이터의 약 2 % 라 학습되지 않았음</td></tr>
<tr><td>서기 환경 비율</td><td>0.02 → 0.25</td><td>커리큘럼: 반복 0/500/750/1000/1500/2000 에서 0.02/0.05/0.1/0.15/0.2/0.25</td></tr>
<tr><td>머리 자세 (4D, HOME 대비)</td><td>최종 neck/head pitch ±1.10, head_yaw ±1.40, head_roll ±0.31 rad</td><td>5단계 커리큘럼(최종값의 5→15→35→65→100 %), 2–5 s 마다 재샘플</td></tr>
<tr><td>몸통 자세 (6D)</td><td>x,y,z ±0.005 m, roll/pitch/yaw ±0.05 rad</td><td>Velocity 에서는 입력 뉴런을 살려 두기 위한 작은 범위, 보상 가중치 0</td></tr>
</tbody>
</table>
<p>AGENTS.md 의 원칙: <b>한 번도 0 이 아닌 적 없는 명령 입력은 영원히 죽은 가중치</b>가 된다. 그래서 모든 명령 슬롯은 0 단계부터 작은 0 아닌 범위를 갖는다. 또 <b>명령 0 행동은 명시적으로 학습</b>시켜야 한다. 균등 샘플링은 배포 시 대기 상태인 "모두 0" 명령을 거의 만들지 않는다.</p>

<h3>7.5 보상 (Velocity 태스크)</h3>
<p>mjlab 기본 속도 태스크 템플릿(<code>make_velocity_env_cfg</code>) 위에 microDuck 설정이 가중치와 파라미터를 덮어쓴다. 아래는 microDuck 설정 파일이 명시적으로 정한 값이다(나머지 항의 기본 가중치는 mjlab 쪽에 있다).</p>
<table class="t">
<thead><tr><th>항</th><th>가중치</th><th>파라미터 / 의도</th></tr></thead>
<tbody>
<tr><td>track_linear_velocity</td><td>+2.0</td><td>std = √0.1</td></tr>
<tr><td>track_angular_velocity</td><td>+2.0</td><td>std = √0.5</td></tr>
<tr><td>head_pose_tracking</td><td>+2.0</td><td>관절별 가우시안 std 0.5, 4관절 평균(부분 추종 = 부분 보상)</td></tr>
<tr><td>upright (trunk_base)</td><td>+2.0</td><td>std² = 0.05. 이전 1.0/0.1 에서는 4° 앞기울임이 스텝당 약 0.05 로 사실상 공짜였음 → 0.19 로 강화</td></tr>
<tr><td>air_time</td><td>+3.0</td><td>창 [0.125, 0.300] s, 명령 임계 0.01</td></tr>
<tr><td>pose (다리 관절만)</td><td>+1.0</td><td>서기 std: hip_yaw 0.1, hip_roll 0.05, hip_pitch 0.15, knee 0.15, ankle 0.1 / 보행 std: 0.3, 0.05, 0.4, 0.4, 0.25. 머리·목은 명령 추종과 싸우지 않도록 제외</td></tr>
<tr><td>foot_clearance / foot_swing_height</td><td>(mjlab 기본)</td><td>목표 높이 0.02 m(끌림 방지, 0.01 에서 상향)</td></tr>
<tr><td>foot_slip</td><td>−0.1</td><td>일부러 약하게: −1.0 은 피벗이 많은 이 로봇의 회전에 너무 제한적</td></tr>
<tr><td>self_collisions</td><td>−1.0</td><td>다리가 몸통 배터리 홀더에 부딪히지 않게</td></tr>
<tr><td>body_ang_vel</td><td>−0.05</td><td>-</td></tr>
<tr><td>angular_momentum</td><td>−0.02</td><td>-</td></tr>
<tr><td>action_rate_l2</td><td>−0.1 → −1.0</td><td>커리큘럼: 반복 0/500/750/1000/1250/1500 에서 −0.1/−0.2/−0.4/−0.6/−0.8/−1.0</td></tr>
<tr><td>head_pose_bias</td><td>0 → 3.0</td><td>1 초 EMA 오차의 L1 (머리 처짐의 DC 성분만 과금). 반복 600/1000/1500 에서 1.0/2.0/3.0</td></tr>
<tr><td>body_pose_tracking_6d</td><td>0</td><td>인프라만 유지(nominal_height 0.095, xy std 0.05, z std 0.02, 각 std 15°)</td></tr>
<tr><td>soft_landing</td><td>제거</td><td>-</td></tr>
</tbody>
</table>
<div class="note"><b>머리 처짐 사례.</b> 머리가 보행 중 약 15° 아래로 처졌다(측정 14.6°). head_pose_tracking 의 std 를 0.1 로 조이자 300 반복 만에 정책이 아예 걷지 않게 되었다(air_time 1.01→0.02, 발 높이 15→2 mm, 엔트로피 10.9→1.9). 280 g(질량의 38 %) 머리는 걸을 때 <i>반드시</i> 흔들리므로 순간 오차를 조이면 피할 수 없는 세금이 되고, 가만히 서 있는 것이 더 높은 점수를 받는다. 피할 수 있는 부분(중력에 의한 DC 처짐)만 1 초 EMA 의 L1 으로 과금하는 것이 해법이었다.</div>

<h3>7.6 도메인 랜덤화</h3>
<table class="t">
<thead><tr><th>대상</th><th>범위</th><th>방식</th></tr></thead>
<tbody>
<tr><td>몸통 CoM</td><td>±3 mm → ±15 mm (커리큘럼 0/500/1000/1500: 3/5/10/15 mm)</td><td>리셋마다, 비누적. ±30 mm 램프는 발 지지 다각형(뒤꿈치가 발목 뒤 20 mm)을 벗어나 후진 균형을 학습 불가능하게 만들었음</td></tr>
<tr><td>머리 조립체 CoM</td><td>±3 mm → ±10 mm</td><td>neck, neck_pitch, yaw_roll_motion, 머리 roll 바디(+ 역사적 이유로 bearing_roll)</td></tr>
<tr><td>몸통 질량·관성</td><td>×0.95 … ×1.05 (함께)</td><td>mjlab <code>pseudo_inertia</code>, 시작 시 고정</td></tr>
<tr><td>관절 마찰</td><td>×0.9 … ×1.1</td><td>BAM 마찰 예산 스케일(<code>friction_scale</code>)</td></tr>
<tr><td>아마추어</td><td>×0.9 … ×1.1</td><td>리셋마다</td></tr>
<tr><td>배터리 전압</td><td>6.5 … 8.2 V</td><td>환경마다(BAM vin)</td></tr>
<tr><td>전압 처짐 이득</td><td>0.0 … 0.2 V/(N·m), 하한 6.0 V</td><td>BAM</td></tr>
<tr><td>명령 지연</td><td>3 … 6 물리 스텝 (15–30 ms)</td><td>BAM 액추에이터 지연</td></tr>
<tr><td>펌웨어 kp</td><td>200 고정</td><td>kp/kd 랜덤화(±15 %/±10 %)는 현재 꺼짐</td></tr>
<tr><td>발바닥 마찰</td><td>0.7 … 1.3</td><td>(0.3, 1.2) 에서 좁힘</td></tr>
<tr><td>IMU 장착 오차</td><td>최대 6°, 무작위 축</td><td>actor 관측(자이로·중력)에만, 환경별 상수</td></tr>
<tr><td>엔코더 바이어스</td><td>±0.015 rad (±0.86°)</td><td>관절별 상수, actor 만</td></tr>
<tr><td>밀기</td><td>±0.3 m/s (x, y), 3–6 s 마다</td><td>±0.5 는 최대 보행 속도(0.4)보다 커서 늘 불안한 회복 보행을 학습시켰음</td></tr>
<tr><td>관절 damping</td><td>(꺼짐)</td><td>BAM 에서는 무효</td></tr>
</tbody>
</table>
<p>AGENTS.md 의 경고: <b>도메인 랜덤화는 리셋 사이에 누적되면 안 된다.</b> 누적되는 CoM 랜덤화기가 몇 달 동안 모든 장기 학습을 망친 적이 있다. mjlab 1.3.0 의 <code>dr.*</code> 연산은 컴파일 시점 기본값을 다시 읽어 본질적으로 비누적이며, 커스텀 함수는 "복원 후 적용"해야 한다.</p>
<h4>거친 지형 (Rough)</h4>
<p>로봇이 발을 1–2 cm 밖에 들지 못하므로 기본 거친 지형보다 훨씬 완만하다. 8×8 m 패치 10행 × 20열, 평지 25 %, 피라미드 계단 25 %(단 높이 0–1.5 cm, 단 폭 0.15 m), 무작위 격자 30 %(0.45 m 셀, 0–1 cm), 피라미드 경사 20 %(경사 0.03–0.10, 약 1.7°–5.7°, 수직 해상도 1 mm). 상자 가장자리의 접촉 불안정(NaN)을 줄이려고 지형 solref 를 0.02→0.04 로 부드럽게 하고, <code>nconmax</code> 35→200, 솔버 반복 10→30, 선탐색 20→50 으로 늘렸다.</p>

<h3>7.7 VelStand: 넘어짐 보호와 복구</h3>
<p>실제 로봇들이 XL330 기어박스를 계속 부러뜨리자, 걷고·서보를 보호하며 넘어지고·부드럽게 일어나는 <b>하나의 정책</b>을 목표로 VelStand 를 다시 만들었다. 서보 보호 비용(모두 깨끗한 보행 중에는 약 0)은 다음과 같다: 서보 하우징 접촉력 2 N 초과(<code>servo_impact</code>), 머리 접촉력 15 N 초과(몸무게의 약 2배; 머리로 밀고 일어나는 준정적 약 7 N 은 무료, 얼굴 박기는 약 60 N 스파이크), 몸통 쉘 20 N 초과, 서보 관절 가속도 300 rad/s² 초과(<code>servo_acc_spike</code>), 0.5 rad/s 미만에서 0.4 N·m 넘게 미는 정체(<code>servo_stall</code>), 몸통 |a_z|(<code>gentle_rise</code>). 넘어짐을 흔한 데이터로 만들기 위해 별도의 topple push(±0.6 → ±1.2 m/s)를 쓴다. v7 부터는 서 있을 때만 body_pose roll/pitch 명령으로 몸통을 기울이는 기능이 alpha_stand 에서 증류(distill)되어 추가되었다.</p>

<h3>7.8 내보내기와 게시</h3>
<ul>
<li><code>scripts/export.py</code> 만이 안전한 경로다. 관측 정규화기를 ONNX 그래프에 굽는다. 학습 중 play 는 정규화기를 어차피 적용하므로 이 버그를 숨긴다. 체크포인트를 손으로 변환하면 런타임에서 정규화되지 않은 관측이 들어간다.</li>
<li>2026-10-27 이후 ONNX 메타데이터에 출처(<code>run_path</code>, <code>task_id</code>, <code>checkpoint</code>, <code>checkpoint_sha256</code>)가, 2026-12 이후 관측 레이아웃 이름(<code>layout</code>)이 실린다.</li>
<li><code>uv run publish</code> 는 그래프가 <code>[1,61] → [1,14]</code> 인지 검사하고(51차원 legacy 는 거부), 그럴듯한 입력으로 돌려 NaN 이나 상수 출력을 거부하며, git·wandb 에서 <code>training</code> 블록을 채운 뒤 Hub 저장소(기본 비공개)에 <code>policy.onnx</code> + 스키마 2 <code>manifest.json</code> + README 를 올린다. 상수 명령 정책만 이렇게 게시할 수 있고, phase/posture_flag 정책은 공식 세트의 몫이다.</li>
</ul>

<h3>7.9 sim2real 교훈 (AGENTS.md 요약)</h3>
<ol>
<li><b>부호 규약을 매번 확인하라.</b> mjlab 기본 비용 함수는 ≥ 0 을 반환하므로 음수 가중치, microDuck 의 자기 부정 함수(<code>*_penalty</code>, ≤ 0)는 양수 가중치다. 반대로 하면 위반에 대한 보상이 되어 정책이 그것을 "농사"짓는다(엉덩이 뛰기, 충돌 앉기). wandb 의 모든 <code>Episode_Reward/&lt;penalty&gt;</code> 는 ≤ 0 이어야 한다.</li>
<li><b>RL 은 보상의 글자를 최적화한다.</b> 덜 지정된 자유도는 반드시 악용된다(구르기 대신 채찍질, 시상면 대신 어깨 구르기, 서기 대신 머리 삼각대). 동작이 무엇인지는 작은 벌점이 아니라 상태 기반 게이트(지지 접촉, 방향 축 검사, 래치)로 정의하라.</li>
<li><b>잭팟 금지.</b> "X 에 도달" 보상은 속도 제한·슬루를 걸어라. 일찍 도착해 매 스텝 받는 보상은 폭력을 산다. 전환 명령은 일정 속도로 섞이는 내부 목표를 추종하게 하라.</li>
<li><b>나쁜 상태에서 양의 보상을 주지 마라.</b> 넘어졌을 때만 주는 보상은 가장 싼 자세로 주차해 농사짓게 한다. 진척의 변화량(예: Δcos(tilt))을 주는 potential 기반 shaping 을 써라.</li>
<li><b>정규화 항은 두 종류다.</b> 동작 자체가 필요로 하는 것을 막는 것(몸통 각속도, 각운동량)은 동적 태스크에서 낮게, 떨림을 잡는 것(action_rate)은 기술을 발견한 <i>뒤에</i> 커리큘럼으로 도입하라.</li>
<li><b>가중치가 아니라 보상 질량을 비교하라.</b> 같은 action_rate 가중치도 양의 보상 스택이 4배 크면 4배 약하다.</li>
<li><b>추종 가우시안 std 는 여전히 신경 쓰는 오차 크기</b>로. 단, 조이기 전에 그 오차가 피할 수 있는 것인지 물어라(머리 처짐 사례).</li>
<li><b>관절이 한계에 붙으면</b> 해당 관절에 qpos 측 한계 근접 벌점을 써라. 넓은 ctrlrange 는 의도된 것(저 kp 서보는 오버슈트가 필요)이다.</li>
<li><b>목표 자세는 안정 평형인지 먼저 시뮬레이션에서 확인하라.</b> 높이만이 아니라 기울기를 보라. 목표 높이는 모델 버전 사이에 들고 다니지 말고 실측하라(5 mm 틀린 STAND_Z 가 며칠을 날렸다).</li>
<li><b>BAM 명령 지연은 정책 세계의 일부</b>다. 지연 없이는 velstand 가 CPU 리허설에서 서 있기만 한다.</li>
<li><b>IMU 랜덤화는 0 중심</b>이라 오차 크기에 대한 내성만 준다. 체계적인 장착 편향은 런타임 보정의 몫이다.</li>
<li><b>25 cm 로봇은 자연스럽게 3.5–5.5 rad/s 로 구른다.</b> 사람 규모의 속도 직관으로 상한을 두지 말고, 충격과 버둥거림(|a_z|, action_rate, 지지 게이트)에 압력을 걸어라.</li>
<li><b>Warm start ≠ resume.</b> 다른 태스크의 체크포인트를 불러오면 스텝 카운터가 복원되어 모든 커리큘럼이 1 반복째에 최종 단계로 점프한다. <code>MICRODUCK_WARM_START=1</code> 로 0 부터 다시 센다.</li>
<li><b>측정하고 나서 이론을 세워라.</b> "실패한" 학습은 먼저 실제 체크포인트를 헤드리스로 평가하라. 영상도 보고, 어느 geom/축이 닿는지도 확인하라.</li>
<li><b>항상 5반복 64환경 스모크 테스트</b>를 먼저 돌려라. 설정 오류의 약 95 % 를 몇 센트로 잡는다.</li>
</ol>
`
  },
  {
    id: 'software',
    title: '8. 소프트웨어 아키텍처',
    html: `
<h3>8.1 데몬 구성</h3>
<p>보드 위에서는 여러 데몬이 Unix 소켓으로 대화한다. 하나(<code>robotd</code>)가 로봇을 구동하고, 셋(<code>configd</code>, <code>updaterd</code>, <code>btd</code>)은 <code>robotd</code> 가 죽어도 살아남는 복구 경로이며, 나머지는 아무것도 소유하지 않는 전송 계층과 센서다.</p>
<table class="t">
<thead><tr><th>서비스</th><th>소유</th><th>수신</th><th>연결 대상</th></tr></thead>
<tbody>
<tr><td><code>robotd</code></td><td>모터 제어, 센싱, 정책, 안전, <code>robot.health</code></td><td><code>/run/robotd.sock</code></td><td>Dynamixel 버스</td></tr>
<tr><td><code>configd</code></td><td>Wi-Fi, 로봇 식별·이름, 페어링 PIN, 게임패드 본딩, 재부팅</td><td><code>/run/configd.sock</code></td><td>D-Bus 의 BlueZ, NetworkManager</td></tr>
<tr><td><code>updaterd</code></td><td>릴리스 검증·설치·교체·건강 게이트·롤백</td><td><code>/run/updaterd.sock</code></td><td>GitHub 릴리스, systemctl, robotd</td></tr>
<tr><td><code>btd</code></td><td>없음 — API 일부의 BLE 전송</td><td>BLE GATT 서비스</td><td>robotd, configd, updaterd</td></tr>
<tr><td><code>padd</code></td><td>없음 — 게임패드 전송</td><td><code>/run/padd/pad.sock</code></td><td>robotd</td></tr>
<tr><td><code>netpadd</code></td><td>없음 — LAN UDP 게임패드</td><td>UDP</td><td>robotd</td></tr>
<tr><td><code>autod</code></td><td>없음 — 자율 행동 두뇌(의도 클라이언트)</td><td>-</td><td>robotd, tofd</td></tr>
<tr><td><code>mediad</code></td><td>카메라·오디오 파이프라인, WebRTC, 원격 접속</td><td>TCP :8080(콘솔, PNG <code>/frame</code>), :8443(시그널링), <code>/run/mediad/media.sock</code></td><td>robotd, configd, updaterd</td></tr>
<tr><td><code>tofd</code></td><td>머리 ToF 센서 8×8 깊이 행렬</td><td><code>/run/tofd/tof.sock</code></td><td>HAT I²C 또는 beta SPI</td></tr>
<tr><td><code>mapd</code></td><td>온보드 지도와 그 안의 위치</td><td><code>/run/mapd/map.sock</code></td><td>robotd, tofd (구독만)</td></tr>
<tr><td><code>nfcd</code></td><td>NFC 태그 읽기·쓰기</td><td>-</td><td>SPI/USB 리더</td></tr>
<tr><td><code>robotctl</code></td><td>없음 — CLI, 고장 난 로봇에서도 동작해야 함</td><td>-</td><td>모든 소켓</td></tr>
</tbody>
</table>
<p>릴리스는 패치가 아니라 통째로 교체된다. 빌드는 <code>/opt/robot/daemon/releases/&lt;version&gt;/</code> 디렉터리로 들어오고, <code>updaterd</code> 가 서명을 검증한 뒤 <code>current</code> 심볼릭 링크를 옮기고 유닛을 재시작하고 <code>robotd</code> 에게 건강한지 묻는다. 아니면 스스로 이전 릴리스로 되돌린다. 로봇별 설정은 <code>/etc/robot/robotd.toml</code>(이미지/설치 기본) 위에 <code>/var/lib/robot/robotd.toml</code>(이 로봇에서 바꾼 키만)을 키 단위로 겹친 두 층 구조다. 정책 파일은 릴리스 바깥의 <code>/opt/robot/policies/current</code> 에 있어, 보행을 다시 학습해도 데몬 릴리스가 필요 없다.</p>

<h3>8.2 JSON-RPC 계약</h3>
<p>모든 클라이언트(앱, 콘솔, 게임패드, 스크립트)는 정확히 같은 호출을 보낸다. 형식은 <b>JSON-RPC 2.0, 한 줄에 한 객체(NDJSON)</b> 이고, 메시지 계열이 두 어휘에 정확히 대응한다. 연속적인 의도는 응답 없는 <b>알림</b>(id 없음, 마지막 작성자 우선), 이산적인 요청은 <b>응답이 있는 요청</b>이다.</p>
<pre><code>// 연속: 알림
{"jsonrpc":"2.0","method":"robot.move","params":{"vx":0.2,"vy":0.0,"vyaw":0.4}}
{"jsonrpc":"2.0","method":"robot.head","params":{"neck_pitch":0.35,"head_pitch":0.35,"head_yaw":0.0,"head_roll":0.0}}
// 이산: 요청
{"jsonrpc":"2.0","id":7,"method":"robot.stop"}
{"jsonrpc":"2.0","id":8,"method":"robot.enable","params":{"on":true}}</code></pre>
<p>WebRTC 로 가면 알림은 비신뢰 <code>teleop</code> 채널, 요청은 신뢰 <code>control</code> 채널로 간다. 메서드 이름은 <code>duck_ipc_proto::method</code> 에 정의된다.</p>
<table class="t">
<thead><tr><th>네임스페이스</th><th>메서드</th></tr></thead>
<tbody>
<tr><td>로봇 동작</td><td><code>robot.move</code>, <code>robot.head</code>, <code>robot.look</code>, <code>robot.pose</code>, <code>robot.mouth</code>, <code>robot.stop</code>, <code>robot.enable</code>, <code>robot.init</code>, <code>robot.relax</code>, <code>robot.rest</code>, <code>robot.do</code>, <code>robot.rebootMotors</code>, <code>robot.shutdown</code></td></tr>
<tr><td>상태</td><td><code>robot.subscribe</code>(→ <code>robot.state</code> 스트림), <code>robot.health</code>, <code>robot.safeToRestart</code>, <code>robot.modelApi</code>, <code>robot.model</code>, <code>robot.mode</code>, <code>robot.setMode</code></td></tr>
<tr><td>정책</td><td><code>robot.policies</code>, <code>robot.loadPolicy</code>, <code>robot.reloadPolicies</code>, <code>policy.check</code>, <code>policy.install</code>, <code>policy.fetch</code>, <code>policy.search</code></td></tr>
<tr><td>행동·놀이</td><td><code>robot.sound</code>, <code>robot.volume</code>, <code>robot.setVolume</code>, <code>robot.flashlight</code>, <code>robot.theremin</code>, <code>robot.laserTrack</code>, <code>robot.soccer</code>, <code>robot.autonomous</code>, <code>robot.chorale</code></td></tr>
<tr><td>기록</td><td><code>robot.vetbook</code>, <code>robot.vetbookNote</code>, <code>robot.vetbookTally</code>, <code>vetbook.share</code></td></tr>
<tr><td>업데이트</td><td><code>update.check</code>, <code>update.apply</code>, <code>update.rollback</code>, <code>update.resetToGolden</code>, <code>update.select</code>, <code>update.pin</code>, <code>update.status</code>, <code>update.listInstalled</code>, <code>update.log</code>, <code>update.show</code>, <code>update.subscribe</code>/<code>update.progress</code>, <code>os.status</code>, <code>os.check</code>, <code>os.apply</code>, <code>os.switch</code></td></tr>
<tr><td>미디어·기타</td><td><code>media.frame</code>, <code>media.laser</code>, <code>media.ball</code>, <code>media.detect</code>, <code>photo.*</code>, <code>nfc.read</code>, <code>nfc.write</code>, <code>detector.check</code>, <code>detector.install</code>, <code>account.login/status/logout</code>, <code>telemetry.status/set</code>, <code>hello</code></td></tr>
</tbody>
</table>
<p>업데이트 경로(<code>updaterd</code>)는 질문만 할 수 있고 모터를 명령할 수 없다. <code>robotd</code> 가 시작될 때 로봇을 움직이지 않으므로, <code>robot.init</code>(home 자세로 램프)과 <code>robot.relax</code>(토크 끄기)는 명시적 요청이다.</p>

<h3>8.3 정책 매니페스트 (스키마 2)</h3>
<p>매니페스트는 두 가지 모양에 같은 어휘를 쓴다. 단일 정책 저장소(<code>&lt;user&gt;/microduck-&lt;name&gt;</code>, 최상위에 필드)와 공식 세트(<code>policies[]</code> 배열의 항목마다 같은 필드 + <code>file</code>). <b>없는 필드는 증거가 아니다.</b> 로봇은 존재하면서 틀린 주장에 대해서만 정책을 거부한다.</p>
<h4>kind: 누가 정책을 끝내는가</h4>
<table class="t">
<thead><tr><th>kind</th><th>의미</th><th>결과</th></tr></thead>
<tbody>
<tr><td><code>episodic</code></td><td><code>duration_s</code> 동안 돌고 스스로 안전한 자세로 돌아옴</td><td>명령이 상수이면 스킬(one-shot)</td></tr>
<tr><td><code>perpetual</code></td><td>그만하라고 할 때까지 — 보행, 또는 사람이 끝내야 하는 자세</td><td>슬롯의 보행(<code>policy load</code>), 또는 <code>unwind_s</code> 가 있으면 <code>--hold</code> 스킬</td></tr>
<tr><td><code>scripted</code></td><td>에피소드형이지만 데몬이 도중에 명령을 바꿀 수 있음</td><td>sitstand. 데몬이 타이밍을 읽음</td></tr>
</tbody>
</table>
<h4>주요 필드</h4>
<table class="t">
<thead><tr><th>필드</th><th>의미</th></tr></thead>
<tbody>
<tr><td><code>schema_version</code></td><td>2 (1 의 상위 집합)</td></tr>
<tr><td><code>model_api</code></td><td>필요한 데몬 API. legacy 피드포워드 1, LSTM 순환 2, mouth 패밀리 3. 데몬보다 새로우면 거부</td></tr>
<tr><td><code>obs_len</code> / <code>action_len</code></td><td>61/14 또는 65/15. 혼합 거부</td></tr>
<tr><td><code>robot</code></td><td><code>model: "microduck"</code>(다른 로봇이면 거부), <code>hw_rev: 1</code>, <code>servos: "xl330"</code>, <code>control_hz: 50</code></td></tr>
<tr><td><code>name</code>, <code>description</code></td><td>클라이언트가 부르는 이름(기본: 파일 stem), 한 줄 설명(신뢰하지 않음)</td></tr>
<tr><td><code>duration_s</code>, <code>chain</code>, <code>action_scale</code>, <code>unwind_s</code>, <code>ramp_s</code></td><td>스킬 타이밍과 튜닝</td></tr>
<tr><td><code>mode</code>, <code>slot</code>, <code>entry_pose</code></td><td>walk/roller, 보행 슬롯, standing/seated 시작 자세</td></tr>
<tr><td><code>command.encoding</code></td><td><code>constant</code> / <code>phase</code> / <code>posture_flag</code> (6.8절)</td></tr>
<tr><td><code>command.idle</code>, <code>command.period_s</code>, <code>command.end_phase</code>, <code>command.sit</code>/<code>stand</code>/<code>slot</code></td><td>인코딩별 값</td></tr>
<tr><td><code>training</code>, <code>eval</code></td><td>출처(task_id, repo, commit, branch, dirty, run, checkpoint, exported)와 평가 메모</td></tr>
</tbody>
</table>
<p>스키마 1 에서 <code>scripted</code> 는 "데몬이 명령을 생성함"을 뜻했고 ground pick 에 붙어 있었다. 스키마 2 는 그 의미를 <code>command.encoding</code> 으로 옮기고, <code>scripted</code> 를 중단 가능한 에피소드형(sitstand)으로 바꿨다.</p>

<h3>8.4 공식 시뮬레이션: robotd --sim 과 RemoteIo</h3>
<p>런타임 저장소에는 MuJoCo 를 쓰는 공식 시뮬레이션이 있다(<code>scripts/duck-sim</code>). 목표는 목업이나 테스트 하네스가 아니라 <b>같은 바이너리, 같은 유닛, 같은 robotctl</b>로 개발할 수 있는 쌍둥이다. 경계는 <code>duck_control::io::RobotIo</code> 트레이트 하나다.</p>
<pre><code>fn read(&amp;mut self) -&gt; Result&lt;Sensors&gt;;            // 관절 + IMU, 한 트랜잭션
fn write(&amp;mut self, targets: &amp;JointTargets) -&gt; Result&lt;()&gt;;
fn set_gain(&amp;mut self, kp: u16) -&gt; Result&lt;()&gt;;
fn set_torque(&amp;mut self, on: bool) -&gt; Result&lt;()&gt;;
fn slow_sensors(&amp;mut self) -&gt; Result&lt;SlowSensors&gt;;  // 전압, 관절별 온도</code></pre>
<p>구현은 셋이다. 실기의 <code>DynamixelIo</code>, 테스트용 <code>FakeIo</code>(스크립트된 샘플, 동결·실패 주입), 그리고 시뮬레이터용 <code>RemoteIo</code>. 이 트레이트 위의 모든 것(50 Hz 루프, ONNX 정책, Safety, 넘어짐 검출, 오도메트리, 기구학, 모든 IPC)은 바뀌지 않는다.</p>
<h4>바디 프로토콜</h4>
<ul>
<li><b>TCP</b>, 줄 단위 JSON, 호출마다 요청 하나·응답 하나. Unix 소켓 경로는 약 108 바이트로 제한되고, 시뮬레이터는 컨테이너나 VM 바깥에서도 닿아야 하므로 TCP 를 쓴다.</li>
<li>틱 하나가 약 1 KB(50 Hz 에서 50 KB/s)라 JSON 비용은 무시할 만하고, <code>nc</code> 로 읽을 수 있다는 이점이 크다.</li>
<li><code>TCP_NODELAY</code>: Nagle 이 작은 쓰기를 최대 약 40 ms(틱의 두 배) 지연시키면 느린 시뮬레이터처럼 보이기 때문이다.</li>
<li>요청: <code>{"op":"hello","protocol":1,"joints":15}</code>, <code>{"op":"read"}</code>, <code>{"op":"write","targets":[…15…]}</code>, <code>{"op":"gain","kp":…}</code>, <code>{"op":"torque","on":…}</code>, <code>{"op":"slow"}</code>. 프로토콜 버전(현재 1)은 양방향으로 검사한다.</li>
<li>시뮬레이터는 <b>로봇 자신의 단위</b>로 보고한다: 라디안, rad/s, mA, 그리고 이미 몸통 좌표계로 변환된 IMU.</li>
<li>응답 타임아웃 200 ms. 죽은 시뮬레이터는 한 틱의 오류일 뿐이고, 다음 호출에서 다시 연결한다(제어 루프가 곧 재시도 타이머).</li>
</ul>
<p>시뮬레이터 쪽 절반은 <code>microduck_rl</code> 의 <code>duck-body</code> 가 맡는다. 여러 마리 오리를 컨테이너로 띄우면 BLE 대신 "ether" 프로세스가 몸체 사이 거리로 RSSI 를 계산해 존재 신호를 전달하며, 네 마리가 합창(chorale)을 부르는 것까지 측정되었다. 기록된 성능은 MuJoCo 몸체에 대해 "50.0 of 50.0 Hz · 0 missed" 다.</p>
`
  },
  {
    id: 'simulator',
    title: '9. 이 시뮬레이터의 구조',
    html: `
<h3>9.1 목표</h3>
<p>이 웹 시뮬레이터는 브라우저만으로 microDuck 을 공식 자산과 공식 정책 그대로 돌려 보는 것을 목표로 한다. 설계 원칙은 세 가지다. (1) <b>공식 MJCF 와 공식 ONNX 를 수정 없이</b> 쓴다. (2) 정책이 보는 세계를 학습·런타임과 같게 만든다: 같은 물리 주기, 같은 서보 모델(BAM M6), 같은 명령 지연, <code>duck-control</code> 과 바이트 단위로 같은 61차원 관측. (3) 실기에서만 보이던 전기적 현상(배터리 처짐, 서보 전류, 버스 패킷)을 눈으로 볼 수 있게 한다.</p>

<h3>9.2 구성 요소</h3>
<table class="t">
<thead><tr><th>계층</th><th>구현</th><th>역할</th></tr></thead>
<tbody>
<tr><td>물리</td><td>MuJoCo WASM (<code>@mujoco/mujoco</code> 4.1), <code>src/sim/engine.js</code></td><td>공식 MJCF 로드(가상 파일시스템에 XML·메시 기록), 장면 합성, <code>mj_step</code></td></tr>
<tr><td>서보</td><td><code>src/sim/bam.js</code> (<code>BamServoBank</code>, <code>CommandDelay</code>)</td><td>관절별 BAM M6 를 JavaScript 로 재구현</td></tr>
<tr><td>정책</td><td>onnxruntime-web</td><td>공식 ONNX(<code>velstand</code>, <code>alpha_*</code>, 킥, roulade, roller 등) 추론</td></tr>
<tr><td>제어</td><td>duck-control/robotd 의 JS 포트</td><td>관측 생성, 정책 선택, 행동 매핑, 필터, 안전, 스킬 스케줄</td></tr>
<tr><td>전기</td><td>배터리·전류·버스 모델</td><td>전압 처짐, 서보별 전류, Protocol 2.0 패킷과 CRC</td></tr>
<tr><td>장면</td><td><code>src/sim/scenes.js</code></td><td>로봇 변형(walk/groundcontact/rollers/backlash)과 시나리오</td></tr>
<tr><td>렌더링</td><td>three.js</td><td>데시메이션된 메시(CC BY-NC-SA 4.0, 1.5절)</td></tr>
</tbody>
</table>

<h3>9.3 시간 구조</h3>
<div class="formula">물리 타임스텝 = 5 ms · 제어 틱당 4 서브스텝 → 50 Hz 제어 루프</div>
<p>제어 틱마다: 센서 읽기 → 관측 생성 → ONNX 추론 → 목표 계산 → (4번 반복) [명령 지연 큐 → BAM 토크·마찰 계산 → <code>data.ctrl</code> / <code>model.dof_frictionloss</code> 기록 → <code>mj_step</code>]. 명령 지연은 학습과 같이 매 물리 스텝 [3, 6] 스텝에서 균등 추첨한다. 브라우저 프레임 속도와 물리 시간은 분리되어 있으며, 실시간 배율을 조절할 수 있다.</p>

<h3>9.4 서보: BAM M6 의 관절별 재구현</h3>
<ul>
<li>MJCF 의 <code>&lt;position&gt;</code> 액추에이터를 로드 시 motor 로 바꾸고(gear 1, 힘 범위 ±vin·kt/R), 관절 damping·frictionloss 를 비운 뒤 <code>dof_armature</code> 에 BAM 아마추어를 쓴다(4.10절).</li>
<li>매 물리 스텝: <code>V_eff = max(vin − k·Σ|τ_prev|, 6.0)</code> → 듀티(<code>kp_fw = 200</code>, <code>error_gain = (4096/2π)/(256·885)</code>) → 메탈 기어 관절은 공급 전류 1 A 듀티 창, 플라스틱은 제한 없음 → ±1 클램프 → <code>τ = kt·V/R − kt²·q̇/R</code> 를 <code>data.ctrl</code> 에.</li>
<li>같은 스텝에서 τ_m(<code>qfrc_actuator</code>), τ_e(<code>−qfrc_bias + qfrc_constraint − DOF 마찰 제약 힘</code>), q̇ 로 M6 마찰 예산을 계산해 <code>model.dof_frictionloss</code> 에 쓴다.</li>
<li>메탈 기어: <code>(left|right)_hip_pitch</code>, <code>(left|right)_knee</code>, <code>neck_pitch</code> (<code>xl330m288t-MG</code> m6). 나머지는 <code>xl330</code> m6.</li>
<li>비교용으로 MJCF 기본 PD(<code>kp 0.55, damping 0.053, frictionloss 0.0048, armature 0.0018, forcerange ±0.96</code>) 모드를 둔다.</li>
</ul>

<h3>9.5 관측과 정책</h3>
<p>관측은 <code>duck_control::obs::Observation::build</code> 를 그대로 따른다. 자이로는 IMU 사이트의 몸통 좌표계 각속도, 투영 중력은 몸통 쿼터니언의 역회전으로 (0, 0, −1) 을 돌린 값이며, 둘 다 실기처럼 3샘플 중앙값을 거친다. 관절 위치는 <code>q − DEFAULT_POSITION</code>, 속도는 관절 속도, last_action 은 원시 출력, 명령 13개는 vx, vy, vyaw, neck_pitch, head_pitch, head_yaw, head_roll, x(0), y(0), z, roll, pitch, yaw(0) 순서다. 정책 선택 우선순위, 서기 임계 0.05, 스킬 인코딩(phase, posture_flag), action scale 0.9, 저역통과 0.5/0.7, 명령 EMA 0.2, deadman, 전압 적응은 6장의 런타임 기본값을 쓰되 설정 패널에서 바꿀 수 있다(학습 기본 scale 1.0·무필터와 비교하는 용도, 6.5절 주의 참고).</p>

<h3>9.6 전기 시스템 시뮬레이션</h3>
<ul>
<li><b>배터리</b>: 2S NP-F550 을 개방 전압 곡선 + 내부 저항으로 모델링하고, 충전 상태를 적분한다. 서보 쪽 실효 전압에는 BAM 의 처짐 식을 함께 쓴다. 팩 용량과 내부 저항 값은 공식 소스에 없으므로 <b>시뮬레이터의 가정값</b>이다. 배터리 %와 LED 게이지는 런타임 매핑(6.6–8.2 V 선형, 70/40/15/5 %)을 쓴다.</li>
<li><b>서보 전류</b>: 위상 전류 <code>I = (V − kt·q̇)/R</code>, 공급 측 보고 전류 <code>|d|·I</code>. 이를 <code>present_current</code>(mA)로 노출한다. 온도는 표시용 단순 열 모델이며 공식 수치가 아니다.</li>
<li><b>Dynamixel 버스</b>: 틱마다 실제 프레임을 만든다. Fast Sync Read(0x8A, 주소 124, 12 B, IMU 200 을 첫 번째로) 요청과 응답, Goal Position Sync Write(0x83, 주소 116, 4 B), 초당 1회 전압·온도 읽기(144–146). CRC-16(0x8005)을 실제로 계산하며, 1 Mbps·10 비트/바이트로 버스 점유 시간을 표시한다.</li>
<li><b>레지스터 표현</b>: 위치 <code>count = (θ + π)·4096/2π</code>(무릎은 homing offset −512 반영), 속도 0.229 rpm/count, 전압 0.1 V/count, 자이로 17.5 mdps/LSB, 쿼터니언 half-float.</li>
</ul>

<h3>9.7 시나리오</h3>
<table class="t">
<thead><tr><th>시나리오</th><th>구현 요지</th></tr></thead>
<tbody>
<tr><td>평지</td><td>기본 평면, 발바닥 마찰 1.0</td></tr>
<tr><td>거친 지형</td><td>학습의 Rough 설정을 축소한 무작위 격자(0–1 cm)·작은 계단</td></tr>
<tr><td>경사</td><td>학습 범위(약 1.7°–5.7°)와 그 이상</td></tr>
<tr><td>계단/단차</td><td>최대 1.5 cm 단(학습 상한)부터 그 이상까지</td></tr>
<tr><td>얼음/저마찰</td><td>발-지면 마찰 계수 축소(학습 범위 0.7–1.3 밖)</td></tr>
<tr><td>공 차기</td><td>70 mm / 15 g 공(<code>ball.xml</code>), 발 앞 배치, 킥 정책</td></tr>
<tr><td>밀기</td><td>몸통 속도 변화(학습 ±0.3 m/s, topple ±0.6–1.2 m/s 참고) 또는 외력 펄스</td></tr>
<tr><td>저전압</td><td>배터리 초기 전압을 6.5 V 근처로, 처짐 이득 증가</td></tr>
<tr><td>백래시</td><td><code>robot_*_backlash.xml</code> 변형(±1°)</td></tr>
<tr><td>센서 잡음</td><td>학습 잡음 범위(자이로 ±0.03, 중력 ±0.01, 관절 ±0.001, 속도 ±0.25), IMU 장착 오차, 엔코더 바이어스</td></tr>
<tr><td>탑재물</td><td>몸통 질량 추가 및 CoM 이동</td></tr>
</tbody>
</table>
<p>시나리오들은 학습 분포 안(재현 확인)과 밖(일반화 한계 관찰)을 모두 의도적으로 포함한다. 분포 밖에서의 실패는 시뮬레이터 버그가 아니라 정책의 한계일 수 있다.</p>

<h3>9.8 알려진 한계</h3>
<ul>
<li>MuJoCo WASM 은 CPU 단일 스레드이며 학습(MuJoCo Warp)과 솔버 설정이 다를 수 있다.</li>
<li>입 관절은 보행 MJCF 에 없어 legacy 패밀리만 완전하게 재현한다.</li>
<li>ToF, 카메라, 오디오, BLE 는 범위 밖이거나 단순화되어 있다.</li>
<li>pickup 분류기, 오도메트리, 자세 판정 등은 선택적으로 포팅된다.</li>
</ul>
`
  },
  {
    id: 'glossary',
    title: '10. 용어집 · 참고 자료',
    html: `
<h3>10.1 용어집</h3>
<table class="t">
<thead><tr><th>용어</th><th>설명</th></tr></thead>
<tbody>
<tr><td>action scale</td><td>정책 출력을 관절 오프셋으로 바꾸는 배율. 런타임 보행 0.9, 롤러 0.8, 서기 1.0</td></tr>
<tr><td>alpha</td><td>현재 microDuck 하드웨어 변형의 이름. 출시 정책은 <code>alpha_*</code></td></tr>
<tr><td>armature</td><td>감속기를 통해 관절에 반사된 회전자 관성(MuJoCo <code>dof_armature</code>)</td></tr>
<tr><td>backlash</td><td>기어 유격. 학습에서 ±1° 무동력 힌지로 모델링</td></tr>
<tr><td>BAM</td><td>Better Actuator Models. Rhoban 의 서보 모델·식별 라이브러리</td></tr>
<tr><td>decimation</td><td>제어 한 번에 도는 물리 스텝 수(여기서는 4)</td></tr>
<tr><td>deadman</td><td>의도가 끊기면(500 ms) 속도를 0 으로 만드는 장치</td></tr>
<tr><td>DEFAULT_POSITION / HOME_FRAME</td><td>관측과 행동의 기준 자세(STAND2)</td></tr>
<tr><td>DR (domain randomization)</td><td>학습 중 물리·센서 파라미터를 무작위화해 실기 차이에 강하게 만드는 기법</td></tr>
<tr><td>duty cycle</td><td>PWM 의 켜짐 비율. XL330 펌웨어 P 루프의 출력</td></tr>
<tr><td>entry_pose</td><td>스킬이 시작할 수 있는 자세(standing/seated)</td></tr>
<tr><td>error_gain</td><td>위치 오차 × kp 를 듀티로 바꾸는 계수 (4096/2π)/(256·885)</td></tr>
<tr><td>Fast Sync Read</td><td>Protocol 2.0 명령 0x8A. 여러 장치가 하나의 상태 패킷으로 응답</td></tr>
<tr><td>friction budget</td><td>BAM 이 매 스텝 계산하는 최대 마찰 토크(<code>dof_frictionloss</code>)</td></tr>
<tr><td>imu_to_dxl</td><td>LSM6DSV16X 를 Dynamixel 버스(ID 200)에 올리는 보드</td></tr>
<tr><td>kind</td><td>매니페스트의 정책 종류: perpetual / episodic / scripted</td></tr>
<tr><td>legacy / mouth 패밀리</td><td>61→14 와 65→15 관측·행동 레이아웃</td></tr>
<tr><td>limp-fall</td><td>넘어지는 중을 예측해 게인을 낮춰 이완 착지 후 일어서는 시퀀스</td></tr>
<tr><td>mjlab</td><td>MuJoCo Warp 기반 GPU RL 프레임워크</td></tr>
<tr><td>M6</td><td>BAM 의 Stribeck·부하 의존·방향성·2차 마찰 모델</td></tr>
<tr><td>PPO</td><td>Proximal Policy Optimization. rsl_rl 구현 사용</td></tr>
<tr><td>projected gravity</td><td>몸통 좌표계로 표현한 중력 방향 단위 벡터</td></tr>
<tr><td>RemoteIo</td><td>robotd 를 MuJoCo 몸체에 연결하는 TCP/JSON <code>RobotIo</code> 구현</td></tr>
<tr><td>roulade</td><td>앞구르기 스킬</td></tr>
<tr><td>SFLP</td><td>LSM6DSV16X 의 온칩 센서 퓨전(game rotation 쿼터니언)</td></tr>
<tr><td>sim2real</td><td>시뮬레이션에서 학습한 정책을 실기로 옮기는 문제</td></tr>
<tr><td>Stribeck</td><td>정지 근처에서 마찰이 커지는 현상</td></tr>
<tr><td>velstand</td><td>보행 + 넘어짐 보호 + 복구를 하나로 묶은 기본 보행 정책</td></tr>
<tr><td>vetbook</td><td>로봇의 평생 기록(<code>/var/lib/robot/vetbook.json</code>)</td></tr>
<tr><td>XL330-M288-T</td><td>ROBOTIS Dynamixel 소형 서보. 메탈/플라스틱 기어 혼용</td></tr>
</tbody>
</table>

<h3>10.2 참고 자료</h3>
<ul>
<li>microDuck 소개·구매: <a href="https://pollen-robotics.com/microduck">pollen-robotics.com/microduck</a></li>
<li>런타임: <a href="https://github.com/pollen-robotics/microduck">github.com/pollen-robotics/microduck</a> (설계 문서 <code>docs/design/</code>, 특히 <code>robotd-design.md</code>, <code>architecture.md</code>, <code>simulation.md</code>, <code>docs/policy-manifest.md</code>)</li>
<li>학습: <a href="https://github.com/pollen-robotics/microduck_rl">github.com/pollen-robotics/microduck_rl</a> (README, AGENTS.md, <code>tasks/microduck_velocity_env_cfg.py</code>, <code>robot/microduck_constants.py</code>)</li>
<li>정책 허브: <a href="https://huggingface.co/pollen-robotics/microduck-policies">huggingface.co/pollen-robotics/microduck-policies</a> (Apache-2.0)</li>
<li>정책 플레이그라운드: <a href="https://huggingface.co/spaces/pollen-robotics/microduck-policy-playground">huggingface.co/spaces/pollen-robotics/microduck-policy-playground</a></li>
<li>BAM: <a href="https://github.com/Rhoban/bam">github.com/Rhoban/bam</a>, 문서 <a href="https://bam.readthedocs.io/en/latest/">bam.readthedocs.io</a></li>
<li>논문: M. Duclusaud, G. Passault, V. Padois, O. Ly, "Extended Friction Models for the Physics Simulation of Servo Actuators", ICRA 2025, pp. 12091–12097 (<a href="https://arxiv.org/pdf/2410.08650v1">arXiv:2410.08650</a>)</li>
<li>mjlab: <a href="https://github.com/mujocolab/mjlab">github.com/mujocolab/mjlab</a></li>
<li>onshape-to-robot: <a href="https://github.com/Rhoban/onshape-to-robot">github.com/Rhoban/onshape-to-robot</a></li>
<li>프로토타입 런타임: <a href="https://github.com/apirrone/microduck_runtime">github.com/apirrone/microduck_runtime</a></li>
<li>3D 메시 라이선스: <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a> — © Pollen Robotics, 이 시뮬레이터는 수정(데시메이션)본을 사용</li>
<li>Dynamixel Protocol 2.0 및 XL330 제어표: ROBOTIS e-Manual</li>
</ul>
`
  }
];
