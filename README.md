# MANA NEERU

**Smart Water Governance & Grievance Portal**

Mana Neeru connects citizens, water supply authorities, and government administrators to report water issues, follow complaint resolution, monitor ward-level supply and quality, and receive sensor-generated alerts.

## Project structure

- `frontend/` — React 19, Vite, React Router, and Tailwind CSS
- `backend/` — Express 5 REST API, Mongoose models, JWT authentication, and image uploads
- MongoDB — stores users, wards, complaints, water status, and sensor readings

The existing authentication, database connection, image upload service, and legacy API mounts are retained. The Mana Neeru interface and new water service APIs use the existing application structure and dependencies.

## Run locally

Requirements: Node.js, npm, and MongoDB.

1. Configure `backend/.env`:

   ```env
   PORT=8000
   DB_URL=mongodb://127.0.0.1:27017/mana-neeru
   SECRETKEY=replace-with-a-long-random-secret
   SENSOR_API_KEY=replace-with-a-separate-long-random-secret
   # Optional, exact origin of the deployed frontend:
   FRONTEND_URL=https://your-mana-neeru-app.vercel.app
   # Optional, needed only for image uploads:
   CLOUDINARY_CLOUD_NAME=
   CLOUDINARY_API_KEY=
   CLOUDINARY_API_SECRET=
   ```

2. Configure `frontend/.env`:

   ```env
   VITE_API_URL=http://localhost:8000
   ```

3. Install and start each app in its own terminal:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

The frontend is served at `http://localhost:5173`. `VITE_API_URL` may be a backend origin or an origin already ending in `/api`.

## Accounts and roles

- Citizen registration is open at `/register`. New accounts are always created as `citizen`.
- `authority` and `admin` accounts must be provisioned by an administrator. To bootstrap the first admin, create a citizen account, then update that user's role in MongoDB (the default Mongoose collection is `users`):

  ```javascript
  db.users.updateOne(
    { email: "admin@example.com" },
    { $set: { role: "admin" } }
  )
  ```

- An administrator can promote a citizen to `authority`, create wards, and assign each ward to an authority from the portal.
- To provision a GHMC worker, first create their account at `/register` or have them register, then sign in as an admin and set their role to `Authority` at `/admin/users`. Create wards and assign the worker at `/admin/wards`. Authority accounts can sign in at `/login` and see complaints routed to their assigned wards. Admin accounts can view all complaints at `/admin/complaints`.
- Existing legacy `user` accounts can sign in as citizens. Legacy delivery roles remain in the database model for compatibility with the retained API modules.

The first admin must be bootstrapped by updating a registered user's `role` to `admin` in MongoDB (see above). Public registration always creates a citizen account.

## Complaint locations and routing

Citizens can enter an address/landmark or allow the browser to capture GPS coordinates. GPS permission is optional; the form works with an address instead. GPS coordinates do not automatically identify a ward because the app has no ward-boundary or reverse-geocoding dataset. Reports submitted without a ward are visible to admins as unassigned; an admin can route a report to a ward from its complaint details. Assigned ward authorities then see it in their complaint list.

## Water API

All authenticated endpoints use the existing JWT bearer token or auth cookie. Water API responses use `{ success, data }` on success and `{ success: false, message }` on errors.

| Method | Endpoint | Access |
|---|---|---|
| `GET` | `/api/water/dashboard` | Citizen, authority, admin |
| `GET` | `/api/water/wards` | Authenticated |
| `POST` | `/api/water/wards` | Admin |
| `PUT` | `/api/water/wards/:wardId/authority` | Admin |
| `GET` | `/api/water/wards/:wardId/status` | Authenticated |
| `GET` | `/api/water/complaints` | Citizen sees own; authority sees assigned wards; admin sees all |
| `POST` | `/api/water/complaints` | Citizen |
| `PATCH` | `/api/water/complaints/:id/ward` | Admin |
| `PATCH` | `/api/water/complaints/:id` | Authority for assigned wards, admin |
| `GET` | `/api/water/users` | Admin |
| `PUT` | `/api/water/users/:id/role` | Admin |
| `GET` | `/api/water/sensor-readings` | Authority, admin |
| `POST` | `/api/water/iot/readings` | IoT device with `x-api-key` |
| `POST` | `/api/water/iot/simulate` | Admin |

Complaint categories are `No Water Supply`, `Water Leakage`, `Contaminated Water`, `Low Water Pressure`, and `Irregular Water Supply`. Statuses are `Pending`, `Acknowledged`, `In Progress`, `Resolved`, and `Rejected`. Contamination complaints are marked critical; no-supply complaints are high priority.

## ESP32 sensor ingestion

Set `SENSOR_API_KEY` on the backend, then send readings to `POST /api/water/iot/readings`:

```json
{
  "ward_id": "W12",
  "flow_lpm": 0.0,
  "tds_ppm": 680,
  "status": "ALERT"
}
```

Provide the configured secret in the `x-api-key` header. The API accepts non-negative flow and TDS values and a `NORMAL` or `ALERT` device status. A zero flow creates or links a no-supply incident; TDS above 500 ppm creates or links a critical water-quality incident. An unresolved incident is sensor-verified and linked to its readings. A unique active-incident index prevents duplicate sensor tickets for a ward/category until the incident is resolved or rejected.

Administrators can use **IoT monitoring → Simulate sensor data** to exercise this workflow without hardware. Simulated readings are stored with source `simulated` and clearly labelled in the portal; they are not represented as hardware data.

## Images and validation

Complaint image uploads reuse the existing `/api/uploads` endpoint and require valid Cloudinary configuration. Complaint reporting remains available without images. Frontend checks:

```powershell
cd frontend
npm run build
npm run lint
```
