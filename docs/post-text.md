# Post text format

This is how a Needpedia copy keeps the words of a post (Subjects, Problems, Ideas, Layers, Quick
Shares). Any copy, in any programming language, that follows these rules can share posts with any
other copy.

## In one line

Post text is a small, fixed part of HTML (the markup web pages are written in), plus token marks. A
copy cleans every post text before saving it, so what is stored, sent to other copies and shown is
always clean.

## Kept tags

Block tags: p, div, ul, ol, li, blockquote, pre, h1 to h6, hr
Inline tags: b, strong, i, em, u, s, strike, del, sub, sup, span, code, a, br, img

Every other tag is dropped, but the words inside it are kept.
These tags are dropped together with everything inside them: script, style, iframe, object, embed,
template, svg, math, noscript.

## Kept attributes

- a: href, only when it starts with http://, https://, mailto:, / (a page on the same site) or #.
  Every link gets rel="nofollow noopener".
- img: src, only when it starts with http://, https://, / (a page on the same site), or is a picture
  written into the text (data:image/png, jpeg, gif or webp, base64). Also alt.
- style, on p, div, span, ul, ol, li, blockquote, h1 to h6 and img, keeping only these rules:
  - font-size: a number of px or pt, up to 99
  - text-align: left, right, center or justify
  - margin-left: up to 999px
  - width: up to 9999px, or a percent

Every other attribute is dropped (onclick, class, id and so on).

## Letters

Between tags, &, <, > and " are always written as &amp;amp; &amp;lt; &amp;gt; &amp;quot;. Every tag
that is opened is closed.

## Tokens

A token (a Note, Question or Debate dropped into the text) sits in the words as [[token:ID]], where
ID is the token's 26-letter ID. A token not made yet is [[note]], [[question]] or [[debate]]; the
copy makes the token when the post is saved and puts its [[token:ID]] in place.

A copy shows each [[token:ID]] as the token's round letter (N, ? or D) linking to the token.

## Plain words

Text sent with no tags at all is taken as plain words: a blank line starts a new paragraph (p), a
single line break becomes br, and the letters are made safe.

## Where this lives in NP Light

- The cleaning: src/core/post-text/offers.ts (cleanHtml, toPostHtml, textOf), with its tests beside
  it.
- The editor in the browser: src/browser/editor.ts.
- Showing it on a page: PostText in src/rooms/posts/offers.tsx.
