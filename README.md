# 🎬 2026 6학년 졸업 영상 제작소

학생들이 **졸업 영상의 제작 스태프**가 되어 직접 **사진·촬영 비하인드를 SNS처럼 공유(Padlet 연동)**하고, 영상에 들어갈 **자막 문구와 배경음악(BGM)을 투표**로 결정하는 참여형 웹앱입니다.

- **프론트엔드 (GitHub Pages)**: `https://jonhyunyoung-sys.github.io/26tgesgraduation/`
- **연동 패들렛 보드**: `https://padlet.com/TGES/padlet-s0266fhgd2uor9dsy0ek` (`우리의 졸업영상 만들기`, ID: `s0266fhgd2uor9dsy0ek`)
- **백엔드 (Google Apps Script 배포 ID)**: `AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi`

---

## ✨ 주요 기능

1. **📸 제작 피드 (SNS · Padlet 양방향 연동)**
   - 웹앱에서 사진·이야기·댓글을 올리면 **Google Drive에 사진이 저장됨과 동시에 패들렛 보드(`우리의 졸업영상 만들기`)에도 자동 게시**됩니다.
   - 반대로 **패들렛 보드에서 직접 올린 사진과 댓글도 웹앱 피드에 그대로 불러와** 함께 보고 댓글·응원(좋아요)을 남길 수 있습니다.
   - 스마트폰·PC에서 올리는 사진은 브라우저에서 자동으로 적정 크기로 압축(최대 1080px JPEG)됩니다.
2. **💬 문구 투표**
   - 오프닝·회상·감사·엔딩 구간별 자막 문구를 제안하고 투표할 수 있습니다.
   - 문구 입력 시 **16:9 영화 자막 미리보기**가 실시간으로 표시됩니다.
3. **🎵 음악 투표**
   - 감동·회상, 신남·하이라이트, 오프닝·엔딩 분위기별로 노래를 추천하고 투표할 수 있습니다.
   - `▶ 유튜브 미리듣기` 버튼으로 후보 곡을 바로 들어볼 수 있습니다.
4. **🎬 제작 현황 & 선생님 관리자 모드 (`⚙️`)**
   - 실시간 1위 문구·음악 조합 미리보기, 영상 구간별 자료 현황, 반별 참여 랭킹을 한눈에 볼 수 있습니다.
   - 선생님 관리자 모드(기본 PIN: `2026`)에서 제작 단계 변경, 상단 공지 수정, 투표 마감/재개, 부적절한 글 숨김/삭제, **투표 결과 요약 복사**가 가능합니다.

> 💡 **보안 안내**: Padlet API 키는 공개 저장소(GitHub)에 절대 저장하지 않고, Google Apps Script의 **스크립트 속성(`PropertiesService`)**에만 안전하게 보관합니다.

---

## 🛠️ Google Apps Script + Padlet API 연결 방법 (선생님용)

기존 배포 ID(`AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi`)를 그대로 사용하려면 아래 순서대로 설정해 주세요.

### 1단계. `Code.gs` 붙여넣기
1. Google Apps Script 프로젝트를 엽니다.
2. 이 저장소의 [`apps-script/Code.gs`](apps-script/Code.gs) 내용을 **전체 복사**하여 편집기의 `Code.gs`에 덮어쓰기 후 저장(`Ctrl+S`)합니다.

### 2단계. 패들렛 API 키 안전하게 등록하기 (스크립트 속성)
1. Apps Script 편집기 왼쪽 메뉴에서 **⚙️ 프로젝트 설정**을 클릭합니다.
2. 맨 아래 **스크립트 속성** 섹션에서 **[스크립트 속성 추가]**를 눌러 아래 두 값을 입력하고 저장합니다.
   - 속성 이름: `PADLET_API_KEY` / 값: *(선생님의 패들렛 API 키)*
   - 속성 이름: `PADLET_BOARD_ID` / 값: `s0266fhgd2uor9dsy0ek`
   > **주의**: API 키는 절대로 GitHub 코드(`js/config.js` 등)에 직접 넣지 마세요!

### 3단계. 초기 DB 생성 및 권한 승인 (최초 1회)
1. 편집기 화면으로 돌아와 상단 함수 선택 드롭다운에서 **`setupInitialDatabase`**를 선택하고 **[실행]**을 누릅니다.
2. 권한 검토 팝업이 뜨면 **고급 > (프로젝트 이름)으로 이동 > 허용**을 눌러 Google Sheets, Google Drive, 외부 API 연결(`UrlFetchApp`) 권한을 승인합니다.
3. 실행 로그에 스프레드시트 URL, 사진 폴더 URL, 그리고 **`패들렛 연동 상태: 우리의 졸업영상 만들기 (...)`**가 출력되면 연동 성공입니다!

### 4단계. 기존 배포 ID 유지하며 새 버전 배포
1. Apps Script 우측 상단 **[배포] > [배포 관리]**를 클릭합니다.
2. 배포 ID `AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi` 항목을 선택하고 **연필(수정) 아이콘**을 누릅니다.
3. 아래처럼 설정한 뒤 **[배포]**를 클릭합니다.
   - **버전**: `새 버전`
   - **다음 사용자 권한으로 실행**: `나(선생님 계정)`
   - **액세스 권한이 있는 사용자**: `모든 사용자`
4. [배포 사이트](https://jonhyunyoung-sys.github.io/26tgesgraduation/)를 새로고침했을 때 상단 배지가 **`🟢 실시간 연결`**, 피드 상단이 **`📌 우리의 졸업영상 만들기 실시간 연동`**으로 바뀌면 완료입니다!

---

## ⚙️ 학급·PIN 커스터마이징

- **반 목록 / 제목 수정**: [`js/config.js`](js/config.js)의 `CLASSES`, `SITE_TITLE`, `SITE_SUBTITLE`을 수정하고 푸시하면 반영됩니다.
- **관리자 PIN 변경**: 자동 생성된 스프레드시트(`2026_졸업영상_제작소_DB`)의 `Settings` 시트에서 `adminPin` 값(`2026`)을 원하는 번호로 바꾸면 즉시 적용됩니다.
