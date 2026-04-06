# FCM 테스트 도구

로컬에서 FCM을 테스트하는 간단한 웹 도구입니다.

지원 기능:

- 디바이스 토큰으로 직접 전송
- 토픽으로 전송
- 토큰 토픽 구독
- 토큰 토픽 구독 해제

브라우저는 화면만 담당하고, 실제 FCM 호출은 로컬 Node 서버가 Firebase Admin SDK로 처리합니다.

## 실행

아래 파일을 실행하면 됩니다.

```bat
C:\Users\You\Documents\Playground\fcm-web-tester\launch-fcm-web-tester.cmd
```

실행하면:

1. 로컬 서버가 켜집니다.
2. 브라우저 앱 창이 열립니다.
3. 그 창을 닫으면 서버도 같이 종료됩니다.

## 브라우저에서 테스트하는 방법

브라우저 창이 열리면 아래 순서로 테스트하면 됩니다.

### 1. 토큰으로 직접 전송

1. `토큰` 탭을 선택합니다.
2. `디바이스 토큰`에 FCM 토큰을 넣습니다.
3. 필요하면 `Notification 제목`, `Notification 본문`, `이미지 URL`, `Data 페이로드`를 입력합니다.
4. `보내기`를 누릅니다.
5. 아래 `결과` 영역에서 응답 JSON을 확인합니다.

### 2. 토픽으로 전송

1. 먼저 아래 `토픽 구독` 영역에서 토큰을 토픽에 구독시킵니다.
2. 위 전송 영역에서 `토픽` 탭을 선택합니다.
3. `토픽 이름`에 전송할 토픽을 입력합니다.
4. 필요하면 제목/본문/데이터를 입력합니다.
5. `보내기`를 누릅니다.
6. `결과` 영역에서 응답 JSON을 확인합니다.

### 3. 토픽 구독 / 구독 해제

1. `토픽 구독` 영역의 `토픽 이름`에 토픽을 입력합니다.
2. `디바이스 토큰 목록`에 토큰을 입력하고 필요하면 `토큰 추가`로 칸을 늘립니다.
3. `구독` 또는 `구독 해제` 버튼을 누릅니다.
4. `결과` 영역에서 성공 여부를 확인합니다.

## 결과 확인

- 상단 상태가 `준비됨`이면 서비스 계정까지 포함해 정상 연결된 상태입니다.
- 상단 상태가 `확인 필요`면 서버는 켜졌지만 자격 증명을 다시 보는 편이 좋습니다.
- 전송/구독 요청 결과는 화면 아래 `결과` 영역에 JSON으로 표시됩니다.
- `복사` 버튼으로 응답 JSON을 복사할 수 있습니다.

## 서비스 계정 JSON 찾는 순서

런처는 아래 순서대로 서비스 계정 JSON을 찾습니다.

1. 실행 인자로 넘긴 경로
2. `FIREBASE_SERVICE_ACCOUNT_PATH`
3. `GOOGLE_APPLICATION_CREDENTIALS`
4. 앱 폴더의 `service-account.json`
5. 앱 폴더의 `firebase-service-account.json`
6. 앱 폴더의 `*-firebase-adminsdk-*.json`
7. 없으면 직접 경로 입력

예시:

```bat
C:\Users\You\Documents\Playground\fcm-web-tester\launch-fcm-web-tester.cmd "C:\path\to\service-account.json"
```

## 수동 실행

직접 서버를 띄우고 싶으면:

```powershell
cd C:\Users\You\Documents\Playground\fcm-web-tester
$env:FIREBASE_SERVICE_ACCOUNT_PATH="C:\path\to\service-account.json"
node server.js
```

그다음 브라우저에서:

```text
http://127.0.0.1:8787
```

## 참고

- 런처는 Edge, Chrome, Brave 중 하나를 찾아 실행합니다.
- 로그는 `.runtime\logs` 폴더에 저장됩니다.
