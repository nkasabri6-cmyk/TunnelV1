# TUNNEL — Customer Design System

The customer app (marketplace, stores, products, cart, orders, account, sign-in) is a white, image-first commercial space.
TUNNEL's colors frame it quietly; the businesses' own images and brands are the content.

## Color — rules before values
| Token | Value | Use | Never |
|---|---|---|---|
| `paper` | #FFFFFF | Page background, cards | — |
| `cream` | #F8F4EE | Secondary areas only: image backdrops, category tiles, one quiet section per screen | Whole pages, headers |
| `mist` | #F6F5F3 | Input fills, neutral chips | — |
| `tunnel` (blue) | #2F3AB5 | Primary buttons, links, the active tab, focus | Large backgrounds, banners, cards |
| `wine` (burgundy) | #76243D | Deal badges, small marketing tags, proof/attention accents | Large blocks, buttons other than "deal" actions |
| `ink` | #222222 | Text | — |
| `ink-soft` | #625C57 | Secondary text | Body copy |
| `line` | #EBE7E2 | Hairlines and field borders | Heavy frames around every card |

One screen uses blue for actions and at most one small burgundy accent. No blue or burgundy area larger than a button or badge.

## Type
Rubik (Hebrew, Arabic, Latin). Display 800, tight; section titles 22–24 px / 700; body 16 px / 1.55; meta 14 px; badges 12–13 px / 700.
No all-caps labels, no eyebrow text above headings.

## Space and shape
8-pt grid. Sections 48 px apart on phones, 64 px on desktop. Page gutter 20 px phone / 32 px desktop, max width 1200 px.
Images: 14–16 px radius, no borders. Buttons and chips: pill. Fields: 12 px radius, 48 px tall, 16 px text (no iOS zoom).

## Components
- **Business card:** cover image (16:10), logo overlapping the cover, name, one meta line (type · rating), save heart. No frame.
- **Product card:** image (4:3) on a cream backdrop when it is an illustration, title (2 lines), seller, price "from"; burgundy deal badge only when a deal exists.
- **Section:** title + "see all" link; content as a horizontal rail on phones, grid on desktop.
- **Buttons:** primary = blue pill; secondary = white pill with a hairline; tertiary = text link in blue.
- **Tab bar (phones):** white, hairline top, five tabs, active = blue icon + label.

## Imagery
Business photos and portfolio work lead. Category tiles use TUNNEL's original illustrations until professional photos are supplied;
images are replaceable without code changes (`public/art/cat/<slug>.*`, business `logo_path` / `cover_path`).

## Checks
Every customer screen: 320–1440 px, Hebrew / Arabic / English, no horizontal scroll, contrast ≥ 4.5:1 (`e2e/mobile_audit.py`).
