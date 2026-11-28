# AI Development Team — n8n + Telegram + GitHub Copilot

Starter kit for a semi-autonomous workflow. Telegram is the command interface, n8n routes requests, and GitHub Copilot Cloud Agent performs repository work using repository-level custom agents.

## Important architecture choice

The original workflow uses the **Copilot Cloud Agent REST API**. It creates a Copilot task against a GitHub repository and can request a pull request. The Agent Tasks API is currently documented as public preview and may change. The start-task endpoint requires a Copilot Business or Enterprise subscription in the REST reference and a fine-grained user token with **Agent tasks: read and write** permission. GitHub docs also describe cloud agent availability on paid plans; check the exact entitlement shown for your account and organization before relying on automation.

The starter deliberately does not pretend that PO/Scrum/Tech Lead are independent always-on agents. They are specialized Copilot custom-agent profiles. n8n triggers one selected role at a time; the human approves each stage by issuing the next command. This is predictable and auditable.

## Included

- `docker-compose.yml`: n8n + PostgreSQL.
- `.env.example`: local environment template.
- `.github/copilot-instructions.md`: repository-wide guardrails.
- `.github/agents/*.agent.md`: PO, Scrum Master, Tech Lead, Backend, Frontend, QA, Reviewer, DevOps.
- `n8n/workflows/telegram-github-copilot-team.json`: importable Telegram command router.
- [`telegram-github-freellmapi.json`](./n8n/workflows/telegram-github-freellmapi.json): alternative workflow that drafts GitHub issues with FreeLLMAPI and can assign them to a Copilot custom agent (works with Copilot Pro/Pro+).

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

## Alternative : Telegram → FreeLLMAPI → issue GitHub

1. Dans [FreeLLMAPI](http://localhost:3001), ajoute la clé d'un fournisseur d'IA et assure-toi qu'un modèle est utilisable avec la route `auto`. Le workflow appelle `http://host.docker.internal:3001/v1/chat/completions` depuis n8n sous Docker Desktop. Ne publie pas FreeLLMAPI via ngrok.
2. Dans n8n, importe [`telegram-github-freellmapi.json`](./n8n/workflows/telegram-github-freellmapi.json) via **Import from File**. Sélectionne ton credential **Telegram API** dans **Telegram Trigger** et **Repondre sur Telegram**.
3. Crée deux credentials **Header Auth** distincts : `Authorization` avec `Bearer <clé unifiée FreeLLMAPI>` pour **Formater avec FreeLLMAPI**, et `Authorization` avec `Bearer <token GitHub>` pour **Creer une issue GitHub**. Utilise un token GitHub à permissions fines, limité au dépôt de test avec **Issues: Read and write**. Le dépôt doit accepter les issues.
4. Dans **Configurer et filtrer**, renseigne `ALLOWED_TELEGRAM_USER_IDS` (exemple fictif : `[123456789]`) et `ALLOWED_REPOS` (exemple : `['owner/repo-test']`). Pour trouver ton identifiant sans service externe, lance le test de **Telegram Trigger**, envoie `/start` en privé au bot, puis lis `message.from.id` dans **Output**. Le trigger utilise le webhook HTTPS de n8n ; ne teste pas ce workflow tant qu'un autre workflow actif utilise le même bot.
5. Teste le workflow complet et envoie `/new owner/repo-test | Ajouter un exemple de configuration à la documentation`. Le test complet crée une vraie issue et le bot te renvoie son lien. Après vérification, enregistre et publie le workflow.

### Confier l'issue à un agent Copilot (Copilot Pro, Pro+, Business ou Enterprise)

Ajoute le nom d'un agent de `.github/agents/` entre le dépôt et `|` :

```text
/new owner/repo-test backend-developer | Ajouter un endpoint de santé avec ses tests
```

Agents acceptés : `product-owner`, `scrum-master`, `tech-lead`, `backend-developer`, `frontend-developer`, `qa-engineer`, `code-reviewer`, `devops`. Le modèle rédige l'issue selon ce rôle. GitHub assigne l'issue à `copilot-swe-agent[bot]` avec `agent_assignment.custom_agent` (API des issues, en public preview). Copilot cloud agent travaille ensuite sur la tâche et ouvre une pull request à relire. Rien n'est fusionné ni déployé automatiquement. Sans nom d'agent, la commande crée seulement l'issue, comme avant.

Prérequis :

- Copilot cloud agent est activé pour ton compte et pour le dépôt.
- Les fichiers `.github/agents/*.agent.md` sont sur la branche par défaut du dépôt cible.
- Le token GitHub a, pour ce dépôt, **Metadata: Read** et **Actions, Contents, Issues, Pull requests: Read and write**.

Le workflow Copilot `telegram-github-copilot-team.json` utilise l'API Agent tasks, réservée à Copilot Business et Enterprise. Avec Copilot Pro ou Pro+, utilise ce workflow avec un nom d'agent.

Seul le texte de la demande est transmis au fournisseur d'IA, pas le contenu du dépôt ni les credentials GitHub ou Telegram. N'envoie aucune information confidentielle dans la commande. Le modèle rédige le titre et la description ; il ne choisit ni le dépôt ni l'agent, qui viennent uniquement de ta commande filtrée.

Tests locaux sans API ni credentials (PowerShell) : `node --test n8n\tests\telegram-github-freellmapi.test.cjs`.
