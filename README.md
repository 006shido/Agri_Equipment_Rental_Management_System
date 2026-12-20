<div align="center">

# AgriRent

### Agricultural Equipment Rental & Management System

A unified digital platform for agricultural equipment rentals, fleet operations, field management and business administration.

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)
![Supabase](https://img.shields.io/badge/Database-Supabase-3FCF8E?logo=supabase&logoColor=white)
![Ollama](https://img.shields.io/badge/AI-Ollama-black?logo=ollama)

<br/>

**Connecting farmers, agricultural machinery and rental operations through one intelligent platform.**

</div>

---

## About

Agricultural equipment rental businesses often manage bookings, machinery, operators, field activities and payments through disconnected systems and manual processes.

**AgriRent** brings these operations together in a centralised platform, simplifying equipment rentals and providing better visibility into day-to-day business activities.

Developed around the Dharti Agri Rentals business scenario, the platform supports the complete rental lifecycle — from farmer management and equipment booking to field operations, maintenance, invoicing and business reporting.

## Rental Services

| Equipment | Service Description | Rental Rate |
|:---|:---|---:|
| 🚜 **Tractor + Rotavator** | Soil preparation and land cultivation with an operator and diesel. | ₹1,000 / hour |
| 🌱 **Seed Drill** | Mechanised sowing of soybean and wheat. | ₹900 / acre |
| 🌾 **Combine Harvester** | Crop cutting, threshing and grain cleaning. | ₹2,000 / acre |
| 🧰 **Small Agricultural Tools** | Battery sprayers, water pumps and other portable equipment. | ₹300 / day |

## Platform Features

### Equipment & Fleet Management
Centralised equipment records, availability monitoring, fleet status and machinery management.

### Farmer & Field Management
Organised farmer profiles, village information, field records and agricultural details.

### Booking & Scheduling
Rental requests, booking approvals, equipment allocation, scheduling and queue management.

### Field Operations
Operator assignments, field-job tracking, working-hour records, area measurements and fuel management.

### Small Equipment Rentals
Tool checkout, return tracking, rental periods, deposits, late charges and damage settlements.

### Maintenance Management
Equipment servicing, breakdown records, maintenance activities and spare-parts information.

### Finance & Payments
Rental invoicing, payment tracking, outstanding balances, revenue and operational expenses.

### Business Analytics
Business performance, rental activity, equipment utilisation, financial summaries and operational reports.

### AgriAssist — AI Assistant
An integrated AI assistant powered by locally hosted language models through Ollama, providing conversational access to relevant application information.

### Booking Communication
A guided WhatsApp-style booking experience with backend integration support for external messaging services.

## User Roles

| Role | Responsibilities |
|:---|:---|
| **Farmer** | Explore equipment, request rentals and access personal booking information. |
| **Staff & Operator** | Coordinate bookings, equipment, field operations and maintenance activities. |
| **Administrator** | Manage business operations, oversee finances and monitor overall performance. |

## Rental Lifecycle

<div align="center">

**FARMER MANAGEMENT**

↓ 

**EQUIPMENT BOOKING**

↓

**SCHEDULING & ALLOCATION**

↓

**FIELD OPERATIONS**

↓

**WORK RECORDING**

↓

**INVOICING & PAYMENTS**

↓

**BUSINESS ANALYTICS**

</div>

## Technology Stack

| Component | Technology |
|:---|:---|
| Frontend | React, TypeScript, JavaScript, Vite |
| Backend | Node.js, Express |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth and backend access control |
| AI | Ollama and local language models |

---

<div align="center">

### AgriRent

**Smarter Rentals. Better Operations. Stronger Agricultural Services.**

</div>


### Staff equipment return inspection

Open **Return Inspection** from staff or administrator navigation, or **Inspect equipment return** on the staff overview. Upload checkout (before) and returned (after) JPG, PNG or WebP photos, optionally link a rental or equipment record, and run the comparison. Saved comparisons, damage reviews and report downloads are available on the same screen, using the existing AgriRental styling.

The Python engine and required local model weights are included in `inspection/`.
After cloning, install Python 3.12 and run `python inspection/setup.py` once from
the project root (internet required for dependencies and DINOv2). Then run
`./start-inspection.ps1` before comparing photos, start the API and frontend as
usual, and click Refresh in Return Inspection. No machine-specific paths or GPU
are required. The API connects to `http://127.0.0.1:8000` by default. See
[inspection setup](inspection/README.md) for configuration and troubleshooting.
