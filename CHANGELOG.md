# Release notes

## 1.0.0-rc.4

### Windows preview and browser app

- We withdrew the macOS desktop build after a reported crash on startup. The [unsigned Windows x64 ZIP and source ZIP](https://plumspace.github.io/plum-office/en/#download) are unchanged.
- Mac 앱에서 시작 직후 종료되는 문제가 보고돼 배포를 중단했습니다. [Windows x64 시험판과 소스 ZIP](https://plumspace.github.io/plum-office/#download)은 이전과 동일합니다.
- Found the cause of that crash. The SDK-free cross build described `NSObject` without its `isa` pointer, so storing the main window overwrote the object header. Mac sources now declare it, the ZIP check rejects such a layout and the self-test creates the window. The Mac app remains withdrawn until a new build is reviewed.
- 이 문제의 원인을 찾았습니다. Apple SDK 없이 빌드할 때 쓰는 `NSObject` 선언에 `isa` 포인터가 빠져 창 정보가 객체 머리 부분을 덮어썼습니다. Mac 소스에서 선언을 바로잡고, ZIP 검사와 자체 시험이 이 문제를 잡도록 했습니다. 새 빌드를 검토하기 전까지 Mac 앱은 계속 내려 둡니다.
- The original RC4 source ZIP and tag are unchanged. The browser app supports manual handoff. Automatic execution requires a desktop build and a compatible client.
- The English and Korean guides link to [the website](https://plumspace.github.io/plum-office/en/) and [the 27-second tour](https://plumspace.github.io/plum-office/tour/en/), with selectable scenes and text descriptions.

### Website and office plan

- Opening the skill installer preview and moving between its screenshots preserves the main tour’s selected image and zoom level, even when focus returns before the dialog close event.
- The bilingual tour captures full windows and close-ups separately, keeps the selected framing when enlarged and shows the full SEO label. Fixed repeat visits to help sections and the nested-site error page.
- Publishers can build a separate source and browser-only site with `scripts/package-site.ps1 -SourceOnly`. Its sole ZIP is the reviewed source archive. The usage study now distinguishes the RC1 run from the offline RC4 replay.

### Bring the skills you already use

- Paste a `skills add` command, GitHub URL or skills.sh link, or choose a local folder or SKILL.md. Global search opens the importer without contacting GitHub. Inspect the entry, companion files and text to be sent. A package installs only in this profile and no scripts run.
- Link a skill to specific assignments across teams. Toggle its use, select text references, see added characters, review a new revision before replacing the old one and uninstall the local copy. Chat and workflow exports exclude the package files.
- Pause a whole team while keeping individual choices, remove it or restore a built-in with its defaults. Reusing a custom team name no longer risks reusing its old ID in saved plans. Roles with overlapping Korean display names are rejected on new edits.
- Both languages include updated guidance and an installation walkthrough. The Windows test uses an invisible WebView2 with isolated files and simulated network responses.

## 1.0.0-rc.3

### Make the team fit your work

- In **Teams and skills**, search the 58 built-in skills, see the actual instructions, enable or disable each skill and add a personal guide. Eleven of the [20 community guides](docs/community.md) start on, one per team. Changes are local and only matching steps receive the extra instructions.
- Edit team names and roles. Try up to six custom teams with a dedicated skill and an office desk each. Archive or restore them. The planner and saved assignments respect these changes. Conversation transfers preserve custom team labels without exporting the private configuration.
- Open or save either of two new bilingual event pages from the site. These are designed examples with original vector artwork. The [recorded results](docs/outputs.json) remain available separately for comparison.

### Initial Mac preview (withdrawn in RC4)

- The [macOS 14+ preview](docs/macos.md) includes a universal desktop app, local client bridge and a standalone HTML file for manual handoff. The app is ad hoc signed and unnotarized. Native Mac validation is still pending.
- The optional release check builds both architectures, checks the archive, exercises manual handoff and runs WebKit tests. The Windows-only release route remains available.

### 한국어

- **팀과 스킬 관리**에서 스킬 58개를 검색하고, 모델에 전달할 지침을 확인한 뒤 원하는 항목만 켜세요. 커뮤니티 지침 20개 중 팀별 한 개씩 11개가 기본으로 켜집니다. 직접 쓴 지침도 따로 관리할 수 있습니다.
- 부서 이름과 역할을 바꾸거나 시험 기능으로 전담 스킬이 있는 부서를 최대 6개 추가할 수 있습니다. 자동 배정과 사무실 도면에 반영됩니다. 이전 대화를 다른 기기로 옮겨도 직접 만든 부서의 설정은 원래 기기에 남습니다.
- 소개 사이트에서 한·영 낭독회 예시 두 가지를 열거나 저장할 수 있습니다. 실측 당시 원본과 통계도 따로 보관했습니다.
- Apple Silicon과 Intel을 지원하는 macOS 14 이상용 미리보기를 준비했습니다. 임시 서명만 있으며 Apple 공증과 Mac 실기 검증은 남아 있습니다. ZIP에 직접 전달용 웹 파일이 함께 들어 있습니다.

## 1.0.0-rc.2

### Understand the cost of a repeat task

- Compare two runs, including planning and attempts, from **Usage → Compare runs**. Inspect team and model details, token coverage and price reports. Copy a table without conversation text.
- View supported Codex usage at dated API and standard credit rates. Record attributable statement amounts on this device. Unknown values, partial reports and different units stay separate.
- Review the [three paired Codex tasks](docs/measurements.md), Korean originals and per-job counts. The study did not receive billing amounts. The [Korean report](docs/measurements.ko.md) includes the same data.

### Keep control of the final draft

- See a warning while editing when an explicit overall character limit is exceeded. Counts include whitespace and HTML markup. The app leaves the text intact.
- Editing a quick reply updates the conversation and copy action. HTML comparisons preserve each page as one document. A change of choice asks before discarding edits.
- Keep a manually chosen model while typing. Keep the active editor and text selection when the window narrows.

### Check the release

- The portable host checks its UI assets and WebView2 libraries before startup. Extract a fresh copy if files are missing or mixed. The executable remains unsigned.
- Build a bilingual static site with an interactive recorded handoff, actual output comparisons, starter workflows and browser-side ZIP verification. The release test now exercises the site and its downloads in addition to the app.

**한국어** — 사용량에서 실행 두 건의 토큰, 환산액과 명세 기록을 비교할 수 있습니다. 명확한 전체 글자 수 제한은 편집하면서 확인합니다. 답변을 고친 뒤 복사하는 내용, HTML 비교, 좁은 창에서 편집 상태가 사라지는 문제를 고쳤습니다. 앱이 실행 전 배포 파일을 확인하며, [소개 사이트](docs/publish.ko.md)도 함께 검증합니다.

## 1.0.0-rc.1

First public release candidate. Review [setup](docs/guide.md), [data handling](SECURITY.md) and [third-party terms](THIRD_PARTY_NOTICES.md) before use.

### Work with a team

- Start with quick questions, a model-generated plan, local routing, a manual handoff, or two drafts to compare.
- Inspect the destination and service choices. Edit individual instructions, model and effort before approval. Follow real step statuses on the office diagram.
- Reuse completed branches of eligible interrupted plans. Save team assignments as workflows for a new request without copying the previous content.
- Export a single workflow with a new name. Inspect its model assignments and dependencies before importing. Optional assignments for meetings, decisions and event pages live in the documentation.

### Understand and keep results

- See the selected request's handoffs, references and outputs in Summary.
- Inspect per-call and model totals, separate account snapshots and optional price estimates. Missing reports remain visible.
- Edit the result, review HTML without scripts and export Markdown, HTML or a bounded conversation archive. Import archived conversations as read-only records.

### Run and contribute

- Use the English or Korean interface, including setup, errors and task instructions.
- Run manual mode from a browser, or connect supported official clients on Windows x64. The release candidate is unsigned.
- Build the source and Windows archives with explicit file lists and checksums. Test with isolated browser profiles, simulated clients and an invisible WebView2 instance.

### Known limits

The desktop integration supports text-only work. It cannot publish generated websites, run tools inside a user repository or guarantee model availability. Account access, provider terms, reporting coverage and costs vary. Export before upgrading. See [the Korean guide](docs/guide.ko.md) for the same workflows in Korean.
