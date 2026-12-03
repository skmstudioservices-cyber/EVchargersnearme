# EV Chargers Near Me — Brand Guidelines

**Version:** 1.0  
**Owner:** SKM Studio Network  
**Applies to:** Homepage, city pages, country directories, guides, station pages, map UI, PWA surfaces and shared components.

## Brand foundation

EV Chargers Near Me is a practical, trustworthy charging directory. The visual system should feel calm, precise and modern—not like a generic green-energy landing page. The existing bolt logo is the source of truth.

### Logo rules

- Always reuse the existing `/favicon.svg` asset.
- Do not redraw, recolour, animate, crop or replace the mark.
- Use the asset in the shared header, footer, mobile/PWA surfaces and any branded loading state.
- Keep adequate breathing room; use a square 40–48 px display size for navigation.
- Do not use a text glyph, emoji or newly generated bolt as a substitute.

## Colour system

| Token | Value | Use |
|---|---|---|
| Brand green | `#10B981` | Primary actions, links, selected filters, route line |
| Bright green | `#34D399` | Hero emphasis, hover and active highlights |
| Deep green | `#047857` | Pressed states and high-contrast green surfaces |
| Soft green | `#E6FAF2` | Selected filter backgrounds, subtle callouts |
| Hero navy | `#071826` | Header, hero and footer foundation |
| Deep navy | `#0B2430` | Hero gradient mid-tone and dark panels |
| Teal navy | `#0E3437` | Hero gradient end-tone; restrained atmospheric accent |
| Page background | `#F4F8F7` | Light theme canvas |
| Surface | `#FFFFFF` | Cards, dialogs and panels |
| Soft surface | `#EAF1EF` | Inputs and secondary card surfaces |
| Main text | `#142B35` | Headings and body text |
| Secondary text | `#405762` | Supporting copy |
| Muted text | `#6B8088` | Metadata and hints |
| Border | `#DCE7E3` | Dividers, card outlines and input borders |
| Information blue | `#2563EB` | Location origin / neutral navigation information only |
| Warning amber | `#D97706` | Fees, caution and attention states |
| Error red | `#DC2626` | Destructive actions and actual errors |

Use green as the primary brand signal, not as a background for every surface. Navy anchors the experience. Blue, amber and red are semantic colours and must not compete with the brand.

### Dark theme

Use a navy-black canvas (`#07141D`), raised navy surfaces (`#102532` and `#173441`), light text (`#E8F4F0`), muted text (`#A4BAC0`) and softened borders (`#29414A`). Keep green accents vivid enough to remain legible; never use bright green body text.

## Typography

- Primary family: Inter, with system UI fallbacks.
- Body copy: 15–16 px minimum on content pages; 1.55–1.7 line height.
- Headings: 700–850 weight, tight but readable line-height and restrained negative tracking.
- Map labels, metadata and helper text can be smaller, but should remain readable at mobile sizes.
- Use tabular numerals for counts, kW, distance and duration.

## Component rules

### Buttons
- Primary: brand green fill, dark-green/ink text with strong contrast, 10–14 px radius.
- Secondary: transparent or white surface with a brand border.
- Quiet: text/ghost action for low-priority controls.
- Destructive: red only for delete/remove actions.
- Minimum touch target: 44 × 44 px wherever practical.
- Include hover, active, disabled, loading and keyboard-focus states.

### Filter chips
- Rounded pill; neutral surface when inactive.
- Soft-green surface and brand-green border when selected.
- Keep the selected state visible without relying on colour alone (pressed state/indicator).
- Allow horizontal scroll on narrow screens; do not wrap into a tall wall of filters.

### Cards and panels
- White/raised surface, thin border, 14–20 px radius and soft, low-spread shadow.
- Use consistent padding and aligned headings.
- Hover movement is subtle (2–4 px); never make essential controls move under the pointer.
- Do not place important text on low-contrast gradients.

### Map interface
- Follow the saved hybrid layout: searchable/list panel beside the map on desktop, stacked or bottom-sheet layout on mobile.
- Station markers use consistent brand styling; selected marker and selected result card must highlight together.
- Route line: brand green with a light casing; origin: information blue; destination: warning amber.
- Show visible OpenStreetMap attribution at all times.
- Never imply that a mapped point has live availability unless a trusted live-status source confirms it.

## Motion and interaction

- Use motion to clarify state changes: 160–240 ms for buttons, chips and panels; 250–450 ms for larger surfaces.
- Prefer opacity and small translate/scale changes over large motion or constant pulsing.
- Map fly-to, route drawing and selected-marker feedback should be smooth but not disorienting.
- Respect `prefers-reduced-motion: reduce`; in that mode, remove non-essential movement and reveal content immediately.

## Accessibility and privacy

- Keep visible focus rings, semantic controls, keyboard access and readable contrast.
- Never require colour alone to communicate status.
- Ask before requesting precise device location; explain why it is needed and stop tracking when navigation ends.
- Analytics and other non-essential tracking are opt-in. Essential map rendering remains available with provider attribution and a clear privacy explanation.
- Submission forms must include clear, affirmative consent before sending a contribution that may be reviewed and published.

## Review checklist

Before a shared component is expanded site-wide, check the light and dark themes, desktop and mobile widths, keyboard focus, reduced-motion mode, empty/loading/error/disabled states, and consistency with the existing hero and logo.
