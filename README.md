# 하이캠퍼스 (HiCampus) — 고등학교 통합 안내 포털 (1단계)

5자리 학번(`학년 1자리 + 반 2자리 + 번호 2자리`) + 이름 + 비밀번호 로그인을 사용하는 고등학교 모바일 통합 안내 앱 및 학급 전자칠판 포털입니다.

## 포함된 1단계 기능
- **모바일 앱 로그인**: 첫 화면은 앱 아이콘과 `학생 · 교사` 로그인 화면만 표시
- **역할별 공지 관리**: 총괄 교사(관리자), 담임 교사(담당 학급), 학생(전체·학년·학급 공지 조회)
- **타 부서 간편 공지 접수**: 확인코드로 로그인 없이 접수 → 총괄 교사 승인 후 게시 (`?mode=dept`)
- **명단 관리**: 담임·학생 일괄 등록 및 비밀번호 초기화
- **학급 전자칠판 모드**: 로그인 없이 고대비 16:9 화면으로 시각·D-day·공지 표시 (`?mode=board&grade=3&class=2`, 학생 개인정보 미노출)

---

## GitHub → Google Cloud Run 자동 배포 방법 (최초 1회 설정)

1. **AI Studio에서 GitHub로 코드 올리기**
   - AI Studio 상단 `GitHub` 메뉴에서 새 비공개(Private) 저장소를 연결하고 코드를 Push합니다.

2. **Google Cloud Run에서 GitHub 자동 배포 연결**
   - [Google Cloud Console — Cloud Run](https://console.cloud.google.com/run) 접속 → **서비스 만들기** 클릭
   - **저장소에서 지속적으로 배포(GitHub)** 선택 → **Cloud Build로 설정** 클릭
   - 방금 올린 GitHub 저장소와 브랜치(`main`) 선택
   - 빌드 유형: **Dockerfile** 선택 (경로: `/Dockerfile`)
   - 리전: `asia-northeast3 (서울)` 권장
   - 인증: **인증되지 않은 호출 허용** 선택 (학생·교사가 브라우저로 접속해야 하므로 필수)
   - **만들기** 클릭

3. **이후 실시간 반영 방법**
   - AI Studio에서 기능을 수정한 뒤 **GitHub Push 버튼만 한 번** 누르면, Cloud Run이 자동으로 새 버전을 빌드해 고정 주소(`https://서비스명-xxxx.run.app`)에 바로 반영합니다.

---

## 실제 학생 운영 시 데이터 영구 보존 설정 (권장)

Cloud Run 컨테이너는 재배포·재시작 시 내부 파일이 초기화됩니다. 실제 학생 계정을 등록해 운영하실 때는 아래 설정만 추가하시면 코드 수정 없이 데이터가 유지됩니다.

1. Google Cloud Storage에서 무료 등급 버킷 1개 생성 (예: `hicampus-data`)
2. Cloud Run 서비스 수정 → **볼륨** 탭 → **볼륨 추가** → **Cloud Storage 버킷** 선택 → 마운트 경로 `/data` 지정
3. **변수 및 보안 비밀** 탭에서 환경변수 추가:
   - `DATA_DIR=/data`
   - (선택) `ADMIN_PASSCODE=원하는관리자비번`
   - (선택) `DEPT_SUBMIT_CODE=타부서확인코드`
