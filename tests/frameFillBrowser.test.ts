import { beforeEach, describe, expect, it } from 'vitest'
import type { Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot'
import { chooseSelectValue, fixtureUrl, pagePerTest } from './browser'
import type { Frame } from '../shared/types'
import type { DesignToken } from '../shared/designTokens'

/** The fixture's harness, as this file uses it (other files declare their own view of it). */
interface FillHarness {
  seed: (frame: Frame) => void
  inspectFrame: () => void
  tokens: (tokens: DesignToken[]) => void
  undo: () => Promise<void>
}
type FillWindow = { elementPanelHarness: FillHarness }

const FILL = 'input[aria-label="Fill color"]'
const OPACITY = 'input[aria-label="Fill opacity"]'
const ADD_FILL = 'button[aria-label="Add fill"]'

/** The frame Inspector's Fill: the frame's own background, edited with the
 *  element panel's Fill section through the live frame. */
describe.skipIf(!findBrowserPath())('frame fill', () => {
  const pages = pagePerTest()
  let page: Page
  let saved: Frame

  async function open(html: string) {
    saved = {
      id: 'f',
      canvasId: 'c',
      name: 'Screen',
      x: 40,
      y: 60,
      width: 400,
      height: 300,
      createdAt: 0,
      updatedAt: 0,
      updatedBy: 'Tester',
      html,
    }
    await page.evaluate((frame) => (window as unknown as FillWindow).elementPanelHarness.seed(frame), saved)
    const frame = (await (await page.waitForSelector('iframe'))!.contentFrame())!
    await frame.waitForSelector('#content')
    await page.evaluate(() => (window as unknown as FillWindow).elementPanelHarness.inspectFrame())
    await page.waitForSelector(`${FILL}, ${ADD_FILL}`)
    return frame
  }

  async function typeFill(value: string) {
    await page.click(FILL, { count: 3 })
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }

  beforeEach(async () => {
    page = await pages.open()
    page.setDefaultTimeout(5_000)
    await page.setViewport({ width: 1000, height: 800 })
    await page.setRequestInterception(true)
    page.on('request', async (request) => {
      if (new URL(request.url()).pathname === '/api/frames/f' && request.method() === 'PATCH') {
        saved = { ...saved, ...JSON.parse(request.postData()!) }
        await request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(saved) })
      } else if (new URL(request.url()).pathname === '/api/canvases/c/tokens' && request.method() === 'POST') {
        const { tokens } = JSON.parse(request.postData()!) as { tokens: DesignToken[] }
        await request.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ results: tokens.map(({ name }) => ({ name, result: 'created' })), tokens }),
        })
      } else await request.continue()
    })
    await page.goto(fixtureUrl('elementPanel.html'))
    await page.waitForFunction(() => 'elementPanelHarness' in window)
  }, 60_000)

  it('paints an unfilled frame on its body and saves it, undoably', async () => {
    const frame = await open('<!doctype html><html><head></head><body><p id="content">Hi</p></body></html>')
    expect(await page.$(FILL)).toBeNull()
    await page.click(ADD_FILL)
    await page.waitForFunction(
      (sel) => (document.querySelector(sel) as HTMLInputElement | null)?.value === '#ffffff',
      {},
      FILL,
    )

    await typeFill('ff0000')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(255, 0, 0)')
    await expect.poll(() => saved.html).toMatch(/<body style="background-color: (rgb\(255, 0, 0\)|#ff0000);?"/)
    await page.waitForFunction((sel) => (document.querySelector(sel) as HTMLInputElement).value === '#ff0000', {}, FILL)
    expect(await page.$eval(OPACITY, (el) => (el as HTMLInputElement).value)).toBe('100')

    await page.click(OPACITY, { count: 3 })
    await page.keyboard.type('50')
    await page.keyboard.press('Enter')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgba(255, 0, 0, 0.5)')
    await expect.poll(() => saved.html).toContain('rgba(255, 0, 0, 0.5)')

    /* edits a moment apart coalesce into one undo step, as an element's styles do */
    await page.evaluate(() => (window as unknown as FillWindow).elementPanelHarness.undo())
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)')
    await page.waitForSelector(ADD_FILL)
  }, 30_000)

  it('edits the root when only <html> paints the frame', async () => {
    const frame = await open(
      '<!doctype html><html><head><style>html { background: #00ff00 }</style></head><body><p id="content">Hi</p></body></html>',
    )
    await page.waitForFunction((sel) => (document.querySelector(sel) as HTMLInputElement).value === '#00ff00', {}, FILL)

    await typeFill('0000ff')
    await frame.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(0, 0, 255)')
    expect(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    await expect.poll(() => saved.html).toMatch(/<html style="background-color: (rgb\(0, 0, 255\)|#0000ff);?"/)
  }, 30_000)

  it('opens the value picker in a new token form after creating a fill token', async () => {
    await open(
      '<style>:root{--color-1:#123456}</style><body style="background-color:#123456"><p id="content">Hi</p></body>',
    )
    const swatch = 'button[aria-label="Pick fill color"]'
    const add = 'button[aria-label="Create color token"]'
    const value = 'input[aria-label="Value"]'
    await page.click(swatch)
    await page.click(add)
    await page.click('button[type="submit"]::-p-text(Create token)')
    await expect.poll(() => saved.html).toContain('var(--')
    await page.click('[data-slot="popover-content"] button[aria-label="Close"]')
    await page.click(swatch)
    await page.click(add)
    await page.click(value)
    await page.waitForSelector('[role="slider"][aria-label="Saturation and brightness"]', { visible: true })
    await page.select('select[aria-label="Color notation"]', 'rgb')
    await page.focus('input[aria-label="Red"]')
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => page.$eval(value, (el) => el.value)).toBe('#133456')
    await page.click('[role="combobox"][aria-label="Swatches"]')
    await page.waitForSelector('[role="listbox"]')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[role="listbox"]', { hidden: true })
    await page.waitForSelector('[role="slider"][aria-label="Saturation and brightness"]', { visible: true })
    await page.keyboard.press('Escape')
    await page.waitForSelector('[role="slider"][aria-label="Saturation and brightness"]', { hidden: true })
    await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, value)
    const response = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/tokens'))
    await page.keyboard.press('Enter')
    expect(JSON.parse((await response).postData()!).tokens[0].value).toBe('#133456')
  })

  it('steps numeric channels and saves gradient, image and blend choices from the picker', async () => {
    const frame = await open('<body style="background-color:#123456"><p id="content">Hi</p></body>')
    const picker = 'button[aria-label="Pick fill color"]'
    await page.click(picker)
    await page.click('[role="combobox"][aria-label="Swatches"]')
    await page.waitForSelector('[role="listbox"]')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[role="listbox"]', { hidden: true })
    await page.select('select[aria-label="Color notation"]', 'rgb')
    await page.focus('input[aria-label="Red"]')
    await page.keyboard.press('ArrowUp')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(19, 52, 86)')
    await page.keyboard.press('ArrowLeft')
    expect(await page.$eval('input[aria-label="Red"]', (el) => (el as HTMLInputElement).value)).toBe('19')
    await page.select('select[aria-label="Color notation"]', 'hsl')
    const lightness = 'input[aria-label="Lightness"]'
    await page.focus(lightness)
    const before = await page.$eval(lightness, (el) => Number((el as HTMLInputElement).value))
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => page.$eval(lightness, (el) => Number((el as HTMLInputElement).value))).toBe(before - 1)
    await page.click('[role="tab"][aria-label="Gradient"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.startsWith('linear-gradient('))
    await chooseSelectValue(page, '[aria-label="Gradient type"]', 'radial')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.startsWith('radial-gradient('))
    await page.select('select[aria-label="Blend"]', 'multiply')
    await expect.poll(() => saved.html).toContain('mix-blend-mode: multiply')
    await page.click('[data-slot="popover-content"] button[aria-label="Close"]')
    await page.click('button[aria-label="Hide fill"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage === 'none')
    await page.click('button[aria-label="Show fill"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.startsWith('radial-gradient('))
    await page.click(picker)
    await page.waitForSelector('[role="tab"][aria-selected=true][aria-label="Gradient"]')
    await page.click('[role="tab"][aria-label="Image"]')
    const data = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
    await page.type('input[aria-label="Image URL"]', data)
    await page.click('button[aria-label="Apply image URL"]')
    await expect.poll(() => saved.html).toContain(data)
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.startsWith('url('))
    await page.click('[role="tab"][aria-label="Solid"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage === 'none')
  }, 30_000)

  it('edits, drags and reopens individual gradient stops and preserves custom CSS', async () => {
    const frame = await open(
      '<body style="background-image: linear-gradient(90deg,#000 0%,#fff 100%)"><p id="content">Hi</p></body>',
    )
    const picker = 'button[aria-label="Pick fill color"]'
    const field = (label: string) => `input[aria-label="${label}"]`
    async function type(label: string, value: string) {
      await page.click(field(label), { count: 3 })
      await page.keyboard.type(value)
      await page.keyboard.press('Enter')
    }
    await page.click(picker)
    await page.click('[aria-label="Add color stop"]')
    expect(await page.$eval(field('Stop 2 hex color'), (el) => (el as HTMLInputElement).value)).toBe('808080')
    await type('Stop 2 hex color', 'ff3300')
    await type('Stop 2 opacity', '45')
    await type('Stop 2 position', '65')
    await frame.waitForFunction(() =>
      getComputedStyle(document.body).backgroundImage.includes('rgba(255, 51, 0, 0.45) 65%'),
    )
    await page.click('[aria-label="Edit stop 2 color"]')
    await page.waitForSelector('[aria-label="Saturation and brightness"]')
    const colorPanel = '[role="dialog"][aria-label="Edit stop 2 color"]'
    const panelsOverlap = await page.$eval(colorPanel, (child) => {
      const other = document.querySelector('[role="slider"][aria-label="Stop 2"]')!.closest('[role="dialog"]')!
      const a = child.getBoundingClientRect(),
        b = other.getBoundingClientRect()
      return Math.min(a.right, b.right) > Math.max(a.left, b.left)
    })
    expect(panelsOverlap).toBe(false)
    await page.click(colorPanel + ' [aria-label="Swatches"]')
    await page.waitForSelector('[role="listbox"]')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[role="listbox"]', { hidden: true })
    await page.focus(colorPanel + ' [role="slider"][aria-label="Hue"]')
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('input[aria-label="Stop 2 hex color"]')?.value !== 'FF3300',
    )
    await page.keyboard.press('Escape')
    await page.waitForSelector(colorPanel, { hidden: true })
    await page.waitForSelector('button[aria-label="Edit stop 2 color"]:focus')
    await page.focus('[role="slider"][aria-label="Stop 2"]')
    await page.keyboard.press('ArrowLeft')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('64%'))
    const handle = await (await page.$('[role="slider"][aria-label="Stop 2"]'))!.boundingBox()
    await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2)
    await page.mouse.down()
    await page.mouse.move(handle!.x - 38, handle!.y + handle!.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => saved.html).not.toContain('64%')
    await page.evaluate(() => (window as unknown as FillWindow).elementPanelHarness.undo())
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('64%'))
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('[aria-label="Stop 2 position"]')?.value === '64%',
    )
    await page.click('[aria-label="Reverse stops"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('36%'))
    await page.click('[aria-label="Rotate 90° counterclockwise"]')
    await frame.waitForFunction(() =>
      getComputedStyle(document.body).backgroundImage.startsWith('linear-gradient(0deg'),
    )
    await chooseSelectValue(page, '[aria-label="Gradient type"]', 'conic')
    await type('Center X', '20')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('at 20% 50%'))
    await page.click('[data-slot="popover-content"] button[aria-label="Close"]')
    await page.click(picker)
    await page.waitForSelector('[aria-label="Remove stop 2"]')
    await page.click('[aria-label="Remove stop 2"]')
    await page.waitForSelector('[aria-label="Remove stop 1"]:disabled')
    await page.click('button[data-slot="collapsible-trigger"]::-p-text(Gradient CSS)')
    const css = 'textarea[aria-label="Gradient CSS"]'
    await page.click(css, { count: 3 })
    await page.keyboard.type('linear-gradient(90deg, #000 5px, #fff)')
    await page.click('button::-p-text(Apply CSS)')
    await expect.poll(() => saved.html).toContain('5px')
    await page.waitForSelector('button::-p-text(Start a new gradient)')
    expect(await page.$('[aria-label="Add color stop"]')).toBeNull()
  }, 30_000)

  it('moves a gradient origin independently of its direction and preserves the radial fill across reopen', async () => {
    const frame = await open(
      '<body style="background:conic-gradient(from 90deg at 50% 50%,#000,#fff)"><p id="content">Hi</p></body>',
    )
    const picker = 'button[aria-label="Pick fill color"]'
    await page.click(picker)
    const preview = (await (await page.waitForSelector('[aria-label="Gradient preview"]'))!.boundingBox())!
    const at = (x: number, y: number): [number, number] => [
      preview.x + preview.width * x,
      preview.y + preview.height * y,
    ]
    await page.mouse.click(...at(0.25, 0.5))
    await frame.waitForFunction(() => document.body.style.backgroundImage.includes('at 25% 50%'))
    const aim = async (x: number, y: number) => {
      const handle = (await (await page.waitForSelector('[data-gradient-angle]'))!.boundingBox())!
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
      await page.mouse.down()
      await page.mouse.move(...at(x, y), { steps: 4 })
      await page.mouse.up()
    }
    await aim(0.25, 0.8)
    await frame.waitForFunction(() => /from 18[0-2]deg at 25% 50%/.test(document.body.style.backgroundImage))
    await chooseSelectValue(page, '[aria-label="Gradient type"]', 'radial')
    await aim(0.25, 0.85)
    const css = await frame.waitForFunction(() => {
      const css = document.body.style.backgroundImage
      return css.startsWith('url("data:image/svg+xml,') && css
    })
    const radial = (await css.jsonValue()) as string
    const values = await page.evaluate(async (css) => {
      const img = new Image(200, 200)
      img.src = css.slice(5, -2)
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 200
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, 200, 200)
      return [
        [50, 100],
        [100, 100],
        [50, 150],
      ].map(([x, y]) => ctx.getImageData(x!, y!, 1, 1).data[0]!)
    }, radial)
    expect(values[0]!).toBeLessThan(8)
    expect(values[2]!).toBeLessThan(values[1]! - 8)
    await page.click('[data-slot="popover-content"] button[aria-label="Close"]')
    await page.click(picker)
    await page.waitForSelector('[aria-label="Radial shape"]')
    expect(await page.$eval('[aria-label="Center X"]', (e) => (e as HTMLInputElement).value)).toBe('25%')
    await expect.poll(() => saved.html).toContain('doop-radial')
  }, 30_000)

  it('binds the frame fill to a colour token', async () => {
    const frame = await open(
      '<!doctype html><html><head><style>:root { --brand: #123456 }</style></head><body style="background-color: #ffffff"><p id="content">Hi</p></body></html>',
    )
    await page.evaluate(() =>
      (window as unknown as FillWindow).elementPanelHarness.tokens([
        { name: '--brand', type: 'color', value: '#123456', order: 0, updatedAt: 0, updatedBy: 'Tester' },
      ]),
    )
    await page.click('button[aria-label="Tokens and libraries"]')
    await (await page.waitForSelector('[data-slot="popover-content"] [role="option"]'))!.click()
    await frame.waitForFunction(() => document.body.style.backgroundColor === 'var(--brand)')
    await expect.poll(() => saved.html).toContain('background-color: var(--brand)')
    await page.waitForSelector(OPACITY, { hidden: true })
  }, 30_000)

  it('edits the root around a body that is only a centred column', async () => {
    const frame = await open(
      '<!doctype html><html><head><style>html { background: #111111 } body { background: #ffffff; width: 120px; margin: 0 auto }</style></head><body><p id="content">Hi</p></body></html>',
    )
    await page.waitForFunction((sel) => (document.querySelector(sel) as HTMLInputElement).value === '#111111', {}, FILL)
    await typeFill('222222')
    await frame.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(34, 34, 34)')
    expect(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')
  }, 30_000)

  it('edits a body that covers the frame even when the root is painted too', async () => {
    const frame = await open(
      '<!doctype html><html><head><style>html { background: #111111 } body { background: #eeeeee; margin: 0; min-height: 100vh }</style></head><body><p id="content">Hi</p></body></html>',
    )
    await page.waitForFunction((sel) => (document.querySelector(sel) as HTMLInputElement).value === '#eeeeee', {}, FILL)
    await typeFill('333333')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(51, 51, 51)')
  }, 30_000)

  it('counts a transparent modern colour as unpainted', async () => {
    await open(
      '<!doctype html><html><head><style>html { background: #00aa00 } body { background: oklch(0 0 0 / 0) }</style></head><body><p id="content">Hi</p></body></html>',
    )
    await page.waitForFunction((sel) => (document.querySelector(sel) as HTMLInputElement).value === '#00aa00', {}, FILL)
  }, 30_000)

  it('replaces a gradient with the colour picked for the fill', async () => {
    const frame = await open(
      '<!doctype html><html><head></head><body style="background: linear-gradient(#ff0000, #0000ff)"><p id="content">Hi</p></body></html>',
    )
    await typeFill('00ff00')
    await frame.waitForFunction(
      () =>
        getComputedStyle(document.body).backgroundImage === 'none' &&
        getComputedStyle(document.body).backgroundColor === 'rgb(0, 255, 0)',
    )
    await expect.poll(() => saved.html).toContain('background-image: none')
  }, 30_000)

  it('offers the image fill of a frame painted with an image', async () => {
    const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>')
    await open(
      `<!doctype html><html><head></head><body style="background-image: url('data:image/svg+xml,${svg}')"><p id="content">Hi</p></body></html>`,
    )
    await page.waitForSelector('button[aria-label="Image fill"]')
  }, 30_000)

  it('shows a token set through the background shorthand, and a colour replaces it', async () => {
    const frame = await open(
      '<!doctype html><html><head><style>:root { --surface: #abcdef }</style></head><body style="background: var(--surface)"><p id="content">Hi</p></body></html>',
    )
    await page.evaluate(() =>
      (window as unknown as FillWindow).elementPanelHarness.tokens([
        { name: '--surface', type: 'color', value: '#abcdef', order: 0, updatedAt: 0, updatedBy: 'Tester' },
      ]),
    )
    await page.waitForSelector('button[aria-label^="Detach from"]')
    await page.click('button[aria-label^="Detach from"]')
    await frame.waitForFunction(
      () =>
        document.body.style.background === '' &&
        getComputedStyle(document.body).backgroundColor === 'rgb(171, 205, 239)',
    )
  }, 30_000)

  it('keeps the original gradient and its stop alphas when adjusting, hiding and restoring fill opacity', async () => {
    const frame = await open(
      '<html style="background:white"><body style="margin:0;min-height:100vh;background-image:linear-gradient(90deg,rgba(255,0,0,.5),blue)"><p id="content">Hi</p></body></html>',
    )
    const original = await frame.evaluate(() => document.body.style.backgroundImage)
    async function opacity(value: string) {
      await page.click(OPACITY, { count: 3 })
      await page.keyboard.type(value)
      await page.keyboard.press('Enter')
    }
    await opacity('50')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('rgba(255, 0, 0, 0.25)'))
    expect(await frame.evaluate(() => getComputedStyle(document.body).opacity)).toBe('1')
    await page.click('button[aria-label="Hide fill"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage === 'none')
    await page.click('button[aria-label="Show fill"]')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('rgba(255, 0, 0, 0.25)'))
    await opacity('0')
    await frame.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('rgba(0, 0, 255, 0)'))
    await expect.poll(() => saved.html).toContain('--doop-fill-opacity: 0')
    await opacity('100')
    await frame.waitForFunction((source) => document.body.style.backgroundImage === source, {}, original)
    await expect.poll(() => saved.html).not.toContain('--doop-fill-opacity')
  }, 30_000)
})
