# PostgreSQL schema

This describes the schema at Alembic head `0005` ([migration history](../backend/alembic/versions/)). All 13 application tables use `id uuid` as the primary key and have a `created_at timestamptz` column. Alembic also maintains its own `alembic_version` table. See the [architecture document](ARCHITECTURE.md) for the broader design.

```mermaid
erDiagram
    USERS ||..o{ SESSIONS : has
    USERS ||..o{ ORGANIZATION_MEMBERS : joins
    ORGANIZATIONS ||..o{ ORGANIZATION_MEMBERS : includes
    ORGANIZATIONS ||..o{ ORGANIZATION_DOCUMENTS : owns
    USERS |o..o{ ORGANIZATION_DOCUMENTS : uploads
    VEHICLES ||..o{ SERVICE_RECORDS : has
    ORGANIZATIONS |o..o{ SERVICE_RECORDS : submits
    USERS |o..o{ SERVICE_RECORDS : records
    SERVICE_RECORDS |o..o| SERVICE_RECORDS : corrects
    SERVICE_RECORDS ||..o{ ATTACHMENTS : has
    USERS |o..o{ ATTACHMENTS : uploads
    USERS ||..o{ WATCHLISTS : follows
    VEHICLES ||..o{ WATCHLISTS : is_watched
    USERS ||..o{ NOTIFICATIONS : receives
    USERS |o..o{ API_KEYS : issues
    API_KEYS ||..o{ PARTNER_WATCHLISTS : owns
    VEHICLES ||..o{ PARTNER_WATCHLISTS : is_watched
    USERS |o..o{ AUDIT_EVENTS : performs
```

| Table | Key fields and data types | Relationship or constraint |
| --- | --- | --- |
| `users` | `email varchar(320)`, `password_hash varchar(255)`, `role varchar(32)`, `status varchar(32)`, `must_change_password boolean` | Unique email. |
| `sessions` | `user_id uuid`, `token_hash varchar(128)`, `expires_at timestamptz`, `revoked_at timestamptz` | Each session belongs to a user. Token hashes are unique. |
| `organizations` | `name varchar(200)`, `kind varchar(32)`, `registration_number varchar(64)`, `status varchar(32)`, `reviewed_at timestamptz`, `rejection_reason varchar(500)` | Unique registration number. Rejected organizations require a rejection reason. |
| `organization_members` | `organization_id uuid`, `user_id uuid`, `role varchar(32)`, `status varchar(32)` | Joins users and organizations. One membership per user and organization pair. |
| `organization_documents` | `organization_id uuid`, `uploaded_by_id uuid`, `object_key varchar(512)`, `file_name varchar(255)`, `content_type varchar(100)`, `size_bytes integer`, `deleted_at timestamptz`, `purged_at timestamptz` | Each licence belongs to an organization and has a unique MinIO object key. The uploader reference is optional. `deleted_at` records removal and `purged_at` records object deletion from storage. |
| `vehicles` | `vin varchar(17)`, `make varchar(64)`, `model varchar(64)`, `model_year integer` | Unique VIN. |
| `service_records` | `vehicle_id uuid`, `organization_id uuid`, `staff_id uuid`, `service_date date`, `odometer_km integer`, `work_codes varchar(32)[]`, `is_mileage_flagged boolean`, `corrects_record_id uuid`, `correction_reason varchar(32)` | Every record references a vehicle. The organization and staff foreign keys are nullable, with names kept in the record. A correction can link to another record through a unique self-reference. |
| `attachments` | `service_record_id uuid`, `uploaded_by_id uuid`, `object_key varchar(512)`, `size_bytes integer`, `access_scope varchar(32)`, `deleted_at timestamptz` | Metadata for service record attachments, with a unique object key. The uploader foreign key is nullable. |
| `watchlists` | `user_id uuid`, `vehicle_id uuid`, `notifications_enabled boolean` | One watch per user and vehicle pair. |
| `notifications` | `user_id uuid`, `event_type varchar(64)`, `payload jsonb`, `read_at timestamptz` | Each notice belongs to its recipient. A null `read_at` indicates an unread notice. |
| `api_keys` | `issued_by_id uuid`, `partner_name varchar(120)`, `key_prefix varchar(16)`, `key_hash varchar(255)`, `scopes varchar(32)[]`, `revoked_at timestamptz` | A key belongs to a named partner. Its issuer is an optional user reference. The key prefix is unique. |
| `partner_watchlists` | `api_key_id uuid`, `vehicle_id uuid`, `preferences jsonb`, `label varchar(100)`, `last_checked_at timestamptz` | One watch per API key and vehicle pair. |
| `audit_events` | `actor_id uuid`, `actor_label varchar(320)`, `action varchar(64)`, `target_type varchar(64)`, `target_id varchar(64)`, `details jsonb` | Optional actor reference. Target type and ID identify the audited object without a foreign key. |

### Data rules

- PostgreSQL enforces append-only service history with a trigger. Removing an organization or staff account can clear the respective foreign key; the stored names and record contents are preserved. The mileage check locks the vehicle row before saving the service record, and corrections are recorded as linked inserts.
- Notification creation and the related change commit together. Redis carries live events between API processes, while PostgreSQL holds the data needed to refresh the inbox and timeline after reconnects.
- `organization_documents` stores private licence metadata and removal timestamps. MinIO stores the bytes. The separate `attachments` table references service records. See the [licence API guide](../backend/README.md#organisation-licence-documents-ve-03) and [paired backup procedure](BACKUP.md).
