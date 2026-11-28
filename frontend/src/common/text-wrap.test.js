import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

// Parses the real stylesheet and matches its selectors against DOM structures that mirror the
// reading view, the editor and the feed card, so the test fails if the CSS stops (or starts)
// applying text-wrap to the wrong surfaces.
const root = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

const textWrapRules = []
root.walkRules((rule) => {
  rule.walkDecls('text-wrap', (decl) => {
    if (decl.parent !== rule) return
    for (const selector of rule.selectors) textWrapRules.push({ selector: selector.trim(), value: decl.value })
  })
})

const wrapFor = (el) => {
  const values = textWrapRules.filter(({ selector }) => el.matches(selector)).map(({ value }) => value)
  return values.length ? values[values.length - 1] : null
}

const mount = (html) => {
  document.body.innerHTML = html
  return document.body
}

describe('text-wrap in the reading view', () => {
  it('balances h2/h3 and applies pretty to paragraphs in .blog-page-content', () => {
    const body = mount(`
      <div class="blog-page-content"><div class="tiptap-content">
        <h2>a</h2><h3>b</h3><p>c</p>
      </div></div>`)
    expect(wrapFor(body.querySelector('h2'))).toBe('balance')
    expect(wrapFor(body.querySelector('h3'))).toBe('balance')
    expect(wrapFor(body.querySelector('p'))).toBe('pretty')
  })

  it('also covers the article preview, which reuses .blog-page-content', () => {
    const body = mount('<div class="article-preview__body blog-page-content"><h2>a</h2><p>b</p></div>')
    expect(wrapFor(body.querySelector('h2'))).toBe('balance')
    expect(wrapFor(body.querySelector('p'))).toBe('pretty')
  })

  it('balances .feed-card__title', () => {
    const body = mount('<div class="feed-card__title">t</div>')
    expect(wrapFor(body.querySelector('.feed-card__title'))).toBe('balance')
  })
})

describe('text-wrap never reaches the editor', () => {
  it.each([
    ['#textEditor', '<div id="textEditor"><h2>a</h2><h3>b</h3><p>c</p></div>'],
    ['.tiptap-content (standalone, as in the editor)', '<div class="tiptap-content"><h2>a</h2><h3>b</h3><p>c</p></div>'],
    ['ProseMirror inside the editor', '<div class="tiptap-content-area"><div class="ProseMirror tiptap-content"><h2>a</h2><h3>b</h3><p>c</p></div></div>'],
  ])('%s', (_name, html) => {
    const body = mount(html)
    for (const el of body.querySelectorAll('h2, h3, p')) expect(wrapFor(el)).toBeNull()
  })
})
