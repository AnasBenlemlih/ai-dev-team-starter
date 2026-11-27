# Architecture

```text
Telegram private chat
        |
        v
n8n Telegram Trigger (single bot trigger)
        |
        v
Code node: allowlist + parse /plan, /run, /status, /help
        |
        +--> POST /agents/repos/{owner}/{repo}/tasks (Copilot Cloud Agent)
        |       custom_agent=product-owner / role selected by /run
        |       create_pull_request=true, base_ref=main
        |       |
        |       +--> Copilot reads repo + custom agent profile + instructions
        |               |
        |               +--> plan or code changes + Pull Request
        |
        +--> GET /agents/repos/{owner}/{repo}/tasks/{task_id}
                |
                v
        Telegram response with task state and URL
```

The human is the approval gate between roles and before merge. n8n is the orchestrator, not a free-form multi-agent chat room. Each role receives a bounded task and produces a reviewable artifact.
