# Fieldwise

Messy field notes in, donor-ready progress report out.

Grant-funded project teams spend days turning WhatsApp updates, site-visit notes and call logs into donor progress reports. Fieldwise takes your logframe indicators and raw notes and drafts the report in under a minute: executive summary, indicator progress against targets, activities, challenges and mitigations, lessons and next steps.

It only uses facts in your notes. Anything a donor would ask about that the notes don't answer is listed under **Data gaps** instead of being invented.

Built for **Netlify Unwrapped 2026** (Week 2 · Work tools).

## How it uses Netlify AI Gateway
`netlify/functions/report.mjs` calls Claude through Netlify AI Gateway. Netlify injects `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL`, so there are no API keys in the repo or in site settings.

## Run locally
```
npx netlify-cli dev
```
