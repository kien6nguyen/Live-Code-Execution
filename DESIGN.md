# System Design & Architecture - Live Code

This document provides a deep dive into the technical design, architectural patterns, and scalability considerations of the Live Code execution system.

---

## 1. Architecture Overview

The system is built on a distributed, asynchronous model to decouple user interaction from resource-intensive code execution.

### End-to-End Request Flow

1.  **Code Session Creation**:
    -   When a user opens the app, a `POST /code-sessions` request is sent.
    -   The server creates a record in SQLite and returns a `session_id`.
2.  **Autosave Behavior**:
    -   The frontend triggers a `PATCH /code-sessions/:id` whenever the code editor changes (debounced).
    -   This ensure that even if the page is refreshed, the user's progress is persisted.
3.  **Execution Request**:
    -   The user clicks "Run". The frontend sends `POST /code-sessions/:id/run`.
    -   The API creates an **Execution** record with status `QUEUED`.
    -   The job is pushed into the **Redis** queue via **BullMQ**.
4.  **Background Execution**:
    -   One or more **Workers** listen to the queue.
    -   A worker picks up the job, marks the execution as `RUNNING`.
    -   It writes the code to a temporary file, spawns a child process with resource limits, and captures stdout/stderr.
5.  **Result Polling**:
    -   The frontend polls `GET /executions/:id` every 1-2 seconds until the status is no longer `QUEUED` or `RUNNING`.
    -   Once finished, the UI displays the output and execution time.

### Queue-Based Execution Design
Using a queue (BullMQ) provides:
-   **Rate Limiting**: We can control how many code samples run at once per worker.
-   **Durability**: If a worker crashes while processing, BullMQ handles the visibility timeout and can move the job back to the queue or a failed state.

### Execution Lifecycle and State Management
-   **QUEUED**: Job is in Redis, waiting for an available worker.
-   **RUNNING**: Worker has picked up the job and is currently executing the code.
-   **COMPLETED**: Process exited with code 0.
-   **FAILED**: Process exited with a non-zero code or failed to compile.
-   **TIMEOUT**: Process exceeded the 15s hard limit and was killed.

---

## 2. Reliability & Data Model

### Idempotency Handling
-   **Unique IDs**: Every execution is assigned a UUID.
-   **Atomic Updates**: Workers use atomic database updates to transition states, ensuring that once a job is marked as `RUNNING`, no other worker will attempt to start it (handled by BullMQ's locking mechanism).

### Failure Handling
-   **Timeouts**: To prevent infinite loops or long-running processes from hanging workers, a hard 15s timeout is enforced at the `child_process` level.
-   **Compilation Errors**: Caught during the compile phase (for C++/Java) and immediately marked as `FAILED` with details in `stderr`.
-   **Job Retries**: Currently, code execution jobs are **not** automatically retried if they fail (a user's code crashing shouldn't be retried). However, if a *worker* crashes (infrastructure failure), BullMQ can be configured to retry the job.

---

## 3. Scalability Considerations

### Handling Many Concurrent Sessions
-   **Redis as a Buffer**: Redis acts as a high-performance buffer. If thousands of requests come in, they wait in the queue without crashing the API server.
-   **Stateless API**: The Express backend is stateless (besides the database connection) and can be scaled behind a load balancer.

### Horizontal Scaling
-   **Worker Scaling**: We can spin up multiple "Worker" containers. Each worker will pull one job at a time from Redis. Adding more workers directly increases the system's throughput (decreases time spent in `QUEUED`).
-   **Vertical Limits**: Every execution is limited to 128MB RAM and 1 CPU core to ensure no single execution starves the host machine.

### Potential Bottlenecks & Mitigations
-   **Disk I/O**: Constant writing/deletion of temp files. *Mitigation*: Use a RAM disk (`/dev/shm` in Linux) for the `temp` directory.
-   **Single Database (SQLite)**: SQLite is great for prototypes but hits locks on high concurrency. *Mitigation*: Migrate to PostgreSQL if scaling beyond 100+ concurrent writes per second.

---

## 4. Trade-offs

### Technology Choices
-   **Node.js**: Chosen for its event-driven nature, which is excellent for managing asynchronous child processes.
-   **BullMQ**: Built on Redis, it is significantly more reliable than simple in-memory queues or hand-rolled logic.

### Optimization Goals
-   **Simplicity & Speed**: Optimized for a frictionless "Write & Run" experience. We chose `child_process` for near-instant startup times compared to cold-starting Docker containers.
-   **Reliability**: Prioritized the decoupling of the API and Execution. A crash in the user's code or the worker script won't crash the web server.

### Production Readiness Gaps
1.  **Security (The Sandbox Gap)**: Running `child_process` is not a true security sandbox. A malicious user could attempt to read system files or perform network attacks. In production, these should run inside **gVisor** or **Firecracker** microVMs.
2.  **Monitoring**: Needs structured logging (ELK/Graylog) and metrics (Prometheus/Grafana) to track median execution times and error rates.
3.  **Authentication**: Currently, sessions are public if you have the UUID. Production would require user accounts and rate limiting per user ID.
