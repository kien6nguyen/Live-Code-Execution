# Live Code - Remote Code Execution System

A robust, real-time remote code execution platform supporting Python, JavaScript, C++, and Java. Built with a distributed architecture using Node.js, React, and BullMQ.

## Setup Instructions

### Prerequisites
- [Docker](https://www.docker.com/products/docker-desktop/) & Docker Compose
- Node.js (v18+) - *Optional, for development without Docker*
- Redis - *Optional, for development without Docker*

### Running with Docker (Recommended)
The easiest way to get the system running is using Docker Compose:

1. Clone the repository.
2. Navigate to the root folder.
3. Run the following command:
   ```bash
   docker compose up --build
   ```
4. Access the application:
   - **Frontend**: [http://localhost:5173](http://localhost:5173)
   - **Backend API**: [http://localhost:3001](http://localhost:3001)

### Local Development (Manual)
If you prefer to run services manually:

#### Backend:
1. Ensure Redis is running on `localhost:6379`.
2. Install dependencies: `cd backend && npm install`.
3. Start dev server: `npm run dev`.

#### Frontend:
1. Install dependencies: `cd frontend && npm install`.
2. Start dev server: `npm run dev`.

---

## Architecture

The system follows a **Producer-Consumer** architecture to ensure reliability and scalability:

1.  **Frontend (React + Monaco Editor)**: User writes code and sends an execution request.
2.  **API Gateway (Express)**: Manages code sessions and creates execution records in **SQLite**.
3.  **Job Queue (BullMQ + Redis)**: Standardizes and queues execution requests. This decouples the API response from the heavy lifting of running code.
4.  **Worker (Node.js)**: Picks up jobs from Redis, creates a temporary secure environment, executes the code using `child_process`, and updates the database with results.

```mermaid
graph TD
    A[Frontend: Monaco Editor] -->|POST /run| B[Backend API: Express]
    B -->|Create Record| C[SQLite Database]
    B -->|Push Job| D[Redis: BullMQ]
    D -->|Poll Job| E[Worker]
    E -->|Write Temp File| F[Local FS]
    E -->|Spawn Process| G[Child Process: py/node/g++/java]
    G -->|Stdout/Stderr| E
    E -->|Update Result| C
    A -->|Poll Status| B
```

---

## API Documentation

### Base URL: `http://localhost:3001/api`

#### 1. Create Code Session
- **Endpoint**: `POST /code-sessions`
- **Body**:
  ```json
  { "language": "python", "source_code": "print('Hello')" }
  ```
- **Response**: `201 Created`
  ```json
  { "session_id": "uuid", "status": "ACTIVE" }
  ```

#### 2. Get/Update Session
- **Endpoint**: `GET /code-sessions/:id` / `PATCH /code-sessions/:id`

#### 3. Execute Code
- **Endpoint**: `POST /code-sessions/:id/run`
- **Response**: `200 OK`
  ```json
  { "execution_id": "uuid", "status": "QUEUED" }
  ```

#### 4. Get Execution Result
- **Endpoint**: `GET /executions/:id`
- **Response**:
  ```json
  {
    "execution_id": "uuid",
    "status": "COMPLETED",
    "stdout": "Hello\n",
    "stderr": "",
    "execution_time_ms": 150
  }
  ```
  *Statuses: `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `TIMEOUT`.*

---

## Design Decisions & Trade-offs

-   **BullMQ/Redis**: Chosen over direct execution to prevent API blocking. If 100 users run code simultaneously, the API remains responsive while workers process jobs in order.
-   **SQLite**: Chosen for simplicity and zero-configuration in a lab environment.
-   **Child Process vs. Docker Containers**: Currently, code runs in a direct child process with RAM limits (`--max-old-space-size`, `-Xmx`).
    -   *Trade-off*: Faster startup time than spinning up a new container for every execution, but less isolation than a full gVisor or Docker sandbox.
-   **Polling vs. WebSockets**: The current implementation uses polling for status updates.
    -   *Trade-off*: Simpler to implement and debug for a MVP, but less efficient than WebSockets/SSE for real-time updates.

---

## Improvements with More Time

1.  **Strict Sandboxing**: Move from child processes to specialized sandboxes like **gVisor** or **Isolate** to prevent system-level attacks (e.g., fork bombs, file system access).
2.  **WebSockets Interface**: Replace polling with Socket.io for immediate result streaming (seeing output as it prints).
3.  **Multi-file Support**: Allow users to create multiple files in a single session.
4.  **Caching**: Cache compilation results for C++/Java to speed up subsequent runs of the same code.
5.  **Metrics & Monitoring**: Add a dashboard to see queue length, worker health, and execution success rates.
