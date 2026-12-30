# Security and privacy

[한국어 안내](docs/guide.ko.md) · [Data flow](docs/guide.md) · [Architecture](docs/architecture.md)

## Reporting an issue

Use **Security → Report a vulnerability** on the project's GitHub repository when private reporting is enabled. If unavailable, request a private contact channel without sharing details in a public issue. Do not post credentials, personal paths, real prompts, account usage, chat exports, crash dumps or provider logs.

Include the version, operating system, affected feature, impact and minimal steps using invented data. This release candidate has no long-term support commitment. Fixes target the latest candidate.

보안 문제는 저장소의 비공개 취약점 신고 기능으로 알려 주세요. 기능이 꺼져 있다면 세부 내용을 공개하지 말고 비공개 연락 방법만 요청하세요. 실제 대화, 인증 정보, 사용량 기록, 로그와 백업 파일을 공개 이슈에 첨부하지 마세요.

## Trust boundaries

- **Installation.** Use a trusted release or build from reviewed source. Verify checksums against an independently trusted copy. The Windows executable is unsigned. The [Mac build](docs/macos.md) was withdrawn after a reported startup crash. Use the browser app for manual handoff. Keep platform security protections enabled. The local web assets, executable and libraries are part of the app. Keep them together in a directory other users cannot modify.
- **Connections.** Official CLI clients are optional and separately installed. The app uses known executable locations and checks the publisher on Windows and macOS. It does not ask for API keys. Administrators, operating-system policies and the client itself can affect authentication, billing and log retention. Sign-in and provider network traffic happen outside the page.
- **Prompts.** A CEO planning request can already send text and room metadata. A downstream provider can receive another provider's answer. Review the [data flow](docs/guide.md) before enabling connections or automatic approval. Check prompts for confidential material, including secrets embedded in code samples.
- **Teams and skills.** Custom names and roles can be sent during planning. Enabled guides, including personal text, can be sent to the provider running a matching step. The catalog contains [reviewed text](docs/community.md). Links to original projects are provided for inspection. Review copied instructions before enabling them and never store keys in a guide. Configuration stays in your local profile. Conversation exports can include team names and content repeated in responses.
- **Shared skill packages.** The installer parses a small subset of `skills add` as data. It never runs a package manager. Explicit searches and version checks read public repository metadata and files using credential-free HTTPS requests to `api.github.com` and `raw.githubusercontent.com`. The selected commit and Git file hashes identify the bytes received. They do not establish author trust. The GitHub service can see network and source details. No GitHub token, CLI session or API key is needed for this feature.
- **Local files and prompts.** Review the source before installation and after updates. A file picker can expose an entire selected folder to this app. Select just the skill folder, and avoid folders with secrets or links. The IndexedDB copy includes supporting files. Only the body and explicitly selected text references are attached to matching model prompts. Treat text as untrusted instructions that could affect model output. Do not run unreviewed advice in another tool. Skills cannot enable shell tools or install into another program. Local skill storage is separate from workflow and chat exports.
- **Tools.** The app requests restricted text responses, passes task text over standard input and rejects unexpected tool events. These controls depend on the installed client's behavior. They do not isolate an untrusted third-party executable from your operating-system account. Keep clients updated.
- **Local tools on Mac.** Text-only runs remain the default. If you create [a local tools file](docs/local-tools.md), team steps can call that one server with your user account's rights. The app does not sandbox the server and cannot judge its tools. Install only a server you trust, limit its work folder and leave **Run commands** off unless you need it. CEO planning and review never receive tools.
- **Content.** Treat model output, attachments and imported files as untrusted. The app displays HTML in a restricted static preview. A saved HTML document may still contain executable code or remote references. Read the original before using it. Imported conversations are read-only and excluded from automatic routing.
- **Storage.** Conversations, drafts, preferences and usage live in the local application or browser profile. They are not encrypted by Plum Office. Restrict access to that profile and to exported JSON, Markdown or HTML. Other clients can retain their own copies. The app does not provide cloud synchronization, secure deletion or recovery of lost profiles.
- **Usage.** Account and device views may query installed clients and examine recent local Codex session usage events outside the workspace. Keep usage screens and work titles out of shared screenshots. Token estimates are informational.

## Release handling

On Windows and macOS, the sign-in check can launch installed clients before you enable them. Antigravity can query the account's model list. These probes contain no job prompt. Clients may still contact their providers.

**Compare runs** stores any statement entries in the same unencrypted local profile. They are excluded from transcript exports. Copying figures includes user-entered amounts. Clear entries in the comparison view before sharing a profile.

The Windows portable launcher verifies the packaged interface files and WebView2 libraries against digests in the executable. This catches missing or mismatched files. It cannot establish the publisher or protect against replacement of the entire package. The current executable is unsigned. Verify provenance independently of any hash served from the same download location.

The standalone distribution site has no provider access. A selected ZIP is hashed in the browser. The site carries no tracking scripts. A hosting service may keep its own access logs. The public measurements use only fictional tasks and selected usage fields.

No CI job needs an AI credential. Use invented data and the offline simulators. Review every change to the source list, pinned SDK, package lock, host protocol and output allowlist. Never publish an entire development directory or a user profile. See [Contributing](CONTRIBUTING.md).
