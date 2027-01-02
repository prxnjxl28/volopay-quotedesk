# QuoteDesk — DESIGN.md
## 1. Visual Theme & Atmosphere
Editorial finance tool: deep green + lime accent + serif display. Paper-quote feel, not SaaS purple.
## 2. Color Palette & Roles
Brand #0B3D2E; accent #C6F36B; bg #F4F6F3; ink #14201B.
## 3. Typography
Georgia serif display, Inter UI, tabular money figures.
## 4. Component Stylings
One primary action per view. Buttons: 160ms ease-out, press scale .98, visible focus ring. Cards only where content is a real unit; no cards-in-cards, no icon tile above every heading.
## 5. Layout Principles
Varied macrostructure per page (Hallmark): never hero -> 3 identical cards -> CTA by default. 8px spacing rhythm, content max-width per surface, left-aligned body text.
## 6. Depth & Elevation
Hairline borders + one soft shadow level. No glassmorphism/neon glow as decoration.
## 7. Do's and Don'ts
Do: semantic tokens at :root, real content/photos, tabular numbers for data. Don't: gradients, glass cards, purple, emoji icons.
## 8. Responsive Behavior
Verify 320/375/414/768/1024/1440. Touch targets >=44px, no horizontal scroll, hover never required.
## 9. Agent Prompt Guide
Read this file before UI changes. Motion: transform/opacity only, ease-out enter, <300ms UI, interruptible, prefers-reduced-motion respected (Emil Kowalski rules). Audit with Impeccable tells before shipping.
