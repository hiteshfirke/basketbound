# BasketBound deck: style sheet

Overall style: calm grocery-app clarity: white cards on a light grey page, one green accent, numbers large, one idea per slide.

## Backgrounds
- cover: #087A33 block (left 40%) on #F5F6F8
- content: #F5F6F8
- data: #F5F6F8
- closing: #087A33

## Colors
- text: #111827
- secondary text: #4B5563
- primary accent: #087A33 (green: actions, "met", key numbers)
- secondary accent: #F59E0B (amber: fills only, always with #111827 text on it; never as text colour on white)
- light accent: #E7F5EC (green tint for highlight cards)
- card background: #FFFFFF
- border: #E5E7EB
- White (#FFFFFF) and black are always allowed. No other colours.

## Fonts
- title: Inter, bold, 32 to 44 pt (cover title up to 54 pt)
- body: Inter, 14 to 18 pt (never below 14 pt: classroom projector)
- hero numbers: Inter, bold, 56 to 80 pt, #087A33
- formula / code: Courier New, 16 to 20 pt (Menlo does not render in the deck renderer)

## Layout library
- cover: cover_split_color, cover_typography_hero
- content: hero_big_number, left_text_right_image, three_column_cards, two_column_comparison
- data: kpi_cards_row, chart_with_insight, two_by_two_grid
- closing: closing_thank_you, closing_cta

## Rules
- Canvas 1280 × 720 px; 64 px side margins; title at y = 48.
- Cards: roundRect, fill #FFFFFF, stroke #E5E7EB 1 pt.
- Every figure must appear in presentation/facts.md (python3 presentation/check_facts.py presentation/pages must pass).
- Screenshots go in white cards with 12 px padding; keep their aspect ratio.
- Footer on content and data slides: "BasketBound · DAA project" at x 64, y 680, 12 pt, #4B5563 (allowed below the 14 pt floor).
