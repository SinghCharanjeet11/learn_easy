# LearnEasy — Architecture Diagrams

| | |
|---|---|
| Document | ARCHITECTURE_DIAGRAMS.md (Phase 3 deliverable) |
| Format | Mermaid, editable in any Markdown editor; renders on GitHub/GitLab/VS Code |
| Source of truth | [ARCHITECTURE.md](ARCHITECTURE.md) and [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md). Diagrams must be updated together with those documents |
| Legend | Existing components: plain. **Proposed** components/tables: labelled `PROPOSED` (or a dashed border in flowcharts). Modified: `MODIFIED` |

## Index

| ID | Diagram | Type |
|---|---|---|
| DG-1 | System context | flowchart |
| DG-2 | High-level architecture (target) | flowchart |
| DG-3 | Backend component diagram | flowchart |
| DG-3b | Frontend component diagram | flowchart |
| DG-4a | ERD: identity, notes, jobs | erDiagram |
| DG-4b | ERD: resources, RAG, tutor | erDiagram |
| DG-4c | ERD: learning, interview, labs, operations | erDiagram |
| DG-5a | Authentication: register/login/renewal | sequence |
| DG-5b | Authorized request, CSRF, rate limit, revocation | sequence |
| DG-6a | Flow: note save and conflict | sequence |
| DG-6b | Flow: refinement job (durable worker) | sequence |
| DG-6c | Flow: grounded tutor answer | sequence |
| DG-6d | Flow: Code Lab run and server-verified prediction | sequence |
| DG-6e | Job lifecycle state machine | stateDiagram |
| DG-7 | Deployment architecture (production) | flowchart |

---

## DG-1 System context

```mermaid
flowchart LR
    learner["Learner<br/>(browser)"]
    operator["Operator<br/>(deploys, configures)"]
    subgraph LE["LearnEasy system"]
        sys["LearnEasy web app + API + worker"]
    end
    llm["Chat LLM provider<br/>OpenAI-compatible (optional)"]
    emb["Embedding provider<br/>OpenAI-compatible (optional, PROPOSED)"]
    asr["Speech-to-text provider<br/>Whisper-compatible (optional)"]
    assets["MediaPipe WASM + model<br/>(self-hosted, MODIFIED)"]

    learner -- "HTTPS: notes, resources, tutor, labs, assessments" --> sys
    learner -. "camera frames stay in browser" .-> assets
    operator -- "env vars, migrations, logs" --> sys
    sys -- "refine, evaluate, questions, grounded answers" --> llm
    sys -- "embed chunks and queries" --> emb
    sys -- "transcribe audio" --> asr
```

## DG-2 High-level architecture (target)

```mermaid
flowchart TB
    subgraph Browser
        ui["Next.js client<br/>React 19 features"]
        drafts[("Per-user drafts<br/>localStorage")]
        mp["MediaPipe (local)"]
        ui --- drafts
        ui --- mp
    end

    proxy["Reverse proxy - PROPOSED<br/>TLS, headers, body limits, real IP"]

    subgraph Runtime["Containers"]
        web["web: Next.js standalone<br/>MODIFIED (non-root)"]
        api["api: FastAPI x N<br/>stateless - MODIFIED"]
        worker["worker x M - PROPOSED<br/>jobs: ASR, refine, re-embed, purge, reap"]
        migrate["migrate (one-off) - PROPOSED<br/>alembic upgrade head"]
    end

    db[("PostgreSQL 16 + pgvector<br/>content, evidence, jobs,<br/>rate-limit buckets, vectors, FTS")]

    subgraph Providers["External providers (optional)"]
        llm["Chat LLM"]
        emb["Embeddings"]
        asr["ASR"]
    end

    ui -- "HTTPS same-origin" --> proxy
    proxy -- "/" --> web
    proxy -- "/api/*" --> api
    api -- "SQL" --> db
    worker -- "SQL (SKIP LOCKED claims)" --> db
    migrate -- "DDL" --> db
    api -- "sync: tutor answer, teach-back, interview" --> llm
    api -- "query embedding" --> emb
    worker -- "refine" --> llm
    worker -- "chunk embedding" --> emb
    worker -- "transcribe" --> asr

    classDef proposed stroke-dasharray: 5 5
    class proxy,worker,migrate proposed
```

## DG-3 Backend component diagram

```mermaid
flowchart LR
    subgraph HTTP["HTTP layer (api/)"]
        mw["Middleware<br/>CORS, security headers, request context/logging"]
        deps["deps.py<br/>get_db, get_current_user(+ver), require_csrf"]
        rl["rate_limit(policy) - PROPOSED"]
        r_auth["routes/auth"]
        r_notes["routes/notes + note_library"]
        r_res["routes/resources"]
        r_tutor["routes/tutor - PROPOSED"]
        r_lab["routes/code_lab"]
        r_learn["routes/learning"]
        r_health["routes/health (+ready)"]
    end

    subgraph Services["Service layer"]
        s_auth["auth"]
        s_notes["notes + revisions"]
        s_trans["transcription"]
        s_ref["refinement"]
        s_diag["diagrams"]
        s_ing["rag.ingestion + chunking"]
        s_ret["rag.retrieval"]
        s_gen["rag.generation"]
        s_tutor["modules/tutor service - MODIFIED"]
        s_lab["code_lab registry, runs,<br/>linked_list, stack, queue"]
        s_assess["assessment + recommendations"]
        s_int["interview"]
        s_jobs["jobs (enqueue/claim) - PROPOSED"]
    end

    subgraph Data["Repositories"]
        repo_notes["notes"]
        repo_res["resources (eligibility filters)"]
        repo_tutor["tutor - PROPOSED"]
        repo_lab["code_lab - PROPOSED"]
        repo_learn["learning - PROPOSED"]
        repo_jobs["jobs - PROPOSED"]
    end

    subgraph Adapters["Provider adapters"]
        a_llm["providers/llm (OpenAI-compatible) - PROPOSED shared client"]
        a_emb["Embedding: Demo hash / OpenAI-compatible"]
        a_rr["Reranker: pass-through"]
        a_asr["Transcription: Demo / Whisper HTTP"]
        a_gen["AnswerGenerator: Demo extractive / LLM grounded"]
    end

    wk["workers/run - PROPOSED"]
    db[("PostgreSQL")]

    mw --> deps --> rl
    r_auth --> s_auth
    r_notes --> s_notes & s_trans & s_ref & s_diag
    r_res --> s_ing & s_ret & s_gen
    r_tutor --> s_tutor
    r_lab --> s_lab
    r_learn --> s_assess & s_int
    s_tutor --> s_ret & s_gen
    s_lab --> s_assess
    s_trans & s_ref --> s_jobs
    wk --> s_trans & s_ref & s_ing
    s_notes --> repo_notes
    s_ing & s_ret --> repo_res
    s_tutor --> repo_tutor
    s_lab --> repo_lab
    s_assess & s_int --> repo_learn
    s_jobs --> repo_jobs
    s_ref & s_int & s_assess --> a_llm
    a_gen --> a_llm
    s_gen --> a_gen
    s_ing & s_ret --> a_emb
    s_ret --> a_rr
    s_trans --> a_asr
    repo_notes & repo_res & repo_tutor & repo_lab & repo_learn & repo_jobs --> db
    rl --> db
```

## DG-3b Frontend component diagram

```mermaid
flowchart TB
    subgraph Routes["app/ routes (thin)"]
        p_dash["/ (dashboard)"]
        p_auth["/login, /register"]
        p_notes["/notes"]
        p_res["/resources, /resources/[id] - PROPOSED"]
        p_tutor["/tutor, /tutor/[sessionId] - PROPOSED"]
        p_lab["/code-lab, /labs - MODIFIED"]
        p_learn["/learning, /interview"]
        p_brain["/learn/brain"]
        p_set["/settings - PROPOSED"]
    end

    shell["components/layout/app-shell<br/>RequireAuth + user menu - MODIFIED"]
    http["lib/http.ts - PROPOSED<br/>CSRF, ApiError, 401/429 handling"]
    sess["lib/session.ts + stores/session"]
    gen["types/api.gen.ts (generated)"]

    subgraph Features
        f_notes["notes: workspace, use-note-sync, drafts(per user),<br/>conflict-dialog, revision-history, voice, diagram"]
        f_rag["rag: resources, tutor, citation-chip"]
        f_lab["code-lab: registry, replay, renderers"]
        f_learn["learning, interview"]
        f_subj["subject-lab: brain module, gestures"]
    end

    Routes --> shell
    shell --> sess
    Features --> http
    sess --> http
    http --> gen
    p_notes --> f_notes
    p_res & p_tutor --> f_rag
    p_lab --> f_lab
    p_learn --> f_learn
    p_brain --> f_subj
    f_subj -. "structured region context" .-> f_rag
    f_lab -. "structured step context" .-> f_rag
```

---

## DG-4a ERD: identity, notes, jobs

```mermaid
erDiagram
    users ||--o{ folders : owns
    users ||--o{ tags : owns
    users ||--o{ notes : owns
    users ||--o| note_ai_settings : configures
    users ||--o{ transcription_jobs : owns
    users ||--o{ refinement_jobs : owns
    folders |o--o{ notes : files
    notes ||--o{ note_revisions : "has history"
    notes ||--o{ note_tags : tagged
    tags ||--o{ note_tags : labels
    notes ||--o{ transcription_jobs : "audio for"
    notes ||--o{ refinement_jobs : "refined by"

    users {
        int id PK
        string email UK
        string password_hash
        int token_version "PROPOSED 0005"
        timestamptz created_at
        timestamptz updated_at "PROPOSED 0005"
    }
    folders {
        int id PK
        int owner_id FK
        string name "UQ owner_id+name"
        timestamptz created_at
        timestamptz updated_at "PROPOSED 0005"
    }
    tags {
        int id PK
        int owner_id FK
        string name "UQ owner_id+name"
        timestamptz created_at
        timestamptz updated_at "PROPOSED 0005"
    }
    notes {
        int id PK
        int owner_id FK
        int folder_id FK "SET NULL"
        string title
        text content "raw, immutable history"
        text polished_content "AI or user polished"
        int version "optimistic concurrency"
        bool is_pinned
        bool is_favorite
        string course_id
        string lesson_id
        float timestamp_seconds
        string code_location
        string concept_id
        timestamptz created_at
        timestamptz updated_at
    }
    note_revisions {
        int id PK
        int note_id FK
        int version "UQ note_id+version"
        string source "raw, ai, user"
        string title
        text content
        timestamptz created_at
    }
    note_tags {
        int note_id PK
        int tag_id PK
    }
    note_ai_settings {
        int id PK
        int owner_id FK "unique"
        bool auto_refine_after_pause
        int pause_seconds
    }
    transcription_jobs {
        int id PK
        int note_id FK
        int owner_id FK
        string status "pending running completed failed"
        string mode "demo live"
        text transcript
        string error
        bytea audio_data "only if retained"
        int attempts "PROPOSED 0005"
        int max_attempts "PROPOSED 0005"
        timestamptz available_at "PROPOSED 0005"
        timestamptz lease_expires_at "PROPOSED 0005"
        timestamptz created_at
        timestamptz updated_at
    }
    refinement_jobs {
        int id PK
        int note_id FK
        int owner_id FK
        int input_version
        json settings
        string status "pending running completed stale failed"
        text output
        string error
        string mode
        int attempts "PROPOSED 0005"
        int max_attempts "PROPOSED 0005"
        timestamptz available_at "PROPOSED 0005"
        timestamptz lease_expires_at "PROPOSED 0005"
        timestamptz accepted_at "PROPOSED 0005"
        timestamptz created_at
        timestamptz updated_at
    }
```

## DG-4b ERD: resources, RAG, tutor

```mermaid
erDiagram
    users ||--o{ learning_resources : owns
    learning_resources ||--o{ resource_chunks : "split into"
    users ||--o{ resource_chunks : "owns (denormalised)"
    users ||--o{ tutor_sessions : "owns (PROPOSED)"
    tutor_sessions ||--o{ tutor_messages : "contains (PROPOSED)"
    learning_resources ||--o{ resource_index_jobs : "embedded by (PROPOSED)"

    resource_index_jobs {
        int id PK "PROPOSED 0006"
        int resource_id FK
        int owner_id FK
        string embedding_model
        string status "pending running completed failed"
        string error
        int attempts
        int max_attempts
        timestamptz available_at
        timestamptz lease_expires_at
        timestamptz created_at
        timestamptz updated_at
    }

    learning_resources {
        int id PK
        int owner_id FK
        string title
        string filename "sanitised"
        string mime_type
        string source_type "note transcript pdf slides code"
        string access_scope "private (shared reserved)"
        bool is_active
        string status "PROPOSED 0006: indexing ready failed"
        int chunk_count
        string content_hash "sha256"
        timestamptz created_at
        timestamptz updated_at "PROPOSED 0005"
    }
    resource_chunks {
        int id PK
        int resource_id FK
        int owner_id FK
        int ordinal "UQ resource_id+ordinal"
        text content "GIN tsvector index"
        string source_type
        int page
        int slide
        float start_ts
        float end_ts "timestamp boundary filter"
        string code_path
        int line_start
        int line_end
        vector embedding "MODIFIED 0006: was JSON, HNSW index"
        string embedding_model "PROPOSED 0006"
        timestamptz created_at
    }
    tutor_sessions {
        int id PK "PROPOSED 0008"
        int owner_id FK
        string title
        json context "none, brain_region, code_lab_step"
        timestamptz created_at
        timestamptz updated_at
    }
    tutor_messages {
        int id PK "PROPOSED 0008"
        int session_id FK
        int owner_id FK
        string role "learner tutor"
        text text
        json claims "claims with verified citations"
        bool insufficient_evidence
        string mode "demo live"
        float allowed_max_seconds
        timestamptz created_at
    }
```

## DG-4c ERD: learning, interview, labs, operations

```mermaid
erDiagram
    concepts ||--o{ assessments : "assessed by"
    concepts ||--o{ misconceptions : "has (PROPOSED)"
    concepts ||--o{ assessment_attempts : about
    concepts ||--o{ learning_evidence : about
    assessments |o--o{ assessment_attempts : "used in"
    assessment_attempts |o--o| learning_evidence : produces
    users ||--o{ assessment_attempts : owns
    users ||--o{ learning_evidence : owns
    users ||--o{ interview_sessions : owns
    users ||--o{ code_lab_runs : "owns (PROPOSED)"
    code_lab_runs ||--o{ code_lab_predictions : "predicted in (PROPOSED)"
    code_lab_predictions |o--o| assessment_attempts : "records evidence"

    concepts {
        string id PK "e.g. ll-insertion"
        string title
        text description
        json prerequisites
        json rubric "keywords, pass_score"
        json revisit "type, path, region_id"
        string domain "PROPOSED 0005: dsa, neuro"
    }
    assessments {
        int id PK
        string concept_id FK
        string kind "quiz"
        text prompt
        json expected_keywords
        json rubric
    }
    misconceptions {
        int id PK "PROPOSED 0005"
        string concept_id FK
        text misconception
        text follow_up
    }
    assessment_attempts {
        int id PK
        int owner_id FK
        int assessment_id FK "SET NULL"
        string concept_id FK
        string kind "quiz prediction teach_back interview"
        text response
        float score
        text feedback
        timestamptz created_at
    }
    learning_evidence {
        int id PK
        int owner_id FK
        string concept_id FK
        int attempt_id FK "SET NULL"
        string kind
        float score
        string state "demonstrated developing uncertain not_assessed"
        text explanation
        json revisit
        timestamptz created_at
    }
    interview_sessions {
        int id PK
        int owner_id FK
        string target_role
        json domains "PROPOSED 0005"
        string status "in_progress completed"
        json questions
        json answers
        json scorecard
        string mode
        timestamptz created_at
        timestamptz updated_at "PROPOSED 0005"
    }
    code_lab_runs {
        int id PK "PROPOSED 0007"
        int owner_id FK
        string module_id "linked-list stack queue"
        json program
        json events
        json final_state
        string events_sha256
        bool has_error
        timestamptz created_at
    }
    code_lab_predictions {
        int id PK "PROPOSED 0007"
        int run_id FK
        int owner_id FK
        int seq "UQ run_id+seq"
        string predicted_type
        bool correct "server-judged"
        int attempt_id FK
        timestamptz created_at
    }
    rate_limit_buckets {
        string key PK "PROPOSED 0005: policy, subject, window"
        timestamptz window_start
        int count
        timestamptz expires_at
    }
    revoked_tokens {
        string jti PK "PROPOSED 0005: single-session logout"
        timestamptz expires_at "purged by worker"
    }
```

---

## DG-5a Authentication: register, login, sliding renewal

```mermaid
sequenceDiagram
    autonumber
    actor L as Learner
    participant W as Next.js client
    participant P as Proxy
    participant A as API auth routes
    participant RL as Rate limiter (PG store)
    participant S as Auth service
    participant D as PostgreSQL

    L->>W: Submit email + password
    W->>P: POST /api/v1/auth/login
    P->>A: forward (X-Forwarded-For)
    A->>RL: check policy auth-credential (IP and email hash)
    alt over limit
        RL-->>A: limited
        A-->>W: 429 rate_limited + Retry-After
    else allowed
        A->>S: authenticate(email, password)
        S->>D: SELECT user by normalised email
        S->>S: Argon2 verify
        alt invalid
            S-->>A: Unauthorized
            A-->>W: 401 invalid credentials (generic)
        else valid
            S-->>A: user (id, token_version)
            A->>A: JWT sub, ver, iat, exp=+30m and new CSRF token
            A-->>W: 200 user + csrf, Set-Cookie access_token (HttpOnly) and csrf_token
            W->>W: hydrate session store, switch drafts namespace to user id
        end
    end

    Note over W,A: Later, any authenticated request past half the token lifetime
    W->>A: GET /api/v1/notes (cookie)
    A->>A: verify JWT and ver, iat within absolute lifetime
    A-->>W: 200 + Set-Cookie refreshed access_token (sliding renewal)
```

## DG-5b Authorized request, CSRF, rate limit, revocation

```mermaid
sequenceDiagram
    autonumber
    participant W as Next.js client (lib/http)
    participant MW as Middleware
    participant DP as Dependencies
    participant H as Route handler
    participant SV as Service
    participant D as PostgreSQL

    W->>MW: PATCH /api/v1/notes/7 with cookie, X-CSRF-Token, If-Match
    MW->>MW: request id, security headers, JSON log context
    MW->>DP: get_current_user
    DP->>D: SELECT user by sub
    alt bad token or token ver differs from users.token_version
        DP-->>W: 401 auth_required
    end
    DP->>DP: require_csrf (cookie equals header, constant-time)
    alt mismatch
        DP-->>W: 403 csrf_failed
    end
    DP->>D: rate_limit(policy) upsert bucket (only where a policy applies)
    DP->>H: user, db
    H->>SV: save_note(owner_id, note_id, payload, version)
    SV->>D: SELECT note WHERE id and owner_id FOR UPDATE
    alt not found or foreign
        SV-->>W: 404 not_found
    else stale version
        SV-->>W: 409 version_conflict (current_version in details)
    else ok
        SV->>D: UPDATE note, INSERT revision if content changed, COMMIT
        SV-->>H: note
        H-->>W: 200 + ETag
    end

    Note over W,D: Logout (this browser) vs password change or logout-all (every session)
    W->>H: POST /auth/logout (CSRF)
    H->>SV: revoke_session(jti, exp)
    SV->>D: INSERT revoked_tokens (jti, expires_at)
    H-->>W: 200, cookies cleared, client purges this user's drafts
    W->>H: POST /auth/password or /auth/logout-all (CSRF)
    H->>SV: revoke_all(user)
    SV->>D: UPDATE users SET token_version = token_version + 1
    H-->>W: 200 (password change re-issues a cookie for this browser)
```

---

## DG-6a Flow: note save and conflict resolution

```mermaid
sequenceDiagram
    autonumber
    actor L as Learner
    participant E as Editor (use-note-sync)
    participant LS as localStorage drafts v2 by user
    participant API as Notes API
    participant D as PostgreSQL

    L->>E: type
    E->>LS: write draft (syncState pending)
    E->>E: debounce 650 ms
    E->>API: PATCH /notes/{id} If-Match "v"
    alt 200
        API->>D: version + 1, raw revision if title or content changed
        API-->>E: note v+1, ETag
        E->>LS: mark synced unless newer local edits exist
    else 409 version_conflict
        API-->>E: 409, details current_version
        E->>API: GET /notes/{id}
        E->>L: Conflict dialog shows server and local versions
        alt keep mine
            E->>API: PATCH with If-Match current version and local content
        else take server
            E->>LS: replace draft with server note
        else save mine as new note
            E->>API: POST /notes with local content
        end
    else network error
        E->>LS: syncState failed, retry on online event
    end
```

## DG-6b Flow: refinement job with durable worker

```mermaid
sequenceDiagram
    autonumber
    participant W as Client
    participant API as Notes API
    participant D as PostgreSQL
    participant WK as Worker
    participant LLM as Chat LLM (or demo)

    W->>API: POST /notes/{id}/refinements (input_version, level)
    API->>D: verify note.version equals input_version
    API->>D: INSERT refinement_jobs status pending
    API-->>W: 202 job
    loop poll with backoff
        W->>API: GET /notes/{id}/refinements/{job}
        API-->>W: status
    end
    WK->>D: claim job FOR UPDATE SKIP LOCKED, status running, lease 120s
    WK->>D: read note, stale if version moved
    WK->>WK: mask protected spans
    WK->>LLM: refine masked text (timeout 90s)
    alt provider error and attempts below max
        WK->>D: status pending, available_at backoff, attempts + 1
    else output loses a protected token
        WK->>D: status failed, error protected_content_changed
    else ok
        WK->>D: lock note, if version unchanged then completed with output, else stale
    end
    W->>API: POST /notes/{id}/refinements/{job}/accept
    API->>D: job completed and note.version equals job.input_version
    API->>D: polished_content = output, version + 1, revision source ai, accepted_at
    API-->>W: 200 note
```

## DG-6c Flow: grounded tutor answer

```mermaid
sequenceDiagram
    autonumber
    participant W as Tutor UI
    participant T as Tutor routes and service
    participant R as Retrieval
    participant D as PostgreSQL + pgvector
    participant EM as Embedding adapter
    participant G as Generator (LLM grounded or demo extractive)
    participant V as CitationVerifier

    W->>T: POST /tutor/sessions/{id}/messages (text, allowed_max_seconds, context)
    T->>D: verify session owner
    T->>R: retrieve(owner, query, t_max, top_k)
    R->>EM: embed(query)
    R->>D: eligibility filter (owner, active, end_ts at most t_max) then FTS rank
    R->>D: same filter then ORDER BY embedding distance LIMIT k x 4
    R->>R: RRF fuse, rerank, top_k
    R-->>T: evidence (chunks)
    T->>G: generate(question, evidence as untrusted JSON, context)
    G-->>T: claims with chunk_ids (schema-validated)
    T->>V: verify claims against retrieved evidence
    alt unverifiable or no evidence
        T->>D: store tutor message insufficient_evidence true
        T-->>W: insufficient-evidence answer, mode
    else verified
        T->>D: store tutor message with claims and citations
        T-->>W: answer, claims, citations, mode demo or live
    end
```

## DG-6d Flow: Code Lab run and server-verified prediction

```mermaid
sequenceDiagram
    autonumber
    participant W as Code Lab UI
    participant C as Code Lab API
    participant M as Module service (linked-list, stack, queue)
    participant D as PostgreSQL
    participant AS as Assessment service

    W->>C: POST /code-lab/linked-list/run (ops)
    C->>M: run(program) deterministic, bounded
    M-->>C: events, final_state
    C->>D: INSERT code_lab_runs (program, events, sha256)
    C-->>W: run_id, events, final_state, mode
    W->>W: replay reducer up to cursor, prediction mode hides next event
    W->>C: POST /code-lab/runs/{run_id}/predictions (seq, predicted_type)
    C->>D: load run by id and owner, event at seq
    C->>C: correct = predicted_type equals event.type
    C->>AS: record prediction evidence for concept mapped from op
    AS->>D: attempt + evidence, re-derive state
    C-->>W: correct, actual event, evidence_state
```

## DG-6e Job lifecycle state machine

```mermaid
stateDiagram-v2
    [*] --> pending: API enqueues (202)
    pending --> running: worker claims (SKIP LOCKED), lease set
    running --> completed: success
    running --> stale: refinement only, note version advanced
    running --> pending: transient provider error, attempts below max, backoff
    running --> failed: permanent error or attempts exhausted
    running --> pending: lease expired, reaper re-queues
    completed --> [*]
    stale --> [*]
    failed --> [*]
    note right of completed
        refinement: accept endpoint sets accepted_at
        retention purge deletes old rows
    end note
```

---

## DG-7 Deployment architecture (production, v1.0)

```mermaid
flowchart TB
    internet(("Internet"))
    subgraph Host["Container host or platform"]
        subgraph Edge
            caddy["proxy: Caddy 2<br/>:443 TLS (auto), :80 redirect<br/>HSTS, body limit, real IP"]
        end
        subgraph App["Application network (private)"]
            web["web: Next.js standalone<br/>node 22, non-root, :3000"]
            api1["api-1: uvicorn FastAPI<br/>non-root, :8000"]
            api2["api-2: uvicorn FastAPI<br/>non-root, :8000"]
            wk["worker: python -m app.workers.run<br/>non-root"]
            mig["migrate (one-off)<br/>alembic upgrade head"]
        end
        subgraph DataTier["Data network (private)"]
            pg[("postgres: pgvector/pgvector:pg16<br/>volume pgdata, app role + migrator role")]
            bk["backup job: pg_dump / PITR<br/>(managed PG preferred)"]
        end
    end
    prov["LLM / Embeddings / ASR providers"]
    ci["CI: GitHub Actions<br/>lint, type, test, PG migrate, e2e, audit, build, scan"]
    reg[("Container registry")]

    internet --> caddy
    caddy -- "/" --> web
    caddy -- "/api/*" --> api1 & api2
    api1 & api2 & wk --> pg
    mig --> pg
    bk --> pg
    api1 & api2 & wk -- "HTTPS egress only" --> prov
    ci --> reg --> Host
```
