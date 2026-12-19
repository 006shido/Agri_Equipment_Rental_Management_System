---
name: velodrome-executive-dashboard
description: A refined, editorial SaaS analytics dashboard design system featuring a full-bleed botanical olive-green hero banner with ribbed-glass texture, glassmorphic pill controls, inset white workspace with 3-column KPI analytics cards, dual-accent olive/lavender data visualizations, and a clean Product Overview table.
---

# Velodrome Executive Dashboard UI/UX Skill

This skill defines the complete visual language, color token architecture, typography scale, layout grid, component anatomy, micro-visualizations, and data table specifications for building the **Velodrome** executive SaaS dashboard. Use this guide when generating React/Tailwind, HTML/CSS, or high-fidelity UI prototypes that pair rich editorial hero headers with ultra-clean, high-clarity financial and user analytics.

---

## 1. Visual Identity & Aesthetic

* **Style**: Editorial Modern SaaS / Glassmorphic Organic Minimalism.
* **Surface Philosophy**:
  * **Top Hero Zone**: Full-bleed dark forest/olive-green banner with a vertical **ribbed/fluted glass refraction texture** that creates depth and organic warmth without sacrificing legibility.
  * **Main Workspace**: Soft cool off-white canvas (`#F2F3F5`) framing pure white (`#FFFFFF`) elevated cards with generous rounded corners (`20px–24px`) and ultra-subtle separation.
* **Hierarchy**: Visual hierarchy relies on the **dramatic dark-green textured hero vs. crisp white canvas contrast**, **oversized regular-weight numerals** (`$87.410`, `$3.150`, `97%`), and restrained dual-accent highlights (**Olive Lime** for revenue/growth + **Soft Lavender/Indigo** for net growth/user insights).

---

## 2. Color Palette & Token Architecture

### Core Surfaces & Canvas
| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `canvas-bg` | `#F2F3F5` | Main background behind all cards below the hero banner |
| `card-bg` | `#FFFFFF` | 3-column KPI cards, Product Overview container card |
| `surface-nested` | `#F7F7FA` | Nested footer strip inside Active Users card, table header row |
| `border-subtle` | `#E5E7EB` | Outlined filter buttons, pill badges, faint row dividers |
| `hero-base` | `#0F1A0B` | Fallback dark forest green behind fluted glass banner |

### Hero Glassmorphism Tokens
| Token | Value | Usage |
| :--- | :--- | :--- |
| `glass-btn-bg` | `rgba(255, 255, 255, 0.14)` | Circular utility icons (Settings, Layout, Bell) |
| `glass-btn-border` | `rgba(255, 255, 255, 0.22)` | Subtle frosted stroke on hero icon buttons |
| `glass-pill-dark` | `rgba(0, 0, 0, 0.48)` | Status chips (`Stable 1,21%`, `Growing 5,30%`) and filter pills (`2025 Season`, `All`) |
| `glass-blur` | `backdrop-filter: blur(12px)` | Frosted blur behind all floating hero controls |

### Brand, Accent & Data Visualization Colors
| Token | Hex / Gradient | Usage |
| :--- | :--- | :--- |
| `olive-start` | `#7E9A25` | Left stop of horizontal progress bar gradient |
| `olive-end` | `#B5CE4B` | Right stop of horizontal progress bar, active bar highlights |
| `olive-soft` | `#EEF4D4` | Positive micro-pill tint (`4,02%` badge inside MRR tooltip) |
| `lavender-primary` | `#6A5ACD` / `#6E63E6` | Primary curve in Net Revenue Growth chart, inline link text |
| `lavender-soft` | `#8F82EA` | Right gradient stop on floating tooltip pill (`4,02%`) |
| `lavender-tint` | `#ECE9FC` | Subtle glow/border around `$123.150` callout pill |
| `neutral-bar` | `#DFE3E8` | Inactive vertical bars in Avg User chart, progress track bg |
| `stripe-track` | `repeating-linear-gradient(45deg, #D1D5DB 0 2px, transparent 2px 6px)` | Diagonal hatched extension segment in MRR progress bar |

### Typography Colors
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `text-primary` | `#111827` | Primary KPI values, card headings, table values |
| `text-secondary` | `#6B7280` | Card header labels (`Monthly Recurring Revenue`), descriptions |
| `text-muted` | `#9CA3AF` | Axis ticks (`0`, `1000`, `Aug 1`), table column headers |
| `text-hero` | `#FFFFFF` | Greeting text, brand name, inactive top tabs |
| `text-hero-muted` | `rgba(255, 255, 255, 0.72)` | Hero date string, unselected dropdown labels |

---

## 3. Typography

* **Font Family**: Clean geometric neo-grotesque sans-serif (`Inter`, `Plus Jakarta Sans`, or `Geist`).
* **Scale & Weights**:
  * **Hero Greeting** (`Good Morning`): `32px–36px`, Regular (`400`), `#FFFFFF`, tracking `-0.02em`.
  * **Hero Brand** (`Velodrome`): `34px–38px`, SemiBold Italic (`600 italic`), `#FFFFFF`, tracking `-0.02em`.
  * **Hero Date** (`Monday, April 18, 2026`): `12px–13px`, Regular (`400`), `rgba(255,255,255,0.75)`.
  * **KPI Big Metric** (`$87.410`, `$3.150`, `97%`): `34px–38px`, Regular/Medium (`400–500`), `tabular-nums`, tracking `-0.03em`.
  * **Card Header Label**: `12px–13px`, Medium (`500`), `#6B7280`.
  * **Section Title** (`Product Overview`): `18px–20px`, SemiBold (`600`), `#111827`.
  * **Micro Stat / Table Cell**: `12px–13px`, Medium (`500`).
  * **Axis / Helper Caption**: `10px–11px`, Regular (`400`).

---

## 4. Layout & Grid Architecture

### Outer Desktop Shell
* Full-width rounded application container (`border-radius: 20px–24px`, `overflow: hidden`).
* Divided vertically into **3 distinct bands**:
  1. **Full-Bleed Hero & Navigation Banner** (~`220px–250px` height)
  2. **3-Column Equal KPI Analytics Row** (`grid-cols-3`, `gap: 20px`, padding `24px`)
  3. **Full-Width Product Overview Table Card** (`padding: 20px 24px`)

### Hero Banner Internal Structure
* **Top Bar Row**:
  * **Left**: Date stamp (`Monday, April 18, 2026`).
  * **Right**: Horizontal cluster (`gap: 10px`) of 3 circular frosted icon buttons (`36px x 36px`: Settings gear, Layout/book, Bell) + circular user avatar (`36px x 36px`, white `2px` ring).
* **Middle Greeting Block**:
  * Stacked `Good Morning` + italic bold `Velodrome`.
  * Directly underneath: 2 compact dark glass status pills (`Stable 1,21%` with small cross-arrow icon, `Growing 5,30%` with target icon).
* **Bottom Navigation & Filter Strip** (aligned flush to the bottom edge of the hero banner):
  * **Left**: Horizontal tab navigation (`Overview`, `Analytics`, `Customers`, `Billing`, `Reports`, `Settings`).
    * **Active Tab (`Overview`)**: Elevated light frosted/white tab (`bg-gradient-to-b from-white/95 to-white`) rounded on top corners (`rounded-t-xl`), dark text `#111827`, connecting seamlessly into the light workspace below.
    * **Inactive Tabs**: Transparent background, white text (`rgba(255,255,255,0.85)`).
  * **Right**: Filter control cluster (`gap: 10px`):
    * `2025 Season ⌄` (dark frosted pill)
    * `All ⌄` (dark frosted pill)
    * `Search 🔍` (solid pure white pill, `#111827` text & magnifying glass icon)

---

## 5. Component Specifications

### Standard Analytics KPI Card (3-Column Row)
* **Surface**: `#FFFFFF`, `border-radius: 20px`, `padding: 22px 24px`.
* **No heavy shadow**: Relies on crisp white vs. `#F2F3F5` contrast.
* **Top Header Row**:
  * Left: Tiny solid dark icon (`14px`) + muted metric title (`Monthly Recurring Revenue`, `Net Revenue Growth`, `Active Users`).
  * Right: Compact average indicator (`Avg ` in muted gray + **`0,07%`**, **`1.01%`**, **`2.01%`** in bold `#111827`).

---

### Card 1: Monthly Recurring Revenue (MRR)
* **Metric Row**:
  * Left: `$87.410` + compact bordered pill (`0,13%`).
  * Right: Custom olive-green sunburst/radial dot icon (`28px x 28px`).
* **Subtext**: `Earnings increas **+10%** than last month` (`11px`, muted with bold inline highlight).
* **Horizontal Progress Bar Visualization**:
  * Full-width capsule track (`18px` height, `#EDF0F3` background).
  * Active filled segment: Smooth horizontal olive-green gradient (`#7E9A25` → `#B5CE4B`).
  * Forecast/Target segment: Subtle diagonal hatched stripe zone extending past the fill marker.
  * Scale ticks directly beneath: `0`, `1000`, `2000`, `3000`, `4000` in faint `10px` gray.
  * **Floating Callout Bubble**: Crisp white pill (`shadow-sm`, `rounded-full`) positioned beneath the active vertical cursor line showing **`$2.450`** + olive micro-pill (`4,02%`).
* **Bottom 3-Column Footer Split**:
  * `New Revenue` → **`$12,430`**
  * `Expansion` → **`$4,210`**
  * `Churn` → **`23%`** + tiny horizontal olive/gray mini-pill indicator.

---

### Card 2: Net Revenue Growth
* **Metric Row**:
  * Left: `$3.150` + compact bordered pill (`↓ 0,21%`).
  * Right: Minimal olive-green 7-dot geometric cluster icon (`26px x 26px`).
* **Subtext**: `Earnings increas **+2,19%** than last month`.
* **Dual-Series Line Chart**:
  * Clean line chart with minimal Y-axis labels (`$5.250,00`, `$0.00`) and X-axis date anchors (`Aug 1`, `Aug 31`).
  * **Primary Series**: Crisp `#6A5ACD` lavender-indigo smooth-angled polyline (`2px` stroke) ending in a circular data point.
  * **Secondary/Baseline Series**: Thin `#C9CDD4` gray line (`1.5px` stroke).
  * **Vertical Guide Line**: Faint dashed vertical line connecting the data point upward.
  * **Floating Callout Pill**: Soft glowing white pill (`$123.150` bold + solid lavender gradient badge `4,02%`).

---

### Card 3: Active Users
* **Header Sub-Row**: `Avg User` (`14px` SemiBold) left + minimalist right arrow (`→`) icon right.
* **Split Hero Area**:
  * **Left**: Big **`97%`** + bordered pill (`4,02%`) + footer caption (`New User **814%** ↑` in olive green).
  * **Right**: Compact ascending/bell-curve **11-bar vertical chart** (`6px` wide rounded pill bars). First 7 bars in `#DFE3E8` neutral gray; peak 3 bars highlighted in olive-green gradient (`#7E9A25` → `#B5CE4B`).
* **Nested Rounded Summary Container**:
  * Soft gray inset box (`#F7F7FA`, `rounded-xl`, `padding: 12px 14px`).
  * 3-column inner metrics:
    * `Golden Hour` → **`2:00 PM`**
    * `Quality` → **`Excellent`**
    * `Churned` → **`13%`** + tiny horizontal lavender/gray mini-pill bar.
  * Footer micro-link: `See user details more clearly. ` + **`View user insights`** (`#6A5ACD` underlined/medium link).

---

### Product Overview Data Table Card
* **Header Row**:
  * Left: `Product Overview` title (`18px–20px`, SemiBold).
  * Right: `Filter ⌄` (white outlined pill button, `border-gray-200`) + **`Export CSV`** (solid pitch black `#0B0D0F` pill button with white export icon & text).
* **Table Header Strip**:
  * Full-width soft gray bar (`#F7F7FA`, `rounded-lg`), `11px–12px` medium `#6B7280`.
  * Columns: `Product`, `Order`, `Status`, `Price`, `Date`, `Platform`, `Tax`, `Discount`.
* **Table Rows**:
  * Generous vertical padding (`14px–16px`), crisp dark `#111827` text (`12px–13px`), `tabular-nums` on monetary columns.
  * Inline platform icon paired with text (e.g., black TikTok bag icon + `Tiktok Shop`).

---

## 6. Spacing, Elevation & Responsive Rules

* **Card Border Radius**: `20px` (`rounded-[20px]`) for main cards; `12px` (`rounded-xl`) for nested summary containers; `9999px` for all pills and badges.
* **Grid Gap**: `20px` horizontally and vertically between all cards.
* **Hero Fluted Glass CSS Pattern** (recommended implementation without external images):
  ```css
  background:
    repeating-linear-gradient(
      90deg,
      rgba(255, 255, 255, 0.06) 0px,
      rgba(0, 0, 0, 0.14) 6px,
      rgba(255, 255, 255, 0.12) 12px
    ),
    radial-gradient(circle at 45% 40%, #C8D96F 0%, #5F7A1C 45%, #0D1709 100%);
  ```
* **Responsive Breakpoints**:
  * **Desktop (`>= 1280px`)**: Full-bleed hero banner + 3-column equal KPI grid + full-width Product Overview table.
  * **Tablet (`768px – 1279px`)**: Hero tabs scroll horizontally if needed; KPI cards adapt to a `2`-column grid (with the 3rd card spanning full width or balanced).
  * **Mobile (`< 768px`)**: Stacked hero greeting & filters; single-column KPI cards; Product Overview table scrolls horizontally inside its rounded card container.
