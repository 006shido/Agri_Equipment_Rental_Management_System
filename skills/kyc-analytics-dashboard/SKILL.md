---
name: kyc-analytics-dashboard
description: A bold, editorial-style SaaS dashboard design system combining a deep navy sidebar, crisp off-white canvas, thin-bordered KPI cards, and vibrant color-blocked bento widgets in lime green, blush pink, slate teal, and pitch black.
---

# KYC Analytics Dashboard UI/UX Skill

This skill defines the visual language, layout architecture, component patterns, and data visualization rules for building a high-contrast, color-blocked analytics dashboard. Use this guide when generating React/Tailwind, HTML/CSS, or UI prototypes for verification, compliance, fintech, or operational monitoring interfaces.

---

## 1. Visual Identity & Aesthetic

* **Style**: Editorial Modern SaaS / Color-Blocked Bento.
* **Surface Philosophy**: A dark navy application shell (`#111C2D`) frames a clean, bright main content sheet (`#F8F9FA`) with a generous outer radius. Inside, crisp **1px bordered white cards** are juxtaposed against bold, borderless **solid color-blocked cards** (Lime Green, Blush Pink, Slate Teal, and Pitch Black).
* **Hierarchy**: Visual focus is driven by **high-contrast color blocking** and **generous whitespace** rather than drop shadows or heavy elevation.

---

## 2. Color Palette

### Core Surfaces & Shell
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `shell-navy` | `#111C2D` | Outer frame, left sidebar navigation |
| `canvas-white` | `#FFFFFF` | Main rounded content sheet background, table card, chart cards |
| `canvas-subtle` | `#F8F9FB` | Top header & KPI strip background tint |
| `border-hairline` | `#D1D5DB` | Crisp 1px borders on standard KPI cards, table card, and outline pills |

### Accent & Color-Block Surfaces
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `accent-lime` | `#C7FA50` | "Successful checks" hero chart card, active badges (`3`, `6`, `12`), Approved status pill |
| `accent-pink` | `#FCE2EF` | "Reviews over time" chart card background |
| `accent-teal` | `#235D74` | "Insights / Updates" notification card background |
| `surface-black` | `#05070A` | "Median check time" dark KPI card, circular KPI icon badges |
| `accent-orange` | `#F26E3A` | Highlighted callout number (`985`), "Rejected" status pill, chart dot |

### Typography Colors
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `text-primary` | `#111827` | Headings, KPI numbers, table primary text |
| `text-secondary` | `#6B7280` | Subtitles, card descriptions, axis labels, table headers |
| `text-sidebar` | `#94A3B8` | Inactive sidebar navigation links |
| `text-inverse` | `#FFFFFF` | Text on dark navy sidebar, pitch black KPI card, teal card |
| `text-on-lime` | `#1F4B3B` | Dark green text/metrics placed on `#C7FA50` lime surfaces |

---

## 3. Typography

* **Font Family**: Clean geometric sans-serif (`Plus Jakarta Sans`, `Inter`, or `Manrope`).
* **Scale & Weights**:
  * **Page Title**: `26px–28px`, SemiBold (`600`), tracking `-0.02em`.
  * **Top Greeting**: `12px`, Regular (`400`), `#9CA3AF`.
  * **KPI Metric Value**: `26px–30px`, Regular/Medium (`400–500`), `tabular-nums`.
  * **Hero Card Metric** (`2,567` / `985`): `36px–40px`, Regular/Medium (`400–500`), `tabular-nums`.
  * **Card Title**: `13px–15px`, Medium (`500`).
  * **Table Header**: `11px`, Medium (`500`), `#9CA3AF`.
  * **Table Cell / Badge**: `11px–12px`, Medium (`500`).

---

## 4. Layout & Grid Architecture

### Overall Shell
* **Outer Frame**: Deep navy (`#111C2D`) rounded desktop frame (`rounded-xl` / `16px`).
* **Sidebar**: Fixed width (`180px–220px`), `#111C2D` background, geometric white brand mark at top, minimal vertical nav links, user profile anchored at bottom.
* **Main Content Sheet**: Inset white/off-white panel with `20px–24px` rounded corners (`rounded-2xl` / `rounded-[24px]`) taking up the remaining width inside the navy frame.

### Top Header Bar
* **Left**: Small muted greeting (`Hi, here is your daily stats`) stacked above bold/semibold `Dashboard` title.
* **Right**: Minimal icon-only buttons (`Search` magnifier, `Bell` notification with tiny orange dot).

### Upper Section: 4-Column KPI Row
* Equal 4-column grid (`grid-cols-4`, `gap: 16px`).
* First 3 cards: White background with crisp `1px solid #D1D5DB` border.
* 4th card: Solid pitch black (`#05070A`) inverse highlight card.

### Lower Section: Asymmetric Bento Grid
A 3-column layout (`12-column CSS grid` with `gap: 16px`):
* **Column 1 (3 cols)**: Vertical stack of two cards:
  1. **Total users** (White, `1px` border, mini sparkline chart at top).
  2. **Updates / Insights** (Solid `#235D74` teal card, inline lime-green circular number badges).
* **Column 2 (3 cols)**: Tall single full-height card:
  1. **Successful checks** (Solid `#C7FA50` lime card, arrow icon top-right, large metric, vertical bar/area chart at bottom).
* **Column 3 (6 cols)**: Vertical stack of two wide cards:
  1. **Reviews over time** (Solid `#FCE2EF` blush pink card, dual-line chart with pink grid and orange `985` callout).
  2. **Individual Cases** (White card, `1px` border, clean minimalist data table).

---

## 5. Component Specifications

### Sidebar Navigation
* **Logo**: Crisp white minimalist ribbon/infinity geometric mark.
* **Links**: Compact icon + label (`Dashboard`, `Customers`, `Analytics`, `Reports`, `Billing`, plus `Settings` separated below).
* **Notification Badge**: Small solid `#C7FA50` lime circle (`18px`) with dark bold digit (`3`) on `Analytics`.
* **Active State**: Pure white (`#FFFFFF`) text and icon; inactive items use `#64748B`/`#94A3B8`.
* **Footer Profile**: Circular avatar (`32px`) + Name (`11px`, white) + Email (`10px`, muted).

### KPI Summary Cards
* **Structure**: Horizontal flex layout with a `40px` circular icon container on the left, and the metric + label + inline trend arrow on the right.
* **Standard Variant**: White background, `1px solid #D1D5DB`, `rounded-xl` (`12px`), black circular icon container with white line icon.
* **Inverse Variant (4th card)**: `#05070A` background, white circular icon container with black line icon, white typography.
* **Inline Trend**: Small directional squiggly arrow (`↗` / `↘`) + tiny percentage (`+3%`, `-8%`) placed right of the big number.

### Insights / Updates Card (Teal)
* **Surface**: `#235D74`, `rounded-xl` (`12px`), no border.
* **Inline Highlight Chips**: Numbers inside sentence text (`6`, `12`) wrapped in solid `#C7FA50` lime circles (`20px–22px`) with dark bold text.
* **Footer Row**: `Updates` label on left, timestamp (`Sep 28, 2pm`) on right in soft muted teal-white.

### Individual Cases Table
* **Header**: Card title (`Individual Cases`) left, `View all →` action link right.
* **Columns**: `Applicant`, `Created`, `Documents`, `Status`, and overflow `...` icon.
* **Row Styling**: Clean horizontal row dividers (`1px solid #E5E7EB`), generous vertical padding, no vertical borders.
* **Status Pills**: Compact fully rounded (`9999px`) badges:
  * **Processing**: White/transparent fill, `1px solid #9CA3AF` border, dark text.
  * **Approved**: Solid `#C7FA50` fill, `1px solid #1F4B3B` subtle border or clean edge, dark green text.
  * **Rejected**: Solid `#F26E3A` orange fill, white text.

---

## 6. Data Visualization Guidelines

### 1. Total Users (Smooth Sparkline)
* **Style**: Thin `1.5px` smooth black line curving upward to a peak dot.
* **Annotation**: Compact peak label (`Sep 25 - 30`) above a tiny black circular marker.
* **No axes or gridlines** for maximum minimalism.

### 2. Successful Checks (High-Density Bar Chart)
* **Surface**: Solid `#C7FA50` lime background.
* **Chart Style**: Dense vertical thin bars in a slightly darker translucent olive/green (`rgba(31, 75, 59, 0.18)`).
* **Highlight Marker**: Single dark vertical reference line (`#1F4B3B`) topped with a circular dot and floating date label (`Sep 28`).
* **X-Axis**: Minimal muted month labels (`Jan`, `Jul`, `Oct`).

### 3. Reviews Over Time (Dual-Series Line Chart)
* **Surface**: Solid `#FCE2EF` blush pink background.
* **Gridlines**: Very thin light pink-gray vertical and horizontal lines (`rgba(219, 134, 173, 0.35)`).
* **Series Colors**:
  * **Actual**: Crisp `1.5px` dark charcoal/black smooth curve.
  * **Expected**: Soft translucent pink/rose smooth curve.
* **Peak Callout**: Large orange (`#F26E3A`) metric (`985`) centered above an orange circular marker on the line with tiny `reviews` sub-label.
* **Legend**: Positioned top-right with thin horizontal line swatches (`Actual`, `Expected`).

---

## 7. Spacing & Responsive Rules

* **Card Border Radius**: `12px–14px` (`rounded-xl`) for inner cards; `20px–24px` (`rounded-2xl`) for the main white content sheet.
* **Grid Gap**: `16px` consistently across KPI row and bento grid.
* **Desktop (`>= 1280px`)**: Full navy sidebar + 4-col KPI row + 3/3/6 asymmetric bento grid.
* **Tablet (`768px – 1279px`)**: Collapsible icon-only navy sidebar; KPI cards wrap to `2x2`; bento grid stacks into 2 rows.
* **Mobile (`< 768px`)**: Drawer navigation; KPI cards stack `1` or `2` per row; `Individual Cases` table enables horizontal scroll.
