# 🎬 MovieLens Data Warehouse & Analytics Pipeline

An end-to-end **cloud data warehouse and analytics engineering project** built using the **MovieLens dataset**, **Snowflake**, and **dbt**.

The project demonstrates a complete data pipeline starting from raw MovieLens files, loading them into Snowflake through internal staging, transforming and cleaning the data using dbt, and creating analytics-ready **Fact and Dimension tables** following a **Medallion Architecture**.

---

## 📌 Project Overview

The objective of this project is to build a scalable and analytics-ready data warehouse for the MovieLens dataset.

The pipeline performs:

- Data ingestion
- Data staging
- Data cleaning
- Data transformation
- Data validation
- Data modeling
- Dimensional modeling
- Fact and Dimension table creation
- Data quality testing
- Historical data tracking using dbt snapshots
- Incremental data processing
- Version control using Git and GitHub

The final warehouse provides structured datasets that can be used for:

- Movie analytics
- User rating analysis
- Genre analysis
- Movie-tag analysis
- Rating trends
- Business Intelligence
- Reporting
- Analytical querying

---

# 🏗️ Architecture

```text
                        MovieLens Dataset
                              │
                              ▼
                    ┌───────────────────┐
                    │   Raw CSV Files   │
                    └─────────┬─────────┘
                              │
                              ▼
                    ┌───────────────────┐
                    │ Snowflake Internal│
                    │      Stage        │
                    └─────────┬─────────┘
                              │
                              ▼
                    ┌───────────────────┐
                    │     RAW Layer     │
                    │  Source Tables    │
                    └─────────┬─────────┘
                              │
                              ▼
                    ┌───────────────────┐
                    │    dbt Models     │
                    │ SQL Transformations│
                    └─────────┬─────────┘
                              │
               ┌──────────────┼──────────────┐
               │              │              │
               ▼              ▼              ▼
        ┌────────────┐ ┌────────────┐ ┌────────────┐
        │  Staging   │ │ Dimensions │ │   Facts    │
        │   Layer    │ │   Layer    │ │   Layer    │
        └────────────┘ └────────────┘ └────────────┘
               │              │              │
               └──────────────┼──────────────┘
                              ▼
                    ┌───────────────────┐
                    │ Analytics-Ready   │
                    │      Data         │
                    └───────────────────┘
🛠️ Tech Stack
Programming & Query Languages
SQL – Data extraction, transformation, validation, and modeling
Python – Data processing and analytics support
Cloud & Data Warehouse
Snowflake – Cloud-based data warehouse
Snowflake Internal Stage – Data file staging and ingestion
Data Transformation
dbt (Data Build Tool) – SQL-based data transformation and analytics engineering
dbt Models – Staging, dimension, and fact transformations
dbt Snapshots – Historical data tracking
dbt Tests – Data quality and integrity validation
dbt Documentation – Data model documentation

🎯 Key Skills Demonstrated
**Data Engineering**
ETL / ELT
Data ingestion
Data transformation
Data pipelines
Data warehousing
Incremental processing
**Data Analytics**
SQL analytics
Data cleaning
Data validation
Exploratory analysis
Statistical analysis
KPI analysis
**Data Modeling**
Dimensional modeling
Fact tables
Dimension tables
Star schema concepts
Referential integrity
**Cloud**
Snowflake
Cloud data warehouse
Snowflake internal staging
**Analytics Engineering**
dbt
dbt models
dbt tests
dbt snapshots
dbt documentation
SQL transformations
**DevOps / Version Control**/
Git
GitHub
Version control


