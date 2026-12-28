// happy-dom has no popover API, which the dropdowns and the menu of the pages open with; the tests of the packages run in node, without a DOM
if (typeof HTMLElement !== 'undefined') {
  HTMLElement.prototype.showPopover ??= function () {}
  HTMLElement.prototype.hidePopover ??= function () {}
}
