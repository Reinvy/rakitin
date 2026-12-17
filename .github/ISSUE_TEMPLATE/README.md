# Issue Templates for rakitin

This directory contains the GitHub issue and pull request templates for the
rakitin repository. Templates keep reports actionable for maintainers.

## Available issue templates

### 1. [Bug Report](./bug_report.md)
For bugs in the rakitin CLI or library, including unexpected behavior or errors.
- **When to use**: You encountered unexpected behavior, a crash, or wrong output.
- **What to include**: Exact command, reproduction steps, expected vs actual
  behavior, the `--json` output where relevant, and environment details
  (Node.js `22.13+`, rakitin `3.x`).
- **Labels**: Automatically applies `bug`.

### 2. [Feature Request](./feature_request.md)
For suggesting features or enhancements.
- **When to use**: You have an idea for a new feature or improvement.
- **What to include**: Feature description, problem statement, proposed
  solution, use cases, and implementation suggestions.
- **Labels**: Automatically applies `enhancement`.

### 3. [Documentation Issue](./documentation.md)
For reporting documentation problems.
- **When to use**: You find typos, errors, or missing information in docs.
- **What to include**: Issue description, type of issue, location, suggested
  fix, and impact on users.
- **Labels**: Automatically applies `documentation`.

### 4. [Question](./question.md)
For general usage questions.
- **When to use**: You need help or have a question about using rakitin.
- **What to include**: Your question, context, previous efforts, environment
  details, and relevant code.
- **Labels**: Automatically applies `question`.

### 5. [Security Discussion](./security.md)
For general security topics only.
- **When to use**: For general security discussions, hardening ideas, or
  questions — **NOT for reporting specific vulnerabilities**.
- **What to include**: Discussion topic, context, questions or concerns, and
  suggestions.
- **Labels**: Automatically applies `security`.
- **Important**: For actual security vulnerabilities, report privately through
  [GitHub Security Advisories](https://github.com/Reinvy/rakitin/security/advisories/new)
  or the repository **Security** tab → **Advisories** → **Report a
  vulnerability**, as described in [SECURITY.md](../../SECURITY.md). Never
  report vulnerabilities in a public issue and never use a placeholder email.

## Pull request template

### [Pull Request Template](../PULL_REQUEST_TEMPLATE.md)
Use this template when creating pull requests against `development`.
- **What to include**: Summary, type of change, linked issues, testing commands
  and results, checklist (`npm run lint`, `npm run typecheck`, `npm test`, plus
  `npm run test:real-project` when CLI/E2E paths change and
  `npm pack --dry-run` when package files/exports change), docs/changelog
  updates, and breaking-change/migration notes.
- **Purpose**: Ensures PRs target `development` and include the information
  reviewers need.

## How to use templates

1. Click on the "Issues" tab in the GitHub repository
2. Click "New Issue"
3. Select the appropriate template from the available options
4. Fill in all the required fields in the template
5. Submit the issue

## Best practices for creating issues

### For bug reports
- Be specific and provide as much detail as possible
- Include the exact command and flags you ran
- Provide the `--json` output where relevant
- Include environment information (OS, Node.js `22.13+`, rakitin `3.x`)
- Include screenshots or logs if applicable

### For feature requests
- Clearly explain the problem you're trying to solve
- Provide use cases for the feature
- Consider alternative solutions you've tried
- Explain how this feature would benefit other users

### For documentation issues
- Be specific about where the issue is located (file, section, line)
- Provide suggested fixes if you have them
- Explain the impact of the issue on users

### For questions
- Provide context about what you're trying to achieve
- Explain what you've already tried
- Include relevant code or configuration
- Provide information about your environment

### For security discussions
- Remember that this template is for general discussions, not vulnerability reports
- Report actual vulnerabilities privately via GitHub Security Advisories
- Follow [SECURITY.md](../../SECURITY.md) and do not disclose them publicly

## Maintainer guidelines

### Labeling issues
- Review and adjust labels as needed
- Add priority labels (priority-critical, priority-high, priority-medium, priority-low)
- Add status labels (status-in-progress, status-awaiting-feedback, etc.)

### Triaging issues
- Acknowledge new issues within 3-5 business days
- Ask for clarification if information is missing
- Assign issues to appropriate maintainers
- Set milestones for issues that will be included in releases

### Closing issues
- Close issues that have been resolved
- Add a comment explaining why issues are being closed
- Provide guidance on next steps for issues that can't be resolved immediately

## Contributing to templates

If you have suggestions for improving these templates, please create an issue or
submit a pull request with your proposed changes.
