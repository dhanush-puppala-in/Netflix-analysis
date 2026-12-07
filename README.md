# Netflix Data & SOC Portal (MovieLens 20M + dbt + Elastic/Kibana)

Full-stack web application built around the `dbt/netflix` Snowflake warehouse and `ml-20m` dataset, with a dedicated **Threat Analysis** SOC page powered by **Elasticsearch** and **Kibana**.

## Architecture

- **`dbt/netflix/`** — Existing Snowflake dbt project (`13` models across `staging`, `dim`, `fct`, `supp`, plus `1` seed, `1` snapshot, `13` tests, `1` macro, `1` analysis).
- **`ml-20m/ml-20m/`** — MovieLens 20M CSV dataset (`27,278` movies, `20,000,263` ratings, `465,564` tags, `1,128` genome tags).
- **`web/server/`** — Express + TypeScript REST API serving MovieLens analytics/catalog, live dbt lineage & code audit diagnostics, and Elastic/Kibana SOC integration.
- **`web/client/`** — React + Vite + TypeScript frontend with persistent Navigation Bar (`Overview`, `Movie Catalog`, `dbt Pipeline`, `Threat Analysis`).
- **`docker-compose.yml` & `elastic/`** — Elasticsearch 8.15.3 (`:9200`), Kibana 8.15.3 (`:5601`), and pre-built Kibana Saved Objects NDJSON (`elastic/kibana-soc-dashboard.ndjson`).

## Quick Start

### 1. Install & Run Web App
```powershell
# Terminal 1 - Backend API (http://localhost:4000)
cd web\server
npm install
npm run dev

# Terminal 2 - React Frontend (http://localhost:5173)
cd web\client
npm install
npm run dev
```

### 2. Optional: Start Live Elasticsearch & Kibana SOC Stack
```powershell
# From repository root
docker compose up -d
```
Once Elasticsearch (`:9200`) and Kibana (`:5601`) are healthy, open **Threat Analysis** in the navbar and click:
1. **Seed Elastic Index** (creates `netflix-soc-logs-2026.12` ECS index and bulk-indexes events)
2. **Import Kibana Dashboard** (imports `elastic/kibana-soc-dashboard.ndjson` into Kibana)
