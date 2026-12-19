# Author structure editor (Draft only)

Requires `Authorization: Bearer <JWT>` with the `Author` role. Only the owner may read or change their course. Only `Draft` courses can be structurally modified. The existing course API creates a draft (`POST /api/courses`), lists drafts (`GET /api/author/courses`), updates metadata (`PATCH /api/courses/{id}`), and publishes (`POST /api/courses/{id}/publish`).

## Routes

| Method | Route | Request | Result |
| --- | --- | --- | --- |
| GET | `/api/author/courses/{id}/editor` | – | full course outline, including lesson content |
| POST | `/api/author/courses/{id}/modules` | `{"title":"...","description":"..."}` | module |
| PUT / DELETE | `/api/author/modules/{id}` | same JSON for PUT | updated module / 204 |
| POST | `/api/author/modules/{id}/topics` | `{"title":"...","description":"..."}` | topic |
| PUT / DELETE | `/api/author/topics/{id}` | same JSON for PUT | updated topic / 204 |
| POST | `/api/author/topics/{id}/lessons` | `{"title":"...","content":"..."}` | lesson |
| PUT / DELETE | `/api/author/lessons/{id}` | same JSON for PUT | updated lesson / 204 |

New items receive sequential `sortOrder` values; manual reordering is not implemented. Titles must contain 1–200 nonwhitespace characters, descriptions and lesson content must be nonempty; all fields reject null bytes. Writes to published/archived courses return 409, unauthorized authors return 403, missing IDs return 404. Concurrent sort-order inserts and deletions blocked by references can return 409; clients should reload before retrying.

## Limitations

- This patch provides **modules, topics and text lessons** only. Authoring questions/tests and runnable labs are separate features.
- Deletion of a parent removes its children when DB constraints permit; deletion of referenced lessons and topics may return 409. Confirm before deleting.
- Publishing already requires at least one complete lesson. The existing publish method sets `IsPublished` on complete lessons.
- This patch intentionally does not add a public role-granting API. `Author` must be granted by an authorized administrator.
