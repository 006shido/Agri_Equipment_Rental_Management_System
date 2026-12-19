---
name: business-analytics-dual-theme
description: A clean, modern dual-theme (Light & Dark) SaaS analytics and finance dashboard design system featuring a structured 2x2 + donut KPI layout, capsule-track vertical bar charts, radial mini-rings, and full-row status-tinted order tables.
---

# Business Analytics Dashboard UI/UX Skill (Light & Dark Theme)

This skill defines the visual language, dual-theme color token architecture, layout grid, component specifications, and data visualization patterns for building the **Business Analytics** dashboard. Use this guide when generating React/Tailwind, HTML/CSS, or UI prototypes that require seamless Light/Dark mode parity.

---

## 1. Visual Identity & Aesthetic

* **Style**: Clean Modern SaaS / Dual-Theme Enterprise Analytics.
* **Surface Philosophy**: A subtle off-gray/slate canvas frames crisp, softly rounded elevated cards. Every surface, chart track, and table row has an explicit Light Mode and Dark Mode token pairing.
* **Hierarchy**: Hierarchy is established through **clean white/dark-slate card separation**, **vibrant categorical chart accents** (Cobalt Blue, Amber Yellow, Vivid Purple, Emerald Green), and **semantic row tinting** in the Customer Order table.

---

## 2. Dual-Theme Color Palette

### Surfaces & Layout
| Token | Light Mode Hex | Dark Mode Hex | Usage |
| :--- | :--- | :--- | :--- |
| `canvas-bg` | `#F4F5F7` | `#16171F` | Main workspace background behind cards |
| `sidebar-bg` | `#FFFFFF` | `#1D1E28` | Left navigation rail |
| `card-bg` | `#FFFFFF` | `#232430` | All KPI, chart, invoice, and table cards |
| `nav-active-bg` | `#EEF2FF` | `#FFFFFF` | Active sidebar navigation pill |
| `nav-active-text` | `#3B82F6` / `#1E293B` | `#111827` | Active sidebar item text/icon |
| `border-subtle` | `#E5E7EB` | `#2F3142` | Date picker pill, faint dividers |
| `chart-track` | `#E8ECF4` | `#F3F4F6` | Full-height capsule background track in vertical bar chart |

### Brand & Categorical Accents
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `accent-blue` | `#3B82F6` | Primary bar chart fill, Subscriptions donut (`Paid`), Support CTA button |
| `accent-blue-soft` | `#93C5FD` | Subscriptions donut (`Trial`) |
| `accent-yellow` | `#FBBF24` | Users donut (`New`) |
| `accent-yellow-light` | `#FDE68A` | Users donut (`Returning`) |
| `accent-purple` | `#A855F7` | Paid Invoices progress ring (`+15%`), Overall User Activity spline line |
| `accent-green` | `#4ADE80` | Funds Received progress ring (`+59%`), positive trend text |
| `accent-red` | `#F87171` | Negative trend text (`-0.2%`, `-1.2%`) |

### Order Table Semantic Row Tints
| Status | Light Mode Row BG | Dark Mode Row BG | Dark Mode Text |
| :--- | :--- | :--- | :--- |
| **Delivered** | `#FEF9E7` (Soft Amber) | `#D9B65B` / `#EAB308` | `#111827` |
| **Processed** | `#EDF9EE` (Soft Green) | `#4B8B4F` / `#22C55E` | `#111827` |
| **Cancelled** | `#FDF0F0` (Soft Red) | `#C96864` / `#EF4444` | `#111827` |

### Typography Colors
| Token | Light Mode Hex | Dark Mode Hex | Usage |
| :--- | :--- | :--- | :--- |
| `text-primary` | `#111827` | `#FFFFFF` | Page title, KPI numbers, card headings |
| `text-secondary` | `#6B7280` | `#9CA3AF` | Axis labels, table headers, subtitles, inactive nav |
| `text-muted` | `#9CA3AF` | `#6B7280` | Comparison text ("since last month", "Current Financial Year") |

---

## 3. Typography

* **Font Family**: Clean geometric sans-serif (`Inter`, `Plus Jakarta Sans`, or `Poppins`).
* **Scale & Weights**:
  * **Page Title** (`Analytics`): `22px–24px`, SemiBold (`600`), tracking `-0.02em`.
  * **KPI Metric Value** (`201`, `4.890`, `$30256.23`): `24px–28px`, SemiBold (`600`), `tabular-nums`.
  * **Card Title** (`Sales dynamics`, `Customer order`): `14px–15px`, SemiBold (`600`).
  * **Helper / Trend Text**: `10px–11px`, Regular/Medium (`400–500`).
  * **Axis & Table Header**: `10px–11px`, Medium (`500`).

---

## 4. Layout & Grid Architecture

### Overall Shell
* **Sidebar**: Fixed width (`200px–220px`), full-height left rail with brand logo top, nav items middle, and a persistent **Support Illustration Card** anchored at the bottom.
* **Top Header Bar**:
  * **Left**: `Analytics` title + inline bordered date range pill (`01.08.2022 - 31.08.2022` + calendar icon).
  * **Right**: Theme toggle pill switch (`Sun` / `Moon` icons) + User profile pill (Circular avatar + `Kristi Kamlykova`).

### Main Dashboard Grid (2-Column Asymmetric Split)
A balanced 12-column CSS grid (`gap: 16px`):

* **Upper KPI Section**:
  * **Left (6 cols)**: `2x2` mini-grid of compact stat cards (`Orders`, `Approved`, `Month total`, `Revenue`).
  * **Right (6 cols)**: `2` side-by-side tall donut chart cards (`Users`, `Subscriptions`).

* **Lower Analytics & Operations Section**:
  * **Left Column (6 cols)**: Vertical stack of two chart cards:
    1. **Sales dynamics** (Capsule-track vertical bar chart).
    2. **Overall User Activity** (Smooth purple line/area chart).
  * **Right Column (6 cols)**: Vertical stack:
    1. **Financial Summary Row** (`2` side-by-side cards: `Paid Invoices` + `Funds received`).
    2. **Customer order** (Full-width status-tinted data table).

---

## 5. Component Specifications

### Sidebar Navigation
* **Brand Mark**: Four-point purple/blue gradient X-clover icon + bold `Business` wordmark.
* **Primary Links**: `Analytics`, `Products`, `Messages`, `Customers`.
* **Secondary Links** (separated by subtle horizontal divider): `Settings`, `Sign Out`.
* **Support Card (Bottom)**: Soft white rounded card featuring a vertical character illustration on the left, helper copy (`Need help feel free to contact`), and a blue pill CTA button (`Get support`).

### Compact KPI Card (2x2 Grid)
* **Header**: Metric label left (`Orders`), subtle outlined icon right (box, checkmark, `$`, card).
* **Value**: Bold metric number (`201`, `36`, `25410`, `1352`).
* **Footer**: Colored arrow + percentage (`↑ 8.2%` green / `↓ 0.2%` red) + muted `since last month`.

### Financial Ring Cards (`Paid Invoices` / `Funds received`)
* **Header Row**: Outlined line icon (wallet / moneybag) on left + compact circular progress ring (`40px x 40px`) on right displaying percentage inside (`+15%` in purple, `+59%` in green).
* **Body**: Label (`Paid Invoices`) + large bold currency value (`$30256.23`) + muted subtitle (`Current Financial Year`).

### Customer Order Table
* **Header**: `Customer order` title left, refresh icon (`↻`) button right.
* **Columns**: `Profile` (Avatar + First Name), `Address`, `Date`, `Status`, `Price`.
* **Rows**: Full-width rounded pill rows (`rounded-lg`, `4px–6px` vertical gap between rows) tinted according to order status (`Delivered`, `Processed`, `Cancelled`).

---

## 6. Data Visualization Guidelines

### 1. Users & Subscriptions (Donut Charts)
* **Layout**: Metric title & value top-left; vertical dot legend bottom-left; thick donut ring positioned bottom-right.
* **Series**:
  * **Users**: `62% New` (`#FBBF24`), `26% Returning` (`#FDE68A`), `12% Inactive` (`#E5E7EB`).
  * **Subscriptions**: `70% Paid` (`#3B82F6`), `30% Trial` (`#93C5FD`).

### 2. Sales Dynamics (Capsule-Track Vertical Bar Chart)
* **Shape**: Slim vertical bars (`6px–8px` width) with fully rounded pill caps (`border-radius: 9999px`).
* **Dual Layer**: Each bar sits inside a full-height background capsule track (`#E8ECF4` in Light, `#F3F4F6` in Dark) filled from the bottom in `#3B82F6` blue.
* **Header Controls**: Year selector dropdown (`2021 ⌄`) aligned top-right.
* **X-Axis**: Compact uppercase month abbreviations (`JAN` – `DEC`).

### 3. Overall User Activity (Smooth Line Chart)
* **Line Style**: Smooth cubic bezier curve (`2px` stroke) in vivid purple (`#A855F7`).
* **Fill**: Optional ultra-subtle translucent purple gradient fading beneath the curve.
* **Y-Axis**: Minimal `200k`, `300k`, `400k` labels with no heavy gridlines.

---

## 7. Spacing & Responsive Rules

* **Card Border Radius**: `16px` (`rounded-2xl`) for all cards; `8px–10px` for pill rows and buttons.
* **Grid Gap**: `16px` consistently across rows and columns.
* **Desktop (`>= 1280px`)**: Persistent sidebar + 6/6 asymmetric dashboard grid.
* **Tablet (`768px – 1279px`)**: Collapsible icon rail sidebar; KPI donut cards stack below the 2x2 grid; charts stack full-width.
* **Mobile (`< 768px`)**: Slide-out navigation drawer; KPI cards stack `2` per row; `Customer order` table scrolls horizontally inside its card.
