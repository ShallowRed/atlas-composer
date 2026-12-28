import { useEventListener } from '@vueuse/core'
import { onMounted, ref } from 'vue'

// The share of the window under which a section becomes the one being read
const READING_LINE = 0.35

// The section of a page that the reader has reached, among the elements with these identifiers
export function useActiveSection(ids: readonly string[]) {
  const active = ref<string | undefined>(ids[0])

  function update() {
    const isAtEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
    active.value = isAtEnd
      ? ids.at(-1)
      : [...ids].reverse().find(id => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= window.innerHeight * READING_LINE) ?? ids[0]
  }

  useEventListener(window, ['scroll', 'resize'], update, { passive: true })
  onMounted(() => {
    // When the site opens on the address of a section, the router scrolls before the page is there
    const requested = ids.find(id => id === window.location.hash.slice(1))
    if (requested) {
      document.getElementById(requested)?.scrollIntoView()
    }
    update()
  })

  return active
}
