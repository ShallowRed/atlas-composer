import type { ShallowRef } from 'vue'
import { useId } from 'vue'

// A list of links that a button opens next to it, as a popover, and that closes on the choice of a link.
// Wide screens can show the same list in line, without the popover attribute
export function usePopoverMenu(menu: Readonly<ShallowRef<HTMLElement | null>>) {
  const menuId = `menu-${useId()}`
  const anchor = `--${menuId}`

  function closeOnLink(event: MouseEvent) {
    if (menu.value?.hasAttribute('popover') && (event.target as Element).closest('a')) {
      menu.value.hidePopover()
    }
  }

  return { menuId, anchor, closeOnLink }
}
