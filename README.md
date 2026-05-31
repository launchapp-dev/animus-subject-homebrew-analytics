# animus-subject-homebrew-analytics

Homebrew analytics subject backend plugin for Animus.

This plugin reads the public Homebrew Formulae JSON API and exposes top formula analytics rows as `homebrew.analytics` subjects. It defaults to the top requested formula installs over the last 30 days.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-homebrew-analytics --tag v0.1.0 --require-signature
```

## Use

```sh
animus subject list --kind homebrew.analytics --limit 5 --json
```

```sh
animus subject get --kind homebrew.analytics --id homebrew.analytics:install-on-request:30d:gh --json
```

## Configuration

- `HOMEBREW_ANALYTICS_API_URL`: optional Homebrew Formulae API base URL. Defaults to `https://formulae.brew.sh/api`.
- `HOMEBREW_ANALYTICS_CATEGORY`: optional analytics category: `install`, `install-on-request`, or `build-error`. Defaults to `install-on-request`.
- `HOMEBREW_ANALYTICS_DAYS`: optional analytics period: `30d`, `90d`, or `365d`. Build-error always uses `30d`.
- `HOMEBREW_ANALYTICS_MIN_COUNT`: optional local minimum event-count filter.
- `HOMEBREW_ANALYTICS_MAX_COUNT`: optional local maximum event-count filter.
- `HOMEBREW_ANALYTICS_LOCAL_QUERY`: optional local text query applied to analytics rows after fetch.
- `HOMEBREW_ANALYTICS_LIMIT`: optional maximum analytics row count from 1 to 100. Defaults to 10.

## Source

- Homebrew Formulae JSON API documentation: https://formulae.brew.sh/docs/api/
- Homebrew analytics data page: https://formulae.brew.sh/analytics/
- Example install analytics endpoint: https://formulae.brew.sh/api/analytics/install/30d.json
- Example requested install analytics endpoint: https://formulae.brew.sh/api/analytics/install-on-request/30d.json
