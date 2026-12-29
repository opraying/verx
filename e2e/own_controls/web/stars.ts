import { own } from 'ui_web/own.ts'
import { KIND, type OwnTrialLook, type OwnTrialSaid } from './kinds.gen.ts'

class Stars extends HTMLElement {
  #look: OwnTrialLook | null = null
  /** How often it was given a value: only the tests ask. */
  given = 0

  set look(look: OwnTrialLook) {
    this.#look = look
    this.given++
    this.#draw()
  }
  connectedCallback() {
    this.tabIndex = 0
    this.role = 'slider'
    this.style.cssText = 'font-size: 24px; line-height: 1; cursor: pointer; outline-offset: 2px'
    this.addEventListener('click', this.#click)
    this.addEventListener('keydown', this.#key)
  }
  disconnectedCallback() { document.documentElement.dataset.ended = `${document.documentElement.dataset.ended ?? ''}${this.#look?.name} ` }

  #draw() {
    const { name, stars, of, words } = this.#look!
    this.replaceChildren(...Array.from({ length: of }, (_, i) => { const s = document.createElement('span'); s.textContent = i < stars ? '★' : '☆'; return s }))
    this.ariaLabel = name
    this.ariaValueNow = String(stars); this.ariaValueMin = '0'; this.ariaValueMax = String(of)
    this.ariaValueText = words[stars - 1] ?? String(stars)
  }
  #say(detail: OwnTrialSaid) { this.dispatchEvent(new CustomEvent('said', { detail })) }
  #click = (e: Event) => { const at = [...this.children].indexOf(e.target as Element); if (at >= 0) this.#say({ is: 'Rated', 0: at + 1 }) }
  #key = (e: KeyboardEvent) => {
    const { stars, of } = this.#look!
    if (e.key === 'ArrowRight' && stars < of) this.#say({ is: 'Rated', 0: stars + 1 })
    else if (e.key === 'ArrowLeft' && stars > 0) this.#say({ is: 'Rated', 0: stars - 1 })
    else if (e.key === 'Escape') this.#say({ is: 'Left', by: 'Escape' })
  }
}
own(KIND, Stars, { keys: true, sizes: true })
