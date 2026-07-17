# US Business Directory Scraper (Hotfrog)

## What does this scraper do?

Extracts US businesses with phone, address, website from Hotfrog. Covers dentists, plumbers, restaurants, legal, healthcare and real estate.

## Why use this scraper?

- Broad coverage of US business categories on Hotfrog
- Extracts name, phone, address, website, and description
- Multiple industry verticals in one actor
- Pay-per-result pricing — only pay for data you receive

## Input

| Parameter | Type | Description | Default |
|-----------|------|-------------|---------|
| maxItems | integer | Maximum number of results | 500 |
| maxRunTimeMinutes | integer | Kill switch timeout in minutes | 5 |

## Output

Each result contains:
- `name` — Business name
- `phone` — Phone number
- `address` — Full address with state and ZIP
- `website` — External website URL
- `description` — Business description
- `sourceUrl` — URL where data was found

## Pricing

$0.005 per result (Pay Per Event).
