# Railway 배포와 이관

1. 이 소스를 전용 비공개 GitHub 저장소에 올리고 Railway의 `career-workbench-app` 서비스에 연결합니다. Dockerfile은 저장소 루트에 있습니다.
2. 서비스 Variables에서 `DATABASE_URL`을 `${{Postgres.DATABASE_URL}}`로 연결합니다. 앱이 시작할 때 스키마가 자동으로 생성됩니다.
3. HTTPS 도메인을 연결한 뒤 `APP_ORIGIN`을 실제 앱 주소(예: `https://example.up.railway.app`)로 설정합니다. `ALLOW_SIGNUP`은 기본적으로 꺼져 있습니다. OpenAI 분석을 사용하려면 `OPENAI_API_KEY`를 직접 등록합니다.
4. 기존 Sites에 소유자로 로그인하고 같은 브라우저 주소창에서 `/api/migration-export`를 열어 백업을 내려받습니다. 최종 이관 중에는 기존 사이트의 저장과 업로드를 잠시 멈춰 주세요.
5. PostgreSQL에 접근 가능한 환경에서 `node railway/init.mjs`를 실행한 뒤 `node railway/import.mjs /경로/career-workbench-backup.ndjson`을 실행합니다. 가져오기 과정에는 `DATABASE_URL`과 새 소유자 비밀번호를 담은 `MIGRATION_OWNER_PASSWORD`가 필요합니다. 비밀번호는 12자 이상으로 설정하세요. 백업과 비밀번호는 Git에 올리지 않습니다.
6. 새 서비스에서 소유자 이메일과 새 비밀번호로 로그인합니다. 저장 문서와 첨부파일을 열어 확인한 뒤 임시 비밀번호 환경변수를 제거합니다.

사용자 데이터와 파일은 원래 식별자를 유지합니다. 기존 비밀번호와 로그인 세션, Sites에 저장된 비밀값은 백업에 포함되지 않습니다. 같은 백업을 다시 실행하면 이미 저장된 최신 개정본은 유지합니다.
