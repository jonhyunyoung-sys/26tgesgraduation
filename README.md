# 📸 퇴계스타그램 — 퇴계초 6학년 졸업 영상 제작소

퇴계초등학교 6학년 학생들이 **인스타그램처럼 친숙한 화면**에서 직접 사진을 꾸며 올리고, 졸업 영상에 들어갈 **자막 문구와 배경음악(BGM)을 투표**로 결정하는 참여형 웹앱입니다.

- **프론트엔드 (GitHub Pages)**: `https://jonhyunyoung-sys.github.io/26tgesgraduation/`
- **연동 패들렛 보드**: `https://padlet.com/TGES/padlet-s0266fhgd2uor9dsy0ek` (`우리의 졸업영상 만들기`, ID: `s0266fhgd2uor9dsy0ek`)
- **백엔드 (Google Apps Script 배포 ID)**: `AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi`

---

## ✨ 주요 기능

1. **🛡️ 이용 전 필수 안전 약속 & 사진 공유 사전 동의서 (`consentModal`)**
   - 처음 접속 시 아래 **5가지 필수 항목**에 모두 체크하고 반·이름을 서명해야 서비스를 이용할 수 있습니다.
     1. 타인 비방 및 욕설 금지
     2. 저격글 및 허위사실 유포 금지
     3. 타인 사진 도용 및 무단 게시 금지
     4. 사진 공유 및 2026 졸업 영상 활용 동의 (함께 찍힌 친구 동의 확인 포함)
     5. 개인정보 보호 및 관리자 삭제·숨김 조치 동의
   - 동의 이력은 Google Sheets의 `ConsentLogs` 시트에 자동 기록됩니다.

2. **📸 퇴계스타그램 피드 (인스타그램 UI + Padlet 양방향 연동)**
   - **스토리 하이라이트 바**, **1:1 정사각형 피드**, **사진 필터(원본·따뜻함·추억필름·선명하게·흑백감성)**, **추천 해시태그 원터치 입력**, **더블탭 좋아요(하트 팝 애니메이션)**을 제공합니다.
   - 게시물·댓글·문구 작성 시 **1차 비속어·비방어 자동 차단 필터**가 동작하며, 학생 누구나 **`🚨` 신고 버튼**으로 부적절한 글을 선생님께 즉시 신고(`Reports` 시트 기록)할 수 있습니다.
   - 사진은 브라우저에서 압축·필터 적용 후 Google Drive에 저장되며 Padlet 보드와 실시간 연동됩니다.

3. **💬 문구 투표 & 🎵 음악 투표 & 🎬 제작 현황**
   - 16:9 영화 자막 실시간 미리보기, 유튜브 미리듣기 링크, 실시간 1위 조합 미리보기, 반별 참여 랭킹을 제공합니다.
   - 선생님 관리자 모드(`⚙️`, 기본 PIN: `2026`)에서 동의서 서명 수, 신고 내역 확인 및 글 숨김/삭제, 제작 단계·공지 변경, 투표 결과 요약 복사가 가능합니다.

> 💡 **보안 안내**: Padlet API 키는 공개 저장소(GitHub)에 절대 저장하지 않고, Google Apps Script의 **스크립트 속성(`PropertiesService`)**에만 안전하게 보관합니다.

---

## 🛠️ Google Apps Script + Padlet API 연결 방법 (선생님용)

### 1단계. `Code.gs` 붙여넣기
1. Google Apps Script 프로젝트를 엽니다.
2. 이 저장소의 [`apps-script/Code.gs`](apps-script/Code.gs) 내용을 **전체 복사**하여 편집기의 `Code.gs`에 덮어쓰기 후 저장(`Ctrl+S`)합니다.

### 2단계. 패들렛 API 키 안전하게 등록하기 (스크립트 속성)
1. Apps Script 편집기 왼쪽 메뉴에서 **⚙️ 프로젝트 설정 > 스크립트 속성**을 클릭합니다.
2. 아래 두 속성을 추가하고 저장합니다.
   - 속성 이름: `PADLET_API_KEY` / 값: *(선생님의 패들렛 API 키)*
   - 속성 이름: `PADLET_BOARD_ID` / 값: `s0266fhgd2uor9dsy0ek`

### 3단계. 초기 DB 생성 및 권한 승인 (최초 1회)
1. 상단 함수 드롭다운에서 **`setupInitialDatabase`**를 선택하고 **[실행]**을 누릅니다.
2. Google Sheets, Google Drive, 외부 API 연결(`UrlFetchApp`) 권한을 승인합니다.

### 4단계. 기존 배포 ID 유지하며 새 버전 배포
1. 우측 상단 **[배포] > [배포 관리]**에서 기존 배포(`AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi`)를 선택 → **연필(수정)** → 버전 **`새 버전`** → 액세스 권한 **`모든 사용자`** → **[배포]**를 누릅니다.
2. [퇴계스타그램](https://jonhyunyoung-sys.github.io/26tgesgraduation/)을 새로고침해 상단 배지가 **`🟢 실시간 연결`**로 바뀌는지 확인합니다.
