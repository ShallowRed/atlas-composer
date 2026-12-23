<template>
  <div
    class="grid grid-cols-1 divide-base-300 max-lg:divide-y-(length:--border) lg:min-h-0 lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:divide-x-(length:--border)"
  >
    <section class="flex min-h-0 max-lg:portrait:sticky max-lg:portrait:top-0 max-lg:portrait:z-20">
      <slot name="main-content" />
    </section>
    <section class="flex lg:min-h-0">
      <slot name="right-sidebar" />
    </section>
  </div>
</template>
