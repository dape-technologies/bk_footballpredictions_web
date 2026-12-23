<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { PhArrowRight, PhTelegramLogo, PhWhatsappLogo } from '@phosphor-icons/vue'

const props = defineProps({
  placement: { type: String, default: 'hero' },
  raised: { type: Boolean, default: false },
})

const channels = [
  { name: 'WhatsApp', href: 'https://whatsapp.com/channel/0029VbCaG0RAYlUKBhmbmV0O', icon: PhWhatsappLogo, color: '#63e88b' },
  { name: 'Telegram', href: 'https://t.me/football2b', icon: PhTelegramLogo, color: '#69c9f5' },
]

const expanded = ref(false)
const control = ref(null)
const trigger = ref(null)

function closeMenu(restoreFocus = false) {
  expanded.value = false
  if (restoreFocus) trigger.value?.focus()
}

function closeFromOutside(event) {
  if (expanded.value && !control.value?.contains(event.target)) closeMenu()
}

function closeFromKeyboard(event) {
  if (expanded.value && event.key === 'Escape') closeMenu(true)
}

onMounted(() => {
  if (props.placement !== 'floating') return
  document.addEventListener('pointerdown', closeFromOutside)
  document.addEventListener('keydown', closeFromKeyboard)
})

onBeforeUnmount(() => {
  if (props.placement !== 'floating') return
  document.removeEventListener('pointerdown', closeFromOutside)
  document.removeEventListener('keydown', closeFromKeyboard)
})
</script>

<template>
  <nav v-if="placement === 'hero'" aria-label="Join our community" class="mt-6 w-full max-w-[25rem]">
    <p class="flex items-center justify-center gap-3 text-xs font-semibold text-white/65 sm:text-sm">
      <span class="h-px flex-1 bg-white/15" aria-hidden="true"></span>
      Join our community
      <span class="h-px flex-1 bg-white/15" aria-hidden="true"></span>
    </p>
    <div class="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3">
      <a v-for="channel in channels" :key="channel.name" :href="channel.href" target="_blank" rel="noopener noreferrer" :aria-label="`Join BK on ${channel.name}`" :style="{ '--channel-accent': channel.color }" class="group flex min-h-12 min-w-0 items-center justify-between gap-1.5 rounded-xl border border-white/18 bg-[#0b120e]/85 px-2.5 text-sm font-bold text-white/90 shadow-[0_8px_24px_rgba(0,0,0,.18)] backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-[var(--channel-accent)]/60 hover:bg-[#142019] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--app-accent)] active:scale-[.98] sm:justify-center sm:gap-3 sm:px-5">
        <component :is="channel.icon" :size="21" weight="fill" class="shrink-0 text-[var(--channel-accent)]" aria-hidden="true" />
        <span>{{ channel.name }}</span>
        <PhArrowRight :size="14" class="shrink-0 text-white/55 transition group-hover:translate-x-0.5 group-hover:text-white" aria-hidden="true" />
      </a>
    </div>
  </nav>

  <nav v-else-if="placement === 'footer'" aria-label="Community channels in footer" class="flex flex-wrap items-center gap-x-5 gap-y-3">
    <a v-for="channel in channels" :key="channel.name" :href="channel.href" target="_blank" rel="noopener noreferrer" :aria-label="`${channel.name} channel`" :style="{ '--channel-accent': channel.color }" class="inline-flex min-h-10 items-center gap-2 font-semibold text-[var(--app-text)] hover:text-[var(--channel-accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--app-accent)]">
      <component :is="channel.icon" :size="19" weight="fill" class="text-[var(--channel-accent)]" aria-hidden="true" />
      {{ channel.name }} channel
    </a>
  </nav>

  <div v-else-if="placement === 'floating'" ref="control" :class="['fixed right-4 z-30 md:right-6 md:bottom-6', raised ? 'max-md:bottom-[calc(9rem+env(safe-area-inset-bottom))]' : 'max-md:bottom-[calc(5.75rem+env(safe-area-inset-bottom))]']">
    <button ref="trigger" type="button" :aria-expanded="expanded" aria-controls="bk-community-channel-menu" class="flex min-h-12 items-center gap-2.5 rounded-full border border-white/25 bg-[#101713]/95 px-4 text-sm font-bold text-[var(--app-text)] shadow-[0_12px_36px_rgba(0,0,0,.4)] backdrop-blur-xl transition hover:border-[var(--app-accent)]/65 hover:bg-[#162019] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--app-accent)] active:scale-[.98]" @click="expanded = !expanded">
      Channels
      <span class="flex items-center gap-2 border-l border-white/15 pl-2.5" aria-hidden="true">
        <component :is="channel.icon" v-for="channel in channels" :key="channel.name" :size="19" weight="fill" :style="{ color: channel.color }" />
      </span>
    </button>
    <nav v-show="expanded" id="bk-community-channel-menu" aria-label="Choose a community channel" class="absolute right-0 bottom-[calc(100%+.625rem)] grid w-52 gap-1 rounded-2xl border border-white/15 bg-[#101713] p-2 shadow-[0_20px_45px_rgba(0,0,0,.45)]">
      <a v-for="channel in channels" :key="channel.name" :href="channel.href" target="_blank" rel="noopener noreferrer" :aria-label="`Open ${channel.name} channel`" :style="{ '--channel-accent': channel.color }" class="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-bold text-[var(--app-text)] transition hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]" @click="closeMenu(true)">
        <component :is="channel.icon" :size="22" weight="fill" class="shrink-0 text-[var(--channel-accent)]" aria-hidden="true" />
        {{ channel.name }}
        <PhArrowRight :size="15" class="ml-auto text-white/45" aria-hidden="true" />
      </a>
    </nav>
  </div>
</template>
