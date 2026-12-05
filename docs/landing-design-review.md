# Landing page design research and implementation

Date: 15 November 2026  
Branch: `design/editorial-landing-refresh`  
Scope: public home page (`/en`, `/ms`), opt-in landing header/footer presentation, demo media error handling.

## Reference analysis

Reference: [Sakazuki](https://sakazuki.io/). Reviewed live page content, computed typography, desktop and mobile captures, and section/navigation structure. These observations describe this visit; the reference can change.

| Area | Observed pattern | Adaptation for Lingua Rakyat |
| --- | --- | --- |
| Hero | Full-screen craft imagery, unusually large wordmark, short supporting copy positioned around the image. | Give the existing product promise expressive scale; show an existing document illustration alongside a clear action. |
| Navigation | Compact navigation over the visual; persistent access to key sections and membership actions. Mobile uses a hamburger. | Use an opaque sticky header, clear active underline, and existing language/auth controls. Keep three mobile navigation links visible to avoid adding an unnecessary menu. |
| Typography | Hagrid display type, very large chapter headings, tighter supporting text. Desktop computed headings ranged from roughly 47px to over 190px at the inspected viewport. | Retain the existing Bricolage Grotesque/Atkinson Hyperlegible brand fonts; use a responsive, readable display scale instead of copying the reference font or extreme sizes. |
| Colour | Warm beige ground, dark immersive media, white text, and saturated red in the entrance. | Preserve civic green and warm neutral tokens. Use deep green for two intentional visual fields, with measured light text contrast. |
| Spacing | Generous chapter separation and strong changes in visual density. | Use shared responsive section-spacing and equal-edge tokens, with closer spacing inside related content. |
| Imagery/story | Craft, art, people, and experiences support the membership narrative. | Use the repository's application-document illustration and a clearly labelled existing answer example. No reference images or unrelated stock photography. |
| Asymmetry | Oversized titles, offset text and differently proportioned visual areas. | Combine a wide headline/narrow introduction, a green/image hero split, a reversed sample-answer composition, and a vertical feature list. |
| Scroll motion | Cinematic transitions, animated image treatments, and changing chapter presentation give the page a staged rhythm. | Keep native scrolling. Two one-time opacity/transform reveals support the answer example and demo; content is visible by default. |
| Hover | Reference navigation contains paired text layers supporting animated link treatment; actions have a strong directional visual language. | Use short underline draws, arrow movement, and button lift/press feedback. No animated text duplication. |
| Footer | Repeats key chapters, including Philosophy, Collective, Benefits, Founder, Tabi, Sake, FAQ, with privacy/terms links. | Retain the real Explore/About groups, existing social destinations, and copyright; improve spacing, background separation and target sizes. |
| Responsive | The mobile hero keeps an intentional portrait image crop; navigation simplifies while the visual identity remains strong. | Stack text before visuals, make primary actions full width, retain readable text sizes, and contain the comparison table in its own keyboard-focusable scroll region. |
| Consistency | Repeated display type, image art direction, warm neutrals and directional motifs connect very different chapters. | Use the existing brand tokens, one heading scale, a shared content edge, and restrained interaction timings throughout. |

The reference's branding, copy, font, photography, code and signature cinematic effects were not reused.

## Read-only audit findings

The audit preceded source changes. The repository was on `master`; the pre-existing untracked `downloads/` and `graphify-out/` directories were left untouched.

### Structure and reusable elements

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, CSS variables, shadcn/Radix primitives, Framer Motion, Lucide icons.
- `frontend/app/(public)/page.tsx` owns the landing content and bilingual copy.
- The public layout uses `ExperienceNav`; `Footer`, `DemoVideo`, `TechStackLogos`, localized links, language state, auth controls and `Button` are reusable.
- Global tokens already establish warm neutrals, civic green, Bricolage Grotesque headings and Atkinson Hyperlegible body text. Dark tokens exist, but the current theme provider forces light mode; that setting is preserved.
- Existing assets include brand SVGs, a document illustration, identity-document artwork, a landscape illustration and demo media.

### Visual and usability issues

- The centered serif hero competed with the established heading family and provided little product evidence.
- Consecutive numbered labels, borders, equal-width lists and similar heading blocks flattened the section hierarchy.
- Small 11–14px supporting text and footer links reduced readability and touch usability.
- The sample answer used a terminal metaphor and animated typing for a citizen-facing document task.
- Prominent conversion actions were concentrated near the top; the page lacked a clear closing action.
- The 760px comparison table needed a discoverable, keyboard-accessible mobile scrolling boundary.
- Thirteen header/footer targets were under 44px in the baseline guest audit.

### Performance and accessibility

- Blur filters and repeated `once: false` reveals replayed as sections entered the viewport. A baseline full-page capture showed large areas of hidden content before their scroll trigger.
- The hero added continuous decorative SVG motion and a separate pause control.
- The sample used tiny text on a dark terminal, despite the product's accessibility-oriented body font.
- The local optimized footer PNG request failed; the landing now uses an existing brand SVG.
- Baseline document widths matched 1440, 768, 390 and 320px; the audit did not find baseline whole-page horizontal overflow.
- The existing video storage endpoint returns HTTP 400. Playback requires restoration of that external asset; presentation changes cannot repair the storage service.

## Direction and implementation plan

**Direction:** a civic editorial landing page for citizens reading public documents in everyday browser conditions. Preserve the identity and product truth while making the sequence clearer: understand the promise, see an example, explore capabilities, inspect the demo and process, compare, and enter the workspace.

1. Preserve all existing rendered product copy, bilingual content, comparison values and destinations.
2. Compose the hero around a left-aligned two-tone headline, readable introduction, primary workspace CTA and demo anchor.
3. Reuse the application-document asset in a wide green visual field. Convert it to WebP to reduce transfer size.
4. Replace the terminal sample presentation with a static, readable question/answer/source layout. Retain its example disclaimer.
5. Vary feature, process, comparison and technology layouts using scoped CSS modules and shared spacing tokens.
6. Add an explicit closing workspace CTA and opt-in landing header/footer treatment.
7. Replace repeated blur reveals with two short, once-only reveals; respect reduced motion and retain visible server-rendered content.
8. Run build, type, lint, translation, responsive, interaction, image, motion and contrast checks; document external limitations.

No dependencies were added. Backend, authentication flow, API contracts, workspace business logic and unrelated page layouts were not changed. Shared header/footer enhancements default off and are enabled only on the home page. The demo player retains its controls and source, adding localized error recovery.

## Files changed

| File | Purpose |
| --- | --- |
| `frontend/app/(public)/page.tsx` | Landing composition; existing content and destinations; readable sample; accessible comparison semantics; closing CTA; restrained reveals. |
| `frontend/app/(public)/landing.module.css` | Scoped responsive layout, typography, section spacing, motion and interaction styling. |
| `frontend/app/(public)/layout.tsx` | Enable landing navigation presentation only for the home route. |
| `frontend/components/experience-nav.tsx` | Optional editorial presentation while retaining auth, language and routing behaviour. |
| `frontend/components/footer.tsx` | Optional editorial presentation and existing SVG logo on the landing. |
| `frontend/components/landing-chrome.module.css` | Header/footer layout, focus-compatible underlines and 44px targets. |
| `frontend/components/demo-video.tsx` | Metadata-only preload and localized unavailable-media state with a real workspace destination. |
| `frontend/public/assets/document.webp` | Optimized derivative of the existing `document.png`: 190,112 bytes versus 2,223,955 bytes (about 91% smaller). Original retained. |
| `frontend/qa/landing-refresh.mjs` | Repeatable browser QA of both languages, responsive widths, navigation, images, anchors, dark mode, reduced motion and media error state. |
| `frontend/qa/landing-refresh-results.json` | Recorded browser QA results. |
| `docs/landing-design-review.md` | Reference research, audit, design direction, implementation plan and QA report. |

## QA report

- Production build: passed (`UI01D_TEST_SERVER=1 pnpm build`, isolated build output). Next's generated changes to `tsconfig.json` were removed afterward.
- TypeScript: passed (`pnpm typecheck`).
- ESLint on changed TSX files: passed.
- Impeccable mechanical detector: no findings on changed presentation targets.
- Responsive browser results and interaction checks: recorded in `frontend/qa/landing-refresh-results.json`; run with `node qa/landing-refresh.mjs` from `frontend` against the running local server.
- All ten English/Malay combinations at 1440, 1024, 768, 390 and 320px passed: document width matches viewport, one H1, no broken loaded images, no missing local anchors, and no header/footer link or button below 44px. Language switching, demo anchor, workspace CTA and public route navigation passed. No landing-page runtime or console errors were recorded.
- Reduced-motion rendering and media failure recovery passed. A dark system preference retains the app's existing forced-light mode; this is not a claim that a dark-theme UI ships in this change.
- Representative light-theme computed contrast: heading 14.31:1, body 6.83:1, primary CTA 8.07:1, hero light text 10.53:1, secondary light text on green 9.03:1. These meet WCAG AA thresholds for their text roles.
- During QA, a mobile overflow caused by absolute accessibility text inside the comparison scroll area was fixed by establishing a positioned scroll container. Hero grid tracks now permit shrinking below their contents' intrinsic widths.
- Existing translation validation issue: `app/(admin)/manage/users/page.tsx:116` references missing catalog key `Email address`. `pnpm check:i18n` therefore remains failing repository-wide; changed landing content has no reported translation findings.
- Existing external issue: demo storage endpoint responds HTTP 400. A graceful unavailable state is implemented; successful playback cannot be certified until the source is restored.
- Environment issue outside the landing: workspace/results route checks recorded connection-refused responses from `localhost:8000/api/documents/` and `localhost:8000/api/eval/report` because the local backend was unavailable. The routes themselves rendered HTTP 200; these errors are preserved separately in the QA results.
- Existing comparison claims were preserved as requested. Competitor capability accuracy was not researched or changed in this visual task.

Browser testing covers guest navigation and presentation. Signed-in account operations, backend answer quality and end-to-end voice/document workflows are outside this landing-page change.
