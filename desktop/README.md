# 운영 사이트의 개인 GPT 연결

운영 사이트의 소유자 요청은 연결한 PC의 `%LOCALAPPDATA%\Moodrobe\Work` 폴더를 통해 ChatGPT Work에 전달합니다. 이미지 생성에는 GPT-6.2 Astra High, 코디 추천·옷 분석·피팅 검사에는 GPT-6.2 Astra Extra High 예약 작업을 사용합니다. 설치 후 [Work 설정](WORK.md)에 따라 데스크톱 Work의 로컬 작업 두 개를 등록하세요. PC 연결 프로그램은 사진과 결과를 전달합니다.

처음 연결할 때 `connect-pc.ps1 -Mode Prepare`로 발급한 검증용 해시를 Sites의 `MOODROBE_DEVICE_SHA256`에 등록하고 배포합니다. 같은 Windows 사용자로 `connect-pc.ps1 -Mode Install`을 실행하면 연결 프로그램이 시작됩니다. 연결 상태는 `connect-pc.ps1 -Mode Status`로 확인할 수 있습니다.

Windows에 로그인하면 시작프로그램의 **Moodrobe Personal GPT**가 다시 실행됩니다. PC가 꺼져 있는 동안 요청은 최대 두 시간 동안 기다립니다. 자동 시작을 중지하려면 Windows 시작 앱에서 **Moodrobe Personal GPT**를 끄고 로그아웃하세요.

## 118번 로컬 실행본

118버전의 옷장과 피팅 화면을 내 PC에서 실행합니다. 모델과 옷 사진은 이 주소를 연 브라우저의 저장 공간을 사용합니다.

1. 프로젝트 루트에서 의존성을 설치한 뒤 `node desktop/start.mjs`를 실행하세요.
2. 브라우저에서 [개인용 무드로브](http://127.0.0.1:49118/#today)를 열고 모델과 옷을 선택하세요.
3. **AI 피팅 만들기** 또는 모델 등록의 **생성**을 누르세요. 구독 계정으로 로그인한 ChatGPT 데스크톱 앱에서 준비된 요청을 전송하세요.
4. 완성 파일을 받으면 무드로브가 기존의 정면·측면·후면 미리보기를 엽니다. 옷 무늬 확인이 필요하면 사진을 보고 저장을 선택하세요.

앱이 열리지 않으면 대기 창의 **ChatGPT 열기**를 누르세요. **요청 복사**로 같은 PC의 ChatGPT 데스크톱 작업 채팅에 붙여넣을 수도 있습니다. **나중에 이어서**를 선택한 경우 같은 모델과 옷으로 다시 생성하면 진행 중인 요청을 이어갑니다.

사진 생성에 ChatGPT 계정의 이미지 생성 권한이 필요합니다. 의류 분류와 일정 추천은 개인용 실행 시 무드로브의 기본 규칙을 사용합니다. 임시 참고 사진과 결과는 Windows의 `%LOCALAPPDATA%\Moodrobe\ChatGPT-jobs`에 두며, 새 작업을 준비할 때 하루가 지난 작업을 정리합니다.
