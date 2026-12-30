# 로컬 도구 · Local tools

Mac 개발용 빌드에서만 쓸 수 있는 선택 기능입니다. An optional feature for Mac development builds.

## 한국어

Plum Office는 기본적으로 텍스트로만 답합니다. 직접 고른 [MCP](https://modelcontextprotocol.io/) 서버 하나를 연결하면 팀 작업에서 그 서버의 도구를 쓸 수 있습니다. 앱에는 도구 서버가 들어 있지 않습니다. CEO의 배정과 검토에는 도구를 주지 않습니다.

`~/Library/Application Support/Plum Office/local-tools.json`을 만들고 앱을 다시 여세요. 본인만 고칠 수 있는 일반 파일이어야 합니다. `chmod 600`을 권장합니다. 파일이 없거나 값이 잘못되면 텍스트 전용으로 실행합니다.

- `command` · 서버 실행 파일의 절대 경로. 필수
- `args` · 서버에 넘길 인자 목록
- `work` · 결과를 저장할 기존 폴더의 절대 경로. 필수
- `permissions` · 팀별 권한을 저장할 JSON 파일의 절대 경로. 없으면 권한을 켤 수 없습니다.
- `catalog` · 화면에 보여 줄 도구 목록. `[{"name", "teams", "about"}]`
- `log` · 최근에 쓴 도구 기록. 한 줄에 `{"team", "tool"}` 하나

앱은 인자 뒤에 `--team`, `--work`, `--permissions`를 붙여 서버를 실행합니다. 상단의 **도구**에서 팀별 권한을 바꿀 수 있습니다. **인터넷**은 각 CLI의 웹 검색에도 적용됩니다. 나머지 권한은 서버가 권한 파일을 읽고 직접 지켜야 합니다. 파일에 없는 권한은 꺼진 것으로 처리하세요.

서버는 현재 macOS 사용자의 권한으로 실행됩니다. 앱이 서버를 따로 격리하지 않으니 믿을 수 있는 서버만 연결하세요. 도구를 쓰면 한 단계의 제한 시간이 10분에서 20분으로 늘고 사용량도 많아질 수 있습니다.

## English

Plum Office is text-only by default. You can connect one [MCP](https://modelcontextprotocol.io/) server of your choice to team steps. The app does not include a server. CEO planning and review never receive tools.

Create `~/Library/Application Support/Plum Office/local-tools.json` and reopen the app. It must be a regular file that only you can change. We recommend `chmod 600`. With a missing or invalid file the app runs in text-only mode.

```json
{
  "command": "/usr/local/bin/node",
  "args": ["/path/to/tools/server.mjs"],
  "work": "/path/to/results",
  "permissions": "/path/to/tools/permissions.json",
  "catalog": "/path/to/tools/catalog.json",
  "log": "/path/to/tools/log.jsonl"
}
```

- `command` · Absolute path to the server executable. Required
- `args` · Arguments for the server
- `work` · Absolute path to an existing folder for results. Required
- `permissions` · Absolute path to the JSON file that stores team permissions. Without it no switch can be turned on.
- `catalog` · Tools to list in the panel as `[{"name", "teams", "about"}]`
- `log` · Recently used tools, one `{"team", "tool"}` object per line

The app starts the server with `--team`, `--work` and `--permissions` after your arguments. Change access for each team under **Tools** in the top bar. **Web** also controls each CLI's built-in search. The server must read the permissions file and enforce the other switches. Treat a missing entry as off.

The server runs with your macOS account's rights. The app does not isolate it, so connect only a server you trust. A step with tools can run for 20 minutes instead of 10 and may use more of your allowance.

## 팀과 권한 이름 · Names in the permissions file

- `design` `research` `office` `seo` `marketing` `ads` `social` `automation` `growth` `expert` `product` `other`
- `web` `browser` `write` `run`

```json
{ "design": { "web": true, "write": true }, "product": { "write": true, "run": true } }
```
