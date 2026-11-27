# AI Development Team — n8n + Telegram + GitHub Copilot

Starter kit for a semi-autonomous workflow. Telegram is the command interface, n8n routes requests, and GitHub Copilot Cloud Agent performs repository work using repository-level custom agents.

## Important architecture choice

This starter uses the **Copilot Cloud Agent REST API**, not a generic LLM endpoint. It creates a Copilot task against a GitHub repository and can request a pull request. The Agent Tasks API is currently documented as public preview and may change. The start-task endpoint requires a Copilot Business or Enterprise subscription in the REST reference and a fine-grained user token with **Agent tasks: read and write** permission. GitHub docs also describe cloud agent availability on paid plans; check the exact entitlement shown for your account and organization before relying on automation.

The starter deliberately does not pretend that PO/Scrum/Tech Lead are independent always-on agents. They are specialized Copilot custom-agent profiles. n8n triggers one selected role at a time; the human approves each stage by issuing the next command. This is predictable and auditable.

## Included

- `docker-compose.yml`: n8n + PostgreSQL.
- `.env.example`: local environment template.
- `.github/copilot-instructions.md`: repository-wide guardrails.
- `.github/agents/*.agent.md`: PO, Scrum Master, Tech Lead, Backend, Frontend, QA, Reviewer, DevOps.
- `n8n/workflows/telegram-github-copilot-team.json`: importable Telegram command router.

## 1. Prerequisites

- Docker Desktop or Docker Engine + Compose.
- A Telegram bot created with BotFather.
- A GitHub repository where Copilot cloud agent is enabled.
- Copilot plan/organization policy that permits cloud agent tasks.
- Fine-grained GitHub PAT for the repository with `Agent tasks: read and write`; add `Contents: read/write` and `Pull requests: read/write` only if required by your selected workflow/API operations. Do not use a classic broad token if a fine-grained token is possible.

## 2. Start n8n

```bash
cp .env.example .env
# Edit .env and set long random passwords/keys
docker compose up -d
```

Open http://localhost:5678 and create the n8n owner account. For remote Telegram webhooks, `WEBHOOK_URL` must be a publicly reachable HTTPS URL (for example via a secured reverse proxy or tunnel). Do not expose the editor publicly without HTTPS and access controls.

## 3. Add credentials in n8n

1. Create a **Telegram API** credential using the bot token from BotFather.
2. Create an **HTTP Header Auth** credential named `GitHub Copilot API`:
   - Header name: `Authorization`
   - Header value: `Bearer YOUR_FINE_GRAINED_GITHUB_TOKEN`
3. Import `n8n/workflows/telegram-github-copilot-team.json`.
4. Open the Telegram Trigger and select your Telegram credential.
5. Open each GitHub HTTP Request node and select the `GitHub Copilot API` HTTP Header Auth credential.
6. Save and activate the workflow. n8n permits only one Telegram Trigger per bot; keep this single router for this bot.

The imported workflow contains credential placeholders. Importing JSON does not create credentials or connect your accounts.

## 4. Install agents in the target repository

Copy `.github/copilot-instructions.md` and `.github/agents/` into the repository's default branch, commit and merge them. Cloud agent uses the selected custom agent by its filename without `.agent.md`, for example `backend-developer`.

## 5. Telegram commands

Use these exact forms (the bot expects a private chat; the workflow authorizes the chat ID you configure in the Code node):

```text
/help
/plan OWNER/REPO | Describe the feature and expected behavior
/run OWNER/REPO AGENT | Task details and acceptance criteria
/status OWNER/REPO TASK_ID
```

Examples:

```text
/plan acme/billing-service | Add invoice listing with date filters and PDF download. Ask questions for missing business rules.
/run acme/billing-service tech-lead | Review the approved plan in docs/ai-plans and propose a technical design. Do not implement source code.
/run acme/billing-service backend-developer | Implement the approved invoice API task from docs/ai-plans. Add tests. Open a PR.
/run acme/billing-service code-reviewer | Review the open PR for correctness and security. Report findings only.
/status acme/billing-service 00000000-0000-0000-0000-000000000000
```

`/plan` asks the Product Owner agent to write a plan and open a PR. Review that PR. After you approve/merge it in GitHub, use `/run` to launch the next role. `/run` is allowlisted to the agent names shipped in this kit and always requests a PR. `/status` checks the task state and returns the Copilot task link.

## 6. Security / operating model

- The workflow is semi-autonomous: it creates Copilot tasks and PRs; it never merges or deploys.
- Restrict the Telegram bot to your own numeric Telegram chat ID in the workflow Code node (`ALLOWED_CHAT_IDS`). Replace the example empty list before activation. An empty list denies all requests.
- Keep tokens in n8n Credentials, never in workflow JSON, Git, Telegram, or prompts.
- Use a test repository first. Protect the default branch and require CI + human review.
- Avoid production secrets in repository context. Use least privilege and rotate credentials if exposed.
- The Copilot Agent Tasks REST API is public preview and subject to change.

## 7. Troubleshooting

- `403`: check Copilot plan/organization policy, repository Copilot agent enablement, token type, and `Agent tasks` permission. The API does not accept GitHub App installation tokens for this endpoint.
- `404`: check owner/repository, repository access, and task ID.
- Telegram does not trigger: ensure HTTPS webhook URL is reachable and only one Telegram Trigger is active for this bot.
- Custom agent not found: merge `.github/agents/*.agent.md` into the default branch and use the exact filename without extension.
