# Plum Office · Mac 앱 배포 중단 / Mac app withdrawn

실행 직후 앱이 종료되는 문제가 보고되어 RC4 Mac 앱과 체크섬을 내렸습니다. 기존 앱은 실행하지 마세요. [소스 ZIP](https://plumspace.github.io/plum-office/#download)을 풀고 Chrome이나 Edge에서 `Plum-Office/index.html`을 열면 **직접 전달**을 쓸 수 있습니다. 브라우저에서는 로컬 클라이언트를 자동 실행할 수 없습니다.

We withdrew the RC4 Mac app and its checksum after a reported startup crash. Please stop using that build. For **Manual** handoff, extract the [source ZIP](https://plumspace.github.io/plum-office/en/#download) and open `Plum-Office/index.html` in Chrome or Edge. Automatic runs with local clients require the Windows app.

### 저장과 백업

대화와 설정은 앱의 WebKit 로컬 저장소에, 사용량 기록은 IndexedDB에 저장됩니다. 웹 파일은 브라우저에 따로 저장합니다. 앱을 교체하거나 브라우저 데이터를 지우기 전에 **로컬 자료 → 전체 내보내기**를 이용하세요. JSON 파일은 암호화되지 않으며 초안, 연결 설정, 사용량은 제외됩니다. 가져온 채팅방은 읽기 전용입니다.

### Storage and export

The app keeps chats and settings in WebKit local storage and usage history in IndexedDB. The web file uses separate browser storage. Before replacing the app or clearing browser data, choose **Local data → Export all**. The JSON file is unencrypted and excludes drafts, connections and usage. Imported rooms are read-only.

## 연결 경로와 저장 위치 / CLI and storage paths

| 공식 안내 / Official guide | 실행 파일 / Binary | 로그인 상태 확인 / Check sign-in |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | `codex` | `codex login status` |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | `claude` | `claude auth status` |
| [Antigravity](https://antigravity.google/docs/cli/headless/) | `agy` | `agy login --status` |

- 앱은 지정된 위치에서 배포자 서명이 확인된 네이티브 실행 파일만 사용합니다. 임의의 `PATH`나 실행 스크립트는 건너뜁니다. Antigravity는 `agy models`에 지원되는 Gemini 모델의 `low`, `medium`, `high` 세 단계가 모두 있어야 연결됩니다.
- The app requires a verified publisher signature on a native executable in a known location. It skips custom `PATH` entries and launcher scripts. For Antigravity, `agy models` must list `low`, `medium` and `high` for a supported Gemini model.
- 공통 경로 / Shared locations · `~/.local/bin/`, `/opt/homebrew/bin/`, `/usr/local/bin/`
- Codex 추가 경로 / Additional Codex locations · `~/.codex/bin/codex`, `/Applications/Codex.app/Contents/Resources/codex`, `~/Applications/Codex.app/Contents/Resources/codex`. 일부 npm 설치도 감지합니다. See `macos/clients/paths.go` for supported npm layouts.
- Codex 기기 사용량 / Local Codex usage · `~/.codex/sessions/`, `~/.codex/archived_sessions/`. Codex 연결 시 다른 앱에서 실행한 기록도 집계될 수 있습니다. When Codex is enabled, totals can include runs from other apps.
- [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/WebsiteData/Cocoa/WebsiteDataStoreCocoa.mm#L532-L546) · `~/Library/WebKit/org.plumoffice.desktop/WebsiteData/`. 실제 위치는 시스템에 따라 달라질 수 있습니다. The location can vary by system.

## 개발자용 로컬 빌드 / Local builds for development

macOS 14+ · Xcode Command Line Tools · Go 1.25+ · Python 3.11+

저장소 최상위 폴더에서 실행하세요. Run from the repository root.

```sh
(cd macos && go test ./...)
python3 -I -X utf8 scripts/package-macos.py --smoke
python3 -I -X utf8 scripts/verify-macos.py dist/Plum-Office-mac-universal.zip
(cd dist && shasum -a 256 -c Plum-Office-mac-universal.zip.sha256)
```

`--smoke`는 Mac에서만 동작합니다. 빌드한 앱을 `--plum-self-test`로 실행해 창을 띄우지 않고 WebKit 화면 초기화와 PlumBridge 응답을 확인합니다. Windows 교차 빌드와 ZIP 정적 검사만으로는 실제 Mac에서의 첫 실행, Gatekeeper 동작, 서비스 로그인과 응답을 확인할 수 없습니다. 메뉴와 창은 만들지만 화면에 띄우지는 않습니다. 배포 전에는 앱을 직접 열어 창이 나타나는지도 확인하세요.

`--smoke` runs only on macOS. It starts the newly built app with `--plum-self-test` to check WebKit startup and the PlumBridge response offscreen. Windows cross-compilation and static ZIP checks leave first launch, Gatekeeper behavior and live CLI sign-in and replies unverified. The test builds the menus and window without showing them. Open the app yourself before release and confirm that its window appears.
