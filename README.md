# Taskora — Real-Time Collaborative Project Management

A full-stack project management platform that helps teams organize projects, manage tasks, collaborate in real time, and track progress from one centralized workspace.

Taskora combines a modern Next.js frontend with a TypeScript and Express backend, providing secure authentication, role-based access control, real-time updates, file sharing, and collaborative project workflows.

<!-- Add your application screenshots here -->
<!-- Example: ![Taskora Dashboard](docs/images/dashboard.png) -->

## ✨ Key Features

- **Authentication & Security** — JWT authentication, refresh-token rotation, password reset, and secure password hashing.
- **Project Management** — Create, update, archive, and manage collaborative projects.
- **Task Management** — Create, assign, update, filter, search, and organize tasks.
- **Real-Time Collaboration** — Live task updates, online presence, project rooms, and notifications using Socket.io.
- **Role-Based Access Control** — Admin, Member, and Viewer permissions.
- **File Management** — Upload attachments with Cloudinary and access signed download URLs.
- **Activity Tracking** — Project-level activity logs with pagination.
- **Responsive Interface** — Modern, mobile-friendly user interface.
- **Email Notifications** — Password-reset and project-invitation email workflows.

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 14, React, TypeScript |
| Styling | Tailwind CSS, Shadcn UI |
| State Management | Zustand |
| Forms & Validation | React Hook Form, Zod |
| Backend | Node.js, Express 4, TypeScript |
| Database | MongoDB, Mongoose |
| Real-Time | Socket.io |
| Authentication | JWT, bcrypt |
| Security | Helmet, express-rate-limit |
| File Storage | Cloudinary / MinIO |
| Email | Resend / SMTP |
| Testing | Jest, Supertest, mongodb-memory-server |
| Deployment | Vercel, Render |

## 📁 Project Structure

```text
Taskora/
├── backend/
│   ├── src/
│   │   ├── cache/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   └── docs/
│   ├── tests/
│   └── package.json
│
├── frontend/
│   ├── app/
│   ├── components/
│   ├── hooks/
│   ├── lib/
│   └── package.json
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── DEPLOY.md
│   └── ENV.md
│
├── docker-compose.yml
├── render.yaml
├── vercel.json
└── README.md
```

## 🚀 Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js
- pnpm
- Git
- Docker Desktop

### 1. Clone the repository

```bash
git clone https://github.com/Amritansh-11/Taskora.git
cd Taskora
```

### 2. Start local infrastructure

Taskora provides Docker Compose configuration for local development using MongoDB, MinIO, and Mailpit.

```bash
docker compose up -d
```

### 3. Configure and start the backend

```bash
cd backend
cp .env.example .env
pnpm install
pnpm dev
```

Backend API:

`http://localhost:4000`

Swagger documentation:

`http://localhost:4000/docs`

### 4. Configure and start the frontend

Open another terminal:

```bash
cd frontend
cp .env.example .env.local
pnpm install
pnpm dev
```

Frontend:

`http://localhost:3000`

Open the application in your browser:

`http://localhost:3000`

> Make sure the environment variables are configured correctly before starting the application. Refer to `docs/ENV.md` for the complete configuration guide.

## 🔧 Environment Configuration

Taskora supports local development and production service providers.

| Service | Local Development | Production |
|---|---|---|
| Database | MongoDB Docker | MongoDB Atlas |
| File Storage | MinIO | Cloudinary |
| Email | Mailpit | Resend |

To use production providers, configure:

```env
STORAGE_PROVIDER=cloudinary
EMAIL_PROVIDER=resend
```

Add your actual credentials to your local `.env` files. Never commit real API keys, passwords, or secrets.

For a complete list of environment variables, see [Environment Configuration](docs/ENV.md).

## 🧪 Testing

The backend uses Jest, Supertest, and mongodb-memory-server for automated testing.

Run backend tests:

```bash
cd backend
npm test
```

Important test coverage includes:

- Authentication and registration
- Login and refresh-token workflows
- Task CRUD operations
- Role-based access control
- Optimistic concurrency conflicts
- File upload validation

## 🏗️ Architecture & Engineering Highlights

Taskora includes several backend engineering practices:

- JWT-based authentication with refresh-token rotation and reuse detection.
- Role-based authorization for project-scoped resources.
- Zod-based request validation.
- Centralized error handling.
- Rate limiting and secure HTTP headers.
- Optimistic concurrency control using document versioning.
- In-memory caching for frequently accessed endpoints.
- Pagination across list endpoints.
- Real-time communication using Socket.io rooms.
- Strict CORS configuration and secure serialization.

## 🌐 Deployment

Taskora supports two deployment approaches:

**Option 1: Vercel + Render**

- Frontend: Vercel
- Backend: Render
- Database: MongoDB Atlas
- File Storage: Cloudinary

**Option 2: Vercel deployment**

The repository also includes Vercel configuration for a combined frontend and backend deployment.

For deployment instructions, see [Deployment Guide](docs/DEPLOY.md).

## 📚 Documentation

- [Architecture Documentation](docs/ARCHITECTURE.md)
- [API Documentation](docs/API.md)
- [Deployment Guide](docs/DEPLOY.md)
- [Environment Configuration](docs/ENV.md)

The backend also exposes interactive Swagger documentation at `/docs`.

## 📸 Screenshots

Add screenshots of your actual application here:

| Dashboard | Project Workspace |
|---|---|
| Add dashboard screenshot | Add workspace screenshot |

| Kanban Board | Task Management |
|---|---|
| Add kanban screenshot | Add task screenshot |

## 🗺️ Future Improvements

Potential improvements for future releases:

- Advanced analytics and project reporting.
- Calendar-based task management.
- Enhanced notification preferences.
- More collaborative workspace features.
- Additional automated integration tests.


---

**Built with TypeScript, Next.js, Express, MongoDB, and Socket.io.**

Illustrations: Open Peeps by Pablo Stanley (CC0)
Whiteboard powered by Excalidraw (MIT)