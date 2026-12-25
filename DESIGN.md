# SmartHaul design system — "Saffron"

Approved direction for the website (Next.js) and the app (Flutter). One brand across both.
Visual reference: the "Saffron — detailed" page of the design canvas (SmartHaul UI directions).

## Principles
- Light, friendly and plain. White cards on a warm light page, very bold rounded headings, one saffron colour for the main action.
- One primary action per screen. Route, price, date and status readable at a glance.
- Drivers use the app outdoors with one hand: big text, strong contrast, touch targets 48 px or more, driver actions 56–60 px.
- Every data screen has loading, empty, error and success states. Every button has pressed, disabled and loading states.
- WCAG AA. Status is never shown by colour alone (colour + icon + label).
- No purple gradients, glassmorphism, emoji icons, fake statistics, fake testimonials or filler text.
- Motion under 300 ms; "reduce motion" turns movement into fades.
- Urdu is right-to-left and set in Noto Nastaliq Urdu.

## Colour
| Token | Hex | Use |
|---|---|---|
| saffron | #FFC21A | primary action fill, brand highlights (always with ink text) |
| saffron-pressed | #F2B300 | pressed primary |
| saffron-tint | #FFF1C2 | soft highlight, icon tiles |
| ink | #111311 | text, dark sections, secondary dark buttons |
| page | #F8F6EF | page background |
| card | #FFFFFF | cards, sheets |
| soft | #F1EEE4 | secondary buttons, chips, inputs |
| line | #E9E4D4 | dividers, input borders |
| text-body | #4B4A43 | body text (8.6:1) |
| text-meta | #6A685F | meta text (5.4:1) |
| error | #A61B1B | error text and borders |
| disabled-text | #75726A | disabled labels on soft fill |

Saffron is never used for text on white.

## Type
- Latin: **Outfit** 500 / 700 / 800. Urdu: **Noto Nastaliq Urdu** 500 / 700, line height 1.9.
- Scale (px / sp): display 52–64, screen title 30, section 22–28, card title 21, body 17 (16 minimum on web body), meta 14, smallest 12.
- Headings: tracking −0.02 to −0.045 em. Body: line height 1.5. Prices: tabular numbers.

## Shape, spacing, depth
- Spacing: 4, 8, 12, 16, 24, 32, 48, 64, 112.
- Radius: chips 10, buttons 16, cards 24, panels 32, pills 999.
- Cards sit flat on the tinted page. Floating elements (sheets, menus, hero card): warm shadow `0 24px 60px rgba(60,48,10,.14)`.

## Motion
- Press: scale 0.97, 140 ms, `cubic-bezier(.23,1,.32,1)`.
- Hover lift (mouse only): translateY(−4px), 200 ms.
- Bottom sheet: slides up 280 ms, `cubic-bezier(.32,.72,0,1)`, dims the page; closes the way it came.
- Toast: 260 ms in from the top.
- Reduced motion: fades only.

## Icons
- Website: Lucide (already installed), 2 px stroke.
- App: Material Icons Rounded (built into Flutter).

## Logo
An "S" drawn as one road from pickup to drop-off, ink on saffron (or saffron on ink). Wordmark: Outfit ExtraBold, tight tracking.
Used for the website favicon and header, and the app launcher icon.

## Status: colour + icon + label
Labels are the existing wording in the app and website strings.

| Group | Code | Tone | Icon |
|---|---|---|---|
| Shipment | PENDING | sky #DDF1FB / #0A5878 | clock |
| | BOOKED | blue #E3EEFF / #0B4FA0 | check |
| | REACHED_PICKUP | teal #DDF3EF / #0B5A50 | pin |
| | CARGO_LOADED | teal | box |
| | IN_TRANSIT | orange #FFE6D9 / #9A3300 | truck |
| | REACHED_DESTINATION | teal | flag |
| | DELIVERED | green #E2F5E6 / #146B2E | box-check |
| | COMPLETED | green | check-circle |
| | CANCELLED | red #FDE6E6 / #A61B1B | x-circle |
| Bid | ACTIVE | blue | gavel |
| | ACCEPTED | green | check-circle |
| | REJECTED | red | x-circle |
| | WITHDRAWN | neutral #EDEDEA / #3A3A40 | undo |
| | EXPIRED | neutral | timer |
| Payment | PENDING | sky | clock |
| | PARTIAL | blue | half-circle |
| | PAID | green | check-circle |
| | disputed flag | red | alert |
| Account | PENDING / VERIFIED / ACTIVE / REJECTED / SUSPENDED | sky / green / green / red / red | clock / shield / check / x / pause |
| Document | PENDING / APPROVED / REJECTED | sky / green / red | clock / shield / x |
| Vehicle | AVAILABLE / ASSIGNED / INACTIVE / UNDER_MAINTENANCE | green / blue / neutral / amber #FFF1CC / #6B4500 | check / link / pause / wrench |

## Error messages
Plain, specific and calm: say what happened and what to do next, no codes, no blame, no requirement IDs.
Shown beside the field for form errors; in an inline banner for page errors; never lose the user's input.

## Scope rules (from the brief)
UI only. No changes to the backend, API calls, request/response shapes, database, auth, business logic,
validation rules, routes or navigation destinations. No features added, removed or renamed.
Test keys and the text the tests read stay the same.

## Plan
1. Theme tokens and shared components — website, then app. Then one sample website page and one sample app screen, and stop for approval.
2. Login, registration and onboarding.
3. Navigation and home/dashboard for each role.
4. Core flow: post a load, browse loads, bid, accept a bid, booking, trip status.
5. Profile, history, notifications, settings, admin screens.
6. Public/marketing pages.

Decisions already approved: Saffron direction; logo also used as the app launcher icon (needs the
`flutter_launcher_icons` dev package); delete the unused `Website/src/app/page.module.css`;
remove requirement IDs such as "(FR-AD-5)" from visible text; rewrite error messages to be clear and professional.

Photos: freely licensed only (Unsplash), credited in the footer. Until the files are in `Website/public/images/`, the layout keeps tinted placeholders.
