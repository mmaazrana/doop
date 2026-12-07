import { describe, expect, it } from 'vitest'
import { findBrowserPath } from '../server/screenshot'
import { pagePerTest } from './browser'
import { canvasFrame, openCanvasPage } from './canvasPageFixture'

describe.skipIf(!findBrowserPath())('desktop editor modes', () => {
  const pages = pagePerTest()

  it('animates the mode rail on each axis, respects reduced motion, and outlines both play icons', async () => {
    const page = await pages.open()
    await page.setViewport({ width: 1600, height: 900 })
    await openCanvasPage(page, [canvasFrame({ id: 'f', name: 'Board', x: 0, y: 0, width: 320, height: 240 })])
    await page.click('[data-row-key="f"]')
    await page.click('[role="radio"][aria-label^="Prototype mode"]')
    const railTransition = () =>
      page.$eval('.mode-tools', (rail) => {
        const style = getComputedStyle(rail)
        return [style.transitionProperty, parseFloat(style.transitionDuration) > 0]
      })
    expect(await railTransition()).toEqual(['height', true])
    for (const label of ['Play from this frame', 'Play prototype']) {
      const button = await page.waitForSelector(`button::-p-text(${label})`)
      expect(await button!.$eval('svg', (icon) => getComputedStyle(icon).fill)).toBe('none')
    }
    await page.setViewport({ width: 750, height: 800 })
    expect(await railTransition()).toEqual(['width', true])
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    expect(await railTransition()).toEqual(['none', false])
  })

  it('keeps the inspector tabs, tools and bottom islands in sync with the mode and panel height', async () => {
    const page = await pages.open()
    await page.setViewport({ width: 1680, height: 960 })
    const frame = canvasFrame({ id: 'f', name: 'Board', x: 0, y: 0, width: 360, height: 320 })
    frame.html = '<body><h1 id="heading">Heading</h1></body>'
    await openCanvasPage(page, [frame])
    await page.click('[data-row-key="f"]')
    await page.click('[data-row-key="f|#heading"]')
    const text = 'textarea[aria-label="Text content"]'
    const typography = (selector: string) =>
      page.$eval(selector, (field) => {
        const style = getComputedStyle(field)
        return [style.fontFamily, style.fontSize, style.fontWeight, style.backgroundColor]
      })
    await page.waitForSelector(text)
    const original = await typography(text)
    expect(original.slice(0, 3)).toEqual((await typography('input[aria-label="Font size"]')).slice(0, 3))
    await page.type(text, ' updated')
    const content = (await (await page.waitForSelector('iframe[title="Board"]'))!.contentFrame())!
    await content.waitForFunction(() => document.querySelector('#heading')?.textContent?.includes('updated'))
    expect(await typography(text)).toEqual(original)
    await page.click('[role="tab"][id$="-trigger-prototype"]')
    await page.waitForSelector('button[aria-label="Link layers"]')
    expect(await page.$('button[aria-label="Rectangle"]')).toBeNull()
    const panel = '[data-slot="panel"]:has([role="tab"][aria-selected=true][id$="-trigger-prototype"])'
    const account = '[data-account-island]'
    const help = '[data-help-island]'
    const zoom = '[data-zoom-island]'
    await page.waitForFunction(
      (p, a) => {
        const panel = document.querySelector(p)!.getBoundingClientRect()
        const account = document.querySelector(a)!.getBoundingClientRect()
        return account.top > panel.bottom + 10 && account.left > panel.left
      },
      {},
      panel,
      account,
    )
    await page.setViewport({ width: 1680, height: 390 })
    await page.waitForFunction(
      (p, selectors) => {
        const panel = document.querySelector(p)!.getBoundingClientRect()
        return selectors.every((s) => {
          const island = document.querySelector(s)!.getBoundingClientRect()
          return island.top < panel.bottom + 10 && panel.left - island.right >= 9.9
        })
      },
      {},
      panel,
      [account, help, zoom],
    )
    await page.setViewport({ width: 1680, height: 960 })
    await page.click('[role="tab"][id$="-trigger-html"]')
    await page.waitForSelector('button[aria-label="Rectangle"]')
    await page.$eval('.mode-tools', async (rail) => {
      await Promise.all(rail.getAnimations().map((animation) => animation.finished))
    })
    await page.click('[role="radio"][aria-label^="Comment mode"]')
    await page.waitForSelector('button[aria-label="Rectangle"]', { hidden: true })
    await page.click('button[aria-label="Hand"]')
    expect(await page.$('[role="radio"][aria-label^="Comment mode"][aria-checked=true]')).toBeTruthy()
    await page.click('button[aria-label="Comment"][data-slot="toolbar-button"][aria-pressed]')
    await page.click('[role="radio"][aria-label="Edit mode"]')
    await page.waitForSelector('button[aria-label="Rectangle"]')
  }, 30_000)
})
