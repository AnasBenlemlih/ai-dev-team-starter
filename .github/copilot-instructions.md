# Repository-wide instructions for GitHub Copilot

- Inspect the repository before proposing or changing code. Follow existing conventions and architecture.
- Prefer small, reviewable changes. Do not rewrite unrelated files.
- Never commit secrets, credentials, personal data, production data, or generated binaries.
- Never change branch protection, repository permissions, CI secrets, deployment credentials, or production infrastructure.
- Do not merge pull requests or deploy. A human owns those approvals.
- Add or update tests for behavior changes. Run the relevant checks and report exact commands and outcomes.
- If requirements are ambiguous or a security-sensitive decision is required, stop and ask a question rather than inventing a rule.
- In the final report, list changed files, design decisions, tests run, known limitations, and follow-up work.
