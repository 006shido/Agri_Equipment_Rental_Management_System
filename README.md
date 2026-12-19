# AgriRent

<p align="center">
  <strong>AGRICULTURAL EQUIPMENT RENTAL & MANAGEMENT</strong>
</p>

<p align="center">
  Connecting farmers, machinery and rental operations through one unified digital platform.
</p>

<p align="center">
  <a href="https://github.com/006shido/Agri_Equipment_Rental_Management_System">
    <img src="https://img.shields.io/badge/PROJECT-AgriRent-315C40?style=flat-square" />
  </a>
  <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript" />
  <img src="https://img.shields.io/badge/Node.js-Backend-43853D?style=flat-square&logo=node.js" />
  <img src="https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat-square&logo=supabase&logoColor=white" />
</p>

---

## The Problem

Agricultural equipment rental businesses often rely on disconnected tools, spreadsheets and manual coordination to manage their daily operations.

Farmers need access to machinery. Equipment owners need visibility into availability and utilisation. Operators need clear schedules. Administrators need accurate financial and operational records.

When these activities are managed separately, delays, scheduling conflicts and inefficient resource utilisation become difficult to avoid.

## The Solution

**AgriRent brings the agricultural rental lifecycle into one connected management platform.**

Built around the Dharti Agri Rentals business scenario, the platform provides a centralised environment for managing farmers, agricultural machinery, bookings, field operations, maintenance, payments and business performance.

Rather than treating equipment rental as an isolated transaction, AgriRent addresses the operational workflow surrounding it.

---

## Platform Capabilities

### 01 — Equipment & Fleet Management

Maintain a centralised view of agricultural machinery and rental resources.

- Equipment registration and management.
- Availability and fleet status monitoring.
- Equipment allocation and utilisation tracking.
- Machinery records and operational information.

### 02 — Farmer & Field Management

Organise farmer information and agricultural field records.

- Farmer profiles and contact information.
- Village and location records.
- Field information and agricultural details.
- Centralised farmer management.

### 03 — Booking & Scheduling

Coordinate rental requests from initial booking through equipment allocation.

- Rental request management.
- Booking approvals and scheduling.
- Equipment assignment.
- Booking queue management.
- Rental status tracking.

### 04 — Field Operations

Manage the execution of agricultural rental services.

- Operator assignments.
- Field-job tracking.
- Working-hour records.
- Area measurements.
- Fuel consumption management.

### 05 — Small Equipment Rentals

Support the rental of portable agricultural equipment.

- Equipment checkout and return.
- Rental duration tracking.
- Security deposits.
- Late-return charges.
- Damage and settlement records.

### 06 — Maintenance Management

Maintain equipment reliability through organised maintenance records.

- Equipment servicing records.
- Breakdown tracking.
- Maintenance activities.
- Spare-parts information.

### 07 — Finance & Payments

Bring financial activities into the same operational workflow.

- Rental invoice management.
- Payment tracking.
- Outstanding balance monitoring.
- Revenue summaries.
- Operational expense records.

### 08 — Business Analytics

Provide visibility into the performance of rental operations.

- Rental activity summaries.
- Equipment utilisation.
- Financial performance.
- Revenue reporting.
- Operational insights.

### 09 — AgriAssist

An integrated AI assistant designed to make application information more accessible through conversational interaction.

Powered by locally hosted language models through Ollama.

### 10 — Booking Communication

A guided WhatsApp-style booking experience with backend integration support for external messaging services.

---

## Rental Services

The platform supports multiple agricultural equipment rental categories.

| Equipment | Application | Rental Rate |
|:---|:---|---:|
| Tractor + Rotavator | Soil preparation and cultivation | ₹1,000 / hour |
| Seed Drill | Mechanised sowing | ₹900 / acre |
| Combine Harvester | Crop cutting and threshing | ₹2,000 / acre |
| Small Agricultural Tools | Sprayers, pumps and portable tools | ₹300 / day |

*Rates represent the business scenario documented for the project.*

---

## How AgriRent Works

The platform is designed around the complete rental lifecycle.

```mermaid
flowchart TD
    A["Farmer Management"] --> B["Equipment Booking"]
    B --> C["Scheduling & Allocation"]
    C --> D["Field Operations"]
    D --> E["Work Recording"]
    E --> F["Invoicing & Payments"]
    F --> G["Business Analytics"]

    G -.-> H["Operational Insights"]
    H -.-> C

    style A fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style B fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style C fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style D fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style E fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style F fill:#E8F0E9,stroke:#315C40,color:#203B2B
    style G fill:#D8E9DC,stroke:#315C40,color:#203B2B
```

## User Roles

AgriRent is structured around three primary user groups.

| Role | Responsibilities |
|:---|:---|
| Farmer | Explore equipment, request rentals and access personal booking information. |
| Staff & Operator | Coordinate bookings, equipment, field operations and maintenance. |
| Administrator | Manage business operations, oversee finances and monitor overall performance. |

---

## Technology Stack

AgriRent combines a modern web frontend with backend services, database infrastructure and local AI capabilities.

| Layer | Technologies |
|:---|:---|
| Frontend | React, TypeScript, JavaScript, Vite |
| Backend | Node.js, Express |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth, backend access control |
| AI Integration | Ollama, locally hosted language models |
| Icons | Lucide React |
| QR Code | QRCode |

---

## Project Structure

```text
Agri_Equipment_Rental_Management_System/
│
├── backend/                 # Backend services
├── frontend/                # Frontend application
├── src/                     # Application source
├── skills/                  # Project skills and resources
├── test/                    # Test files
├── whatsapp-integration/    # WhatsApp integration
│
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
│
├── start-backend.ps1
├── start-dev.sh
├── start-speech.ps1
│
├── vercel.json
└── README.md
```

---

## Getting Started

### Prerequisites

Install the following tools before running the project:

- [Node.js](https://nodejs.org/)
- npm
- [Git](https://git-scm.com/)
- [Supabase](https://supabase.com/) for database services.
- [Ollama](https://ollama.com/) for local AI functionality.

### Clone the Repository

```bash
git clone https://github.com/006shido/Agri_Equipment_Rental_Management_System.git
```

```bash
cd Agri_Equipment_Rental_Management_System
```

### Install Dependencies

```bash
npm install
```

### Start the Frontend

```bash
npm run dev
```

### Build for Production

```bash
npm run build
```

### Preview the Production Build

```bash
npm run preview
```

Additional backend and integration setup should be configured according to the respective directories and their environment requirements.

---

## Development Scripts

| Command | Description |
|:---|:---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create a production build |
| `npm run preview` | Preview the production build |
| `npm test` | Execute the configured Node.js tests |

---

## Project Vision

AgriRent aims to make agricultural equipment rental operations more organised, accessible and efficient.

The broader vision is to create a connected ecosystem where farmers can access machinery, operators can coordinate field activities and rental businesses can manage their operations with better visibility.

**From equipment discovery to field execution and financial reporting — one connected workflow.**

---

## Contributing

Contributions and suggestions are welcome.

1. Fork this repository.
2. Create a feature branch.
3. Make your changes.
4. Commit with a descriptive message.
5. Submit a pull request.

---



---

<p align="center">
  <strong>AgriRent</strong>
  <br />
  <sub>Smarter Rentals. Better Operations. Stronger Agricultural Services.</sub>
  <br /><br />
  <a href="https://github.com/006shido/Agri_Equipment_Rental_Management_System">Explore the Repository</a>
</p>
